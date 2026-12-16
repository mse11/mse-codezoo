// Understanding by example: a person records each word a few times, and a new sound is the word
// whose recordings it is most like. No text and no language: any word works, in any speech.
//
// A sound is a row of features from engine-worker.js: {frames, size, data}. Nothing of the page
// or the browser in here: tests run it in Node.

export const RATE = 16000; // samples a second of every sound
export const TIMES = 3; // recordings per word
export const CLEARLY = 1.08; // the next word must be at least this much farther away
export const NOT_NOW = 1.25; // a word that makes no sense now must be this much nearer than those that do
export const TOO_FAR = 2.2; // times the usual distance between two recordings of one word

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

// All recordings ({word id: [features]}) made ready to compare with; null without any.
// together(a, b): whether two words can come at the same moment (else they can't be mixed up).
//   mixed:    [[id, id]] words taken for each other by most of their recordings
//   doubtful: [{id, index}] single recordings unlike the others of their word: said wrong, or
//             cut off; the word itself is fine
export function makeBook(examples, together = () => true) {
  const all = Object.entries(examples).flatMap(([id, list]) => list.map((features, index) => ({ id, index, features })));
  if (!all.length) return null;
  const { size } = all[0].features;
  const mean = new Float64Array(size);
  let frames = 0;
  for (const { features } of all) {
    frames += features.frames;
    features.data.forEach((v, i) => (mean[i % size] += v));
  }
  for (let i = 0; i < size; i++) mean[i] /= frames;
  const book = { mean, list: all.map(({ id, index, features }) => ({ id, index, sound: level(features, mean) })), usual: 0, mixed: [], doubtful: [] };
  const same = []; // how far apart recordings of one word are
  const taken = {}; // word -> [{one, rival}] recordings nearer to a recording of another word
  for (const one of book.list) {
    const order = rank(book, one.sound, (other) => other !== one && (other.id === one.id || together(one.id, other.id)));
    const own = order.find(({ id }) => id === one.id);
    if (!own) continue;
    same.push(own.far);
    const other = order.find(({ id }) => id !== one.id);
    if (other && other.far < own.far * CLEARLY) (taken[one.id] ??= []).push({ one, rival: other.one });
  }
  book.usual = same.sort((a, b) => a - b)[same.length >> 1] ?? 0;
  const often = (id, list) => list.length * 2 > examples[id].length;
  const alone = new Set(Object.entries(taken).flatMap(([id, list]) => (often(id, list) ? [] : list.map(({ one }) => one))));
  book.doubtful = [...alone].map(({ id, index }) => ({ id, index }));
  // a word that only looks like another one's bad recording isn't like that word
  const pairs = new Set();
  for (const [id, list] of Object.entries(taken)) {
    const real = list.filter(({ rival }) => !alone.has(rival));
    if (often(id, real)) for (const { rival } of real) pairs.add([id, rival.id].sort().join(" "));
  }
  book.mixed = [...pairs].map((pair) => pair.split(" "));
  return book;
}

// [{id, far, one}], the nearest word first (one: its nearest recording), among the recordings
// `among` lets through
function rank(book, sound, among) {
  const best = new Map();
  for (const one of book.list) {
    if (!among(one)) continue;
    const far = apart(sound, one.sound);
    if (far < (best.get(one.id)?.far ?? Infinity)) best.set(one.id, { id: one.id, far, one });
  }
  return [...best.values()].sort((a, b) => a.far - b.far);
}

// {status: "match" | "unsure" | "none" | "later", id, next, far, clear}: far in usual distances,
// clear: how much farther away the next word is.
// only: the ids that make sense now (null: all). They are compared among themselves, which
// prevents mix-ups; but a word that makes no sense now isn't forced onto one that does: when
// it is clearly nearer, the status is "later" and the id is that word's.
export function understand(book, features, only = null) {
  const allowed = only && new Set(only);
  const all = book ? rank(book, level(features, book.mean), () => true) : [];
  if (!all.length) return { status: "none", id: null, far: Infinity, clear: 1 };
  const usual = book.usual || all[0].far;
  const now = allowed ? all.filter(({ id }) => allowed.has(id)) : all;
  const [first, second] = now;
  if (!first || (first !== all[0] && first.far > all[0].far * NOT_NOW)) {
    const far = all[0].far / usual;
    return { status: far > TOO_FAR ? "none" : "later", id: all[0].id, next: first?.id, far, clear: first ? first.far / all[0].far : Infinity };
  }
  const far = first.far / usual;
  const clear = second ? second.far / first.far : Infinity;
  const status = far > TOO_FAR ? "none" : clear < CLEARLY ? "unsure" : "match";
  return { status, id: first.id, next: second?.id, far, clear };
}
