// A living world around the board in the movie look (stage3d.js), one per habitat group of
// the animal picker: the board becomes a little island in its own surroundings.
//   - sea (crab, dolphin, whale, octopus): rolling waves, sun glints, foam lapping at the shore
//   - pond (turtle, frog, flamingo): calmer green water with lily pads drifting on it
//   - ice (penguin): a cold sea with ice floes bobbing in it, and snow falling
//   - jungle: a dark leafy floor with sun spots moving over it, big ferns, fireflies blinking
//     and green leaves tumbling down
//   - forest: a meadow with wind rolling through the grass, flowers, autumn leaves and pollen
//   - savanna: golden grass, tall tufts swaying, dust blowing past on the wind
//   - farm: a mown meadow behind a wooden fence, dandelion seeds drifting by
//   - fantasy (dragon, unicorn): an island floating on lilac clouds, with sparkles rising
// Landmarks and wildlife round the island come from world-scenery.js.
// Water squares on the board ("~") send out slow rings as if something just touched them.
// Everything is made in code; update(seconds) moves it, and nothing moves with less motion.

import * as THREE from "./vendor/three/three.module.min.js";
import { makeScenery } from "./world-scenery.js";

const GROUPS = {
  sea: ["crab", "dolphin", "whale", "octopus"],
  pond: ["turtle", "frog", "flamingo"],
  ice: ["penguin"],
  jungle: ["monkey", "gorilla", "lemur", "panda", "parrot", "sloth", "tiger"],
  forest: ["beaver", "bee", "butterfly", "fox", "hedgehog", "koala", "ladybug", "owl", "snail"],
  savanna: ["elephant", "gazelle", "giraffe", "hippo", "hyena", "leopard", "lion", "rhino", "zebra"],
  farm: ["cat", "chick", "dog", "horse", "mouse", "pig", "rabbit"],
  fantasy: ["dragon", "unicorn"],
};
const KIND_OF = Object.fromEntries(Object.entries(GROUPS).flatMap(([kind, animals]) => animals.map((a) => [a, kind])));

// the kind of world around an animal's board, or "" for one we don't know
export const worldKind = (animal) => KIND_OF[animal] || "";

// How each world looks.
//   ground:  what the board stands in: "water", "land" or "clouds" (one shader, three modes)
//   colours: [near the island, far out, highlight (foam, wind, cloud rims), glints/sun]
//   calm:    how slowly the ground moves (1 = a lively sea)
//   wind, dapple: wind rolling through grass; sun spots through leaves (land only)
//   floats:  things on the ground around the island: "floe", "lily" or "cloud"
//   plants:  a ring of plants round the island: "fern", "grass", "meadow" or "tall"
//   fence:   a wooden fence behind and beside the island
//   motes:   tiny things in the air (see MOTES); leaves: colours of leaves tumbling down
const LOOKS = {
  sea: { ground: "water", colours: [0x2fb5c9, 0x0b5f8f, 0xf4fbff, 0xfff1c9], calm: 1 },
  pond: { ground: "water", colours: [0x5aa58a, 0x1f5e4f, 0xe8f3e0, 0xfff1c9], calm: 0.55, floats: "lily" },
  ice: { ground: "water", colours: [0x5f9fbf, 0x0d3b57, 0xffffff, 0xe9f6ff], calm: 0.7, floats: "floe", motes: "snow" },
  jungle: {
    ground: "land", colours: [0x2c5a22, 0x112b14, 0x6aa83a, 0xd8e89a], calm: 0.6, wind: 0.2, dapple: 1,
    plants: "fern", motes: "fireflies", leaves: [0x4caf50, 0x7cb342, 0x2e7d32],
  },
  forest: {
    ground: "land", colours: [0x4a8530, 0x24491f, 0x9fcf5e, 0xfff3c4], calm: 0.8, wind: 1, dapple: 0.3,
    plants: "meadow", motes: "pollen", leaves: [0xf39c32, 0xe5732b, 0xf4c542, 0xc0532b],
  },
  savanna: {
    ground: "land", colours: [0xb8954d, 0x7a5a2e, 0xe3c983, 0xfff0c0], calm: 1, wind: 1.3,
    plants: "tall", motes: "dust",
  },
  farm: {
    ground: "land", colours: [0x6ea33e, 0x41692a, 0xb0d878, 0xfff6cf], calm: 0.7, wind: 0.8,
    plants: "grass", fence: true, motes: "seeds",
  },
  fantasy: { ground: "clouds", colours: [0xffffff, 0xb39ddb, 0xffe0f4, 0xfff6c2], calm: 1, floats: "cloud", motes: "sparkles" },
};

