// A picture of an animal as it was dressed, painted and drawn on in "My zoo", for the flat
// playground (stage.js), which otherwise draws it as an emoji. The 3D model stands still for it.

import * as THREE from "./vendor/three/three.module.min.js";
import { makeDressed, webglAvailable } from "./stage3d.js";

const SIZE = 384;
export const TURN = { left: -0.85, right: 0.85 }; // where it looks
export const PITCH = Math.atan2(1.7, 9); // seen a little from above
let studio = null; // one renderer for all pictures
const taken = new Map(); // what it shows -> its picture

function open() {
  if (!webglAvailable()) return null;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(-3, 5, 6);
  scene.add(new THREE.HemisphereLight(0xfff8e1, 0x6d7d6d, 2), sun);
  return { renderer, scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 30) };
}

// side: "left" or "right", where it looks. Not one mirrored for the other: a drawing on one side of
// the animal is only there. Gives a data URL, or null where there is no 3D.
export function portrait(kind, breed, look, side = "left") {
  const key = JSON.stringify([kind, breed, look, side]);
  if (taken.has(key)) return taken.get(key);
  studio ??= open();
  if (!studio) return null;
  const { renderer, scene, camera } = studio;
  const animal = makeDressed(kind, breed, look);
  animal.rotation.y = TURN[side];
  scene.add(animal);
  scene.updateMatrixWorld(true);
  camera.position.set(0, 0.5 + Math.tan(PITCH) * 9, 9);
  camera.lookAt(0, 0.5, 0);
  camera.updateMatrixWorld();
  // the picture ends where the animal does, whatever its size
  const box = new THREE.Box3().setFromObject(animal, true).applyMatrix4(camera.matrixWorldInverse);
  const half = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2;
  const middle = (box.min.x + box.max.x) / 2;
  Object.assign(camera, { left: middle - half, right: middle + half, bottom: box.min.y, top: box.min.y + half * 2 });
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  scene.remove(animal);
  if (taken.size > 12) taken.clear();
  taken.set(key, url);
  return url;
}
