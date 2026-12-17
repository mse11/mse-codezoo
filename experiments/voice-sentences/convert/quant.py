from onnxruntime.quantization import QuantType, quantize_dynamic

for name, kind in [("encoder_model", QuantType.QUInt8), ("decoder_model_merged", QuantType.QInt8)]:
    quantize_dynamic(
        f"sk-{name}.onnx",
        f"sk-{name}_int8.onnx",
        weight_type=kind,
        per_channel=True,
        reduce_range=False,
        extra_options={"EnableSubgraph": True},
    )
    print("wrote", name)
