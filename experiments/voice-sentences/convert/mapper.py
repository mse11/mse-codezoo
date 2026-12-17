"""Finds, for every number table in the ONNX files, which tensor of the PyTorch model it is: by
name, or by its values in OpenAI's whisper-base (the model the ONNX files were made from).
Writes map.json: {onnx file: {initializer: [tensor name, transposed, factor]}}."""

import json

import numpy as np
import onnx
from onnx import numpy_helper
from safetensors.numpy import load_file

ref = load_file("openai.safetensors")
print(len(ref), "tensors in openai/whisper-base")


# one fingerprint per tensor (and its transpose): shape and a few values
def key(a):
    flat = a.ravel()
    idx = np.linspace(0, flat.size - 1, 7).astype(int)
    return (a.shape, tuple(np.round(flat[idx], 5)))


index = {}
for name, t in ref.items():
    index.setdefault(key(t), []).append((name, False))
    if t.ndim == 2:
        index.setdefault(key(t.T.copy()), []).append((name, True))

out = {}
for f, prefix in [
    ("og-encoder_model.onnx", "model.encoder."),
    ("og-decoder_model_merged.onnx", ""),
]:
    m = onnx.load(f)
    found, missing = {}, []
    for init in m.graph.initializer:
        a = numpy_helper.to_array(init)
        if a.size < 64:  # constants of the graph, not weights
            continue
        name = init.name.removesuffix("_merged_0")
        guess = prefix + name if prefix + name in ref else None
        if guess and ref[guess].shape == a.shape and np.allclose(ref[guess], a, atol=1e-6):
            found[init.name] = [guess, False, 1.0]
            continue
        hits = index.get(key(a), [])
        hit = next(
            ((n, tr) for n, tr in hits if np.allclose((ref[n].T if tr else ref[n]), a, atol=1e-6)),
            None,
        )
        if hit:
            found[init.name] = [hit[0], hit[1], 1.0]
            continue
        # a table multiplied by a constant (attention scaling folded in)?
        cands = [
            (n, tr)
            for n, t in ref.items()
            for tr in ([False, True] if t.ndim == 2 else [False])
            if (t.T.shape if tr else t.shape) == a.shape
        ]
        for n, tr in cands:
            r = ref[n].T if tr else ref[n]
            nz = np.abs(r) > 1e-3
            if not nz.any():
                continue
            ratio = np.median(a[nz] / r[nz])
            if np.allclose(r * ratio, a, atol=1e-5):
                found[init.name] = [n, tr, float(ratio)]
                break
        else:
            missing.append((init.name, a.shape))
    print(f, len(found), "mapped;", len(missing), "not:", missing[:10])
    used = {v[0] for v in found.values()}
    out[f] = found
json.dump(out, open("map.json", "w"), indent=1)
print(
    "factors other than 1:",
    sorted({round(v[2], 6) for d in out.values() for v in d.values() if v[2] != 1.0}),
)
print(
    "openai tensors never used:",
    sorted(set(ref) - {v[0] for d in out.values() for v in d.values()}),
)
