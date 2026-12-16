// Understanding by example: a child records each word a few times, and a new sound is the word
// whose recordings it is most like. No text and no language: any word works, in any speech.
//
// A sound is a row of features from the speech model's listening half (engine_worker.js,
// "features"): {frames, size, data}. No page in here.
import { RATE } from "./shared.js";

export const TIMES = 3; // recordings per word

// The words the trial teaches: short ones the game puts together step by step
// ("presuň" - "dva" - "päť"), because only what was recorded can be recognised.
export const OWN_WORDS = {
  en: {
    step: "step", left: "left", right: "right", grab: "pick up", repeat: "repeat", goto: "go to", inside: "inside",
    outside: "outside", move: "move", change: "change", delete: "delete", undo: "undo", run: "run", stop: "stop", blocks: "blocks",
    1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten",
  },
  sk: {
    step: "krok", left: "vľavo", right: "vpravo", grab: "zober", repeat: "opakuj", goto: "choď", inside: "dnu",
    outside: "von", move: "presuň", change: "zmeň", delete: "vymaž", undo: "späť", run: "spusti", stop: "stoj", blocks: "bloky",
    1: "jeden", 2: "dva", 3: "tri", 4: "štyri", 5: "päť", 6: "šesť", 7: "sedem", 8: "osem", 9: "deväť", 10: "desať",
  },
};

// --- the sound --------------------------------------------------------------------------------
// The speech in a recording, without the quiet before and after; null when nobody spoke. What
// counts as speech goes by how loud the recording's quiet parts are.
export function speech(audio) {
  const win = RATE / 50; // 20 ms
  const loud = [];
  for (let i = 0; i + win <= audio.length; i += win) {
    let sum = 0;
    for (let j = i; j < i + win; j++) sum += audio[j] * audio[j];
    loud.push(Math.sqrt(sum / win));
  }
  const sorted = [...loud].sort((a, b) => a - b);
  const top = sorted.at(-1) ?? 0;
  if (top < 0.004) return null;
  // (a recording that is speech from end to end has no quiet part: never more than a third of the top)
  const bar = Math.min(Math.max(sorted[Math.floor(sorted.length / 10)] * 1.8, top * 0.04), top * 0.33);
  // a single loud moment is a click of the button, not speech
  const spoken = loud.map((v, i) => v > bar && (loud[i - 1] > bar || loud[i + 1] > bar));
  const first = spoken.indexOf(true);
  const last = spoken.lastIndexOf(true);
  if (first < 0 || last - first < 5) return null;
  const margin = 3;
  return audio.slice(Math.max(0, first - margin) * win, Math.min(loud.length, last + 1 + margin) * win);
}

// --- comparing ----------------------------------------------------------------------------------
// each frame less the average frame of all recordings, at length 1
function level({ frames, size, data }, mean) {
  const out = new Float32Array(frames * size);
  for (let t = 0; t < frames; t++) {
    let sum = 0;
    for (let i = 0; i < size; i++) {
      const v = data[t * size + i] - mean[i];
      out[t * size + i] = v;
      sum += v * v;
    }
    const length = Math.sqrt(sum) || 1;
    for (let i = 0; i < size; i++) out[t * size + i] /= length;
  }
  return { frames, size, data: out };
}
// how far apart two sounds are, letting either run faster or slower (dynamic time warping)
function apart(a, b) {
  const { size } = a;
  let row = new Float64Array(b.frames + 1).fill(Infinity);
  row[0] = 0;
  for (let i = 0; i < a.frames; i++) {
    const next = new Float64Array(b.frames + 1).fill(Infinity);
    for (let j = 1; j <= b.frames; j++) {
      let same = 0;
      for (let k = 0, p = i * size, q = (j - 1) * size; k < size; k++) same += a.data[p + k] * b.data[q + k];
      next[j] = 1 - same + Math.min(row[j], next[j - 1], row[j - 1]);
    }
    row = next;
  }
  return row[b.frames] / (a.frames + b.frames);
}

const middle = (values) => [...values].sort((x, y) => x - y)[values.length >> 1];

// All recordings ({word id: [features]}) made ready to compare with
export function makeBook(examples) {
  const all = Object.entries(examples).flatMap(([id, list]) => list.map((features) => ({ id, features })));
  if (!all.length) return null;
  const { size } = all[0].features;
  const mean = new Float64Array(size);
  let frames = 0;
  for (const { features } of all) {
    frames += features.frames;
    features.data.forEach((v, i) => (mean[i % size] += v));
  }
  for (let i = 0; i < size; i++) mean[i] /= frames;
  const book = { mean, list: all.map(({ id, features }) => ({ id, sound: level(features, mean) })), usual: 0, mixed: [] };
  // each recording against the others: how far apart the same word usually is, and which
  // words are taken for each other
  const same = [];
  const mixed = new Set();
  for (const one of book.list) {
    const order = rank(book, one.sound, one);
    const own = order.find(({ id }) => id === one.id);
    if (!own) continue;
    same.push(own.far);
    const other = order.find(({ id }) => id !== one.id);
    if (other && other.far < own.far * CLEARLY) mixed.add([one.id, other.id].sort().join(" "));
  }
  book.usual = same.length ? middle(same) : 0;
  book.mixed = [...mixed].map((pair) => pair.split(" "));
  return book;
}
// [{id, far}], the nearest word first; `skip`: a recording not to compare with
function rank(book, sound, skip = null) {
  const best = new Map();
  for (const one of book.list) {
    if (one === skip) continue;
    const far = apart(sound, one.sound);
    if (far < (best.get(one.id) ?? Infinity)) best.set(one.id, far);
  }
  return [...best].map(([id, far]) => ({ id, far })).sort((a, b) => a.far - b.far);
}

export const CLEARLY = 1.08; // the next word must be at least this much farther away
export const TOO_FAR = 2.2; // times the usual distance between two recordings of one word

// {status: "match" | "unsure" | "none", id, next, far, clear}: far in usual distances, clear:
// how much farther away the next word is
export function understand(book, features) {
  const [first, second] = rank(book, level(features, book.mean));
  const far = first.far / (book.usual || first.far);
  const clear = second ? second.far / first.far : Infinity;
  const status = far > TOO_FAR ? "none" : clear < CLEARLY ? "unsure" : "match";
  return { status, id: first.id, next: second?.id, far, clear };
}
