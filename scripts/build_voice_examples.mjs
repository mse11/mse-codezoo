// Makes the ready-made examples of mse-voicekit's words (packages/mse-voicekit, web/ready.js), so
// nobody has to teach a word before using it. CodeZoo's natural voices say every word of
// words.json in five ways, and the speech model's notes about each are kept, not the sound.
//
//   node scripts/build_voice_examples.mjs              only words that have no examples yet
//   node scripts/build_voice_examples.mjs --all        every word anew (about 10 minutes a language)
//   node scripts/build_voice_examples.mjs --lang sk    one language
//
// Needs the voices (codezoo voices download) and the model (mse-voicekit download) on this
// computer. The voices' licences allow it: Slovak lili is CC0, made from a CC BY 4.0 voice (named
// in NOTICE), English ljspeech is public domain. Another voice: read its MODEL_CARD first.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kit = path.join(root, "packages", "mse-voicekit", "mse_voicekit", "web");
const app = path.join(root, "mse_codezoo", "web");
const vendor = path.join(app, "vendor");
const load = (...parts) => import(pathToFileURL(path.join(...parts)).href);
const option = (name) => process.argv[process.argv.indexOf(name) + 1];

// where profiles.default_home() and model.home() keep them
const home = os.homedir();
const shared = process.env.XDG_DATA_HOME || path.join(home, ".local", "share");
const codezoo =
  process.env.CODEZOO_HOME ||
  { win32: path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "CodeZoo"), darwin: path.join(home, "Library", "Application Support", "CodeZoo") }[process.platform] ||
  path.join(shared, "codezoo");
const voicekit =
  process.env.MSE_VOICEKIT_HOME ||
  path.join({ win32: process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), darwin: path.join(home, "Library", "Application Support") }[process.platform] || shared, "mse-voicekit");
const voices = path.join(codezoo, "voices");
const model = path.join(voicekit, "model");

const VOICES = { sk: { name: "sk_SK-lili-medium", reads: "sk" }, en: { name: "en_US-ljspeech-medium", reads: "en-us" } };
// how slowly it is said, then how much the sound is sped up, which raises the voice too (as the
// animals' voices in speech.js): nearer to a child's. Said slower first, so it isn't too short.
const WAYS = [[1, 1], [1.3, 1], [0.85, 1], [1.25, 1.15], [1.45, 1.3]];

const { RATE, levelled, speech } = await load(kit, "compare.js");
const { logMel } = await load(kit, "earshot", "features.js");
const { padded } = await load(kit, "sound.js");
const { createPhonemizer } = await load(app, "phonemizer.js");
const ort = await load(vendor, "onnxruntime", "ort.wasm.min.js");
const runtime = (name) => pathToFileURL(path.join(vendor, "onnxruntime", name)).href;
ort.env.wasm.wasmPaths = { mjs: runtime("ort-wasm-simd-threaded.js"), wasm: runtime("ort-wasm-simd-threaded.wasm") };
ort.env.wasm.numThreads = 1; // Node can't start its threads
const bytes = (...parts) => new Uint8Array(fs.readFileSync(path.join(...parts)));

const create = createRequire(import.meta.url)(path.join(vendor, "piper-phonemize", "piper_phonemize.js"));
const [wasm, espeak] = ["piper_phonemize.wasm", "piper_phonemize.data"].map((name) => bytes(vendor, "piper-phonemize", name).buffer);
const phonemize = createPhonemizer((print) => create({ print, printErr: () => {}, noInitialRun: true, wasmBinary: wasm, getPreloadedPackage: () => espeak }));

// as tts-worker.js speaks
async function speaker({ name, reads }) {
  const config = JSON.parse(fs.readFileSync(path.join(voices, `${name}.onnx.json`), "utf8"));
  const session = await ort.InferenceSession.create(bytes(voices, `${name}.onnx`));
  const map = config.phoneme_id_map;
  return async (text, pace) => {
    const ids = [];
    for (const line of await phonemize(reads, `${text}.`)) {
      ids.push(...map["^"], ...map._);
      for (const one of JSON.parse(line).phonemes) if (map[one]) ids.push(...map[one], ...map._);
      ids.push(...map.$);
    }
    const out = await session.run({
      input: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor("float32", Float32Array.from([config.inference.noise_scale, pace, config.inference.noise_w]), [3]),
    });
    return { samples: out[session.outputNames[0]].data, rate: config.audio.sample_rate };
  };
}

