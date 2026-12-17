"""The converted ONNX files against the PyTorch model: same encoder output, same next-token
scores."""

import numpy as np
import onnxruntime as ort
import soundfile
import torch
from transformers import WhisperForConditionalGeneration, WhisperProcessor

proc = WhisperProcessor.from_pretrained("kinit/whisper-base-sk")
model = WhisperForConditionalGeneration.from_pretrained("kinit/whisper-base-sk").eval()
enc = ort.InferenceSession("sk-encoder_model.onnx")
dec = ort.InferenceSession("sk-decoder_model_merged.onnx")
print([i.name for i in dec.get_inputs()][:6], len(dec.get_inputs()))
for wav in ["../wh/a/sk-lili-5.wav", "../wh/a/sk-child-9.wav"]:
    sound, _ = soundfile.read(wav, dtype="float32")
    feats = proc(sound, sampling_rate=16000, return_tensors="np").input_features
    hidden = enc.run(None, {"input_features": feats})[0]
    with torch.no_grad():
        ref = model.model.encoder(torch.from_numpy(feats)).last_hidden_state.numpy()
        ids = torch.tensor(
            [[50258, 50259 + 0, 50359, 50363]]
        )  # start, (language), transcribe, no timestamps
        lang = proc.tokenizer.convert_tokens_to_ids("<|sk|>")
        ids[0, 1] = lang
        logits_ref = (
            model(encoder_outputs=(torch.from_numpy(ref),), decoder_input_ids=ids)
            .logits[0, -1]
            .numpy()
        )
    feed = {"input_ids": ids.numpy(), "encoder_hidden_states": hidden}
    for i in dec.get_inputs():
        if i.name.startswith("past_key_values"):
            heads, size = 8, 64
            feed[i.name] = np.zeros((1, heads, 0, size), np.float32)
        elif i.name == "use_cache_branch":
            feed[i.name] = np.array([False])
    logits = dec.run(None, feed)[0][0, -1]
    print(
        wav.split("/")[-1],
        f"encoder max diff {np.abs(hidden - ref).max():.2e}",
        f"| logits max diff {np.abs(logits - logits_ref).max():.2e}",
        "| same best token:",
        int(logits.argmax()) == int(logits_ref.argmax()),
        proc.tokenizer.decode([int(logits.argmax())]),
    )
