// The natural voice's engine as the browser worker uses it (web/tts-worker.js), headless:
// the vendored Piper phonemizer reads a Slovak and an English sentence, and, given a voice
// file, the vendored ONNX Runtime Web speaks a Slovak sentence with it. Prints JSON for
// tests/test_voice.py.
// Run: node tts_engine.mjs [path/to/sk_SK-....onnx]

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const vendor = path.resolve(here, "..", "..", "mse_codezoo", "web", "vendor");
const [voiceFile] = process.argv.slice(2);

const create = createRequire(import.meta.url)(path.join(vendor, "piper-phonemize", "piper_phonemize.js"));
let lines = [];
const phonemizer = await create({
  print: (line) => lines.push(line),
  printErr: () => {},
  locateFile: (file) => path.join(vendor, "piper-phonemize", file),
  noInitialRun: true,
});
const phonemize = (language, text) => {
  lines = [];
  phonemizer.callMain(["-l", language, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
  return { phonemes: lines.flatMap((line) => JSON.parse(line).phonemes) };
};

const out = {
  sk: phonemize("sk", "Mňam! Ďakujem."),
  en: phonemize("en-us", "Hello, programmer!"),
};
out.again = phonemize("sk", "Mňam! Ďakujem.");

if (voiceFile) {
  const ort = await import(pathToFileURL(path.join(vendor, "onnxruntime", "ort.wasm.min.js")).href);
  const runtime = (name) => pathToFileURL(path.join(vendor, "onnxruntime", name)).href;
  ort.env.wasm.wasmPaths = { mjs: runtime("ort-wasm-simd-threaded.js"), wasm: runtime("ort-wasm-simd-threaded.wasm") };
  ort.env.wasm.numThreads = 1;
  const config = JSON.parse(fs.readFileSync(`${voiceFile}.json`, "utf8"));
  const map = config.phoneme_id_map;
  const { phonemes } = phonemize(config.espeak.voice, "Ahoj, programátor!");
  const ids = [...map["^"], ...map["_"]];
  for (const p of phonemes) if (map[p]) ids.push(...map[p], ...map["_"]);
  ids.push(...map["$"]);
  const session = await ort.InferenceSession.create(fs.readFileSync(voiceFile));
  const result = await session.run({
    input: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor("float32", Float32Array.from([config.inference.noise_scale, 1.05, config.inference.noise_w]), [3]),
  });
  const samples = result[session.outputNames[0]].data;
  let loudest = 0;
  for (const sample of samples) loudest = Math.max(loudest, Math.abs(sample));
  out.speech = { seconds: samples.length / config.audio.sample_rate, loudest };
}
console.log(JSON.stringify(out));
