const $ = (id) => document.getElementById(id);
const worker = new Worker("./whisper-worker.js", { type: "module" });
let next = 0;
const waiting = new Map();
worker.addEventListener("message", ({ data }) => {
  const job = waiting.get(data.id);
  waiting.delete(data.id);
  data.ok ? job.resolve(data) : job.reject(new Error(data.error));
});
const ask = (message, transfer = []) =>
  new Promise((resolve, reject) => {
    const id = ++next;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, ...message }, transfer);
  });
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

$("load").addEventListener("click", async () => {
  const v = $("variant").value;
  $("status").textContent = "Loading…";
  try {
    const got = await ask({ type: "load", device: $("device").value, files: { encoder: `/model/sk-encoder_model${v}_short.onnx`, decoder: `/model/sk-decoder_model_merged${v}.onnx` } });
    $("status").textContent = `Ready on ${$("device").value}, model ${v || "full size"}: loaded in ${(got.loadMs / 1000).toFixed(1)} s, threads ${got.threads}, isolated ${got.isolated}`;
    $("talk").disabled = $("test").disabled = false;
    loaded = true;
  } catch (error) {
    $("status").textContent = `Failed: ${error.message}`;
  }
});

function wav16(buffer) {
  const view = new DataView(buffer);
  let at = 12;
  while (String.fromCharCode(...new Uint8Array(buffer, at, 4)) !== "data") at += 8 + view.getUint32(at + 4, true);
  const n = view.getUint32(at + 4, true) / 2;
  return Float32Array.from({ length: n }, (_, i) => view.getInt16(at + 8 + 2 * i, true) / 32768);
}

let loaded = false;
const voiceName = () => {
  const v = $("voice").value.trim().toLowerCase();
  if (!/^[a-z0-9]{1,20}$/.test(v)) throw new Error("The voice name can have only small letters and digits.");
  return v;
};
const soundUrl = (voice, i) => `/sounds/a/sk-${voice}-${i}.wav`;

$("test").addEventListener("click", async () => {
  let voice;
  try { voice = voiceName(); } catch (error) { $("result").textContent = error.message; return; }
  const list = (await (await fetch("/sounds/sk.json")).json()).slice(0, Number($("count").value));
  const rows = [];
  $("result").textContent = `${voice}: running…`;
  const times = { mel: [], encoder: [], choose: [], runs: [] };
  let right = 0, sure = 0, sureWrong = 0, done = 0, missing = 0;
  const show = () => {
    $("result").textContent = `${voice}: ${right} of ${done} right${missing ? ` (${missing} not recorded)` : ""} | sure ${sure}, of them wrong ${sureWrong}\nmedian ms: features ${median(times.mel).toFixed(0)}, encoder ${median(times.encoder).toFixed(0)}, choosing ${median(times.choose).toFixed(0)} (${median(times.runs)} decoder runs)\n\n${rows.join("\n")}`;
  };
  for (const [i, s] of list.entries()) {
    const answer = await fetch(soundUrl(voice, i));
    if (!answer.ok) { missing++; continue; }
    const sound = wav16(await answer.arrayBuffer());
    done++;
    const got = await ask({ type: "choose", sound }, [sound.buffer]);
    const ok = got.meaning === s.mean;
    right += ok;
    if (got.margin >= 2) { sure++; sureWrong += !ok; }
    for (const k of ["mel", "encoder", "choose"]) times[k].push(got.ms[k]);
    times.runs.push(got.runs);
    if (!ok) rows.push(`✗ „${s.text}“ → ${got.meaning} (${got.margin.toFixed(1)})`);
    show();
  }
  if (done) show();
  else $("result").textContent = `${voice}: no sentences recorded yet.`;
});

// hold to speak
let recorder = null;
const chunks = [];
async function press() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  chunks.length = 0;
  recorder = new MediaRecorder(stream);
  recorder.addEventListener("dataavailable", (e) => chunks.push(e.data));
  recorder.addEventListener("stop", async () => {
    stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(chunks, { type: recorder.mimeType });
    const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
    const sound = audio.getChannelData(0).slice();
    $("heard").textContent = "…";
    const got = await ask({ type: "choose", sound }, [sound.buffer]);
    $("heard").textContent = `${got.meaning}  (sure: ${got.margin.toFixed(1)}; ${(got.ms.mel + got.ms.encoder + got.ms.choose).toFixed(0)} ms)`;
  });
  recorder.start();
  $("talk").classList.add("on");
}
function release() {
  if (recorder?.state === "recording") setTimeout(() => recorder.stop(), 150);
  $("talk").classList.remove("on");
}
$("talk").addEventListener("pointerdown", press);
for (const e of ["pointerup", "pointerleave"]) $("talk").addEventListener(e, release);

// record mode: read the test sentences aloud, each saved as a WAV for the test above
const rec = { list: [], at: 0, voice: "", stream: null, recorder: null, chunks: [], have: [], last: null };

function wavBytes(sound) {
  const out = new DataView(new ArrayBuffer(44 + 2 * sound.length));
  const text = (at, s) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); out.setUint32(4, 36 + 2 * sound.length, true); text(8, "WAVE");
  text(12, "fmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  text(36, "data"); out.setUint32(40, 2 * sound.length, true);
  sound.forEach((x, i) => out.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, x)) * 32767, true));
  return out.buffer;
}

