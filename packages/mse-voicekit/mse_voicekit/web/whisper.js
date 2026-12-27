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
// UNSURE better asked again. heard: "sentence", "unclear" or "noise" (then nothing should be
// done, whatever the meaning); fit and quiet: the numbers behind that. top: the best three meanings, [{text, meaning, behind}] (behind:
// how far after the winner, in margin's units); ms and threads: how long it took, on how many.
// The model is made on the computer first: `mse-voicekit download --sentences sk` (sentences.py).
//
// Nothing is learned and nothing is kept but the model: the sound is only ever in memory.

export const UNSURE = 1;

// One of the allowed sentences always fits best, whatever the sound: hiss was "krok", clearly
// ahead. So first: does it fit at all (fit)? And the more it sounds as if nobody spoke (quiet,
// Whisper's "nobody speaks"), the better it has to (noisy). Measured on computer voices, made
// noises and recorded animals, by language because each model has its own scale
// (experiments/voice-sentences/README.md).
// easy: the limit for a sentence marked so ({easy: true}), whatever `quiet` says: one that does no
// harm when it is wrong and that noise and talk don't come near ("mode menu").
const CLEAR = { sk: { fit: -2.8, quiet: -11.8, noisy: -1.5, easy: -4.5 }, en: { fit: -2, quiet: -1, noisy: -2 } };

// Whisper's free text as a child meant it: the model often says a short text again and again
// ("zlatý kľúč; zlatý kľúč; zlatý k"), and ends it like a sentence
export function tidyText(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const plain = words.map((word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
  let end = words.length;
  for (let size = 1; size <= words.length / 2; size++) {
    // one word again may be meant ("hop hop"); five times isn't
    if (words.length < size * (size === 1 ? 5 : 2)) continue;
    const rest = plain.slice(size);
    const same = rest.filter((word, i) => word === plain[i % size] || (i === rest.length - 1 && word && plain[i % size].startsWith(word))).length;
    if (same < rest.length * 0.7) continue;
    end = size;
    break;
  }
  return words.slice(0, end).join(" ").replace(/;/g, ",").replace(/[\s.,:]+$/, "");
}
// "never mind" fits the sound at least so well, a text said never came near it (-3.2 at best;
// computer voices, Slovak)
const CANCEL = -2.2;
// a freely said text less likely than this (the average token's log-probability) wasn't one
const FREE = -1.2;

// -> "noise", "unclear" (speech, but no allowed sentence) or "sentence"
export function whatWasHeard(language, { meaning, fit, quiet, easy = false }) {
  const limit = CLEAR[language] || CLEAR.en;
  if (easy && meaning !== null && fit >= (limit.easy ?? limit.fit)) return "sentence";
  if (quiet > limit.quiet && fit < limit.noisy) return "noise";
  return meaning === null || fit < limit.fit ? "unclear" : "sentence";
}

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
    // allowed: [{text, meaning, easy}]; the same list as the last time isn't sent again
    async choose(sound, allowed) {
      const key = JSON.stringify(allowed);
      const samples = Float32Array.from(sound);
      const got = await ask(
        { type: "choose", sound: samples, key, ...(key === lastKey ? {} : { sentences: allowed }) },
        [samples.buffer],
      );
      lastKey = key;
      const { meaning, text, margin, fit, quiet, top, ms, threads } = got;
      return { heard: whatWasHeard(language, { ...got, easy: allowed.some((one) => one.easy && one.meaning === meaning) }), meaning, text, margin, fit, quiet, top, ms, threads };
    },
    // What was said, freely, for a text or a name: {heard: "speech", "cancel" (one of the
    // sentences in `cancel`) or "noise", text, fit, quiet}. Phrases come out well, single words
    // often not: whoever asked should see the text and be able to say it again.
    async dictate(sound, { cancel = [] } = {}) {
      if (cancel.length) {
        const got = await api.choose(sound, cancel.map((text) => ({ text, meaning: text })));
        if (got.fit > CANCEL) return { ...got, heard: "cancel" };
      }
      const samples = Float32Array.from(sound);
      const got = await ask({ type: "dictate", sound: samples }, [samples.buffer]);
      const text = tidyText(got.text);
      const { fit, quiet, ms } = got;
      // a hiss comes out as one letter
      return { heard: text.length > 1 && fit > FREE ? "speech" : "noise", text, fit, quiet, ms };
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
