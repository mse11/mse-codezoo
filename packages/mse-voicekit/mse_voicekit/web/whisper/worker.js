// Whisper in a module worker: a spoken sentence -> the allowed sentence that fits it best. The
// encoder runs once on the sound; then a beam search where the decoder may only follow the tree
// of allowed sentences (tree.js), all beams in one decoder run per token.
//
// in:  {id, type: "load", base, device}   base: the model's folder (sentences/LANGUAGE/)
//      {id, type: "dictate", sound}   what was said, freely
//      {id, type: "choose", sound, sentences, key}   sound: 16 kHz mono Float32Array;
//           sentences: [{text, meaning}], left out when `key` is the one of the last call
// out: {id, ok: true, ...} | {id, ok: false, error} | {type: "progress", got, total}
//      "choose" gives {meaning, text, margin, fit, quiet, top, ms, threads}: meaning null when nothing
//      fits at all; fit: tree.js; quiet: how likely it is that nobody speaks (a log-probability);
//      top: the best three meanings [{text, meaning, behind}]
//      "dictate" gives {text, fit, quiet, ms}: fit: the average token's log-probability
import { fetchCached, pruneStore, storeName } from "../earshot/modelstore.js";
import * as ort from "../runtime/ort.webgpu.min.mjs";
import { createTokenizer } from "./bpe.js";
import { logMel } from "./mel.js";
import { norm, ranked, tokenTree } from "./tree.js";

const here = (path) => new URL(path, import.meta.url).href;
ort.env.wasm.wasmPaths = here("../runtime/");
// measured on the processor: 8 threads twice as fast as 4, more no faster
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 4) : 1;

const LAYERS = 6;
const HEADS = 8;
const SIZE = 64; // numbers per head
const WIDTH = 8; // beams
// the encoder gets the speech and this much quiet after it, not Whisper's whole 30 s: faster, and
// more often right (measured: 73 and 68 of 80 instead of 67 and 60)
const QUIET_AFTER = 1.5;
const CUT = 4; // a beam this far below the best finished sentence (normalised) stops

let encoder = null;
let decoder = null;
let reorder = null; // gathers the decoder's memory by beam
let filters = null;
let tokenizer = null;
let manifest = null;
let tree = null;
let treeKey = null;

const names = (kind, part) => Array.from({ length: LAYERS }, (_, i) => [`${kind}.${i}.${part}.key`, `${kind}.${i}.${part}.value`]).flat();

