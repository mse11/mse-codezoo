"""A tiny ONNX model that reorders the decoder's memory between beam steps:
out_i = past_i[index]."""

import onnx
from onnx import TensorProto, helper

inputs = [helper.make_tensor_value_info("index", TensorProto.INT64, ["beams"])]
outputs, nodes = [], []
FLOAT = TensorProto.FLOAT
for i in range(12):
    inputs.append(helper.make_tensor_value_info(f"in{i}", FLOAT, ["batch", 8, "length", 64]))
    outputs.append(helper.make_tensor_value_info(f"out{i}", FLOAT, ["beams", 8, "length", 64]))
    nodes.append(helper.make_node("Gather", [f"in{i}", "index"], [f"out{i}"], axis=0))
graph = helper.make_graph(nodes, "reorder", inputs, outputs)
model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
model.ir_version = 8
onnx.checker.check_model(model)
onnx.save(model, "reorder.onnx")
print("ok")
