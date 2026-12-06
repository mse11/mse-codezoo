// AnimationExporter: record how the 3D animal moves and save it as a JSON clip, to share
// it and ask for better animations (Settings: Export, and a small ● REC pill while it
// records). See docs/animation-export.md for the file format and a sample frame.
//
// How it hooks in (stage3d.js):
//   Stage3D.loop()      animationExporter.capture(this, now)   every drawn frame
//   Stage3D.play(event) animationExporter.note(event)          each world event (move, grab...)
//   celebrate/eat       animationExporter.note({ type: "celebrate" })
// capture() returns at once unless recording, and samples only when the next frame at the
// chosen rate is due, so drawing is not slowed down. A clip stops by itself at MAX_SECONDS.
//
// What it records, per frame: the animal's root and every moving part the model has
// (head, body, tail, eyes, wings, arms or trunk, a painting's stand; a realistic animal's
// whole skeleton: pelvis, spine, chest, neck, jaw, ears, tail, legs): local position,
// rotation (Euler angles in the part's own order, a quaternion, or both: `rotation`), scale;
// and the movement state:
// the square it is on, its facing, velocity and speed, whether it touches the ground, the
// action playing and any speech bubble. Parts a model doesn't have are left out.

import { t } from "./i18n.js";
import { SPECIES } from "./motion.js";
import { EMOJI } from "./stage.js";

const MAX_SECONDS = 120;
const COPY_LIMIT = 400_000; // characters: longer clips are downloaded, not copied
const round = (value) => Math.round(value * 10000) / 10000;
const vec = (v) => [round(v.x), round(v.y), round(v.z)];

export class AnimationExporter {
  constructor({ fps = 30, rotation = "euler", maxSeconds = MAX_SECONDS } = {}) {
    this.fps = fps;
    this.rotation = rotation; // "euler", "quaternion" or "both"
    this.maxSeconds = maxSeconds;
    this.recording = false;
    this.clip = null;
    this.listeners = new Set();
  }

  // --- controls ---------------------------------------------------------------------------

  start({ fps = this.fps, rotation = this.rotation, clipName = "" } = {}) {
    this.fps = [24, 30, 60].includes(Number(fps)) ? Number(fps) : 30;
    this.rotation = ["euler", "quaternion", "both"].includes(rotation) ? rotation : "euler";
    this.recording = true;
    this.clipName = clipName;
    this.frames = [];
    this.events = [];
    this.bones = new Map(); // name -> {name, parent, path}, every part seen in the clip
    this.startTime = null;
    this.nextTime = 0;
    this.last = null; // the previous sample, for the velocity
    this.action = "idle";
    this.meta = null;
    this.stoppedEarly = false;
    this.changed();
  }

  stop() {
    if (!this.recording) return this.clip;
    this.recording = false;
    this.clip = this.frames.length ? this.build() : null;
    this.changed();
    return this.clip;
  }

  // what is going on, for the buttons: "recording", "ready" (a clip to save) or "empty"
  get status() {
    if (this.recording) return "recording";
    return this.clip ? "ready" : "empty";
  }

  get seconds() {
    const frames = this.recording ? this.frames : this.clip?.frames || [];
    return frames.length ? frames[frames.length - 1].time : 0;
  }

