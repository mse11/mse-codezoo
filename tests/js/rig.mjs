// Builds every realistic animal (web/models-real.js) headless with three.js and walks it
// with web/gait.js, measuring what matters: its bones, its feet on the ground while it
// walks, a root that never bobs, and no bone that scales. Prints JSON for tests/test_rig.py.
// Run: node rig.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "..", "..", "mse_codezoo", "web");
const load = (name) => import(pathToFileURL(path.join(web, name)).href);

const THREE = await load("vendor/three/three.module.min.js");
const { makeRealAnimal } = await load("models-real.js");
const { GAITS, cyclesPerSquare, gaitOf, idlePose, restBlend, walkPose } = await load("gait.js");
const { SPECIES } = await load("motion.js");

// the stage's shape helpers, plain (no textures: nothing is drawn here)
const material = () => new THREE.MeshBasicMaterial();
const kit = {
  THREE,
  seg: (n) => n,
  soft: material,
  at: (object, x, y, z) => (object.position.set(x, y, z), object),
  blob: (radius) => new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), material()),
  limb: (radius, length) => new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 2, 8), material()),
  tube: (points, radius) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 8, radius, 6), material()),
  lumpy: (radius) => new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), material()),
  cartoon: (animal, parts, head, extra) => (animal.add(...parts, head), Object.assign(animal.userData, { head, ...extra }), animal),
  setSurface: () => {},
  shadeMesh: (object) => object,
};

const footHeight = (model, leg) => {
  model.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(leg.foot).min.y;
};

const out = {};
for (const kind of Object.keys(SPECIES)) {
  const model = makeRealAnimal(kind, kit);
  const rig = model.userData.rig;
  const report = { type: rig?.type, bones: Object.keys(model.userData.bones || {}) };
  if (rig?.legs) {
    const gait = gaitOf(model, SPECIES[kind]);
    const perSquare = cyclesPerSquare(model, gait);
    const legs = Object.values(rig.legs);
    report.gait = gait.name;
    report.cyclesPerSquare = perSquare;
    report.restFeet = legs.map((leg) => +footHeight(model, leg).toFixed(4));
    let lowest = Infinity;
    let highest = -Infinity;
    let slide = 0;
    const swing = [Infinity, -Infinity];
    // walk one square in 200 small steps, the body gliding as the stage moves it
    let previous = null;
    for (let i = 0; i <= 200; i++) {
      const glide = i / 200;
      model.position.z = glide;
      walkPose(model, glide * perSquare, gait, { stride: 1 / perSquare });
      const feet = legs.map((leg) => {
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(leg.foot);
        return { y: box.min.y, z: (box.min.z + box.max.z) / 2 };
      });
      for (const foot of feet) {
        lowest = Math.min(lowest, foot.y);
        highest = Math.max(highest, foot.y);
      }
      // a foot on the ground (low) should not slide along it
      if (previous) {
        feet.forEach((foot, j) => {
          if (foot.y < 0.004 && previous[j].y < 0.004) slide = Math.max(slide, Math.abs(foot.z - previous[j].z));
        });
      }
      previous = feet;
      swing[0] = Math.min(swing[0], legs[0].upper.rotation.x);
      swing[1] = Math.max(swing[1], legs[0].upper.rotation.x);
    }
    report.walk = { lowest: +lowest.toFixed(4), lift: +highest.toFixed(4), slidePerStep: +slide.toFixed(4), swing: swing.map((v) => +v.toFixed(3)) };
    report.rootY = model.position.y;
  } else if (rig) {
    walkPose(model, 0.3, GAITS[SPECIES[kind]] || GAITS.small, { stride: 0.3 });
  }
  // idle and back to rest: no bone scales, the root stays put
  idlePose(model, 1.7, { breath: 0.02, tail: 0.1 }, true);
  restBlend(model)(1);
  const scaled = [];
  model.traverse((part) => {
    if (part.isMesh) return;
    if (part.name.startsWith("eye")) return;
    if (part.scale.x !== 1 || part.scale.y !== 1 || part.scale.z !== 1) scaled.push(part.name || part.type);
  });
  report.scaledJoints = scaled;
  report.rootScale = model.scale.toArray();
  out[kind] = report;
}

console.log(JSON.stringify(out));
