// The scenery of each movie-look world (world-fx.js): landmarks and wildlife that say at a
// glance where the board is, placed round it like a film set.
//   - sea: a lighthouse on the rocks, a palm islet, a sailboat and a buoy, starfish and shells
//     on little sandbanks, gulls circling and fish leaping out of the waves
//   - pond: reeds and cattails, a wooden jetty, a mossy log, stones, a duck paddling round,
//     dragonflies darting and a fish jumping
//   - ice: icebergs, an igloo, snowy pine trees, a snowman, a fishing hole, a seal-grey rock
//   - jungle: giant trees with roots and hanging vines, a waterfall into a pool, banana plants,
//     big leaves, red flowers, mossy stones and blue butterflies
//   - forest: tall pines and round trees, a stump, a log, toadstools, berry bushes, butterflies
//   - savanna: acacia trees, a big rock, a termite mound, a water hole, birds flying in a V
//   - farm: a red barn, a windmill turning, hay bales, a vegetable patch, sunflowers, an apple
//     tree and a scarecrow
//   - fantasy: a castle on a cloud with waving flags, a rainbow, floating islands with glowing
//     crystals, glowing mushrooms
// Tall things stand behind and beside the board; in front only low things, so nothing hides
// a square. All in the board's space (squares 1 apart from (0, 0), ground at y = -0.3).

import * as THREE from "./vendor/three/three.module.min.js";

const GROUND = -0.3;
// the scenery is kept small: it frames the board and the animal, it isn't the star
const PROP = 0.65;
const pick = (i, salt = 0) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

// one material per look, shared by every prop that uses it
const materials = new Map();
function mat(color, extra = {}) {
  const key = `${color}:${JSON.stringify(extra)}`;
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: false, ...extra }));
  }
  return materials.get(key);
}
const flat = (color, extra = {}) => mat(color, { flatShading: true, roughness: 0.85, ...extra });
const glow = (color, strength = 1.2) => mat(color, { emissive: color, emissiveIntensity: strength, roughness: 0.4 });

function mesh(geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}
const group = (...children) => {
  const g = new THREE.Group();
  for (const child of children) g.add(child);
  return g;
};

// --- building blocks ---------------------------------------------------------------------

function rock(size, color = 0x8d8a86, i = 0, moss = 0) {
  const r = mesh(new THREE.DodecahedronGeometry(size, 0), flat(color));
  r.scale.set(1 + pick(i, 1) * 0.4, 0.55 + pick(i, 2) * 0.35, 1 + pick(i, 3) * 0.3);
  r.rotation.set(pick(i, 4), pick(i, 5) * 6, pick(i, 6) * 0.4);
  if (!moss) return r;
  const cap = mesh(new THREE.SphereGeometry(size * 0.85, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), mat(moss, { roughness: 0.95 }));
  cap.position.y = size * 0.18;
  cap.scale.y = 0.6;
  return group(r, cap);
}

function trunk(height, radius, color = 0x6d4c33) {
  return mesh(new THREE.CylinderGeometry(radius * 0.75, radius, height, 8), mat(color, { roughness: 0.9 }), 0, height / 2, 0);
}

// a round leafy tree, from a few lumpy balls; `fruit` puts little coloured balls on it
function roundTree(height, colors, i = 0, fruit = 0) {
  const tree = group(trunk(height * 0.55, height * 0.07));
  const balls = 4;
  for (let k = 0; k < balls; k++) {
    const r = height * (0.22 + pick(i * 9 + k, 1) * 0.08);
    const a = (k / balls) * Math.PI * 2 + pick(i, 2);
    const ball = mesh(new THREE.IcosahedronGeometry(r, 1), flat(colors[k % colors.length]),
      Math.cos(a) * height * 0.14, height * (0.62 + pick(i * 9 + k, 3) * 0.18), Math.sin(a) * height * 0.14);
    tree.add(ball);
  }
  tree.add(mesh(new THREE.IcosahedronGeometry(height * 0.26, 1), flat(colors[0]), 0, height * 0.86, 0));
  if (fruit) {
    const g = new THREE.SphereGeometry(height * 0.035, 8, 6);
    for (let k = 0; k < 9; k++) {
      const a = pick(i * 31 + k, 4) * Math.PI * 2;
      const up = 0.55 + pick(i * 31 + k, 5) * 0.35;
      tree.add(mesh(g, mat(fruit, { roughness: 0.35 }), Math.cos(a) * height * 0.3, height * up, Math.sin(a) * height * 0.3, false));
    }
  }
  return tree;
}

function pine(height, i = 0, snow = false, color = 0x2f6b3a) {
  const tree = group(trunk(height * 0.25, height * 0.05, 0x5d4030));
  for (let k = 0; k < 3; k++) {
    const r = height * (0.3 - k * 0.07);
    const h = height * (0.42 - k * 0.06);
    const y = height * (0.3 + k * 0.2) + h / 2;
    tree.add(mesh(new THREE.ConeGeometry(r, h, 8), flat([color, 0x2a5e34, 0x37784a][(k + i) % 3]), 0, y, 0));
    if (snow) {
      const cap = mesh(new THREE.ConeGeometry(r * 0.5, h * 0.32, 8), flat(0xf7fbff, { roughness: 0.6 }), 0, y + h * 0.36, 0);
      tree.add(cap);
    }
  }
  return tree;
}

function bush(size, color, i = 0, berries = 0) {
  const b = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    b.add(mesh(new THREE.IcosahedronGeometry(size * (0.6 + pick(i * 5 + k, 1) * 0.4), 1), flat(color),
      (k - 1) * size * 0.6, size * 0.45, (pick(i * 5 + k, 2) - 0.5) * size * 0.5));
  }
  if (berries) {
    const g = new THREE.SphereGeometry(size * 0.1, 6, 5);
    for (let k = 0; k < 8; k++) {
      b.add(mesh(g, mat(berries, { roughness: 0.3 }), (pick(i * 7 + k, 3) - 0.5) * size * 1.8,
        size * (0.5 + pick(i * 7 + k, 4) * 0.5), size * 0.45 + pick(i * 7 + k, 5) * 0.1, false));
    }
  }
  return b;
}

function toadstool(size, cap = 0xd84a3a, i = 0, light = false) {
  const stem = mesh(new THREE.CylinderGeometry(size * 0.18, size * 0.24, size * 0.7, 10), mat(0xf4ead6), 0, size * 0.35, 0);
  const top = mesh(new THREE.SphereGeometry(size * 0.48, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    light ? glow(cap, 0.9) : mat(cap, { roughness: 0.45 }), 0, size * 0.66, 0);
  top.scale.y = 0.75;
  const m = group(stem, top);
  const spot = new THREE.SphereGeometry(size * 0.07, 6, 4);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + pick(i, 1);
    m.add(mesh(spot, light ? glow(0xffffff, 0.6) : mat(0xffffff), Math.cos(a) * size * 0.3, size * 0.92, Math.sin(a) * size * 0.3, false));
  }
  m.rotation.z = (pick(i, 2) - 0.5) * 0.3;
  return m;
}

function log(length, radius = 0.12, color = 0x7b5a3c) {
  const l = mesh(new THREE.CylinderGeometry(radius, radius * 1.05, length, 10), mat(color, { roughness: 0.95 }), 0, radius * 0.8, 0);
  l.rotation.z = Math.PI / 2;
  const ring = new THREE.CircleGeometry(radius * 0.95, 12);
  const end = mesh(ring, mat(0xd9b98b), length / 2 + 0.001, radius * 0.8, 0, false);
  end.rotation.y = Math.PI / 2;
  const other = end.clone();
  other.position.x = -length / 2 - 0.001;
  other.rotation.y = -Math.PI / 2;
  return group(l, end, other);
}

function flowers(count, colors, spread, i = 0) {
  const f = new THREE.Group();
  const stem = new THREE.CylinderGeometry(0.008, 0.008, 0.2, 4);
  const head = new THREE.SphereGeometry(0.045, 8, 6);
  for (let k = 0; k < count; k++) {
    const x = (pick(i * 13 + k, 1) - 0.5) * spread;
    const z = (pick(i * 13 + k, 2) - 0.5) * spread;
    const h = 0.12 + pick(i * 13 + k, 3) * 0.12;
    const s = mesh(stem, mat(0x4f8f2f), x, h / 2, z, false);
    s.scale.y = h / 0.2;
    f.add(s, mesh(head, mat(colors[k % colors.length], { roughness: 0.5 }), x, h, z, false));
  }
  return f;
}

