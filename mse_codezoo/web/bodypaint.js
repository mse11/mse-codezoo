// Drawing on the animal itself ("My zoo"): each line is a row of small flat dabs that lie on the
// surface where the mouse or finger went, overlapping into a line. A dab belongs to the part it is
// on (a nodding head takes it along), so this works on every model as it is.
//
// Kept with the look (looks.js) as [{c: "rrggbb", s: 1-3, t?: tool, p: [part, x, y, z, nx, ny, nz, …]}]:
// the part's number, the place on it in thousandths and the direction it faces in hundredths, both
// in the part's own space.

import * as THREE from "./vendor/three/three.module.min.js";
import { dice } from "./drawing.js";

const FIELDS = 7;
export const MOST_DABS = 2500; // as in profiles.py
const LINES = 150;
const RADIUS = { 1: 0.013, 2: 0.026, 3: 0.05 };
const WIDE = { crayon: 1, brush: 1.05, pencil: 0.5, spray: 1.7 };
export const radiusOf = (s, t = "crayon") => Math.max(0.008, RADIUS[s] * WIDE[t]);
export const dabs = (lines) => lines.reduce((sum, { p }) => sum + p.length / FIELDS, 0);
export const roomOn = (lines, line) => lines.length < LINES && dabs(lines) + line.p.length / FIELDS <= MOST_DABS;

// what each tool leaves in one dab: white is drawn, black isn't
const stamps = new Map();
function stamp(tool) {
  if (stamps.has(tool)) return stamps.get(tool);
  const canvas = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
  const g = canvas.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#fff";
  const next = dice(11);
  const around = (count, reach, size) => {
    for (let i = 0; i < count; i++) {
      const [turn, far] = [next() * Math.PI * 2, reach * Math.sqrt(next())];
      g.beginPath();
      g.arc(64 + Math.cos(turn) * far, 64 + Math.sin(turn) * far, size * (0.6 + next() * 0.8), 0, Math.PI * 2);
      g.fill();
    }
  };
  if (tool === "spray") around(26, 58, 3.4);
  else if (tool === "brush") {
    g.arc(64, 64, 61, 0, Math.PI * 2);
    g.fill();
  } else around(tool === "pencil" ? 60 : 150, 56, 7); // wax and lead: rough at the edge, with gaps
  const texture = new THREE.CanvasTexture(canvas);
  stamps.set(tool, texture);
  return texture;
}

// A dab as round as the part it lies on: its middle on the surface, its edge bent down with it, so
// that neighbours lie on each other and catch the light alike. bend: its size over the roundness.
const discs = new Map();
function discFor(bend) {
  const key = Math.round(bend * 20) / 20;
  if (!discs.has(key)) {
    const disc = new THREE.PlaneGeometry(2, 2, 6, 6);
    const { position, normal } = disc.attributes;
    for (let i = 0; i < position.count; i++) {
      const [x, y] = [position.getX(i), position.getY(i)];
      position.setZ(i, (-(x * x + y * y) * key) / 2);
      const long = Math.hypot(x * key, y * key, 1);
      normal.setXYZ(i, (x * key) / long, (y * key) / long, 1 / long);
    }
    discs.set(key, disc);
  }
  return discs.get(key);
}
const FRONT = new THREE.Vector3(0, 0, 1);