// tiny things in the air: how they move, their colours and size, how many, where (heights)
//   fall: down and round again; rise: up and round again; drift: along the wind;
//   wander: slow loops in place. blink: fade in and out (fireflies), twinkle: sparkle.
const MOTES = {
  snow: { move: "fall", colours: [0xffffff], size: 0.09, count: 260, low: -0.3, high: 4.5, speed: [0.35, 0.6] },
  fireflies: { move: "wander", blink: true, glow: true, colours: [0xeaff7a, 0xfff176], size: 0.13, count: 40, low: 0, high: 1.6 },
  pollen: { move: "wander", colours: [0xfff9c4, 0xffffff], size: 0.05, count: 90, low: 0, high: 2.5 },
  dust: { move: "drift", colours: [0xf1dca6, 0xe4c88a], size: 0.06, count: 120, low: -0.2, high: 1.4, speed: [0.5, 1.1] },
  seeds: { move: "drift", colours: [0xffffff], size: 0.08, count: 45, low: 0.2, high: 2.8, speed: [0.25, 0.5] },
  sparkles: {
    move: "rise", twinkle: true, glow: true, colours: [0xfff6a8, 0xffc1f0, 0xc5b3ff, 0xa8f0ff],
    size: 0.1, count: 110, low: -0.4, high: 3.5, speed: [0.2, 0.45],
  },
};

