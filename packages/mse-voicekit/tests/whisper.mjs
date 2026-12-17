// web/whisper/ (tokens, the tree of sentences, choosing one) and listen.js's sentence limits,
// without a browser and without the model. Prints JSON for test_voice_sentences.py.
import { pathToFileURL } from "node:url";
import path from "node:path";

const web = path.resolve(import.meta.dirname, "..", "mse_voicekit", "web");
const load = (name) => import(pathToFileURL(path.join(web, name)).href);
const { createTokenizer } = await load("whisper/bpe.js");
const { ranked, tokenTree } = await load("whisper/tree.js");
const { RATE } = await load("compare.js");
const { SENTENCE, createWordFinder } = await load("listen.js");

// a small byte-level vocabulary: "Ġ" is the space, as in Whisper's
const letters = ["Ġ", ..."abcdefghijklmnopqrstuvwxyzKR3."];
const merges = [["Ġ", "k"], ["Ġk", "r"], ["Ġkr", "o"], ["Ġkro", "k"], ["Ġ", "K"], ["ĠK", "r"], ["ĠKr", "o"], ["ĠKro", "k"], ["Ġ", "R"], ["ĠR", "o"], ["ĠRo", "k"], ["Ġ", "3"]];
const vocab = {};
for (const piece of [...letters, ...merges.map((m) => m.join(""))]) vocab[piece] ??= Object.keys(vocab).length;
const tokenizer = createTokenizer({ model: { vocab, merges }, added_tokens: [{ id: 7, content: "<|endoftext|>" }] });
const out = {};

out.written = tokenizer.encode(" Krok 3 krok.");
out.joined = [" Krok", " 3", " krok", "."].flatMap((word) => tokenizer.encode(word));
try {
  tokenizer.encode(" ž");
} catch (error) {
  out.unknown = error.message.replace(/ ".*$/, "");
}
out.special = tokenizer.special["<|endoftext|>"];

const said = [
  { text: "krok", meaning: "a" },
  { text: "Krok", meaning: "a" }, // the same, as Whisper writes it
  { text: "krok  3", meaning: "b" },
  { text: "rok", meaning: "a" },
];
const tree = tokenTree(said, tokenizer.encode, 7);
let ends = 0;
const meanings = new Set();
(function walk(node) {
  for (const [token, child] of node) {
    if (token === 7) {
      ends++;
      meanings.add(child.meaning);
    } else walk(child);
  }
})(tree);
out.tree = { first: tree.size, ends, meanings: [...meanings].sort() };

// the long sentence scores lower in all, but better for each of its tokens
out.ranked = ranked([
  { score: -1.5, length: 2, meaning: "short", text: "krok" },
  { score: -2.5, length: 6, meaning: "long", text: "na riadku 3 vlož krok" },
]);
out.alone = ranked([
  { score: -1, length: 2, meaning: "x", text: "a" },
  { score: -2, length: 2, meaning: "x", text: "b" },
]);
out.none = ranked([]);

// sounds: quiet, and "speech": syllables of a hum with short gaps between them (a steady hum
// would become how loud the room is)
const quiet = (seconds) => new Float32Array(Math.round(seconds * RATE));
const hum = (seconds) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => ((i / RATE) % 0.25 < 0.15 ? 0.1 * Math.sin(i / 3) : 0));
const join = (...parts) => {
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
};
const find = (all, limits) => {
  const finder = createWordFinder(limits);
  const found = [];
  for (let i = 0; i + 320 <= all.length; i += 320) {
    const got = finder.push(all.slice(i, i + 320));
    if (got) found.push(got.length / RATE);
  }
  return found;
};
const long = join(quiet(1), hum(4), quiet(1));
out.word = find(long);
out.sentence = find(long, SENTENCE);
const paused = join(quiet(1), hum(1.5), quiet(0.55), hum(1.5), quiet(1));
out.pause = [find(paused, SENTENCE).length, find(paused).length];
console.log(JSON.stringify(out));
