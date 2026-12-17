// Whole spoken sentences: which of the sentences allowed now was said. What an app uses for
// "na riadku 2 zmeň krok na 4" instead of one word at a time (voice.js).
//
//   import { createSentences } from ".../whisper.js";
//   const sentences = createSentences({ language: "sk" });
//   if (await sentences.available()) await sentences.load((got, total) => …);   about 80 MB, once
//   const { meaning, text, margin } = await sentences.choose(sound, [{ text: "vymaž 2", meaning: "delete 2" }, …]);
//
// sound: 16 kHz mono samples (Float32Array, from listen.js or sound.js). meaning: the chosen
// sentence's (null when none fits); margin: how far ahead of the next meaning it is, below
// UNSURE better asked again. The model is made on the computer first:
// `mse-voicekit download --sentences sk` (sentences.py).
//
// Nothing is learned and nothing is kept but the model: the sound is only ever in memory.

export const UNSURE = 1;

export function createSentences({ language }) {
  const base = new URL(`./sentences/${language}/`, import.meta.url).href;
  let worker = null;
  let nextId = 0;
  const waiting = new Map();
  let progress = null;
  let lastKey = null;

  function start() {
    worker = new Worker(new URL("./whisper/worker.js", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }) => {
      if (data.type === "progress") return progress?.(data.got, data.total);
      const job = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.ok) job.resolve(data);
      else job.reject(new Error(data.error));
    });
    worker.addEventListener("error", (event) => {
      for (const job of waiting.values()) job.reject(new Error(event.message || "the sentence worker stopped"));
      waiting.clear();
    });
  }
  const ask = (message, transfer = []) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ id, ...message }, transfer);
    });

  const api = {
    language,
    loaded: false,
    // made on this computer (mse-voicekit download --sentences LANGUAGE)
    async available() {
      try {
        return (await fetch(`${base}manifest.json`)).ok; // not HEAD: CodeZoo's server answers only GET
      } catch {
        return false;
      }
    },
    // the processor (WebAssembly): on the graphics cards tried it was slower, with its many small runs
    async load(onProgress, device = "wasm") {
      if (!worker) start();
      progress = onProgress;
      try {
        await ask({ type: "load", base, device });
      } finally {
        progress = null;
      }
      lastKey = null;
      api.loaded = true;
    },
    // allowed: [{text, meaning}]; the same list as the last time isn't sent again
    async choose(sound, allowed) {
      const key = JSON.stringify(allowed);
      const samples = Float32Array.from(sound);
      const got = await ask(
        { type: "choose", sound: samples, key, ...(key === lastKey ? {} : { sentences: allowed }) },
        [samples.buffer],
      );
      lastKey = key;
      return { meaning: got.meaning, text: got.text, margin: got.margin, ms: got.ms };
    },
    close() {
      worker?.terminate();
      worker = null;
      api.loaded = false;
      for (const job of waiting.values()) job.reject(new Error("closed"));
      waiting.clear();
    },
  };
  return api;
}