// Puts lines on a model at rest. parts: its parts by number (wardrobe.js bodyParts). first: how many
// lines lie under these. Gives what was added, to take it off again.
export function addMarks(animal, parts, lines, { soft, first = 0 }) {
  animal.updateMatrixWorld(true);
  const toAnimal = animal.matrixWorld.clone().invert();
  const groups = new Map(); // part, tool and size -> its dabs
  lines.forEach((line, i) => {
    const tool = line.t || "crayon";
    for (let k = 0; k < line.p.length; k += FIELDS) {
      const part = parts[line.p[k]];
      if (!part) continue; // another breed has fewer parts
      const key = `${line.p[k]} ${tool} ${line.s}`;
      if (!groups.has(key)) groups.set(key, { part, tool, s: line.s, dabs: [] });
      groups.get(key).dabs.push({ line, order: first + i, spot: line.p.slice(k + 1, k + FIELDS) });
    }
  });
  const added = [];
  for (const { part, tool, s, dabs: all } of groups.values()) {
    const place = toAnimal.clone().multiply(part.matrixWorld); // the part in the animal's space
    const back = place.clone().invert();
    const straight = new THREE.Matrix3().getNormalMatrix(place);
    part.geometry.boundingBox ?? part.geometry.computeBoundingBox();
    const half = part.geometry.boundingBox.clone().applyMatrix4(place).getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const most = Math.max(0.006, Math.min(half.x, half.y, half.z) * 0.85); // not wider than a thin leg
    const size = Math.min(radiusOf(s, tool), most);
    const sides = [half.x, half.y, half.z].sort((a, b) => a - b);
    const round = (sides[0] + sides[2]) / 2;
    const material = soft(0xffffff, { alphaMap: stamp(tool), alphaTest: 0.5 });
    const marks = new THREE.InstancedMesh(discFor(size / round), material, all.length);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    all.forEach(({ line, order, spot }, i) => {
      const normal = new THREE.Vector3(spot[3], spot[4], spot[5]).applyMatrix3(straight).normalize();
      const at = new THREE.Vector3(spot[0], spot[1], spot[2]).multiplyScalar(0.001).applyMatrix4(place);
      at.addScaledVector(normal, 0.0025 + order * 0.00006); // later lines over earlier ones
      turn.setFromUnitVectors(FRONT, normal).multiply(spin.setFromAxisAngle(FRONT, i * 2.4));
      matrix.compose(at, turn, new THREE.Vector3(size, size, size));
      marks.setMatrixAt(i, matrix.premultiply(back));
      marks.setColorAt(i, new THREE.Color(`#${line.c}`));
    });
    // no shadows on them: so close to the surface, its own would make stripes
    marks.userData.worn = true; // not a part to paint or measure
    marks.raycast = () => {}; // drawn through
    part.add(marks);
    added.push(marks);
  }
  return () => {
    for (const marks of added) {
      marks.parent?.remove(marks);
      marks.material.dispose();
      marks.dispose();
    }
  };
}

// one dab as it is kept, for a place the mouse is over. hit: from a Raycaster
export function dabAt(parts, hit) {
  const number = parts.indexOf(hit.object);
  if (number < 0 || !hit.face) return null;
  const at = hit.object.worldToLocal(hit.point.clone()).multiplyScalar(1000);
  const normal = hit.normal ?? hit.face.normal; // the smooth one, or the dabs would shine like scales
  const whole = [at.x, at.y, at.z, normal.x * 100, normal.y * 100, normal.z * 100].map((value) => Math.round(value) || 0);
  return [number, ...whole];
}

// The lines without the dabs near these ones (the rubber), each measured on its own part
export function rubOut(parts, lines, rubbed, s) {
  const reach = RADIUS[s] * 1.3;
  const scales = new Map();
  const near = (p, k) => {
    for (let i = 0; i < rubbed.length; i += FIELDS) {
      if (rubbed[i] !== p[k]) continue;
      if (!scales.has(p[k])) scales.set(p[k], parts[p[k]]?.scale ?? new THREE.Vector3(1, 1, 1));
      const by = scales.get(p[k]);
      const far = Math.hypot((rubbed[i + 1] - p[k + 1]) * by.x, (rubbed[i + 2] - p[k + 2]) * by.y, (rubbed[i + 3] - p[k + 3]) * by.z) / 1000;
      if (far < reach) return true;
    }
    return false;
  };
  return lines
    .map((line) => {
      const p = [];
      for (let k = 0; k < line.p.length; k += FIELDS) if (!near(line.p, k)) p.push(...line.p.slice(k, k + FIELDS));
      return p.length === line.p.length ? line : { ...line, p };
    })
    .filter(({ p }) => p.length);
}

// Spots all over the animal, for who can't draw them
export function spots(parts, count = 45) {
  const p = [];
  const big = parts.map((part, number) => ({ part, number })).filter(({ part }) => {
    part.geometry.boundingSphere ?? part.geometry.computeBoundingSphere();
    return part.geometry.boundingSphere.radius * Math.max(part.scale.x, part.scale.y, part.scale.z) > 0.12;
  });
  for (let i = 0; i < count && big.length; i++) {
    const { part, number } = big[i % big.length];
    const { position, normal } = part.geometry.attributes;
    const v = Math.floor(Math.random() * position.count);
    p.push(number, ...[position.getX(v) * 1000, position.getY(v) * 1000, position.getZ(v) * 1000, normal.getX(v) * 100, normal.getY(v) * 100, normal.getZ(v) * 100].map((value) => Math.round(value) || 0));
  }
  return p;
}
