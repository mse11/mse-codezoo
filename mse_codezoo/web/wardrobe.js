// Clothes and paint for the 3D animals ("My zoo", app.js). Both work for every animal, and for a
// new one, without drawing anything for it:
//
//   clothes  are built for a head, face, neck or body of size 1 and put where the animal has its
//            own (measure()): its skull, its eyes and the round of its body are found in the
//            model. FIT corrects the ones a measurement gets wrong.
//   paint    every part has one colour (stage3d.js soft() notes it); a painted look says which
//            colour to use for which: {"9a6234": "42a5f5"}; for clothes with their name before it:
//            {"scarf:e63946": "42a5f5"}. Eyes are left alone.
//
// A look: {wear: {head: "crown", face: "round", neck: "scarf", back: "cape"}, paint: {…},
// draw: {wings: [lines], cape: [lines]} (drawing.js), marks: [lines on the body] (bodypaint.js)}.

import * as THREE from "./vendor/three/three.module.min.js";
import { addMarks } from "./bodypaint.js";
import { SHEETS, drawSheet, mirrored } from "./drawing.js";

// what can be worn, by its place; the server knows how many stickers each needs (profiles.py)
export const WEAR = {
  hat: "head", cap: "head", sunhat: "head", flowers: "head", party: "head", graduate: "head", crown: "head", wizard: "head",
  round: "face", glasses: "face",
  bow: "neck", scarf: "neck", medal: "neck",
  cape: "back", wings: "back",
};
export const PLACES = ["head", "face", "neck", "back"];

// Where a measurement isn't good enough: added to it, in parts of the measured size.
//   head/neck: {x, y, z: moved, r: bigger or smaller, tilt: leaned back (radians)}
//   head.still: on the body, not on the head (it doesn't nod with it, and has no eyes to clear)
const FIT = {
  lion: { head: { y: 0.55, r: 1.1 }, neck: { r: 1.15, z: 0.25, y: -0.1 } }, // over the mane
  frog: { head: { y: 0.25, z: -0.25, r: 0.75 } }, // behind the eyes
  // eyes on stalks: the hat sits behind them, on the back of the shell
  crab: { head: { y: -0.52, z: -1.15, r: 0.85, still: true }, neck: { y: 0.75, r: 1.45 } },
  octopus: { neck: { y: 0.1, r: 1.12 } },
  snail: { head: { y: 2.75, z: -2.95, r: 1.75, still: true } },
  elephant: { head: { r: 0.95 } },
};
export const fitOf = (kind, breed = "") => ({ ...FIT[kind], ...(breed ? FIT[`${kind}/${breed}`] : {}) });

// --- measuring ----------------------------------------------------------------------------------

const boxIn = (part, frame) => {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  const to = new THREE.Matrix4().copy(frame.matrixWorld).invert().multiply(part.matrixWorld);
  const at = part.geometry.attributes.position;
  for (let i = 0; i < at.count; i++) box.expandByPoint(point.fromBufferAttribute(at, i).applyMatrix4(to));
  return box;
};
const volume = (box) => {
  const size = box.getSize(new THREE.Vector3());
  return size.x * size.y * size.z;
};

function meshes(root, skip = []) {
  const found = [];
  const walk = (node) => {
    if (skip.includes(node) || node.userData.worn) return;
    if (node.isMesh) found.push(node);
    node.children.forEach(walk);
  };
  walk(root);
  return found;
}

// {head, skull: {at, half}, eyes: [{at, r, turn}], body: {frame, at, half}}, in the head's own
// space and the body's
export function measure(animal) {
  const { head, eyes = [], body } = animal.userData;
  if (!head) return null;
  animal.updateMatrixWorld(true);
  const solid = (part) => !part.material.transparent && part.geometry.attributes.position.count > 20;
  const round = (part) => part.geometry.type === "SphereGeometry" || part.geometry.type === "BufferGeometry";
  const biggest = (parts, frame) => {
    const boxes = parts.filter((part) => solid(part) && round(part)).map((part) => boxIn(part, frame));
    return boxes.sort((a, b) => volume(b) - volume(a))[0] ?? new THREE.Box3(new THREE.Vector3(-0.2, -0.2, -0.2), new THREE.Vector3(0.2, 0.2, 0.2));
  };
  const as = (box) => ({ at: box.getCenter(new THREE.Vector3()), half: box.getSize(new THREE.Vector3()).multiplyScalar(0.5) });
  const trunk = body?.isMesh ? as(boxIn(body, animal)) : as(biggest(meshes(body ?? animal, [head]), animal));
  return {
    head,
    skull: as(biggest(meshes(head, eyes), head)),
    eyes: eyes.map((eye) => {
      const box = boxIn(eye.children[0], head);
      return { at: head.worldToLocal(eye.getWorldPosition(new THREE.Vector3())), r: box.getSize(new THREE.Vector3()).y / 2, turn: eye.rotation.y };
    }),
    body: trunk,
  };
}