  get frameCount() {
    return this.recording ? this.frames.length : this.clip?.frameCount || 0;
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  changed() {
    for (const listener of this.listeners) listener(this);
  }

  // --- the stage calls these ----------------------------------------------------------------

  // a world event begins (Stage3D.play); kept as the action until the next one
  note(event) {
    if (!this.recording || !event?.type) return;
    this.action = event.type;
    // on the clip's own clock: the last drawn frame's time (events come between frames)
    const time = this.startTime === null ? 0 : round((this.lastNow - this.startTime) / 1000);
    const entry = { time, type: event.type };
    for (const key of ["from", "to", "at", "facing", "item", "text"]) if (event[key] !== undefined) entry[key] = event[key];
    this.events.push(entry);
  }

  // every drawn frame of the 3D stage; samples when the next frame is due
  capture(stage, now) {
    if (!this.recording || !stage?.monkey) return;
    this.lastNow = now;
    if (this.startTime === null) {
      this.startTime = now;
      this.meta = describe(stage);
    }
    const time = (now - this.startTime) / 1000;
    if (time + 1e-6 < this.nextTime) return;
    const step = 1 / this.fps;
    // after a long pause (a hidden tab) the clip skips ahead instead of filling in frames
    this.nextTime = time - this.nextTime > step ? time + step : this.nextTime + step;
    this.frames.push(this.sample(stage, time));
    if (this.frames.length % this.fps === 0) this.changed(); // the REC pill counts seconds
    if (time >= this.maxSeconds) {
      this.stoppedEarly = true;
      this.stop();
    }
  }

  sample(stage, time) {
    const model = stage.monkey;
    if (model !== this.model) {
      // a new model (another style, the stage was reset): find its parts again
      this.model = model;
      this.parts = partsOf(model);
      for (const part of this.parts) if (!this.bones.has(part.name)) this.bones.set(part.name, { name: part.name, parent: part.parent, path: part.path });
    }
    const root = transform(model, this.rotation);
    const bones = {};
    for (const part of this.parts) {
      if (part.object.parent) bones[part.name] = transform(part.object, this.rotation); // gone from the model: left out
    }
    const position = model.position;
    const dt = this.last ? time - this.last.time : 0;
    const velocity = this.last && dt > 0
      ? [round((position.x - this.last.x) / dt), round((position.y - this.last.y) / dt), round((position.z - this.last.z) / dt)]
      : [0, 0, 0];
    this.last = { time, x: position.x, y: position.y, z: position.z };
    const state = {
      square: stage.position ? [...stage.position] : null,
      facing: stage.facing ?? null,
      velocity,
      speed: round(Math.hypot(...velocity)),
      grounded: position.y <= 0.02,
      action: this.action,
      moving: (stage.tweens?.size || 0) > 0,
    };
    if (stage.bubble && !stage.bubble.hidden && stage.bubble.textContent) state.speech = stage.bubble.textContent;
    if (stage.mood && !stage.mood.hidden && stage.mood.textContent) state.mood = stage.mood.textContent;
    return { frame: this.frames.length, time: round(time), root, bones, state };
  }

  // --- the clip -----------------------------------------------------------------------------

  build() {
    const last = this.frames[this.frames.length - 1];
    const meta = this.meta || {};
    const stamp = new Date().toISOString();
    return {
      format: "codezoo-animation",
      version: 1,
      exportedAt: stamp,
      app: "CodeZoo",
      clipName: this.clipName || `${meta.characterId || "animal"}-${meta.level?.id || "clip"}-${stamp.slice(0, 19).replace(/[:T]/g, "-")}`,
      fps: this.fps,
      rotationFormat: this.rotation,
      duration: last.time,
      frameCount: this.frames.length,
      character: { characterId: meta.characterId, name: meta.name, model: meta.model, style: meta.style },
      level: meta.level,
      coordinates: {
        units: "board squares (1 = one square of the board)",
        up: "+y",
        forward: "+z: an animal with rotation y = 0 faces +z (south); east is rotation y = pi/2",
        transforms: "root: on the board; each bone: relative to its parent (see bones[].parent)",
        rotation: "radians, Euler angles applied in the order given in rotation.order",
        quaternion: "[x, y, z, w]",
        velocity: "squares per second, of the root",
      },
      bones: [...this.bones.values()],
      events: this.events,
      frames: this.frames,
      stoppedAtLimit: this.stoppedEarly || undefined,
    };
  }

  toJSON() {
    return this.clip;
  }

  fileName() {
    const name = (this.clip?.clipName || "clip").replace(/[^a-z0-9._-]+/gi, "-");
    return `codezoo-animation-${name}.json`;
  }

  // save the clip as a .json file
  download(fileName = this.fileName()) {
    if (!this.clip) return false;
    const blob = new Blob([JSON.stringify(this.clip, null, 1)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return true;
  }

  // short clips: put the JSON on the clipboard. Answers {ok, reason}: "too-long" (download
  // instead), "no-clipboard" (the browser does not allow it here) or "empty".
  async copyToClipboard() {
    if (!this.clip) return { ok: false, reason: "empty" };
    const text = JSON.stringify(this.clip);
    if (text.length > COPY_LIMIT) return { ok: false, reason: "too-long" };
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    } catch {
      return { ok: false, reason: "no-clipboard" };
    }
  }
}

// the one exporter the stage and the Settings share
export const animationExporter = new AnimationExporter();

// --- what a model is made of ---------------------------------------------------------------------

function describe(stage) {
  const pack = stage.level?.pack || {};
  const model = stage.monkey?.userData || {};
  return {
    characterId: pack.id,
    name: pack.animalName || pack.animal || pack.id,
    model: model.cutout ? "painted" : model.realistic ? "realistic" : "cartoon",
    style: document.documentElement.dataset.art || "cartoon",
    level: stage.level ? { id: stage.level.id, title: stage.level.title } : null,
  };
}

// the parts the stage animates, by name, with where they sit in the model
function partsOf(model) {
  const data = model.userData;
  const found = [];
  const add = (name, object) => {
    if (object?.isObject3D && !found.some((part) => part.object === object)) found.push({ name, object });
  };
  // a realistic animal lists its whole skeleton (models-real.js): pelvis, spine, chest, neck,
  // head, jaw, ears, the tail's base and tip, and every leg's upper, lower and foot bones
  for (const [name, bone] of Object.entries(data.bones || {})) add(name, bone);
  add("head", data.head);
  add("body", data.body);
  add("tail", data.tail);
  (data.eyes || []).forEach((eye, i, all) => add(all.length === 2 ? ["eye_left", "eye_right"][i] : `eye_${i}`, eye));
  (data.wings || []).forEach((wing, i) => add(`wing_${i}`, wing));
  (data.wiggle || []).forEach((limb, i) => add(`limb_${i}`, limb));
  if (data.cutout) {
    add("cutout_stand", data.cutout.stand);
    add("cutout_picture", data.cutout.picture);
  }
  for (const part of found) {
    part.path = pathTo(model, part.object);
    // its parent: the nearest part above it, else the root
    let above = part.object.parent;
    part.parent = "root";
    while (above && above !== model) {
      const owner = found.find((other) => other.object === above);
      if (owner) {
        part.parent = owner.name;
        break;
      }
      above = above.parent;
    }
  }
  return found;
}

function pathTo(model, object) {
  const steps = [];
  for (let node = object; node && node !== model; node = node.parent) {
    steps.unshift(node.parent ? node.parent.children.indexOf(node) : -1);
  }
  return `root/${steps.join("/")}`;
}

function transform(object, rotation = "euler") {
  const result = { position: vec(object.position) };
  if (rotation !== "quaternion") {
    result.rotation = { x: round(object.rotation.x), y: round(object.rotation.y), z: round(object.rotation.z), order: object.rotation.order };
  }
  if (rotation !== "euler") {
    const q = object.quaternion;
    result.quaternion = [round(q.x), round(q.y), round(q.z), round(q.w)];
  }
  result.scale = vec(object.scale);
  return result;
}

// --- the controls: a panel for the Settings, and a small pill while recording -----------------------

function button(text, onClick, className = "small") {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.textContent = text;
  node.addEventListener("click", onClick);
  return node;
}

function secondsText(exporter) {
  return exporter.seconds.toFixed(1);
}

function copyMessage(answer) {
  if (answer.ok) return t("Copied to the clipboard.");
  if (answer.reason === "too-long") return t("The clip is too long to copy; download it instead.");
  return t("Copying isn't allowed here; download the clip instead.");
}

// the Export part of the Settings dialog (look.js)
export function animationExportPanel() {
  const exporter = animationExporter;
  const panel = document.createElement("section");
  panel.className = "export-panel";
  const heading = document.createElement("h3");
  heading.textContent = t("Export");
  const about = document.createElement("p");
  about.className = "hint";
  about.textContent = t("Record how the 3D animal moves and save it as a JSON file, to share it and ask for better animations.");
  const rateLabel = document.createElement("label");
  const rate = document.createElement("select");
  for (const fps of [30, 60]) {
    const option = document.createElement("option");
    option.value = String(fps);
    option.textContent = `${fps}`;
    rate.append(option);
  }
  rate.value = String(exporter.fps);
  rateLabel.append(`${t("Frames per second")} `, rate);
  const turnLabel = document.createElement("label");
  const turn = document.createElement("select");
  for (const [value, word] of [["euler", t("Euler angles")], ["quaternion", t("quaternions")], ["both", t("both")]]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = word;
    turn.append(option);
  }
  turn.value = exporter.rotation;
  turnLabel.append(`${t("Rotations as")} `, turn);
  const record = button("", () => {
    if (exporter.recording) exporter.stop();
    else {
      exporter.start({ fps: rate.value, rotation: turn.value });
      panel.closest("dialog")?.close(); // record while the program runs on the stage
    }
  });
  const download = button(t("⬇ Download .json"), () => exporter.download());
  const copy = button(t("📋 Copy"), async () => {
    status.textContent = copyMessage(await exporter.copyToClipboard());
  });
  const row = document.createElement("div");
  row.className = "export-buttons";
  row.append(record, download, copy);
  const status = document.createElement("p");
  status.className = "hint export-status";
  const note = document.createElement("p");
  note.className = "hint";
  note.textContent = t("Recording works on the 3D stage.");
  const options = document.createElement("div");
  options.className = "export-options";
  options.append(rateLabel, turnLabel);
  panel.append(heading, about, options, row, status, note, modelExport());

  const show = () => {
    const state = exporter.status;
    record.textContent = state === "recording" ? t("■ Stop recording") : t("● Start recording");
    record.classList.toggle("is-recording", state === "recording");
    rate.disabled = turn.disabled = state === "recording";
    download.disabled = copy.disabled = state !== "ready";
    status.textContent =
      state === "recording"
        ? t("Recording: {seconds} s, {frames} frames", { seconds: secondsText(exporter), frames: exporter.frameCount })
        : state === "ready"
          ? t("Clip ready: {seconds} s, {frames} frames", { seconds: secondsText(exporter), frames: exporter.frameCount })
          : t("No clip yet. Start recording, then run your program.");
  };
  const unlisten = exporter.onChange(show);
  new MutationObserver(() => {
    if (!panel.isConnected) unlisten();
  }).observe(document.body, { childList: true });
  show();
  return panel;
}

const ALL = "*";
const ZIP_README = `CodeZoo realistic animals: one .glb file per animal (glTF binary).

Open one in a 3D program such as Blender (File > Import > glTF 2.0), improve it, keep the
bones' names, and export it as glTF Binary named model.glb. Check it with
  node scripts/check_model.mjs <animal> model.glb
then put it in mse_codezoo/content/animals/<animal>/model.glb.
The whole round trip is in docs/realistic-models.md.
`;

// Settings → Export → 3D model: an animal's realistic model as a .glb file, to improve it in
// a 3D program (Blender) and bring it back as model.glb (docs/realistic-models.md)
function modelExport() {
  const part = document.createElement("div");
  part.className = "model-export";
  const heading = document.createElement("h4");
  heading.textContent = t("3D model");
  const about = document.createElement("p");
  about.className = "hint";
  about.textContent = t("Save an animal's realistic 3D model with its skeleton and a walk, as a .glb file for a 3D program such as Blender. Put the improved file back as model.glb in the animal's folder.");
  const label = document.createElement("label");
  const pick = document.createElement("select");
  const everyAnimal = document.createElement("option");
  everyAnimal.value = ALL;
  everyAnimal.textContent = t("🐾 All animals (.zip)");
  pick.append(everyAnimal);
  for (const kind of Object.keys(SPECIES).sort()) {
    const option = document.createElement("option");
    option.value = kind;
    option.textContent = `${EMOJI[kind] || ""} ${kind}`;
    pick.append(option);
  }
  pick.value = document.getElementById("animal-select")?.value || "monkey"; // the animal playing now
  label.append(`${t("Animal")} `, pick);
  const message = document.createElement("p");
  message.className = "hint export-status";
  const saveAs = (data, name, type) => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([data], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    message.textContent = t("Saved {file} ({size} KB).", { file: name, size: Math.round(data.byteLength / 1024) });
  };
  const save = button("", async () => {
    save.disabled = pick.disabled = true;
    try {
      const { realisticModelFile } = await import("./stage3d.js");
      if (pick.value !== ALL) {
        const file = realisticModelFile(pick.value);
        if (!file) throw new Error(pick.value);
        saveAs(file, `codezoo-${pick.value}-realistic.glb`, "model/gltf-binary");
        return;
      }
      // every animal, one after another, letting the page breathe in between
      const { zipFiles } = await import("./model-gltf.js");
      const kinds = Object.keys(SPECIES).sort();
      const files = [{ name: "README.txt", data: ZIP_README }];
      for (const [i, kind] of kinds.entries()) {
        message.textContent = t("Saving the animals: {done} of {total}…", { done: i + 1, total: kinds.length });
        await new Promise((resolve) => setTimeout(resolve, 0));
        const file = realisticModelFile(kind);
        if (file) files.push({ name: `${kind}.glb`, data: file });
      }
      saveAs(zipFiles(files), "codezoo-realistic-animals.zip", "application/zip");
    } catch {
      message.textContent = t("This model could not be saved.");
    } finally {
      save.disabled = pick.disabled = false;
    }
  });
  const caption = () => (save.textContent = pick.value === ALL ? t("⬇ Download .zip") : t("⬇ Download .glb"));
  pick.addEventListener("change", caption);
  caption();
  const row = document.createElement("div");
  row.className = "export-buttons";
  row.append(label, save);
  part.append(heading, about, row, message);
  return part;
}

// the ● REC pill: while recording, and with the finished clip's buttons after it
export function setupRecordingPill() {
  const exporter = animationExporter;
  const pill = document.createElement("div");
  pill.className = "rec-pill";
  pill.hidden = true;
  pill.setAttribute("role", "status");
  document.body.append(pill);
  const show = () => {
    const state = exporter.status;
    if (state === "recording") delete pill.dataset.closed; // a new recording shows it again
    pill.hidden = state === "empty" || pill.dataset.closed === "true";
    if (pill.hidden) return;
    pill.classList.toggle("is-recording", state === "recording");
    if (state === "recording") {
      const label = document.createElement("span");
      label.textContent = `● REC ${secondsText(exporter)} s`;
      pill.replaceChildren(label, button(t("■ Stop recording"), () => exporter.stop()));
    } else {
      const label = document.createElement("span");
      const limit = exporter.clip?.stoppedAtLimit ? ` ${t("(the longest clip)")}` : "";
      label.textContent = `${t("Clip ready: {seconds} s, {frames} frames", { seconds: secondsText(exporter), frames: exporter.frameCount })}${limit}`;
      const message = document.createElement("span");
      message.className = "rec-message";
      const close = button("✕", () => {
        pill.dataset.closed = "true";
        pill.hidden = true;
      });
      close.setAttribute("aria-label", t("Close"));
      pill.replaceChildren(
        label,
        button(t("⬇ Download .json"), () => exporter.download()),
        button(t("📋 Copy"), async () => {
          message.textContent = copyMessage(await exporter.copyToClipboard());
        }),
        close,
        message,
      );
    }
  };
  exporter.onChange(show);
  return pill;
}