const GROUND_VERTEX = `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

// all in the board's own space: the board's squares are 1 apart, from (0, 0)
const GROUND_FRAGMENT = `
uniform float time, mode, radius, calm, wind, dapple;
uniform vec3 near, far, light, glint;
uniform vec2 centre, halfSize;
varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec2 p = vWorld.xz - centre;
  // how far out from the island's edge
  vec2 d = abs(p) - halfSize;
  float out_ = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float t = time * calm;
  vec3 col;
  if (mode < 0.5) {
    // water: waves, a line of foam coming in and going out, sun glints
    float waves = noise(p * 1.1 + vec2(t * 0.22, t * 0.15)) * 0.6 + noise(p * 2.6 - vec2(t * 0.35, -t * 0.2)) * 0.4;
    col = mix(near, far, smoothstep(0.0, 3.5, out_ + (waves - 0.5) * 0.8));
    col *= 0.88 + waves * 0.24;
    float lap = 0.18 + 0.12 * sin(time * 1.3 * calm + waves * 4.0);
    float line = smoothstep(0.09, 0.0, abs(out_ - lap)) * smoothstep(0.25, 0.55, waves);
    col = mix(col, light, clamp(line + smoothstep(0.12, 0.0, out_) * 0.7, 0.0, 1.0));
    float g = noise(p * 7.0 + vec2(t * 0.9, -t * 0.6)) * noise(p * 5.0 - vec2(t * 0.5, t * 0.8));
    col += glint * smoothstep(0.6, 0.8, g) * 0.45; // gentle: the movie look adds its own glow
  } else if (mode < 1.5) {
    // land: patchy grass, wind rolling through it in bright bands, sun spots through leaves,
    // and a soft shadow where it meets the island
    float n = noise(p * 0.8) * 0.6 + noise(p * 3.2) * 0.4;
    col = mix(near, far, smoothstep(0.0, 4.5, out_ + (n - 0.5) * 1.6));
    col *= 0.84 + n * 0.32;
    float band = sin(dot(p, vec2(0.8, 0.6)) * 1.6 - time * 1.5 * calm + noise(p * 0.6) * 3.0);
    col = mix(col, light, smoothstep(0.55, 1.0, band) * 0.3 * wind);
    float spots = noise(p * 1.8 + vec2(t * 0.12, t * 0.08)) * noise(p * 3.1 - vec2(t * 0.07, 0.0));
    col += glint * smoothstep(0.38, 0.55, spots) * 0.12 * dapple;
    col *= mix(0.6, 1.0, smoothstep(0.0, 0.4, out_));
  } else {
    // clouds: soft drifting puffs, brighter where they hold the island up
    float n = noise(p * 0.55 + vec2(t * 0.05, 0.0)) * 0.5 + noise(p * 1.4 - vec2(t * 0.08, t * 0.03)) * 0.3
      + noise(p * 3.0 + vec2(0.0, t * 0.04)) * 0.2;
    col = mix(far, near, smoothstep(0.32, 0.72, n));
    col = mix(col, light, smoothstep(0.6, 0.0, out_) * 0.5);
    col += glint * smoothstep(0.82, 0.95, noise(p * 9.0 + t * 0.3)) * 0.3;
  }
  // fades away far out, into the sky behind
  float alpha = 1.0 - smoothstep(radius * 0.55, radius, length(p));
  if (mode > 1.5) alpha *= smoothstep(0.15, 0.45, noise(p * 0.5 + vec2(t * 0.03, 0.0)) + 0.3);
  gl_FragColor = vec4(col, alpha);
}
`;

// a soft round dot, for the things in the air
let dot = null;
function dotTexture() {
  if (dot) return dot;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const g = canvas.getContext("2d");
  const fill = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(0.5, "rgba(255,255,255,0.7)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fill;
  g.fillRect(0, 0, 32, 32);
  dot = new THREE.CanvasTexture(canvas);
  return dot;
}

// a little random-looking number for the i-th thing, the same every time
const pick = (i, salt = 0) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const wrap = (value, size) => ((value % size) + size) % size;
const standard = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

/**
 * The world around a board of `width` × `height` squares. `wet` lists the board's water
 * squares ([x, y]); `level` is the 3D detail ("high", "medium" or "low").
 * Returns a group to add to the board; call its userData.update(seconds) every frame.
 */
export function makeWorldFx(kind, width, height, { wet = [], level = "medium" } = {}) {
  const look = LOOKS[kind];
  const group = new THREE.Group();
  group.name = "world-fx";
  const centre = new THREE.Vector2((width - 1) / 2, (height - 1) / 2);
  const radius = Math.max(width, height) * 2.2 + 6;
  const few = level === "low" ? 0.4 : level === "high" ? 1.4 : 1;
  const movers = []; // (seconds) => void, each moving one part

  // a spot round the island, `near`..`near + spread` out from its edge
  const around = (i, near, spread) => {
    const angle = pick(i, 1) * Math.PI * 2;
    const out = near + pick(i, 2) * spread;
    return [centre.x + Math.cos(angle) * (width / 2 + out), centre.y + Math.sin(angle) * (height / 2 + out)];
  };

  // the ground: water, grass or clouds, just under the board's top (in clouds, further down)
  const [near, far, light, glint] = look.colours.map((hex) => new THREE.Color(hex));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      mode: { value: { water: 0, land: 1, clouds: 2 }[look.ground] },
      near: { value: near },
      far: { value: far },
      light: { value: light },
      glint: { value: glint },
      centre: { value: centre },
      halfSize: { value: new THREE.Vector2(width / 2 + 0.3, height / 2 + 0.3) },
      radius: { value: radius },
      calm: { value: look.calm },
      wind: { value: look.wind || 0 },
      dapple: { value: look.dapple || 0 },
    },
    vertexShader: GROUND_VERTEX,
    fragmentShader: GROUND_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), material);
  ground.rotation.x = -Math.PI / 2;
  const groundY = look.ground === "clouds" ? -0.75 : -0.3;
  ground.position.set(centre.x, groundY, centre.y);
  ground.renderOrder = -1;
  group.add(ground);
  movers.push((s) => (material.uniforms.time.value = s));

  // things on the ground round the island, bobbing: ice floes, lily pads, little clouds
  const floatCount = { floe: 14, lily: 12, cloud: 10 }[look.floats] || 0;
  for (let i = 0; i < Math.round(floatCount * few); i++) {
    const [x, z] = around(i, 0.9, 2.4);
    const thing = makeFloat(look.floats, i);
    const y = look.floats === "cloud" ? groundY + 0.1 + pick(i, 9) * 0.4 : -0.27;
    thing.position.set(x, y, z);
    thing.rotation.y = pick(i, 4) * Math.PI * 2;
    group.add(thing);
    const phase = pick(i, 5) * Math.PI * 2;
    const bob = look.floats === "cloud" ? 0.08 : 0.025;
    movers.push((s) => {
      thing.position.y = y + Math.sin(s * 1.1 + phase) * bob;
      thing.rotation.z = Math.sin(s * 0.8 + phase) * 0.05;
      thing.rotation.x = Math.cos(s * 0.7 + phase) * 0.04;
    });
  }

  // plants in a ring round the island, swaying in the wind
  if (look.plants) {
    const count = Math.round((look.plants === "fern" ? 22 : 46) * few);
    for (let i = 0; i < count; i++) {
      const [x, z] = around(i + 100, 0.55, look.plants === "fern" ? 2.6 : 3.2);
      const plant = makePlant(look.plants, i);
      plant.position.set(x, -0.3, z);
      plant.rotation.y = pick(i, 6) * Math.PI * 2;
      group.add(plant);
      const phase = pick(i, 7) * Math.PI * 2;
      const sway = (look.wind || 0.3) * (look.plants === "fern" ? 0.05 : 0.12);
      movers.push((s) => {
        plant.rotation.z = Math.sin(s * 1.6 + phase + plant.position.x * 0.5) * sway;
        plant.rotation.x = Math.cos(s * 1.2 + phase) * sway * 0.4;
      });
    }
  }

  if (look.fence) group.add(makeFence(width, height));

  // landmarks and wildlife of the habitat (world-scenery.js)
  try {
    const scenery = makeScenery(kind, width, height, few);
    group.add(scenery);
    movers.push(scenery.userData.update);
  } catch (error) {
    console.error("world scenery", kind, error); // the world still works without it
  }

  // rings spreading out slowly on the board's own water squares
  const ringGeometry = new THREE.RingGeometry(0.16, 0.2, 32);
  wet.slice(0, 24).forEach(([x, y], i) => {
    const ring = new THREE.Mesh(
      ringGeometry,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x + (pick(i, 6) - 0.5) * 0.4, -0.03, y + (pick(i, 7) - 0.5) * 0.4);
    const phase = pick(i, 8);
    group.add(ring);
    movers.push((s) => {
      const p = (s / 3.2 + phase) % 1;
      ring.scale.setScalar(0.6 + p * 2.2);
      ring.material.opacity = Math.sin(p * Math.PI) * 0.55;
    });
  });

  if (look.motes) {
    const motes = makeMotes(MOTES[look.motes], centre, width, height, few);
    group.add(motes);
    movers.push(motes.userData.update);
  }
  if (look.leaves) {
    const leaves = makeLeaves(look.leaves, centre, width, height, few);
    group.add(leaves);
    movers.push(leaves.userData.update);
  }

  group.userData.update = (seconds) => {
    for (const move of movers) move(seconds);
  };
  group.userData.update(0);
  return group;
}

function makeFloat(kind, i) {
  if (kind === "floe") {
    const size = 0.25 + pick(i, 3) * 0.4;
    const floe = new THREE.Mesh(
      new THREE.CylinderGeometry(size, size * 0.85, 0.14, 5 + (i % 3)),
      standard(0xf4fbff, { roughness: 0.25, metalness: 0.05 }),
    );
    floe.castShadow = floe.receiveShadow = true;
    return floe;
  }
  if (kind === "lily") {
    // a round pad with a notch cut out of it, and now and then a pink flower
    const size = 0.22 + pick(i, 3) * 0.2;
    const lily = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(size, 20, 0.35, Math.PI * 2 - 0.35),
      standard(0x5c9e3c, { roughness: 0.6, side: THREE.DoubleSide }),
    );
    pad.rotation.x = -Math.PI / 2;
    lily.add(pad);
    if (i % 3 === 0) {
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 8, 6),
        standard(0xf8a5c2, { roughness: 0.4, emissive: 0x6a2040, emissiveIntensity: 0.2 }),
      );
      flower.scale.y = 0.7;
      flower.position.set(size * 0.3, 0.04, 0);
      lily.add(flower);
    }
    return lily;
  }
  // a little cloud: a few soft balls together
  const cloud = new THREE.Group();
  const white = standard(0xffffff, { roughness: 0.9, emissive: 0xe8dcff, emissiveIntensity: 0.25 });
  const puffs = 3 + (i % 3);
  for (let k = 0; k < puffs; k++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.22 + pick(i * 7 + k, 3) * 0.16, 14, 10), white);
    puff.position.set((k - (puffs - 1) / 2) * 0.24, pick(i * 7 + k, 4) * 0.1, (pick(i * 7 + k, 5) - 0.5) * 0.18);
    puff.scale.y = 0.7;
    cloud.add(puff);
  }
  return cloud;
}

// a fern, a tuft of grass (in a meadow, sometimes a flower) or a tall golden tuft
function makePlant(kind, i) {
  const plant = new THREE.Group();
  if (kind === "fern") {
    const green = standard([0x2e7d32, 0x388e3c, 0x43a047][i % 3], { roughness: 0.55, side: THREE.DoubleSide });
    const fronds = 5 + (i % 3);
    const size = 0.8 + pick(i, 3) * 0.6;
    for (let k = 0; k < fronds; k++) {
      const frond = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 6), green);
      frond.scale.set(0.35 * size, 0.08 * size, 1.1 * size);
      const turn = (k / fronds) * Math.PI * 2;
      frond.position.set(Math.sin(turn) * 0.2 * size, 0.12 * size, Math.cos(turn) * 0.2 * size);
      frond.rotation.set(-0.5, turn, 0, "YXZ");
      plant.add(frond);
    }
    return plant;
  }
  const tall = kind === "tall";
  const colours = tall ? [0xe2c171, 0xcfa85a, 0xedd38c] : [0x6fae3c, 0x8bc34a, 0x5b9a32];
  const blades = 3 + (i % 3);
  for (let k = 0; k < blades; k++) {
    const h = (tall ? 0.45 : 0.22) + pick(i * 5 + k, 3) * (tall ? 0.35 : 0.15);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(tall ? 0.035 : 0.03, h, 4), standard(colours[k % 3]));
    blade.position.set((pick(i * 5 + k, 4) - 0.5) * 0.12, h / 2, (pick(i * 5 + k, 5) - 0.5) * 0.12);
    blade.rotation.set((pick(i * 5 + k, 6) - 0.5) * 0.5, 0, (pick(i * 5 + k, 7) - 0.5) * 0.5);
    plant.add(blade);
  }
  if (kind === "meadow" && i % 3 === 0) {
    const flower = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      standard([0xffffff, 0xfff176, 0xf8bbd0, 0xb39ddb][i % 4], { roughness: 0.5 }),
    );
    flower.position.y = 0.3;
    plant.add(flower);
  }
  return plant;
}

// a wooden fence behind and beside the island (not in front: it would hide the board)
function makeFence(width, height) {
  const fence = new THREE.Group();
  const wood = standard(0x8d6e4e, { roughness: 0.85 });
  const left = -1.25;
  const right = width - 1 + 1.25;
  const back = -1.25;
  const front = height - 1 + 0.6;
  const post = new THREE.BoxGeometry(0.08, 0.5, 0.08);
  const line = (x1, z1, x2, z2) => {
    const length = Math.hypot(x2 - x1, z2 - z1);
    const posts = Math.max(2, Math.round(length / 0.8) + 1);
    for (let k = 0; k < posts; k++) {
      const f = k / (posts - 1);
      const p = new THREE.Mesh(post, wood);
      p.position.set(x1 + (x2 - x1) * f, -0.08, z1 + (z2 - z1) * f);
      p.castShadow = true;
      fence.add(p);
    }
    for (const y of [-0.02, 0.1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(length, 0.05, 0.04), wood);
      rail.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
      rail.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      rail.castShadow = true;
      fence.add(rail);
    }
  };
  line(left, back, right, back);
  line(left, back, left, front);
  line(right, back, right, front);
  return fence;
}

// tiny things in the air, in a box over and round the board
function makeMotes(spec, centre, width, height, few) {
  const count = Math.round(spec.count * few);
  // from behind the board to a little in front of it, not up to the camera
  const box = [width + 5, spec.high - spec.low, height + 3.5];
  const start = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const tints = [];
  const [slow, fast] = spec.speed || [0.3, 0.6];
  for (let i = 0; i < count; i++) {
    start[i * 3] = pick(i, 9) * box[0];
    start[i * 3 + 1] = pick(i, 10) * box[1];
    start[i * 3 + 2] = pick(i, 11) * box[2];
    speeds[i] = slow + pick(i, 12) * (fast - slow);
    tints.push(new THREE.Color(spec.colours[i % spec.colours.length]));
  }
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: spec.size,
      map: dotTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: spec.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    }),
  );
  const x0 = centre.x - box[0] / 2;
  const z0 = centre.y - height / 2 - 2.5;
  points.userData.update = (s) => {
    for (let i = 0; i < count; i++) {
      const [sx, sy, sz] = [start[i * 3], start[i * 3 + 1], start[i * 3 + 2]];
      const v = speeds[i];
      let x = sx;
      let y = sy;
      let z = sz;
      if (spec.move === "fall") {
        y = wrap(sy - s * v, box[1]);
        x = sx + Math.sin(s * 0.9 + i) * 0.15;
        z = sz + Math.cos(s * 0.7 + i * 1.3) * 0.15;
      } else if (spec.move === "rise") {
        y = wrap(sy + s * v, box[1]);
        x = sx + Math.sin(s * 0.6 + i) * 0.25;
      } else if (spec.move === "drift") {
        x = wrap(sx + s * v, box[0]);
        y = sy + Math.sin(s * 0.8 + i) * 0.2;
        z = sz + Math.sin(s * 0.5 + i * 0.7) * 0.3;
      } else {
        x = sx + Math.sin(s * 0.3 * (1 + (i % 3)) + i) * 0.6;
        y = sy + Math.sin(s * 0.5 + i * 1.7) * 0.3;
        z = sz + Math.cos(s * 0.27 * (1 + (i % 2)) + i) * 0.6;
      }
      positions[i * 3] = x0 + x;
      positions[i * 3 + 1] = spec.low + Math.max(0, Math.min(box[1], y));
      positions[i * 3 + 2] = z0 + z;
      let bright = 1;
      if (spec.blink) bright = 0.15 + 0.85 * Math.max(0, Math.sin(s * 1.4 * (0.6 + v) + i * 2.1)) ** 3;
      if (spec.twinkle) bright = 0.35 + 0.65 * Math.abs(Math.sin(s * 3 * v + i));
      colours[i * 3] = tints[i].r * bright;
      colours[i * 3 + 1] = tints[i].g * bright;
      colours[i * 3 + 2] = tints[i].b * bright;
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
  };
  return points;
}

// leaves tumbling slowly down round the board
function makeLeaves(colours, centre, width, height, few) {
  const count = Math.round(28 * few);
  const shape = new THREE.PlaneGeometry(0.1, 0.055);
  const leaves = new THREE.InstancedMesh(shape, standard(0xffffff, { side: THREE.DoubleSide, roughness: 0.6 }), count);
  // not on the camera's side (the front): a leaf right by the lens would fill the picture
  const box = [width + 4, 3, height / 2 + 2.5];
  const holder = new THREE.Object3D();
  for (let i = 0; i < count; i++) leaves.setColorAt(i, new THREE.Color(colours[i % colours.length]));
  leaves.userData.update = (s) => {
    for (let i = 0; i < count; i++) {
      const v = 0.2 + pick(i, 13) * 0.25;
      const y = wrap(pick(i, 14) * box[1] - s * v, box[1]) - 0.3;
      holder.position.set(
        centre.x - box[0] / 2 + pick(i, 15) * box[0] + Math.sin(s * 1.1 + i) * 0.4,
        y,
        centre.y + height / 2 - pick(i, 16) * box[2] + Math.cos(s * 0.8 + i) * 0.3,
      );
      holder.rotation.set(s * (1 + pick(i, 17)) + i, s * 0.7 + i, Math.sin(s * 2 + i) * 0.8);
      holder.updateMatrix();
      leaves.setMatrixAt(i, holder.matrix);
    }
    leaves.instanceMatrix.needsUpdate = true;
  };
  return leaves;
}
