# Voice Commands in CodeZoo: Browser Architecture Investigation & Recommendation

**Date:** December 17, 2026\
**Status:** Architecture evaluation & recommendation (follow-up to the measurements in `experiments/voice-sentences/README.md` and plan step V0c, branch `voice-commands`)\
**Recommended Primary Option:** Slovak fine-tuned **Whisper Small** (`kinit/whisper-small-sk`, verified Apache-2.0) for Slovak and plain **Whisper Small** (or on-demand English model) for English, running locally in the browser with **batched grammar scoring** over the encoded audio (and free text as a fallback).

---

## 1. Executive Summary

Single-word dynamic time warping (DTW) over Cohere Transcribe 2 Nano encoder vectors works well for isolated commands, especially with `allowed()` filtering and user-taught examples. However, it breaks down on **fluent whole-sentence commands** (such as *"na riadku 2 zmeň krok na 4"*) because of coarticulation, transformer context sensitivity, and scoring/length bias (reaching only **41/80** sentences right even on the same TTS voice).

After comparing browser-viable options against CodeZoo's hard constraints—**strict on-device privacy, multilingual EN/SK support (Slovak-first), ages 6–12 / noisy classrooms, open licenses, and laptops/tablets running WebGPU or WASM**—**Whisper Small** emerges as the **best overall fit**:

* **Verified Slovak model card details (`kinit/whisper-small-sk`):** \~244M parameters (\~250 MB quantized at 8-bit), **Apache-2.0**, trained with noise augmentation (75% of batches). Slovak WER drops from **58.33% → 14.15%** on Common Voice 24 and **47.90% → 8.64%** on KInIT's internal benchmark (with earlier/variant rows at 13.64% and 7.90%).
* **Multilingual (EN + SK) strategy:** Because English is also important for CodeZoo as a multilingual EN/SK app, **both languages need full support**. Since the Slovak fine-tune weakens English, English should use plain Whisper Small (downloaded on demand for the selected language) rather than relying solely on the Slovak fine-tune.
* **Batched grammar scoring** over the encoded clip prevents hallucinations, handles unclear children's speech better than free transcription, and gives a confidence margin between top-1 and top-2 candidates.
* **One model family instead of mixing architectures:** Whisper's encoder can potentially replace the \~215 MB Cohere encoder for single-word fallback matching as well, keeping total download growth modest per language.

---

## 2. Hard Constraints & Context

Any winning solution must satisfy (see also `IMPLEMENTATION_PLAN.md`, section "Voice"):

1. **Privacy:** Zero audio or transcript text leaves the device (no cloud ASR, no cloud LLM). Raw sound is never saved. Off by default until enabled by an adult.
2. **Browser execution:** Must run on-device via WebGPU when available, with WebAssembly (WASM) fallback. Must work on typical laptops and tablets, not only high-end GPUs.
3. **Multilingual (SK & EN) & classroom-ready:** Slovak is the primary language and English is also required as CodeZoo is a multilingual EN/SK app. Expected inputs include children aged 6–12, unclear articulation, and noisy classroom environments.
4. **Open & offline-capable:** Free, offline-capable, open licences compatible with CodeZoo (Apache-2.0).
5. **Command layer update still required (correction):** `parse(text, lang)` in `mse_codezoo/web/commands.js` currently reads words in order and drops fillers, rather than understanding full sentence forms like *"na riadku 2 zmeň krok na 4"* / *"on line 2 change step to 4"*. Today, `"riadku"` isn't known and `"vlož"` (insert) doesn't exist. **The command layer needs real sentence forms (*"on line X do Y"*, inserting at a line) in both EN and SK regardless of which speech model is chosen.**

---

## 3. Why the Current Encoder + DTW Approach Hits a Ceiling

| Test Case | Measured Accuracy | Key Observation |
| --- | --- | --- |
| Single words (same voice, Slovak `lili`) | 32–34 / 34 | Works well in isolation with `allowed()` filtering. |
| Single words (cross-voice / accented) | 12–21 / 34 | Drops noticeably when the speaker differs from the template voice. |
| Single words (adult teaching own voice) | 22 / 24 | Effective fallback for isolated words. |
| **Whole sentences (joined word DTW, `lili`)** | **41 / 80** | Coarticulation & context shift encoder vectors in fluent speech. |
| **Whole sentences (`lili` higher/faster, child-like)** | **33 / 80** | Not usable for real classroom commands. |
| **Whole sentences (`ljs` English reading Slovak)** | **36 / 80** | Tuning (`PEN`, `QUIET`, `EDGE`) only moved 27/80 → 41/80. |

