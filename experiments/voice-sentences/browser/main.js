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

$("test").addEventListener("click", async () => {
  const voice = $("voice").value;
  const list = (await (await fetch("/sounds/sk.json")).json()).slice(0, Number($("count").value));
  const rows = [];
  const times = { mel: [], encoder: [], choose: [], runs: [] };
  let right = 0, sure = 0, sureWrong = 0;
  for (const [i, s] of list.entries()) {
    const sound = wav16(await (await fetch(`/sounds/a/sk-${voice}-${i}.wav`)).arrayBuffer());
    const got = await ask({ type: "choose", sound }, [sound.buffer]);
    const ok = got.meaning === s.mean;
    right += ok;
    if (got.margin >= 2) { sure++; sureWrong += !ok; }
    for (const k of ["mel", "encoder", "choose"]) times[k].push(got.ms[k]);
    times.runs.push(got.runs);
    if (!ok) rows.push(`✗ „${s.text}“ → ${got.meaning} (${got.margin.toFixed(1)})`);
    $("result").textContent = `${voice}: ${right} of ${i + 1} right | sure ${sure}, of them wrong ${sureWrong}\nmedian ms: features ${median(times.mel).toFixed(0)}, encoder ${median(times.encoder).toFixed(0)}, choosing ${median(times.choose).toFixed(0)} (${median(times.runs)} decoder runs)\n\n${rows.join("\n")}`;
  }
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
