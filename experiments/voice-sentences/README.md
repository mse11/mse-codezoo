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

## 4. The browser prototype (`browser/`)

A test page that runs the converted Slovak model in a worker, with mse-voicekit's ONNX Runtime 1.31.1, and chooses among the same 977 allowed sentences. Nothing leaves the page.

- `mel.js`: Whisper's sound features in JavaScript (equal to Python's within 0.00002; 15 ms a sentence).
- `grammar.js`, `tokens-sk.json`: the sentences as tokens, joined from each word's tokens (a sentence's tokens are exactly its words' tokens joined), so the browser needs no tokenizer.
- `whisper-worker.js`: encoder once, then a beam search (8 beams) that may only follow the tree of allowed sentences. All beams go through the decoder together, one run per token (12 runs a sentence); `reorder.onnx` (made by `gather.py`) reorders the decoder's memory between runs.
- **The encoder gets only the speech plus 1.5 s of quiet** (`convert/shorten.py` lets it take less than Whisper's 30 s). That made it about 10 times faster and *more* accurate (Python: 73 and 68 of 80 instead of 67 and 60), and it made the confident mistakes rarer.
- `serve.py MODEL_FOLDER SOUNDS_FOLDER` serves it on http://localhost:8796 with the headers that let WebAssembly use threads. From the repository folder:

  ```
  uv run --no-sync python experiments/voice-sentences/browser/serve.py experiments/voice-sentences/models experiments/voice-sentences/sounds
  ```

  `models/` holds the two 8-bit files from `convert/` and `sounds/` the test sounds from `wavgen.mjs`; git ignores both.
- Record mode: the page shows the 80 test sentences one at a time; you hold the button (or the space bar) while you read one, and `serve.py` saves it as `SOUNDS_FOLDER/a/sk-VOICE-N.wav`. Each one is checked straight away when the model is loaded; then the test runs on your voice like on the computer voices (sentences not recorded are left out). Open it in Chrome or Edge: the app's browser pane gives no microphone. `sounds/` is a good SOUNDS_FOLDER: git ignores it, so recordings of people's voices stay on the computer. The model files are the ones `convert/` makes (`sk-encoder_model_int8pc_short.onnx`, `sk-decoder_model_merged_int8pc.onnx`).

Measured on the developer's desktop computer (8 threads; AMD RDNA 2 graphics), Chrome, Dec 17, 2026:

| Runs on | Model | Voice | Right of 80 | Sure but wrong | Features + encoder + choosing |
| --- | --- | --- | --- | --- | --- |
| Processor | 8-bit, 77 MB | lili | **74** | 1 | 15 + 28 + 406 ms ≈ **0.45 s** |
| Processor | 8-bit, 77 MB | lili higher and faster | **67** | 6 | 16 + 27 + 391 ms ≈ 0.43 s |
| Graphics card | full size, 290 MB | lili (10 only) | 6 of 10 | 0 | 13 + 65 + 508 ms |
| Processor, scored ÷ √length | 8-bit, 77 MB | lili | **77** | 1 | 13 + 18 + 334 ms ≈ **0.36 s** |
| Processor, scored ÷ √length | 8-bit, 77 MB | lili higher and faster | **74** | 3 | 11 + 17 + 330 ms |
| Processor, scored ÷ √length | 8-bit, 77 MB | English voice reading Slovak | 46 | 14 | 13 + 17 + 339 ms |

- On this computer the graphics card doesn't help: with Whisper's full 30 s the encoder took 0.75 s there (also OpenAI's own file, also half precision), and even with the short input the many small decoder runs are slower than on the processor. Other graphics cards may differ.
- Before batching and the short input, the processor took about 1.5 s a sentence; the full 30 s on the processor took 0.26 s for the encoder alone.
- **The lost beginning, fixed:** at first the child-like voice's mistakes were mostly the beginning being lost ("na riadku 8 vlož krok 1" → "krok 1"): a sentence's score is a sum of negative numbers, so a short one wins by having fewer words. Now each sentence's score is divided by the square root of its length in tokens, and beams are cut by that score too. Python (`ort_len` runs, 8-bit, speech + 1.5 s): plain 73 → 76, child-like 68 → 74, English voice reading Slovak 19 → 40; dividing by the whole length was a little worse (76, 74, 37). The mistakes left are numbers that sound alike ("päť" → 9 or 2) and "vľavo"/"vpravo".
- **Noise is not a sentence:** one of the allowed sentences always fits best, so hiss became "krok", often clearly ahead (43 of 72 made noises and 40 of 60 plays of animal recordings passed on the lead alone). Two more numbers say whether it was a sentence at all (`whisper.js` CLEAR): `fit` (the average token's log-probability plus 0.3 of the lead, at most 8) and `quiet` (Whisper's "nobody speaks" token after the start token). Slovak, through the microphone's word finder with a quiet room around (40 sentences a voice, normal, in silence and at 30% loudness), of the sentences chosen right: lili 113 of 114 pass, child-like 99 of 112; made noises (hiss, keys, thump, breath, beep, cough) 0 of 30; animals 2 of 30. English, on the bare recordings: 147 of 147 pass, noises 0 of 42, animals 2 of 30. The limits were chosen on these same sounds, so real voices and rooms may need others.
- **"menu" alone was always "noise"** (Dec 18, 2026; computer voices, two voices and four speeds, normal and at 30% loudness, among all 255 sentences): 0 of 12 passed, though mostly chosen right; "program" 8 of 12. As "mode menu" and "mode program" (said "mode" or "moud") 11 and 23 of 24 pass; with a limit of their own (`easy`, fit -4.5) 20 and 24 of 24. Of 102 noises, other sentences and everyday talk the nearest to them was "modrá farba" with -5.8, so none passed. English isn't measured and has no limit of its own.
- **Aliases don't make it worse** (Dec 19, 2026; Slovak voice, three speeds, first level): with "pridaj blok", "vlož" and "vlož blok" beside "pridaj" the list grows from 255 to 480 sentences; of 75 tries of the sentences from before 49 were done rightly with the short list, 50 with the long one, with the same 4 mistakes ("späť" → "stoj", "von") and no slower. Done rightly, of 15 each: "pridaj" 14, "pridaj blok" 13, "vlož blok" 11, "vlož" 8; the block's word alone only 5.
- **No digits as answers to "Ktoré?"** (Dec 27, 2026; Slovak voice, normal and child-like): with "1", "2", "3" beside "jedna", "prvá" and the rest, a guess said again ("krok tri") was taken for "3", the third guess, with a lead up to 3.9; 2 of 6 such repeats passed as the right guess. Without the digits, and with every way of saying a guess counted as that guess, 6 of 6.
- **"dva" alone is mostly "noise"** (Dec 27, 2026; one Slovak voice, normal and raised, several speeds, the "Ktoré?" list of about 500 sentences): chosen right, but `quiet` is about -10.5 (limit -11.8) and `fit` -1.7 to -2.9 (limit -1.5): 1 of 6 passed. A lower limit for the answers (lead 2, fit -2.9) gives 5 of 6, but a dog, a horse and more everyday words ("daj", "tato") then answer too, so it stays. Longer answers instead, and the question is now "Ktoré číslo?". Without "trojka" in the list it was taken for another guess 3 of 6 times. New recordings, normal and at 30% loudness, 8 each: "číslo jedna", "číslo dva", "jednotka", "dvojka", "jedna", "druhá" 8; "tri" 7; "číslo tri" 6; "trojka" 3; "dva" 2; none taken for another guess. Everyday single words still answered it 6 of 72 times ("dobre" as "druhé"). English has "number two" too, not measured.
- Before the model, a sound needs 0.12 s above 0.01 (`listen.js` SENTENCE): a click or a faint noise never gets there.
- Not measured: real voices (the page has "Hold and say a sentence"), tablets, English.

`real.mjs` is the single-word measurement of the ready-made examples (see the plan, V2b).