// --- shapes -------------------------------------------------------------------------------------

let soft; // stage3d.js: the material of the picked style and detail
let seg;
const V = (x, y) => new THREE.Vector2(x, y);
function part(geometry, colour, options) {
  const mesh = new THREE.Mesh(geometry, soft(colour, options));
  mesh.castShadow = true;
  return mesh;
}
function at(node, x, y, z) {
  node.position.set(x, y, z);
  return node;
}
const turned = (profile, colour, options) => part(new THREE.LatheGeometry(profile.map(([x, y]) => V(x, y)), seg(36, 12)), colour, { side: THREE.DoubleSide, ...options });
const ball = (r, colour, options) => part(new THREE.SphereGeometry(r, seg(18, 8), seg(14, 6)), colour, options);
const ring = (r, thick, colour, options) => {
  const mesh = part(new THREE.TorusGeometry(r, thick, seg(10, 5), seg(40, 14)), colour, options);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
};
function set(...parts) {
  const group = new THREE.Group();
  group.add(...parts);
  return group;
}
function star(size, thick, colour) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? size * 0.45 : size;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    shape[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  return part(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }), colour, { gloss: true });
}

// On a head: y = 0 is where it sits, the head there is 1 wide each way.
const ON_HEAD = {
  hat: () => set(
    turned([[0, 0.06], [1.02, 0.06], [1.05, 0.02], [1.02, -0.02], [0.6, 0]], 0x2b2b3a),
    turned([[0.6, 0], [0.62, 0.9], [0.58, 0.96], [0, 0.98]], 0x2b2b3a),
    turned([[0.63, 0.05], [0.635, 0.27]], 0xe0445c),
  ),
  cap: () => {
    const peak = part(new THREE.CylinderGeometry(0.7, 0.7, 0.07, seg(28, 10), 1, false, -Math.PI / 2, Math.PI), 0xffffff);
    peak.scale.z = 1.05;
    peak.rotation.x = 0.16;
    return set(turned([[0.8, -0.12], [0.8, 0.05], [0.7, 0.36], [0.45, 0.58], [0, 0.66]], 0x2f7de1), at(ball(0.08, 0xffffff), 0, 0.67, 0), at(peak, 0, -0.05, 0.68));
  },
  sunhat: () => set(
    turned([[0.6, 0.02], [1.0, 0], [1.32, -0.1], [1.35, -0.07], [1.0, 0.05], [0.6, 0.07]], 0xf3d98b),
    turned([[0.63, 0.02], [0.6, 0.35], [0.42, 0.55], [0, 0.6]], 0xf3d98b),
    turned([[0.655, 0.06], [0.65, 0.22]], 0xff7fa8),
    at(ball(0.13, 0xff7fa8), 0.45, 0.16, 0.5),
  ),
  flowers: () => {
    const wreath = set(ring(0.74, 0.07, 0x4c9a3f));
    const petals = [0xff8fb1, 0xffffff, 0xffd54f, 0xb39ddb];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const flower = set(ball(0.075, i % 4 === 2 ? 0xff9f43 : 0xffd23f));
      for (let k = 0; k < 5; k++) {
        const petal = ball(0.09, petals[i % 4]);
        petal.scale.set(1, 1, 0.45);
        flower.add(at(petal, Math.cos((k / 5) * Math.PI * 2) * 0.115, Math.sin((k / 5) * Math.PI * 2) * 0.115, -0.03));
      }
      flower.position.set(Math.sin(a) * 0.8, 0.05, Math.cos(a) * 0.8);
      flower.rotation.set(-0.35, a, 0, "YXZ");
      wreath.add(flower);
    }
    return wreath;
  },
  party: () => {
    const hat = set(part(new THREE.ConeGeometry(0.52, 1.25, seg(30, 10), 1, true).translate(0, 0.6, 0), 0xffc93c, { side: THREE.DoubleSide }), at(ball(0.16, 0xff5d8f), 0, 1.25, 0), at(ring(0.52, 0.05, 0xff5d8f), 0, 0, 0));
    const dots = [0x42a5f5, 0xff5d8f, 0x66bb6a];
    for (let i = 0; i < 12; i++) {
      const up = 0.18 + (i % 4) * 0.24;
      const r = 0.52 * (1 - up / 1.25);
      hat.add(at(ball(0.065, dots[i % 3]), Math.sin(i * 2.4) * r, up, Math.cos(i * 2.4) * r));
    }
    return hat;
  },
  graduate: () => {
    const board = at(part(new THREE.BoxGeometry(1.75, 0.07, 1.75), 0x26324a), 0, 0.42, 0);
    const string = part(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6), 0xffc93c);
    return set(turned([[0.76, -0.1], [0.74, 0.32], [0, 0.4]], 0x26324a), board, at(ball(0.07, 0xffc93c), 0, 0.48, 0), at(string, 0.86, 0.22, 0.86), at(ball(0.1, 0xffc93c), 0.86, 0, 0.86));
  },
  crown: () => {
    const gold = { gloss: true, side: THREE.DoubleSide };
    const crown = set(turned([[0.68, 0], [0.74, 0.3]], 0xffc22e, gold), at(ring(0.69, 0.05, 0xffd45e, { gloss: true }), 0, 0.02, 0));
    const jewels = [0xe53950, 0x2f7de1, 0x2eae60];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const point = part(new THREE.ConeGeometry(0.2, 0.42, 4).scale(1, 1, 0.22), 0xffc22e, { gloss: true });
      point.position.set(Math.sin(a) * 0.75, 0.46, Math.cos(a) * 0.75);
      point.rotation.y = a;
      crown.add(point, at(ball(0.07, 0xfff1b8, { gloss: true }), Math.sin(a) * 0.75, 0.68, Math.cos(a) * 0.75), at(ball(0.075, jewels[i % 3], { gloss: true }), Math.sin(a) * 0.73, 0.16, Math.cos(a) * 0.73));
    }
    return crown;
  },
  wizard: () => {
    const hat = set(
      turned([[0.62, 0.02], [1.1, -0.02], [1.13, 0.02], [0.62, 0.08]], 0x4b3fa7),
      turned([[0.64, 0], [0.42, 0.62], [0.2, 1.2], [0.02, 1.7]], 0x4b3fa7),
      turned([[0.655, 0.03], [0.6, 0.2]], 0xffc93c),
    );
    for (const [a, up, size] of [[0, 0.5, 0.15], [1.3, 0.75, 0.11], [-1.1, 0.8, 0.12], [2.6, 0.45, 0.14], [-2.4, 0.55, 0.13]]) {
      const r = 0.64 - up * 0.36;
      const bright = star(size, 0.04, 0xffd95e);
      bright.position.set(Math.sin(a) * r, up, Math.cos(a) * r);
      bright.rotation.set(-0.35, a, 0, "YXZ");
      hat.add(bright);
    }
    return hat;
  },
};