// a flat leaf shape, for big jungle leaves, palm fronds and butterfly wings
function leafShape(length, width) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(width, length * 0.45, 0, length);
  s.quadraticCurveTo(-width, length * 0.45, 0, 0);
  return new THREE.ShapeGeometry(s, 8);
}

// --- animals and things that move ---------------------------------------------------------

// a bird seen from afar: a body and two wings that flap
function bird(color = 0xffffff, wing = 0xdfe6ea, size = 1) {
  const body = mesh(new THREE.SphereGeometry(0.06 * size, 8, 6), mat(color), 0, 0, 0, false);
  body.scale.set(1, 0.8, 2);
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.04 * size);
  shape.lineTo(0.28 * size, 0.02 * size);
  shape.lineTo(0, 0.05 * size);
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  const left = mesh(g, mat(wing, { side: THREE.DoubleSide }), 0, 0, 0, false);
  const right = mesh(g, mat(wing, { side: THREE.DoubleSide }), 0, 0, 0, false);
  right.scale.x = -1;
  const b = group(body, left, right);
  b.userData.flap = (s) => {
    const a = Math.sin(s) * 0.6;
    left.rotation.z = a;
    right.rotation.z = -a;
  };
  return b;
}

function butterfly(color, i = 0) {
  const g = leafShape(0.13, 0.11);
  g.rotateZ(-Math.PI / 2);
  g.rotateX(-Math.PI / 2);
  const wingMat = mat(color, { side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.25, roughness: 0.4 });
  const left = new THREE.Mesh(g, wingMat);
  const right = new THREE.Mesh(g, wingMat);
  right.scale.x = -1;
  const body = mesh(new THREE.CapsuleGeometry(0.012, 0.07, 3, 6), mat(0x2b2118), 0, 0, 0, false);
  body.rotation.x = Math.PI / 2;
  const b = group(body, left, right);
  b.userData.flap = (s) => {
    const a = 0.25 + Math.abs(Math.sin(s * 9 + i)) * 1.1;
    left.rotation.z = a;
    right.rotation.z = -a;
  };
  return b;
}

function dragonfly(i = 0) {
  const body = mesh(new THREE.CapsuleGeometry(0.012, 0.18, 3, 6), mat(0x1fa3b8, { metalness: 0.4, roughness: 0.3 }), 0, 0, 0, false);
  body.rotation.x = Math.PI / 2;
  const wing = new THREE.PlaneGeometry(0.16, 0.035);
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, roughness: 0.1 });
  const d = group(body);
  const wings = [];
  for (const [x, z] of [[0.09, -0.03], [-0.09, -0.03], [0.08, 0.02], [-0.08, 0.02]]) {
    const w = new THREE.Mesh(wing, wingMat);
    w.position.set(x, 0.01, z);
    w.rotation.x = -Math.PI / 2;
    wings.push(w);
    d.add(w);
  }
  d.userData.flap = (s) => wings.forEach((w, k) => (w.rotation.y = Math.sin(s * 40 + k + i) * 0.25));
  return d;
}

function fish(color = 0xff8a3d) {
  const body = mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(color, { roughness: 0.3, metalness: 0.2 }), 0, 0, 0, false);
  body.scale.set(0.55, 0.8, 1.6);
  const tail = mesh(new THREE.ConeGeometry(0.06, 0.09, 4), mat(color), 0, 0, -0.13, false);
  tail.rotation.x = -Math.PI / 2;
  tail.scale.x = 0.3;
  return group(body, tail);
}

// something leaping out of the water now and then, with a ring where it went in
function leaper(thing, x, z, i, { period = 5, height = 0.7, length = 0.9, size = 1 } = {}) {
  const holder = group(thing);
  thing.scale.setScalar(size);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.14, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  const all = group(holder, ring);
  all.userData.absolute = true;
  const dir = pick(i, 1) * Math.PI * 2;
  all.userData.update = (s) => {
    const p = ((s + pick(i, 2) * period) % period) / period; // 0..1
    const jump = Math.min(1, p / 0.28); // the leap takes the first part of the cycle
    holder.visible = p < 0.28;
    const along = (jump - 0.5) * length;
    holder.position.set(x + Math.cos(dir) * along, GROUND - 0.05 + Math.sin(jump * Math.PI) * height, z + Math.sin(dir) * along);
    holder.rotation.set(0, -dir + Math.PI / 2, 0);
    thing.rotation.x = (jump - 0.5) * 2.2;
    const splash = p < 0.28 ? 0 : Math.min(1, (p - 0.28) / 0.25);
    ring.position.set(x + Math.cos(dir) * length * 0.5, GROUND + 0.01, z + Math.sin(dir) * length * 0.5);
    ring.scale.setScalar(0.5 + splash * 2.5);
    ring.material.opacity = splash > 0 && splash < 1 ? (1 - splash) * 0.7 : 0;
  };
  return all;
}

// --- landmarks ------------------------------------------------------------------------------

function lighthouse() {
  const l = new THREE.Group();
  l.add(rock(0.7, 0x7d776f, 3, 0), rock(0.45, 0x8a847b, 7, 0));
  l.children[1].position.set(0.45, 0, 0.25);
  const bands = 5;
  for (let k = 0; k < bands; k++) {
    const r0 = 0.32 - k * 0.035;
    const seg = mesh(new THREE.CylinderGeometry(r0 - 0.035, r0, 0.32, 16), mat(k % 2 ? 0xffffff : 0xd9443b, { roughness: 0.5 }), 0, 0.25 + k * 0.32, 0);
    l.add(seg);
  }
  const top = 0.25 + bands * 0.32;
  l.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16), mat(0x3c3c46), 0, top - 0.12, 0));
  const lamp = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 12), glow(0xfff3b0, 2.2), 0, top, 0, false);
  l.add(lamp, mesh(new THREE.ConeGeometry(0.19, 0.22, 16), mat(0xd9443b, { roughness: 0.4 }), 0, top + 0.22, 0));
  // a soft beam sweeping round
  const beamGeo = new THREE.ConeGeometry(0.3, 2.0, 16, 1, true);
  beamGeo.translate(0, -1.0, 0);
  beamGeo.rotateZ(Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
    color: 0xfff6c8, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  beam.position.y = top;
  l.add(beam);
  l.userData.update = (s) => {
    beam.rotation.y = s * 0.8;
  };
  return l;
}

function palmIslet(i = 0) {
  const sand = mesh(new THREE.SphereGeometry(0.75, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf2d79b, { roughness: 1 }), 0, -0.08, 0);
  sand.scale.y = 0.35;
  const isle = group(sand);
  // a curved trunk from short segments
  const segs = 7;
  let x = 0;
  let y = 0.1;
  for (let k = 0; k < segs; k++) {
    const seg = mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.24, 8), mat(k % 2 ? 0x9b7653 : 0x8a6747, { roughness: 0.9 }), x, y + 0.12, 0);
    seg.rotation.z = -0.1 - k * 0.04;
    isle.add(seg);
    x += Math.sin(0.1 + k * 0.04) * 0.24;
    y += Math.cos(0.1 + k * 0.04) * 0.23;
  }
  const crown = new THREE.Group();
  crown.position.set(x, y + 0.08, 0);
  const frond = leafShape(0.75, 0.16);
  frond.rotateX(-Math.PI / 2);
  for (let k = 0; k < 7; k++) {
    const f = mesh(frond, mat(k % 2 ? 0x3f9a3a : 0x2f8030, { side: THREE.DoubleSide }), 0, 0, 0);
    f.rotation.set(0.55, (k / 7) * Math.PI * 2, 0, "YXZ");
    crown.add(f);
  }
  const nut = new THREE.SphereGeometry(0.05, 8, 6);
  for (let k = 0; k < 3; k++) crown.add(mesh(nut, mat(0x6b4a2b), Math.cos(k * 2) * 0.06, -0.06, Math.sin(k * 2) * 0.06));
  isle.add(crown, flowers(2, [0xff7aa8], 0.5, i));
  isle.userData.update = (s) => {
    crown.rotation.z = Math.sin(s * 0.9 + i) * 0.06;
    crown.rotation.x = Math.cos(s * 0.7 + i) * 0.04;
  };
  return isle;
}

