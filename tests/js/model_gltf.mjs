// Round trip of every realistic animal through a .glb file (web/model-gltf.js), headless:
// build the model, write it with its walk, read the file back, put the skeleton back on by
// bone names, and walk it. Prints JSON for tests/test_model_gltf.py.
// Run: node model_gltf.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "..", "..", "mse_codezoo", "web");
const load = (name) => import(pathToFileURL(path.join(web, name)).href);

const THREE = await load("vendor/three/three.module.min.js");
const { makeRealAnimal } = await load("models-real.js");
const { cyclesPerSquare, gaitOf, walkPose } = await load("gait.js");
const { SPECIES } = await load("motion.js");
const { applyRig, describeRig, nameParts, parseGLB, sampleClip, toGLB, zipFiles } = await load("model-gltf.js");

const material = (color = 0xffffff) => new THREE.MeshStandardMaterial({ color });
const kit = {
  THREE,
  seg: (n) => Math.max(4, Math.round(n / 2)),
  soft: (color, options = {}) => Object.assign(material(color), options.transparent ? { transparent: true, opacity: options.opacity } : {}),
  at: (object, x, y, z) => (object.position.set(x, y, z), object),
  blob: (radius, color) => new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), material(color)),
  limb: (radius, length, color) => new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 2, 8), material(color)),
  tube: (points, radius, color) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 8, radius, 6), material(color)),
  lumpy: (radius, color) => new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), material(color)),
  setSurface: () => {},
  shadeMesh: (object) => object,
};

const feet = (model) => {
  model.updateMatrixWorld(true);
  return Object.values(model.userData.rig?.legs || {}).map((leg) => +new THREE.Box3().setFromObject(leg.foot).min.y.toFixed(4));
};

const out = {};
const files = [];
for (const kind of Object.keys(SPECIES)) {
  const model = nameParts(makeRealAnimal(kind, kit), kind);
  const rig = describeRig(model);
  const gait = gaitOf(model, SPECIES[kind]);
  const perSquare = model.userData.rig.legs ? cyclesPerSquare(model, gait) : 1;
  const walk = sampleClip(model, THREE, "walk", 1, (t) => walkPose(model, t, gait, { stride: 1 / perSquare }), 12);
  const glb = toGLB(model, THREE, { animations: [walk], extras: { codezoo: { animal: kind } } });
  const back = await parseGLB(glb, THREE);
  const { model: rebuilt, missing } = applyRig(back, rig);
  const report = { bytes: glb.byteLength, missing, tracks: walk.tracks.length, meshes: 0, meshesBack: 0 };
  model.traverse((part) => part.isMesh && report.meshes++);
  back.traverse((part) => part.isMesh && report.meshesBack++);
  if (rebuilt) {
    report.type = rebuilt.userData.rig.type;
    report.bones = Object.keys(rebuilt.userData.bones).sort();
    report.bonesBefore = Object.keys(model.userData.bones).sort();
    report.feet = feet(rebuilt);
    report.feetBefore = feet(model);
    report.extras = back.userData.extras?.codezoo?.animal;
    // it walks like the built-in one
    walkPose(rebuilt, 0.3, gait, { stride: 1 / perSquare });
    walkPose(model, 0.3, gait, { stride: 1 / perSquare });
    report.walkFeet = feet(rebuilt);
    report.walkFeetBefore = feet(model);
  }
  out[kind] = report;
  files.push({ name: `${kind}.glb`, data: glb });
}
// "All animals": every file in one .zip, as Settings → Export saves it
out._zip = Buffer.from(zipFiles([{ name: "README.txt", data: "CodeZoo ✓" }, ...files])).toString("base64");
console.log(JSON.stringify(out));
