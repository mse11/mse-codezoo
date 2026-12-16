// The natural voice, spoken in the browser: a module worker that turns a sentence into a
// WAV sound with a Piper voice (voice.py serves the voice files; neural-voice.js talks to
// this worker). It runs off the page's main thread, so the stage never stutters.
//
//   text ──piper_phonemize (espeak-ng, WebAssembly)──> phonemes ──the voice's phoneme map──>
//   ids ──ONNX Runtime Web (WebAssembly)──> samples ──> WAV
//
// Messages in:  {id, type: "load", voice}               load a voice (its model and config)
//               {id, type: "speak", voice, text, pace}  pace: Piper's length_scale (more = slower)
//    voice: {name, model: url, config: url}
// Messages out: {id, ok: true, wav?: ArrayBuffer}  or  {id, ok: false, error}
//
// Everything comes from CodeZoo's own server: the engine from vendor/, the voices from
// voice-models/. A voice model is kept in the browser's cache (Cache Storage, where the page
// is a secure context: this computer or https), so it is fetched once per device.

import { createPhonemizer } from "./phonemizer.js";
import * as ort from "./vendor/onnxruntime/ort.wasm.min.js";

const VENDOR = new URL("./vendor/", import.meta.url).href;
const CACHE = "codezoo-voices-v1";
// its helper module and the WebAssembly by name: the module ships as .js, not .mjs, so every
// web server (also `python -m http.server` on Windows) sends it as JavaScript
ort.env.wasm.wasmPaths = {
  mjs: `${VENDOR}onnxruntime/ort-wasm-simd-threaded.js`,
  wasm: `${VENDOR}onnxruntime/ort-wasm-simd-threaded.wasm`,
};
// threads need a cross-origin isolated page; one thread is plenty for short sentences
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

let phonemizer = null; // a promise of run(language, text) (phonemizer.js)
const voices = new Map(); // voice name -> a promise of {session, config}
let queue = Promise.resolve(); // one job at a time: the phonemizer isn't re-entrant

self.addEventListener("message", (event) => {
  const job = event.data || {};
  queue = queue.then(() => run(job)).catch(() => {});
});

async function run({ id, type, voice, text, pace }) {
  try {
    const loaded = await loadVoice(voice);
    if (type === "load") return self.postMessage({ id, ok: true });
    const wav = await speak(loaded, text, pace);
    self.postMessage({ id, ok: true, wav }, [wav]);
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error?.message || error) });
  }
}

// --- the voice ------------------------------------------------------------------------------

function loadVoice(voice) {
  if (!voice?.name) return Promise.reject(new Error("no voice"));
  if (!voices.has(voice.name)) {
    const loading = (async () => {
      const config = await (await fetchOk(voice.config)).json();
      const model = await cachedBytes(voice.model);
      const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
      return { session, config };
    })();
    loading.catch(() => voices.delete(voice.name)); // try again next time
    voices.set(voice.name, loading);
  }
  return voices.get(voice.name);
}

async function cachedBytes(url) {
  const store = typeof caches !== "undefined" ? await caches.open(CACHE).catch(() => null) : null;
  let response = store ? await store.match(url) : null;
  if (!response) {
    response = await fetchOk(url);
    if (store) await store.put(url, response.clone()).catch(() => {}); // a full disk: just don't keep it
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function fetchOk(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

// --- text to phonemes -----------------------------------------------------------------------

// piper_phonemize.js is an older kind of script (it defines createPiperPhonemize): it is
// loaded as a module by adding the export, so the worker can stay a module worker
function loadPhonemizer() {
  if (!phonemizer) {
    phonemizer = (async () => {
      const base = `${VENDOR}piper-phonemize/`;
      const bytes = async (file) => (await fetchOk(`${base}${file}`)).arrayBuffer();
      // its files stay in memory: a new instance is started every few sentences
      const [source, wasm, data] = await Promise.all([
        fetchOk(`${base}piper_phonemize.js`).then((response) => response.text()),
        bytes("piper_phonemize.wasm"),
        bytes("piper_phonemize.data"),
      ]);
      const url = URL.createObjectURL(new Blob([`${source}\nexport default createPiperPhonemize;\n`], { type: "text/javascript" }));
      const { default: create } = await import(url);
      URL.revokeObjectURL(url);
      const start = (print) =>
        create({
          print,
          printErr: () => {},
          locateFile: (file) => base + file,
          noInitialRun: true,
          wasmBinary: wasm,
          getPreloadedPackage: () => data,
        });
      return createPhonemizer(start);
    })();
    phonemizer.catch(() => (phonemizer = null));
  }
  return phonemizer;
}

async function phonemeIds(text, config) {
  const phonemize = await loadPhonemizer();
  const lines = await phonemize(config.espeak?.voice || "en-us", text);
  // the voice's own map from phoneme to ids: "^" starts a sentence, "$" ends it, "_" pads
  const map = config.phoneme_id_map;
  const ids = [];
  for (const line of lines) {
    let phonemes;
    try {
      phonemes = JSON.parse(line).phonemes || [];
    } catch {
      continue;
    }
    ids.push(...(map["^"] || []), ...(map["_"] || []));
    for (const phoneme of phonemes) {
      if (map[phoneme]) ids.push(...map[phoneme], ...(map["_"] || []));
    }
    ids.push(...(map["$"] || []));
  }
  return ids;
}

// --- phonemes to sound ----------------------------------------------------------------------

async function speak({ session, config }, text, pace) {
  const ids = await phonemeIds(String(text || ""), config);
  if (ids.length < 3) throw new Error("nothing to say");
  const settings = config.inference || {};
  const feeds = {
    input: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor("float32", Float32Array.from([settings.noise_scale ?? 0.667, pace || settings.length_scale || 1, settings.noise_w ?? 0.8]), [3]),
  };
  if (session.inputNames.includes("sid")) feeds.sid = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
  const result = await session.run(feeds);
  const samples = result[session.outputNames[0]].data;
  return wav(samples, config.audio?.sample_rate || 22050);
}

// 16-bit mono WAV, which every browser plays
function wav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at, word) => [...word].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return buffer;
}
