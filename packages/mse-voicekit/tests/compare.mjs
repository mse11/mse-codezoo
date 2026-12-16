// web/compare.js and web/listen.js without a browser and without the model: sounds made of
// simple patterns. Prints JSON for test_voice_web.py.
import { pathToFileURL } from "node:url";
import path from "node:path";

const web = path.resolve(import.meta.dirname, "..", "mse_voicekit", "web");
const load = (name) => import(pathToFileURL(path.join(web, name)).href);
const { RATE, levelled, makeBook, speech, understand } = await load("compare.js");
const { unpack } = await load("ready.js");
const { createWordFinder } = await load("listen.js");

// a repeatable "random" number, so the result is the same every time
let seed = 1;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;

// features of a "word": its letters one after another, each some frames of its own direction
const SIZE = 16;
function features(word, { stretch = 1, noise = 0.15 } = {}) {
  const rows = [...word].flatMap((letter) => Array(Math.round(3 * stretch)).fill(letter.charCodeAt(0) % SIZE));
  const data = new Float32Array(rows.length * SIZE);
  rows.forEach((on, t) => {
    for (let i = 0; i < SIZE; i++) data[t * SIZE + i] = (i === on ? 1 : 0) + noise * random();
  });
  return { frames: rows.length, size: SIZE, data };
}
const taught = (word) => [1, 1.4, 0.8].map((stretch) => features(word, { stretch }));
const words = { a: "abcd", b: "efgh", c: "ijkl", n: "abce" };
const examples = Object.fromEntries(Object.entries(words).map(([id, word]) => [id, taught(word)]));
const book = makeBook(examples);
const short = ({ status, id, next }) => ({ status, id, next });
const out = {
  right: ["a", "b", "c"].map((id) => understand(book, features(words[id], { stretch: 1.7 })).id),
  stranger: understand(book, features("mnop")).status,
  later: short(understand(book, features("abcd"), ["b", "c"])),
  nobody: short(understand(null, features("abcd"))),
};

// one bad recording is blamed, not its word; two words said the same way are a mixed pair
const bad = { ...examples, b: [...examples.b.slice(0, 2), features("ijkl")] };
out.bad = (({ mixed, doubtful }) => ({ mixed, doubtful }))(makeBook(bad));
const twins = { x: taught("abcd"), y: taught("abcd"), z: taught("mnop") };
out.twins = makeBook(twins).mixed;
// two words that sound the same: only the one that makes sense now is taken
out.only = ["x", "y"].map((id) => understand(makeBook(twins), features("abcd"), [id, "z"])).map(short);
out.apart = makeBook(twins, (a, b) => a === b).mixed; // never at the same moment: no matter

// ready-made examples, packed as ready.js reads them: understood with nothing taught; a word
// taught by the person replaces its ready-made examples
{
  const { mean, sounds } = levelled(taught("abcd").concat(taught("efgh")));
  const size = SIZE;
  const frames = sounds.flatMap(({ frames: n, data }) => Array.from({ length: n }, (_, t) => {
    const frame = data.subarray(t * size, (t + 1) * size);
    const top = Math.max(...frame.map(Math.abs));
    return Int8Array.from(frame, (v) => Math.round((v / top) * 127));
  }));
  const buffer = new Uint8Array(size * 4 + frames.length * size);
  buffer.set(new Uint8Array(Float32Array.from(mean).buffer));
  frames.forEach((frame, i) => buffer.set(new Uint8Array(frame.buffer), size * 4 + i * size));
  const counts = sounds.map(({ frames: n }) => n);
  const packed = unpack({ size, words: { a: counts.slice(0, 3), b: counts.slice(3) } }, buffer.buffer);
  const list = Object.entries(packed.words).flatMap(([id, recordings]) => recordings.map((sound) => ({ id, sound })));
  const ready = makeBook({}, () => true, { mean: packed.mean, list });
  out.ready = ["abcd", "efgh", "mnop"].map((word) => short(understand(ready, features(word, { stretch: 1.3 }))));
  // "b" taught as "ijkl": the ready-made "b" is gone
  const mixed = makeBook({ b: taught("ijkl") }, () => true, { mean: packed.mean, list });
  out.readyMixed = ["abcd", "efgh", "ijkl"].map((word) => short(understand(mixed, features(word, { stretch: 1.3 }))));
  try {
    unpack({ size, words: { a: [1] } }, buffer.buffer);
  } catch (error) {
    out.readyWrong = error.message;
  }
}

// --- sound ---
const sound = (seconds, loud) => Float32Array.from({ length: RATE * seconds }, () => loud * random());
const join = (...parts) => Float32Array.from(parts.flatMap((part) => [...part]));
const quiet = (seconds) => sound(seconds, 0.001);
const word = (seconds = 0.5) => sound(seconds, 0.2);
out.silence = speech(quiet(1));
out.click = speech(join(quiet(0.5), sound(0.02, 0.5), quiet(0.5)));
out.trimmed = speech(join(quiet(0.6), word(), quiet(0.8))).length / RATE;

const find = (all) => {
  const finder = createWordFinder();
  const found = [];
  for (let i = 0; i + 320 <= all.length; i += 320) {
    const got = finder.push(all.slice(i, i + 320));
    if (got) found.push(got.length / RATE);
  }
  return found;
};
out.words = find(join(quiet(1), word(), quiet(0.8), word(), quiet(0.8), word(0.3), quiet(0.8)));
out.talking = find(join(quiet(1), word(4), quiet(0.8), word(), quiet(0.8))).length;
console.log(JSON.stringify(out));