function showSentence() {
  const s = rec.list[rec.at];
  $("rec-at").textContent = rec.at + 1;
  $("rec-of").textContent = rec.list.length;
  $("rec-have").textContent = rec.have[rec.at] ? "(recorded already: read it again to replace it)" : "";
  $("say").textContent = s.text;
  $("listen").disabled = !rec.have[rec.at];
  $("back").disabled = rec.at === 0;
  $("skip").disabled = rec.at === rec.list.length - 1;
}

function move(by) {
  rec.at = Math.max(0, Math.min(rec.list.length - 1, rec.at + by));
  $("rec-status").textContent = "";
  showSentence();
}

$("rec-start").addEventListener("click", async () => {
  try {
    rec.voice = voiceName();
    if (["lili", "child", "ljs"].includes(rec.voice)) throw new Error("That name is a computer voice: choose another, such as me.");
    rec.list = await (await fetch("/sounds/sk.json")).json();
    rec.have = await Promise.all(rec.list.map(async (_, i) => (await fetch(soundUrl(rec.voice, i), { method: "HEAD" })).ok));
    // the microphone stays open, so the beginning of a sentence is never lost while it starts
    rec.stream ??= await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
  } catch (error) {
    const noMicrophone = ["NotAllowedError", "NotFoundError"].includes(error.name);
    $("rec-status").textContent = noMicrophone ? `No microphone (${error.message}). Allow it for this page, or open http://localhost:8796 in Chrome or Edge.` : error.message;
    $("rec").hidden = true;
    return;
  }
  const first = rec.have.indexOf(false);
  rec.at = first < 0 ? 0 : first;
  $("rec").hidden = false;
  document.activeElement?.blur();
  $("rec-status").textContent = `${rec.have.filter(Boolean).length} of ${rec.list.length} recorded for ${rec.voice}.`;
  showSentence();
});

function startRecording() {
  if (!rec.stream || rec.recorder?.state === "recording") return;
  rec.chunks = [];
  rec.recorder = new MediaRecorder(rec.stream);
  rec.recorder.addEventListener("dataavailable", (e) => rec.chunks.push(e.data));
  rec.recorder.addEventListener("stop", saveRecording);
  rec.recorder.start();
  $("hold").classList.add("on");
  $("rec-status").textContent = "Recording…";
}

function stopRecording() {
  $("hold").classList.remove("on");
  if (rec.recorder?.state === "recording") setTimeout(() => rec.recorder.stop(), 250);
}

async function saveRecording() {
  const at = rec.at, s = rec.list[at];
  const blob = new Blob(rec.chunks, { type: rec.recorder.mimeType });
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
  const sound = audio.getChannelData(0).slice();
  const loudest = sound.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  if (sound.length < 0.4 * 16000 || loudest < 0.02) {
    $("rec-status").textContent = "Too short or too quiet: not saved. Hold the button the whole time you read.";
    return;
  }
  const answer = await fetch(`/record/sk-${rec.voice}-${at}.wav`, { method: "POST", body: wavBytes(sound) });
  if (!answer.ok) {
    $("rec-status").textContent = `Not saved: the server answered ${answer.status}.`;
    return;
  }
  rec.have[at] = true;
  rec.last = sound;
  let note = `Saved sentence ${at + 1} (${(sound.length / 16000).toFixed(1)} s).`;
  if (loaded) {
    const copy = sound.slice();
    const got = await ask({ type: "choose", sound: copy }, [copy.buffer]);
    note += got.meaning === s.mean ? ` Understood ✓ ${got.meaning}` : ` Understood ✗ ${got.meaning} (wanted ${s.mean})`;
  }
  if (rec.at === at && at < rec.list.length - 1) move(1);
  else showSentence();
  $("rec-status").textContent = note;
  if (rec.have.every(Boolean)) $("rec-status").textContent += ` All ${rec.list.length} recorded: run the test with the voice ${rec.voice}.`;
}

$("listen").addEventListener("click", async () => {
  const context = new AudioContext();
  const audio = await context.decodeAudioData(await (await fetch(soundUrl(rec.voice, rec.at))).arrayBuffer());
  const source = context.createBufferSource();
  source.buffer = audio;
  source.connect(context.destination);
  source.addEventListener("ended", () => context.close());
  source.start();
});
$("back").addEventListener("click", () => move(-1));
$("skip").addEventListener("click", () => move(1));
$("hold").addEventListener("pointerdown", startRecording);
for (const e of ["pointerup", "pointerleave"]) $("hold").addEventListener(e, stopRecording);
const typing = () => ["INPUT", "SELECT"].includes(document.activeElement?.tagName);
addEventListener("keydown", (e) => {
  if ($("rec").hidden || !rec.stream || typing()) return;
  if (e.code === "Space") { e.preventDefault(); if (!e.repeat) startRecording(); }
  else if (e.code === "ArrowLeft") move(-1);
  else if (e.code === "ArrowRight") move(1);
});
addEventListener("keyup", (e) => {
  if (e.code === "Space" && !$("rec").hidden && !typing()) { e.preventDefault(); stopRecording(); }
});