**Root causes:**

* **Coarticulation & context:** Because the encoder is a transformer over the entire clip, a word spoken inside a sentence produces different vectors than the same word spoken alone.
* **Length/scoring bias:** Shorter candidate sentences (e.g., *"opakuj 6"*) can align to stretches of longer utterances almost as well as the correct hypothesis.

---

## 4. Candidate Models & Architectures Compared

| Approach / Model | Slovak & English Capability | Approx. Browser Size | Execution & Hardware Fit | Fit with Grammar & Constraints |
| --- | --- | --- | --- | --- |
| **Whisper Small (`kinit/whisper-small-sk` for SK + plain `whisper-small` for EN)** | **Strong (SK verified):** CV24 WER 58.33% → 14.15%; KInIT internal 47.90% → 8.64%. **EN:** Plain Whisper Small is already strong on English. | \~244M params (\~250 MB per model at 8-bit quantization; load per active language). | Transformers.js (WebGPU / WASM) or `whisper.cpp` WASM. Manageable on laptops; WASM-only tablet latency must be measured. | **Best fit.** Apache-2.0 / MIT. Supports batched grammar scoring + free-text fallback. Can potentially replace Cohere encoder. |
| **NVIDIA Parakeet TDT 0.6B v3** | **Strong** (\~8.8% WER on Slovak adult read speech; 25 European languages including EN & SK). | \~1.3 GB (FP16 WebGPU) or \~670 MB (INT8 WASM). | Best on capable WebGPU laptops; heavy download/RAM and slow WASM fallback on modest tablets. | Good accuracy and single multilingual checkpoint, but too heavy as the default classroom download. |
| **Current: Cohere Transcribe 2 Nano encoder + DTW** | No Slovak text decoder; relies on acoustic template matching. | \~215 MB encoder + \~2.3 MB/lang int8 templates. | Fast and light in browser (WebGPU/WASM). | Great for isolated words and user-taught fallbacks; weak on fluent sentences. Candidate to be retired if Whisper encoder handles single words. |
| **CTC / Token Scoring on Existing Encoder** | Indirect (via Polish/Czech-like spellings if CTC head matches encoder). | Reuses existing \~215 MB encoder + small CTC tokenizer. | Very fast and light (no second large model). | Worth keeping only as a low-cost backup experiment; earlier free Polish decoding failed (7–11/25 commands). |
| **Phrase-Sliced Templates / Tiny Classifier on Encoder** | Limited by synthetic/real EN/SK training data coverage. | Tiny classifier + encoder embeddings. | Very friendly to low-end tablets and WASM. | Useful fallback/augmentation for coarticulation, less flexible than Whisper ASR. |

---

## 5. Key Design Ideas & Advantages

1. **Score the allowed sentences instead of transcribing freely:** Encode the audio once, then let Whisper's decoder score each sentence allowed by the grammar (a few hundred short candidates in one batch). The highest-scoring sentence wins, and the **gap between #1 and #2** measures confidence (triggering *"Povedz to ešte raz"* / *"Say that again"* when unsure). For children, this is far more robust than free text plus fuzzy matching, and nonsense phrases cannot come out. Free text remains available as a fallback.
2. **One model architecture for both single words and sentences:** Whisper's encoder could also power today's single-word template matching by rebuilding the ready-made examples with Whisper embeddings. That allows dropping the separate \~215 MB Cohere encoder, keeping total download size modest per language.
3. **Full multilingual support (EN + SK):** Because CodeZoo is a multilingual EN/SK app, English sentences are also important. Since `kinit/whisper-small-sk` weakens English, English should use plain Whisper Small (or a separate on-demand language download) so users only fetch the model(s) for the language(s) they use.
4. **Single-word fallback stays:** Keep single-word matching and local word teaching as a fallback for children whose speech is too unclear for any sentence-level model.

---

## 6. Key Risks, Corrections & Mitigations