// how far the front of each reaches, and how high it is there: what could cover the eyes
const BRIM = {
  hat: [1.05, -0.02], cap: [1.38, -0.16], sunhat: [1.35, -0.1], flowers: [0.9, -0.08], party: [0.55, -0.03], graduate: [0.76, -0.1],
  crown: [0.74, -0.03], wizard: [1.13, -0.02],
};
const MOST_BACK = 0.55; // radians: tipped back further, it would fall off

// How a hat clears the eyes: tipped back until its front edge is over them, and lifted when that
// isn't enough. {tilt, lift}
function clearOfEyes(id, size, y, z, eyes) {
  const [reach, height] = BRIM[id];
  let tilt = 0;
  let lift = 0;
  for (const { at: eye, r } of eyes) {
    const ahead = Math.min(reach * size, eye.z + r - z);
    if (ahead <= 0) continue;
    const missing = eye.y + r * 1.25 - (y + height * size);
    if (missing <= 0) continue;
    const wanted = Math.atan2(missing, ahead);
    tilt = Math.max(tilt, Math.min(MOST_BACK, wanted));
    lift = Math.max(lift, missing - Math.tan(MOST_BACK) * ahead);
  }
  return { tilt, lift: Math.max(0, lift) };
}

// Round a neck 1 wide each way, y = 0 in its middle, the front at +z. userData.front hangs over
// the chest: onChest() brings it forward on a round one.
function hanging(round, ...front) {
  const over = set(...front);
  const all = set(round, over);
  all.userData.front = over;
  return all;
}
const ON_NECK = {
  scarf: () => {
    const scarf = set(ring(1, 0.27, 0xe63946), ring(1.03, 0.265, 0xffffff));
    scarf.children[1].scale.set(1, 1, 0.35); // a white stripe round it
    const knot = at(ball(0.3, 0xe63946), 0.45, -0.1, 1.05);
    const end = part(new THREE.CapsuleGeometry(0.19, 0.65, seg(6, 2), seg(14, 6)), 0xe63946);
    end.scale.z = 0.5;
    end.rotation.set(-0.15, 0, 0.18);
    return hanging(scarf, knot, at(end, 0.55, -0.62, 1.12));
  },
  bow: () => {
    const wings = [-1, 1].map((side) => {
      const wing = part(new THREE.ConeGeometry(0.36, 0.62, seg(20, 8)), 0xff5d8f);
      wing.rotation.z = (side * Math.PI) / 2;
      wing.scale.z = 0.5;
      return at(wing, side * 0.34, 0, 1.16);
    });
    return hanging(ring(1, 0.07, 0xc73a6b), ...wings, at(ball(0.17, 0xc73a6b), 0, 0, 1.2));
  },
  medal: () => {
    const coin = part(new THREE.CylinderGeometry(0.42, 0.42, 0.12, seg(30, 12)), 0xffc22e, { gloss: true });
    coin.rotation.x = Math.PI / 2;
    const ribbon = ring(1, 0.09, 0x2f7de1);
    return hanging(ribbon, at(coin, 0, -0.62, 1.1), at(star(0.24, 0.05, 0xfff1b8), 0, -0.62, 1.15), at(ball(0.1, 0x2f7de1), 0, -0.18, 1.06));
  },
};

