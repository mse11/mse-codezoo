// Drives the real AnimationExporter (web/anim-export.js) with a three.js model and fake
// frames, headless, and prints what it recorded as JSON for tests/test_anim_export.py.
// Run: node anim_export.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "..", "..", "mse_codezoo", "web");

// just enough of a browser for i18n.js and anim-export.js to load
const store = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
if (!globalThis.navigator) globalThis.navigator = { language: "en" }; // newer Node has its own
globalThis.document = { documentElement: { dataset: { art: "realistic" }, lang: "en" }, createElement: () => ({}) };

const THREE = await import(pathToFileURL(path.join(web, "vendor", "three", "three.module.min.js")).href);
const { AnimationExporter } = await import(pathToFileURL(path.join(web, "anim-export.js")).href);

// a little animal like the stage's: a root group with a head (and eyes in it), a body, a tail
function animal() {
  const model = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  const tail = new THREE.Group();
  const eyes = [new THREE.Group(), new THREE.Group()];
  head.add(...eyes);
  model.add(body, head, tail);
  model.rotation.order = "YXZ";
  Object.assign(model.userData, { head, body, tail, eyes, realistic: true });
  return model;
}

function stage(model) {
  return {
    monkey: model,
    level: { id: "m01-l01", title: "One steak", pack: { id: "lion", animalName: "lion" } },
    position: [0, 0],
    facing: "east",
    tweens: new Set(),
    bubble: { hidden: true, textContent: "" },
    mood: { hidden: true, textContent: "" },
  };
}

const out = {};

// 1. one second at 30 fps, with drawn frames every 16 ms (about 60 a second): the animal
// walks east 2 squares a second, the head nods; at 0.5 s an eye is taken away
{
  const exporter = new AnimationExporter();
  const scene = stage(animal());
  exporter.start({ fps: 30, clipName: "walk test" });
  let eye;
  for (let now = 1000; now <= 2000; now += 16) {
    const time = (now - 1000) / 1000;
    scene.monkey.position.x = time * 2;
    scene.monkey.userData.head.rotation.x = Math.sin(time * 6) * 0.3;
    if (time >= 0.5 && !eye) {
      eye = scene.monkey.userData.eyes[1];
      eye.parent.remove(eye);
    }
    if (now === 1208) exporter.note({ type: "move", from: [0, 0], to: [1, 0] });
    exporter.capture(scene, now);
  }
  const clip = exporter.stop();
  const middle = clip.frames[10];
  out.walk = {
    meta: { format: clip.format, version: clip.version, fps: clip.fps, clipName: clip.clipName, rotationFormat: clip.rotationFormat, character: clip.character, level: clip.level },
    frameCount: clip.frameCount,
    duration: clip.duration,
    bones: clip.bones,
    events: clip.events,
    middle,
    lastBones: Object.keys(clip.frames[clip.frames.length - 1].bones),
    times: clip.frames.slice(0, 5).map((f) => f.time),
  };
}

// 2. quaternions only; the model is swapped for another style halfway (restyle)
{
  const exporter = new AnimationExporter();
  const scene = stage(animal());
  exporter.start({ fps: 60, rotation: "quaternion" });
  for (let now = 0; now <= 500; now += 16) {
    if (now === 256) scene.monkey = animal();
    exporter.capture(scene, now);
  }
  const clip = exporter.stop();
  out.swap = { frameCount: clip.frameCount, keys: Object.keys(clip.frames[3].root), headKeys: Object.keys(clip.frames[20].bones.head), rotationFormat: clip.rotationFormat };
}

// 3. a clip stops by itself at the longest length; capture does nothing when not recording
{
  const exporter = new AnimationExporter({ maxSeconds: 1 });
  const scene = stage(animal());
  exporter.capture(scene, 0); // not recording yet: nothing
  exporter.start();
  for (let now = 0; now <= 3000; now += 16) exporter.capture(scene, now);
  out.limit = { recording: exporter.recording, stoppedAtLimit: exporter.clip.stoppedAtLimit, duration: exporter.clip.duration };
}

console.log(JSON.stringify(out));
