// Whisper in a worker: sound -> the allowed sentence that fits best. The encoder runs once; the
// decoder follows only the tree of allowed sentences (a beam search), one token at a time, with
// its memory of the tokens before (the key-value cache).
//
// in:  {id, type: "load", device: "webgpu" | "wasm", files: {encoder, decoder}}
//      {id, type: "choose", sound}   sound: 16 kHz mono Float32Array
// out: {id, ok, ...}
import * as ort from "/runtime/ort.webgpu.min.mjs";
import { sentences, tokenTree } from "./grammar.js";
import { logMel } from "./mel.js";

ort.env.wasm.wasmPaths = "/runtime/";
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 4) : 1;
const LAYERS = 6;
const WIDTH = 8; // beams
// the encoder gets the speech and this much quiet after it, not Whisper's whole 30 s: faster, and
// more often right (measured: 73 and 68 of 80 instead of 67 and 60)
const QUIET_AFTER = 1.5;
// A sentence's score is divided by the square root of its length in tokens: otherwise a short
// sentence wins just by having fewer words ("na riadku 8 vlož krok 1" -> "krok 1"). Measured:
// 76 and 74 of 80 instead of 73 and 68.
const norm = (score, length) => score / Math.sqrt(length);
const CUT = 4; // a beam further below the best finished sentence than this (normalised) stops

// the best sentence, and how far ahead of the next one with another meaning it is (in whole-
// sentence units, as before)
function result(done, ms, runs) {
  const ranked = done.map((d) => ({ ...d, value: norm(d.score, d.length) })).sort((a, b) => b.value - a.value);
  const winner = ranked[0];
  const next = ranked.find((d) => d.meaning !== winner.meaning);
  return { meaning: winner.meaning, margin: next ? (winner.value - next.value) * Math.sqrt(winner.length) : 99, ms, runs };
}
let enc = null;
let dec = null;
let reorder = null; // gathers the decoder's memory by beam, on the graphics card
let filters = null;
let table = null;
let tree = null;
let gpu = false;
let batched = true; // all beams in one decoder run per token (false: one run per beam)
let made = []; // tensors kept on the graphics card for one sentence, freed after it

async function load({ device, files, oneByOne = false }) {
  batched = !oneByOne;
  filters = new Float32Array(await (await fetch("./mel80.bin")).arrayBuffer());
  table = await (await fetch("./tokens-sk.json")).json();
  tree = tokenTree(sentences(), table);
  const options = { executionProviders: [device], graphOptimizationLevel: "all" };
  gpu = device === "webgpu";
  // on the graphics card, the decoder's memory and the encoder's output stay there: copying them
  // to the processor and back at every step would cost more than the work itself
  const keep = (list) => (gpu ? { preferredOutputLocation: Object.fromEntries(list.map((n) => [n, "gpu-buffer"])) } : {});
  const t0 = performance.now();
  enc = await ort.InferenceSession.create(files.encoder, options);
  reorder = await ort.InferenceSession.create("./reorder.onnx", { ...options, ...keep(Array.from({ length: 12 }, (_, i) => `out${i}`)) });
  dec = await ort.InferenceSession.create(files.decoder, { ...options, ...keep([...names("present", "decoder"), ...names("present", "encoder")]) });
  return { loadMs: performance.now() - t0, threads: ort.env.wasm.numThreads, isolated: self.crossOriginIsolated };
}

const empty = () => new ort.Tensor("float32", new Float32Array(0), [1, 8, 0, 64]);
const names = (kind, part) => Array.from({ length: LAYERS }, (_, i) => [`${kind}.${i}.${part}.key`, `${kind}.${i}.${part}.value`]).flat();

function logSoftmax(row) {
  let top = -Infinity;
  for (const v of row) if (v > top) top = v;
  let sum = 0;
  for (const v of row) sum += Math.exp(v - top);
  const shift = top + Math.log(sum);
  return (t) => row[t] - shift;
}

// one decoder run: tokens after `past` (its decoder memory), -> {logp(t), past}
async function run(tokens, hidden, past, cross) {
  const feeds = {
    input_ids: new ort.Tensor("int64", BigInt64Array.from(tokens, BigInt), [1, tokens.length]),
    encoder_hidden_states: hidden,
    use_cache_branch: new ort.Tensor("bool", [Boolean(past)], [1]),
  };
  const self_ = names("past_key_values", "decoder");
  const crossNames = names("past_key_values", "encoder");
  self_.forEach((n, i) => (feeds[n] = past ? past[i] : empty()));
  crossNames.forEach((n, i) => (feeds[n] = cross ? cross[i] : empty()));
  const out = await dec.run(feeds);
  for (const n of names("present", "decoder")) made.push(out[n]);
  if (!cross) for (const n of names("present", "encoder")) made.push(out[n]);
  const vocab = out.logits.dims[2];
  const last = out.logits.data.subarray((tokens.length - 1) * vocab, tokens.length * vocab);
  return {
    logp: logSoftmax(last),
    past: names("present", "decoder").map((n) => out[n]),
    cross: cross ?? names("present", "encoder").map((n) => out[n]),
  };
}