// what hangs in front lies on the chest, also on a round one that sticks out further than the neck
function onChest(node, animal, head) {
  const { front } = node.userData;
  animal.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(front);
  const parts = meshes(animal, [head]);
  const middle = box.getCenter(new THREE.Vector3());
  let ahead = 0;
  for (const y of [box.min.y, middle.y]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(middle.x, y, box.max.z + 2), new THREE.Vector3(0, 0, -1), 0, 4);
    const hit = ray.intersectObjects(parts, false)[0];
    if (hit) ahead = Math.max(ahead, hit.point.z - middle.z);
  }
  if (ahead > 0) front.position.z += ahead / node.getWorldScale(new THREE.Vector3()).z;
}

// glasses, made to the animal's own eyes
function spectacles(kind, eyes, push) {
  const dark = kind === "glasses";
  const frame = dark ? 0x1d1d28 : 0xe0445c;
  const group = new THREE.Group();
  const ends = eyes.map(({ at: eye, r, turn }) => {
    const size = r * 1.32;
    const out = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(r * (1.12 + push));
    const lens = new THREE.Group();
    const rim = part(new THREE.TorusGeometry(size, r * 0.15, seg(8, 4), seg(30, 12)), frame, { gloss: true });
    const glass = new THREE.Mesh(
      new THREE.CircleGeometry(size, seg(30, 12)),
      dark ? soft(0x232336, { gloss: true, side: THREE.DoubleSide }) : new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    );
    lens.add(rim, glass);
    lens.position.copy(eye).add(out);
    lens.rotation.y = turn;
    group.add(lens);
    return { lens, size, r };
  });
  if (ends.length === 2) {
    const [left, right] = ends.sort((a, b) => a.lens.position.x - b.lens.position.x);
    const inner = ({ lens, size }, side) => lens.position.clone().add(new THREE.Vector3(side * size * Math.cos(lens.rotation.y), size * 0.15, -side * size * Math.sin(lens.rotation.y)));
    const [a, b] = [inner(left, 1), inner(right, -1)];
    if (b.x - a.x > 0.004) {
      const middle = a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, left.r * 0.25, left.r * 0.25));
      group.add(part(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, middle, b), 8, left.r * 0.13, seg(8, 4)), frame, { gloss: true }));
    }
    for (const [{ lens, size, r }, side] of [[left, -1], [right, 1]]) {
      const from = lens.position.clone().add(new THREE.Vector3(side * size * Math.cos(lens.rotation.y), size * 0.2, -side * size * Math.sin(lens.rotation.y)));
      group.add(part(new THREE.TubeGeometry(new THREE.LineCurve3(from, from.clone().add(new THREE.Vector3(side * r * 0.35, 0, -r * 2.6))), 4, r * 0.1, seg(8, 4)), frame, { gloss: true }));
    }
  }
  return group;
}

