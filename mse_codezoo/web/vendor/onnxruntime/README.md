# ONNX Runtime Web (vendored)

Third-party code, copied unchanged so the natural voice runs in the browser without any
network (`tts-worker.js` runs a Piper voice model with it). Do not edit these files; replace
them with a newer release instead.

| | |
| --- | --- |
| Project | ONNX Runtime Web, <https://onnxruntime.ai/> (<https://github.com/microsoft/onnxruntime>) |
| Version | 1.31.1 (npm `onnxruntime-web`) |
| Licence | MIT (the header of `ort.wasm.min.mjs`), full text in [LICENSE](LICENSE) |
| Source | `https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/` (jsDelivr's copy of the npm package) |
| Files | `ort.wasm.min.js` (the CPU-only WebAssembly build), `ort-wasm-simd-threaded.js` and `ort-wasm-simd-threaded.wasm` (what it loads), `LICENSE` (written from the MIT header: the npm package carries no licence file), `package.json` (says the `.js` files are modules, for Node) |
| SHA-256 | `ort.wasm.min.js` c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234<br>`ort-wasm-simd-threaded.js` 30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3<br>`ort-wasm-simd-threaded.wasm` 4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d |
| Changes | The contents are unchanged. The two modules are renamed from `.mjs` to `.js` (`ort.wasm.min.mjs`, `ort-wasm-simd-threaded.mjs` in the package): some web servers, `python -m http.server` on Windows among them, send `.mjs` as plain text, and browsers then refuse to run it. `tts-worker.js` tells the runtime the helper's name (`env.wasm.wasmPaths`). |

It needs WebAssembly SIMD (Chrome and Edge 91, Firefox 89, Safari 16.4 and newer); older
browsers keep the device's own voice (`neural-voice.js` checks first).

## Updating

1. Copy the three files of the new release's `dist/` over these, renaming the two `.mjs` to `.js`.
2. Update the version and checksums above, and in the root README's third-party list.
3. Run `uv run codezoo serve --open` with a voice in the voices folder, turn on Read aloud
   and check that a goal is read with the natural voice.
