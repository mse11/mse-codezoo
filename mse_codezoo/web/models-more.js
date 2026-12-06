// The cartoon models of the farm, fantasy, forest, water and jungle friends that joined the
// zoo after the savanna (the 3D stage's own animals are in stage3d.js). Same style and the
// same helpers: stage3d.js passes its shape kit in, so these are drawn exactly like the
// others. Every model faces +z with its feet on y = 0, and returns through `cartoon()` with
// its eyes (for blinking), a body part (for breathing) and, when it has them, a tail (it
// sways) and wings (they flap).
//
//   makeMoreAnimal("cat", kit)  → a THREE.Group, or null for an animal not drawn here

let k;
let THREE;

export const MORE_ANIMALS = [
  "turtle", "owl", "cat", "dog", "frog", "panda", "koala", "rabbit", "mouse", "hedgehog", "unicorn", "dragon",
  "whale", "dolphin", "crab", "snail", "butterfly", "ladybug", "parrot", "flamingo", "chick", "pig", "horse", "sloth",
];

export function makeMoreAnimal(kind, kit) {
  const build = BUILD[kind];
  if (!build) return null;
  k = kit;
  THREE = kit.THREE;
  return build();
}

// --- small parts ----------------------------------------------------------------------------

function ball(radius, color, x, y, z, [sx, sy, sz] = [1, 1, 1], options) {
  const part = k.at(k.blob(radius, color, options), x, y, z);
  part.scale.set(sx, sy, sz);
  return part;
}

function cone(radius, height, color, x, y, z, options) {
  const part = k.at(new THREE.Mesh(new THREE.ConeGeometry(radius, height, k.seg(14, 5)), k.soft(color, options)), x, y, z);
  part.castShadow = true;
  return part;
}

function pointedEars(head, color, inner, { x, y, r = 0.05, h = 0.11, lean = 0.3 }) {
  for (const side of [-1, 1]) {
    const ear = cone(r, h, color, side * x, y, -0.01);
    ear.rotation.z = -side * lean;
    ear.add(cone(r * 0.55, h * 0.6, inner, 0, -h * 0.08, r * 0.35));
    head.add(ear);
  }
}

function whiskers(head, { y, z, spread = 0.06, length = 0.1 }) {
  for (const side of [-1, 1]) {
    for (const tilt of [-0.12, 0.12]) {
      const hair = k.at(k.limb(0.003, length, 0x3a2a20), side * (spread + length * 0.45), y + tilt * 0.1, z);
      hair.rotation.z = Math.PI / 2 + side * tilt;
      head.add(hair);
    }
  }
}

// a head group at (0, y, z) with a round skull
function headAt(y, z, radius, color, [sx, sy, sz] = [1.05, 0.95, 1]) {
  const head = k.at(new THREE.Group(), 0, y, z);
  head.add(ball(radius, color, 0, 0, 0, [sx, sy, sz]));
  return head;
}

// two wings on pivots that stage3d's idle life flaps (`side` -1 / 1)
function wingPair(color, { x, y, z, size, opacity = 0.85, spread = 0.4, flat = 0.08, long = 0.6 }) {
  return [-1, 1].map((side) => {
    const pivot = k.at(new THREE.Group(), side * x, y, z);
    const wing = k.blob(size, color, opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {});
    wing.castShadow = false;
    wing.scale.set(1, flat, long);
    wing.position.x = side * size * 0.9;
    wing.rotation.z = side * spread;
    pivot.add(wing);
    pivot.userData.side = side;
    return pivot;
  });
}

// a bird's side wing, folded against the body
function foldedWing(color, side, x, y, z, size = 0.12) {
  const wing = ball(size, color, side * x, y, z, [0.35, 0.9, 1.1]);
  wing.rotation.z = side * 0.2;
  return wing;
}

function beak(color, y, z, { r = 0.04, h = 0.09, down = 0.25 } = {}) {
  const tip = cone(r, h, color, 0, y, z, { gloss: true });
  tip.rotation.x = Math.PI / 2 + down;
  return tip;
}

// an upright animal sitting on its bottom (panda, koala, sloth, rabbit, mouse)
function sitter({ fur, belly, size = 0.2, headSize = 0.18, headY = 0.55, armColor = fur, footColor = fur, arms = 0.12 }) {
  const animal = new THREE.Group();
  const body = ball(size, fur, 0, size * 1.15, 0, [1, 1.1, 0.95]);
  const parts = [body];
  if (belly) parts.push(ball(size * 0.72, belly, 0, size * 1.05, size * 0.45, [1, 1.1, 0.55]));
  for (const side of [-1, 1]) {
    const arm = k.at(k.limb(size * 0.24, arms, armColor), side * size * 0.95, size * 1.15, size * 0.25);
    arm.rotation.z = side * 0.35;
    arm.rotation.x = -0.35;
    parts.push(arm);
    parts.push(ball(size * 0.32, footColor, side * size * 0.5, size * 0.2, size * 0.55, [1, 0.6, 1.3]));
  }
  const head = headAt(headY, 0.04, headSize, fur);
  return { animal, parts, body, head };
}