// a sheet with its drawing, as a texture; the last few are kept, a new one is made for each line
const drawn = new Map();
function drawing(item, lines, base) {
  const key = `${item} ${base} ${JSON.stringify(lines)}`;
  if (!drawn.has(key)) {
    const canvas = Object.assign(document.createElement("canvas"), { width: 512, height: 512 });
    drawSheet(canvas, item, lines, { whole: true, base });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    drawn.set(key, texture);
    for (const [old, gone] of drawn) {
      if (drawn.size <= 6) break;
      gone.dispose();
      drawn.delete(old);
    }
  }
  return drawn.get(key);
}

// a drawing shines a little by itself: its colours stay the child's also in the shade
const sheetOf = (item, lines, base) => {
  const map = drawing(item, lines, base);
  return { map, emissive: new THREE.Color(0x777777), emissiveMap: map, side: THREE.DoubleSide };
};

// Butterfly wings: on the back of an upright animal, on top of the back of a long one
function wings({ at: middle, half }, lines, base) {
  const long = half.z > half.y * 1.15;
  const size = Math.max(0.6, Math.max(half.x, half.y) * (long ? 3.8 : 4.7));
  const paper = sheetOf("wings", lines, base);
  const pair = new THREE.Group();
  for (const side of [1, -1]) {
    const wing = new THREE.Group();
    for (const outline of SHEETS.wings.shapes) {
      const shape = new THREE.Shape();
      for (const [kind, ...points] of side > 0 ? outline : mirrored(outline)) {
        const at = points.map((value, i) => (i % 2 ? 1 - value : value));
        shape[kind === "M" ? "moveTo" : "bezierCurveTo"](...at);
      }
      const geometry = new THREE.ShapeGeometry(shape, seg(14, 6)); // its uv are x and y: the sheet itself
      geometry.translate(-0.5, -0.5, 0);
      wing.add(part(geometry, 0xffffff, paper));
    }
    wing.rotation.y = side * 0.38; // open, a little to the back
    pair.add(wing);
  }
  pair.scale.setScalar(size);
  pair.position.set(middle.x, middle.y + half.y * (long ? 0.95 : 0.3), middle.z - half.z * (long ? 0.05 : 1.02));
  return pair;
}

// a cape round the back of a body, a little away from it, longer at the hem
function cape({ at: middle, half }, lines, base) {
  const geometry = new THREE.SphereGeometry(1, seg(28, 12), seg(18, 8), Math.PI * 0.02, Math.PI * 0.96, 0.32, 1.75);
  const points = geometry.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const down = (1 - points.getY(i)) / 2; // 0 at the top, 1 below
    const fold = 1 + Math.sin(points.getX(i) * 16) * 0.025 * down;
    points.setX(i, points.getX(i) * (1 + down * 0.16) * fold);
    points.setZ(i, points.getZ(i) * (1 + down * 0.3) * fold);
  }
  geometry.computeVertexNormals();
  geometry.rotateY(Math.PI); // SphereGeometry's half is at +z; the back is at -z
  const cloth = part(geometry, 0xffffff, sheetOf("cape", lines, base));
  cloth.scale.copy(half).multiplyScalar(1.1);
  cloth.position.copy(middle);
  return cloth;
}

// --- dressing -----------------------------------------------------------------------------------