// to the model's 16 kHz, played `up` times as fast (a windowed sinc filter: no false high tones)
function resample({ samples, rate }, up) {
  const step = (rate * up) / RATE;
  const cut = Math.min(1, 1 / step);
  const reach = 16 / cut;
  return Float32Array.from({ length: Math.floor(samples.length / step) }, (_, i) => {
    const at = i * step;
    let [sum, weights] = [0, 0];
    for (let j = Math.max(0, Math.ceil(at - reach)); j <= Math.min(samples.length - 1, at + reach); j++) {
      const x = Math.PI * (at - j) * cut;
      const weight = (x ? Math.sin(x) / x : 1) * (0.5 + 0.5 * Math.cos((Math.PI * (at - j)) / reach));
      sum += samples[j] * weight;
      weights += weight;
    }
    return sum / weights;
  });
}

const mel = new Float32Array(bytes(kit, "earshot", "mel_filters.bin").buffer);
const encoder = await ort.InferenceSession.create(bytes(model, "encoder.onnx"), {
  externalData: [{ path: "encoder.onnx.data", data: bytes(model, "encoder.onnx.data") }],
  logSeverityLevel: 3,
});
// as voice.js and engine-worker.js do it
async function features(sound) {
  const said = speech(sound);
  if (!said) return null;
  const { data: input, frames } = logMel(padded(said), mel);
  const { h_ts: out } = await encoder.run({ features: new ort.Tensor("float32", input, [1, frames, 128]) }, ["h_ts"]);
  const [, count, size] = out.dims;
  return { frames: count, size, data: Float32Array.from(out.data) };
}

// each frame as whole numbers from -127 to 127 (unpack in ready.js brings it to length 1 again)
function packed({ frames, size, data }) {
  return Array.from({ length: frames }, (_, t) => {
    const frame = data.subarray(t * size, (t + 1) * size);
    const top = frame.reduce((most, v) => Math.max(most, Math.abs(v)), 0) || 1;
    return Buffer.from(Int8Array.from(frame, (v) => Math.round((v / top) * 127)).buffer);
  });
}

const folder = path.join(kit, "examples");
fs.mkdirSync(folder, { recursive: true });
const lists = JSON.parse(fs.readFileSync(path.join(kit, "words.json"), "utf8"));
for (const { language, commands } of lists.filter(({ language }) => !process.argv.includes("--lang") || language === option("--lang"))) {
  const voice = VOICES[language];
  const [listFile, dataFile] = ["json", "bin"].map((end) => path.join(folder, `${language}.${end}`));
  const kept = {}; // word -> {counts, bytes}
  let mean = null; // the average frame of the first build: what is kept was measured from it
  if (!process.argv.includes("--all") && fs.existsSync(listFile) && fs.existsSync(dataFile)) {
    const old = JSON.parse(fs.readFileSync(listFile, "utf8"));
    const all = fs.readFileSync(dataFile);
    let at = old.size * 4;
    mean = all.subarray(0, at);
    for (const [word, counts] of Object.entries(old.words)) {
      const length = counts.reduce((sum, n) => sum + n, 0) * old.size;
      kept[word] = { counts, bytes: [all.subarray(at, at + length)] };
      at += length;
    }
  }
  const missing = [...new Set(commands.map(({ say }) => say))].filter((word) => !kept[word]);
  const say = missing.length ? await speaker(voice) : null;
  const made = [];
  for (const word of missing) {
    for (const [pace, up] of WAYS) {
      const heard = await features(resample(await say(word, pace), up));
      if (heard) made.push({ word, heard });
      else console.warn(`${language}: “${word}” (${pace}, ${up}) was silent and is left out`);
    }
    console.log(`${language}: ${word}`);
  }
  if (made.length) {
    const from = mean && Float64Array.from(new Float32Array(Uint8Array.from(mean).buffer));
    const level = levelled(made.map(({ heard }) => heard), from);
    mean ??= Buffer.from(Float32Array.from(level.mean).buffer);
    if (mean.length !== made[0].heard.size * 4) throw new Error("another model: run with --all");
    level.sounds.forEach((sound, i) => {
      const entry = (kept[made[i].word] ??= { counts: [], bytes: [] });
      entry.counts.push(sound.frames);
      entry.bytes.push(...packed(sound));
    });
  }
  // in the order of words.json; words no longer there are left out
  const words = [...new Set(commands.map(({ say: word }) => word))].filter((word) => kept[word]);
  fs.writeFileSync(dataFile, Buffer.concat([mean, ...words.flatMap((word) => kept[word].bytes)]));
  const list = { voice: voice.name, size: mean.length / 4, words: Object.fromEntries(words.map((word) => [word, kept[word].counts])) };
  fs.writeFileSync(listFile, `${JSON.stringify(list)}\n`);
  console.log(`${language}: ${words.length} words, ${made.length} new examples, ${(fs.statSync(dataFile).size / 1e6).toFixed(1)} MB`);
}
