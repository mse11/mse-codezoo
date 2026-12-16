// The natural voice's engine as the browser worker uses it (web/tts-worker.js), headless:
// the vendored Piper phonemizer reads a Slovak and an English sentence, and, given a voice
// file, the vendored ONNX Runtime Web speaks a Slovak sentence with it. Also many sentences in
// a row through web/phonemizer.js, which renews the phonemizer in time. Prints JSON for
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

// --- sentence after sentence, as in a long game (web/phonemizer.js) ---
const { createPhonemizer } = await import(pathToFileURL(path.join(vendor, "..", "phonemizer.js")).href);
const file = (name) => new Uint8Array(fs.readFileSync(path.join(vendor, "piper-phonemize", name))).buffer;
const [wasm, data] = [file("piper_phonemize.wasm"), file("piper_phonemize.data")];
let started = 0;
const start = (print) => {
  started += 1;
  return create({ print, printErr: () => {}, noInitialRun: true, wasmBinary: wasm, getPreloadedPackage: () => data });
};
// how many of `times` runs read the text like the first one did
async function inARow(times, text, language = "sk") {
  const run = createPhonemizer(start);
  const first = (await run(language, text)).join();
  let same = first ? 1 : 0;
  for (let i = 1; i < times; i++) if ((await run(language, text)).join() === first) same += 1;
  return same;
}
out.many = { short: await inARow(400, "Krok."), english: await inARow(400, "Step three.", "en-us") };
out.many.started = started;
out.many.long = await inARow(60, "Opička zjedla banán. ".repeat(60));
out.many.veryLong = await inARow(8, "Opička zjedla banán. ".repeat(240));

// an instance that breaks is replaced and the sentence is said; a fault of every instance is told
const broken = { left: 1 };
const breaking = (print) => ({
  callMain: () => {
    if (broken.left-- === 0) throw new Error("null function");
    print("said");
  },
});
const run = createPhonemizer(breaking);
out.broken = [await run("sk", "a"), await run("sk", "b")];
out.hopeless = await createPhonemizer(() => ({ callMain: () => { throw new Error("no"); } }))("sk", "a").catch((error) => error.message);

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