function done(animal, parts, head, extra) {
  return k.cartoon(animal, parts, head, extra);
}

// --- the animals ----------------------------------------------------------------------------

const BUILD = {
  // a farm cat: ginger tabby, pointed ears, whiskers, a long tail held up in a curve
  cat() {
    const parts = k.quadruped({ fur: 0xf0a04b, light: 0xfff1e0, marks: "stripes", tuft: 0xf0a04b, size: 0.16, headSize: 0.17, headY: 0.52, iris: 0x5f9a2a });
    for (const part of parts.parts) if (part.geometry?.type === "TorusGeometry") part.material.color.setHex(0xc4702a); // ginger stripes
    pointedEars(parts.head, 0xf0a04b, 0xffb3c0, { x: 0.1, y: 0.15, r: 0.05, h: 0.1 });
    k.snout(parts.head, 0xfff1e0, { y: -0.05, z: 0.13, r: 0.06, wide: 1.3, nose: 0xf28aa0 });
    whiskers(parts.head, { y: -0.05, z: 0.15 });
    parts.tail.rotation.x = -0.9; // up in the air
    return k.finishQuadruped(parts, { smile: { y: -0.1, z: 0.17, size: 0.022 } });
  },

  // a farm puppy: floppy ears, a dark nose and a pink tongue
  dog() {
    const parts = k.quadruped({ fur: 0xc98b4f, light: 0xf5e6cf, size: 0.18, headSize: 0.18, headY: 0.55, tuft: 0xf5e6cf, iris: 0x4a2c17 });
    for (const side of [-1, 1]) {
      const ear = ball(0.07, 0x8a5a2e, side * 0.16, 0.0, -0.02, [0.45, 1.25, 0.8]);
      ear.rotation.z = side * 0.25;
      parts.head.add(ear);
    }
    k.snout(parts.head, 0xf5e6cf, { y: -0.06, z: 0.14, r: 0.08, wide: 1.15, nose: 0x1f1a17 });
    parts.head.add(ball(0.03, 0xf28aa0, 0, -0.13, 0.19, [1, 0.35, 1.2]));
    parts.tail.rotation.x = -0.7;
    return k.finishQuadruped(parts);
  },

  // a pink piglet: a round snout with two nostrils, folded ears and a curly tail
  pig() {
    const parts = k.quadruped({ fur: 0xf7a8bb, light: 0xffc9d5, size: 0.21, stretch: 1.15, legHeight: 0.09, legRadius: 0.05, headSize: 0.18, headY: 0.45, headZ: 0.25, iris: 0x3b2a1a });
    parts.parts.pop(); // the curly tail instead of a tuft
    const curl = [];
    for (let i = 0; i <= 12; i++) {
      const a = i * 0.6;
      curl.push([Math.cos(a) * 0.03, 0.04 + Math.sin(a) * 0.03, -i * 0.006]);
    }
    const tail = k.at(new THREE.Group(), 0, 0.33, -0.27);
    tail.add(k.tube(curl, 0.012, 0xf7a8bb));
    parts.parts.push(tail);
    parts.tail = tail;
    const nose = k.at(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.06, k.seg(20, 8)), k.soft(0xf58aa3)), 0, -0.04, 0.17);
    nose.rotation.x = Math.PI / 2;
    nose.castShadow = true;
    parts.head.add(nose, ball(0.012, 0x8a3a50, -0.022, -0.04, 0.2), ball(0.012, 0x8a3a50, 0.022, -0.04, 0.2));
    pointedEars(parts.head, 0xf7a8bb, 0xf58aa3, { x: 0.11, y: 0.14, r: 0.05, h: 0.08, lean: 0.6 });
    return k.finishQuadruped(parts, { y: 0.06 });
  },

  // a foal: long legs, a long face, a dark mane and tail
  horse() {
    return horseLike({ coat: 0x8d5a35, light: 0xb07a4e, mane: 0x3a2416, hoof: 0x2a1a10 });
  },

  // a white unicorn foal with a rainbow mane and a golden horn
  unicorn() {
    const unicorn = horseLike({ coat: 0xfaf6ff, light: 0xffffff, mane: [0xff8fb1, 0xffd166, 0x8fe3a8, 0x8fc8ff, 0xc3a0ff], hoof: 0xd4af37 });
    const horn = cone(0.025, 0.16, 0xf5c542, 0, 0.17, 0.06, { gloss: true });
    horn.rotation.x = 0.35;
    unicorn.userData.head.add(horn);
    return unicorn;
  },

  // a little dragon: green scales, a yellow belly, spikes down its back, small wings, horns
  dragon() {
    const parts = k.quadruped({ fur: 0x4caf50, light: 0xffe082, size: 0.2, stretch: 1.25, legHeight: 0.12, headSize: 0.18, headY: 0.58, tuft: 0x2e7d32, iris: 0xd4a017 });
    for (let i = 0; i < 6; i++) parts.parts.push(cone(0.03, 0.07, 0x2e7d32, 0, 0.5 - i * 0.01, 0.15 - i * 0.08));
    const wings = wingPair(0x81c784, { x: 0.12, y: 0.46, z: 0, size: 0.13, spread: 0.6, flat: 0.06, long: 0.7 });
    parts.parts.push(...wings);
    for (const side of [-1, 1]) {
      const horn = cone(0.025, 0.1, 0xfff3c4, side * 0.08, 0.17, -0.04);
      horn.rotation.x = -0.4;
      parts.head.add(horn);
    }
    k.snout(parts.head, 0x66bb6a, { y: -0.05, z: 0.14, r: 0.085, wide: 1.25, nose: 0x2e7d32 });
    return k.finishQuadruped(parts, { smile: { y: -0.1, z: 0.21, size: 0.03 } });
  },

  // a giant-panda cub sitting: white with black arms, legs, ears and eye patches
  panda() {
    const { animal, parts, body, head } = sitter({ fur: 0xf7f7f5, belly: null, size: 0.21, headSize: 0.2, headY: 0.6, armColor: 0x222222, footColor: 0x222222 });
    parts.push(ball(0.15, 0x222222, 0, 0.36, 0, [1.4, 0.45, 1.0])); // the black band over the shoulders
    for (const side of [-1, 1]) head.add(ball(0.05, 0x222222, side * 0.075, 0.02, 0.15, [0.85, 1.2, 0.5]));
    k.roundEars(head, 0x222222, 0x222222, { x: 0.15, y: 0.15, r: 0.06 });
    k.snout(head, 0xffffff, { y: -0.07, z: 0.16, r: 0.06, nose: 0x1a1a1a });
    const eyes = k.cuteFace(head, { r: 0.04, y: 0.02, z: 0.18, spread: 0.075, iris: 0x2a1a10, smile: { y: -0.12, z: 0.18, size: 0.02 } });
    return done(animal, parts, head, { eyes, body });
  },

  // a koala sitting: grey fur, big fluffy ears, a big dark nose
  koala() {
    const { animal, parts, body, head } = sitter({ fur: 0x9e9ea6, belly: 0xe8e6e0, size: 0.19, headSize: 0.19, headY: 0.55 });
    k.roundEars(head, 0x9e9ea6, 0xf0eeea, { x: 0.18, y: 0.1, r: 0.085 });
    head.add(ball(0.05, 0x2a2a2e, 0, -0.04, 0.17, [0.9, 1.25, 0.8], { gloss: true }));
    const eyes = k.cuteFace(head, { r: 0.04, y: 0.04, z: 0.16, spread: 0.08, iris: 0x2a1a10 });
    return done(animal, parts, head, { eyes, body });
  },

  // a three-toed sloth sitting: shaggy brown fur, a pale face with dark eye stripes, long arms
  sloth() {
    const { animal, parts, body, head } = sitter({ fur: 0x8a7158, belly: 0xa88f72, size: 0.19, headSize: 0.16, headY: 0.52, arms: 0.2 });
    head.add(ball(0.13, 0xe9dcc4, 0, -0.01, 0.07, [1.1, 0.85, 0.6]));
    for (const side of [-1, 1]) {
      const stripe = ball(0.04, 0x3a2a1e, side * 0.06, 0.02, 0.14, [1.5, 0.6, 0.5]);
      stripe.rotation.z = side * 0.35;
      head.add(stripe);
    }
    head.add(ball(0.025, 0x2a1e16, 0, -0.04, 0.16, [1.3, 0.8, 0.8], { gloss: true }));
    const eyes = k.cuteFace(head, { r: 0.032, y: 0.02, z: 0.16, spread: 0.06, iris: 0x2a1a10, smile: { y: -0.08, z: 0.16, size: 0.025 } });
    return done(animal, parts, head, { eyes, body });
  },

  // a bunny sitting up: long ears, a pink nose and a cotton tail
  rabbit() {
    const { animal, parts, body, head } = sitter({ fur: 0xece6e0, belly: 0xffffff, size: 0.17, headSize: 0.16, headY: 0.48, arms: 0.06 });
    const tail = ball(0.06, 0xffffff, 0, 0.12, -0.17);
    parts.push(tail);
    for (const side of [-1, 1]) {
      const ear = k.at(k.limb(0.035, 0.18, 0xece6e0), side * 0.06, 0.2, -0.02);
      ear.rotation.z = -side * 0.15;
      ear.add(k.at(k.limb(0.018, 0.14, 0xf5b5c5), 0, 0, 0.02));
      head.add(ear);
    }
    k.snout(head, 0xffffff, { y: -0.05, z: 0.13, r: 0.05, nose: 0xf28aa0 });
    whiskers(head, { y: -0.05, z: 0.15, spread: 0.05, length: 0.08 });
    const eyes = k.cuteFace(head, { r: 0.04, y: 0.03, z: 0.14, spread: 0.065, iris: 0x8a4a2a });
    return done(animal, parts, head, { eyes, body, tail });
  },

  // a field mouse: grey, big round ears, a pink nose and a long thin tail
  mouse() {
    const { animal, parts, body, head } = sitter({ fur: 0xa9a3a0, belly: 0xece6e2, size: 0.14, headSize: 0.14, headY: 0.38, arms: 0.05, footColor: 0xf5b5c5 });
    const tail = k.at(new THREE.Group(), 0, 0.05, -0.12);
    tail.add(k.tube([[0, 0, 0], [0.05, -0.02, -0.12], [-0.03, 0.0, -0.24], [0.02, 0.05, -0.32]], 0.01, 0xf0a8b8));
    parts.push(tail);
    k.roundEars(head, 0xa9a3a0, 0xf5b5c5, { x: 0.13, y: 0.12, r: 0.075 });
    k.snout(head, 0xece6e2, { y: -0.04, z: 0.11, r: 0.05, wide: 1, nose: 0xf28aa0 });
    whiskers(head, { y: -0.03, z: 0.15, spread: 0.04, length: 0.09 });
    const eyes = k.cuteFace(head, { r: 0.035, y: 0.03, z: 0.12, spread: 0.055, iris: 0x1a1a1a });
    return done(animal, parts, head, { eyes, body, tail });
  },

  // a hedgehog: a round prickly back, a pale pointed face, tiny feet
  hedgehog() {
    const hedgehog = new THREE.Group();
    const body = ball(0.2, 0x7a5a3e, 0, 0.18, -0.03, [1, 0.85, 1.15]);
    const parts = [body, ball(0.15, 0xe6d2b4, 0, 0.13, 0.06, [1, 0.8, 0.9])];
    for (let i = 0; i < 46; i++) {
      const theta = 0.2 + ((i * 0.618) % 1) * 1.25; // from the top down the sides
      const phi = Math.PI + ((i * 2.399) % (Math.PI * 2)) * 0.5 - Math.PI * 0.25 + (i % 2) * Math.PI;
      const dir = new THREE.Vector3(Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi) - 0.25).normalize();
      if (dir.z > 0.55) continue; // the face stays bare
      const spike = cone(0.02, 0.1, i % 3 ? 0x4a3424 : 0xd8c4a8, dir.x * 0.19, 0.18 + dir.y * 0.16, -0.03 + dir.z * 0.22);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      parts.push(spike);
    }
    for (const x of [-0.1, 0.1]) for (const z of [0.1, -0.12]) parts.push(ball(0.035, 0x5a4030, x, 0.03, z, [1, 0.6, 1.2]));
    const head = k.at(new THREE.Group(), 0, 0.2, 0.17);
    head.add(ball(0.11, 0xe6d2b4, 0, 0, 0, [1, 0.9, 1.1]));
    head.add(ball(0.045, 0xe6d2b4, 0, -0.03, 0.1, [0.8, 0.7, 1.4]));
    head.add(ball(0.022, 0x1a1a1a, 0, -0.025, 0.17, [1, 1, 1], { gloss: true }));
    k.roundEars(head, 0xd8c0a0, 0xc8a080, { x: 0.08, y: 0.08, r: 0.025 });
    const eyes = k.cuteFace(head, { r: 0.03, y: 0.03, z: 0.08, spread: 0.05, iris: 0x1a1a1a, cheeks: false });
    return done(hedgehog, parts, head, { eyes, body });
  },

  // a turtle: a high green shell with lighter plates, a head on a short neck, four flippers
  turtle() {
    const turtle = new THREE.Group();
    const skin = 0x8bc34a;
    const shell = k.at(k.dome(0.25, 0x558b2f), 0, 0.1, -0.02);
    shell.scale.set(1, 0.8, 1.15);
    const rim = ball(0.255, 0x33691e, 0, 0.1, -0.02, [1, 0.12, 1.15]);
    const plates = [[0, 0.3, -0.02], [0.12, 0.24, 0.08], [-0.12, 0.24, 0.08], [0.12, 0.24, -0.13], [-0.12, 0.24, -0.13], [0, 0.27, 0.15], [0, 0.27, -0.19]]
      .map(([x, y, z]) => {
        const plate = ball(0.06, 0x9ccc65, x, y, z, [1, 0.3, 1]);
        plate.lookAt(x * 2, y + 0.4, z * 2);
        return plate;
      });
    const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, end]) => ball(0.06, skin, side * 0.2, 0.06, end * 0.16, [1.2, 0.55, 1]));
    const tail = k.at(new THREE.Group(), 0, 0.08, -0.29);
    tail.add(cone(0.03, 0.08, skin, 0, 0, -0.03));
    tail.children[0].rotation.x = -Math.PI / 2;
    const head = headAt(0.2, 0.3, 0.1, skin);
    const eyes = k.cuteFace(head, { r: 0.035, y: 0.03, z: 0.08, spread: 0.05, iris: 0x3b2a1a, smile: { y: -0.04, z: 0.095, size: 0.025 } });
    const neck = k.at(k.limb(0.06, 0.1, skin), 0, 0.15, 0.24);
    neck.rotation.x = 1.0;
    return done(turtle, [shell, rim, ...plates, ...legs, neck, tail], head, { eyes, body: shell, tail });
  },

  // a tree frog: squat and green, big eyes up on top, a wide smile, folded legs
  frog() {
    const frog = new THREE.Group();
    const green = 0x66bb6a;
    const body = ball(0.19, green, 0, 0.17, -0.02, [1.15, 0.8, 1.05]);
    const belly = ball(0.15, 0xdcedc8, 0, 0.13, 0.07, [1.1, 0.75, 0.6]);
    const legs = [-1, 1].flatMap((side) => [
      ball(0.09, green, side * 0.17, 0.08, -0.08, [0.8, 0.6, 1.3]),
      ball(0.05, 0xff9800, side * 0.2, 0.02, 0.06, [1.2, 0.35, 1.3]),
      ball(0.045, 0xff9800, side * 0.1, 0.02, 0.16, [1.2, 0.35, 1.2]),
    ]);
    const head = k.at(new THREE.Group(), 0, 0.27, 0.1);
    head.add(ball(0.16, green, 0, 0, 0, [1.15, 0.7, 0.9]));
    for (const side of [-1, 1]) head.add(ball(0.065, green, side * 0.08, 0.07, 0.03));
    const eyes = k.cuteFace(head, { r: 0.055, y: 0.09, z: 0.06, spread: 0.08, iris: 0x8a6a10, smile: { y: -0.04, z: 0.14, size: 0.07, color: 0x2e5e20 } });
    return done(frog, [body, belly, ...legs], head, { eyes, body });
  },

  // a whale calf lying on the board: a big blue body, a white throat, flippers, a fluke
  whale() {
    const whale = new THREE.Group();
    const blue = 0x4a7fb5;
    const body = ball(0.26, blue, 0, 0.25, -0.04, [0.95, 0.85, 1.35]);
    const belly = ball(0.21, 0xe8eef5, 0, 0.17, 0.06, [0.85, 0.55, 1.2]);
    const grooves = [-0.04, 0, 0.04].map((x) => ball(0.12, 0xc8d6e6, x, 0.11, 0.18, [0.08, 0.2, 1.1]));
    const flippers = [-1, 1].map((side) => {
      const flipper = ball(0.1, blue, side * 0.26, 0.15, 0.05, [1.2, 0.15, 0.55]);
      flipper.rotation.z = side * -0.4;
      return flipper;
    });
    const tail = k.at(new THREE.Group(), 0, 0.28, -0.36);
    tail.add(ball(0.08, blue, 0, 0, -0.05, [0.9, 0.7, 1.4]));
    for (const side of [-1, 1]) {
      const fluke = ball(0.11, blue, side * 0.09, 0.06, -0.13, [1.1, 0.15, 0.6]);
      fluke.rotation.y = side * 0.35;
      tail.add(fluke);
    }
    const head = k.at(new THREE.Group(), 0, 0.27, 0.22);
    head.add(ball(0.2, blue, 0, 0, 0, [1, 0.85, 0.9]));
    head.add(ball(0.03, 0x2a4a70, 0, 0.17, -0.05, [1.4, 0.5, 1])); // the blowhole
    const eyes = k.cuteFace(head, { r: 0.045, y: 0.0, z: 0.16, spread: 0.12, iris: 0x1a2a3a, turn: 1.8, smile: { y: -0.08, z: 0.18, size: 0.06, color: 0x1a2a3a } });
    return done(whale, [body, belly, ...grooves, ...flippers, tail], head, { eyes, body, tail });
  },

  // a dolphin: sleek and blue-grey, a dorsal fin, a beak of a snout and a smile
  dolphin() {
    const dolphin = new THREE.Group();
    const grey = 0x7fa3c2;
    const body = ball(0.18, grey, 0, 0.24, -0.06, [0.85, 0.85, 1.7]);
    const belly = ball(0.15, 0xeef3f7, 0, 0.18, -0.02, [0.75, 0.6, 1.5]);
    const fin = cone(0.07, 0.14, grey, 0, 0.42, -0.1);
    fin.rotation.x = -0.5;
    fin.scale.z = 0.35;
    const flippers = [-1, 1].map((side) => {
      const flipper = ball(0.07, grey, side * 0.16, 0.15, 0.08, [1.2, 0.15, 0.6]);
      flipper.rotation.z = side * -0.5;
      return flipper;
    });
    const tail = k.at(new THREE.Group(), 0, 0.22, -0.36);
    tail.add(ball(0.05, grey, 0, 0, -0.06, [1, 0.8, 1.6]));
    for (const side of [-1, 1]) tail.add(ball(0.08, grey, side * 0.07, 0, -0.14, [1.1, 0.15, 0.55]));
    const head = k.at(new THREE.Group(), 0, 0.27, 0.2);
    head.add(ball(0.14, grey, 0, 0, 0, [0.95, 0.9, 1]));
    head.add(ball(0.06, 0xbccfe0, 0, -0.04, 0.16, [0.9, 0.6, 1.2]));
    const eyes = k.cuteFace(head, { r: 0.04, y: 0.03, z: 0.11, spread: 0.08, iris: 0x1a2a3a, smile: { y: -0.05, z: 0.16, size: 0.04, color: 0x1a2a3a } });
    return done(dolphin, [body, belly, fin, ...flippers, tail], head, { eyes, body, tail });
  },

  // a crab: a wide red shell, eyes on stalks, two big claws and six little legs
  crab() {
    const crab = new THREE.Group();
    const red = 0xe5533d;
    const body = ball(0.2, red, 0, 0.17, 0, [1.25, 0.6, 0.95]);
    const parts = [body, ball(0.16, 0xf6a58f, 0, 0.12, 0.05, [1.2, 0.45, 0.8])];
    for (const side of [-1, 1]) {
      for (const [i, z] of [0.08, -0.02, -0.12].entries()) {
        const leg = k.at(k.limb(0.018, 0.12, red), side * (0.25 + i * 0.01), 0.08, z);
        leg.rotation.z = side * 1.0;
        parts.push(leg);
      }
      const arm = k.at(k.limb(0.025, 0.1, red), side * 0.2, 0.16, 0.17);
      arm.rotation.x = -1.1;
      arm.rotation.z = side * 0.5;
      const claw = ball(0.07, red, side * 0.26, 0.2, 0.27, [0.9, 0.75, 1.1]);
      const pincer = ball(0.035, red, side * 0.24, 0.24, 0.33, [0.7, 0.5, 1.2]);
      parts.push(arm, claw, pincer);
    }
    const head = k.at(new THREE.Group(), 0, 0.25, 0.1);
    for (const side of [-1, 1]) {
      const stalk = k.at(k.limb(0.014, 0.08, red), side * 0.06, 0.03, 0);
      head.add(stalk);
    }
    const eyes = k.cuteFace(head, { r: 0.04, y: 0.1, z: 0.02, spread: 0.06, iris: 0x1a1a1a, cheeks: false, smile: { y: -0.03, z: 0.11, size: 0.04, color: 0x7a1f1f } });
    return done(crab, parts, head, { eyes, body });
  },

  // a garden snail: a spiral shell on its back, a soft body and two eye stalks
  snail() {
    const snail = new THREE.Group();
    const skin = 0xc9b48a;
    const body = ball(0.11, skin, 0, 0.07, 0, [0.8, 0.55, 2.4]);
    const shell = new THREE.Group();
    shell.position.set(0, 0.24, -0.06);
    const turns = [];
    for (let i = 0; i <= 40; i++) {
      const a = i * 0.32;
      const r = 0.15 * (1 - i / 48);
      turns.push([0, Math.sin(a) * r, Math.cos(a) * r]);
    }
    shell.add(ball(0.15, 0xb5652e, 0, 0, 0, [0.6, 1, 1]));
    shell.add(k.tube(turns, 0.03, 0xe0995a));
    const head = k.at(new THREE.Group(), 0, 0.12, 0.2);
    head.add(ball(0.08, skin, 0, 0, 0, [0.9, 0.9, 1.1]));
    for (const side of [-1, 1]) {
      const stalk = k.at(k.limb(0.012, 0.1, skin), side * 0.04, 0.1, 0);
      stalk.rotation.z = -side * 0.25;
      head.add(stalk);
    }
    const eyes = k.cuteFace(head, { r: 0.028, y: 0.16, z: 0.01, spread: 0.06, iris: 0x2a1a10, turn: 0.5, cheeks: false, smile: { y: -0.02, z: 0.08, size: 0.025 } });
    return done(snail, [body, shell], head, { eyes, body });
  },

  // a butterfly: four big wings in orange and black, a slim body, curled antennae
  butterfly() {
    const butterfly = new THREE.Group();
    const body = ball(0.035, 0x2a2420, 0, 0.42, -0.04, [1, 1, 3.2]);
    const wings = [];
    for (const [z, size, color] of [[0.02, 0.15, 0xff8f1f], [-0.12, 0.11, 0xff6f3c]]) {
      for (const wing of wingPair(color, { x: 0.02, y: 0.44, z, size, opacity: 0.95, spread: 0.25, flat: 0.05, long: 0.75 })) {
        const spot = ball(size * 0.35, 0x2a2420, wing.userData.side * size, 0.006, 0, [1, 0.3, 1]);
        spot.castShadow = false;
        wing.add(spot);
        wings.push(wing);
      }
    }
    const head = k.at(new THREE.Group(), 0, 0.44, 0.1);
    head.add(ball(0.06, 0x3a2e28, 0, 0, 0));
    for (const side of [-1, 1]) head.add(k.tube([[side * 0.02, 0.04, 0.01], [side * 0.05, 0.12, 0.03], [side * 0.08, 0.15, 0.06]], 0.006, 0x2a2420));
    const eyes = k.cuteFace(head, { r: 0.03, y: 0.0, z: 0.045, spread: 0.035, iris: 0x2a1a10, cheeks: false, smile: { y: -0.03, z: 0.055, size: 0.015 } });
    return done(butterfly, [body, ...wings], head, { eyes, body, wings });
  },

  // a ladybird: a round red shell with black spots, a black head, six legs
  ladybug() {
    const ladybug = new THREE.Group();
    const shell = k.at(k.dome(0.2, 0xe53935, { gloss: true }), 0, 0.06, -0.02);
    shell.scale.set(1, 0.95, 1.1);
    const parts = [shell, ball(0.19, 0x1a1a1a, 0, 0.06, -0.02, [1, 0.2, 1.08])];
    const line = k.at(k.limb(0.006, 0.4, 0x1a1a1a), 0, 0.24, -0.04);
    line.rotation.x = Math.PI / 2;
    parts.push(line);
    for (const [x, z] of [[0.08, 0.06], [-0.08, 0.06], [0.11, -0.06], [-0.11, -0.06], [0.06, -0.15], [-0.06, -0.15]]) {
      const y = 0.06 + Math.sqrt(Math.max(0, 0.2 ** 2 - x * x - (z / 1.1) ** 2)) * 0.95;
      const spot = ball(0.035, 0x1a1a1a, x, y, z, [1, 0.35, 1]);
      spot.lookAt(x * 4, y * 4, z * 4);
      parts.push(spot);
    }
    for (const side of [-1, 1]) {
      for (const z of [0.06, -0.02, -0.1]) {
        const leg = k.at(k.limb(0.01, 0.06, 0x1a1a1a), side * 0.19, 0.04, z);
        leg.rotation.z = side * 1.1;
        parts.push(leg);
      }
    }
    const head = k.at(new THREE.Group(), 0, 0.1, 0.2);
    head.add(ball(0.08, 0x1a1a1a, 0, 0, 0, [1.1, 0.85, 0.9]));
    for (const side of [-1, 1]) head.add(k.tube([[side * 0.03, 0.05, 0.02], [side * 0.06, 0.1, 0.05]], 0.005, 0x1a1a1a));
    const eyes = k.cuteFace(head, { r: 0.03, y: 0.01, z: 0.06, spread: 0.04, iris: 0x2a1a10, cheeks: false, smile: { y: -0.035, z: 0.07, size: 0.018, color: 0xffffff } });
    return done(ladybug, parts, head, { eyes, body: shell });
  },

  // an owl: round and brown, a pale face disc, ear tufts, big eyes and a little beak
  owl() {
    const owl = new THREE.Group();
    const brown = 0x8d6e4e;
    const body = ball(0.2, brown, 0, 0.24, 0, [1, 1.15, 0.95]);
    const belly = ball(0.15, 0xe8d6b8, 0, 0.22, 0.08, [1, 1.1, 0.6]);
    const marks = [0, 1, 2, 3, 4, 5].map((i) => ball(0.018, 0x8d6e4e, (i % 3 - 1) * 0.06, 0.16 + Math.floor(i / 3) * 0.08, 0.17, [1, 0.6, 0.4]));
    const wings = [-1, 1].map((side) => foldedWing(0x6d5038, side, 0.19, 0.24, -0.01, 0.13));
    const feet = [-0.06, 0.06].map((x) => ball(0.04, 0xf2a43a, x, 0.02, 0.08, [1, 0.4, 1.2]));
    const head = headAt(0.55, 0.02, 0.18, brown, [1.1, 0.95, 0.95]);
    head.add(ball(0.15, 0xf1e4cc, 0, -0.01, 0.08, [1.2, 0.9, 0.5]));
    for (const side of [-1, 1]) {
      const tuft = cone(0.04, 0.09, 0x6d5038, side * 0.12, 0.17, -0.01);
      tuft.rotation.z = -side * 0.4;
      head.add(tuft);
    }
    head.add(beak(0xf2a43a, -0.05, 0.17, { r: 0.025, h: 0.06, down: 0.6 }));
    const eyes = k.cuteFace(head, { r: 0.065, y: 0.03, z: 0.13, spread: 0.075, iris: 0xf2a43a, cheeks: false });
    return done(owl, [body, belly, ...marks, ...wings, ...feet], head, { eyes, body });
  },

  // a parrot: red head and body, blue and yellow wings, a hooked beak and a long tail
  parrot() {
    const parrot = new THREE.Group();
    const red = 0xe53935;
    const body = ball(0.16, red, 0, 0.27, -0.02, [1, 1.25, 0.95]);
    const wings = [-1, 1].map((side) => {
      const wing = foldedWing(0x1e88e5, side, 0.15, 0.26, -0.04, 0.13);
      wing.add(ball(0.06, 0xffd54f, 0, 0.06, 0.04, [0.6, 0.7, 0.8]));
      return wing;
    });
    const tail = k.at(new THREE.Group(), 0, 0.18, -0.12);
    for (const [x, color] of [[-0.03, 0x1e88e5], [0, red], [0.03, 0x1e88e5]]) {
      const feather = ball(0.05, color, x, -0.08, -0.12, [0.45, 0.25, 2.4]);
      feather.rotation.x = 0.6;
      tail.add(feather);
    }
    const feet = [-0.05, 0.05].map((x) => ball(0.03, 0x5a5a5a, x, 0.04, 0.05, [1, 0.5, 1.3]));
    const head = headAt(0.52, 0.04, 0.14, red);
    head.add(ball(0.08, 0xffffff, 0, 0.0, 0.08, [1.3, 0.8, 0.6]));
    const hook = beak(0xf2e8cf, -0.03, 0.14, { r: 0.045, h: 0.11, down: 0.9 });
    head.add(hook);
    const eyes = k.cuteFace(head, { r: 0.04, y: 0.03, z: 0.11, spread: 0.08, iris: 0xf2c94c, cheeks: false });
    return done(parrot, [body, ...wings, tail, ...feet], head, { eyes, body, tail });
  },

  // a flamingo: pink, standing tall on thin legs, an S-shaped neck and a bent black-tipped beak
  flamingo() {
    const flamingo = new THREE.Group();
    const pink = 0xf48fb1;
    const body = ball(0.15, pink, 0, 0.5, -0.04, [0.9, 0.8, 1.3]);
    const wings = [-1, 1].map((side) => foldedWing(0xec6f9a, side, 0.12, 0.52, -0.06, 0.12));
    const legs = [-0.04, 0.04].map((x) => k.at(k.limb(0.014, 0.4, 0xf06292), x, 0.21, 0));
    const feet = [-0.04, 0.04].map((x) => ball(0.035, 0xf06292, x, 0.01, 0.04, [1, 0.3, 1.4]));
    const neck = k.tube([[0, 0.56, 0.08], [0, 0.66, 0.15], [0, 0.75, 0.08], [0, 0.85, 0.06], [0, 0.92, 0.1]], 0.03, pink);
    const head = headAt(0.94, 0.12, 0.08, pink);
    const bill = beak(0xf5f0e8, -0.02, 0.08, { r: 0.025, h: 0.1, down: 1.0 });
    bill.add(k.at(new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.04, k.seg(10, 4)), k.soft(0x1a1a1a)), 0, 0.04, 0));
    head.add(bill);
    const eyes = k.cuteFace(head, { r: 0.03, y: 0.02, z: 0.06, spread: 0.05, iris: 0xf2c94c, cheeks: false });
    const animal = done(flamingo, [body, ...wings, ...legs, ...feet, neck], head, { eyes, body });
    animal.userData.tall = 0.45;
    return animal;
  },

  // a fluffy yellow chick with a tiny orange beak, little wings and orange feet
  chick() {
    const chick = new THREE.Group();
    const yellow = 0xffd54f;
    const body = ball(0.19, yellow, 0, 0.2, 0, [1, 1, 1]);
    const wings = [-1, 1].map((side) => foldedWing(0xffc107, side, 0.18, 0.2, 0, 0.08));
    const feet = [-0.06, 0.06].map((x) => ball(0.04, 0xff9800, x, 0.02, 0.07, [1, 0.35, 1.4]));
    const head = headAt(0.45, 0.03, 0.14, yellow);
    head.add(ball(0.03, yellow, 0.02, 0.14, -0.02, [1, 1.6, 0.6])); // a tuft of fluff on top
    head.add(beak(0xff9800, -0.02, 0.14, { r: 0.03, h: 0.06, down: 0.2 }));
    const eyes = k.cuteFace(head, { r: 0.04, y: 0.03, z: 0.11, spread: 0.07, iris: 0x1a1a1a });
    return done(chick, [body, ...wings, ...feet], head, { eyes, body });
  },
};