function sailboat(i = 0) {
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.45, 0.12);
  hullShape.lineTo(0.5, 0.12);
  hullShape.quadraticCurveTo(0.35, -0.08, 0.1, -0.1);
  hullShape.lineTo(-0.35, -0.1);
  hullShape.lineTo(-0.45, 0.12);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.26, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  hullGeo.translate(0, 0, -0.13);
  const hull = mesh(hullGeo, mat(0x2f6fb3, { roughness: 0.4 }));
  const mast = mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.95, 6), mat(0x8a6747), 0, 0.58, 0);
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 0.78);
  sailShape.lineTo(0.48, 0);
  const sail = mesh(new THREE.ShapeGeometry(sailShape), mat(0xfffaf0, { side: THREE.DoubleSide, roughness: 0.8 }), 0.02, 0.2, 0);
  const jibShape = new THREE.Shape();
  jibShape.moveTo(0, 0);
  jibShape.lineTo(0, 0.6);
  jibShape.lineTo(-0.32, 0);
  const jib = mesh(new THREE.ShapeGeometry(jibShape), mat(0xf26b5b, { side: THREE.DoubleSide }), -0.02, 0.2, 0);
  const flag = mesh(new THREE.PlaneGeometry(0.12, 0.07), mat(0xffd54f, { side: THREE.DoubleSide }), 0.06, 1.05, 0, false);
  const boat = group(hull, mast, sail, jib, flag);
  boat.userData.update = (s) => {
    boat.position.y = GROUND + 0.02 + Math.sin(s * 1.2 + i) * 0.03;
    boat.rotation.z = Math.sin(s * 0.9 + i) * 0.06;
    boat.rotation.x = Math.cos(s * 1.1 + i) * 0.04;
    flag.rotation.y = Math.sin(s * 6) * 0.4;
  };
  return boat;
}

function buoy(i = 0) {
  const b = group(
    mesh(new THREE.SphereGeometry(0.14, 14, 10), mat(0xe8453c, { roughness: 0.4 }), 0, 0.02, 0),
    mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.35, 8), mat(0xffffff), 0, 0.25, 0),
    mesh(new THREE.SphereGeometry(0.04, 8, 6), glow(0xfff176, 1.5), 0, 0.45, 0, false),
  );
  b.userData.update = (s) => {
    b.position.y = GROUND + Math.sin(s * 1.6 + i) * 0.035;
    b.rotation.z = Math.sin(s * 1.3 + i) * 0.12;
  };
  return b;
}

function starfish(color, size = 0.12) {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const r = k % 2 ? size * 0.42 : size;
    const a = (k / 10) * Math.PI * 2;
    if (k === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.02, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  return mesh(g, mat(color, { roughness: 0.6 }), 0, 0.01, 0);
}

function sandbank(i, things) {
  const sand = mesh(new THREE.SphereGeometry(0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf0d394, { roughness: 1 }), 0, -0.04, 0);
  sand.scale.set(1.3, 0.18, 0.9);
  const bank = group(sand);
  things.forEach((t, k) => {
    t.position.x += (pick(i * 3 + k, 1) - 0.5) * 0.5;
    t.position.z += (pick(i * 3 + k, 2) - 0.5) * 0.3;
    t.position.y += 0.04;
    t.rotation.y = pick(i * 3 + k, 3) * 6;
    bank.add(t);
  });
  return bank;
}

function shell(color = 0xffc8b8) {
  const s = mesh(new THREE.ConeGeometry(0.06, 0.12, 8), mat(color, { roughness: 0.4 }), 0, 0.04, 0);
  s.rotation.z = Math.PI / 2.4;
  return s;
}

function reeds(i = 0, count = 9) {
  const r = new THREE.Group();
  const blade = new THREE.CylinderGeometry(0.008, 0.018, 1, 5);
  const top = new THREE.CapsuleGeometry(0.035, 0.12, 3, 6);
  for (let k = 0; k < count; k++) {
    const h = 0.5 + pick(i * 17 + k, 1) * 0.55;
    const x = (pick(i * 17 + k, 2) - 0.5) * 0.4;
    const z = (pick(i * 17 + k, 3) - 0.5) * 0.4;
    const b = mesh(blade, mat(k % 3 ? 0x5f8f3a : 0x7aa547), x, h / 2, z, false);
    b.scale.y = h;
    b.rotation.z = (pick(i * 17 + k, 4) - 0.5) * 0.2;
    r.add(b);
    if (k % 3 === 0) r.add(mesh(top, mat(0x6b4226, { roughness: 0.9 }), x, h - 0.04, z, false));
  }
  r.userData.sway = 0.07;
  return r;
}

function jetty(length = 1.6) {
  const j = new THREE.Group();
  const plank = new THREE.BoxGeometry(0.16, 0.035, 0.5);
  const wood = [mat(0xa07a52, { roughness: 0.9 }), mat(0x8d6a45, { roughness: 0.9 })];
  for (let x = 0; x < length; x += 0.18) j.add(mesh(plank, wood[Math.round(x / 0.18) % 2], x, 0.1, (pick(x * 10, 1) - 0.5) * 0.03));
  const post = new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6);
  for (const x of [0.05, length / 2, length - 0.1]) for (const z of [-0.24, 0.24]) j.add(mesh(post, wood[1], x, -0.05, z));
  return j;
}

function duck() {
  const body = mesh(new THREE.SphereGeometry(0.12, 12, 10), mat(0xf5f0e6, { roughness: 0.6 }), 0, 0.05, 0);
  body.scale.set(0.8, 0.7, 1.15);
  const head = mesh(new THREE.SphereGeometry(0.065, 10, 8), mat(0x2f7d4f, { roughness: 0.4, metalness: 0.2 }), 0, 0.17, 0.1);
  const beak = mesh(new THREE.ConeGeometry(0.025, 0.07, 6), mat(0xf4a12f), 0, 0.16, 0.18);
  beak.rotation.x = Math.PI / 2;
  const tail = mesh(new THREE.ConeGeometry(0.04, 0.08, 5), mat(0xf5f0e6), 0, 0.09, -0.15);
  tail.rotation.x = -2.2;
  return group(body, head, beak, tail);
}

function iceberg(size, i = 0) {
  const g = new THREE.Group();
  const ice = flat(0xeaf6ff, { roughness: 0.3, metalness: 0.05, emissive: 0x9fd3ff, emissiveIntensity: 0.12 });
  const peaks = 3;
  for (let k = 0; k < peaks; k++) {
    const h = size * (1.9 - k * 0.4) * (0.8 + pick(i * 7 + k, 1) * 0.4);
    const p = mesh(new THREE.ConeGeometry(size * (0.55 - k * 0.08), h, 5 + k), ice, (k - 1) * size * 0.45, h / 2 - 0.1, (pick(i * 7 + k, 2) - 0.5) * size * 0.4);
    p.rotation.y = pick(i * 7 + k, 3) * 3;
    g.add(p);
  }
  const base = mesh(new THREE.CylinderGeometry(size * 0.95, size * 1.05, 0.2, 7), flat(0xd8eefc, { roughness: 0.3 }), 0, -0.02, 0);
  g.add(base);
  return g;
}

function igloo() {
  const snow = mat(0xf6fbff, { roughness: 0.55 });
  const dome = mesh(new THREE.SphereGeometry(0.55, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), snow);
  const door = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 16, 1, false, 0, Math.PI), snow, 0, 0, 0.55);
  door.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  const hole = mesh(new THREE.CircleGeometry(0.14, 16, 0, Math.PI), mat(0x29435a), 0, 0.0, 0.76, false);
  const lines = new THREE.Group();
  const ringGeo = new THREE.TorusGeometry(1, 0.008, 4, 40);
  for (const y of [0.15, 0.3, 0.42]) {
    const r = Math.sqrt(0.55 ** 2 - y ** 2) + 0.004;
    const ring = mesh(ringGeo, mat(0xc9dff0), 0, y, 0, false);
    ring.scale.setScalar(r);
    ring.rotation.x = Math.PI / 2;
    lines.add(ring);
  }
  return group(dome, door, hole, lines);
}

function snowman() {
  const snow = mat(0xffffff, { roughness: 0.6 });
  const s = group(
    mesh(new THREE.SphereGeometry(0.22, 16, 12), snow, 0, 0.18, 0),
    mesh(new THREE.SphereGeometry(0.16, 16, 12), snow, 0, 0.48, 0),
    mesh(new THREE.SphereGeometry(0.11, 16, 12), snow, 0, 0.7, 0),
  );
  const nose = mesh(new THREE.ConeGeometry(0.025, 0.12, 8), mat(0xf57c1f), 0, 0.7, 0.15);
  nose.rotation.x = Math.PI / 2;
  const eye = new THREE.SphereGeometry(0.016, 6, 5);
  s.add(nose, mesh(eye, mat(0x222222), -0.04, 0.74, 0.1), mesh(eye, mat(0x222222), 0.04, 0.74, 0.1));
  s.add(mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.12, 12), mat(0x2b2b33), 0, 0.84, 0), mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.015, 16), mat(0x2b2b33), 0, 0.78, 0));
  const scarf = mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 16), mat(0xd9443b), 0, 0.6, 0);
  scarf.rotation.x = Math.PI / 2;
  s.add(scarf);
  for (const side of [-1, 1]) {
    const arm = mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.3, 4), mat(0x5d4030), side * 0.26, 0.55, 0);
    arm.rotation.z = side * -1.0;
    s.add(arm);
  }
  return s;
}

