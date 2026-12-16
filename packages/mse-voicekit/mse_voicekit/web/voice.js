// One person's words, and understanding them: what an app uses. A word that comes with
// ready-made examples (ready.js) is understood at once; the person's own recordings of a word
// take their place.
//
//   import { createVoice } from ".../voice.js";
//   const voice = createVoice({ commands: [{id: "step", say: "krok"}, …], language: "sk", person: "1" });
//   await voice.open();                     the words this person taught before, and the ready-made ones
//   await voice.load("auto", (got, total) => …);   the model (a big download, once)
//   const {status, id} = await voice.understand(sound, { only: ["1", "2", "3"] });
//
// sound: a recording (Blob), or 16 kHz mono samples (Float32Array, from listen.js). status:
// "match" (do it), "unsure" (id or next), "later" (surely id, which isn't in `only`), "none"
// (say it again), "silent" (nobody spoke).
//
// Sound is only ever in memory. What is kept, in this browser, are the model's notes about each
// taught word. They describe one person's voice: treat them as personal data.
import { TIMES, makeBook, speech, understand } from "./compare.js";
import { readyExamples } from "./ready.js";
import { decode, padded } from "./sound.js";

const DATABASE = "mse-voicekit";

function storage(mode, work) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DATABASE, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("people");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const deal = open.result.transaction("people", mode);
      const job = work(deal.objectStore("people"));
      deal.oncomplete = () => { open.result.close(); resolve(job.result); };
      deal.onerror = deal.onabort = () => { open.result.close(); reject(deal.error); };
    };
  });
}

// Deletes everything kept about a person, in every language (they left the app).
export function forgetPerson(person) {
  return storage("readwrite", (store) => {
    const all = store.getAllKeys();
    all.onsuccess = () => {
      for (const key of all.result) if (key.slice(key.indexOf(":") + 1) === person) store.delete(key);
    };
    return all;
  });
}

export function createVoice({ commands, language, person }) {
  const key = `${language}:${person}`;
  const groups = Object.fromEntries(commands.map(({ id, group = "" }) => [id, group]));
  const start = Object.fromEntries(commands.map(({ id, say }) => [id, say]));
  let examples = {}; // word id -> [features]
  let order = []; // word ids as they were recorded, for taking one back
  let prepared = null; // the ready-made examples of this language: {mean, words: {word: [features]}}
  let book = null; // made when it is needed: comparing all recordings takes a moment
  let worker = null;
  let nextId = 0;
  const waiting = new Map();

  const save = () => storage("readwrite", (store) => store.put({ words: voice.words, examples, order }, key));
  const own = (id) => (examples[id]?.length || 0) >= TIMES;
  // the ready-made examples of the word a person says for this command; none once they taught it
  const readyFor = (id) => (own(id) ? null : prepared?.words[voice.words[id]] ?? null);
  function ready() {
    if (book) return book;
    const mine = Object.fromEntries(voice.ids.filter(own).map((id) => [id, examples[id]]));
    const list = voice.ids.flatMap((id) => (readyFor(id) || []).map((sound) => ({ id, sound })));
    const base = list.length ? { mean: prepared.mean, list } : null;
    return (book = makeBook(mine, (a, b) => groups[a] === groups[b], base));
  }
  async function changed() {
    book = null;
    await save();
  }
  function ask(message) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      if (!worker) return reject(new Error("the model isn't loaded"));
      waiting.set(id, { resolve, reject });
      worker.postMessage({ id, ...message });
    });
  }
  // {features, ms}, or null when nobody spoke
  async function listenTo(sound) {
    const said = speech(sound instanceof Float32Array ? sound : await decode(sound));
    if (!said) return null;
    const { frames, size, data, ms } = await ask({ type: "features", audio: padded(said) });
    return { features: { frames, size, data }, ms };
  }

  const voice = {
    ids: commands.map(({ id }) => id),
    words: { ...start }, // id -> the word this person says for it
    start,
    device: "", // where the model runs: "webgpu", "wasm", or "" before it is loaded
    group: (id) => groups[id],
    times: (id) => examples[id]?.length || 0,
    // understood with ready-made examples (not yet with the person's own)
    isReady: (id) => readyFor(id) !== null,
    // could be ready-made again: the word this command started with has examples
    hasReady: (id) => Boolean(prepared?.words[start[id]]),
    // every word can be understood
    taught: () => voice.ids.every((id) => own(id) || voice.isReady(id)),
    // the words that can be understood already
    known: () => voice.ids.filter((id) => own(id) || voice.isReady(id)),
    // words that sound too alike, and single bad recordings (compare.js, makeBook)
    advice() {
      const { mixed = [], doubtful = [] } = (voice.taught() && ready()) || {};
      return { mixed, doubtful };
    },
    last: () => order.at(-1) ?? null,

    // also again later: the words may have been taught on another page meanwhile
    async open() {
      prepared = await readyExamples(language);
      const kept = await storage("readonly", (store) => store.get(key)).catch(() => null);
      Object.assign(voice.words, start);
      const known = (id) => id in start; // the app's list may have changed since
      examples = Object.fromEntries(Object.entries(kept?.examples || {}).filter(([id]) => known(id)));
      order = (kept?.order || []).filter(known);
      for (const [id, word] of Object.entries(kept?.words || {})) if (known(id)) voice.words[id] = word;
      book = null;
    },
    // device: "auto" (the graphics card if it can) or "wasm" (the processor)
    async load(device = "auto", progress = () => {}) {
      voice.close();
      worker = new Worker(new URL("./engine-worker.js", import.meta.url), { type: "module" });
      worker.addEventListener("message", ({ data }) => {
        if (data.type === "progress") return progress(data.got, data.total);
        const job = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.ok) job?.resolve(data);
        else job?.reject(new Error(data.error));
      });
      worker.addEventListener("error", (event) => {
        for (const job of waiting.values()) job.reject(new Error(event.message || "the worker could not start"));
        waiting.clear();
      });
      const got = await ask({ type: "load", device });
      voice.device = got.device;
      return got;
    },
    close() {
      worker?.terminate();
      worker = null;
      voice.device = "";
      for (const job of waiting.values()) job.reject(new Error("the model was stopped"));
      waiting.clear();
    },

    // keeps one more recording's features for a word; false when nobody spoke
    async teach(id, sound) {
      const heard = await listenTo(sound);
      if (!heard) return false;
      (examples[id] ??= []).push(heard.features);
      order.push(id);
      await changed();
      return true;
    },
    async understand(sound, { only = null } = {}) {
      const heard = await listenTo(sound);
      if (!heard) return { status: "silent", id: null, ms: 0 };
      return { ...understand(ready(), heard.features, only), ms: heard.ms };
    },
    async takeBack() {
      const id = order.pop();
      examples[id]?.pop();
      await changed();
      return id;
    },
    // drops one recording, so only that one is said again
    async drop(id, index) {
      examples[id].splice(index, 1);
      order.splice(order.lastIndexOf(id), 1);
      await changed();
    },
    // another word for a command, or the same one taught anew; no word: the one it started with,
    // ready-made again where there are examples
    async change(id, word) {
      voice.words[id] = word || start[id];
      delete examples[id];
      order = order.filter((other) => other !== id);
      await changed();
    },
    async forget() {
      await storage("readwrite", (store) => store.delete(key));
      voice.words = { ...start };
      examples = {};
      order = [];
      book = null;
    },
  };
  return voice;
}
