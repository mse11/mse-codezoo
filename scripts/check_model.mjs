// Check an improved realistic animal before it goes into the zoo (docs/realistic-models.md):
// reads the .glb, puts the built-in skeleton on by bone names, walks it, and says what
// would go wrong in the app.
//
//   node scripts/check_model.mjs lion path/to/model.glb
//
// Exit code 0 when the app can use the model, 1 when it can't (it would draw the built-in
// model instead).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const [kind, file] = process.argv.slice(2);
if (!kind || !file) {
  console.error("usage: node scripts/check_model.mjs <animal> <model.glb>");
  process.exit(2);
}
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "mse_codezoo", "web");
const load = (name) => import(pathToFileURL(path.join(web, name)).href);
const THREE = await load("vendor/three/three.module.min.js");
const { makeRealAnimal } = await load("models-real.js");
const { cyclesPerSquare, gaitOf, walkPose } = await load("gait.js");
const { SPECIES } = await load("motion.js");
const { applyRig, describeRig, nameParts, parseGLB } = await load("model-gltf.js");

if (!SPECIES[kind]) {
  console.error(`no animal called ${kind}; the animals are: ${Object.keys(SPECIES).sort().join(", ")}`);
  process.exit(2);
}
const material = () => new THREE.MeshStandardMaterial();
const kit = {
  THREE, seg: (n) => n, soft: material, at: (o, x, y, z) => (o.position.set(x, y, z), o),
  blob: (r) => new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), material()),
  limb: (r, l) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 2, 8), material()),
  tube: (p, r) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q))), 8, r, 6), material()),
  lumpy: (r) => new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), material()), setSurface: () => {}, shadeMesh: (o) => o,
};

const bytes = fs.readFileSync(file);
const builtIn = nameParts(makeRealAnimal(kind, kit), kind);
const read = await parseGLB(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), THREE);
const { model, missing } = applyRig(read, describeRig(builtIn));
let triangles = 0;
let meshes = 0;
read.traverse((part) => {
  if (!part.isMesh) return;
  meshes++;
  const geometry = part.geometry;
  triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
});
const size = (object) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
const lines = [`${kind}: ${(bytes.length / 1024).toFixed(0)} KB, ${meshes} meshes, ${Math.round(triangles)} triangles`];
let ok = true;
const saidAnimal = read.userData.extras?.codezoo?.animal; // kept when the 3D program keeps custom properties
if (saidAnimal && saidAnimal !== kind) lines.push(`! this file was saved from the ${saidAnimal}, not the ${kind}`);
if (!model) {
  ok = false;
  lines.push(`✗ missing bones (keep these names in the 3D program): ${missing.join(", ")}`);
} else {
  model.position.set(0, 0, 0);
  model.quaternion.identity();
  model.scale.set(1, 1, 1);
  model.updateMatrixWorld(true);
  const [now, before] = [size(model), size(builtIn)];
  lines.push(`✓ skeleton found (${Object.keys(model.userData.bones).length} bones)`);
  lines.push(`  size ${now.toArray().map((v) => v.toFixed(2)).join(" × ")} (built-in ${before.toArray().map((v) => v.toFixed(2)).join(" × ")}), one board square = 1`);
  const legs = Object.values(model.userData.rig.legs || {});
  if (legs.length) {
    const lowest = (leg) => new THREE.Box3().setFromObject(leg.foot).min.y;
    const feet = legs.map(lowest);
    const off = feet.filter((y) => Math.abs(y) > 0.02);
    if (off.length) lines.push(`! feet not on the ground: lowest points ${feet.map((y) => y.toFixed(3)).join(", ")} (should be about 0)`);
    else lines.push("✓ feet on the ground");
    const gait = gaitOf(model, SPECIES[kind]);
    let sunk = 0;
    for (let i = 0; i <= 40; i++) {
      walkPose(model, i / 40, gait, { stride: 1 / cyclesPerSquare(model, gait) });
      model.updateMatrixWorld(true);
      sunk = Math.min(sunk, ...legs.map(lowest));
    }
    lines.push(sunk < -0.03 ? `! a foot sinks ${(-sunk).toFixed(3)} into the ground while walking` : "✓ walks without sinking into the ground");
  }
  if (triangles > 150000) lines.push("! many triangles: a slow tablet may stutter (aim for under 50 000)");
}
console.log(lines.join("\n"));
process.exit(ok ? 0 : 1);
