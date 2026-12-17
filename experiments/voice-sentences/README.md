# Whole spoken sentences: measurements

Experiments for plan step V0c (whole command sentences such as "na riadku 2 zmeň krok na 4"). Computer voices only; no real person or child measured yet. Run the scripts from an empty scratch folder: they write sound and features there.

## 1. Joining single-word examples (not good enough)

`sgen.mjs` makes 80 Slovak test sentences in three voices; `match.mjs` finds the best of 695 grammar sentences by connected-word DTW over today's ready-made word examples (Cohere encoder features); `glue.mjs` checks sentences glued from separately spoken words.

| Voice | Right of 80 |
| --- | --- |
| Slovak lili | 41 |
| lili higher and faster (child-like) | 33 |
| English ljspeech reading Slovak | 36 |

A word inside fluent speech doesn't look like the same word said alone (the encoder sees the whole clip), so this approach stops here.

## 2. Whisper, choosing among the allowed sentences (stopped early)

`wavgen.mjs` and `sapi_sentences.ps1` make the sound files (80 Slovak, 60 English sentences); `whisper_measure.py MODEL LANG VOICES` compares free transcription with a beam search that may only follow the allowed sentences (the grammar as a tree of tokens). Raw output in `results/`.

```
uv run --no-project --python 3.12 --with torch --with transformers --with soundfile --with numpy python whisper_measure.py kinit/whisper-base-sk sk lili,child,ljs
```

| Model | Language, voice | Free text right | Chosen sentence right | Of |
| --- | --- | --- | --- | --- |
| `kinit/whisper-base-sk` | Slovak, lili | 2 | **65** | 80 |
| `kinit/whisper-base-sk` | Slovak, lili higher and faster | 1 | **62** | 80 |
| `kinit/whisper-base-sk` | Slovak, English voice reading Slovak | 0 | 14 | 80 |
| `openai/whisper-base.en` | English, ljspeech | 24 | **57** | 60 |
| `openai/whisper-base.en` | English, lili reading English | 7 | 51 | 60 |
| `openai/whisper-base.en` | English, Windows David | 32 | **60** | 60 |
| `openai/whisper-base.en` | English, Windows Zira | 30 | **60** | 60 |
| `openai/whisper-small` | English, ljspeech | 27 | 52 | 60 |
| `kinit/whisper-small-sk` | English, ljspeech | 22 | 41 | 60 |

- Choosing among the allowed sentences is what works; free transcripts of short commands are poor ("vymaž dva" → "Mimoškna", "delete eight" → "Elite Eight").
- The small English-only `whisper-base.en` beat both Small models on English.
- Not measured: `kinit/whisper-small-sk` on Slovak (stopped before it finished).
- The "sure" limit (a gap of 2 in log-probability to the next sentence with another meaning) isn't safe yet: with the child-like voice, 9 sure answers were wrong.
- A strong accent breaks it (14 of 80).
- Times are from a slow script on the processor (no key-value cache, five runs at once): not a guide to the browser.

## 3. Converting KInIT's Slovak model for the browser, without PyTorch (`convert/`)

KInIT publishes `kinit/whisper-base-sk` only as PyTorch weights (`model.safetensors`); the browser needs ONNX. The model has exactly the structure of OpenAI's `whisper-base`, whose ONNX files exist (`onnx-community/whisper-base`). So the conversion puts KInIT's weights into those ONNX files and shrinks them to 8-bit:

1. `mapper.py` (once, by a developer): finds for every number table in the two ONNX files which PyTorch tensor it is, by name or by its values in `openai/whisper-base`. All 245 tensors map; 96 are transposed; none are scaled. The result is `map.json` (30 KB), so a user never needs OpenAI's weights.
2. `swap.py`: writes KInIT's tensors into the ONNX files using `map.json` (needs only `onnx`, `safetensors`, `numpy`).
3. `quant.py`: 8-bit, per channel, decoder sub-graphs included (`onnxruntime`): encoder 23 MB, decoder 54 MB.

Inputs are pinned: `onnx-community/whisper-base` 27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c (`onnx/encoder_model.onnx`, `onnx/decoder_model_merged.onnx`), `kinit/whisper-base-sk` d33c836202b33c75bd3d04633cb7ffa638fed0c5, `openai/whisper-base` e37978b90ca9030d5170a5c07aadb050351a65bb (for `mapper.py` only). Done twice, the output is the same byte for byte (onnx 1.23.2, onnxruntime 1.32.0):

```
ce581ac60579c2ffc774bc149972d92ebcaa6e169a882b7810be57c4893d67c0  encoder_model_int8.onnx
02175ef1f70ebfa8d60b2cd95d7340a92eee28c5080d247dc4ba2282acde7564  decoder_model_merged_int8.onnx
```

`check.py` compares the result with KInIT's PyTorch model (encoder values within 0.0004, next-token scores within 0.00003, same best token); `ort_measure.py` runs the 80 Slovak sentences with ONNX Runtime, choosing among the allowed sentences (paths point at the scratch folders it was run from).

| Version | lili | lili higher and faster | Size |
| --- | --- | --- | --- |
| PyTorch original (section 2) | 65 | 62 | 290 MB |
| ONNX, full size | 65 | 62 | 290 MB |
| ONNX, 8-bit (whole tables) | 62 | 60 | 77 MB |
| ONNX, 8-bit per channel (`quant.py`) | **67** | **60** | **77 MB** |

So the model can be fetched from KInIT and converted on the first run with about 30 MB of Python packages, no PyTorch and no hosting of our own.

`real.mjs` is the single-word measurement of the ready-made examples (see the plan, V2b).
