# Voice trial

Two test pages, not part of the game or the package: can a speech model in the browser tell CodeZoo's commands apart? Background and results: section 5 of [IMPLEMENTATION_PLAN.md](../../IMPLEMENTATION_PLAN.md).

```
uv run python experiments/voice-trial/serve.py
```

Then open <http://localhost:8790/> in Chrome or Edge, press "Load the model", hold the button (or Space) and say the command shown. The first start downloads the model (about 580 MB on disk, because it holds the files for both WebGPU and WebAssembly) into `models/`, which git ignores. No Hugging Face login is needed.

The two pages, linked at the top:

- **The model writes text** (`/`): the model writes what it heard and the nearest command wins. Good for English; Slovak isn't one of its languages.
- **My own words** (`/own.html`): say 25 words three times each, then test them. A word is recognised by its sound, so any language works. Teach in the place where you will use it: words taught in a quiet room are often not understood in a noisy one. "Whose words" keeps up to three people apart; what is kept is the model's notes about each sound (in this browser's IndexedDB), not the recordings, and "Forget all these words" deletes it. Treat it as personal data all the same.

Notes:

- **Privacy.** Sound is processed in the browser's memory and never saved. All files come from this computer, and the server tells the browser to refuse any connection to another one (`POLICY` in `serve.py`). With "Hold and speak" the microphone goes off 15 seconds after the last word. "Keep listening" (hands-free, on the second page) leaves it on until you stop it, with a sign on the page; each word is found by the pause after it, and longer talking is thrown away. Both switch it off while the page is hidden. Only the first start of `serve.py` uses the internet, to fetch the model and its runtime (checked against fixed checksums); nothing about you is sent.
- "Let CodeZoo's voice…" tests without a person. It is a clear adult voice, so real children will be understood less well.
- "Copy the results" puts a table on the clipboard, for a spreadsheet.

| File | What it does |
| --- | --- |
| `serve.py` | Fetches the model once, checks it, serves the page to this computer only |
| `commands.js` | The commands, and matching what was heard to one of them by sound |
| `main.js`, `index.html` | The first page |
| `teach.js` | Finding the speech in a recording, and comparing sounds with the taught ones |
| `own.js`, `own.html` | The second page |
| `listen.js`, `listen-worklet.js` | Hands-free listening: finding single words in what the microphone hears |
| `shared.js`, `style.css` | What both pages use: the model, the microphone, CodeZoo's voice |
| `engine_worker.js` | Runs the model off the page's main thread |
| `earshot/` | Third-party, see below |

## Third-party parts

- `earshot/`: from [Earshot](https://github.com/rjwittams/earshot) by Robert Wittams, commit `4d15745c247f77ca42d6bc1ea5881d629b831dfd`, Apache-2.0 ([LICENSE](earshot/LICENSE)). **Changed:** only the nine speech files from `src/` were taken, the TypeScript types removed with Node's `stripTypeScriptTypes` and the `.ts` imports renamed to `.js`; `asr.js` and `ort.js` load ONNX Runtime from this computer instead of a CDN; three files from `app/assets/` are unchanged. Each changed file says so at its top. `js/guard.js` follows two MIT-licensed projects, whose notices are in [THIRD-PARTY.txt](earshot/THIRD-PARTY.txt).
- The model (downloaded, not in git): [cohere-transcribe-2-nano-onnx-q4](https://huggingface.co/rjwittams/cohere-transcribe-2-nano-onnx-q4), revision `9cc0018099d977756fb517f2f03c118a7661b661`, Apache-2.0, made from Cohere Transcribe 2 Nano.
- ONNX Runtime Web 1.31.1 (downloaded into `models/ort/`, not in git): MIT.
- [cohere-transcribe-ui](https://github.com/simonw/cohere-transcribe-ui) by Simon Willison (Apache-2.0) gave the idea; none of its code is here.

If any of this ships with CodeZoo or in a package of its own, the licences and notices go with it, and `NOTICE` names them.
