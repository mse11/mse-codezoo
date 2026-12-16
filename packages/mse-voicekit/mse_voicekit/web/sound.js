// The microphone while a button is held, and sound in the form the model takes.
import { RATE } from "./compare.js";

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
export function padded(audio, seconds = 0.2) {
  const pad = Math.round(RATE * seconds);
  const out = new Float32Array(audio.length + 2 * pad);
  out.set(audio, pad);
  return out;
}

// How long the microphone stays on after the last word. Between words it is kept open, so the
// first sound of the next one isn't lost; after that, and when the page is left, it is off.
const MIC_OFF_AFTER = 15_000;

// Records while `button` (or Space) is held; gives the recording to heard(blob), which is the
// only place it goes. space: false leaves the Space key to the page. changed(state): "on", "off", "ready" (allowed only now: hold again), or
// an Error
export function pushToTalk(button, { heard, changed, space = true }) {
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
      changed(error);
      return;
    }
    if (!held) {
      micOffSoon();
      changed("ready");
      return;
    }
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.addEventListener("dataavailable", (event) => chunks.push(event.data));
    recorder.addEventListener("stop", () => {
      const type = recorder.mimeType;
      recorder = null;
      changed("off");
      micOffSoon();
      heard(new Blob(chunks, { type }));
    });
    recorder.start();
    changed("on");
  }
  function release() {
    held = false;
    if (recorder?.state === "recording") setTimeout(() => recorder?.state === "recording" && recorder.stop(), 150);
  }
  button.addEventListener("pointerdown", (event) => { event.preventDefault(); press(); });
  for (const name of ["pointerup", "pointercancel", "blur"]) window.addEventListener(name, release);
  button.addEventListener("keydown", (event) => { if (["Space", "Enter"].includes(event.code) && !event.repeat) { event.preventDefault(); press(); } });
  document.addEventListener("keydown", (event) => {
    if (!space || event.code !== "Space" || event.repeat || ["SELECT", "BUTTON", "INPUT", "A"].includes(event.target.tagName)) return;
    event.preventDefault();
    press();
  });
  document.addEventListener("keyup", (event) => { if (["Space", "Enter"].includes(event.code)) release(); });
}