function giantTree(height, i = 0) {
  const t = new THREE.Group();
  const bark = mat(0x5b4331, { roughness: 0.95 });
  t.add(mesh(new THREE.CylinderGeometry(0.22, 0.34, height, 10), bark, 0, height / 2, 0));
  // buttress roots
  for (let k = 0; k < 5; k++) {
    const root = mesh(new THREE.ConeGeometry(0.12, 0.7, 4), bark, 0, 0.2, 0);
    const a = (k / 5) * Math.PI * 2 + pick(i, 1);
    root.position.set(Math.cos(a) * 0.32, 0.18, Math.sin(a) * 0.32);
    root.rotation.set(0, -a, 0);
    root.rotateZ(0.9);
    root.scale.set(1, 1, 0.35);
    t.add(root);
  }
  // moss and a canopy of big leaf clumps
  t.add(mesh(new THREE.CylinderGeometry(0.235, 0.3, height * 0.25, 10, 1, true), mat(0x4f7d2f, { roughness: 1 }), 0, height * 0.3, 0));
  const greens = [0x1f5c26, 0x2d7a33, 0x3a8f3c];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const c = mesh(new THREE.IcosahedronGeometry(0.7 + pick(i * 5 + k, 2) * 0.4, 1), flat(greens[k % 3]),
      Math.cos(a) * 0.75, height + pick(i * 5 + k, 3) * 0.4, Math.sin(a) * 0.75);
    c.scale.y = 0.55;
    t.add(c);
  }
  return t;
}

// a vine hanging down from above, with little leaves, that sways
function vine(length, i = 0) {
  const points = [];
  for (let k = 0; k <= 8; k++) points.push(new THREE.Vector3(Math.sin(k * 0.8 + i) * 0.06, -k * (length / 8), Math.cos(k * 0.6 + i) * 0.05));
  const curve = new THREE.CatmullRomCurve3(points);
  const v = group(mesh(new THREE.TubeGeometry(curve, 24, 0.018, 5), mat(0x4e6b2a, { roughness: 0.9 }), 0, 0, 0, false));
  const leaf = leafShape(0.14, 0.07);
  for (let k = 1; k < 8; k++) {
    const p = curve.getPoint(k / 8);
    const l = mesh(leaf, mat(k % 2 ? 0x3f8f3a : 0x2f7a30, { side: THREE.DoubleSide }), p.x, p.y, p.z, false);
    l.rotation.set(0.3, k * 2.1, k % 2 ? 0.9 : -0.9);
    v.add(l);
  }
  v.userData.update = (s) => {
    v.rotation.z = Math.sin(s * 0.8 + i * 1.7) * 0.07;
    v.rotation.x = Math.cos(s * 0.6 + i) * 0.04;
  };
  return v;
}

