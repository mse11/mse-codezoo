// The speech model's listening half in a module worker, so the page never stutters.
//
// in:  {id, type: "load", device}      device: "auto" (the graphics card if it can) or "wasm"
//      {id, type: "features", audio}   audio: 16 kHz mono Float32Array
// out: {id, ok: true, ...result} | {id, ok: false, error} | {type: "progress", got, total}
//      "features" gives {frames, size, data}: `size` numbers for every 80 ms of sound
import { logMel } from "./earshot/features.js";
import { fetchCached, pruneStore, storeName } from "./earshot/modelstore.js";
import * as ort from "./runtime/ort.webgpu.min.mjs";

const here = (path) => new URL(path, import.meta.url).href;
const MODEL = here("./model/");
ort.env.wasm.wasmPaths = here("./runtime/");

let mel = null; // the filters that turn sound into what the model takes
let encoder = null;
let queue = Promise.resolve(); // one job at a time

async function load(device) {
  const manifest = await (await fetchOk(`${MODEL}manifest.json`)).json();
  mel = new Float32Array(await (await fetchOk(here("./earshot/mel_filters.bin"))).arrayBuffer());
  const adapter = device !== "wasm" && "gpu" in navigator ? await navigator.gpu.requestAdapter().catch(() => null) : null;
  const provider = adapter ? "webgpu" : "wasm";
  navigator.storage?.persist?.().catch(() => {}); // please don't throw the model away
  let problem = "";
  if (adapter?.features.has("shader-f16")) {
    try {
      encoder = await session("encoder-fp16.onnx", provider, manifest);
    } catch (error) {
      problem = String(error?.message || error); // the bigger one works everywhere
    }
  }
  encoder ??= await session("encoder.onnx", provider, manifest);
  const keep = Object.entries(manifest.files).map(([name, { sha256 }]) => storeName(MODEL + name, sha256));
  pruneStore(new Set(keep), MODEL); // an older model's files
  await features(new Float32Array(16000)); // the first run is slow: not the person's first word
  return { device: provider, problem };
}

async function fetchOk(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

async function session(name, provider, manifest) {
  const names = [name, `${name}.data`];
  const total = names.reduce((sum, n) => sum + manifest.files[n].size, 0);
  const got = names.map(() => 0);
  const [graph, weights] = await Promise.all(
    names.map(async (n, i) => {
      const progress = (bytes) => {
        got[i] = bytes;
        self.postMessage({ type: "progress", got: got[0] + got[1], total });
      };
      return (await fetchCached(MODEL + n, manifest.files[n].sha256, progress)).buf;
    }),
  );
  return ort.InferenceSession.create(graph, {
    executionProviders: [provider],
    externalData: [{ path: names[1], data: weights }],
    logSeverityLevel: 3,
  });
}

async function features(audio) {
  const { data, frames } = logMel(audio, mel);
  const input = new ort.Tensor("float32", data, [1, frames, 128]);
  const out = await encoder.run({ features: input }, ["h_ts"]);
  try {
    const [, count, size] = out.h_ts.dims;
    return { frames: count, size, data: Float32Array.from(await out.h_ts.getData()) };
  } finally {
    out.h_ts.dispose?.();
  }
}

self.addEventListener("message", ({ data: job }) => {
  queue = queue.then(async () => {
    const start = performance.now();
    try {
      const result = job.type === "load" ? await load(job.device) : await features(job.audio);
      self.postMessage({ id: job.id, ok: true, ...result, ms: performance.now() - start }, result.data ? [result.data.buffer] : []);
    } catch (error) {
      self.postMessage({ id: job.id, ok: false, error: String(error?.message || error) });
    }
  });
});
