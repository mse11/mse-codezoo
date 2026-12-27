# mse-voicekit

Private speech recognition in the browser, for any app. A person's voice never leaves their device: the speech model runs in the browser, on the graphics card when there is one.

It was made for [CodeZoo](../../README.md), so that children who can't use a mouse, a keyboard or clear speech can program too, but it knows nothing about CodeZoo: any web app can use it.

**This is an experiment.** It makes mistakes, and so far few people have tried it.

| | What it does | |
| --- | --- | --- |
| **Commands without teaching** | Words with ready-made examples, made from a computer voice, are understood at once. CodeZoo's words have them, in Slovak and English | works; tried with computer voices only |
| **Commands in your own words** | An app gives a list of commands. A person says a word three times; from then on that word is known in their voice, in place of its ready-made examples. Any language, any way of speaking, any word | works |
| **Teach and test page** | Teaches the words of any list, warns about words that sound alike and about single bad recordings, and counts how well they are understood. English and Slovak | works |
| **Hold to speak, or hands-free** | Hands-free finds each word by the pause after it and throws longer talking away | works |
| **Whole sentences** | "na riadku 2 zmeň krok na 4": Whisper chooses which of the sentences the app allows now was said. Nothing to teach. Slovak (KInIT's model) and English | works with computer voices (77 and 74 of 80 Slovak sentences); real people not measured yet |
| **Only what makes sense now** | The app can say which words are possible at this moment ("now a number"), which prevents mix-ups | works |
| **A plugin for CodeZoo** | Found by itself when both are installed | works: a child builds programs by speaking, when a grown-up turned it on |
| **Speech as text** | Files, recordings and live speech as text, with word times and subtitles, in the model's 14 languages (no Slovak) | planned |

## Try it

```
uv run --group voice mse-voicekit serve
```

The first start downloads the model (about 480 MB; a browser then loads about 215 MB of it, once). `mse-voicekit download` gets it ahead of time, `mse-voicekit download --from FOLDER` copies it from a folder instead of the internet. It is kept in the user's data folder, or in `MSE_VOICEKIT_HOME`.

Words marked ✓ have ready-made examples: press "Test the words" and see. Teach a word that isn't understood well. Teach in the place where you will speak: words taught in a quiet room are often not understood in a noisy one.

## Your own commands

```json
{"language": "sk",
 "commands": [
   {"id": "light", "say": "svetlo", "group": "thing"},
   {"id": "music", "say": "hudba", "group": "thing"},
   {"id": "on", "say": "zapni", "group": "action"}]}
```

`id` is what the app gets back, `say` the word to start with (each person can choose another), `group` is optional: words that can come at the same moment.

- `mse-voicekit check words.json`: finds mistakes, and words that will be hard to tell apart
- `mse-voicekit serve --words words.json`: teach and test them (repeat `--words` for more languages)

Words of your own list have no ready-made examples unless the same word, in the same language, is one of CodeZoo's: then they are used. Short words, and words that differ in one sound, are the hard ones. For sentences, see below.

## Whole sentences

```
uv run --group voice mse-voicekit download --sentences sk --sentences en
```

makes the model for whole sentences, once: about 300 MB are fetched for each language, 80 MB are kept. Slovak is KInIT's [`kinit/whisper-base-sk`](https://huggingface.co/kinit/whisper-base-sk), published only as PyTorch weights: they are put into the ONNX files of OpenAI's `whisper-base`, which has the same structure. English is OpenAI's `whisper-base.en`. Both are then shrunk to 8 bits, and the encoder is changed to take less than 30 s of sound. That needs `numpy`, `onnx` and `onnxruntime` (`pip install mse-voicekit[sentences]`, in the `voice` group); without them the finished files are fetched from mse-codezoo's GitHub releases. Every file comes from a fixed revision and is checked against its hash; with onnx 1.23.2 and onnxruntime 1.32.0 the result is the same byte for byte.

```js
import { createSentences } from "/voice/whisper.js";

const sentences = createSentences({ language: "sk" });
if (await sentences.available()) await sentences.load((got, total) => { /* progress */ });
const { meaning, text, margin } = await sentences.choose(sound, [
  { text: "vymaž 2", meaning: "delete 2" },
  { text: "vymaž dva", meaning: "delete 2" },
  { text: "na riadku 2 vlož krok", meaning: "insert 2 step" },
]);
if (meaning && margin >= UNSURE) carryOut(meaning);   // else: "Did you say …? Say it once more."
```

`sentences.dictate(sound, { cancel: ["never mind"] })` is the exception: a text nobody could list, such as what an animal says. It gives `heard` (`speech`, `cancel` or `noise`) and `text`. With Slovak computer voices short phrases mostly came out right (“ako sa máš?”, “dobré ráno”), single words often not (“počet” was “počít”), so show the text and let it be said again. English and real voices are not measured.

Otherwise Whisper is not asked what was said. The decoder may only follow the allowed sentences (a tree of their tokens, beam search), so the fewer sentences make sense at a moment, the surer it is: an app should allow only the lines that exist, the numbers that fit. Give numbers both as words and as digits; Whisper writes either. A sentence's score is divided by the square root of its length, or short sentences win. On the processor with 8 threads a sentence takes about 0.4 s; a page that isn't cross-origin isolated gets one thread, about 1–1.5 s. `listen.js`'s `SENTENCE` lets hands-free listening take sentences up to 6 s, with pauses up to 0.7 s inside.

Measured with computer voices only (80 sentences): 77 right with the Slovak voice, 74 with it higher and faster; the mistakes are numbers that sound alike (päť and deväť) and vľavo and vpravo. `experiments/voice-sentences/` in the CodeZoo repository has the measurements and a page that records your own voice to measure it.

## In a web app

Serve the folder `mse_voicekit.WEB_DIR` and, next to its files, `mse_voicekit.model.folder("model")` as `model/`, `mse_voicekit.model.folder("runtime")` as `runtime/` and `mse_voicekit.model.folder("sentences")` as `sentences/`, with the headers in `mse_voicekit.policy.HEADERS`. Then:

```js
import { createVoice } from "/voice/voice.js";
import { createListener } from "/voice/listen.js";

const voice = createVoice({ commands, language: "sk", person: "1" });
await voice.open();          // the words this person taught before
await voice.load();          // the model
const listener = createListener({
  async heard(sound) {
    const { status, id } = await voice.understand(sound, { only: ["on", "off"] });
    if (status === "match") carryOut(id);
  },
  changed({ on, speaking }) { /* show that the microphone is on */ },
});
listener.start();            // after a click or a key
```

`voice.open()` also loads the ready-made examples (`examples/<language>.json` and `.bin`, see `ready.js`). Status is `match`, `unsure` (two words are about as likely), `later` (surely this word, but it isn't in `only`), `none` (not understood) or `silent`. Always show that the microphone is on, and always offer an undo.

Browsers give the microphone only to pages from `https://` or from the same computer (`localhost`).

## Privacy

- Sound is only ever in memory, and dropped once the model has looked at it. Nothing is recorded.
- Kept, in that browser only, are the model's notes about each taught word. They describe one person's voice, and part of the sound might be rebuilt from them: treat them as personal data. "Forget all these words" deletes them.
- The pages tell the browser to refuse connections to anywhere else.
- They are not used, and must not be used, to recognise who is speaking.

## How it works

The model is the listening half of [Cohere Transcribe 2 Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano), [converted for browsers](https://huggingface.co/rjwittams/cohere-transcribe-2-nano-onnx-q4) by Robert Wittams, whose [Earshot](https://github.com/rjwittams/earshot) showed the way; the idea of trying it came from Simon Willison's [cohere-transcribe-ui](https://github.com/simonw/cohere-transcribe-ui) and [his post about it](https://simonwillison.net/2026/Dec/7/transcribe-2/). It turns every 80 ms of sound into a row of numbers. A new word is compared with the recordings of each word (ready-made or taught), letting either run faster or slower (dynamic time warping), and the nearest wins if it is near enough and clearly nearer than the next. Nothing is trained, so teaching takes effect at once. A person's own recordings are much nearer to each other than to another voice, so each kind is measured by its own usual distance.

**Ready-made examples** come from `scripts/build_voice_examples.mjs` in the CodeZoo repository: CodeZoo's natural voices say each word five times, as they are and slower, faster and higher (sped up, nearer to a child's voice). Only the model's notes are kept, about 2 MB a language, and they fit this one model. With two other computer voices, comparing all 49 English words at once, 45 or 46 of 49 were right; for Slovak there was no second Slovak voice to try. Real people, and children, are not measured yet.

| File in `mse_voicekit/web/` | |
| --- | --- |
| `voice.js` | What an app uses: one person's words, teaching and understanding |
| `compare.js` | Finding the speech in a recording, and comparing sounds |
| `listen.js`, `listen-worklet.js` | Hands-free listening |
| `profile.js` | How a person speaks (slowly, softly, ask more often), as limits for `listen.js` and `whisper.js` |
| `queue.js` | What is said while an earlier sentence is worked out waits its turn; what was said over the app's own voice |
| `sound.js` | Hold to speak |
| `engine-worker.js` | Runs the model |
| `index.html`, `teach.js`, `texts.js` | The teach page |
| `words.json` | CodeZoo's commands, the list used when no other is given |
| `ready.js`, `examples/` | The ready-made examples of those words |
| `whisper.js`, `whisper/` | Whole sentences: what an app uses, and the worker that runs Whisper, its tokenizer, sound features and tree of sentences |
| `codezoo.js` | What CodeZoo loads: sentences when their model is there, else words |

Licence: Apache-2.0, with third-party parts named in [NOTICE](NOTICE).