// All beams in one decoder run per token (batch = WIDTH), the memory
// reordered by beam with the small reorder model. Fewer, bigger runs suit a graphics card.
async function chooseBatched(hidden, t0, t1, t2) {
  const s = table.special;
  const end = s["<|endoftext|>"];
  const W = WIDTH;
  const [, frames, size] = hidden.dims;
  const tiled = new Float32Array(W * frames * size);
  for (let b = 0; b < W; b++) tiled.set(hidden.data, b * frames * size);
  const many = new ort.Tensor("float32", tiled, [W, frames, size]);
  const prefix = [s["<|startoftranscript|>"], s["<|sk|>"], s["<|transcribe|>"], s["<|notimestamps|>"]];
  const zero = () => new ort.Tensor("float32", new Float32Array(0), [W, 8, 0, 64]);
  const feeds = { input_ids: new ort.Tensor("int64", BigInt64Array.from(Array(W).fill(prefix).flat(), BigInt), [W, prefix.length]), encoder_hidden_states: many, use_cache_branch: new ort.Tensor("bool", [false], [1]) };
  for (const n of [...names("past_key_values", "decoder"), ...names("past_key_values", "encoder")]) feeds[n] = zero();
  let out = await dec.run(feeds);
  const cross = names("present", "encoder").map((n) => out[n]);
  let past = names("present", "decoder").map((n) => out[n]);
  const vocab = out.logits.dims[2];
  const rowOf = (logits, slot, length) => logSoftmax(logits.data.subarray(((slot + 1) * length - 1) * vocab, (slot + 1) * length * vocab));
  let beams = [{ score: 0, length: 0, node: tree, logp: rowOf(out.logits, 0, prefix.length) }];
  const done = [];
  let runs = 1;
  while (beams.length) {
    const grown = [];
    beams.forEach((beam, slot) => {
      for (const [t, child] of beam.node) {
        const score = beam.score + beam.logp(t);
        if (t === end) done.push({ score, length: beam.length + 1, meaning: child.meaning });
        else grown.push({ score, length: beam.length + 1, t, node: child, slot });
      }
    });
    grown.sort((a, b) => b.score - a.score);
    const best = done.reduce((m, d) => Math.max(m, norm(d.score, d.length)), -Infinity);
    const kept = grown.slice(0, W).filter((g) => norm(g.score, g.length) > best - CUT);
    if (!kept.length) break;
    const pad = (list) => [...list, ...Array(W - list.length).fill(list[0])];
    const index = pad(kept.map((g) => g.slot));
    const gathered = await reorder.run({ index: new ort.Tensor("int64", BigInt64Array.from(index, BigInt), [W]), ...Object.fromEntries(past.map((t, i) => [`in${i}`, t])) });
    for (const t of past) t.dispose?.();
    past = Array.from({ length: 12 }, (_, i) => gathered[`out${i}`]);
    const step = { input_ids: new ort.Tensor("int64", BigInt64Array.from(pad(kept.map((g) => g.t)), BigInt), [W, 1]), encoder_hidden_states: many, use_cache_branch: new ort.Tensor("bool", [true], [1]) };
    names("past_key_values", "decoder").forEach((n, i) => (step[n] = past[i]));
    names("past_key_values", "encoder").forEach((n, i) => (step[n] = cross[i]));
    out = await dec.run(step);
    for (const t of past) t.dispose?.();
    past = names("present", "decoder").map((n) => out[n]);
    beams = kept.map((g, slot) => ({ score: g.score, length: g.length, node: g.node, logp: rowOf(out.logits, slot, 1) }));
    runs++;
  }
  for (const t of [...past, ...cross]) t.dispose?.();
  return result(done, { mel: t1 - t0, encoder: t2 - t1, choose: performance.now() - t2 }, runs);
}

async function choose({ sound }) {
  const t0 = performance.now();
  const full = logMel(sound, filters);
  let keep = Math.min(3000, Math.floor((sound.length / 16000 + QUIET_AFTER) * 100));
  keep += keep % 2;
  const mel = new Float32Array(80 * keep);
  for (let m = 0; m < 80; m++) mel.set(full.subarray(m * 3000, m * 3000 + keep), m * keep);
  const t1 = performance.now();
  const { last_hidden_state: hidden } = await enc.run({ input_features: new ort.Tensor("float32", mel, [1, 80, keep]) });
  const t2 = performance.now();
  if (batched) return chooseBatched(hidden, t0, t1, t2);
  const s = table.special;
  const first = await run([s["<|startoftranscript|>"], s["<|sk|>"], s["<|transcribe|>"], s["<|notimestamps|>"]], hidden, null, null);
  const cross = first.cross;
  const end = s["<|endoftext|>"];
  let beams = [{ score: 0, length: 0, node: tree, state: first }];
  const done = [];
  let runs = 1;
  while (beams.length) {
    const grown = [];
    for (const beam of beams) {
      for (const [t, child] of beam.node) {
        const score = beam.score + beam.state.logp(t);
        if (t === end) done.push({ score, length: beam.length + 1, meaning: child.meaning });
        else grown.push({ score, length: beam.length + 1, t, node: child, parent: beam });
      }
    }
    grown.sort((a, b) => b.score - a.score);
    const best = done.reduce((m, d) => Math.max(m, norm(d.score, d.length)), -Infinity);
    const kept = grown.slice(0, WIDTH).filter((g) => norm(g.score, g.length) > best - CUT);
    beams = [];
    for (const g of kept) {
      beams.push({ score: g.score, length: g.length, node: g.node, state: await run([g.t], hidden, g.parent.state.past, cross) });
      runs++;
    }
  }
  for (const tensor of made) tensor.dispose?.();
  hidden.dispose?.();
  made = [];
  return result(done, { mel: t1 - t0, encoder: t2 - t1, choose: performance.now() - t2 }, runs);
}

let queue = Promise.resolve();
self.addEventListener("message", ({ data: job }) => {
  queue = queue.then(async () => {
    try {
      const result = job.type === "load" ? await load(job) : await choose(job);
      self.postMessage({ id: job.id, ok: true, ...result });
    } catch (error) {
      self.postMessage({ id: job.id, ok: false, error: String(error?.message || error) });
    }
  });
});