// water that flows: streaks moving along the plane's v, white foam where it lands (`foamAt`
// near v = 0), see-through at its sides
function flowingWater(speed = 1.4, foamAt = 0.18) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform float time; varying vec2 vUv;
      float h(float x){ return fract(sin(x * 91.17) * 43758.5453); }
      void main(){
        float lane = floor(vUv.x * 22.0);
        float rate = ${speed.toFixed(2)} * (0.8 + h(lane) * 0.6);
        float flow = fract(vUv.y * 2.5 + time * rate + h(lane + 3.0) * 5.0);
        float streak = smoothstep(0.6, 0.95, flow) * (0.5 + h(lane + 7.0) * 0.5);
        float foam = smoothstep(${foamAt.toFixed(2)}, 0.0, vUv.y);
        vec3 deep = vec3(0.22, 0.62, 0.86);
        vec3 light = vec3(0.62, 0.9, 1.0);
        vec3 col = mix(deep, light, 0.35 + 0.35 * sin(vUv.x * 30.0 + time));
        col = mix(col, vec3(1.0), clamp(streak * 0.8 + foam, 0.0, 1.0));
        float edge = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
        gl_FragColor = vec4(col, (0.82 + streak * 0.15 + foam * 0.2) * edge);
      }`,
  });
}

// A waterfall facing the board: a mossy cliff, a stream running over its top edge and down
// in a wide sheet into a pool, with foam, spray and rings where it lands. Rocks stand at the
// sides only, so nothing hides the water.
function waterfall(width = 1.0, height = 1.7) {
  const fall = new THREE.Group();
  const stone = [0x6f6a5a, 0x7d7865, 0x625e50];
  const moss = 0x4f8a2f;
  // the cliff behind: a wall of big rocks, a grassy top
  for (let k = 0; k < 5; k++) {
    const r = rock(0.42 + pick(k, 1) * 0.1, stone[k % 3], k + 20, k % 2 ? moss : 0);
    r.position.set((k - 2) * 0.45, height * (0.25 + (k % 2) * 0.35), -0.95);
    r.scale.multiplyScalar(1.2);
    fall.add(r);
  }
  fall.add(mesh(new THREE.BoxGeometry(width + 1.3, height, 0.5), flat(0x5f5b4d), 0, height / 2, -0.55));
  const lip = mesh(new THREE.CylinderGeometry(1, 1, 0.14, 12), mat(0x3f8f35, { roughness: 0.9 }), 0, height + 0.05, -0.6);
  lip.scale.set((width + 1.5) / 2, 1, 0.42);
  fall.add(lip);
  // the stream on top, flowing to the edge, and the sheet of water falling from it
  const stream = flowingWater(1.0, 0.0);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.9, 0.6), stream);
  top.rotation.x = -Math.PI / 2;
  top.rotation.z = Math.PI; // its v runs towards the edge
  top.position.set(0, height + 0.13, -0.42);
  const sheet = flowingWater(1.6, 0.16);
  const drop = new THREE.Mesh(new THREE.PlaneGeometry(width, height + 0.1, 1, 1), sheet);
  drop.position.set(0, (height + 0.1) / 2, -0.12);
  drop.rotation.x = 0.06; // leaning out a little at the top
  fall.add(top, drop);
  // rocks either side of the falling water, not in front of it
  for (const side of [-1, 1]) {
    const big = rock(0.42, stone[side > 0 ? 1 : 0], 30 + side, moss);
    big.position.set(side * (width / 2 + 0.38), 0.25, 0.0);
    const small = rock(0.24, stone[2], 33 + side, 0);
    small.position.set(side * (width / 2 + 0.25), 0.05, 0.42);
    fall.add(big, small);
  }
  // the pool, with foam where the water lands and rings spreading
  const pool = mesh(new THREE.CircleGeometry(1, 32), mat(0x2f8fb0, { roughness: 0.05, metalness: 0.15 }), 0, 0.02, 0.35, false);
  pool.rotation.x = -Math.PI / 2;
  pool.scale.set(width * 0.85, 0.62, 1);
  const shore = mesh(new THREE.RingGeometry(0.96, 1.12, 32), flat(0x7d7865), 0, 0.015, 0.35, false);
  shore.rotation.x = -Math.PI / 2;
  shore.scale.copy(pool.scale);
  fall.add(pool, shore);
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  const foam = [];
  for (let k = 0; k < 7; k++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.09 + pick(k, 2) * 0.06, 10, 8), foamMat);
    f.position.set((k / 6 - 0.5) * width * 0.9, 0.05, -0.02 + pick(k, 3) * 0.1);
    f.scale.y = 0.55;
    foam.push(f);
    fall.add(f);
  }
  const rings = [];
  for (let k = 0; k < 3; k++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.035, 0.12);
    rings.push(ring);
    fall.add(ring);
  }
  // spray: little drops thrown up and falling back where the water lands
  const drops = [];
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.8, depthWrite: false });
  for (let k = 0; k < 14; k++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), dropMat);
    drops.push(d);
    fall.add(d);
  }
  const mist = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }));
  mist.position.set(0, 0.15, 0.05);
  mist.scale.set(width * 1.2, 0.45, 0.6);
  fall.add(mist);
  fall.userData.update = (s) => {
    stream.uniforms.time.value = s;
    sheet.uniforms.time.value = s;
    foam.forEach((f, k) => {
      const p = 1 + Math.sin(s * 6 + k * 1.9) * 0.18;
      f.scale.set(p, 0.55 * p, p);
    });
    rings.forEach((ring, k) => {
      const t = (s * 0.5 + k / rings.length) % 1;
      ring.scale.set(1 + t * width * 2.2, 1 + t * 1.6, 1);
      ring.material.opacity = (1 - t) * 0.55;
    });
    drops.forEach((d, k) => {
      const t = (s * 0.9 + pick(k, 4)) % 1;
      const x = (pick(k, 5) - 0.5) * width;
      d.position.set(x + (pick(k, 6) - 0.5) * 0.3 * t, 0.05 + Math.sin(t * Math.PI) * (0.25 + pick(k, 7) * 0.25), 0.02 + t * 0.35);
    });
    mist.material.opacity = 0.2 + Math.sin(s * 2.3) * 0.05;
    mist.scale.x = width * 1.2 + Math.sin(s * 1.7) * 0.08;
  };
  return fall;
}

function bananaPlant(i = 0) {
  const p = group(mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.9, 8), mat(0x6f8f3a), 0, 0.45, 0));
  const leaf = leafShape(0.9, 0.22);
  leaf.rotateX(-Math.PI / 2);
  for (let k = 0; k < 6; k++) {
    const l = mesh(leaf, mat(k % 2 ? 0x4caf50 : 0x3d9440, { side: THREE.DoubleSide }), 0, 0.85, 0);
    l.rotation.set(0.6 + pick(i * 5 + k, 1) * 0.3, (k / 6) * Math.PI * 2, 0, "YXZ");
    p.add(l);
  }
  const bunch = new THREE.Group();
  const banana = new THREE.CapsuleGeometry(0.025, 0.1, 3, 6);
  for (let k = 0; k < 7; k++) {
    const b = mesh(banana, mat(0xf2d33c, { roughness: 0.5 }), Math.cos(k) * 0.05, -k * 0.025, Math.sin(k) * 0.05, false);
    b.rotation.set(0.4, k, 0.5);
    bunch.add(b);
  }
  bunch.position.set(0.1, 0.7, 0.05);
  p.add(bunch);
  return p;
}

function bigLeaves(i = 0, color = 0x2e8b3a) {
  const g = new THREE.Group();
  const leaf = leafShape(0.6, 0.3);
  leaf.rotateX(-Math.PI / 2);
  for (let k = 0; k < 5; k++) {
    const l = mesh(leaf, mat(k % 2 ? color : 0x3fa34a, { side: THREE.DoubleSide, roughness: 0.5 }), 0, 0.1, 0);
    l.rotation.set(0.9 + pick(i * 3 + k, 1) * 0.4, (k / 5) * Math.PI * 2 + pick(i, 2), 0, "YXZ");
    g.add(l);
  }
  return g;
}

function heliconia(i = 0) {
  const h = group(mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.6, 5), mat(0x3d7a2e), 0, 0.3, 0, false));
  const bract = new THREE.ConeGeometry(0.04, 0.12, 4);
  for (let k = 0; k < 5; k++) {
    const b = mesh(bract, mat(k % 2 ? 0xe53935 : 0xff7043, { roughness: 0.4 }), (k % 2 ? 0.04 : -0.04), 0.6 - k * 0.07, 0, false);
    b.rotation.z = k % 2 ? -1.2 : 1.2;
    h.add(b);
  }
  h.rotation.y = pick(i, 1) * 6;
  return h;
}

function acacia(height, i = 0) {
  const t = new THREE.Group();
  const bark = mat(0x6e5236, { roughness: 0.95 });
  const lower = mesh(new THREE.CylinderGeometry(0.07, 0.1, height * 0.55, 7), bark, 0, height * 0.27, 0);
  lower.rotation.z = 0.12;
  const upper = mesh(new THREE.CylinderGeometry(0.05, 0.07, height * 0.5, 7), bark, -0.12, height * 0.72, 0);
  upper.rotation.z = -0.35;
  const side = mesh(new THREE.CylinderGeometry(0.035, 0.05, height * 0.45, 6), bark, 0.18, height * 0.75, 0.05);
  side.rotation.z = 0.6;
  t.add(lower, upper, side);
  const greens = [0x6b8e2f, 0x7fa03a, 0x5c7d28];
  for (let k = 0; k < 4; k++) {
    const c = mesh(new THREE.CylinderGeometry(0.55 + pick(i * 5 + k, 1) * 0.25, 0.35, 0.16, 9), flat(greens[k % 3]),
      (k - 1.5) * 0.35, height * 0.95 + pick(i * 5 + k, 2) * 0.12, (pick(i * 5 + k, 3) - 0.5) * 0.4);
    t.add(c);
  }
  return t;
}

function termiteMound(i = 0) {
  const pts = [];
  for (let k = 0; k <= 10; k++) {
    const y = k / 10;
    pts.push(new THREE.Vector2(0.32 * (1 - y) ** 0.8 + 0.03 + Math.sin(k * 2.3 + i) * 0.02, y * 1.1));
  }
  const m = group(mesh(new THREE.LatheGeometry(pts, 10), flat(0xb5713f)));
  const spire = mesh(new THREE.ConeGeometry(0.1, 0.4, 7), flat(0xa8653a), 0.15, 0.45, 0.05);
  spire.rotation.z = -0.2;
  m.add(spire);
  return m;
}

function waterHole() {
  const water = mesh(new THREE.CircleGeometry(0.7, 28), mat(0x4f8fa0, { roughness: 0.08, metalness: 0.2 }), 0, 0.012, 0, false);
  water.rotation.x = -Math.PI / 2;
  water.scale.y = 0.6;
  const mud = mesh(new THREE.RingGeometry(0.66, 0.85, 28), mat(0x7a5a36, { roughness: 1 }), 0, 0.008, 0, false);
  mud.rotation.x = -Math.PI / 2;
  mud.scale.y = 0.6;
  const g = group(water, mud);
  for (let k = 0; k < 4; k++) {
    const r = reeds(k + 40, 4);
    r.position.set(Math.cos(k * 1.7) * 0.72, 0, Math.sin(k * 1.7) * 0.45);
    r.scale.setScalar(0.6);
    g.add(r);
  }
  return g;
}

function barn() {
  const red = mat(0xb83a2f, { roughness: 0.8 });
  const white = mat(0xfaf4ea, { roughness: 0.7 });
  const b = group(mesh(new THREE.BoxGeometry(1.3, 0.85, 1.0), red, 0, 0.42, 0));
  const roof = new THREE.Shape();
  roof.moveTo(-0.75, 0);
  roof.lineTo(-0.5, 0.32);
  roof.lineTo(0, 0.55);
  roof.lineTo(0.5, 0.32);
  roof.lineTo(0.75, 0);
  roof.lineTo(-0.75, 0);
  const roofGeo = new THREE.ExtrudeGeometry(roof, { depth: 1.1, bevelEnabled: false });
  roofGeo.translate(0, 0, -0.55);
  b.add(mesh(roofGeo, mat(0x5a4a44, { roughness: 0.85 }), 0, 0.85, 0));
  const gable = new THREE.Shape();
  gable.moveTo(-0.65, 0);
  gable.lineTo(-0.44, 0.28);
  gable.lineTo(0, 0.48);
  gable.lineTo(0.44, 0.28);
  gable.lineTo(0.65, 0);
  const gableMesh = mesh(new THREE.ShapeGeometry(gable), red, 0, 0.85, 0.505, false);
  b.add(gableMesh);
  // the big door with its white cross, and a loft window
  b.add(mesh(new THREE.BoxGeometry(0.5, 0.6, 0.02), mat(0x9c2f26), 0, 0.3, 0.51));
  for (const s of [-1, 1]) {
    const bar = mesh(new THREE.BoxGeometry(0.72, 0.035, 0.02), white, 0, 0.3, 0.525, false);
    bar.rotation.z = s * 0.87;
    b.add(bar);
  }
  b.add(mesh(new THREE.BoxGeometry(0.54, 0.64, 0.015), white, 0, 0.3, 0.515, false));
  b.children.at(-1).scale.set(1, 1, 0.5);
  b.add(mesh(new THREE.BoxGeometry(0.22, 0.2, 0.02), glow(0xffe08a, 0.4), 0, 1.0, 0.52, false));
  // smoke puffs from a little chimney
  b.add(mesh(new THREE.BoxGeometry(0.12, 0.3, 0.12), mat(0x7d6b63), 0.35, 1.25, -0.2));
  const puffs = [];
  for (let k = 0; k < 4; k++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
    puffs.push(p);
    b.add(p);
  }
  b.userData.update = (s) => {
    puffs.forEach((p, k) => {
      const t = (s * 0.35 + k / puffs.length) % 1;
      p.position.set(0.35 + Math.sin(t * 4 + k) * 0.08 + t * 0.3, 1.45 + t * 0.9, -0.2);
      p.scale.setScalar(0.6 + t * 1.8);
      p.material.opacity = 0.5 * (1 - t);
    });
  };
  return b;
}

function windmill() {
  const w = new THREE.Group();
  w.add(mesh(new THREE.CylinderGeometry(0.22, 0.36, 1.5, 10), mat(0xf1e6d2, { roughness: 0.8 }), 0, 0.75, 0));
  w.add(mesh(new THREE.ConeGeometry(0.3, 0.38, 10), mat(0x8a4b32), 0, 1.68, 0));
  w.add(mesh(new THREE.BoxGeometry(0.16, 0.26, 0.02), mat(0x6d4c33), 0, 0.15, 0.34));
  const hub = new THREE.Group();
  hub.position.set(0, 1.45, 0.3);
  hub.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), mat(0x5d4030)));
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Group();
    arm.rotation.z = (k / 4) * Math.PI * 2;
    arm.add(mesh(new THREE.BoxGeometry(0.035, 0.85, 0.03), mat(0x6d4c33), 0, 0.45, 0));
    arm.add(mesh(new THREE.BoxGeometry(0.2, 0.62, 0.01), mat(0xfaf6ee, { roughness: 0.9 }), 0.11, 0.52, 0.01));
    hub.add(arm);
  }
  w.add(hub);
  w.userData.update = (s) => (hub.rotation.z = -s * 0.9);
  return w;
}

function hayBale(i = 0) {
  const h = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 16), mat(0xe2c25c, { roughness: 1 }), 0, 0.22, 0);
  h.rotation.z = Math.PI / 2;
  h.rotation.y = pick(i, 1) * 3;
  const band = mesh(new THREE.TorusGeometry(0.222, 0.008, 4, 24), mat(0xb88a3a), 0, 0, 0, false);
  band.rotation.y = Math.PI / 2;
  h.add(band);
  return h;
}

function veggiePatch(cols = 3, rows = 2) {
  const p = new THREE.Group();
  const soil = mat(0x6b4a2f, { roughness: 1 });
  const leaf = new THREE.ConeGeometry(0.03, 0.14, 4);
  for (let r = 0; r < rows; r++) {
    const ridge = mesh(new THREE.CapsuleGeometry(0.1, cols * 0.3, 3, 8), soil, 0, 0.03, r * 0.3, false);
    ridge.rotation.z = Math.PI / 2;
    ridge.scale.set(1, 1, 0.5);
    p.add(ridge);
    for (let c = 0; c < cols * 2; c++) {
      const x = (c - cols + 0.5) * 0.16;
      if (r % 2) {
        const cabbage = mesh(new THREE.IcosahedronGeometry(0.07, 1), flat(0x7cb342), x, 0.11, r * 0.3, false);
        p.add(cabbage);
      } else {
        for (let k = 0; k < 3; k++) {
          const l = mesh(leaf, mat(0x5ea33a), x + (k - 1) * 0.02, 0.15, r * 0.3, false);
          l.rotation.z = (k - 1) * 0.4;
          p.add(l);
        }
        p.add(mesh(new THREE.SphereGeometry(0.03, 6, 4), mat(0xf57c1f), x, 0.08, r * 0.3, false));
      }
    }
  }
  return p;
}

function sunflower(i = 0) {
  const h = 0.6 + pick(i, 1) * 0.25;
  const f = group(mesh(new THREE.CylinderGeometry(0.015, 0.02, h, 5), mat(0x4f8f2f), 0, h / 2, 0, false));
  const head = new THREE.Group();
  head.position.set(0, h, 0.03);
  head.rotation.x = -0.35;
  const petal = new THREE.ConeGeometry(0.035, 0.12, 4);
  for (let k = 0; k < 12; k++) {
    const p = mesh(petal, mat(0xfdd835, { roughness: 0.5 }), 0, 0, 0, false);
    const a = (k / 12) * Math.PI * 2;
    p.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0);
    p.rotation.z = a - Math.PI / 2;
    head.add(p);
  }
  const middle = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 14), mat(0x5d3a1a), 0, 0, 0, false);
  middle.rotation.x = Math.PI / 2;
  head.add(middle);
  const leaf = leafShape(0.18, 0.07);
  f.add(head, mesh(leaf, mat(0x4f8f2f, { side: THREE.DoubleSide }), 0, h * 0.45, 0, false));
  f.userData.head = head;
  return f;
}

function scarecrow() {
  const s = new THREE.Group();
  const wood = mat(0x7b5a3c);
  s.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.0, 6), wood, 0, 0.5, 0));
  const arms = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 6), wood, 0, 0.72, 0);
  arms.rotation.z = Math.PI / 2;
  s.add(arms, mesh(new THREE.BoxGeometry(0.34, 0.32, 0.14), mat(0x3f7fbf), 0, 0.66, 0));
  s.add(mesh(new THREE.SphereGeometry(0.11, 12, 10), mat(0xe8cf8f), 0, 0.95, 0));
  s.add(mesh(new THREE.ConeGeometry(0.17, 0.18, 12), mat(0xc9a14a), 0, 1.1, 0), mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 16), mat(0xc9a14a), 0, 1.02, 0));
  for (const side of [-1, 1]) s.add(mesh(new THREE.ConeGeometry(0.04, 0.1, 5), mat(0xe2c25c), side * 0.36, 0.7, 0, false));
  return s;
}

function castle() {
  const c = new THREE.Group();
  const wall = mat(0xf6eefc, { roughness: 0.6 });
  const roofs = [0xc77dff, 0xff8fc7, 0x7fb2ff];
  c.add(mesh(new THREE.BoxGeometry(1.3, 0.6, 0.5), wall, 0, 0.3, 0));
  const flags = [];
  const tower = (x, z, h, r, k) => {
    c.add(mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 14), wall, x, h / 2, z));
    c.add(mesh(new THREE.ConeGeometry(r * 1.35, h * 0.55, 14), mat(roofs[k % 3], { roughness: 0.4 }), x, h + h * 0.27, z));
    const flag = mesh(new THREE.PlaneGeometry(0.16, 0.09), mat(0xffd54f, { side: THREE.DoubleSide, emissive: 0x7a5a00, emissiveIntensity: 0.3 }), x + 0.08, h + h * 0.62, z, false);
    flag.geometry.translate(0.08, 0, 0);
    flag.position.x = x;
    flags.push(flag);
    c.add(flag, mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 4), mat(0xffffff), x, h + h * 0.56, z, false));
    for (let w = 0; w < 2; w++) c.add(mesh(new THREE.BoxGeometry(0.06, 0.1, 0.01), glow(0xfff3b0, 1.4), x, h * (0.45 + w * 0.25), z + r + 0.002, false));
  };
  tower(-0.65, 0, 1.2, 0.2, 0);
  tower(0.65, 0, 1.0, 0.18, 1);
  tower(0, -0.1, 1.6, 0.24, 2);
  c.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 14, 1, false, 0, Math.PI), mat(0xb88ad8), 0, 0.15, 0.26));
  c.children.at(-1).rotation.y = -Math.PI / 2;
  c.userData.update = (s) => flags.forEach((f, k) => {
    f.rotation.y = Math.sin(s * 4 + k) * 0.5;
    f.scale.y = 1 + Math.sin(s * 7 + k) * 0.08;
  });
  return c;
}

function cloudPuff(size, i = 0) {
  const white = mat(0xffffff, { roughness: 0.95, emissive: 0xefe3ff, emissiveIntensity: 0.3 });
  const g = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const p = mesh(new THREE.SphereGeometry(size * (0.35 + pick(i * 7 + k, 1) * 0.2), 14, 10), white,
      (k - 2.5) * size * 0.3, pick(i * 7 + k, 2) * size * 0.15, (pick(i * 7 + k, 3) - 0.5) * size * 0.45, false);
    p.scale.y = 0.65;
    g.add(p);
  }
  return g;
}

function rainbow(radius) {
  const r = new THREE.Group();
  const colours = [0xff5252, 0xffa040, 0xffeb3b, 0x66d36e, 0x4fc3f7, 0x9575cd];
  colours.forEach((c, k) => {
    const band = new THREE.Mesh(new THREE.TorusGeometry(radius - k * 0.09, 0.05, 6, 64, Math.PI),
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, depthWrite: false }));
    r.add(band);
  });
  r.userData.update = (s) => r.children.forEach((b, k) => (b.material.opacity = 0.45 + Math.sin(s * 1.2 + k * 0.5) * 0.1));
  return r;
}

function floatingIsle(i = 0) {
  const pts = [];
  for (let k = 0; k <= 8; k++) pts.push(new THREE.Vector2(0.4 * Math.sin((k / 8) * Math.PI / 2) + 0.01, -0.6 + (k / 8) * 0.6));
  const rockBody = mesh(new THREE.LatheGeometry(pts.reverse().map((p) => new THREE.Vector2(p.x, p.y)), 7), flat(0x9c8ab8));
  const grass = mesh(new THREE.CylinderGeometry(0.42, 0.4, 0.08, 14), mat(0x8fe0a0), 0, 0.03, 0);
  const isle = group(rockBody, grass);
  const crystal = new THREE.OctahedronGeometry(0.12, 0);
  const tints = [0x9ce8ff, 0xff9ce0, 0xd6b3ff];
  for (let k = 0; k < 3; k++) {
    const c = mesh(crystal, glow(tints[(i + k) % 3], 0.9), (k - 1) * 0.15, 0.18 + (k === 1 ? 0.08 : 0), (pick(i, k) - 0.5) * 0.2, false);
    c.scale.y = 1.8 - k * 0.2;
    isle.add(c);
  }
  return isle;
}

// --- placing it all ---------------------------------------------------------------------------

/**
 * Scenery for a world of `kind` round a board of width × height squares. `few` scales how
 * many small things there are (the 3D detail). Returns a group; call userData.update(s).
 */
export function makeScenery(kind, width, height, few = 1) {
  const root = new THREE.Group();
  root.name = "scenery";
  const movers = [];
  // the board's rim, and handy spots round it
  const L = -1.15;
  const R = width - 0.5 + 0.65;
  const B = -1.15;
  const F = height - 0.5 + 0.65;
  const mid = (width - 1) / 2;
  // the big landmarks stand together behind the board: a centrepiece, one either side of it
  const yard = Math.max(1.25, Math.min(1.7, (R - L) / 2 - 0.3));
  const spot = {
    centre: [mid, B - 0.95],
    besideLeft: [mid - yard, B - 0.75],
    besideRight: [mid + yard, B - 0.75],
    back: (t) => [L + (R - L) * t, B - 0.8],
    left: (t) => [L - 0.65, B + (F - B) * t],
    right: (t) => [R + 0.65, B + (F - B) * t],
    frontLeft: [L - 0.6, F - 0.2],
    frontRight: [R + 0.6, F - 0.2],
  };
  const put = (thing, [x, z], { turn = 0, scale = 1, y = GROUND } = {}) => {
    thing.position.set(x, y, z);
    thing.rotation.y += turn;
    // things placed by their own absolute path (leapers) keep their size
    thing.scale.multiplyScalar(thing.userData.absolute ? scale : scale * PROP);
    root.add(thing);
    if (thing.userData.update) movers.push(thing.userData.update);
    if (thing.userData.sway) {
      const phase = x * 0.7 + z;
      movers.push((s) => (thing.rotation.z = Math.sin(s * 1.4 + phase) * thing.userData.sway));
    }
    return thing;
  };
  // things moving on a loop: fn(s) -> [x, y, z, heading]
  const roam = (thing, path) => {
    root.add(thing);
    movers.push((s) => {
      const [x, y, z, heading] = path(s);
      thing.position.set(x, y, z);
      thing.rotation.y = heading;
      thing.userData.flap?.(s * 12);
    });
  };
  const circle = (cx, cz, rx, rz, y, speed, phase = 0, bobbing = 0) => (s) => {
    const a = s * speed + phase;
    return [cx + Math.cos(a) * rx, y + Math.sin(s * 1.7 + phase) * bobbing, cz + Math.sin(a) * rz, -a + (speed > 0 ? Math.PI : 0)];
  };
  // a flutter in a loose loop round a centre (butterflies, dragonflies)
  const flutter = (cx, cz, size, y, i, dart = false) => (s) => {
    const t = s * (dart ? 0.55 : 0.4) + i * 2.3;
    const x = cx + Math.sin(t) * size + Math.sin(t * 2.7 + i) * size * 0.35;
    const z = cz + Math.cos(t * 0.8) * size * 0.7;
    const hover = dart ? Math.sin(s * 0.9 + i) > 0.3 : false;
    const yy = y + Math.sin(t * 3.1) * 0.15;
    const heading = Math.atan2(Math.cos(t) * size, -Math.sin(t * 0.8) * size * 0.56);
    return hover ? [cx + Math.sin(i) * size * 0.5, y, cz, heading] : [x, yy, z, heading];
  };
  const n = (count) => Math.max(1, Math.round(count * few));

  if (kind === "sea") {
    put(lighthouse(), spot.besideLeft, { scale: 1.1 });
    put(palmIslet(1), spot.besideRight, { turn: 0.4 });
    put(sailboat(2), [R + 1.4, B + 0.5], { turn: -0.5, scale: 0.9 });
    put(buoy(3), [L - 0.85, (B + F) / 2]);
    put(rock(0.35, 0x7d776f, 11, 0x4b7a3a), spot.centre);
    put(rock(0.22, 0x8a847b, 12), [L - 0.6, B + 0.3]);
    put(sandbank(4, [starfish(0xff7f50), shell(), starfish(0xf06292, 0.09)]), spot.frontLeft);
    put(sandbank(5, [shell(0xfff1e0), starfish(0xffa040, 0.1), shell(0xffc8b8)]), spot.frontRight);
    for (let k = 0; k < n(3); k++) {
      const [x, z] = k % 2 ? spot.right(0.3 + k * 0.2) : spot.left(0.2 + k * 0.25);
      put(leaper(fish([0xff8a3d, 0x4fc3f7, 0xffd54f][k % 3]), x + (k % 2 ? 0.4 : -0.4), z, k + 5, { period: 4.5 + k, height: 0.6 }), [0, 0], { y: 0 });
    }
    for (let k = 0; k < n(3); k++) roam(bird(0xffffff, 0xe6ecef, 1.3), circle(mid, B - 0.5, width / 2 + 2, 1.6, 2.2 + k * 0.4, 0.35 + k * 0.08, k * 2, 0.15));
  } else if (kind === "pond") {
    put(jetty(1.7), [R + 0.2, (B + F) / 2 - 0.2], { turn: 0 });
    put(log(1.2, 0.13, 0x6d5039), spot.centre, { turn: 0.3 });
    put(rock(0.3, 0x8b8f84, 21, 0x6a9a3c), spot.besideRight);
    put(rock(0.2, 0x9a9e92, 22), [R + 0.5, B - 0.2]);
    put(roundTree(2.2, [0x6aa84f, 0x7cbf5a, 0x5a9a42], 3), spot.besideLeft);
    for (let k = 0; k < n(6); k++) {
      const where = [spot.left(0.1 + k * 0.16), spot.back(0.1 + k * 0.17), spot.right(0.75 + (k % 2) * 0.15)][k % 3];
      put(reeds(k, 8), where, { turn: k });
    }
    put(reeds(9, 5), spot.frontLeft, { scale: 0.5 });
    put(flowers(6, [0xffffff, 0xf8bbd0, 0xfff176], 0.6, 2), spot.frontRight);
    roam(duck(), circle(mid, B - 0.9, width / 2 + 0.9, 0.5, GROUND, 0.25));
    for (let k = 0; k < n(3); k++) roam(dragonfly(k), flutter(k % 2 ? R + 0.6 : L - 0.6, B + k * 0.8, 0.7, 0.5 + k * 0.15, k, true));
    put(leaper(fish(0xffb347), mid + 1.2, B - 1.1, 7, { period: 7, height: 0.45, length: 0.6 }), [0, 0], { y: 0 });
  } else if (kind === "ice") {
    put(iceberg(0.9, 1), spot.besideLeft, { scale: 1.2 });
    put(iceberg(0.6, 2), [R + 1.05, B - 0.2]);
    put(iceberg(0.45, 3), spot.centre);
    put(igloo(), [L - 0.75, B + 0.7], { turn: 0.6 });
    put(snowman(), spot.besideRight);
    for (let k = 0; k < 4; k++) put(pine(1.4 + pick(k, 3) * 0.6, k, true), [R + 0.9 + (k % 2) * 0.35, B + 0.5 + k * 0.4]);
    const hole = mesh(new THREE.CircleGeometry(0.22, 20), mat(0x123c5a, { roughness: 0.1 }), 0, 0.01, 0, false);
    hole.rotation.x = -Math.PI / 2;
    const rim = mesh(new THREE.TorusGeometry(0.24, 0.05, 6, 20), mat(0xffffff), 0, 0.02, 0, false);
    rim.rotation.x = -Math.PI / 2;
    put(group(hole, rim), spot.frontLeft);
    put(rock(0.25, 0x7b8a96, 31, 0xffffff), spot.frontRight);
    put(leaper(fish(0x90caf9), L - 1.2, B - 0.5, 9, { period: 6, height: 0.5 }), [0, 0], { y: 0 });
  } else if (kind === "jungle") {
    put(giantTree(2.3, 1), spot.besideLeft);
    put(giantTree(2.1, 2), spot.besideRight);
    put(waterfall(1.1, 1.6), spot.centre, { scale: 1.15 });
    put(bananaPlant(1), spot.left(0.35));
    put(bananaPlant(2), spot.right(0.25), { scale: 1.1 });
    put(bigLeaves(1), spot.left(0.8));
    put(bigLeaves(2, 0x2b7d37), spot.right(0.75));
    put(bigLeaves(3), spot.frontLeft, { scale: 0.55 });
    put(heliconia(1), [L - 0.6, B + 0.2]);
    put(heliconia(2), [R + 0.55, B + 0.5]);
    put(heliconia(3), spot.frontRight, { scale: 0.6 });
    put(rock(0.3, 0x6f7462, 41, 0x4f7d2f), [L - 0.8, F - 0.3]);
    for (let k = 0; k < n(5); k++) {
      const x = L + 0.3 + (k / 4) * (R - L - 0.6);
      put(vine(1.2 + pick(k, 1) * 0.9, k), [x, B - 0.5 - pick(k, 2) * 0.4], { y: 2.1 });
    }
    for (let k = 0; k < n(3); k++) roam(butterfly(k % 2 ? 0x2f8fff : 0x4dd0e1, k), flutter(k % 2 ? R + 0.7 : L - 0.7, B + 0.8 + k * 0.6, 0.6, 0.7 + k * 0.2, k));
  } else if (kind === "forest") {
    put(pine(2.6, 1), spot.besideLeft);
    put(pine(2.1, 2), [L - 0.3, B - 1.1]);
    put(roundTree(2.4, [0x4f8f35, 0x5fa040, 0x3f7f2c], 1), spot.besideRight);
    put(roundTree(1.8, [0xd08a2c, 0xe5a43b, 0xc0702a], 2), [R + 1.05, B + 0.7]);
    put(pine(1.9, 3), spot.left(0.6));
    const stump = group(trunk(0.3, 0.2, 0x7b5a3c), mesh(new THREE.CircleGeometry(0.15, 14), mat(0xd9b98b), 0, 0.301, 0, false));
    stump.children[1].rotation.x = -Math.PI / 2;
    put(stump, spot.centre);
    put(log(1.1, 0.12), [mid + 0.6, B - 0.6], { turn: -0.25 });
    put(bush(0.3, 0x3f7f2c, 1, 0xd32f2f), [R + 0.6, B + 0.1]);
    put(bush(0.25, 0x4a8a33, 2, 0x3949ab), [L - 0.6, B + 0.1]);
    const small = toadstool(0.2, 0xd84a3a, 2);
    small.position.set(0.2, 0, 0.1);
    put(group(toadstool(0.3, 0xd84a3a, 1), small), spot.frontLeft);
    put(group(toadstool(0.22, 0xc77d3a, 3), flowers(4, [0xffffff, 0xb39ddb], 0.4, 4)), spot.frontRight);
    for (let k = 0; k < n(3); k++) roam(butterfly([0xffb74d, 0xfff176, 0xf06292][k], k), flutter(k % 2 ? R + 0.6 : L - 0.6, B + 0.6 + k * 0.7, 0.55, 0.6 + k * 0.15, k));
    roam(bird(0x8d6e63, 0xa1887f, 1.1), circle(mid, B - 1.2, width / 2 + 1.5, 1.1, 2.4, 0.45, 1, 0.1));
  } else if (kind === "savanna") {
    put(acacia(2.0, 1), spot.besideLeft, { scale: 1.2 });
    put(acacia(1.6, 2), [R + 1.1, B + 0.5]);
    const big = put(group(rock(0.9, 0xa38a6c, 51), rock(0.55, 0x9a8264, 52)), spot.besideRight);
    big.children[1].position.set(-0.6, 0, 0.3);
    put(termiteMound(1), spot.centre);
    put(waterHole(), [L - 0.85, (B + F) / 2 + 0.2]);
    put(bush(0.22, 0x7f8f3a, 3), [mid + 0.6, B - 0.6]);
    put(bush(0.18, 0x8a9a45, 4), [L - 0.6, B - 0.1]);
    put(rock(0.18, 0xb09a7a, 53), spot.frontRight);
    put(rock(0.14, 0xa38a6c, 54), spot.frontLeft);
    // a flock in a V, crossing the sky behind the board
    const flock = n(5);
    for (let k = 0; k < flock; k++) {
      const off = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
      roam(bird(0x3e3a36, 0x4a4540, 0.9), (s) => {
        const span = width + 9;
        const x = ((s * 0.5 + 3) % span) - 4.5 - Math.abs(off) * 0.3;
        return [x, 2.4 + Math.abs(off) * 0.05, B - 2.0 + off * 0.3, -Math.PI / 2];
      });
    }
  } else if (kind === "farm") {
    put(barn(), spot.besideLeft, { turn: 0.2 });
    put(windmill(), spot.besideRight, { turn: -0.2 });
    put(roundTree(1.8, [0x4f9a35, 0x5fae40, 0x3f8a2c], 4, 0xe53935), [mid, B - 1.35]);
    put(hayBale(1), [mid + 0.7, B - 0.75]);
    put(hayBale(2), [mid + 1.0, B - 0.95], { scale: 0.85 });
    put(veggiePatch(3, 3), spot.left(0.55), { turn: Math.PI / 2 });
    put(scarecrow(), spot.right(0.45));
    for (let k = 0; k < n(5); k++) {
      const f = put(sunflower(k), [R + 0.45 + (k % 2) * 0.3, B + 0.2 + k * 0.32]);
      movers.push((s) => (f.userData.head.rotation.z = Math.sin(s * 0.8 + k) * 0.1));
    }
    put(flowers(6, [0xffffff, 0xfff176, 0xf8bbd0], 0.5, 9), spot.frontLeft);
    put(group(hayBale(3)), spot.frontRight, { scale: 0.5 });
    for (let k = 0; k < n(2); k++) roam(butterfly([0xffffff, 0xffd54f][k], k), flutter(k ? R + 0.6 : L - 0.6, B + 1 + k, 0.6, 0.6, k));
  } else if (kind === "fantasy") {
    const cloud = cloudPuff(1.6, 1);
    cloud.position.y = -0.1;
    const keep = put(group(cloud, castle()), [mid, B - 0.9], { y: -0.45, scale: 0.9 });
    movers.push(keep.children[1].userData.update);
    // a whole rainbow arching over the castle group, low enough to stay in the picture
    const arc = Math.min(yard + 0.3, 2.0);
    const bow = put(rainbow(arc / PROP), [mid, B - 1.2], { y: -0.65 });
    bow.rotation.x = -0.2; // leaning back a little
    for (let k = 0; k < n(4); k++) {
      const [x, z] = [spot.besideLeft, spot.besideRight, spot.left(0.7), spot.right(0.6)][k % 4];
      const out = k < 4 ? 0 : 0.9; // a second ring, further out, on high detail
      const isle = put(floatingIsle(k), [x + (x < mid ? -out : out), z - out], { y: 0.6 + pick(k, 4) * 0.6, scale: 0.9 + pick(k, 5) * 0.4 });
      const y0 = isle.position.y;
      movers.push((s) => {
        isle.position.y = y0 + Math.sin(s * 0.8 + k * 1.7) * 0.12;
        isle.rotation.y = s * 0.1 + k;
      });
    }
    put(toadstool(0.3, 0x9be7ff, 7, true), spot.frontLeft, { y: -0.55 });
    put(toadstool(0.24, 0xffa6e8, 8, true), spot.frontRight, { y: -0.55 });
  }

  root.userData.update = (s) => {
    for (const move of movers) move?.(s);
  };
  root.traverse((o) => {
    if (o.isMesh && o.material?.transparent) o.castShadow = false;
  });
  return root;
}
