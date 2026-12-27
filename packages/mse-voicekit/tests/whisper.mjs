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
out.read = tokenizer.decode([...tokenizer.encode(" Krok 3 krok."), 7]);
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

// what was heard at all: measured examples of both models
const { tidyText, whatWasHeard } = await load("whisper.js");
// free texts as the model wrote them (computer voices)
out.tidy = ["Dobré ráno.", "zlatý kľúč; zlatý kľúč; zlatý kľúč; zlatý kľ", "vlaty kľúč; vlaky kľúč; vlaty kľúč; vlaty kľúč; v", "Ako sa máš? Ako sa máš?", "hop hop", "pozor; strom", ""].map(tidyText);
const heard = (language, fit, quiet, meaning = "m", easy = false) => whatWasHeard(language, { meaning, fit, quiet, easy });
out.heard = {
  sentence: heard("sk", 0.9, -17.6), // "na riadku 3 vymaž"
  hiss: heard("sk", -3.6, -10.5),
  soft: heard("sk", -0.9, -11.4), // a child's "krok dva": a little like noise, but it fits
  breath: heard("sk", -2.1, -10.6),
  other: heard("sk", -4.1, -16.7), // English said to the Slovak model
  nothing: heard("sk", 0, -17, null),
  easy: heard("sk", -3.6, -10.5, "m", true), // "mode menu", said softly
  easyTalk: heard("sk", -5.8, -14.6, "m", true), // "modrá farba"
  english: heard("en", 1.9, -7.9),
  englishHiss: heard("en", -3.1, -3.4),
};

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
const tap = (seconds, loud) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => loud * Math.sin(i / 3));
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
// the least a voice is: a tap is loud but short, a faint sound long but never loud enough
out.level = {
  tap: find(join(quiet(1), tap(0.08, 0.5), quiet(1.5)), SENTENCE).length,
  faint: find(join(quiet(1), tap(0.6, 0.011), quiet(1.5)), SENTENCE).length,
  soft: find(join(quiet(1), tap(0.3, 0.03), quiet(1.5)), SENTENCE).length,
};
console.log(JSON.stringify(out));
