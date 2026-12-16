// What both trial pages use: the model in its worker, the microphone, CodeZoo's own voice.
import { prepare, say } from "./web/neural-voice.js";

export const $ = (id) => document.getElementById(id);
export const RATE = 16000;

// --- the model -----------------------------------------------------------------------------
// {running: "" | "webgpu" | "wasm", ask(message), load(device), stop()}; `status` gets a line of text
export function createEngine(status) {
  let worker = null;
  let nextId = 0;
  const waiting = new Map();
  const engine = {
    running: "",
    stop() {
      worker?.terminate();
      worker = null;
      for (const job of waiting.values()) job.reject(new Error("the model was stopped"));
      waiting.clear();
      engine.running = "";
    },
    ask(message) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        worker.postMessage({ id, ...message });
      });
    },
    async load(device) {
      engine.stop();
      worker = new Worker(new URL("./engine_worker.js", import.meta.url), { type: "module" });
      worker.addEventListener("message", ({ data }) => {
        if (data.type === "progress") {
          status(`Loading the model: ${Math.round(data.got / 1e6)} of ${Math.round(data.total / 1e6)} MB`);
          return;
        }
        const job = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.ok) job?.resolve(data);
        else job?.reject(new Error(data.error));
      });
      worker.addEventListener("error", (event) => {
        for (const job of waiting.values()) job.reject(new Error(event.message || "the worker could not start"));
        waiting.clear();
      });
      try {
        const got = await engine.ask({ type: "load", device });
        await engine.ask({ type: "hear", audio: new Float32Array(RATE), language: "en" }); // the first run is slow: not timed
        engine.running = got.device;
        const fell = device === "auto" && got.device === "wasm" ? " This browser has no WebGPU." : "";
        const errors = [got.encoderError, got.decoderError].filter(Boolean).join("; ");
        status(`Ready on ${got.device === "webgpu" ? "the graphics card (WebGPU)" : "the processor (WebAssembly)"}, loaded in ${((got.loadMs + got.initMs) / 1000).toFixed(1)} s.${fell}${errors ? ` Fell back: ${errors}` : ""}`);
      } catch (error) {
        status(`The model could not be loaded: ${error.message}`);
      }
    },
  };
  return engine;
}

// --- sound -----------------------------------------------------------------------------------
// any recording -> 16 kHz mono
export async function decode(blob) {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer());
  const out = new Float32Array(sound.length);
  for (let c = 0; c < sound.numberOfChannels; c++) {
    sound.getChannelData(c).forEach((v, i) => (out[i] += v / sound.numberOfChannels));
  }
  return out;
}
// a little silence before and after (the model cuts off tight words)
export function padded(audio, seconds = 0.3) {
  const pad = Math.round(RATE * seconds);
  const out = new Float32Array(audio.length + 2 * pad);
  out.set(audio, pad);
  return out;
}

// How long the microphone stays on after the last word. Between words it is kept open, so the
// first sound of the next one isn't lost; after that, and when the page is left, it is off.
const MIC_OFF_AFTER = 15_000;

// Records while `button` (or Space) is held; gives the recording to heard(blob), which is the
// only place it goes. note(text) shows a line to the person.
export function pushToTalk(button, { heard, note }) {
  const idle = button.textContent;
  let stream = null;
  let recorder = null;
  let held = false;
  let idleTimer = 0;
  function micOff() {
    clearTimeout(idleTimer);
    if (recorder?.state === "recording") recorder.stop();
    for (const track of stream?.getTracks() || []) track.stop();
    stream = null;
  }
  function micOffSoon() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(micOff, MIC_OFF_AFTER);
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    held = false;
    micOff();
  });
  window.addEventListener("pagehide", micOff);
  async function press() {
    if (button.disabled || recorder) return;
    held = true;
    clearTimeout(idleTimer);
    try {
      stream ??= await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      note(`The microphone can't be used: ${error.message}`);
      return;
    }
    if (!held) {
      micOffSoon();
      note("The microphone is on. Hold the button and speak.");
      return;
    }
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.addEventListener("dataavailable", (event) => chunks.push(event.data));
    recorder.addEventListener("stop", () => {
      const type = recorder.mimeType;
      recorder = null;
      button.classList.remove("on");
      button.textContent = idle;
      micOffSoon();
      heard(new Blob(chunks, { type }));
    });
    recorder.start();
    button.classList.add("on");
    button.textContent = "Listening… let go when done";
  }
  function release() {
    held = false;
    if (recorder?.state === "recording") setTimeout(() => recorder?.state === "recording" && recorder.stop(), 150);
  }
  button.addEventListener("pointerdown", (event) => { event.preventDefault(); press(); });
  for (const name of ["pointerup", "pointercancel", "blur"]) window.addEventListener(name, release);
  button.addEventListener("keydown", (event) => { if (["Space", "Enter"].includes(event.code) && !event.repeat) { event.preventDefault(); press(); } });
  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.repeat || ["SELECT", "BUTTON", "INPUT"].includes(event.target.tagName)) return;
    event.preventDefault();
    press();
  });
  document.addEventListener("keyup", (event) => { if (["Space", "Enter"].includes(event.code)) release(); });
}

// CodeZoo's own natural voice for a language: (text, pace, aloud) -> Blob, a little different
// each time. A clear adult voice, so real children will be understood less well.
export async function codezooVoice(lang) {
  const file = (await (await fetch("voices.json")).json())[lang];
  if (!file) throw new Error("CodeZoo has no natural voice for this language here (codezoo voices download).");
  const voice = { name: file.replace(/\.onnx$/, ""), model: `voice-models/${file}`, config: `voice-models/${file}.json` };
  if (!(await prepare(voice))) throw new Error("CodeZoo's voice could not be loaded.");
  return async (text, pace, aloud) => {
    const sound = await say(voice, text, pace);
    if (aloud) await play(sound);
    return sound;
  };
}
// plays a sound to its end; one that can't be played is no reason to stop the test
function play(sound) {
  const url = URL.createObjectURL(sound);
  const audio = new Audio(url);
  return new Promise((resolve) => {
    audio.addEventListener("ended", resolve);
    audio.addEventListener("error", resolve);
    audio.play().catch(resolve);
  }).finally(() => URL.revokeObjectURL(url));
}

// --- results ----------------------------------------------------------------------------------
export const WORDS = { match: "✓ right", wrong: "✗ wrong", unsure: "? not sure", none: "– not understood" };
// a table row from [text, class] pairs
export function cells(...values) {
  const row = document.createElement("tr");
  for (const [value, name] of values) {
    const cell = document.createElement("td");
    cell.textContent = value;
    if (name) cell.className = name;
    row.append(cell);
  }
  return row;
}
export function totalsText(rows) {
  if (!rows.length) return "Nothing said yet.";
  const count = (result) => rows.filter((row) => row.result === result).length;
  const times = rows.map((row) => row.ms).sort((a, b) => a - b);
  return `${count("match")} of ${rows.length} right, ${count("wrong")} wrong, ${count("unsure")} not sure, ${count("none")} not understood. Usual time ${(times[times.length >> 1] / 1000).toFixed(2)} s.`;
}
export function copyButton(button, text) {
  const idle = button.textContent;
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(text());
    button.textContent = "Copied";
    setTimeout(() => (button.textContent = idle), 1500);
  });
}