async function fetchOk(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

async function load({ base, device = "wasm" }) {
  manifest = await (await fetchOk(`${base}manifest.json`)).json();
  filters = new Float32Array(await (await fetchOk(here("./mel80.bin"))).arrayBuffer());
  const files = ["tokenizer.json", "encoder.onnx", "decoder.onnx"];
  const total = files.reduce((sum, n) => sum + manifest.files[n].size, 0);
  const got = files.map(() => 0);
  const [tokens, enc, dec] = await Promise.all(
    files.map(async (name, i) => {
      const progress = (bytes) => {
        got[i] = bytes;
        self.postMessage({ type: "progress", got: got.reduce((a, b) => a + b, 0), total });
      };
      return (await fetchCached(base + name, manifest.files[name].sha256, progress)).buf;
    }),
  );
  tokenizer = createTokenizer(JSON.parse(new TextDecoder().decode(tokens)));
  const options = { executionProviders: [device], graphOptimizationLevel: "all", logSeverityLevel: 3 };
  encoder = await ort.InferenceSession.create(enc, options);
  decoder = await ort.InferenceSession.create(dec, options);
  reorder = await ort.InferenceSession.create(here("./reorder.onnx"), options);
  pruneStore(new Set(files.map((n) => storeName(base + n, manifest.files[n].sha256))), base);
  tree = null;
  treeKey = null;
  return { device, threads: ort.env.wasm.numThreads };
}

function logSoftmax(row) {
  let top = -Infinity;
  for (const v of row) if (v > top) top = v;
  let sum = 0;
  for (const v of row) sum += Math.exp(v - top);
  const shift = top + Math.log(sum);
  return (t) => row[t] - shift;
}

const int64 = (list, dims) => new ort.Tensor("int64", BigInt64Array.from(list, BigInt), dims);

// The decoder's first run, for W beams: what every later run needs
async function begin(hidden, W) {
  const special = manifest.special;
  const prefix = manifest.prefix.map((name) => special[name]);
  const [, frames, size] = hidden.dims;
  const tiled = new Float32Array(W * frames * size);
  for (let b = 0; b < W; b++) tiled.set(hidden.data, b * frames * size);
  const many = new ort.Tensor("float32", tiled, [W, frames, size]);
  const zero = () => new ort.Tensor("float32", new Float32Array(0), [W, HEADS, 0, SIZE]);
  const feeds = { input_ids: int64(Array(W).fill(prefix).flat(), [W, prefix.length]), encoder_hidden_states: many, use_cache_branch: new ort.Tensor("bool", [false], [1]) };
  for (const n of [...names("past_key_values", "decoder"), ...names("past_key_values", "encoder")]) feeds[n] = zero();
  const out = await decoder.run(feeds);
  const cross = names("present", "encoder").map((n) => out[n]);
  const past = names("present", "decoder").map((n) => out[n]);
  const vocab = out.logits.dims[2];
  const rowOf = (logits, slot, length) => logSoftmax(logits.data.subarray(((slot + 1) * length - 1) * vocab, (slot + 1) * length * vocab));
  // Whisper's own "nobody speaks" token, where it would say it: right after the start token
  const nobody = tokenizer.special["<|nocaptions|>"] ?? tokenizer.special["<|nospeech|>"];
  const quiet = nobody === undefined ? -Infinity : logSoftmax(out.logits.data.subarray(0, vocab))(nobody);
  // the next run: a token for each beam, and what the decoder remembers of each
  const next = async (tokens, memory) => {
    const step = { input_ids: int64(tokens, [W, 1]), encoder_hidden_states: many, use_cache_branch: new ort.Tensor("bool", [true], [1]) };
    names("past_key_values", "decoder").forEach((n, i) => (step[n] = memory[i]));
    names("past_key_values", "encoder").forEach((n, i) => (step[n] = cross[i]));
    const got = await decoder.run(step);
    return { logp: (slot) => rowOf(got.logits, slot, 1), past: names("present", "decoder").map((n) => got[n]) };
  };
  return { quiet, past, next, vocab, logp: rowOf(out.logits, 0, prefix.length) };
}

// What was said, whatever it is: the likeliest token each time, until the end
const LONGEST = 40; // tokens: a text for a block, not a story
async function write(hidden) {
  const end = manifest.special["<|endoftext|>"];
  const special = new Set(Object.values(tokenizer.special));
  let { quiet, past, next, vocab, logp } = await begin(hidden, 1);
  const tokens = [];
  let score = 0;
  while (tokens.length < LONGEST) {
    let best = end;
    for (let t = 0; t < vocab; t++) if (logp(t) > logp(best) && !special.has(t)) best = t;
    score += logp(best);
    if (best === end) break;
    tokens.push(best);
    const run = await next([best], past);
    past = run.past;
    logp = run.logp(0);
  }
  return { text: tokenizer.decode(tokens).trim(), fit: score / (tokens.length + 1), quiet };
}

async function search(hidden) {
  const end = manifest.special["<|endoftext|>"];
  const W = WIDTH;
  const { quiet, next, ...first } = await begin(hidden, W);
  let { past } = first;
  let beams = [{ score: 0, length: 0, node: tree, logp: first.logp }];
  const done = [];
  while (beams.length) {
    const grown = [];
    beams.forEach((beam, slot) => {
      for (const [t, child] of beam.node) {
        const score = beam.score + beam.logp(t);
        if (t === end) done.push({ score, length: beam.length + 1, meaning: child.meaning, text: child.text });
        else grown.push({ score, length: beam.length + 1, t, node: child, slot });
      }
    });
    grown.sort((a, b) => b.score - a.score);
    const best = done.reduce((m, d) => Math.max(m, norm(d.score, d.length)), -Infinity);
    const kept = grown.slice(0, W).filter((g) => norm(g.score, g.length) > best - CUT);
    if (!kept.length) break;
    const pad = (list) => [...list, ...Array(W - list.length).fill(list[0])];
    const gathered = await reorder.run({ index: int64(pad(kept.map((g) => g.slot)), [W]), ...Object.fromEntries(past.map((t, i) => [`in${i}`, t])) });
    past = Array.from({ length: 2 * LAYERS }, (_, i) => gathered[`out${i}`]);
    const run = await next(pad(kept.map((g) => g.t)), past);
    past = run.past;
    beams = kept.map((g, slot) => ({ score: g.score, length: g.length, node: g.node, logp: run.logp(slot) }));
  }
  return { ...ranked(done), quiet };
}

async function listen(sound) {
  const full = logMel(sound, filters);
  let keep = Math.min(3000, Math.floor((sound.length / 16000 + QUIET_AFTER) * 100));
  keep += keep % 2; // the encoder halves it
  const mel = new Float32Array(80 * keep);
  for (let m = 0; m < 80; m++) mel.set(full.subarray(m * 3000, m * 3000 + keep), m * keep);
  const { last_hidden_state: hidden } = await encoder.run({ input_features: new ort.Tensor("float32", mel, [1, 80, keep]) });
  return hidden;
}

async function dictate({ sound }) {
  if (!encoder) throw new Error("the sentence model isn't loaded");
  const start = performance.now();
  return { ...(await write(await listen(sound))), ms: performance.now() - start };
}

async function choose({ sound, sentences, key }) {
  if (!encoder) throw new Error("the sentence model isn't loaded");
  if (sentences || key !== treeKey) {
    if (!sentences) throw new Error("the allowed sentences are missing");
    tree = tokenTree(sentences, tokenizer.encode, manifest.special["<|endoftext|>"]);
    treeKey = key ?? null;
  }
  if (!tree.size) return { meaning: null, text: "", margin: 0, fit: -Infinity, quiet: -Infinity, top: [], ms: 0, threads: ort.env.wasm.numThreads };
  const start = performance.now();
  return { ...(await search(await listen(sound))), ms: performance.now() - start, threads: ort.env.wasm.numThreads };
}

let queue = Promise.resolve(); // one job at a time
self.addEventListener("message", ({ data: job }) => {
  queue = queue.then(async () => {
    try {
      const result = job.type === "load" ? await load(job) : job.type === "dictate" ? await dictate(job) : await choose(job);
      self.postMessage({ id: job.id, ok: true, ...result });
    } catch (error) {
      self.postMessage({ id: job.id, ok: false, error: String(error?.message || error) });
    }
  });
});
