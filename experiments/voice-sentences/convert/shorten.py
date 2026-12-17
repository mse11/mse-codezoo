"""Lets the encoder take less than 30 s: the position table is cut to the input's length
(embed_positions[:frames]) instead of being added whole. Usage: python shorten.py IN OUT"""

import sys

import onnx
from onnx import TensorProto, helper

m = onnx.load(sys.argv[1])
g = m.graph
add = next(n for n in g.node if n.op_type == "Add" and "embed_positions.weight" in n.input)
other = next(i for i in add.input if i != "embed_positions.weight")
nodes = [
    helper.make_node("Shape", [other], ["pos_shape"]),
    helper.make_node("Gather", ["pos_shape", "pos_one"], ["pos_len"], axis=0),
    helper.make_node(
        "Slice", ["embed_positions.weight", "pos_zero", "pos_len", "pos_zero"], ["pos_cut"]
    ),
]
g.initializer.extend(
    [
        helper.make_tensor("pos_one", TensorProto.INT64, [1], [1]),
        helper.make_tensor("pos_zero", TensorProto.INT64, [1], [0]),
    ]
)
idx = list(g.node).index(add)
for k, n in enumerate(nodes):
    g.node.insert(idx + k, n)
add.input[list(add.input).index("embed_positions.weight")] = "pos_cut"
onnx.checker.check_model(m)
onnx.save(m, sys.argv[2])
print("cut", add.name, "input", other)