| Risk / Watch-Out | Why It Matters | Mitigation |
| --- | --- | --- |
| **30-second audio window** | Whisper always encodes 30s of sound, even for a 2s command. On WebGPU this is fine; on **WASM-only tablets**, Small may take several seconds per command. | Measure real WASM latency early. Investigate `whisper.cpp` with a shortened `audio_ctx` (trading off a small amount of accuracy) if Transformers.js WASM is too slow. |
| **Hallucinating words in silence/noise** | Whisper sometimes invents whole phrases nobody said during silence or background classroom noise. | In hands-free mode, gate with the **voice activity detector (VAD) first** and check Whisper's **no-speech probability / estimate** before accepting a decode. |
| **Command layer sentence grammar** | `parse()` doesn't yet handle full relational forms (*"na riadku 2 zmeň krok na 4"*) or words like `"riadku"` and `"vlož"`. | Extend `mse_codezoo/web/commands.js` with true sentence forms (*"on line X do Y"*, insert at line) for both EN and SK alongside speech work. |
| **Two Whisper models (EN + SK)** | Downloading both plain Whisper Small (EN) and `kinit/whisper-small-sk` (SK) doubles storage if fetched eagerly. | Load the model **on demand per selected language** (caching locally for offline use). |
| **ONNX conversion & quantization** | `kinit/whisper-small-sk` is distributed as a Transformers checkpoint. | Convert and quantize to ONNX (`q8`/`fp16`) for Transformers.js, then re-verify accuracy on the 80-sentence benchmark before browser shipping. |
| **Children's speech gap** | Public Slovak benchmarks measure adult read speech, not 6–12-year-olds. | Combine grammar scoring with local testing on real children's voices (with consent) and retain the taught single-word fallback. |

---

## 7. Still Open

1. **Multilingual (EN + SK) model strategy & packaging:** Because English is also important for CodeZoo as a multilingual app, we need to verify English accuracy with `kinit/whisper-small-sk` directly vs. shipping **plain Whisper Small for English** as an on-demand second download (or evaluating whether a lighter plain Whisper model such as `whisper-base` suffices for constrained English grammar scoring).
2. **Speed on tablets without a graphics card (WASM):** This is the real hardware unknown. Laptops with WebGPU should handle Whisper Small comfortably; CPU/WASM-only tablets need real timing measurements (including `whisper.cpp` with shortened `audio_ctx`).
3. **Sentences in CodeZoo itself (`"na riadku X …"`, `"vlož"` / `"on line X …"`, `"insert"`):** Needed regardless of which speech model wins and independent of the benchmark, so this work can start at any time.

---

## 8. Cheapest First Measurement & Roadmap

1. **Step 1 — Python prototype outside the browser (cheapest first test, \~1 hour / \~1 GB download):**
   * Run `kinit/whisper-small-sk` locally in Python using `transformers`.
   * Generate/reuse sound files of the **80 test sentences** (computer voices, as before), plus a few recordings of your own voice.
   * Compare **free transcript → `parse()`** against **batched scoring over the allowed sentences** (including top-1 vs. top-2 margin).
   * Optionally check how `kinit/whisper-small-sk` vs. plain `whisper-small` / `whisper-base` scores on English command sentences.
2. **Step 2 — Update `commands.js` sentence forms (can run in parallel):**
   * Add real sentence parsing for `"on line X do Y"`, `"riadku"`, `"vlož"` / `"insert"` in both SK and EN so both typed text and speech outputs work cleanly.
3. **Step 3 — Browser quantization & latency check:**
   * Once Python numbers look strong, quantize `kinit/whisper-small-sk` (and the chosen EN model) to ONNX (`q8`/`fp16`) for Transformers.js (and/or test `whisper.cpp` with reduced `audio_ctx`).
   * Benchmark cold load time, RAM, and per-command latency on both WebGPU laptops and WASM-only tablets.
4. **Step 4 — Plugin integration & validation:**
   * Wire Whisper with VAD + no-speech guards into `packages/mse-voicekit`, loading language models on demand.
   * Test rebuilding single-word ready-made examples with Whisper's encoder to evaluate removing the Cohere encoder.
   * Validate with real children's voices in a classroom setting following CodeZoo's privacy rules.