// a horse foal (and the unicorn): long legs, a neck up to a long face, a mane and tail
function horseLike({ coat, light, mane, hoof }) {
  const parts = k.quadruped({
    fur: coat, light, size: 0.17, stretch: 1.4, legHeight: 0.3, legRadius: 0.035, hoof,
    headSize: 0.13, headY: 0.86, headZ: 0.27, tuft: Array.isArray(mane) ? mane[0] : mane, iris: 0x3b2a1a,
  });
  parts.parts.push(k.tube([[0, 0.6, 0.12], [0, 0.72, 0.2], [0, 0.82, 0.25]], 0.055, coat)); // the neck
  const colors = Array.isArray(mane) ? mane : [mane];
  for (let i = 0; i < 6; i++) parts.parts.push(ball(0.035, colors[i % colors.length], 0, 0.88 - i * 0.05, 0.19 - i * 0.03));
  for (let i = 0; i < 3; i++) parts.head.add(ball(0.03, colors[i % colors.length], 0, 0.12 - i * 0.02, 0.04 - i * 0.05)); // the forelock
  const muzzle = ball(0.08, light, 0, -0.05, 0.11, [0.9, 0.8, 1.2]);
  parts.head.add(muzzle, ball(0.012, 0x3a2a20, -0.03, -0.04, 0.2), ball(0.012, 0x3a2a20, 0.03, -0.04, 0.2));
  pointedEars(parts.head, coat, light, { x: 0.07, y: 0.12, r: 0.03, h: 0.08, lean: 0.15 });
  const result = k.finishQuadruped(parts, { smile: { y: -0.1, z: 0.17, size: 0.025 } });
  result.userData.tall = 0.3;
  return result;
}
