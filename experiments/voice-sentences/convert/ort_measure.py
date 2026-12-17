"""The 80 Slovak sentences through the ONNX files with ONNX Runtime, choosing among the allowed
sentences (as whisper_measure.py does with PyTorch). Usage: python ort_measure.py SUFFIX VOICES"""

import json
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
import soundfile
from transformers import WhisperProcessor

sys.path.insert(0, "../wh")
import importlib.util

spec = importlib.util.spec_from_file_location("wm", "../wh/measure.py")
src = Path("../wh/measure.py").read_text("utf-8").replace("\nmain()\n", "\n")
wm = {"__file__": str(Path("../wh/measure.py").resolve())}
exec(compile(src, "measure", "exec"), wm)

suffix, voices = sys.argv[1], sys.argv[2].split(",")
opts = ort.SessionOptions()
opts.intra_op_num_threads = 6
enc = ort.InferenceSession(f"sk-encoder_model{suffix}.onnx", opts)
dec = ort.InferenceSession(f"sk-decoder_model_merged{suffix}.onnx", opts)
proc = WhisperProcessor.from_pretrained("kinit/whisper-base-sk")
tok = proc.tokenizer
lang = "sk"
cands = wm["grammar"](lang)
texts, means = [], []
for words, meaning in cands:
    for form in {" ".join(words), " ".join(wm["digits"](words, lang))}:
        texts.append(" " + form[0].upper() + form[1:] + ".")
        means.append(meaning)
prefix = tok.convert_tokens_to_ids(
    ["<|startoftranscript|>", "<|sk|>", "<|transcribe|>", "<|notimestamps|>"]
)
end = tok.convert_tokens_to_ids("<|endoftext|>")
trie = {}
for text, meaning in zip(texts, means, strict=True):
    node = trie
    for t in tok.encode(text, add_special_tokens=False) + [end]:
        node = node.setdefault(t, {})
    node["meaning"] = meaning
empty = {
    i.name: np.zeros((1, 8, 0, 64), np.float32)
    for i in dec.get_inputs()
    if i.name.startswith("past_key_values")
}


def step(hidden, rows):
    n = len(rows)
    feed = {
        "input_ids": np.array(rows, np.int64),
        "encoder_hidden_states": np.repeat(hidden, n, 0),
        "use_cache_branch": np.array([False]),
    }
    feed.update({k: np.repeat(v, n, 0) for k, v in empty.items()})
    logits = dec.run(["logits"], feed)[0][:, -1]
    m = logits.max(-1, keepdims=True)
    return logits - m - np.log(np.exp(logits - m).sum(-1, keepdims=True))


def constrained(hidden, width=12):
    beams, done = [(0.0, [], trie)], []
    while beams:
        logp = step(hidden, [prefix + t for _, t, _ in beams])
        grown = []
        for k, (score, toks, node) in enumerate(beams):
            for t, child in node.items():
                if t == "meaning":
                    continue
                s = score + float(logp[k, t])
                (
                    done.append((s, child["meaning"]))
                    if t == end
                    else grown.append((s, toks + [t], child))
                )
        grown.sort(key=lambda g: -g[0])
        best = max((d[0] for d in done), default=-1e9)
        beams = [g for g in grown[:width] if g[0] > best - 8]
    return sorted(done, key=lambda d: -d[0])


sentences = json.loads(Path("../wh/sk.json").read_text("utf-8"))
for voice in voices:
    right = sure = sure_wrong = 0
    times = []
    for i, s in enumerate(sentences):
        sound, _ = soundfile.read(f"../wh/a/sk-{voice}-{i}.wav", dtype="float32")
        t0 = time.perf_counter()
        hidden = enc.run(
            None,
            {
                "input_features": proc(
                    sound, sampling_rate=16000, return_tensors="np"
                ).input_features
            },
        )[0]
        t1 = time.perf_counter()
        ranked = constrained(hidden)
        times.append((t1 - t0, time.perf_counter() - t1))
        best = ranked[0][1]
        margin = ranked[0][0] - next((sc for sc, m in ranked if m != best), ranked[0][0] - 99)
        right += best == s["mean"]
        if margin >= 2:
            sure += 1
            sure_wrong += best != s["mean"]
    e = sorted(t for t, _ in times)[40]
    d = sorted(t for _, t in times)[40]
    print(
        f"{suffix or 'fp32':6} {voice:6} right {right}/80 | sure {sure}, "
        f"of them wrong {sure_wrong} | encoder {e:.2f}s, choosing {d:.2f}s"
    )
