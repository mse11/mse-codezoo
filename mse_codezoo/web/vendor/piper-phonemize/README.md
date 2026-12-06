# Piper phonemizer, WebAssembly build (vendored)

Third-party code, copied unchanged: it turns text into the phonemes a Piper voice speaks,
in the browser (`tts-worker.js`). It is espeak-ng with Piper's phonemizer, built for
WebAssembly. Do not edit these files; replace them with a newer build instead.

| | |
| --- | --- |
| Projects | [espeak-ng](https://github.com/espeak-ng/espeak-ng) (GPL-3.0-or-later), [piper-phonemize](https://github.com/rhasspy/piper-phonemize) (MIT), built for WebAssembly by [piper-wasm](https://github.com/diffusion-studio/piper-wasm) (MIT, the build steps of [wide-video/piper-wasm](https://github.com/wide-video/piper-wasm)) |
| Version | npm `@diffusionstudio/piper-wasm` 1.0.0 |
| Licence | **GPL-3.0-or-later** as a whole, because espeak-ng is: full text in [COPYING](COPYING). Its `package.json` says MIT, which covers only the build scripts. |
| Source | `https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/` (jsDelivr's copy of the npm package). The source code: the projects above; the exact build steps are in the piper-wasm repository's README. |
| Files | `piper_phonemize.js`, `piper_phonemize.wasm`, `piper_phonemize.data` (espeak-ng's language data), `package.json`, `COPYING` (the GPL-3.0 text) |
| SHA-256 | `piper_phonemize.js` fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b<br>`piper_phonemize.wasm` b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6<br>`piper_phonemize.data` 29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c |
| Changes | None. `tts-worker.js` loads `piper_phonemize.js` as a module by adding `export default createPiperPhonemize;` when it reads it; the file itself is not changed. |

Because of espeak-ng, CodeZoo together with these files is a combined program under the GNU
GPL version 3 or later (see the root `NOTICE`); CodeZoo's own files stay Apache-2.0.

## Updating

1. Copy the three files of the new build over these.
2. Update the version and checksums above, and in the root README's third-party list.
3. Check a Slovak and an English sentence as in `../onnxruntime/README.md`.
