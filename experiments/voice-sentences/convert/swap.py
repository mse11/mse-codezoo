"""Puts kinit/whisper-base-sk's weights into onnx-community/whisper-base's ONNX graphs
(map.json)."""

import json

import numpy as np
import onnx
from onnx import numpy_helper
from safetensors.numpy import load_file

new = load_file("kinit.safetensors")
plan = json.load(open("map.json"))
for f in plan:
    m = onnx.load(f)
    for init in m.graph.initializer:
        if init.name not in plan[f]:
            continue
        name, transposed, factor = plan[f][init.name]
        a = new[name].T if transposed else new[name]
        a = np.ascontiguousarray(a * factor if factor != 1.0 else a, dtype=np.float32)
        init.CopyFrom(numpy_helper.from_array(a, init.name))
    out = f.replace("og-", "sk-")
    onnx.save(m, out)
    print("wrote", out)
