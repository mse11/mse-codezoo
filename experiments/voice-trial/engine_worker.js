// The speech model in a module worker, so the page never stutters. One model per worker: to
// change between WebGPU and WebAssembly the page ends this worker and starts another.
//
// in:  {id, type: "load", device}              device: "auto" (WebGPU if there is one) or "wasm"
//      {id, type: "hear", audio, language}     audio: 16 kHz mono Float32Array; language: code or null
//      {id, type: "features", audio}           the sound as the model hears it, without any text:
//                                              {frames, size, data}, `size` numbers for every 80 ms
// out: {id, ok: true, ...result} | {id, ok: false, error} | {type: "progress", got, total}
import { Transcriber } from "./earshot/js/asr.js";
import { logMel } from "./earshot/js/features.js";
import * as ort from "./earshot/js/ort.js";
import { exclusive } from "./earshot/js/ortlock.js";

const here = (path) => new URL(path, import.meta.url).href;
let model = null;

self.addEventListener("message", async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === "load") {
      model = await Transcriber.load({
        base: here("./earshot/"),
        dir: here("./models/nano-q4/"),
        device: data.device,
        onProgress: (got, total) => self.postMessage({ type: "progress", got, total }),
      });
      const { device, decoderDevice, encoderFile, encoderError, decoderError, loadMs, initMs } = model;
      self.postMessage({ id, ok: true, device, decoderDevice, encoderFile, encoderError, decoderError, loadMs, initMs });
    } else if (type === "hear") {
      const start = performance.now();
      const { text, language, timing } = await model.transcribeChunk(data.audio, { language: data.language, mode: "clean" });
      self.postMessage({ id, ok: true, text, language, timing, ms: performance.now() - start });
    } else if (type === "features") {
      const start = performance.now();
      const got = await exclusive(() => features(data.audio));
      self.postMessage({ id, ok: true, ...got, ms: performance.now() - start }, [got.data.buffer]);
    }
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error?.message || error) });
  }
});

// the model's listening half only (its encoder)
async function features(audio) {
  const mel = logMel(audio, model.mel);
  const input = new ort.Tensor("float32", mel.data, [1, mel.frames, 128]);
  const out = await model.encoder.run({ features: input }, ["h_ts", "cross_k", "cross_v"]);
  try {
    const [, frames, size] = out.h_ts.dims;
    return { frames, size, data: Float32Array.from(await out.h_ts.getData()) };
  } finally {
    for (const tensor of Object.values(out)) tensor.dispose?.();
  }
}
