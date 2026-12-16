# mse-voicekit

Private speech recognition in the browser, for any app. A person's voice never leaves their device: the speech model runs in the browser, on the graphics card when there is one.

It was made for [CodeZoo](../../README.md), so that children who can't use a mouse, a keyboard or clear speech can program too, but it knows nothing about CodeZoo: any web app can use it.

**This is an experiment.** It makes mistakes, and so far few people have tried it.

| | What it does | |
| --- | --- | --- |
| **Commands in your own words** | An app gives a list of commands. Each person says every word three times; from then on the app is told which command was said. Any language, any way of speaking, any word | works |
| **Teach and test page** | Teaches the words of any list, warns about words that sound alike and about single bad recordings, and counts how well they are understood. English and Slovak | works |
| **Hold to speak, or hands-free** | Hands-free finds each word by the pause after it and throws longer talking away | works |
| **Only what makes sense now** | The app can say which words are possible at this moment ("now a number"), which prevents mix-ups | works |
| **A plugin for CodeZoo** | Found by itself when both are installed | works: a child builds programs by speaking, when a grown-up turned it on |
| **Speech as text** | Files, recordings and live speech as text, with word times and subtitles, in the model's 14 languages (no Slovak) | planned |

## Try it

```
uv run --group voice mse-voicekit serve
```

The first start downloads the model (about 480 MB; a browser then loads about 215 MB of it, once). `mse-voicekit download` gets it ahead of time, `mse-voicekit download --from FOLDER` copies it from a folder instead of the internet. It is kept in the user's data folder, or in `MSE_VOICEKIT_HOME`.

Teach your words, press "Test the words" and see. Teach in the place where you will speak: words taught in a quiet room are often not understood in a noisy one.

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

Short words, and words that differ in one sound, are the hard ones. Single words work better than sentences: let the app ask step by step.

## In a web app

Serve the folder `mse_voicekit.WEB_DIR` and, next to its files, `mse_voicekit.model.folder("model")` as `model/` and `mse_voicekit.model.folder("runtime")` as `runtime/`, with the headers in `mse_voicekit.policy.HEADERS`. Then:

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

Status is `match`, `unsure` (two words are about as likely), `later` (surely this word, but it isn't in `only`), `none` (not understood) or `silent`. Always show that the microphone is on, and always offer an undo.

Browsers give the microphone only to pages from `https://` or from the same computer (`localhost`).

## Privacy

- Sound is only ever in memory, and dropped once the model has looked at it. Nothing is recorded.
- Kept, in that browser only, are the model's notes about each taught word. They describe one person's voice, and part of the sound might be rebuilt from them: treat them as personal data. "Forget all these words" deletes them.
- The pages tell the browser to refuse connections to anywhere else.
- They are not used, and must not be used, to recognise who is speaking.

## How it works

The model is the listening half of [Cohere Transcribe 2 Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano), [converted for browsers](https://huggingface.co/rjwittams/cohere-transcribe-2-nano-onnx-q4) by Robert Wittams, whose [Earshot](https://github.com/rjwittams/earshot) showed the way; the idea of trying it came from Simon Willison's [cohere-transcribe-ui](https://github.com/simonw/cohere-transcribe-ui) and [his post about it](https://simonwillison.net/2026/Dec/7/transcribe-2/). It turns every 80 ms of sound into a row of numbers. A new word is compared with the taught recordings, letting either run faster or slower (dynamic time warping), and the nearest wins if it is near enough and clearly nearer than the next. Nothing is trained, so teaching takes effect at once.

| File in `mse_voicekit/web/` | |
| --- | --- |
| `voice.js` | What an app uses: one person's words, teaching and understanding |
| `compare.js` | Finding the speech in a recording, and comparing sounds |
| `listen.js`, `listen-worklet.js` | Hands-free listening |
| `sound.js` | Hold to speak |
| `engine-worker.js` | Runs the model |
| `index.html`, `teach.js`, `texts.js` | The teach page |
| `words.json` | CodeZoo's commands, the list used when no other is given |
| `codezoo.js` | What CodeZoo loads |

Licence: Apache-2.0, with third-party parts named in [NOTICE](NOTICE).
