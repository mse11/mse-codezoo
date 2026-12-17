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

`real.mjs` is the single-word measurement of the ready-made examples (see the plan, V2b).