// Puts a look on a model (once: a new look is put on a new model). kit: {soft, seg}
export function dress(animal, kind, breed, look, kit) {
  ({ soft, seg } = kit);
  paint(animal, look?.paint);
  if (look?.marks?.length) addMarks(animal, bodyParts(animal), look.marks, kit);
  const wear = Object.entries(look?.wear || {}).filter(([place, id]) => WEAR[id] === place);
  const found = wear.length ? measure(animal) : null;
  if (!found) return animal;
  const fit = fitOf(kind, breed);
  const { head, skull, eyes, body } = found;
  let item = "";
  const put = (parent, node) => {
    node.userData.worn = true;
    node.userData.item = item;
    node.traverse((part) => {
      const wanted = part.isMesh && !(item in SHEETS) && look.paint?.[keyOf(part, item)];
      if (wanted) part.material.userData.recolour(new THREE.Color(`#${wanted}`));
    });
    parent.add(node);
  };
  for (const [place, id] of wear) {
    item = id;
    if (place === "head") {
      const { x = 0, y = 0, z = 0, r = 1, tilt = 0, still = false } = fit.head || {};
      const size = Math.min(skull.half.x, skull.half.z) * 0.86 * r;
      const node = ON_HEAD[id]();
      const up = skull.at.y + skull.half.y * (0.72 + y);
      const front = skull.at.z + z * skull.half.z;
      const clear = still ? { tilt: 0, lift: 0 } : clearOfEyes(id, size, up, front, eyes);
      node.scale.setScalar(size);
      node.position.set(skull.at.x + x * skull.half.x, up + clear.lift, front);
      node.rotation.x = -tilt - clear.tilt;
      if (still) node.position.add(head.position);
      put(still ? animal : head, node);
    } else if (place === "face" && eyes.length) {
      put(head, spectacles(id, eyes, fit.face?.push ?? 0));
    } else if (place === "neck") {
      const { x = 0, y = 0, z = 0, r = 1, tilt = 0 } = fit.neck || {};
      const size = Math.min(skull.half.x, skull.half.z) * 0.74 * r;
      const node = ON_NECK[id]();
      node.scale.setScalar(size);
      node.position.set(skull.at.x + x * skull.half.x, skull.at.y - skull.half.y * (0.95 - y), skull.at.z + (z - 0.1) * skull.half.z);
      node.rotation.x = -tilt;
      put(head, node);
      onChest(node, animal, head);
    } else if (place === "back") {
      const { x = 0, y = 0, z = 0, r = 1 } = fit.back || {};
      const node = (id === "wings" ? wings : cape)(body, look.draw?.[id] || [], look.paint?.[sheetKey(id)]);
      node.position.add(new THREE.Vector3(x * body.half.x, y * body.half.y, z * body.half.z));
      node.scale.multiplyScalar(r);
      put(animal, node);
    }
  }
  return animal;
}

// --- paint --------------------------------------------------------------------------------------

export const hex = (colour) => new THREE.Color(colour).getHexString();

function paintable(animal) {
  return meshes(animal, animal.userData.eyes || []).filter((part) => part.material.userData.colour !== undefined);
}

// the parts that can be drawn on, in an order that is the same for each model of this animal
export const bodyParts = paintable;

export function paint(animal, colours) {
  if (!colours) return;
  for (const { material } of paintable(animal)) {
    const wanted = colours[hex(material.userData.colour)];
    if (wanted) material.userData.recolour(new THREE.Color(`#${wanted}`));
  }
}

// --- the colours of the clothes ---
// what a colour of a piece of clothing is called in a look: "hat:2b2b3a"
export const sheetKey = (item) => `${item}:${SHEETS[item].base.slice(1)}`; // drawn on: one, the sheet's own
function keyOf(part, item) {
  if (item in SHEETS) return sheetKey(item);
  const { colour } = part.material.userData;
  return colour === undefined ? null : `${item}:${hex(colour)}`; // the glass of glasses has none
}

// every part of what is worn: [{part, key}]
function wornParts(animal) {
  const found = [];
  animal.traverse((node) => {
    const { item } = node.userData;
    if (!item) return;
    node.traverse((part) => {
      const key = part.isMesh && keyOf(part, item);
      if (key) found.push({ part, key });
    });
  });
  return found;
}

// the clothes' colours, piece by piece
export const clothesColours = (animal) => [...new Set(wornParts(animal).map(({ key }) => key))];

// The colour a part had before it was painted: what a tap on it means. Null for eyes.
export function colourOf(animal, part) {
  if (paintable(animal).includes(part)) return hex(part.material.userData.colour);
  return wornParts(animal).find((one) => one.part === part)?.key ?? null;
}

// the parts that had this colour before any paint
export const partsOf = (animal, colour) =>
  colour.includes(":")
    ? wornParts(animal).filter(({ key }) => key === colour).map(({ part }) => part)
    : paintable(animal).filter((part) => hex(part.material.userData.colour) === colour);

// The animal's colours, the ones that cover most first
export function coloursOf(animal) {
  animal.updateMatrixWorld(true);
  const areas = new Map();
  for (const part of paintable(animal)) {
    const size = boxIn(part, animal).getSize(new THREE.Vector3());
    const key = hex(part.material.userData.colour);
    areas.set(key, (areas.get(key) || 0) + size.x * size.y + size.y * size.z + size.x * size.z);
  }
  return [...areas].sort((a, b) => b[1] - a[1]).map(([key]) => key);
}
