// The natural voice in the browser (tts-worker.js does the work, off the main thread).
// speech.js asks: is the language's voice ready? If not, prepare() starts loading it (the
// model comes once from CodeZoo's own server and stays in the browser's cache) and the
// device's own voice speaks meanwhile; once it is ready, say() gives a WAV sound to play.
//
//   supported()               this browser can run it (module workers, WebAssembly SIMD)
//   prepare(voice)            start loading a voice: {name, model, config} (urls); a
//                             promise of true once it is ready (false if it can't be)
//   ready(voice)              the voice is loaded
//   loading(voice)            the voice is being loaded now
//   say(voice, text, pace)    → Promise of a WAV Blob

let worker = null;
let nextId = 0;
const waiting = new Map(); // id -> {resolve, reject}
const state = new Map(); // voice name -> "loading" | "ready" | "failed"
const loads = new Map(); // voice name -> the promise prepare() gave

// A tiny WebAssembly module that uses a SIMD instruction: it only validates where the
// browser has WebAssembly SIMD, which the engine needs (Chrome 91, Firefox 89, Safari 16.4)
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

let support = null;
export function supported() {
  if (support === null) {
    try {
      support =
        typeof Worker !== "undefined" &&
        typeof WebAssembly === "object" &&
        WebAssembly.validate(SIMD_TEST) &&
        typeof BigInt64Array !== "undefined";
    } catch {
      support = false;
    }
  }
  return support;
}

function ask(message) {
  if (!worker) {
    worker = new Worker(new URL("./tts-worker.js", import.meta.url), { type: "module" });
    worker.addEventListener("message", (event) => {
      const { id, ok, wav, error } = event.data || {};
      const job = waiting.get(id);
      if (!job) return;
      waiting.delete(id);
      if (ok) job.resolve(wav);
      else job.reject(new Error(error || "the voice failed"));
    });
    worker.addEventListener("error", () => {
      // the worker itself couldn't start (an old browser without module workers)
      support = false;
      for (const job of waiting.values()) job.reject(new Error("no voice worker"));
      waiting.clear();
    });
  }
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, ...message });
  });
}

const absolute = (voice) => ({
  name: voice.name,
  model: new URL(voice.model, document.baseURI).href,
  config: new URL(voice.config, document.baseURI).href,
});

export function ready(voice) {
  return Boolean(voice) && state.get(voice.name) === "ready";
}

export function loading(voice) {
  return Boolean(voice) && state.get(voice.name) === "loading";
}

export function prepare(voice) {
  if (!voice || !supported()) return Promise.resolve(false);
  if (!loads.has(voice.name)) {
    state.set(voice.name, "loading");
    const done = (outcome) => {
      state.set(voice.name, outcome ? "ready" : "failed"); // failed: the device's voice keeps speaking
      window.dispatchEvent(new Event("codezoo-voices")); // tooltips say how the voice is
      return outcome;
    };
    loads.set(voice.name, ask({ type: "load", voice: absolute(voice) }).then(() => done(true), () => done(false)));
    window.dispatchEvent(new Event("codezoo-voices"));
  }
  return loads.get(voice.name);
}

export async function say(voice, text, pace) {
  const wav = await ask({ type: "speak", voice: absolute(voice), text, pace });
  return new Blob([wav], { type: "audio/wav" });
}
