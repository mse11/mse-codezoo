// The 3D stage: a low-poly jungle grid drawn with three.js (vendored, no network).
// Same interface as the 2D stage in stage.js: load(level, world), reset(), play(event),
// setSpeed(n), showFeeling(feeling), plus a `duration` in milliseconds.
// Models are built from simple shapes in code, so there are no asset files to load.

import * as THREE from "./vendor/three/three.module.min.js";

const ANGLE = { north: Math.PI, east: Math.PI / 2, south: 0, west: -Math.PI / 2 };
const STEP = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
import { animationExporter } from "./anim-export.js";
import { ART, MODELS, rememberArt } from "./art.js";
import { makeRealAnimal } from "./models-real.js";
import { MORE_ANIMALS, makeMoreAnimal } from "./models-more.js";
import { applyRig, describeRig, nameParts, parseGLB, sampleClip, toGLB } from "./model-gltf.js";
import { blinkAmount, frames, idleMotion, motionOf, settle, stepPose } from "./motion.js";
import { cyclesPerSquare, gaitOf, idlePose, restBlend, walkPose } from "./gait.js";
import { EMOJI as ITEM_EMOJI, missBubble } from "./stage.js";
import { graphics, lowerGraphics } from "./look.js";

// ground colours per world: [tile, other tile, edge]
const GROUND = {
  monkey: [0x7cb342, 0x8bc34a, 0x3e6b2f],
  penguin: [0xe3f2fd, 0xf5fbff, 0x90a4ae],
  beaver: [0x9ccc65, 0xaed581, 0x5d4037],
  fox: [0x558b2f, 0x689f38, 0x33691e],
  octopus: [0xffe0b2, 0xffecb3, 0x0277bd],
  bee: [0xaed581, 0xc5e1a5, 0x689f38],
  lion: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  elephant: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  giraffe: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  zebra: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  hyena: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  leopard: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  gazelle: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  hippo: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  rhino: [0xd9be6a, 0xe2c97a, 0x9c7a3c],
  gorilla: [0x689f38, 0x7cb342, 0x33691e],
  tiger: [0x7cb342, 0x8bc34a, 0x3e6b2f],
  lemur: [0x8bc34a, 0x9ccc65, 0x4e7a2f],
  // the farm: a mown meadow by a dirt-brown edge; the magic land: soft mint and lilac
  farm: [0x9ccc65, 0xa5d46a, 0x8d6e4e],
  fantasy: [0xb9e4c9, 0xd4c4f0, 0x9575cd],
};
// the newer animals live in the worlds above: scenery (ground, rocks, plants, trees) by
// whose world each one shares
const SCENE = {
  panda: "gorilla", parrot: "monkey", sloth: "monkey",
  owl: "fox", hedgehog: "fox", koala: "lemur", snail: "bee", butterfly: "bee", ladybug: "bee",
  crab: "octopus", dolphin: "octopus", whale: "octopus", turtle: "beaver", frog: "beaver", flamingo: "beaver",
  cat: "farm", chick: "farm", dog: "farm", horse: "farm", mouse: "farm", pig: "farm", rabbit: "farm",
  dragon: "fantasy", unicorn: "fantasy",
};
const sceneOf = (id) => SCENE[id] || id;
// the savanna's worlds: dry golden grass, flat-topped acacia trees, sandy rocks
const SAVANNA = new Set(["lion", "elephant", "giraffe", "zebra", "hyena", "leopard", "gazelle", "hippo", "rhino"]);
const ARMS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const QUIET = new Set(["task", "thread", "lock", "file", "input", "import", "call", "return", "print"]);
// less motion: the system setting or "Look and feel" (look.js sets data-motion on <html>)
const reducedMotion = { get matches() { return document.documentElement.dataset.motion === "reduce"; } };

export function webglAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
  } catch {
    return false;
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

// 3D detail from "Look and feel" (look.js): high, medium or low. Models read it when they
// are built (at each reset); the renderer's settings follow it at once (applyQuality).
const quality = () => document.documentElement.dataset.graphics || graphics();
// how the animals are drawn ("Look and feel": Animal style): "cartoon", "realistic" (natural
// animals, models-real.js) or "movie" (glossy materials, warm filmic light, like an animated film)
const artStyle = () => document.documentElement.dataset.art || "cartoon";
// realistic animals (models-real.js) for the realistic look; the others keep the round
// cartoon animals
const realModels = () => artStyle() === "realistic";
// how finely round shapes are cut: fewer triangles on slower computers
const SEGMENTS = { high: 1, medium: 0.5, low: 0.34 };
const seg = (n, least = 3) => Math.max(least, Math.round(n * (SEGMENTS[quality()] ?? 1)));

function material(color, options = {}) {
  if (quality() === "low") return new THREE.MeshLambertMaterial({ color, flatShading: true, ...options });
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...options });
}

function mesh(geometry, color, options) {
  const result = new THREE.Mesh(geometry, material(color, options));
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

// --- models -----------------------------------------------------------------------

// --- cartoon style: smooth, soft shapes and big shiny eyes ---------------------------------

// fur-like: matte with a soft sheen at the edges; `gloss` for noses and shiny bits
// (high only: medium is plain smooth plastic, low the cheapest lighting there is)
// --- realistic surfaces: fur, hide, feathers, wet skin, fuzz -----------------------------------
// While a realistic animal is built (models-real.js calls kit.setSurface), its materials get
// the surface's own fine detail: a bump map (fur's short directional hairs, hide's creases
// and pores, overlapping feathers, wet skin's soft blotches, a bee's fuzz) and a roughness
// map, drawn once on a canvas; and each part is countershaded, lighter underneath.
let surface = null;
function setSurface(type) {
  surface = type;
}

const SURFACES = {
  fur: { roughness: 0.88, spread: 0.08, bumpScale: 1.4, sheen: 0.6 },
  hide: { roughness: 0.92, spread: 0.12, bumpScale: 2.2, sheen: 0 },
  feathers: { roughness: 0.7, spread: 0.08, bumpScale: 1.2, sheen: 0.3 },
  wet: { roughness: 0.35, spread: 0.12, bumpScale: 1.6, sheen: 0, clearcoat: 0.6 },
  fuzz: { roughness: 0.85, spread: 0.06, bumpScale: 1.8, sheen: 0.7 },
};
const surfaceMaps = new Map();
function surfaceTextures(type) {
  if (surfaceMaps.has(type)) return surfaceMaps.get(type);
  const size = 256;
  let seed = type.length * 97 + 13;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const draw = (paint) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    paint(ctx);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3);
    texture.colorSpace = THREE.NoColorSpace; // data, not colour
    return texture;
  };
  const grey = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
  const bump = draw((ctx) => {
    ctx.fillStyle = grey(128);
    ctx.fillRect(0, 0, size, size);
    if (type === "fur" || type === "fuzz") {
      // short hairs, mostly lying one way (down the body), light and dark
      const count = type === "fur" ? 4200 : 6000;
      ctx.lineWidth = 1;
      for (let i = 0; i < count; i++) {
        const [x, y] = [random() * size, random() * size];
        const angle = type === "fur" ? Math.PI / 2 + (random() - 0.5) * 0.7 : random() * Math.PI * 2;
        const length = type === "fur" ? 4 + random() * 7 : 1.5 + random() * 2.5;
        ctx.strokeStyle = grey(70 + random() * 130);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
        ctx.stroke();
      }
    } else if (type === "hide") {
      // creases that wander across the skin, and pores
      for (let i = 0; i < 70; i++) {
        ctx.strokeStyle = grey(60 + random() * 30);
        ctx.lineWidth = 1 + random() * 1.5;
        ctx.beginPath();
        let [x, y] = [random() * size, random() * size];
        ctx.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          const [nx, ny] = [x + (random() - 0.5) * 60, y + (random() - 0.5) * 25];
          ctx.quadraticCurveTo(x + (random() - 0.5) * 30, y + (random() - 0.5) * 30, nx, ny);
          [x, y] = [nx, ny];
        }
        ctx.stroke();
      }
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = grey(random() < 0.5 ? 85 : 165);
        ctx.fillRect(random() * size, random() * size, 1.5, 1.5);
      }
    } else if (type === "feathers") {
      // rows of small overlapping feathers, each a rounded edge
      ctx.lineWidth = 2;
      for (let row = 0; row < size / 10 + 1; row++) {
        for (let col = 0; col < size / 12 + 1; col++) {
          const x = col * 12 + (row % 2) * 6;
          const y = row * 10;
          ctx.strokeStyle = grey(80 + random() * 40);
          ctx.beginPath();
          ctx.arc(x, y, 7, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        }
      }
    } else if (type === "wet") {
      // soft blotches and small raised bumps (papillae)
      for (let i = 0; i < 260; i++) {
        const [x, y, r] = [random() * size, random() * size, 4 + random() * 14];
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, grey(random() < 0.5 ? 175 : 85));
        g.addColorStop(1, "rgba(128,128,128,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
  });
  const spec = SURFACES[type];
  const rough = draw((ctx) => {
    ctx.fillStyle = grey(spec.roughness * 255);
    ctx.fillRect(0, 0, size, size);
    // damp and dry patches: the roughness varies a little across the body
    for (let i = 0; i < 120; i++) {
      const [x, y, r] = [random() * size, random() * size, 8 + random() * 24];
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, grey(Math.min(255, Math.max(0, (spec.roughness + (random() - 0.5) * 2 * spec.spread) * 255))));
      g.addColorStop(1, `rgba(${(spec.roughness * 255) | 0},${(spec.roughness * 255) | 0},${(spec.roughness * 255) | 0},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  const maps = { bump, rough };
  surfaceMaps.set(type, maps);
  return maps;
}

function surfaceMaterial(color, gloss, options, level) {
  const { sheen, sheenColor, sheenRoughness, clearcoat, iridescence, roughness, ...plain } = options;
  if (level === "low") return new THREE.MeshLambertMaterial({ color, ...plain });
  if (gloss || plain.transparent) {
    // eyes, noses, hooves, horns and see-through wings: smooth, no fur on them
    const material = level === "medium" ? new THREE.MeshStandardMaterial({ color, roughness: 0.28, ...plain }) : new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 0.5, ...plain });
    material.userData.plain = true;
    return material;
  }
  const spec = SURFACES[surface];
  const { bump, rough } = surfaceTextures(surface);
  const base = { color, roughness: 1, roughnessMap: rough, bumpMap: bump, bumpScale: spec.bumpScale, ...plain };
  if (level === "medium") return new THREE.MeshStandardMaterial(base);
  return new THREE.MeshPhysicalMaterial({
    ...base,
    sheen: spec.sheen,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.3),
    clearcoat: spec.clearcoat ?? 0,
    clearcoatRoughness: 0.4,
  });
}

// countershading: a part a little darker on top and lighter underneath, as animals are
// (vertex colours that tint the material's colour)
function shadeMesh(object) {
  if (!surface || !object?.isMesh || object.material?.userData.plain || object.material?.isMeshLambertMaterial) return object;
  const geometry = object.geometry;
  const normals = geometry.attributes.normal;
  if (!normals || geometry.attributes.color) return object;
  const colors = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i++) {
    const up = normals.getY(i);
    const tint = up > 0 ? 1 - up * 0.1 : 1 + -up * 0.12; // darker back, lighter belly
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = Math.min(tint, 1.12);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  object.material.vertexColors = true;
  object.material.needsUpdate = true;
  return object;
}

function soft(color, { gloss = false, ...options } = {}) {
  const level = quality();
  const art = artStyle();
  if (art === "realistic" && surface) return surfaceMaterial(color, gloss, options, level);
  if (art === "realistic") {
    // fur and skin: matte, with a soft sheen of light along the edges on high detail;
    // noses, hooves and eyes stay a little glossy
    const { sheen, sheenColor, sheenRoughness, clearcoat, iridescence, roughness, ...plain } = options;
    if (level === "low") return new THREE.MeshLambertMaterial({ color, ...plain });
    if (level === "medium") return new THREE.MeshStandardMaterial({ color, roughness: roughness ?? (gloss ? 0.3 : 0.9), ...plain });
    return new THREE.MeshPhysicalMaterial({
      color,
      roughness: gloss ? 0.28 : 0.88,
      sheen: gloss ? 0 : 0.45,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35),
      clearcoat: gloss ? 0.6 : 0,
      ...options,
    });
  }
  if (art === "movie" && level === "medium") {
    // the movie look on medium detail: smooth and glossy, with a warm glow from inside, as
    // if light shone softly through the fur (cheaper than the high detail's velvet)
    const { sheen, sheenColor, sheenRoughness, clearcoat, iridescence, roughness, ...plain } = options;
    return new THREE.MeshStandardMaterial({
      color,
      roughness: gloss ? 0.18 : 0.42,
      emissive: new THREE.Color(color).multiplyScalar(0.08),
      ...plain,
    });
  }
  if (art === "movie" && level === "high") {
    // velvety fur that catches the light at the edges, a light varnish, rounder highlights
    return new THREE.MeshPhysicalMaterial({
      color,
      roughness: gloss ? 0.18 : 0.5,
      sheen: gloss ? 0 : 1,
      sheenRoughness: 0.35,
      sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xfff4e0), 0.6),
      clearcoat: gloss ? 1 : 0.25,
      clearcoatRoughness: 0.35,
      ...options,
    });
  }
  if (level !== "high") {
    // options only the high detail's material has (sheen, clearcoat, a pearl's shimmer)
    const { sheen, sheenColor, sheenRoughness, clearcoat, iridescence, roughness, ...plain } = options;
    if (level === "low") return new THREE.MeshLambertMaterial({ color, ...plain });
    return new THREE.MeshStandardMaterial({ color, roughness: roughness ?? (gloss ? 0.3 : 0.75), ...plain });
  }
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: gloss ? 0.25 : 0.7,
    sheen: gloss ? 0 : 0.8,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5),
    clearcoat: gloss ? 1 : 0,
    ...options,
  });
}

function blob(radius, color, options, [across, down] = [32, 24]) {
  const result = new THREE.Mesh(new THREE.SphereGeometry(radius, seg(across, 8), seg(down, 6)), soft(color, options));
  result.castShadow = quality() === "high" || radius >= 0.06; // tiny parts' shadows are hardly seen
  result.receiveShadow = true;
  return shadeMesh(result);
}

// white eyeball, coloured iris, pupil and a white glint; scaled flat in y to blink
function cuteEye(radius, iris = 0x5d3a1a) {
  const eye = new THREE.Group();
  const ball = blob(radius, 0xffffff, { gloss: true });
  const ring = blob(radius * 0.68, iris, { gloss: true }, [24, 16]);
  ring.position.z = radius * 0.42;
  const pupil = blob(radius * 0.4, 0x111111, { gloss: true }, [16, 12]);
  pupil.position.z = radius * 0.72;
  const glint = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.2, seg(12, 6), seg(8, 4)), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  glint.position.set(radius * 0.3, radius * 0.32, radius * 0.92);
  const small = glint.clone();
  small.scale.setScalar(0.5);
  small.position.set(-radius * 0.28, -radius * 0.3, radius * 0.95);
  eye.add(ball, ring, pupil, glint, small);
  return eye;
}

function cheek(x, y, z) {
  const spot = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, seg(16, 6), seg(12, 4)),
    new THREE.MeshBasicMaterial({ color: 0xff8a9a, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  spot.scale.set(1.3, 0.8, 0.3);
  spot.position.set(x, y, z);
  spot.lookAt(x * 3, y, z * 3);
  return spot;
}

// a chubby cartoon monkey: big head, big eyes, short limbs, a curly tail
function makeMonkey() {
  const monkey = new THREE.Group();
  const fur = 0x9a6234;
  const face = 0xf2d3b0;

  const body = blob(0.19, fur);
  body.scale.set(1, 1.12, 0.92);
  body.position.y = 0.25;
  const belly = blob(0.14, face);
  belly.scale.set(1, 1.15, 0.6);
  belly.position.set(0, 0.23, 0.1);
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.14, seg(8, 2), seg(16, 6)), soft(fur));
    arm.castShadow = true;
    arm.position.set(side * 0.19, 0.24, 0.04);
    arm.rotation.z = side * 0.35;
    arm.rotation.x = -0.25;
    const hand = blob(0.05, face);
    hand.position.y = -0.11;
    arm.add(hand);
    return arm;
  });
  const feet = [-0.09, 0.09].map((x) => {
    const foot = blob(0.065, face);
    foot.scale.set(1, 0.6, 1.4);
    foot.position.set(x, 0.04, 0.07);
    return foot;
  });
  const curl = new THREE.CatmullRomCurve3([
    [0, 0.18, -0.15], [0, 0.2, -0.3], [0, 0.35, -0.4], [0, 0.5, -0.34], [0, 0.52, -0.24], [0, 0.44, -0.2], [0, 0.4, -0.27],
  ].map((point) => new THREE.Vector3(...point)));
  const tail = new THREE.Mesh(new THREE.TubeGeometry(curl, seg(40, 12), 0.028, seg(10, 5)), soft(fur));
  tail.castShadow = true;

  // the head is about as big as the body, which is what makes it read as "cute"
  const head = blob(0.24, fur);
  head.scale.set(1.05, 0.95, 0.95);
  const mask = blob(0.19, face); // heart-ish face: two cheeks around the eyes, plus the muzzle
  mask.scale.set(1.15, 0.8, 0.55);
  mask.position.set(0, 0.01, 0.13);
  const muzzle = blob(0.12, face);
  muzzle.scale.set(1.2, 0.8, 0.75);
  muzzle.position.set(0, -0.08, 0.17);
  const nose = blob(0.028, 0x4a2c17, { gloss: true }, [16, 12]);
  nose.scale.set(1.5, 0.8, 0.8);
  nose.position.set(0, -0.04, 0.26);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, seg(8, 3), seg(20, 6), Math.PI * 0.8), soft(0x4a2c17));
  smile.rotation.z = Math.PI + Math.PI * 0.1;
  smile.position.set(0, -0.08, 0.255);
  const eyes = [-0.09, 0.09].map((x) => {
    const eye = cuteEye(0.072);
    eye.position.set(x, 0.045, 0.185);
    eye.rotation.y = x * 1.6; // look slightly outward, following the curve of the face
    return eye;
  });
  const brows = [-1, 1].map((side) => {
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.04, seg(4, 1), seg(8, 4)), soft(0x5d3a1a));
    brow.rotation.z = Math.PI / 2 + side * 0.25;
    brow.position.set(side * 0.085, 0.13, 0.205);
    return brow;
  });
  const ears = [-1, 1].map((side) => {
    const ear = blob(0.085, fur);
    ear.scale.set(0.5, 1, 1);
    ear.position.set(side * 0.25, 0.03, 0);
    const inner = blob(0.06, 0xf5b8a0);
    inner.scale.set(0.5, 1, 1);
    inner.position.x = side * 0.02;
    ear.add(inner);
    return ear;
  });
  const tuft = blob(0.05, fur);
  tuft.scale.set(0.6, 1.2, 0.6);
  tuft.position.set(0.02, 0.24, 0.02);
  tuft.rotation.z = -0.4;

  const headGroup = new THREE.Group(); // pivots at the neck, for nods and head tilts
  headGroup.position.y = 0.6;
  headGroup.add(head, mask, muzzle, nose, smile, ...eyes, ...brows, ...ears, tuft, cheek(-0.15, -0.06, 0.2), cheek(0.15, -0.06, 0.2));
  monkey.add(body, belly, ...arms, ...feet, tail, headGroup);
  monkey.userData.head = headGroup;
  monkey.userData.eyes = eyes;
  monkey.userData.body = body;
  monkey.rotation.order = "YXZ"; // turn first, so bending forward follows the facing
  return monkey;
}

// idle life for cartoon animals: blink every few seconds, breathe a little, and the
// animal's own touch (a bee's wings flap, an octopus's arms wiggle, a fox's tail sways)
// The animal's own life while it waits (motion.js idleMotion): breathing, curious head
// tilts and glances (only when `still`: no animation is moving the head), tail flicks and
// blinks, each on its own rhythm and quicker or slower by the animal's archetype. An
// animation adds its own tail swing on top through tail.userData.extra.
const STILL_MOTION = motionOf("");
function idleLife(animal, t, still = true) {
  const { eyes, body, wings, wiggle, tail, float, head } = animal.userData;
  const motion = animal.userData.motion || STILL_MOTION;
  const idle = idleMotion(t, motion, animal.userData.seed || 0);
  if (eyes && animal.userData.happy) {
    for (const eye of eyes) eye.scale.y = 0.45; // smiling eyes, squeezed into happy crescents
  } else if (eyes) {
    const shut = blinkAmount(animal, t, motion);
    for (const eye of eyes) eye.scale.y = 1 - shut * 0.88; // down to 0.12
  }
  if (body) {
    const base = (body.userData.base ??= body.scale.clone());
    const breath = idle.breath;
    body.scale.set(base.x * (1 - breath * 0.5), base.y * (1 + breath), base.z * (1 - breath * 0.5));
  }
  if (head && still) {
    head.rotation.z = idle.headTilt;
    head.rotation.y = idle.headTurn;
  }
  for (const wing of wings || []) wing.rotation.z = wing.userData.side * Math.sin(t * 28) * 0.45;
  (wiggle || []).forEach((arm, i) => (arm.rotation.z = Math.sin(t * 2.5 * motion.idleFreqMultiplier + i) * 0.08));
  if (tail) tail.rotation.y = idle.tail + (tail.userData.extra || 0);
  if (animal.userData.rig) idlePose(animal, t, idle, still); // a realistic animal's skeleton (gait.js)
  if (float) float.position.y = 0.08 + Math.sin(t * 2 + animal.id) * 0.04; // a ghost hovers
}

// The other animals share the monkey's shape idea: a body, a head group that can nod, feet.
// an animal model with how it moves (motion.js): heavy, agile, tall or small
let animalCount = 0;
function makeAnimal(kind) {
  const model = buildAnimal(kind);
  model.userData.motion = motionOf(kind);
  model.userData.seed = animalCount++ % 9; // animals side by side don't breathe in step
  return model;
}

function buildAnimal(kind) {
  const art = ART.get(kind);
  if (art) return makeCutout(art); // a painted animal (art.js)
  if (realModels()) {
    const improved = customModel(kind);
    if (improved) return improved;
    const real = makeRealAnimal(kind, realKit());
    if (real) return real;
  }
  if (kind === "penguin") return makePenguin();
  if (kind === "beaver") return makeBeaver();
  if (kind === "fox") return makeFox();
  if (kind === "octopus") return makeOctopus();
  if (kind === "bee") return makeBee();
  if (kind === "lion") return makeLion();
  if (kind === "elephant") return makeElephant();
  if (kind === "giraffe") return makeGiraffe();
  if (kind === "zebra") return makeZebra();
  if (kind === "gorilla") return makeGorilla();
  if (kind === "hyena") return makeHyena();
  if (kind === "lemur") return makeLemur();
  if (kind === "leopard") return makeLeopard();
  if (kind === "tiger") return makeTiger();
  if (kind === "gazelle") return makeGazelle();
  if (kind === "hippo") return makeHippo();
  if (kind === "rhino") return makeRhino();
  const more = makeMoreAnimal(kind, { THREE, blob, at, tube, soft, seg, limb, dome, cartoon, cuteFace, quadruped, finishQuadruped, roundEars, snout });
  if (more) return more;
  return makeMonkey();
}

// the shape helpers the realistic models are built with (models-real.js)
const realKit = () => ({ THREE, blob, limb, tube, at, soft, seg, cartoon, lumpy, setSurface, shadeMesh });

// --- realistic animals as .glb files (model-gltf.js, docs/realistic-models.md) -------------

// The realistic model of `kind` as a .glb file, to improve it in a 3D program: its skeleton
// as named nodes, its parts as meshes, and one walk cycle as an animation.
export function realisticModelFile(kind) {
  const model = makeRealAnimal(kind, realKit());
  if (!model) return null;
  nameParts(model, kind);
  const gait = gaitOf(model, motionOf(kind).archetype);
  const perSquare = model.userData.rig?.legs ? cyclesPerSquare(model, gait) : 1;
  const walk = sampleClip(model, THREE, "walk", 1, (t) => walkPose(model, t, gait, { stride: 1 / perSquare }), 24);
  const extras = { codezoo: { animal: kind, style: "realistic", rig: model.userData.rig?.type || "", version: 1 } };
  return toGLB(model, THREE, { animations: [walk], extras });
}

// Improved models (an animal folder's model.glb, art.js MODELS): read once, then each animal
// of that kind is a copy with the built-in model's skeleton put back on by bone names.
const custom = new Map(); // kind -> {url, template, rig} or {url, pending} or {url, failed}
function customModel(kind) {
  const url = MODELS.get(kind);
  if (!url) return null;
  const entry = custom.get(kind);
  if (entry?.url === url && entry.template) {
    const { model, missing } = applyRig(entry.template.clone(true), entry.rig);
    if (model) {
      model.position.set(0, 0, 0);
      model.quaternion.identity();
      model.scale.set(1, 1, 1);
      return model;
    }
    console.warn(`CodeZoo: the improved ${kind} misses bones (${missing.join(", ")}); the built-in model is drawn`);
    return null;
  }
  if (entry?.url !== url) loadCustomModel(kind, url);
  return null; // the built-in model until the file is read (codezoo-model swaps it in)
}

async function loadCustomModel(kind, url) {
  custom.set(kind, { url, pending: true });
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status}`);
    const template = await parseGLB(await response.arrayBuffer(), THREE);
    const builtIn = makeRealAnimal(kind, realKit());
    const rig = describeRig(nameParts(builtIn, kind));
    custom.set(kind, { url, template, rig });
    window.dispatchEvent(new CustomEvent("codezoo-model", { detail: kind }));
  } catch (error) {
    custom.set(kind, { url, failed: true });
    console.warn(`CodeZoo: the improved ${kind} (${url}) could not be read: ${error.message}`);
  }
}

// --- painted animals: a cardboard cut-out of the animal's painting ---------------------------

const artTextures = new Map(); // one texture per painting, shared by every cut-out of it
function artTexture(url) {
  if (!artTextures.has(url)) {
    const texture = new THREE.TextureLoader().load(url, (loaded) => {
      for (const ready of loaded.userData.waiting || []) ready(loaded.image);
      loaded.userData.waiting = [];
    });
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    artTextures.set(url, texture);
  }
  return artTextures.get(url);
}

// The painting stands on the board like a cardboard cut-out with a soft round shadow. Each
// frame its stand turns it to face the camera and flips it to the way the animal walks on
// the screen (faceCamera), so it always looks at the child. The parts the animations move
// are there too: a head (where food goes, what nods) and a body that breathes.
function makeCutout(art) {
  const animal = new THREE.Group();
  const stand = new THREE.Group(); // turns to the camera
  stand.rotation.order = "YXZ";
  const body = new THREE.Group(); // breathes (idleLife)
  const texture = artTexture(art.url);
  const picture = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.06, side: THREE.DoubleSide, toneMapped: false }),
  );
  const size = (image) => {
    const aspect = image?.width && image?.height ? image.width / image.height : 1;
    picture.scale.set(art.height * aspect * Math.sign(picture.scale.x || 1), art.height, 1);
    picture.position.y = art.height / 2;
  };
  size(texture.image);
  if (!texture.image?.width) (texture.userData.waiting ??= []).push(size);
  body.add(picture);
  const head = new THREE.Group();
  head.position.set(0, art.height * 0.78, 0.06);
  stand.add(body, head);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, seg(24, 10)),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  animal.add(shadow, stand);
  animal.rotation.order = "YXZ";
  Object.assign(animal.userData, { head, body, cutout: { stand, picture, facing: art.facing, flip: 1 } });
  return animal;
}

// turn a painted animal's cut-out to the camera and mirror it to the way it walks
function faceCamera(model, camera) {
  const cutout = model?.userData.cutout;
  if (!cutout) return;
  const at = model.getWorldPosition(new THREE.Vector3());
  const towards = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
  const ground = Math.hypot(camera.position.x - at.x, camera.position.z - at.z);
  cutout.stand.rotation.y = towards - model.rotation.y;
  cutout.stand.rotation.x = -Math.atan2(camera.position.y - at.y, ground) * 0.35; // lean back to the camera a little
  // the animal's forward against the camera's right: walking right or left on the screen
  const side = Math.sin(model.rotation.y) * Math.cos(towards) - Math.cos(model.rotation.y) * Math.sin(towards);
  if (side > 0.25) cutout.flip = cutout.facing === "left" ? -1 : 1;
  else if (side < -0.25) cutout.flip = cutout.facing === "left" ? 1 : -1;
  cutout.picture.scale.x = Math.abs(cutout.picture.scale.x) * cutout.flip;
}

function finish(animal, parts, head) {
  animal.add(...parts, head);
  animal.userData.head = head;
  animal.rotation.order = "YXZ";
  return animal;
}

// --- the other zoo animals, in the monkey's cartoon style -------------------------------

// a smooth capsule (arms, legs, antennae)
function limb(radius, length, color) {
  const result = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, seg(6, 2), seg(14, 6)), soft(color));
  result.castShadow = quality() === "high" || radius >= 0.04;
  return shadeMesh(result);
}

// big eyes, cheeks and a small smile on a head group; returns the eyes (for blinking)
function cuteFace(head, { r, y, z, spread, iris, turn = 1.4, smile = null, cheeks = true }) {
  const eyes = [-spread, spread].map((x) => {
    const eye = cuteEye(r, iris);
    eye.position.set(x, y, z);
    eye.rotation.y = x * turn;
    return eye;
  });
  head.add(...eyes);
  if (cheeks) head.add(cheek(-(spread + 0.06), y - 0.08, z - 0.01), cheek(spread + 0.06, y - 0.08, z - 0.01));
  if (smile) {
    const mouth = new THREE.Mesh(
      new THREE.TorusGeometry(smile.size ?? 0.04, 0.008, seg(8, 3), seg(20, 6), Math.PI * 0.8),
      soft(smile.color ?? 0x3a2418),
    );
    mouth.rotation.z = Math.PI * 1.1;
    mouth.position.set(0, smile.y, smile.z);
    head.add(mouth);
  }
  return eyes;
}

function cartoon(animal, parts, head, extra = {}) {
  finish(animal, parts, head);
  Object.assign(animal.userData, extra);
  return animal;
}

// a round penguin in a little red scarf
function makePenguin() {
  const penguin = new THREE.Group();
  const coat = 0x2f3e52;
  const orange = 0xff9f1c;
  const body = blob(0.22, coat);
  body.scale.set(1, 1.2, 0.95);
  body.position.y = 0.28;
  const belly = blob(0.17, 0xfdfdfd);
  belly.scale.set(0.95, 1.15, 0.6);
  belly.position.set(0, 0.25, 0.11);
  const wings = [-1, 1].map((side) => {
    const wing = blob(0.1, coat);
    wing.scale.set(0.35, 1.05, 0.7);
    wing.position.set(side * 0.21, 0.3, 0);
    wing.rotation.z = side * 0.35;
    return wing;
  });
  const feet = [-0.08, 0.08].map((x) => {
    const foot = blob(0.06, orange, { gloss: true });
    foot.scale.set(1, 0.4, 1.5);
    foot.position.set(x, 0.025, 0.09);
    return foot;
  });
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, seg(10, 4), seg(28, 8)), soft(0xe63946));
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.49;
  scarf.castShadow = true;
  const scarfEnd = limb(0.035, 0.1, 0xe63946);
  scarfEnd.position.set(0.09, 0.4, 0.12);
  scarfEnd.rotation.z = 0.3;

  const head = new THREE.Group();
  head.position.y = 0.64;
  const skull = blob(0.21, coat);
  skull.scale.set(1.05, 0.95, 0.95);
  const mask = blob(0.16, 0xfdfdfd); // white face
  mask.scale.set(1.2, 0.85, 0.6);
  mask.position.set(0, -0.02, 0.1);
  const beak = blob(0.045, orange, { gloss: true });
  beak.scale.set(1.4, 0.7, 1.2);
  beak.position.set(0, -0.06, 0.2);
  head.add(skull, mask, beak);
  const eyes = cuteFace(head, { r: 0.062, y: 0.02, z: 0.155, spread: 0.08, iris: 0x2a6fb5 });
  return cartoon(penguin, [body, belly, ...wings, ...feet, scarf, scarfEnd], head, { eyes, body });
}

// a chubby beaver with two big front teeth and a flat paddle tail
function makeBeaver() {
  const beaver = new THREE.Group();
  const fur = 0x8d5a3b;
  const light = 0xe0bd96;
  const dark = 0x5a3a28;
  const body = blob(0.21, fur);
  body.scale.set(1.05, 1.05, 1);
  body.position.y = 0.25;
  const belly = blob(0.15, light);
  belly.scale.set(1, 1.1, 0.6);
  belly.position.set(0, 0.23, 0.11);
  const tail = blob(0.13, dark);
  tail.scale.set(0.85, 0.22, 1.5);
  tail.position.set(0, 0.06, -0.3);
  tail.rotation.x = 0.25;
  const arms = [-1, 1].map((side) => {
    const arm = limb(0.04, 0.09, fur);
    arm.position.set(side * 0.17, 0.27, 0.1);
    arm.rotation.set(-0.6, 0, side * 0.3);
    return arm;
  });
  const feet = [-0.09, 0.09].map((x) => {
    const foot = blob(0.065, dark);
    foot.scale.set(1, 0.5, 1.4);
    foot.position.set(x, 0.035, 0.08);
    return foot;
  });

  const head = new THREE.Group();
  head.position.y = 0.56;
  const skull = blob(0.21, fur);
  skull.scale.set(1.05, 0.95, 0.95);
  const muzzle = blob(0.1, light);
  muzzle.scale.set(1.35, 0.85, 0.85);
  muzzle.position.set(0, -0.07, 0.16);
  const nose = blob(0.035, 0x2b1a12, { gloss: true });
  nose.scale.set(1.4, 0.9, 1);
  nose.position.set(0, -0.025, 0.245);
  const teeth = [-0.017, 0.017].map((x) => {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.015), soft(0xfffaf0, { gloss: true }));
    tooth.position.set(x, -0.13, 0.225);
    return tooth;
  });
  const ears = [-1, 1].map((side) => {
    const ear = blob(0.05, fur);
    ear.scale.set(1, 1, 0.6);
    ear.position.set(side * 0.15, 0.15, -0.02);
    const inner = blob(0.03, 0xc99a7a);
    inner.position.z = 0.02;
    ear.add(inner);
    return ear;
  });
  head.add(skull, muzzle, nose, ...teeth, ...ears);
  const eyes = cuteFace(head, { r: 0.06, y: 0.05, z: 0.165, spread: 0.08, iris: 0x4a2c17 });
  return cartoon(beaver, [body, belly, tail, ...arms, ...feet], head, { eyes, body });
}

// an orange fox: pointy ears, white cheeks, a big fluffy tail with a white tip
function makeFox() {
  const fox = new THREE.Group();
  const fur = 0xf07a26;
  const white = 0xfff3e6;
  const dark = 0x3e2a20;
  const body = blob(0.19, fur);
  body.scale.set(0.95, 1.05, 1.1);
  body.position.y = 0.25;
  const chest = blob(0.13, white);
  chest.scale.set(1, 1.15, 0.6);
  chest.position.set(0, 0.26, 0.11);
  const legs = [-0.08, 0.08].map((x) => {
    const leg = limb(0.04, 0.08, dark);
    leg.position.set(x, 0.07, 0.07);
    return leg;
  });
  const tailBase = new THREE.Group(); // sways from where the tail meets the body
  tailBase.position.set(0, 0.2, -0.17);
  tailBase.rotation.x = 0.55; // up and back, like a happy fox's
  const tail = blob(0.11, fur);
  tail.scale.set(0.85, 0.85, 1.9);
  tail.position.z = -0.16;
  const tip = blob(0.08, white);
  tip.position.z = -0.34;
  tailBase.add(tail, tip);

  const head = new THREE.Group();
  head.position.y = 0.56;
  const skull = blob(0.21, fur);
  skull.scale.set(1.1, 0.95, 1);
  const cheeks = [-1, 1].map((side) => {
    const patch = blob(0.11, white);
    patch.scale.set(1, 0.75, 0.75);
    patch.position.set(side * 0.08, -0.07, 0.11);
    return patch;
  });
  const snout = blob(0.07, white);
  snout.scale.set(1, 0.8, 1.3);
  snout.position.set(0, -0.06, 0.2);
  const nose = blob(0.026, 0x1a1a1a, { gloss: true });
  nose.position.set(0, -0.035, 0.29);
  const ears = [-1, 1].map((side) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.17, seg(16, 4)), soft(fur));
    ear.castShadow = true;
    ear.position.set(side * 0.12, 0.2, -0.01);
    ear.rotation.z = -side * 0.3;
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.11, seg(12, 4)), soft(dark));
    inner.position.set(0, -0.02, 0.03);
    ear.add(inner);
    return ear;
  });
  head.add(skull, ...cheeks, snout, nose, ...ears);
  const eyes = cuteFace(head, { r: 0.058, y: 0.035, z: 0.17, spread: 0.085, iris: 0x8a4b12, cheeks: false });
  return cartoon(fox, [body, chest, ...legs, tailBase], head, { eyes, body, tail: tailBase });
}

// a pink octopus: a round head-body and eight curly arms that wiggle
function makeOctopus() {
  const octopus = new THREE.Group();
  const skin = 0xff6f91;
  const arms = ARMS.map(([dx, dz]) => {
    const arm = new THREE.Group();
    arm.rotation.y = -Math.atan2(dz, dx);
    const path = new THREE.CatmullRomCurve3(
      [[0.05, 0.16, 0], [0.16, 0.06, 0], [0.28, 0.035, 0], [0.37, 0.08, 0], [0.35, 0.14, 0], [0.3, 0.12, 0]]
        .map((point) => new THREE.Vector3(...point)),
    );
    const tube = new THREE.Mesh(new THREE.TubeGeometry(path, seg(24, 8), 0.04, seg(10, 5)), soft(skin));
    tube.castShadow = true;
    arm.add(tube);
    return arm;
  });
  const head = new THREE.Group();
  head.position.y = 0.36;
  const dome = blob(0.26, skin);
  dome.scale.set(1, 1.1, 1);
  const spots = [[-0.12, 0.17, -0.12], [0.1, 0.21, -0.06], [0.16, 0.08, -0.17], [-0.05, 0.25, 0.05]].map(([x, y, z], i) => {
    const spot = blob(0.03 + (i % 2) * 0.012, 0xffa3b8);
    spot.scale.set(1, 1, 0.4);
    spot.position.set(x, y, z);
    spot.lookAt(x * 3, y * 3, z * 3);
    return spot;
  });
  head.add(dome, ...spots);
  const eyes = cuteFace(head, {
    r: 0.075, y: 0.01, z: 0.215, spread: 0.1, iris: 0x3b2a6e,
    smile: { y: -0.1, z: 0.25, size: 0.045, color: 0x7a1f3d },
  });
  return cartoon(octopus, arms, head, { eyes, body: dome, wiggle: arms });
}

// a fluffy striped bee with see-through wings that flap
function makeBee() {
  const bee = new THREE.Group();
  const yellow = 0xffc93c;
  const dark = 0x2b2b2b;
  const body = new THREE.Group();
  body.position.y = 0.4;
  const fuzz = blob(0.2, yellow);
  fuzz.scale.set(1, 0.95, 1.2);
  // stripes sized to the body's oval at their place along it
  const stripes = [0.0, -0.13].map((z) => {
    const across = 0.2 * Math.sqrt(1 - (z / 0.24) ** 2);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(across - 0.005, 0.045, seg(10, 4), seg(32, 8)), soft(dark));
    stripe.scale.y = 0.95;
    stripe.position.z = z;
    return stripe;
  });
  const sting = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.08, seg(12, 4)), soft(dark, { gloss: true }));
  sting.rotation.x = -Math.PI / 2;
  sting.position.z = -0.3;
  body.add(fuzz, ...stripes, sting);
  const wings = [-1, 1].map((side) => {
    const pivot = new THREE.Group(); // flaps around where the wing meets the body
    pivot.position.set(side * 0.06, 0.58, -0.04);
    const wing = blob(0.15, 0xe8f4ff, { transparent: true, opacity: 0.6, depthWrite: false });
    wing.castShadow = false;
    wing.scale.set(0.9, 0.12, 0.55);
    wing.position.x = side * 0.13;
    wing.rotation.z = side * 0.45;
    pivot.add(wing);
    pivot.userData.side = side;
    return pivot;
  });
  const feet = [-0.06, 0.06].map((x) => {
    const foot = limb(0.022, 0.06, dark);
    foot.position.set(x, 0.2, 0.03);
    return foot;
  });

  const head = new THREE.Group();
  head.position.set(0, 0.47, 0.29);
  const skull = blob(0.15, 0xffdb70);
  const antennae = [-1, 1].map((side) => {
    const stalk = limb(0.01, 0.1, dark);
    stalk.position.set(side * 0.06, 0.17, 0);
    stalk.rotation.z = -side * 0.35;
    const ball = blob(0.025, dark, { gloss: true }, [16, 12]);
    ball.position.y = 0.07;
    stalk.add(ball);
    return stalk;
  });
  head.add(skull, ...antennae);
  const eyes = cuteFace(head, {
    r: 0.055, y: 0.02, z: 0.115, spread: 0.065, iris: 0x4a2c17,
    smile: { y: -0.065, z: 0.14, size: 0.03 },
  });
  return cartoon(bee, [body, ...wings, ...feet], head, { eyes, body: fuzz, wings });
}

// --- the savanna animals: four legs, a body along the facing, the head in front -----------

// four short legs under a body that is `length` long; returns the legs
function fourLegs(color, { spread = 0.1, length = 0.13, height = 0.16, radius = 0.045, hoof = null } = {}) {
  return [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, end]) => {
    const leg = at(limb(radius, height, color), side * spread, height / 2 + radius, end * length);
    if (hoof !== null) leg.add(at(blob(radius * 1.1, hoof, { gloss: true }, [12, 8]), 0, -height / 2 - radius * 0.4, 0.01));
    return leg;
  });
}

// a tail that sways from where it meets the body, with a tuft at the end
function tuftedTail(color, tuft, z, y = 0.33) {
  const base = at(new THREE.Group(), 0, y, z);
  base.add(tube([[0, 0, 0], [0, -0.05, -0.08], [0, -0.14, -0.12]], 0.018, color));
  base.add(at(blob(0.04, tuft), 0, -0.17, -0.12));
  base.rotation.x = 0.3;
  return base;
}

// a golden lion cub with a big round mane
function makeLion() {
  const lion = new THREE.Group();
  const fur = 0xe6b04a;
  const light = 0xf8dfa6;
  const mane = 0xb8642a;
  const body = at(blob(0.2, fur), 0, 0.33, -0.03);
  body.scale.set(0.95, 0.9, 1.3);
  const belly = at(blob(0.14, light), 0, 0.29, 0.07);
  belly.scale.set(0.95, 0.85, 1);
  const legs = fourLegs(fur, { spread: 0.1, length: 0.13, height: 0.14 });
  const tail = tuftedTail(fur, mane, -0.27);

  const head = new THREE.Group();
  head.position.set(0, 0.6, 0.2);
  const ruff = []; // the mane: a ring of soft balls around the face
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    ruff.push(at(blob(0.1, i % 2 ? mane : 0xc9732f), Math.cos(angle) * 0.2, Math.sin(angle) * 0.2, -0.04));
  }
  const back = at(blob(0.22, mane), 0, 0, -0.08);
  back.scale.set(1, 1, 0.6);
  const skull = blob(0.19, fur);
  skull.scale.set(1.05, 0.95, 0.95);
  const muzzle = at(blob(0.09, light), 0, -0.07, 0.15);
  muzzle.scale.set(1.35, 0.8, 0.8);
  const nose = at(blob(0.03, 0x6d3b26, { gloss: true }), 0, -0.03, 0.23);
  nose.scale.set(1.4, 0.9, 1);
  const ears = [-1, 1].map((side) => {
    const ear = at(blob(0.05, fur), side * 0.15, 0.15, 0.02);
    ear.scale.set(1, 1, 0.5);
    ear.add(at(blob(0.03, 0xf5b8a0), 0, 0, 0.02));
    return ear;
  });
  head.add(back, ...ruff, skull, muzzle, nose, ...ears);
  const eyes = cuteFace(head, {
    r: 0.058, y: 0.04, z: 0.155, spread: 0.075, iris: 0x8a5a12,
    smile: { y: -0.12, z: 0.2, size: 0.03 },
  });
  return cartoon(lion, [body, belly, ...legs, tail], head, { eyes, body, tail });
}

// a round grey elephant: big floppy ears, a curled trunk and two little tusks
function makeElephant() {
  const elephant = new THREE.Group();
  const skin = 0x9aa5b1;
  const dark = 0x7b8794;
  const body = at(blob(0.25, skin), 0, 0.38, -0.04);
  body.scale.set(1, 0.9, 1.2);
  const legs = fourLegs(skin, { spread: 0.13, length: 0.14, height: 0.17, radius: 0.065, hoof: 0xe8e2d6 });
  const tail = tuftedTail(skin, dark, -0.33, 0.4);

  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.24);
  const skull = blob(0.2, skin);
  skull.scale.set(1.05, 1, 0.95);
  const ears = [-1, 1].map((side) => {
    const ear = at(blob(0.17, skin), side * 0.21, 0.0, -0.05);
    ear.scale.set(0.9, 1.1, 0.22);
    ear.rotation.y = side * 0.5;
    const inner = at(blob(0.12, 0xf4b6c2), 0, -0.01, 0.04);
    inner.scale.set(1, 1, 0.5);
    ear.add(inner);
    return ear;
  });
  const trunk = tube([[0, -0.04, 0.17], [0, -0.14, 0.24], [0, -0.27, 0.27], [0, -0.36, 0.33], [0, -0.33, 0.39]], 0.045, skin);
  const tip = at(blob(0.048, dark), 0, -0.33, 0.4);
  const tusks = [-1, 1].map((side) => {
    const tusk = at(new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.1, seg(10, 4)), soft(0xfffaf0, { gloss: true })), side * 0.07, -0.13, 0.2);
    tusk.rotation.x = 2.1;
    tusk.castShadow = true;
    return tusk;
  });
  head.add(skull, ...ears, trunk, tip, ...tusks);
  const eyes = cuteFace(head, { r: 0.055, y: 0.05, z: 0.16, spread: 0.085, iris: 0x3b2a1a });
  return cartoon(elephant, [body, ...legs, tail], head, { eyes, body, tail, wiggle: [trunk, tip] });
}

// a spotted giraffe with long legs, a long neck and two little horns
function makeGiraffe() {
  const giraffe = new THREE.Group();
  const coat = 0xf2c14e;
  const spot = 0xa0582a;
  const body = at(blob(0.17, coat), 0, 0.5, -0.04);
  body.scale.set(0.9, 0.85, 1.3);
  const spots = [[0.12, 0.55, 0.05], [-0.13, 0.5, -0.05], [0.1, 0.45, -0.15], [-0.08, 0.6, 0.1], [0, 0.63, -0.12], [-0.12, 0.42, 0.1]]
    .map(([x, y, z]) => {
      const patch = at(blob(0.04, spot, {}, [12, 8]), x, y, z);
      patch.scale.set(1, 1, 0.35);
      patch.lookAt(x * 4, y, z * 4 - 0.15);
      return patch;
    });
  const legs = fourLegs(coat, { spread: 0.08, length: 0.12, height: 0.34, radius: 0.035, hoof: 0x5d3a1a });
  const neck = tube([[0, 0.55, 0.1], [0, 0.8, 0.17], [0, 1.02, 0.2]], 0.06, coat);
  const neckSpots = [[0.05, 0.72, 0.17], [-0.05, 0.86, 0.18], [0.04, 0.96, 0.21]].map(([x, y, z]) => {
    const patch = at(blob(0.03, spot, {}, [10, 6]), x, y, z);
    patch.scale.set(1, 1, 0.4);
    patch.lookAt(x * 6, y, z + 1);
    return patch;
  });
  const tail = tuftedTail(coat, spot, -0.25, 0.52);

  const head = new THREE.Group();
  head.position.set(0, 1.1, 0.24);
  const skull = blob(0.14, coat);
  skull.scale.set(1, 0.95, 1.05);
  const muzzle = at(blob(0.08, 0xf8dca0), 0, -0.06, 0.1);
  muzzle.scale.set(1.15, 0.85, 1);
  const horns = [-1, 1].map((side) => {
    const horn = at(limb(0.016, 0.07, coat), side * 0.05, 0.15, -0.02);
    horn.add(at(blob(0.026, spot, {}, [12, 8]), 0, 0.055, 0));
    return horn;
  });
  const ears = [-1, 1].map((side) => {
    const ear = at(blob(0.04, coat), side * 0.13, 0.07, -0.02);
    ear.scale.set(1.5, 0.6, 0.6);
    return ear;
  });
  head.add(skull, muzzle, ...horns, ...ears);
  const eyes = cuteFace(head, { r: 0.045, y: 0.03, z: 0.11, spread: 0.065, iris: 0x4a2c17, smile: { y: -0.08, z: 0.17, size: 0.025 } });
  const result = cartoon(giraffe, [body, ...spots, ...legs, neck, ...neckSpots, tail], head, { eyes, body, tail });
  result.userData.tall = 0.45; // the speech bubble goes higher
  return result;
}

// a zebra foal: white with black stripes, a short spiky mane
function makeZebra() {
  const zebra = new THREE.Group();
  const white = 0xfafafa;
  const black = 0x262626;
  const body = new THREE.Group();
  body.position.set(0, 0.4, -0.04);
  const barrel = blob(0.18, white);
  barrel.scale.set(0.9, 0.9, 1.35);
  // stripes: dark rings around the barrel, sized to its oval where they sit
  const stripes = [-0.15, -0.05, 0.05, 0.15].map((z) => {
    const across = 0.165 * Math.sqrt(Math.max(0.1, 1 - (z / 0.243) ** 2));
    return at(new THREE.Mesh(new THREE.TorusGeometry(across, 0.02, seg(8, 4), seg(28, 8)), soft(black)), 0, 0, z);
  });
  body.add(barrel, ...stripes);
  const legs = fourLegs(white, { spread: 0.09, length: 0.13, height: 0.22, radius: 0.04, hoof: black });
  const tail = tuftedTail(white, black, -0.27, 0.43);

  const head = new THREE.Group();
  head.position.set(0, 0.66, 0.2);
  const skull = blob(0.16, white);
  skull.scale.set(0.95, 1, 1.05);
  const muzzle = at(blob(0.09, 0x3a3a3a, { gloss: true }), 0, -0.08, 0.13);
  muzzle.scale.set(1.1, 0.8, 1);
  const headStripes = [0.08, 0.13].map((y) => {
    const band = at(new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.014, seg(6, 3), seg(20, 6), Math.PI), soft(black)), 0, y, -0.02);
    band.rotation.y = Math.PI / 2;
    return band;
  });
  const mane = [];
  for (let i = 0; i < 5; i++) {
    mane.push(at(blob(0.035, i % 2 ? black : white), 0, 0.15 - i * 0.04, -0.12 - i * 0.03));
  }
  const ears = [-1, 1].map((side) => {
    const ear = at(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, seg(12, 4)), soft(white)), side * 0.09, 0.16, -0.02);
    ear.rotation.z = -side * 0.35;
    ear.castShadow = true;
    ear.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.04, seg(8, 3)), soft(black)), 0, 0.045, 0));
    return ear;
  });
  head.add(skull, muzzle, ...headStripes, ...mane, ...ears);
  const eyes = cuteFace(head, { r: 0.05, y: 0.03, z: 0.12, spread: 0.075, iris: 0x3b2a1a });
  return cartoon(zebra, [body, ...legs, tail], head, { eyes, body: barrel, tail });
}

// A four-legged cartoon cub, shared by the second savanna batch: a body along the facing,
// legs, a tail and a head group in front. `marks` adds spots or stripes on the body.
function quadruped({
  fur, light = fur, size = 0.19, stretch = 1.3, legHeight = 0.16, legRadius = 0.045, hoof = null,
  headSize = 0.17, headY = 0.58, headZ = 0.22, tuft = null, marks = null, iris = 0x4a2c17,
}) {
  const animal = new THREE.Group();
  const bodyY = legHeight + legRadius + size * 0.75;
  const body = at(blob(size, fur), 0, bodyY, -0.03);
  body.scale.set(0.95, 0.9, stretch);
  const belly = at(blob(size * 0.72, light), 0, bodyY - size * 0.15, 0.04);
  belly.scale.set(0.95, 0.85, stretch * 0.75);
  const legs = fourLegs(fur, { spread: size * 0.55, length: size * 0.7, height: legHeight, radius: legRadius, hoof });
  const parts = [body, belly, ...legs];
  if (marks === "spots" || marks === "rosettes") {
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4;
      const along = -0.18 + (i % 5) * 0.08;
      const [x, y] = [Math.cos(angle) * size * 0.92, Math.sin(angle) * size * 0.75];
      if (y < -size * 0.4) continue;
      const spot = at(blob(0.03, marks === "rosettes" ? 0x4a3420 : 0x5d4630, {}, [10, 6]), x, bodyY + y, along);
      spot.scale.set(1, 1, 0.35);
      spot.lookAt(x * 4, bodyY + y * 4, along);
      parts.push(spot);
    }
  }
  if (marks === "stripes") {
    for (const z of [-0.16, -0.08, 0, 0.08, 0.15]) {
      const across = size * 0.92 * Math.sqrt(Math.max(0.15, 1 - (z / (size * stretch)) ** 2));
      const stripe = at(new THREE.Mesh(new THREE.TorusGeometry(across, 0.016, seg(8, 3), seg(24, 6), Math.PI * 1.1), soft(0x1f1a17)), 0, bodyY, z - 0.03);
      stripe.rotation.z = -0.05 * Math.PI;
      parts.push(stripe);
    }
  }
  const tail = tuftedTail(fur, tuft ?? fur, -size * stretch - 0.02, bodyY + 0.02);
  parts.push(tail);
  const head = new THREE.Group();
  head.position.set(0, headY, headZ);
  const skull = blob(headSize, fur);
  skull.scale.set(1.05, 0.95, 1);
  head.add(skull);
  return { animal, parts, head, body, tail, headSize, iris };
}

function finishQuadruped({ animal, parts, head, body, tail, headSize, iris }, face = {}) {
  const eyes = cuteFace(head, { r: headSize * 0.3, y: headSize * 0.2, z: headSize * 0.82, spread: headSize * 0.42, iris, ...face });
  return cartoon(animal, parts, head, { eyes, body, tail });
}

function roundEars(head, color, inner, { x, y, r = 0.05 }) {
  for (const side of [-1, 1]) {
    const ear = at(blob(r, color), side * x, y, -0.01);
    ear.scale.set(1, 1, 0.5);
    ear.add(at(blob(r * 0.6, inner), 0, 0, r * 0.4));
    head.add(ear);
  }
}

function snout(head, color, { y = -0.05, z = 0.14, r = 0.08, wide = 1.3, nose = 0x2b1a12 } = {}) {
  const muzzle = at(blob(r, color), 0, y, z);
  muzzle.scale.set(wide, 0.8, 0.9);
  const tip = at(blob(r * 0.35, nose, { gloss: true }), 0, y + r * 0.35, z + r * 0.85);
  tip.scale.set(1.4, 0.9, 1);
  head.add(muzzle, tip);
}

// a big gentle gorilla baby: dark fur, a grey face, long arms that reach the ground
function makeGorilla() {
  const gorilla = new THREE.Group();
  const fur = 0x3b3b3f;
  const face = 0x6d6a6a;
  const body = at(blob(0.24, fur), 0, 0.33, 0);
  body.scale.set(1.05, 1.05, 0.95);
  const chest = at(blob(0.16, 0x58565a), 0, 0.32, 0.1);
  chest.scale.set(1.1, 1, 0.55);
  const arms = [-1, 1].map((side) => {
    const arm = at(limb(0.07, 0.24, fur), side * 0.26, 0.24, 0.08);
    arm.rotation.z = side * 0.15;
    arm.add(at(blob(0.075, face), 0, -0.17, 0.02));
    return arm;
  });
  const feet = [-0.1, 0.1].map((x) => {
    const foot = at(blob(0.08, face), x, 0.04, 0.06);
    foot.scale.set(1, 0.5, 1.3);
    return foot;
  });
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0.06);
  const skull = blob(0.2, fur);
  skull.scale.set(1, 1.05, 0.95);
  const mask = at(blob(0.15, face), 0, -0.02, 0.1);
  mask.scale.set(1.15, 0.95, 0.6);
  const brow = at(blob(0.12, fur), 0, 0.08, 0.12);
  brow.scale.set(1.3, 0.35, 0.6);
  head.add(skull, mask, brow);
  snout(head, face, { y: -0.08, z: 0.15, r: 0.08, nose: 0x2a2a2a });
  roundEars(head, fur, face, { x: 0.19, y: 0.02, r: 0.045 });
  const eyes = cuteFace(head, { r: 0.05, y: 0.02, z: 0.17, spread: 0.07, iris: 0x4a2c17, cheeks: false });
  return cartoon(gorilla, [body, chest, ...arms, ...feet], head, { eyes, body });
}

// a spotted hyena pup with round ears and a dark muzzle
function makeHyena() {
  const parts = quadruped({ fur: 0xc9a46c, light: 0xe0c79a, marks: "spots", tuft: 0x4a3420, headY: 0.56, headSize: 0.16, iris: 0x6b4a12 });
  parts.body.rotation.x = 0.12; // the back slopes down to the tail
  roundEars(parts.head, 0xc9a46c, 0x8a6a4a, { x: 0.12, y: 0.15, r: 0.055 });
  snout(parts.head, 0x4a3a2a, { y: -0.05, z: 0.13, r: 0.075, nose: 0x1a1a1a });
  return finishQuadruped(parts);
}

// a ring-tailed lemur: grey fur, a white face with dark eye patches, big amber eyes and a
// long striped tail held up high
function makeLemur() {
  const lemur = new THREE.Group();
  const fur = 0x9e9e9e;
  const body = at(blob(0.18, fur), 0, 0.27, 0);
  body.scale.set(0.95, 1.1, 0.95);
  const belly = at(blob(0.13, 0xeeeeee), 0, 0.25, 0.09);
  belly.scale.set(1, 1.1, 0.6);
  const feet = [-0.08, 0.08].map((x) => {
    const foot = at(blob(0.055, 0x3a3a3a), x, 0.04, 0.07);
    foot.scale.set(1, 0.5, 1.3);
    return foot;
  });
  const tail = at(new THREE.Group(), 0, 0.2, -0.15);
  const curve = [[0, 0, 0], [0, 0.1, -0.15], [0, 0.35, -0.22], [0, 0.6, -0.15], [0, 0.72, 0]];
  const path = new THREE.CatmullRomCurve3(curve.map((p) => new THREE.Vector3(...p)));
  for (let i = 0; i < 12; i++) {
    const ring = at(blob(0.045, i % 2 ? 0x1f1f1f : 0xf5f5f5, {}, [12, 8]), ...path.getPoint(i / 11).toArray());
    tail.add(ring);
  }
  const head = new THREE.Group();
  head.position.y = 0.55;
  const skull = blob(0.16, fur);
  const mask = at(blob(0.13, 0xfafafa), 0, -0.01, 0.07);
  mask.scale.set(1.15, 1, 0.7);
  const patches = [-1, 1].map((side) => {
    const patch = at(blob(0.055, 0x2a2a2a), side * 0.06, 0.02, 0.13);
    patch.scale.set(1, 1.1, 0.5);
    return patch;
  });
  head.add(skull, mask, ...patches);
  snout(head, 0x2a2a2a, { y: -0.05, z: 0.13, r: 0.045, wide: 1, nose: 0x111111 });
  roundEars(head, fur, 0xdddddd, { x: 0.13, y: 0.11, r: 0.04 });
  const eyes = cuteFace(head, { r: 0.05, y: 0.02, z: 0.15, spread: 0.06, iris: 0xffa000, cheeks: false });
  return cartoon(lemur, [body, belly, ...feet, tail], head, { eyes, body, tail });
}

function makeLeopard() {
  const parts = quadruped({ fur: 0xf0c060, light: 0xfbe8c0, marks: "rosettes", tuft: 0x4a3420, headSize: 0.16, iris: 0x7a8a2a });
  roundEars(parts.head, 0xf0c060, 0xf5b8a0, { x: 0.12, y: 0.13, r: 0.045 });
  snout(parts.head, 0xfbe8c0, { r: 0.07, nose: 0xd9787f });
  return finishQuadruped(parts, { smile: { y: -0.1, z: 0.17, size: 0.025 } });
}

function makeTiger() {
  const parts = quadruped({ fur: 0xf28c28, light: 0xfff3e0, marks: "stripes", tuft: 0x1f1a17, size: 0.2, headSize: 0.18, iris: 0x8a6a12 });
  for (const side of [-1, 1]) {
    const stripe = at(blob(0.04, 0x1f1a17), side * 0.13, 0.08, 0.05);
    stripe.scale.set(0.3, 1.2, 0.5);
    parts.head.add(stripe);
  }
  roundEars(parts.head, 0xf28c28, 0xfff3e0, { x: 0.13, y: 0.14, r: 0.05 });
  snout(parts.head, 0xfff3e0, { r: 0.085, nose: 0xd9787f });
  return finishQuadruped(parts, { smile: { y: -0.11, z: 0.19, size: 0.028 } });
}

// a slim gazelle fawn: long thin legs, a white belly, big ears and curved horns
function makeGazelle() {
  const parts = quadruped({
    fur: 0xd9925a, light: 0xfaf3e8, size: 0.15, stretch: 1.4, legHeight: 0.3, legRadius: 0.025,
    hoof: 0x3a2a1a, headSize: 0.12, headY: 0.82, headZ: 0.24, tuft: 0x3a2a1a,
  });
  parts.parts.push(tube([[0, 0.55, 0.1], [0, 0.68, 0.18], [0, 0.78, 0.22]], 0.04, 0xd9925a)); // the neck
  for (const side of [-1, 1]) {
    const horn = tube([[side * 0.04, 0.08, -0.02], [side * 0.05, 0.2, -0.06], [side * 0.04, 0.3, -0.03]], 0.014, 0x4a3a2a);
    const ear = at(blob(0.045, 0xd9925a), side * 0.11, 0.06, -0.02);
    ear.scale.set(1.6, 0.6, 0.5);
    ear.rotation.z = side * 0.3;
    parts.head.add(horn, ear);
  }
  snout(parts.head, 0xfaf3e8, { y: -0.04, z: 0.1, r: 0.06, wide: 1, nose: 0x222222 });
  const result = finishQuadruped(parts);
  result.userData.tall = 0.2;
  return result;
}

// a round hippo calf: a big barrel body, a wide muzzle, tiny ears
function makeHippo() {
  const parts = quadruped({
    fur: 0x9c8aa8, light: 0xd8b8c8, size: 0.25, stretch: 1.2, legHeight: 0.08, legRadius: 0.06,
    headSize: 0.17, headY: 0.48, headZ: 0.28, iris: 0x3b2a1a,
  });
  snout(parts.head, 0xb79fb8, { y: -0.04, z: 0.13, r: 0.12, wide: 1.4, nose: 0x6a5a70 });
  roundEars(parts.head, 0x9c8aa8, 0xd8a0b0, { x: 0.1, y: 0.15, r: 0.03 });
  return finishQuadruped(parts, { y: 0.08 });
}

// a little rhino: grey, a big horn and a small one on the nose
function makeRhino() {
  const parts = quadruped({
    fur: 0xa39e97, light: 0xbcb6ad, size: 0.23, stretch: 1.3, legHeight: 0.12, legRadius: 0.06,
    hoof: 0x6a655e, headSize: 0.17, headY: 0.5, headZ: 0.28, iris: 0x3b2a1a,
  });
  snout(parts.head, 0xbcb6ad, { y: -0.06, z: 0.12, r: 0.1, wide: 1.2, nose: 0x6a655e });
  const big = at(new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, seg(12, 4)), soft(0xe8e0d0, { gloss: true })), 0, 0.06, 0.22);
  big.rotation.x = 0.35;
  const small = at(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, seg(10, 4)), soft(0xe8e0d0, { gloss: true })), 0, 0.09, 0.13);
  for (const horn of [big, small]) horn.castShadow = true;
  parts.head.add(big, small);
  for (const side of [-1, 1]) {
    const ear = at(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, seg(10, 4)), soft(0xa39e97)), side * 0.11, 0.15, -0.04);
    ear.rotation.z = -side * 0.4;
    parts.head.add(ear);
  }
  return finishQuadruped(parts, { y: 0.06, cheeks: false });
}

// --- things to collect, in the animals' cartoon style --------------------------------------
// Each is a group standing on the ground at its origin (the stage moves, spins and scales it).

function group(...parts) {
  const result = new THREE.Group();
  if (parts.length) result.add(...parts);
  return result;
}

function at(object, x, y, z) {
  object.position.set(x, y, z);
  return object;
}

// the top half of a ball: jellyfish, shells, mushroom caps
function dome(radius, color, options) {
  const result = new THREE.Mesh(
    new THREE.SphereGeometry(radius, seg(32, 8), seg(12, 4), 0, Math.PI * 2, 0, Math.PI / 2),
    soft(color, { side: THREE.DoubleSide, ...options }),
  );
  result.castShadow = true;
  return result;
}

function tube(points, radius, color, options) {
  const path = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  const result = new THREE.Mesh(new THREE.TubeGeometry(path, seg(24, 6), radius, seg(10, 4)), soft(color, options));
  result.castShadow = quality() === "high" || radius >= 0.03;
  return shadeMesh(result);
}

// two small eyes and a smile, for the creatures among the things (fish, crab, jellyfish)
function tinyFace(x, y, z, spread = 0.04) {
  const face = new THREE.Group();
  face.position.set(x, y, z);
  cuteFace(face, { r: 0.03, y: 0, z: 0, spread, iris: 0x222222, turn: 0, cheeks: false, smile: { y: -0.04, z: 0.01, size: 0.018 } });
  return face;
}

function makeBanana(color = 0xffd23f, spots = false) {
  const fruit = tube([[-0.17, 0.2, 0], [-0.1, 0.1, 0], [0, 0.07, 0], [0.1, 0.1, 0], [0.17, 0.2, 0]], 0.052, color, { gloss: true });
  const stem = at(limb(0.016, 0.04, 0x6b4a2a), 0.185, 0.24, 0);
  stem.rotation.z = -0.5;
  const tip = at(blob(0.022, 0x4a3420, {}, [12, 8]), -0.18, 0.215, 0);
  const banana = group(fruit, stem, tip);
  if (spots) {
    for (const [x, y] of [[-0.08, 0.1], [0.03, 0.08], [0.11, 0.12]]) {
      const spot = at(blob(0.018, 0x3b2c14, {}, [10, 8]), x, y, 0.045);
      spot.scale.z = 0.4;
      banana.add(spot);
    }
  }
  return banana;
}

function makeCoconut() {
  const nut = at(blob(0.16, 0x7a4b2a), 0, 0.15, 0);
  nut.scale.set(1, 0.95, 1);
  const coconut = group(nut);
  for (const [x, z] of [[-0.035, 0.03], [0.035, 0.03], [0, -0.03]]) {
    coconut.add(at(blob(0.018, 0x2b1a10, {}, [10, 8]), x, 0.3, z)); // the three "eyes" on top
  }
  return coconut;
}

function makeFish() {
  const body = at(blob(0.13, 0x4fc3f7, { gloss: true }), 0, 0.2, 0);
  body.scale.set(1.5, 0.9, 0.62);
  const belly = at(blob(0.1, 0xe1f5fe), 0.03, 0.16, 0);
  belly.scale.set(1.5, 0.6, 0.6);
  const tail = at(new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.15, seg(16, 4)), soft(0x0288d1)), -0.25, 0.2, 0);
  tail.rotation.z = -Math.PI / 2; // the point joins the body
  tail.scale.z = 0.3;
  tail.castShadow = true;
  const fin = at(blob(0.06, 0x0288d1), -0.02, 0.31, 0);
  fin.scale.set(1.2, 0.8, 0.25);
  const fish = group(body, belly, tail, fin);
  for (const side of [-1, 1]) {
    const eye = at(cuteEye(0.042, 0x222222), 0.12, 0.23, side * 0.065); // one on each side
    eye.rotation.y = side > 0 ? 0.6 : Math.PI - 0.6; // looking out and a little forward
    fish.add(eye);
  }
  return fish;
}

function makePebble() {
  const big = at(blob(0.13, 0x9e9e9e, { roughness: 0.9 }), 0, 0.075, 0);
  big.scale.set(1.25, 0.6, 1);
  const small = at(blob(0.07, 0xbdbdbd, { roughness: 0.9 }), 0.13, 0.04, 0.09);
  small.scale.set(1.2, 0.6, 1);
  return group(big, small);
}

// a scallop: ridged halves fanning out from the hinge, in two shades
function makeShell(color = 0xffb4a2) {
  const shell = group();
  for (let i = -3; i <= 3; i++) {
    const angle = i * 0.32;
    const ridge = blob(0.065, i % 2 ? 0xff9e8a : color, { gloss: true });
    ridge.scale.set(0.5, 0.45, 1.5);
    ridge.position.set(Math.sin(angle) * 0.08, 0.035 + (3 - Math.abs(i)) * 0.006, Math.cos(angle) * 0.08 - 0.08);
    ridge.rotation.y = angle;
    shell.add(ridge);
  }
  const hinge = at(blob(0.035, 0xff8a75), 0, 0.03, -0.1);
  hinge.scale.set(1.5, 0.7, 0.8);
  shell.add(hinge);
  return shell;
}

function makePearl() {
  const cup = at(dome(0.14, 0xb39ddb, { gloss: true }), 0, 0.075, 0);
  cup.rotation.x = Math.PI; // an open shell, as a little bowl
  cup.scale.set(1, 0.5, 1);
  const pearl = at(blob(0.075, 0xffffff, { gloss: true, clearcoat: 1, sheen: 0, iridescence: 1 }), 0, 0.12, 0);
  return group(cup, pearl);
}

function makeJellyfish() {
  const bell = at(dome(0.16, 0xce93d8, { transparent: true, opacity: 0.85, gloss: true }), 0, 0.3, 0);
  bell.scale.set(1, 0.85, 1);
  const jelly = group(bell, tinyFace(0, 0.36, 0.14, 0.045));
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const [x, z] = [Math.cos(angle) * 0.08, Math.sin(angle) * 0.08];
    jelly.add(tube([[x, 0.3, z], [x * 1.2 + 0.02, 0.2, z * 1.2], [x * 0.9 - 0.02, 0.1, z * 0.9], [x * 1.1, 0.03, z * 1.1]], 0.014, 0xe1bee7));
  }
  return jelly;
}

function makeFlower() {
  const stem = tube([[0, 0, 0], [0.02, 0.12, 0], [0, 0.25, 0]], 0.016, 0x43a047);
  const leaf = at(blob(0.06, 0x66bb6a), 0.06, 0.09, 0);
  leaf.scale.set(1, 0.2, 0.5);
  leaf.rotation.z = 0.5;
  const head = at(new THREE.Group(), 0, 0.28, 0);
  head.rotation.x = -1.0; // the bloom looks up, a little forward
  head.add(blob(0.045, 0xffca28, { gloss: true }));
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const petal = at(blob(0.05, 0xff8fb1), Math.cos(angle) * 0.07, Math.sin(angle) * 0.07, -0.01);
    petal.scale.set(1, 1, 0.35);
    head.add(petal);
  }
  return group(stem, leaf, head);
}

function makeClover() {
  const stem = tube([[0, 0, 0], [0.015, 0.1, 0], [0, 0.2, 0]], 0.014, 0x388e3c);
  const clover = group(stem);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 2;
    // a heart: two small round halves side by side
    const leaf = at(new THREE.Group(), Math.cos(angle) * 0.065, 0.21, Math.sin(angle) * 0.065);
    leaf.rotation.y = -angle + Math.PI / 2;
    for (const side of [-1, 1]) {
      const half = at(blob(0.045, 0x43a047), side * 0.03, 0, 0);
      half.scale.set(1, 0.3, 1.1);
      leaf.add(half);
    }
    clover.add(leaf);
  }
  return clover;
}

function makeNettle() {
  const stalk = tube([[0, 0, 0], [0, 0.18, 0], [0.01, 0.36, 0]], 0.018, 0x2e7d32);
  const nettle = group(stalk);
  for (let i = 0; i < 4; i++) {
    const holder = at(new THREE.Group(), 0, 0.1 + i * 0.07, 0);
    holder.rotation.y = i * 1.9;
    const leaf = at(blob(0.07, i % 2 ? 0x2e7d32 : 0x388e3c), 0.07, 0, 0);
    leaf.scale.set(1, 0.15, 0.45);
    leaf.rotation.z = 0.4;
    holder.add(leaf);
    nettle.add(holder);
  }
  return nettle;
}

function makeCrab() {
  const red = 0xef5350;
  const body = at(blob(0.13, red, { gloss: true }), 0, 0.12, 0);
  body.scale.set(1.35, 0.6, 1);
  const crab = group(body);
  for (const side of [-1, 1]) {
    const stalk = at(limb(0.012, 0.06, red), side * 0.045, 0.21, 0.07);
    const eye = at(cuteEye(0.032, 0x222222), side * 0.045, 0.27, 0.075); // eyes on stalks
    crab.add(stalk, eye);
    const arm = at(limb(0.02, 0.08, red), side * 0.17, 0.13, 0.08);
    arm.rotation.set(-0.9, 0, side * 0.9);
    const claw = at(blob(0.05, red, { gloss: true }), side * 0.22, 0.17, 0.14);
    claw.scale.set(1, 0.8, 1.2);
    crab.add(arm, claw);
    for (let i = 0; i < 3; i++) {
      const leg = at(limb(0.012, 0.08, 0xc62828), side * 0.17, 0.06, -0.06 + i * 0.06);
      leg.rotation.z = side * 1.1;
      crab.add(leg);
    }
  }
  const smile = at(new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, seg(6, 3), seg(12, 6), Math.PI * 0.8), soft(0x5d1a1a)), 0, 0.11, 0.13);
  smile.rotation.z = Math.PI * 1.1;
  crab.add(smile);
  return crab;
}

function makeEgg() {
  const nest = at(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.05, seg(10, 4), seg(28, 8)), soft(0xa1887f)), 0, 0.04, 0);
  nest.rotation.x = Math.PI / 2;
  nest.castShadow = true;
  const egg = at(blob(0.1, 0xfffbea, { gloss: true }), 0, 0.15, 0);
  egg.scale.set(0.85, 1.15, 0.85);
  const result = group(nest, egg);
  for (const [x, y, z] of [[0.05, 0.2, 0.06], [-0.06, 0.15, 0.06], [0.02, 0.1, -0.08], [-0.03, 0.23, -0.05]]) {
    const speck = at(blob(0.012, 0xc8a27a, {}, [8, 6]), x, y, z);
    result.add(speck);
  }
  return result;
}

function makeBerry() {
  const berries = group();
  for (const [x, y, z] of [[-0.05, 0.07, 0.02], [0.05, 0.07, 0.03], [0, 0.07, -0.06], [0, 0.15, 0]]) {
    berries.add(at(blob(0.065, 0x5e35b1, { gloss: true }), x, y, z));
  }
  const leaf = at(blob(0.05, 0x43a047), 0.02, 0.21, 0);
  leaf.scale.set(1, 0.2, 0.5);
  leaf.rotation.z = -0.4;
  berries.add(leaf);
  return berries;
}

// a snapping trap, drawn as a toy: a grey ring of rounded teeth around a red button
function makeTrap() {
  const base = at(blob(0.17, 0x757575, { gloss: true }), 0, 0.03, 0);
  base.scale.set(1, 0.2, 1);
  const trap = group(base, at(blob(0.05, 0xe53935, { gloss: true }), 0, 0.06, 0));
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const tooth = at(new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, seg(10, 4)), soft(0xbdbdbd, { gloss: true })), Math.cos(angle) * 0.13, 0.08, Math.sin(angle) * 0.13);
    tooth.castShadow = true;
    trap.add(tooth);
  }
  return trap;
}

// a cut log: bark, light wood at the ends with a growth ring
function makeLog(bark, { inside = 0xe8c592, stripes = false, length = 0.42, radius = 0.085 } = {}) {
  const log = at(new THREE.Group(), 0, radius + 0.005, 0);
  log.rotation.z = Math.PI / 2;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, seg(24, 6), 1, true), soft(bark));
  trunk.castShadow = true;
  log.add(trunk);
  for (const end of [-1, 1]) {
    const cut = at(new THREE.Mesh(new THREE.CircleGeometry(radius, seg(24, 6)), soft(inside)), 0, (end * length) / 2, 0);
    cut.rotation.x = end * -Math.PI / 2;
    const ring = at(new THREE.Mesh(new THREE.RingGeometry(radius * 0.45, radius * 0.55, seg(24, 6)), soft(0xc49a64)), 0, end * (length / 2 + 0.001), 0);
    ring.rotation.x = end * -Math.PI / 2;
    log.add(cut, ring);
  }
  if (stripes) {
    const marks = [[-0.15, 0.3], [-0.1, 2.6], [-0.03, 1.4], [0.02, 4.4], [0.08, 0.9], [0.12, 3.3], [0.16, 5.4], [-0.06, 5.2]];
    for (const [y, angle] of marks) {
      const mark = at(blob(0.03, 0x37332f, {}, [10, 6]), Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      mark.scale.set(1.6, 0.45, 0.3); // a short dark dash across the bark
      mark.lookAt(Math.cos(angle) * 2, y, Math.sin(angle) * 2);
      log.add(mark);
    }
  }
  const sprout = at(blob(0.035, 0x66bb6a), 0.08, radius * 2 + 0.01, 0); // a little leaf growing from it
  sprout.scale.set(1, 0.3, 0.55);
  return group(log, sprout);
}

function makeStick() {
  const stick = group(tube([[-0.2, 0.03, 0], [-0.05, 0.04, 0.02], [0.08, 0.035, -0.01], [0.2, 0.05, 0]], 0.02, 0x6d4c41));
  stick.add(tube([[0.02, 0.04, 0], [0.08, 0.08, 0.04], [0.12, 0.12, 0.05]], 0.012, 0x6d4c41));
  const leaf = at(blob(0.04, 0x66bb6a), 0.14, 0.13, 0.05);
  leaf.scale.set(1, 0.25, 0.5);
  stick.add(leaf);
  return stick;
}

function makeLeaf() {
  const blade = at(blob(0.15, 0x66bb6a), 0, 0.05, 0);
  blade.scale.set(1, 0.12, 0.55);
  const vein = at(limb(0.008, 0.26, 0x388e3c), 0, 0.07, 0);
  vein.rotation.z = Math.PI / 2;
  const stalk = at(limb(0.01, 0.06, 0x388e3c), -0.18, 0.05, 0);
  stalk.rotation.z = Math.PI / 2;
  const leaf = group(blade, vein, stalk);
  leaf.rotation.z = 0.15;
  return leaf;
}

function makeThorn() {
  const stalk = tube([[0, 0, 0], [0.03, 0.15, 0], [-0.02, 0.3, 0]], 0.025, 0x558b2f);
  const thorn = group(stalk);
  for (let i = 0; i < 6; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, seg(8, 4)), soft(0x9ccc65, { gloss: true }));
    const angle = i * 2.2;
    spike.position.set(Math.cos(angle) * 0.03, 0.06 + i * 0.04, Math.sin(angle) * 0.03);
    spike.rotation.set(Math.sin(angle) * 1.3, 0, -Math.cos(angle) * 1.3);
    thorn.add(spike);
  }
  return thorn;
}

function makeMushroom() {
  const stem = at(limb(0.045, 0.08, 0xfff8e1), 0, 0.085, 0);
  const cap = at(dome(0.15, 0xe53935, { gloss: true }), 0, 0.15, 0);
  cap.scale.set(1, 0.75, 1);
  const mushroom = group(stem, cap);
  for (const [x, z, size] of [[0, 0, 0.03], [0.08, 0.04, 0.022], [-0.07, 0.05, 0.02], [0.02, -0.09, 0.024], [-0.06, -0.05, 0.018]]) {
    const y = 0.15 + 0.11 * Math.sqrt(Math.max(0, 1 - (x * x + z * z) / 0.0225));
    const dot = at(blob(size, 0xffffff, {}, [10, 8]), x, y, z);
    dot.scale.y = 0.4;
    mushroom.add(dot);
  }
  return mushroom;
}

function makeGem() {
  const gem = at(new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), soft(0x4fc3f7, { gloss: true, flatShading: true })), 0, 0.2, 0);
  gem.scale.y = 1.3;
  gem.castShadow = true;
  return group(gem);
}

// --- the savanna's things ---

function makeBone() {
  const shaft = at(limb(0.035, 0.24, 0xfff6e0), 0, 0.05, 0);
  shaft.rotation.z = Math.PI / 2;
  const bone = group(shaft);
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) bone.add(at(blob(0.05, 0xfff6e0, { gloss: true }), end * 0.16, 0.05, side * 0.04));
  }
  return bone;
}

// cartoon meat on the bone: a plump roasted chunk with a white bone sticking out of
// both ends, lying a little tilted so both knobs show
function makeSteak() {
  const meat = at(blob(0.13, 0xa8432a, { gloss: true }), 0, 0.13, 0);
  meat.scale.set(1.25, 0.95, 0.95);
  const crust = at(blob(0.1, 0x7a2e1c, { gloss: true }), -0.02, 0.21, 0.03); // the browned top
  crust.scale.set(1.3, 0.45, 0.9);
  const juicy = at(blob(0.05, 0xd9604a, { gloss: true }), 0.06, 0.17, 0.09); // a shiny, juicy spot
  juicy.scale.set(1, 0.6, 0.5);
  const shaft = at(limb(0.03, 0.42, 0xfff6e0), 0, 0.12, 0);
  shaft.rotation.z = Math.PI / 2;
  const steak = group(meat, crust, juicy, shaft);
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) steak.add(at(blob(0.042, 0xfff6e0, { gloss: true }), end * 0.27, 0.12 + side * 0.03, side * 0.015));
  }
  steak.rotation.y = 0.5;
  return steak;
}

function makePeanut() {
  const peanut = group();
  for (const x of [-0.07, 0.07]) {
    const half = at(blob(0.08, 0xd9a86c), x, 0.08, 0);
    half.scale.set(1.1, 0.95, 0.95);
    peanut.add(half);
  }
  const waist = at(blob(0.06, 0xd9a86c), 0, 0.08, 0);
  peanut.add(waist);
  return peanut;
}

function makeWatermelon() {
  const rind = at(dome(0.17, 0x2e7d32, { gloss: true }), 0, 0, 0);
  rind.rotation.x = Math.PI / 2; // half a melon lying on its round side, the cut facing up
  rind.rotation.z = Math.PI;
  rind.position.y = 0.17;
  const flesh = at(new THREE.Mesh(new THREE.CircleGeometry(0.155, seg(28, 8)), soft(0xef5350)), 0, 0.172, 0);
  flesh.rotation.x = -Math.PI / 2;
  const melon = group(rind, flesh);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    melon.add(at(blob(0.014, 0x212121, {}, [8, 6]), Math.cos(angle) * 0.08, 0.175, Math.sin(angle) * 0.08));
  }
  return melon;
}

function makeMouse() {
  const body = at(blob(0.1, 0xb0a8a0), 0, 0.09, -0.02);
  body.scale.set(0.9, 0.85, 1.3);
  const head = at(blob(0.07, 0xb0a8a0), 0, 0.12, 0.12);
  const mouse = group(body, head, tinyFace(0, 0.13, 0.18, 0.03));
  for (const side of [-1, 1]) {
    const ear = at(blob(0.04, 0xf4b6c2), side * 0.055, 0.2, 0.1);
    ear.scale.set(1, 1, 0.3);
    mouse.add(ear);
  }
  mouse.add(at(blob(0.015, 0xff8a9a, { gloss: true }, [8, 6]), 0, 0.12, 0.19));
  mouse.add(tube([[0, 0.07, -0.13], [0.06, 0.04, -0.22], [0.02, 0.06, -0.3]], 0.008, 0xf4b6c2));
  return mouse;
}

// a bundle of fresh green grass tied with a red ribbon, on a little mound of earth: bright
// and juicy, so it never looks like the dry grass growing around the board
function makeGrassTuft() {
  const mound = at(blob(0.13, 0x8d6e4a), 0, 0.02, 0);
  mound.scale.set(1.2, 0.3, 1.2);
  const tuft = group(mound);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    const [dx, dz] = [Math.cos(angle) * 0.05, Math.sin(angle) * 0.05];
    const top = 0.32 + (i % 3) * 0.05;
    tuft.add(tube([[dx * 0.4, 0.03, dz * 0.4], [dx * 0.5, 0.16, dz * 0.5], [dx * 2.8, top, dz * 2.8]], 0.02, i % 2 ? 0x6ccf2f : 0x8ee04a, { gloss: true }));
  }
  const ribbon = at(new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.016, seg(8, 3), seg(20, 6)), soft(0xe53935, { gloss: true })), 0, 0.15, 0);
  ribbon.rotation.x = Math.PI / 2;
  const bow = at(blob(0.03, 0xe53935, { gloss: true }), 0, 0.15, 0.06);
  bow.scale.set(1.6, 0.8, 0.6);
  tuft.add(ribbon, bow);
  return tuft;
}

function makeCarrot() {
  const root = at(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, seg(16, 6)), soft(0xff8c1a, { gloss: true })), 0, 0.06, 0);
  root.rotation.z = Math.PI / 2;
  root.castShadow = true;
  const carrot = group(root);
  for (let i = 0; i < 3; i++) {
    const leaf = at(blob(0.04, 0x43a047), -0.18, 0.08 + i * 0.015, (i - 1) * 0.03);
    leaf.scale.set(1.6, 0.25, 0.4);
    leaf.rotation.y = (i - 1) * 0.4;
    carrot.add(leaf);
  }
  return carrot;
}

function makeSnake() {
  const points = [];
  for (let i = 0; i <= 8; i++) points.push([-0.2 + i * 0.05, 0.035, Math.sin(i * 1.1) * 0.07]);
  const snake = group(tube(points, 0.032, 0x7cb342, { gloss: true }));
  const head = at(blob(0.05, 0x7cb342, { gloss: true }), 0.23, 0.05, Math.sin(8 * 1.1) * 0.07);
  head.scale.set(1.3, 0.8, 1);
  snake.add(head, tinyFace(0.27, 0.07, Math.sin(8 * 1.1) * 0.07 + 0.03, 0.025));
  return snake;
}

// things an animal eats when the level is solved (every animal's main item is one: the
// beaver gnaws its stick, the octopus eats its shellfish); the rest, like logs, it keeps
const FOOD = new Set([
  "banana", "coconut", "fish", "berry", "egg", "mushroom", "flower", "clover", "leaf", "steak", "bone",
  "peanut", "watermelon", "grass", "carrot", "stick", "shell",
]);

const ITEM_MODELS = {
  banana: () => makeBanana(),
  rotten: () => makeBanana(0x8d7a3a, true),
  coconut: makeCoconut,
  fish: makeFish,
  pebble: makePebble,
  shell: () => makeShell(),
  pearl: makePearl,
  jellyfish: makeJellyfish,
  flower: makeFlower,
  clover: makeClover,
  nettle: makeNettle,
  crab: makeCrab,
  egg: makeEgg,
  berry: makeBerry,
  trap: makeTrap,
  oak: () => makeLog(0x6d4c41),
  pine: () => makeLog(0xa1887f, { inside: 0xf3d9a4 }),
  birch: () => makeLog(0xf5f5f5, { stripes: true }),
  stick: makeStick,
  leaf: makeLeaf,
  thorn: makeThorn,
  mushroom: makeMushroom,
  bone: makeBone,
  steak: makeSteak,
  peanut: makePeanut,
  watermelon: makeWatermelon,
  mouse: makeMouse,
  grass: makeGrassTuft,
  carrot: makeCarrot,
  snake: makeSnake,
};

function makeItem(noun) {
  return (ITEM_MODELS[noun] || makeGem)();
}

// --- scenery: ground, tiles, trees, rocks, plants, the goal flag -----------------------------

// a box with soft, rounded edges (tiles, the ground, planks). Shapes are shared between
// boxes of the same size; each box keeps its own material, so one tile can flash alone.
const roundedShapes = new Map();
function roundedGeometry(width, height, depth, bevel) {
  const key = [width, height, depth, bevel, quality()].join();
  if (roundedShapes.has(key)) return roundedShapes.get(key);
  const [w, d] = [width / 2 - bevel, depth / 2 - bevel];
  const corner = Math.min(bevel * 1.5, w, d);
  const shape = new THREE.Shape();
  shape.moveTo(-w + corner, -d);
  shape.lineTo(w - corner, -d);
  shape.quadraticCurveTo(w, -d, w, -d + corner);
  shape.lineTo(w, d - corner);
  shape.quadraticCurveTo(w, d, w - corner, d);
  shape.lineTo(-w + corner, d);
  shape.quadraticCurveTo(-w, d, -w, d - corner);
  shape.lineTo(-w, -d + corner);
  shape.quadraticCurveTo(-w, -d, -w + corner, -d);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: seg(4, 1),
    curveSegments: seg(6, 1),
  });
  geometry.rotateX(-Math.PI / 2); // extruded upwards
  geometry.center();
  roundedShapes.set(key, geometry);
  return geometry;
}

// ground and tiles: plain and matte (they cover most of the picture, so no sheen)
function groundMaterial(color, options = {}) {
  if (quality() === "low") return new THREE.MeshLambertMaterial({ color, ...options });
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...options });
}

function roundedBox(width, height, depth, bevel, color, options) {
  const result = new THREE.Mesh(roundedGeometry(width, height, depth, bevel), groundMaterial(color, options));
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

// a lumpy ball: a sphere pushed in and out a little, the same way for the same seed
function lumpy(radius, color, seed = 1, options) {
  const geometry = new THREE.SphereGeometry(radius, seg(28, 8), seg(20, 6));
  const point = new THREE.Vector3();
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const bump = 1 + 0.07 * Math.sin(point.x * 17 + seed) * Math.cos(point.z * 13 - seed) + 0.05 * Math.sin(point.y * 21 + seed * 2);
    point.multiplyScalar(bump);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  const result = new THREE.Mesh(geometry, soft(color, { roughness: 0.85, sheen: 0, ...options }));
  result.castShadow = true;
  result.receiveShadow = true;
  return shadeMesh(result);
}

// a round cartoon tree: a gently bent trunk and a crown of three or four soft balls. The
// crown's top is at about 1.3, where fruit on a tree square sits.
function makeTree(seed = 0) {
  const trunk = tube([[0, 0, 0], [0.03, 0.35, 0], [-0.02, 0.7, 0], [0, 0.9, 0]], 0.08, 0x8d5a3b);
  const root = at(blob(0.12, 0x7a4b2e), 0, 0.03, 0);
  root.scale.set(1.2, 0.35, 1.2);
  const tree = group(trunk, root);
  const greens = [0x4caf50, 0x43a047, 0x66bb6a];
  const crown = [[0, 1.0, 0, 0.33], [-0.22, 0.88, 0.08, 0.24], [0.22, 0.9, -0.05, 0.25], [0.05, 0.85, 0.22, 0.22]];
  crown.forEach(([x, y, z, r], i) => tree.add(at(lumpy(r, greens[(i + seed) % 3], seed + i, { roughness: 0.75 }), x, y, z)));
  return tree;
}

// a wall: a big smooth boulder and a small one leaning on it, with a cap that suits the
// world: moss on land, snow on the ice, nothing on the reef
const ROCK_CAPS = { penguin: 0xfafdff, octopus: null };
for (const id of ["lion", "elephant", "giraffe", "zebra", "hyena", "leopard", "gazelle", "hippo", "rhino"]) ROCK_CAPS[id] = null;
function makeRock(seed = 0, world = "monkey") {
  const big = at(lumpy(0.36, 0x9e9a93, seed), 0, 0.27, 0);
  big.scale.set(1, 0.8, 0.95);
  const small = at(lumpy(0.16, 0x8a867f, seed + 3), 0.27, 0.1, 0.2);
  const rock = group(big, small);
  const cap = world in ROCK_CAPS ? ROCK_CAPS[world] : 0x7cb342;
  if (cap !== null) {
    const top = at(lumpy(0.2, cap, seed + 5, { roughness: 0.95 }), -0.05, 0.49, -0.04);
    top.scale.set(1.2, 0.3, 1.1);
    rock.add(top);
  }
  return rock;
}

// edge decoration: a bush, a tuft of grass or a few flowers (coral and seaweed on the reef)
function makePlant(seed, world) {
  if (world === "octopus") return seed % 2 ? makeCoral(seed) : makeSeaweed(seed);
  if (SAVANNA.has(world)) return makeSavannaGrass(seed);
  const kind = seed % 3;
  if (kind === 0) {
    const bush = group();
    [[0, 0.14, 0, 0.17], [-0.15, 0.1, 0.05, 0.12], [0.14, 0.1, -0.03, 0.13]].forEach(([x, y, z, r], i) => {
      bush.add(at(lumpy(r, i % 2 ? 0x388e3c : 0x43a047, seed + i), x, y, z));
    });
    if (seed % 2) bush.add(at(blob(0.03, 0xff8fb1, {}, [12, 8]), 0.05, 0.3, 0.06)); // a little flower
    return bush;
  }
  if (kind === 1) {
    const grass = group();
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + seed;
      const [dx, dz] = [Math.cos(angle) * 0.06, Math.sin(angle) * 0.06];
      grass.add(tube([[dx * 0.3, 0, dz * 0.3], [dx, 0.12, dz], [dx * 2.2, 0.24 + (i % 3) * 0.04, dz * 2.2]], 0.012, i % 2 ? 0x558b2f : 0x7cb342));
    }
    return grass;
  }
  const flowers = group();
  for (let i = 0; i < 3; i++) {
    const [x, z] = [Math.cos(i * 2.1 + seed) * 0.1, Math.sin(i * 2.1 + seed) * 0.1];
    const height = 0.14 + i * 0.04;
    flowers.add(tube([[x, 0, z], [x, height, z]], 0.01, 0x43a047));
    flowers.add(at(blob(0.035, [0xffeb3b, 0xff8fb1, 0xffffff][(i + seed) % 3], {}, [12, 8]), x, height + 0.02, z));
  }
  return flowers;
}

// tall dry grass of the savanna, in straw and pale green
function makeSavannaGrass(seed) {
  const grass = group();
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2 + seed;
    const [dx, dz] = [Math.cos(angle) * 0.05, Math.sin(angle) * 0.05];
    const top = 0.3 + ((i + seed) % 3) * 0.06;
    grass.add(tube([[dx * 0.3, 0, dz * 0.3], [dx, top * 0.5, dz], [dx * 2.6, top, dz * 2.6]], 0.011, i % 2 ? 0xc9a94e : 0xa5a84a));
  }
  return grass;
}

// a flat-topped acacia: a thin trunk that forks, and a wide, flat crown. Its top is at
// about 1.3 too, so leaves on a tree square sit on the crown.
function makeAcacia(seed = 0) {
  const trunk = tube([[0, 0, 0], [0.04, 0.4, 0], [0, 0.8, 0], [-0.03, 1.05, 0]], 0.06, 0x7a5233);
  const fork = tube([[0.02, 0.6, 0], [0.18, 0.85, 0.04], [0.28, 1.05, 0.05]], 0.035, 0x7a5233);
  const tree = group(trunk, fork);
  const greens = [0x7c9a3a, 0x8aa845, 0x6f8c33];
  [[0, 1.13, 0, 0.36], [0.28, 1.12, 0.05, 0.26], [-0.25, 1.1, -0.05, 0.24], [0.05, 1.14, 0.22, 0.22]].forEach(([x, y, z, r], i) => {
    const cloud = at(lumpy(r, greens[(i + seed) % 3], seed + i, { roughness: 0.8 }), x, y, z);
    cloud.scale.y = 0.35;
    tree.add(cloud);
  });
  return tree;
}

function makeCoral(seed) {
  const colour = [0xff7a8a, 0xffa94d, 0xb388ff][seed % 3];
  const coral = group();
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.7 + seed;
    const [x, z] = [Math.cos(angle) * 0.08, Math.sin(angle) * 0.08];
    const top = 0.2 + (i % 2) * 0.08;
    coral.add(tube([[0, 0, 0], [x * 0.6, top * 0.5, z * 0.6], [x * 1.4, top, z * 1.4]], 0.025, colour));
    coral.add(at(blob(0.032, colour, {}, [12, 8]), x * 1.4, top, z * 1.4));
  }
  return coral;
}

function makeSeaweed(seed) {
  const weed = group();
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.07;
    const sway = (i % 2 ? 1 : -1) * 0.05;
    weed.add(tube([[x, 0, 0], [x + sway, 0.12, 0], [x - sway, 0.24, 0.02], [x + sway, 0.34 + (seed % 2) * 0.06, 0]], 0.018, i % 2 ? 0x2e7d32 : 0x26a69a));
  }
  return weed;
}

// the goal: a glowing ring on the square and a little flag that waves
function makeFlag() {
  const ring = at(new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.035, seg(12, 4), seg(48, 12)),
    soft(0xffd54f, { gloss: true, emissive: 0xffb300, emissiveIntensity: 0.35 }),
  ), 0, 0.02, 0);
  ring.rotation.x = Math.PI / 2;
  const pole = at(limb(0.022, 0.72, 0xfafafa), 0.3, 0.4, -0.3);
  const knob = at(blob(0.04, 0xffd54f, { gloss: true }, [16, 12]), 0.3, 0.8, -0.3);
  const clothShape = new THREE.PlaneGeometry(0.3, 0.2, seg(10, 3), 1);
  const position = clothShape.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    position.setZ(i, Math.sin((x + 0.15) * 14) * 0.025 * (x + 0.15) * 4); // ripples, more at the free end
  }
  clothShape.computeVertexNormals();
  const cloth = at(new THREE.Mesh(clothShape, soft(0xe53935, { side: THREE.DoubleSide, sheen: 0 })), 0.45, 0.67, -0.3);
  cloth.castShadow = true;
  return group(ring, pole, knob, cloth);
}

// a lamp post on its pink square (terrain "o")
function makeLamp() {
  const post = at(limb(0.04, 0.42, 0xc62828), 0, 0.25, 0);
  const lamp = at(blob(0.09, 0xfff176, { gloss: true, emissive: 0xffc107, emissiveIntensity: 0.7 }), 0, 0.55, 0);
  const cap = at(dome(0.08, 0xc62828), 0, 0.6, 0);
  cap.scale.y = 0.6;
  return group(post, lamp, cap);
}

// --- game mode objects: doors, switches, power-ups, and the rings of playing together ---

// a wooden gate between two posts; the plank sinks into the ground when it opens
function makeDoor() {
  const door = new THREE.Group();
  for (const side of [-0.4, 0.4]) {
    door.add(at(roundedBox(0.13, 0.9, 0.13, 0.03, 0x6d4c41), side, 0.45, 0));
    door.add(at(blob(0.07, 0x8d6e63, { gloss: true }), side, 0.92, 0));
  }
  const plank = at(roundedBox(0.68, 0.7, 0.1, 0.03, 0xbc8f6a), 0, 0.4, 0);
  const band = at(roundedBox(0.7, 0.08, 0.12, 0.02, 0x5d4037), 0, 0.55, 0);
  const low = at(roundedBox(0.7, 0.08, 0.12, 0.02, 0x5d4037), 0, 0.2, 0);
  const gate = new THREE.Group();
  gate.add(plank, band, low);
  door.add(gate);
  door.userData.gate = gate;
  return door;
}

// a round plate on the ground with a lever that flips over
function makeSwitch() {
  const result = new THREE.Group();
  const plate = at(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.06, seg(32, 10)), soft(0x90a4ae, { gloss: true })), 0, 0.03, 0);
  plate.castShadow = plate.receiveShadow = true;
  const lever = new THREE.Group();
  const stick = at(limb(0.035, 0.32, 0x546e7a), 0, 0.19, 0);
  const knob = at(blob(0.08, 0xe53935, { gloss: true }), 0, 0.4, 0);
  lever.add(stick, knob);
  lever.position.y = 0.05;
  lever.rotation.z = -0.5;
  result.add(plate, lever);
  result.userData.lever = lever;
  result.userData.knob = knob;
  return result;
}

// a glowing five-pointed star that spins above its square
function makePower() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? 0.09 : 0.2;
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const [x, y] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: seg(3, 1),
  });
  geometry.center();
  const star = at(new THREE.Mesh(geometry, soft(0xffd600, { gloss: true, emissive: 0xffab00, emissiveIntensity: 0.6 })), 0, 0.4, 0);
  star.castShadow = true;
  return group(star);
}

// the coloured ring under each animal when children play together (numbers 1-4)
const PLAYER_COLOURS = [0xff7043, 0x42a5f5, 0x66bb6a, 0xab47bc];
function makePlayerRing(number) {
  const ring = mesh(new THREE.TorusGeometry(0.38, 0.05, 6, 24), PLAYER_COLOURS[(number - 1) % PLAYER_COLOURS.length]);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.03;
  return ring;
}

// Squares the animal must reach, for a goal flag.
// Game mode critters (game.js): an animal of the zoo when the kind is one, else a little
// creature of simple shapes. Kinds are the program's own words (`Guard(..., kind="ghost")`).
const ANIMALS = new Set(["monkey", "penguin", "beaver", "fox", "octopus", "bee", "lion", "elephant", "giraffe", "zebra",
  "gorilla", "hyena", "lemur", "leopard", "tiger", "gazelle", "hippo", "rhino", ...MORE_ANIMALS]);
const CRITTER_COLOURS = [0xe53935, 0x8e24aa, 0x1e88e5, 0xfb8c00, 0x00897b, 0x6d4c41, 0xc0ca33];

function makeCritter(kind) {
  if (ANIMALS.has(kind)) {
    const animal = makeAnimal(kind);
    animal.scale.setScalar(0.85);
    return animal;
  }
  if (kind === "guard") return makeGuard();
  if (kind === "ghost") return makeGhost();
  let hash = 0;
  for (const char of kind || "") hash = (hash * 31 + char.charCodeAt(0)) % 1000;
  return makeBeetle(CRITTER_COLOURS[hash % CRITTER_COLOURS.length]);
}

// a friendly little crocodile: long round body, bumps along the back, a wide smile with
// small teeth, eyes up on top of the head, a tail that sways
function makeGuard() {
  const guard = new THREE.Group();
  const skin = 0x4caf50;
  const dark = 0x2e7d32;
  const belly = 0xc5e1a5;
  const body = at(blob(0.2, skin), 0, 0.17, -0.02);
  body.scale.set(0.95, 0.62, 1.45);
  const under = at(blob(0.16, belly), 0, 0.12, 0);
  under.scale.set(0.95, 0.5, 1.5);
  const bumps = [-0.18, -0.06, 0.06, 0.18].map((z, i) => {
    const bump = at(blob(0.045 - i * 0.003, dark), 0, 0.28, z);
    bump.scale.set(1, 0.7, 1.2);
    return bump;
  });
  const feet = [[-0.17, 0.16], [0.17, 0.16], [-0.17, -0.18], [0.17, -0.18]].map(([x, z]) => {
    const foot = at(blob(0.06, dark), x, 0.04, z);
    foot.scale.set(1.1, 0.6, 1.3);
    return foot;
  });
  const tail = new THREE.Group(); // sways from where it meets the body
  tail.position.set(0, 0.15, -0.3);
  tail.add(tube([[0, 0, 0], [0, -0.03, -0.15], [0.04, -0.08, -0.3], [0.1, -0.1, -0.4]], 0.06, skin));
  tail.add(at(blob(0.035, skin), 0.1, -0.1, -0.41));

  const head = new THREE.Group();
  head.position.set(0, 0.2, 0.27);
  const skull = at(blob(0.15, skin), 0, 0.02, 0.02);
  skull.scale.set(1.05, 0.8, 1);
  const snout = at(blob(0.12, skin), 0, -0.02, 0.17);
  snout.scale.set(1, 0.55, 1.4);
  const jaw = at(blob(0.11, belly), 0, -0.06, 0.15);
  jaw.scale.set(1, 0.35, 1.4);
  const nostrils = [-0.03, 0.03].map((x) => at(blob(0.014, 0x1b3a1b, {}, [8, 6]), x, 0.03, 0.33));
  const teeth = [-0.07, -0.025, 0.025, 0.07].map((x) => {
    const tooth = at(new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.035, seg(8, 3)), soft(0xffffff, { gloss: true })), x, -0.055, 0.27 - Math.abs(x) * 0.6);
    tooth.rotation.x = Math.PI; // pointing down
    return tooth;
  });
  const lids = [-0.07, 0.07].map((x) => at(blob(0.06, skin), x, 0.12, 0.02)); // eye bumps
  head.add(skull, snout, jaw, ...nostrils, ...teeth, ...lids);
  const eyes = cuteFace(head, {
    r: 0.05, y: 0.14, z: 0.05, spread: 0.07, iris: 0xc8a000, turn: 1, // the pale jaw is its smile
  });
  return cartoon(guard, [body, under, ...bumps, ...feet, tail], head, { eyes, tail });
}

// a round little ghost that floats up and down: a dome, a wavy hem, small arms
function makeGhost() {
  const ghost = new THREE.Group();
  const white = 0xf3f0ff;
  const look = { transparent: true, opacity: 0.9, emissive: 0xb8b0ff, emissiveIntensity: 0.25 };
  const float = new THREE.Group(); // bobs up and down (idleLife)
  float.position.y = 0.08;
  const skirt = at(new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.24, seg(32, 8), 1, true), soft(white, look)), 0, 0.26, 0);
  skirt.castShadow = true;
  const hem = Array.from({ length: 7 }, (_, i) => {
    const angle = (i / 7) * Math.PI * 2;
    return at(blob(0.06, white, look), Math.sin(angle) * 0.2, 0.14, Math.cos(angle) * 0.2);
  });
  const arms = [-1, 1].map((side) => {
    const arm = at(blob(0.055, white, look), side * 0.23, 0.32, 0.03);
    arm.scale.set(0.7, 1.2, 0.7);
    arm.rotation.z = side * 0.6;
    return arm;
  });
  const head = new THREE.Group();
  head.position.y = 0.38;
  head.add(dome(0.21, white, look));
  const eyes = cuteFace(head, {
    r: 0.055, y: 0.08, z: 0.16, spread: 0.07, iris: 0x2a2440, turn: 1.2,
    smile: { y: 0.0, z: 0.2, size: 0.035, color: 0x2a2440 },
  });
  float.add(skirt, ...hem, ...arms, head);
  ghost.add(float);
  ghost.userData.head = head;
  ghost.userData.eyes = eyes;
  ghost.userData.float = float;
  ghost.rotation.order = "YXZ";
  return ghost;
}

// a round beetle in the program's colour: two shiny wing cases with spots, a dark head
// with big eyes and two antennae, six little legs
function makeBeetle(colour) {
  const beetle = new THREE.Group();
  const dark = 0x222222;
  const shell = new THREE.Group();
  for (const side of [-1, 1]) {
    // one wing case: this side's quarter of a ball (a dark line runs between the two)
    const half = at(new THREE.Mesh(
      new THREE.SphereGeometry(0.2, seg(20, 6), seg(12, 4), side > 0 ? 0 : Math.PI, Math.PI, 0, Math.PI / 2),
      soft(colour, { gloss: true, side: THREE.DoubleSide }),
    ), side * 0.002, 0.08, -0.02);
    half.scale.set(1, 0.85, 1.2);
    half.castShadow = true;
    shell.add(half);
    for (const [x, z] of [[0.09, 0.06], [0.08, -0.12], [0.14, -0.03]]) {
      const spot = at(blob(0.035, dark, {}, [12, 8]), side * x, 0.08 + 0.17 * Math.sqrt(Math.max(0, 1 - (x * x) / 0.04 - (z * z) / 0.0576)) - 0.01, z);
      spot.scale.y = 0.35;
      shell.add(spot);
    }
  }
  const seam = at(limb(0.008, 0.36, dark), 0, 0.245, -0.03);
  seam.rotation.x = Math.PI / 2;
  seam.scale.z = 0.6;
  const base = at(blob(0.19, dark), 0, 0.09, -0.02);
  base.scale.set(1, 0.3, 1.2);
  const legs = [-0.1, 0, 0.1].flatMap((z) =>
    [-1, 1].map((side) => {
      const leg = at(limb(0.014, 0.08, dark), side * 0.2, 0.05, z);
      leg.rotation.z = side * 1.1;
      return leg;
    }),
  );
  const head = new THREE.Group();
  head.position.set(0, 0.14, 0.24);
  head.add(blob(0.1, dark, { gloss: true }));
  const antennae = [-1, 1].map((side) => {
    const stalk = at(limb(0.008, 0.08, dark), side * 0.045, 0.11, 0.02);
    stalk.rotation.set(0.4, 0, -side * 0.4);
    const ball = at(blob(0.018, dark, { gloss: true }, [10, 8]), 0, 0.055, 0);
    stalk.add(ball);
    return stalk;
  });
  head.add(...antennae);
  const eyes = cuteFace(head, { r: 0.045, y: 0.02, z: 0.075, spread: 0.045, iris: colour, turn: 1.3, cheeks: false });
  return cartoon(beetle, [shell, seam, base, ...legs], head, { eyes, body: shell });
}

// the shortest way round from one angle to another
function nearestAngle(from, to) {
  const turn = ((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return from + turn;
}

export function reachTargets(goal) {
  if (!goal) return [];
  if (goal.type === "reach") return [goal.at];
  if (goal.type === "all") return goal.goals.flatMap(reachTargets);
  return [];
}

// --- stage ------------------------------------------------------------------------

// The movie look, as one full-screen pass like an animated film's camera: a warm sunset sky
// behind the board, the far and near edges softly out of focus (the animal in the middle
// stays sharp), a glow around bright light, film colours (golden light, cool teal shadows,
// richer colour) and gently darker corners.
const MOVIE_SHADER = `
uniform sampler2D tScene;
uniform vec2 resolution;
uniform float time;
varying vec2 vUv;
vec3 sky(vec2 uv) {
  vec3 low = vec3(1.0, 0.56, 0.36);   // peach near the horizon
  vec3 mid = vec3(1.0, 0.78, 0.5);    // golden
  vec3 top = vec3(0.22, 0.42, 0.85);  // evening blue
  vec3 c = mix(low, mid, smoothstep(0.0, 0.4, uv.y));
  return mix(c, top, smoothstep(0.4, 1.05, uv.y));
}
void main() {
  vec2 px = 1.0 / resolution;
  // soft focus: sharp in the middle band, softer towards the top and the bottom
  float blur = smoothstep(0.16, 0.5, abs(vUv.y - 0.52)) * 4.0;
  vec4 c = texture2D(tScene, vUv) * 0.2;
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    vec2 dir = vec2(cos(a), sin(a));
    c += texture2D(tScene, vUv + dir * px * blur) * 0.1;
    vec4 wide = texture2D(tScene, vUv + dir * px * 12.0);
    glow += max(wide.rgb - vec3(0.7), vec3(0.0));
  }
  glow /= 8.0;
  vec3 col = c.a > 0.001 ? c.rgb / max(c.a, 0.001) : vec3(0.0);
  // film colours: richer, golden in the light, a little teal in the shade
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(l), col, 1.25), vec3(0.0));
  col += mix(vec3(-0.015, 0.01, 0.035), vec3(0.06, 0.025, -0.03), smoothstep(0.05, 0.7, l));
  col += glow * vec3(1.0, 0.8, 0.55) * 1.4;
  col = mix(sky(vUv), col, clamp(c.a, 0.0, 1.0));
  // darker corners, like an old lens
  float edge = length((vUv - 0.5) * vec2(1.15, 1.35));
  col *= mix(1.0, 0.62, smoothstep(0.35, 0.95, edge));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Stage3D {
  constructor(container) {
    this.container = container;
    this.duration = 250;
    // smoothing the edges is chosen once, when the drawing surface is made
    this.renderer = new THREE.WebGLRenderer({ antialias: quality() !== "low", alpha: true });
    // gentle filmic colour handling: bright parts roll off softly instead of clipping
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.className = "stage-canvas";
    this.overlay = document.createElement("div");
    this.overlay.className = "stage-overlay";
    this.bubble = document.createElement("div");
    this.bubble.className = "bubble3d";
    this.bubble.hidden = true;
    this.mood = document.createElement("div");
    this.mood.className = "mood3d";
    this.mood.hidden = true;
    this.outfit = document.createElement("div");
    this.outfit.className = "outfit3d";
    this.outfit.hidden = true;
    this.overlay.append(this.bubble, this.mood, this.outfit);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.scene.add(new THREE.HemisphereLight(0xfff8e1, 0x2e4d2e, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-4, 9, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 4;
    this.sun = sun;
    // a cool light from behind outlines the characters against the ground (rim light)
    const rim = new THREE.DirectionalLight(0xb3d9ff, 1.4);
    rim.position.set(3, 4, -8);
    this.rim = rim;
    this.scene.add(sun, sun.target, rim);
    this.hemi = this.scene.children.find((child) => child.isHemisphereLight);
    this.applyQuality();
    this.applyArt();
    window.addEventListener("codezoo-look", () => {
      if (quality() !== this.quality) this.applyQuality();
      if (artStyle() !== this.art) {
        this.applyArt();
        // the models are built with the style's materials: swap them where they stand, so
        // a finished run stays finished (the animal keeps its place, eaten food stays gone)
        if (this.level && this.running) this.restyle();
      }
    });
    // an improved model was read (model-gltf.js): the animal on the board becomes it
    window.addEventListener("codezoo-model", (event) => {
      if (realModels() && this.level?.pack.id === event.detail) this.restyle();
    });

    this.tweens = new Set();
    this.clock = new THREE.Clock();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.loop = this.loop.bind(this);
  }

  attach() {
    this.container.replaceChildren(this.renderer.domElement, this.overlay);
    this.container.classList.add("stage-3d");
    this.resizeObserver.observe(this.container);
    this.running = true;
    requestAnimationFrame(this.loop);
  }

  detach() {
    this.running = false;
    this.resizeObserver.disconnect();
    this.container.classList.remove("stage-3d");
  }

  setSpeed(level) {
    this.duration = [700, 450, 250, 140, 60][level - 1] ?? 250;
  }

  load(level, world, goal) {
    this.level = level;
    this.world = world || level.world;
    this.targets = reachTargets(goal || level.goal);
    rememberArt(level.pack); // a painted animal: its cut-out (art.js)
    this.reset();
  }

  reset() {
    if (!this.running) this.attach();
    const { pack } = this.level;
    const world = this.world;
    if (this.board) this.scene.remove(this.board);
    this.tweens.clear();
    this.nudged = null;
    this.hidden = false;
    this.grin = null; // the old animal goes with its smile; the new one starts plain
    this.turnedToUs = false;
    this.food = []; // food collected in this run, eaten when the level is solved
    this.lastEvent = null;
    const board = new THREE.Group();
    const [width, height] = world.size;
    this.width = width;
    this.height = height;

    const scene = sceneOf(pack.id);
    const [tileA, tileB, edge] = GROUND[scene] || GROUND.monkey;
    const ground = roundedBox(width + 0.6, 0.3, height + 0.6, 0.08, edge);
    ground.position.set((width - 1) / 2, -0.2, (height - 1) / 2);
    // a layer of earth under the grass, like a slice of cake: the board reads as a little world
    const earth = roundedBox(width + 0.5, 0.3, height + 0.5, 0.1, new THREE.Color(edge).multiplyScalar(0.62).getHex());
    earth.position.set((width - 1) / 2, -0.45, (height - 1) / 2);
    board.add(ground, earth);
    const terrain = new Map((world.terrain || []).map(([x, y, kind]) => [`${x},${y}`, kind]));
    this.tiles = new Map();
    this.lamps = new Map(); // "x,y" -> the lamp of a guard's watch (the lion's roar sends it off)
    this.rocks = new Map(); // "x,y" -> the rock there (the elephant pushes them)
    this.groundColors = [tileA, tileB];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const kind = terrain.get(`${x},${y}`);
        const tile = this.makeTile(kind, (x + y) % 2 ? tileA : tileB);
        tile.position.set(x, kind === "~" ? -0.08 : -0.05, y); // water sits a little lower
        board.add(tile);
        this.tiles.set(`${x},${y}`, tile);
        if (kind === "t") {
          const tree = SAVANNA.has(scene) ? makeAcacia(x * 3 + y) : makeTree(x * 3 + y);
          tree.position.set(x, 0, y);
          board.add(tree);
        }
        if (kind === "o") {
          const lamp = at(makeLamp(), x + 0.35, 0, y - 0.35);
          board.add(lamp);
          this.lamps.set(`${x},${y}`, lamp);
        }
      }
    }
    // a few plants around the edge, placed the same way every time
    for (let i = 0; scene !== "penguin" && i < width + height; i++) {
      const plant = makePlant(i, scene);
      const side = i % 4;
      const along = (i * 7) % Math.max(width, height);
      const x = side === 0 ? -0.75 : side === 1 ? width - 0.25 : Math.min(along, width - 1);
      const z = side === 2 ? -0.75 : side === 3 ? height - 0.25 : Math.min(along, height - 1);
      plant.position.set(x, 0, z);
      plant.scale.setScalar(0.8 + ((i * 13) % 5) / 10);
      board.add(plant);
    }
    for (const [x, y] of world.walls) {
      const rock = makeRock(x * 5 + y * 3, scene);
      rock.position.set(x, 0, y);
      rock.rotation.y = (x * 3 + y * 5) % 6;
      board.add(rock);
      this.rocks.set(`${x},${y}`, rock);
    }
    this.items = new Map();
    for (const [x, y, tile] of world.items) {
      const item = makeItem(pack.items[tile]);
      const up = terrain.get(`${x},${y}`) === "t" ? 1.3 : 0; // fruit grows at the top of a tree
      item.position.set(x, up, y);
      item.userData.baseY = up;
      item.userData.noun = pack.items[tile]; // to build it again in another style (restyle)
      board.add(item);
      this.items.set(`${x},${y}`, item);
    }
    for (const [x, y] of this.targets) {
      const flag = makeFlag();
      flag.position.set(x, 0, y);
      board.add(flag);
    }
    this.monkey = makeAnimal(pack.id);
    board.add(this.monkey);
    this.scene.add(board);
    this.board = board;

    this.position = [...world.position];
    this.facing = world.facing;
    this.monkey.position.set(this.position[0], 0, this.position[1]);
    this.monkey.rotation.y = ANGLE[this.facing];
    this.hideBubble();
    this.mood.hidden = true;
    this.placeCamera();
    this.resize();
  }

  makeTile(kind, color) {
    switch (kind) {
      case "~":
        return roundedBox(0.98, 0.06, 0.98, 0.02, 0x4fa3e0, { transparent: true, opacity: 0.85, roughness: 0.15 });
      case "-":
        return roundedBox(0.96, 0.1, 0.96, 0.03, 0x81d4fa, { transparent: true, opacity: 0.7, roughness: 0.1 });
      case "o":
        return roundedBox(0.96, 0.1, 0.96, 0.03, 0xf8bbd0);
      case "=":
        return roundedBox(0.96, 0.12, 0.96, 0.03, 0xa1887f);
      default:
        return roundedBox(0.94, 0.1, 0.94, 0.03, color);
    }
  }

  // A new animal style: build the animal and the things still on the board again in that
  // style, each exactly where (and how) the old one stands. Unlike reset(), nothing goes
  // back to the start: after a run the animal stays where the run left it.
  restyle() {
    if (!this.board || !this.monkey) return;
    const swap = (old, fresh) => {
      fresh.position.copy(old.position);
      fresh.rotation.copy(old.rotation);
      fresh.scale.copy(old.scale);
      old.parent?.add(fresh);
      old.parent?.remove(old);
      return fresh;
    };
    const smiling = Boolean(this.grin) || Boolean(this.monkey.userData.happy);
    this.grin = null;
    this.monkey = swap(this.monkey, makeAnimal(this.level.pack.id));
    if (this.turnedToUs) this.monkey.userData.head.rotation.x = -(this.lookUp || 0); // still looking up at us
    if (smiling) this.smile();
    for (const [key, item] of this.items) {
      if (!item.userData.noun) continue;
      const fresh = swap(item, makeItem(item.userData.noun));
      fresh.userData = { ...item.userData };
      this.items.set(key, fresh);
    }
  }

  // put a new tile on a square in place of the old one (a scared guard's watch, filled water)
  replaceTile(key, tile, x, y) {
    tile.position.set(x, -0.05, y);
    this.board.add(tile);
    const old = this.tiles.get(key);
    if (old) this.board.remove(old);
    this.tiles.set(key, tile);
  }

  // What the animal wears (from the habitat): an emoji drawn above its head.
  setOutfit(emoji) {
    this.outfitText = emoji || "";
    this.outfit.textContent = this.outfitText;
    this.outfit.hidden = !this.outfitText;
  }

  // Fit the whole board in view for the current window shape, seen from above at an angle.
  placeCamera() {
    if (!this.width) return;
    const cx = (this.width - 1) / 2;
    const cz = (this.height - 1) / 2;
    const aspect = this.camera.aspect || 1.6;
    const vertical = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * aspect);
    const fitWidth = (this.width + 2) / 2 / Math.tan(horizontal);
    const fitDepth = (this.height + 1.6) / 2 / Math.tan(vertical) / 1.15;
    const distance = Math.max(fitWidth, fitDepth, 3.4);
    const elevation = 0.95; // radians above the ground
    this.camera.position.set(cx, distance * Math.sin(elevation) + 0.4, cz + distance * Math.cos(elevation));
    this.camera.lookAt(cx, 0.25, cz);
    this.sun.target.position.set(cx, 0, cz);
    const span = Math.max(this.width, this.height) + 2;
    const shadow = this.sun.shadow.camera;
    shadow.left = shadow.bottom = -span;
    shadow.right = shadow.top = span;
    shadow.updateProjectionMatrix();
  }

  // what "3D detail" changes at once: pixels drawn, shadows and the rim light. The animals'
  // own detail follows on the next reset (Reset, the next level), when they are built again.
  applyQuality() {
    const level = quality();
    this.quality = level;
    const ratio = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(level === "high" ? Math.min(ratio, 2) : level === "medium" ? Math.min(ratio, 1.25) : 1);
    this.renderer.shadowMap.enabled = level !== "low";
    this.renderer.shadowMap.type = level === "high" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.sun.castShadow = level !== "low";
    this.sun.shadow.mapSize.setScalar(level === "high" ? 1024 : 512);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.rim.visible = level !== "low";
    this.scene.traverse((object) => {
      for (const material of [object.material].flat()) if (material) material.needsUpdate = true;
    });
    this.frameTimes = [];
    this.slowWindows = 0;
    if (this.running) this.resize();
  }

  // The style's light and colour handling; movie also gets its film pass.
  applyArt() {
    const art = artStyle();
    this.art = art;
    const movie = art === "movie";
    const real = art === "realistic";
    this.renderer.toneMapping = movie ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = movie ? 0.95 : 1.05;
    // realistic: plain daylight, a warm sun and soft shadows, no strong coloured rim
    this.hemi?.color.set(movie ? 0xffeccc : real ? 0xf4f1ea : 0xfff8e1);
    this.hemi?.groundColor.set(movie ? 0x3a3550 : real ? 0x5a5040 : 0x2e4d2e);
    if (this.hemi) this.hemi.intensity = movie ? 1.3 : real ? 1.7 : 1.6;
    this.sun.color.set(movie ? 0xffe2b8 : real ? 0xfff2e0 : 0xffffff);
    this.sun.intensity = movie ? 2.4 : real ? 2.0 : 1.6;
    this.sun.shadow.radius = movie ? 10 : real ? 6 : 4;
    this.rim.color.set(movie ? 0x9fc8ff : 0xb3d9ff);
    this.rim.intensity = movie ? 2.6 : real ? 0.8 : 1.4;
    // movie finishes the picture in one last full-screen pass: a sunset sky, film colours,
    // a glow and a camera's soft focus
    this.passes ??= {};
    if (movie && !this.passes[art]) this.passes[art] = this.makePass(MOVIE_SHADER);
    this.container.classList.toggle("art-movie", movie);
    this.sizePasses();
  }

  // a last full-screen pass: the scene is drawn into a texture, then `shader` draws that
  // texture onto the screen in its own style
  makePass(shader) {
    const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    const material = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: target.texture },
        resolution: { value: new THREE.Vector2(2, 2) },
        time: { value: 0 },
      },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: shader,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    return { target, material, scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }

  sizePasses() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    for (const pass of Object.values(this.passes || {})) {
      pass.target.setSize(Math.max(size.x, 2), Math.max(size.y, 2));
      pass.material.uniforms.resolution.value.copy(size);
    }
  }

  // "3D detail: automatic": when frames keep coming slowly, go down a step (look.js decides
  // whether it may). Only ordinary frame gaps count: a hidden tab pauses drawing altogether.
  watchSpeed(now) {
    const gap = now - (this.lastFrame ?? now);
    this.lastFrame = now;
    if (gap <= 0 || gap > 250) return;
    this.frameTimes.push(gap);
    if (this.frameTimes.reduce((sum, time) => sum + time, 0) < 3000) return;
    const average = this.frameTimes.reduce((sum, time) => sum + time, 0) / this.frameTimes.length;
    this.frameTimes = [];
    this.slowWindows = average > 45 ? this.slowWindows + 1 : 0; // under about 22 pictures a second
    if (this.slowWindows >= 2) {
      this.slowWindows = 0;
      lowerGraphics(); // look.js announces it, and the listener above applies it
    }
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.size = `${width}x${height}`;
    this.renderer.setSize(width, height, false);
    this.sizePasses();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.placeCamera();
  }

  loop() {
    if (!this.running) return;
    // backup for a missed ResizeObserver report: a stale size stretches and shifts the picture
    const { clientWidth, clientHeight } = this.container;
    if (`${clientWidth}x${clientHeight}` !== this.size) this.resize();
    const now = performance.now();
    this.watchSpeed(now);
    for (const tween of [...this.tweens]) {
      const progress = Math.min(1, (now - tween.start) / tween.duration);
      tween.step(ease(progress), progress);
      if (progress >= 1) {
        this.tweens.delete(tween);
        tween.done();
      }
    }
    if (this.monkey && !reducedMotion.matches) {
      const t = this.clock.getElapsedTime();
      idleLife(this.monkey, t, this.tweens.size === 0);
      for (const model of this.others?.values() || []) idleLife(model, t); // friends playing along
      for (const model of this.critters?.values() || []) idleLife(model, t);
    }
    for (const item of this.items?.values() || []) {
      if (!reducedMotion.matches) item.rotation.y += 0.01;
    }
    for (const power of this.powers?.values() || []) {
      if (!reducedMotion.matches) power.rotation.y += 0.03;
    }
    faceCamera(this.monkey, this.camera);
    for (const model of this.others?.values() || []) faceCamera(model, this.camera);
    for (const model of this.critters?.values() || []) faceCamera(model, this.camera);
    const pass = this.passes?.[this.art];
    if (pass) {
      this.renderer.setRenderTarget(pass.target);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      pass.material.uniforms.time.value = Math.floor(now / 400);
      this.renderer.render(pass.scene, pass.camera);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.positionOverlay();
    animationExporter.capture(this, now); // Settings: Export (returns at once unless recording)
    requestAnimationFrame(this.loop);
  }

  tween(duration, step) {
    const time = reducedMotion.matches ? Math.min(duration, 60) : duration;
    return new Promise((done) => this.tweens.add({ start: performance.now(), duration: time, step, done }));
  }

  positionOverlay() {
    if (!this.monkey) return;
    const point = this.monkey.position.clone();
    const tall = this.monkey.userData.tall || 0; // the giraffe's head is higher up
    point.y += 1.05 + tall;
    point.project(this.camera);
    const x = ((point.x + 1) / 2) * this.container.clientWidth;
    const y = ((1 - point.y) / 2) * this.container.clientHeight;
    for (const node of [this.bubble, this.mood]) {
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
    }
    // the words go above a face (🤔); with no room above it on a short stage, beside it
    const both = !this.bubble.hidden && !this.mood.hidden;
    this.bubble.classList.toggle("beside", both && y - this.mood.offsetHeight - this.bubble.offsetHeight < 4);
    const top = this.monkey.position.clone();
    top.y += 0.85 + tall;
    top.project(this.camera);
    this.outfit.style.left = `${((top.x + 1) / 2) * this.container.clientWidth}px`;
    this.outfit.style.top = `${((1 - top.y) / 2) * this.container.clientHeight}px`;
  }

  say(text) {
    this.bubble.textContent = text;
    this.bubble.hidden = false;
  }

  hideBubble() {
    this.bubble.hidden = true;
  }

  // where the animal is on the screen (for "+1" texts and confetti, fun.js)
  animalPoint() {
    if (!this.monkey) return null;
    const point = this.monkey.position.clone();
    point.y += 0.45;
    point.project(this.camera);
    const box = this.container.getBoundingClientRect();
    return { x: box.left + ((point.x + 1) / 2) * box.width, y: box.top + ((1 - point.y) / 2) * box.height };
  }

  // the world square under a tap or click ([x, y]), or null off the board: a ray from the
  // camera through the point, onto the ground (the world editor in 3D)
  squareAt(event) {
    if (!this.board || !this.width) return null;
    const box = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, this.camera);
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(ground, hit)) return null;
    const local = this.board.worldToLocal(hit.clone());
    const x = Math.round(local.x);
    const y = Math.round(local.z);
    return x >= 0 && y >= 0 && x < this.width && y < this.height ? [x, y] : null;
  }

  hitAnimal(event) {
    const point = this.animalPoint();
    if (!point) return false;
    const reach = Math.max(36, this.container.clientWidth / Math.max(this.width || 6, 4) / 1.6);
    return Math.hypot(event.clientX - point.x, event.clientY - point.y) < reach;
  }

  // poked while nothing runs: a hop and a word; every tenth poke is a spinning dance
  poke(text, { dance = false } = {}) {
    if (!this.monkey) return;
    clearTimeout(this.pokeTimer);
    this.say(text);
    const monkey = this.monkey;
    const base = ANGLE[this.facing];
    const y = monkey.position.y;
    if (dance) {
      this.tween(2200, (_, p) => {
        monkey.position.y = y + Math.abs(Math.sin(p * Math.PI * 4)) * 0.4;
        monkey.rotation.y = base + p * Math.PI * 4;
        monkey.rotation.z = Math.sin(p * Math.PI * 8) * 0.25;
      }).then(() => {
        monkey.rotation.set(0, base, 0);
        monkey.position.y = y;
      });
    } else {
      this.tween(450, (_, p) => {
        monkey.position.y = y + Math.sin(p * Math.PI) * 0.35;
        monkey.scale.setScalar(1 + Math.sin(p * Math.PI) * 0.12);
      }).then(() => {
        monkey.position.y = y;
        monkey.scale.setScalar(1);
      });
    }
    this.pokeTimer = setTimeout(() => this.hideBubble(), dance ? 2600 : 1600);
  }

  showFeeling(feeling) {
    if (!feeling || !this.monkey) return;
    const jumps = feeling.mood === "proud" ? 3 : feeling.mood === "happy" ? 2 : 0;
    if (jumps) {
      this.celebrate(jumps, feeling);
      return;
    }
    this.mood.textContent = feeling.face;
    this.mood.hidden = false;
    if (feeling.mood === "puzzled" || feeling.mood === "confused") {
      const head = this.monkey.userData.head;
      this.tween(900, (_, p) => (head.rotation.z = Math.sin(p * Math.PI) * 0.35));
    }
  }

  // remember food the animal collected, to eat when the level is solved
  remember(tile) {
    const noun = this.level?.pack.items[tile];
    if (FOOD.has(noun)) (this.food ??= []).push(noun);
  }

  // How long the solved-level show takes before the smile (fun.js times its hearts by it).
  celebrationDelay() {
    return this.food?.length ? 2400 : 500;
  }

  // A solved level: the animal turns round to look at us (the camera is south), eats the
  // last food it collected, then smiles on its own face and does springy hops like when it
  // is poked. With nothing to eat it just turns, smiles and hops.
  async celebrate(jumps, feeling) {
    const monkey = this.monkey;
    const head = monkey.userData.head;
    const from = monkey.rotation.y;
    monkey.rotation.set(0, from, 0); // stand up straight first
    monkey.position.y = 0;
    // face the camera itself, not just south: turn towards where it is, then tip the head up
    // (and lean back a little) so the face looks up at the child, who sees it from above
    const cam = this.camera.position;
    const at = monkey.position;
    const towards = nearestAngle(from, Math.atan2(cam.x - at.x, cam.z - at.z));
    const headY = head.getWorldPosition(new THREE.Vector3()).y;
    const up = Math.min(Math.atan2(cam.y - headY, Math.hypot(cam.x - at.x, cam.z - at.z)) * 0.6, 0.55);
    this.lookUp = up;
    this.turnedToUs = true;
    animationExporter.note({ type: "celebrate" });
    const rig = monkey.userData.rig;
    await this.tween(450, (e) => {
      monkey.rotation.y = from + (towards - from) * e;
      if (!rig) monkey.rotation.x = -0.12 * e; // a realistic animal lifts its head instead
      head.rotation.x = -up * e;
    });
    const noun = this.food?.at(-1);
    if (noun && this.monkey === monkey) await this.eat(noun);
    if (this.monkey !== monkey) return; // the stage was reset meanwhile
    if (!this.smile()) {
      this.mood.textContent = feeling.face;
      this.mood.hidden = false;
    }
    if (rig) {
      await this.realCelebrate(jumps);
      return;
    }
    // hops by the animal's archetype (motion.js): a crouch first (anticipation), then hops
    // that stretch in the air and squash near the ground, the head lifting at the top and
    // the tail wagging hard, then a soft landing that settles. A plain "happy" hops less.
    const motion = monkey.userData.motion || motionOf("");
    const squash = motion.squashFactor;
    const hops = jumps >= 3 ? motion.hops : Math.max(1, motion.hops - 1);
    const look = -(this.lookUp || 0);
    const tail = monkey.userData.tail;
    await this.tween(frames(motion.anticipationFrames + 2), (e) => {
      const k = Math.sin((e * Math.PI) / 2);
      monkey.scale.set(1 + squash * 0.6 * k, 1 - squash * 1.2 * k, 1 + squash * 0.6 * k);
      monkey.position.y = -0.02 * k;
    });
    const hopMs = 420 / Math.sqrt(motion.idleFreqMultiplier); // heavy animals hop slower
    await this.tween(hopMs * hops, (_, p) => {
      const h = Math.abs(Math.sin(p * Math.PI * hops));
      const stretch = squash * (h * 1.4 - 0.4); // squashed near the ground, stretched up high
      monkey.position.y = h * motion.hopHeight;
      monkey.scale.set(1 - stretch * 0.5, 1 + stretch, 1 - stretch * 0.5);
      head.rotation.x = look - 0.18 * h;
      if (tail) tail.userData.extra = Math.sin(p * Math.PI * 4 * hops) * motion.tailSwing * 1.6;
    });
    await this.tween(frames(6), (e) => {
      const give = squash * 0.9 * Math.sin(e * Math.PI) * (1 - e); // the landing gives a little
      monkey.position.y = 0;
      monkey.scale.set(1 + give * 0.5, 1 - give, 1 + give * 0.5);
      head.rotation.x = look;
    });
    monkey.position.y = 0;
    monkey.scale.setScalar(1);
    if (tail) this.settleTo(tail.userData, "extra", 8, motion.overshoot);
  }

  // A realistic animal's walk over one square (gait.js): the body glides at an even pace
  // (from standing still it eases in), the leg cycle follows the distance covered, so a
  // standing foot stays put. Afterwards the skeleton eases back to standing (not waited for:
  // the next square simply takes over).
  async realWalk(event, [fx, fz], [tx, tz], fromRest, duration) {
    const monkey = this.monkey;
    const gait = gaitOf(monkey, monkey.userData.motion?.archetype);
    const perSquare = cyclesPerSquare(monkey, gait);
    const squares = Math.max(Math.abs(tx - fx), Math.abs(tz - fz), 1);
    const start = this.walkCycle || 0;
    monkey.rotation.x = 0;
    monkey.rotation.z = 0;
    monkey.position.y = 0;
    monkey.scale.setScalar(1);
    const easeIn = 0.3; // the first part of a walk from standing still speeds up
    await this.tween(duration * gait.pace, (_, p) => {
      const glide = fromRest ? (p < easeIn ? (p * p) / (2 * easeIn) : p - easeIn / 2) / (1 - easeIn / 2) : p;
      monkey.position.x = fx + (tx - fx) * glide;
      monkey.position.z = fz + (tz - fz) * glide;
      walkPose(monkey, start + glide * perSquare * squares, gait, { stride: 1 / perSquare, amount: fromRest ? Math.min(1, p * 4) : 1 });
    });
    this.walkCycle = start + perSquare * squares;
    this.tween(frames(8), restBlend(monkey));
  }

  // A realistic animal picks a thing up with its mouth: the neck lowers and the fore legs
  // bend, the jaw opens, a short hold so it reads, the thing goes into the mouth as the jaw
  // closes, and the head comes up again.
  async realGrab(item, tile, key) {
    const monkey = this.monkey;
    const rig = monkey.userData.rig;
    const head = monkey.userData.head;
    const rest = (bone, axis) => bone?.userData.rest?.rotation[axis] ?? 0;
    // the fore legs bend; a bird on two legs bends at the waist instead
    const fore = [rig.legs?.fl, rig.legs?.fr].filter(Boolean);
    const bow = rig.type === "biped" ? 0.45 : 0;
    const slow = Math.max(this.duration, 260);
    this.remember(tile);
    const reach = (e) => {
      if (bow) rig.spine.rotation.x = rest(rig.spine, "x") + bow * e;
      rig.neck.rotation.x = rest(rig.neck, "x") + 0.55 * e;
      head.rotation.x = 0.35 * e;
      if (rig.jaw) rig.jaw.rotation.x = rest(rig.jaw, "x") + 0.4 * e;
      for (const leg of fore) {
        leg.upper.rotation.x = rest(leg.upper, "x") - 0.1 * e;
        leg.lower.rotation.x = rest(leg.lower, "x") + 0.3 * e;
        leg.foot.rotation.x = rest(leg.foot, "x") - 0.2 * e; // the paw stays flat on the ground
      }
    };
    await this.tween(slow * 0.9, reach);
    await wait(frames(3)); // a hold so the pickup reads
    monkey.updateMatrixWorld(true);
    const mouth = this.board.worldToLocal((rig.jaw || head).localToWorld(new THREE.Vector3(0, 0, 0.08)));
    const start = item.position.clone();
    await this.tween(slow * 0.6, (e) => {
      item.position.lerpVectors(start, mouth, e);
      item.scale.setScalar(Math.max(1 - e * 0.7, 0.01));
      if (rig.jaw) rig.jaw.rotation.x = rest(rig.jaw, "x") + 0.4 * (1 - e);
    });
    item.parent?.remove(item);
    this.items.delete(key);
    this.say(`+1 ${ITEM_EMOJI[this.level.pack.items[tile]] || "⭐"}`);
    await this.tween(slow * 0.9, (e) => {
      reach(1 - e);
      if (rig.jaw) rig.jaw.rotation.x = rest(rig.jaw, "x");
    });
    await wait(slow * 0.6);
    this.hideBubble();
  }

  // A realistic animal's joy, with no hops or squash: a prance of the fore legs (or the
  // penguin's feet), a toss of the head, the tail wagging, panting; a bee rises and buzzes, an
  // octopus waves its arms. Then the skeleton settles back.
  async realCelebrate(jumps) {
    const monkey = this.monkey;
    const rig = monkey.userData.rig;
    const motion = monkey.userData.motion || motionOf("");
    const rest = (bone, axis) => bone?.userData.rest?.rotation[axis] ?? 0;
    const lifters = [rig.legs?.fl, rig.legs?.fr, rig.legs?.l, rig.legs?.r].filter(Boolean);
    const tail = monkey.userData.tail;
    const beats = (jumps >= 3 ? 3 : 2) * 2;
    await this.tween(beats * 260, (_, p) => {
      const beat = p * beats;
      lifters.forEach((leg, i) => {
        const up = Math.max(0, Math.sin((beat + i) * Math.PI));
        leg.upper.rotation.x = rest(leg.upper, "x") - 0.55 * up;
        leg.lower.rotation.x = rest(leg.lower, "x") + (leg.back ? -0.4 : 0.9) * up;
      });
      if (rig.neck) rig.neck.rotation.x = rest(rig.neck, "x") - 0.22 * Math.abs(Math.sin(beat * Math.PI));
      if (rig.jaw) rig.jaw.rotation.x = rest(rig.jaw, "x") + 0.12 + 0.08 * Math.abs(Math.sin(beat * Math.PI * 2)); // panting
      for (const [i, wing] of (rig.wings || []).entries()) wing.rotation.z = rest(wing, "z") + (i ? 1 : -1) * (0.4 + 0.5 * Math.abs(Math.sin(beat * Math.PI)));
      if (rig.type === "flyer") rig.chest.position.y = rig.chest.userData.rest.position.y + Math.sin(p * Math.PI) * 0.18;
      if (rig.type === "crawler") {
        for (const [i, arm] of rig.arms.entries()) arm.rotation.x = rest(arm, "x") - 0.5 * Math.abs(Math.sin((beat + i / 4) * Math.PI));
      }
      if (tail) tail.userData.extra = Math.sin(p * Math.PI * 4 * beats) * motion.tailSwing * 1.6;
    });
    this.tween(frames(8), restBlend(monkey));
    if (rig.jaw) rig.jaw.rotation.x = rest(rig.jaw, "x") + 0.18; // still smiling
    if (tail) this.settleTo(tail.userData, "extra", 8, motion.overshoot);
  }

  // ease a number back to `to` over `count` frames, overshooting it a little on the way
  // (follow-through); runs alongside what comes next instead of holding it up
  settleTo(object, key, count, overshoot = 0, to = 0) {
    const from = (object[key] || 0) - to;
    if (Math.abs(from) < 1e-4) {
      object[key] = to;
      return;
    }
    this.tween(frames(count), (e) => (object[key] = to + settle(from, e, overshoot)));
  }

  // Eat in front of us: the mouth opens, the food floats up to it, then three big chomps,
  // the mouth closing each time, the head nodding and crumbs flying off.
  async eat(noun) {
    const monkey = this.monkey;
    const head = monkey.userData.head;
    const slow = 420;
    animationExporter.note({ type: "eat", item: noun });
    const opened = this.smile();
    monkey.userData.happy = false; // eyes stay open while it eats
    for (const eye of monkey.userData.eyes || []) eye.scale.y = 1;
    monkey.updateMatrixWorld(true);
    const mouth = new THREE.Vector3();
    const jaw = monkey.userData.rig?.jaw;
    if (jaw) jaw.localToWorld(mouth.set(0, 0, 0.08));
    else if (opened && this.grin) this.grin.getWorldPosition(mouth);
    else head.getWorldPosition(mouth).add(new THREE.Vector3(0, -0.08, 0.24));
    this.board.worldToLocal(mouth);
    mouth.z += 0.08; // just in front of the lips
    mouth.y -= 0.08; // the food's own origin is at its bottom
    const food = makeItem(noun);
    const start = mouth.clone().add(new THREE.Vector3(0, -0.4, 0.25));
    food.position.copy(start);
    food.scale.setScalar(0.01);
    this.board.add(food);
    const colour = (() => {
      let found = null;
      food.traverse((part) => (found ??= part.isMesh && part.material?.color ? part.material.color.getHex() : null));
      return found ?? 0xcccccc;
    })();
    this.say(`😋 +1 ${ITEM_EMOJI[noun] || "⭐"}`);
    await this.tween(slow, (e) => {
      food.position.lerpVectors(start, mouth, e);
      food.scale.setScalar(Math.max(e * 0.75, 0.01));
    });
    // chewing: each bite closes the mouth, nods and tips the head to the other side, and
    // squashes the body a little; the eyes squint, satisfied (motion.js chewTiltZ, squash)
    const motion = monkey.userData.motion || motionOf("");
    const squash = motion.squashFactor;
    monkey.userData.happy = true;
    for (let bite = 0; bite < 3; bite++) {
      const from = food.scale.x;
      const tilt = (bite % 2 ? 1 : -1) * motion.chewTiltZ;
      await this.tween(slow * 0.8, (_, p) => {
        const shut = Math.sin(p * Math.PI);
        if (this.grin) this.grin.scale.y = Math.max(1 - shut * 0.85, 0.05);
        if (jaw) jaw.rotation.x = jaw.userData.rest.rotation.x + 0.32 * (1 - shut) + 0.02; // chewing
        head.rotation.x = -(this.lookUp || 0) + shut * 0.18;
        head.rotation.z = tilt * shut;
        if (!monkey.userData.rig) monkey.scale.set(1 + squash * 0.3 * shut, 1 - squash * 0.5 * shut, 1 + squash * 0.3 * shut);
        food.scale.setScalar(Math.max(from - 0.25 * p, 0.01));
      });
      this.crumbs(mouth, colour);
    }
    food.parent?.remove(food);
    monkey.scale.setScalar(1);
    head.rotation.x = -(this.lookUp || 0);
    this.hideBubble();
    this.unsmile();
  }

  // a few crumbs fly off and fall, fading away
  crumbs(at, colour) {
    for (let i = 0; i < 4; i++) {
      const crumb = blob(0.022, colour, {}, [8, 6]);
      crumb.position.copy(at);
      this.board.add(crumb);
      const [dx, dz] = [Math.cos(i * 1.7 + 0.4) * 0.35, 0.15 + Math.abs(Math.sin(i * 1.7)) * 0.2];
      this.tween(500, (_, p) => {
        crumb.position.set(at.x + dx * p, at.y + Math.sin(p * Math.PI) * 0.15 - p * 0.3, at.z + dz * p);
        crumb.scale.setScalar(Math.max(1 - p, 0.01));
      }).then(() => crumb.parent?.remove(crumb));
    }
  }

  // A big open smile on the animal's own face, found by looking at the face straight on:
  // the mouth sits on whatever is frontmost below the eyes (a muzzle, a beak, a trunk), so
  // it works for every animal. Smiling eyes too, until the next run. Returns false when the
  // animal has no eyes to smile with.
  smile() {
    this.unsmile();
    const animal = this.monkey;
    if (animal?.userData.rig) {
      // a realistic animal smiles as animals do: happy, half-closed eyes, the mouth a little
      // open (no cartoon grin)
      animal.userData.happy = true;
      const jaw = animal.userData.rig.jaw;
      if (jaw) jaw.rotation.x = jaw.userData.rest.rotation.x + 0.18;
      return true;
    }
    const eyes = animal?.userData.eyes;
    if (!eyes?.length) return false;
    const face = eyes[0].parent;
    const ball = eyes[0].children[0];
    const eyeRadius = (ball?.geometry?.parameters?.radius ?? 0.05) * eyes[0].scale.x;
    const spread = eyes.length > 1 ? Math.abs(eyes[1].position.x - eyes[0].position.x) / 2 : eyeRadius * 1.5;
    const eyeY = eyes[0].position.y;
    const eyeZ = Math.max(...eyes.map((eye) => eye.position.z));
    // a realistic animal's eyes sit on the sides of its head: keep its smile small
    const size = animal.userData.realistic ? Math.min(Math.max(spread * 0.4, 0.02), 0.04) : Math.max(spread * 0.75, eyeRadius * 0.9);
    // look at the face from the front, a little below the eyes, for the surface there
    animal.updateMatrixWorld(true);
    const mouthY = eyeY - eyeRadius * 1.25 - size * 0.4;
    const from = face.localToWorld(new THREE.Vector3(0, mouthY, eyeZ + 2));
    const to = face.localToWorld(new THREE.Vector3(0, mouthY, eyeZ - 2));
    const ray = new THREE.Raycaster(from, to.clone().sub(from).normalize(), 0, 4);
    const targets = [];
    face.traverse((part) => {
      if (part.isMesh && !eyes.some((eye) => eye === part || eye.children.includes(part))) targets.push(part);
    });
    const hit = ray.intersectObjects(targets, false)[0];
    const front = hit ? face.worldToLocal(hit.point.clone()).z + 0.006 : eyeZ;
    // the mouth: a dark half-circle opening downwards, with a pink tongue at the bottom
    const mouth = new THREE.Group();
    const inside = new THREE.Mesh(new THREE.CircleGeometry(size, seg(24, 8), Math.PI, Math.PI), new THREE.MeshBasicMaterial({ color: 0x5a1a22, side: THREE.DoubleSide }));
    const tongue = new THREE.Mesh(new THREE.CircleGeometry(size * 0.5, seg(16, 6), Math.PI, Math.PI), new THREE.MeshBasicMaterial({ color: 0xff7a8a, side: THREE.DoubleSide }));
    tongue.position.set(0, -size * 0.5, 0.002);
    tongue.scale.y = 0.9;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(size, size * 0.09, seg(6, 3), seg(24, 8), Math.PI), soft(0x3a1418));
    lip.rotation.z = Math.PI;
    const top = new THREE.Mesh(new THREE.BoxGeometry(size * 2.1, size * 0.16, size * 0.1), soft(0x3a1418));
    mouth.add(inside, tongue, lip, top);
    mouth.position.set(0, mouthY + size * 0.4, front);
    mouth.scale.setScalar(0.01);
    face.add(mouth);
    this.grin = mouth;
    animal.userData.happy = true;
    this.tween(260, (e) => mouth.scale.setScalar(Math.max(e, 0.01)));
    return true;
  }

  unsmile() {
    const jaw = this.monkey?.userData.rig?.jaw;
    if (jaw?.userData.rest) jaw.rotation.x = jaw.userData.rest.rotation.x;
    this.grin?.parent?.remove(this.grin);
    this.grin = null;
    if (this.monkey) {
      this.monkey.userData.happy = false;
      for (const eye of this.monkey.userData.eyes || []) eye.scale.y = 1;
    }
  }

  // grab() found nothing: stretch towards the item and pull back, turn to look at it,
  // look up into the tree, or shrug; a pulsing ring marks where the item really is
  async missed(event) {
    const animal = this.monkey;
    const d = Math.max(this.duration, 220);
    const near = event.near || "none";
    let ring = null;
    if (event.to) {
      ring = new THREE.Mesh(
        new THREE.RingGeometry(0.3, 0.42, 24),
        new THREE.MeshBasicMaterial({ color: 0xffeb3b, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(event.to[0], 0.03, event.to[1]);
      this.board.add(ring);
    }
    this.say(missBubble(near));
    const pulse = (p) => ring && (ring.material.opacity = 0.35 + 0.45 * Math.abs(Math.sin(p * Math.PI * 3)));
    const [x, z] = this.position;
    if (near === "ahead" && event.to) {
      // lean and stretch towards it... and it is out of reach
      const [tx, tz] = event.to;
      const far = Math.max(Math.hypot(tx - x, tz - z), 1);
      const dx = ((tx - x) / far) * 0.35;
      const dz = ((tz - z) / far) * 0.35;
      await this.tween(d * 1.2, (e, p) => {
        animal.rotation.x = e * 0.5;
        animal.position.x = x + dx * e;
        animal.position.z = z + dz * e;
        pulse(p);
      });
      await this.tween(d, (e, p) => {
        animal.rotation.x = 0.5 * (1 - e);
        animal.position.x = x + dx * (1 - e);
        animal.position.z = z + dz * (1 - e);
        pulse(p);
      });
    } else if (event.to && near !== "up") {
      // turn to look at it, then back
      const [tx, tz] = event.to;
      const from = animal.rotation.y;
      let delta = (Math.atan2(tx - x, tz - z) - from) % (Math.PI * 2);
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      await this.tween(d * 1.2, (e, p) => {
        animal.rotation.y = from + delta * e;
        pulse(p);
      });
      await this.tween(d * 1.2, (_, p) => pulse(p));
      await this.tween(d, (e) => (animal.rotation.y = from + delta * (1 - e)));
    } else if (near === "up") {
      const head = animal.userData.head;
      await this.tween(d * 2.4, (_, p) => {
        head.rotation.x = -Math.sin(p * Math.PI) * 0.7;
        pulse(p);
      });
    } else {
      // a shrug: a little hop and a shake of the head
      const head = animal.userData.head;
      await this.tween(d * 2.4, (_, p) => {
        animal.position.y = Math.sin(p * Math.PI) * 0.12;
        head.rotation.z = Math.sin(p * Math.PI * 4) * 0.3 * (1 - p);
      });
    }
    this.hideBubble();
    if (ring) this.board.remove(ring);
  }

  // --- game mode (game.js) -----------------------------------------------------------
  // The page hands over the whole game after every tick; the animal and the critters
  // glide to their new squares in less than a tick, so nothing ever lags behind.

  loadGame(game) {
    this.load({ pack: game.pack, world: game.world, goal: null });
    this.critters = new Map();
    this.others = new Map(); // the other players' animals, by number
    this.rings = new Map();
    this.doors = new Map();
    this.switches = new Map();
    this.powers = new Map();
    // the world's doors, switches and power-ups as they are before the game starts
    for (const object of game.world.objects || []) {
      const key = object.at.join(",");
      if (object.type === "door") this.placeObject(this.doors, key, makeDoor(), object.at).userData.open = false;
      if (object.type === "switch") this.placeObject(this.switches, key, makeSwitch(), object.at);
      if (object.type === "power") this.placeObject(this.powers, key, makePower(), object.at);
      if (object.type === "door" && object.open) {
        const door = this.doors.get(key);
        door.userData.open = true;
        door.userData.gate.position.y = -0.75;
      }
    }
  }

  placeObject(map, key, model, [x, y]) {
    model.position.set(x, 0, y);
    this.board.add(model);
    map.set(key, model);
    return model;
  }

  setDoor(door, open, time) {
    if (!door || door.userData.open === open) return;
    door.userData.open = open;
    const gate = door.userData.gate;
    const from = gate.position.y;
    const to = open ? -0.75 : 0;
    this.retween(gate, time, (e) => (gate.position.y = from + (to - from) * e));
  }

  // doors, switches and power-ups after a tick
  showObjects(state, time) {
    for (const [x, y, open] of state.doors || []) this.setDoor(this.doors.get(`${x},${y}`), open, time);
    for (const [x, y, on] of state.switches || []) {
      const model = this.switches.get(`${x},${y}`);
      if (!model) continue;
      model.userData.lever.rotation.z = on ? 0.5 : -0.5;
      model.userData.knob.material.color.setHex(on ? 0x43a047 : 0xe53935);
    }
    const powers = new Set((state.powers || []).map(([x, y]) => `${x},${y}`));
    for (const [key, model] of this.powers) {
      if (powers.has(key)) continue;
      this.powers.delete(key);
      this.retween(model, time, (e) => model.scale.setScalar(Math.max(0.01, 1 + e)), () => model.parent?.remove(model));
    }
  }

  // playing together: player 1 is the stage's own animal, the others get their own models;
  // each stands on a ring in its player's colour
  showPlayers(players, time, me) {
    const seen = new Set();
    for (const player of players) {
      seen.add(player.number);
      let model = player.number === 1 ? this.monkey : this.others.get(player.number);
      if (!model) {
        model = makeAnimal(player.look || this.level.pack.id);
        model.position.set(player.at[0], 0, player.at[1]);
        model.rotation.y = ANGLE[player.facing];
        this.board.add(model);
        this.others.set(player.number, model);
      }
      if (player.number !== 1) this.glide(model, player.at, player.facing, time);
      let ring = this.rings.get(player.number);
      if (!ring) {
        ring = makePlayerRing(player.number);
        this.rings.set(player.number, ring);
      }
      if (ring.parent !== model) model.add(ring);
      ring.scale.setScalar(player.number === me ? 1.15 : 1);
    }
    for (const [number, model] of this.others) {
      if (seen.has(number)) continue;
      model.parent?.remove(model);
      this.others.delete(number);
    }
  }

  showGame(state, tickMs = 150, me = 0) {
    const time = Math.max(40, tickMs * 0.85);
    this.glide(this.monkey, state.animal.at, state.animal.facing, time);
    this.showObjects(state, time);
    if (state.players?.length) this.showPlayers(state.players, time, me);
    this.position = [...state.animal.at];
    this.facing = state.animal.facing;
    const present = new Set(state.items.map(([x, y]) => `${x},${y}`));
    for (const [key, item] of this.items) {
      if (!present.has(key)) {
        item.parent?.remove(item);
        this.items.delete(key);
      }
    }
    for (const [x, y, tile] of state.items) {
      if (this.items.has(`${x},${y}`)) continue;
      const item = makeItem(this.level.pack.items[tile]);
      item.position.set(x, 0, y);
      item.userData.baseY = 0;
      this.board.add(item);
      this.items.set(`${x},${y}`, item);
    }
    const seen = new Set();
    for (const critter of state.critters) {
      seen.add(critter.id);
      let model = this.critters.get(critter.id);
      if (!model) {
        model = makeCritter(critter.kind);
        model.position.set(critter.at[0], 0, critter.at[1]);
        model.rotation.y = ANGLE[critter.facing];
        this.board.add(model);
        this.critters.set(critter.id, model);
      }
      this.glide(model, critter.at, critter.facing, time);
    }
    for (const [id, model] of this.critters) {
      if (seen.has(id)) continue;
      this.critters.delete(id);
      this.retween(model, time, (e) => model.scale.setScalar(Math.max(0.01, 1 - e)), () => model.parent?.remove(model));
    }
    if (state.said) this.say(state.said);
    else this.hideBubble();
  }

  // a bump in a game: a quick squash, no move (target: "animal" or a critter's id)
  bumpGame(target) {
    const model = target === "animal" ? this.monkey : this.critters?.get(target);
    // (in a shared world the page doesn't know whose bump it was, so it sends none)
    if (!model || reducedMotion.matches || model.userData.squash) return;
    const base = model.scale.x;
    model.userData.squash = true;
    this.tweens.add({
      start: performance.now(),
      duration: 160,
      step: (e, p) => model.scale.set(base * (1 + Math.sin(p * Math.PI) * 0.15), base * (1 - Math.sin(p * Math.PI) * 0.2), base),
      done: () => {
        model.scale.setScalar(base);
        model.userData.squash = false;
      },
    });
  }

  glide(model, [tx, tz], facing, time) {
    const [fx, fz] = [model.position.x, model.position.z];
    const from = model.rotation.y;
    const to = nearestAngle(from, ANGLE[facing]);
    if (fx === tx && fz === tz && Math.abs(to - from) < 1e-3) return;
    const moving = fx !== tx || fz !== tz;
    this.retween(model, time, (e, p) => {
      model.position.x = fx + (tx - fx) * e;
      model.position.z = fz + (tz - fz) * e;
      model.position.y = moving && !reducedMotion.matches ? Math.sin(p * Math.PI) * 0.12 : 0;
      model.rotation.y = from + (to - from) * Math.min(1, e * 1.6);
    });
  }

  // one movement per model at a time: a new tick takes over from where the last one is
  retween(model, duration, step, done = () => {}) {
    const old = model.userData.tween;
    if (old && this.tweens.delete(old)) old.done();
    const time = reducedMotion.matches ? Math.min(duration, 40) : duration;
    const tween = {
      start: performance.now(),
      duration: time,
      step,
      done: () => {
        if (model.userData.tween === tween) model.userData.tween = null;
        done();
      },
    };
    model.userData.tween = tween;
    this.tweens.add(tween);
  }

  async play(event) {
    const d = this.duration;
    const monkey = this.monkey;
    this.mood.hidden = true;
    if (this.grin || monkey?.userData.happy) this.unsmile(); // a new run: the face goes back to normal
    if (!QUIET.has(event.type)) animationExporter.note(event); // the clip's action and events
    const previous = this.lastEvent; // a walk that goes on needs no new wind-up
    if (!QUIET.has(event.type)) this.lastEvent = event.type;
    if (this.turnedToUs) {
      // it turned to us to celebrate; back to its own way, standing up, head straight
      monkey.rotation.set(0, ANGLE[this.facing], 0);
      monkey.userData.head.rotation.x = 0;
      this.turnedToUs = false;
      this.lookUp = 0;
    }
    if (QUIET.has(event.type)) return;
    this.arms ??= new Map();
    switch (event.type) {
      case "reach": {
        // a long arm grows towards its tip and stays out until its grab comes back
        const [fx, fz] = this.position;
        const [tx, tz] = event.to;
        const length = Math.hypot(tx - fx, tz - fz) || 0.3;
        const arm = mesh(new THREE.CylinderGeometry(0.05, 0.07, 1, 6), 0xd81b60);
        arm.rotation.z = Math.PI / 2;
        arm.rotation.y = -Math.atan2(tz - fz, tx - fx);
        arm.rotation.order = "YXZ";
        this.board.add(arm);
        this.arms.get(event.arm)?.parent?.remove(this.arms.get(event.arm));
        this.arms.set(event.arm, arm);
        await this.tween(d, (e) => {
          const reach = Math.max(length * e, 0.01);
          arm.scale.set(1, reach, 1);
          arm.position.set(fx + ((tx - fx) * e) / 2, 0.12, fz + ((tz - fz) * e) / 2);
        });
        break;
      }
      case "fly": {
        const [fx, fz] = this.position;
        const [tx, tz] = event.to;
        this.position = event.to;
        await this.tween(d * 1.6, (e, p) => {
          monkey.position.x = fx + (tx - fx) * e;
          monkey.position.z = fz + (tz - fz) * e;
          monkey.position.y = Math.sin(p * Math.PI) * 1.2;
        });
        break;
      }
      case "smash": {
        // a big thump: the rock shakes, then breaks into pieces that fly and fade
        const key = event.at.join(",");
        const rock = this.rocks.get(key);
        this.rocks.delete(key);
        const [x, z] = event.at;
        await this.tween(d * 0.6, (_, p) => {
          monkey.rotation.x = Math.sin(p * Math.PI) * 0.35;
          if (rock) rock.position.x = x + Math.sin(p * Math.PI * 8) * 0.04;
        });
        rock?.parent?.remove(rock);
        const bits = [0, 1, 2, 3, 4].map((i) => {
          const bit = at(lumpy(0.09, 0x9e9a93, i + 7), x, 0.2, z);
          this.board.add(bit);
          return [bit, Math.cos(i * 1.3) * 0.6, Math.sin(i * 1.3) * 0.6];
        });
        await this.tween(Math.max(d * 1.4, 300), (e, p) => {
          for (const [bit, dx, dz] of bits) {
            bit.position.set(x + dx * e, 0.2 + Math.sin(p * Math.PI) * 0.5, z + dz * e);
            bit.scale.setScalar(Math.max(1 - p, 0.01));
          }
        });
        for (const [bit] of bits) bit.parent?.remove(bit);
        break;
      }
      case "drink": {
        // head down to the water; the water sinks away and grass is left
        const key = event.at.join(",");
        const water = this.tiles.get(key);
        const head = monkey.userData.head;
        await this.tween(d * 0.6, (e) => (head.rotation.x = 0.5 * e));
        await this.tween(d * 1.2, (e) => {
          if (water) water.scale.y = Math.max(1 - e, 0.05);
        });
        const [x, y] = event.at;
        this.replaceTile(key, this.makeTile(undefined, this.groundColors[(x + y) % 2 ? 0 : 1]), x, y);
        await this.tween(d * 0.5, (e) => (head.rotation.x = 0.5 * (1 - e)));
        break;
      }
      case "jump": {
        const [fx, fz] = this.position;
        const [tx, tz] = event.to;
        this.position = event.to;
        await this.tween(d * 1.6, (e, p) => {
          monkey.position.x = fx + (tx - fx) * e;
          monkey.position.z = fz + (tz - fz) * e;
          monkey.position.y = Math.sin(p * Math.PI) * 0.9;
          monkey.rotation.x = Math.sin(p * Math.PI * 2) * -0.3;
        });
        monkey.position.y = 0;
        monkey.rotation.x = 0;
        break;
      }
      case "gallop": {
        // quick bounding strides, a little hop on each square, higher over the water
        const [fx, fz] = this.position;
        const [tx, tz] = event.to;
        const squares = Math.max(Math.abs(tx - fx), Math.abs(tz - fz), 1);
        this.position = event.to;
        await this.tween(d * (0.6 + squares * 0.35), (e, p) => {
          monkey.position.x = fx + (tx - fx) * p;
          monkey.position.z = fz + (tz - fz) * p;
          monkey.position.y = Math.abs(Math.sin(p * Math.PI * squares)) * 0.3 + Math.sin(p * Math.PI) * 0.2;
          monkey.rotation.x = Math.sin(p * Math.PI * squares * 2) * 0.12;
        });
        monkey.position.y = 0;
        monkey.rotation.x = 0;
        break;
      }
      case "roar": {
        // head up, a big roar; the guards' lamps on that line hop away and fade
        const head = monkey.userData.head;
        this.say("ROAR!");
        await this.tween(d, (e) => {
          head.rotation.x = -0.4 * e;
          monkey.scale.setScalar(1 + 0.12 * e);
        });
        const lamps = event.scared.map(([x, y]) => [`${x},${y}`, this.lamps.get(`${x},${y}`)]);
        await this.tween(Math.max(d * 1.5, 300), (e) => {
          for (const [, lamp] of lamps) {
            if (!lamp) continue;
            lamp.position.y = Math.sin(e * Math.PI) * 0.6;
            lamp.scale.setScalar(Math.max(1 - e, 0.01));
          }
        });
        for (const [key, lamp] of lamps) {
          lamp?.parent?.remove(lamp);
          this.lamps.delete(key);
          const [x, y] = key.split(",").map(Number);
          this.replaceTile(key, this.makeTile(undefined, this.groundColors[(x + y) % 2 ? 0 : 1]), x, y);
        }
        await this.tween(d * 0.6, (e) => {
          head.rotation.x = -0.4 * (1 - e);
          monkey.scale.setScalar(1.12 - 0.12 * e);
        });
        this.hideBubble();
        break;
      }
      case "push": {
        // lean into the rock and shove it one square; into water it sinks and fills it
        const fromKey = event.from.join(",");
        const rock = this.rocks.get(fromKey);
        this.rocks.delete(fromKey);
        const [fx, fz] = event.from;
        const [tx, tz] = event.to;
        const [ax, az] = this.position;
        await this.tween(d * 0.5, (e) => {
          monkey.position.x = ax + (fx - ax) * 0.25 * e;
          monkey.position.z = az + (fz - az) * 0.25 * e;
          monkey.rotation.x = 0.25 * e;
        });
        await this.tween(d * 1.2, (e) => {
          if (rock) {
            rock.position.x = fx + (tx - fx) * e;
            rock.position.z = fz + (tz - fz) * e;
            rock.rotation.z = (tx - fx) * -e * 0.6;
            rock.rotation.x = (tz - fz) * e * 0.6;
          }
        });
        if (event.fill) {
          await this.tween(d, (e) => {
            if (rock) rock.position.y = -0.5 * e;
          });
          rock?.parent?.remove(rock);
          const key = event.to.join(",");
          this.replaceTile(key, this.makeTile(undefined, 0xb0a48a), tx, tz); // the filled water: packed stones
        } else if (rock) {
          this.rocks.set(event.to.join(","), rock);
        }
        await this.tween(d * 0.5, (e) => {
          monkey.position.x = ax + (fx - ax) * 0.25 * (1 - e);
          monkey.position.z = az + (fz - az) * 0.25 * (1 - e);
          monkey.rotation.x = 0.25 * (1 - e);
        });
        break;
      }
      case "block":
        this.say("⏳");
        await wait(d * 2);
        this.hideBubble();
        break;
      case "move": {
        if (this.hidden) {
          monkey.scale.set(1, 1, 1);
          this.hidden = false;
        }
        const [fx, fz] = this.position;
        const [tx, tz] = event.to;
        this.position = event.to;
        const left = this.nudged; // the item the monkey stood by goes back to its square
        this.nudged = null;
        if (left && this.items.get(left.key) === left.item) {
          const { item, x, z } = left;
          const sx = item.position.x;
          const sz = item.position.z;
          this.tween(d, (e) => {
            item.position.x = sx + (x - sx) * e;
            item.position.z = sz + (z - sz) * e;
          });
        }
        const fast = event.slide || event.sprint || event.charge;
        // a penguin slides on its belly and a tiger swims low in the water: no hops
        const walking = !(event.slide || event.swim);
        const motion = monkey.userData.motion || motionOf("");
        const head = monkey.userData.head;
        const tail = monkey.userData.tail;
        const squash = motion.squashFactor;
        if (event.slide) monkey.rotation.x = 0.9;
        if (event.charge) monkey.rotation.x = 0.2; // head down
        // anticipation: from standing still, a small dip and squash with the weight back
        const fromRest = walking && previous !== "move";
        if (walking && monkey.userData.rig) {
          // a realistic animal walks on its legs (gait.js): the body glides, the gait cycle
          // follows where it is, so a standing foot stays put; no hop, no squash, no lean
          await this.realWalk(event, [fx, fz], [tx, tz], fromRest, fast ? d * 0.6 : d);
        } else if (fromRest) {
          await this.tween(frames(motion.anticipationFrames), (e) => {
            const k = Math.sin((e * Math.PI) / 2);
            monkey.position.y = -motion.stepDipY * k;
            monkey.scale.set(1 + squash * 0.5 * k, 1 - squash * k, 1 + squash * 0.5 * k);
            if (!event.charge) monkey.rotation.x = -0.06 * k;
          });
        }
        // the step: eased, a bounce, a roll to the stepping side; the head counterbalances
        // and nods, the tail swings, both a few frames behind the body (motion.js stepPose)
        if (!(walking && monkey.userData.rig)) {
        this.stepSide = -(this.stepSide || 1);
        const side = this.stepSide;
        const stepMs = fast ? d * 0.6 : d;
        await this.tween(stepMs, (e, p) => {
          const pose = stepPose(e, side, motion, stepMs);
          monkey.position.x = fx + (tx - fx) * e;
          monkey.position.z = fz + (tz - fz) * e;
          if (event.swim) monkey.position.y = -0.18;
          else if (!walking) monkey.position.y = 0;
          else monkey.position.y = pose.y - (fromRest ? motion.stepDipY * (1 - p) ** 2 : 0);
          if (!walking) return;
          if (fromRest) {
            const k = (1 - p) ** 2;
            monkey.scale.set(1 + squash * 0.5 * k, 1 - squash * k, 1 + squash * 0.5 * k);
          }
          if (!event.charge) monkey.rotation.x = fromRest ? -0.06 * (1 - p) : 0;
          monkey.rotation.z = pose.roll;
          if (head) {
            head.rotation.z = pose.headRoll;
            head.rotation.x = pose.headNod;
          }
          if (tail) tail.userData.extra = pose.tail;
        });
        if (!event.slide) monkey.rotation.x = 0;
        if (!event.swim) monkey.position.y = 0;
        if (walking) {
          // follow-through: the head and tail overshoot a little and settle (not waited for:
          // the next step simply takes over)
          monkey.scale.setScalar(1);
          this.settleTo(monkey.rotation, "z", 4);
          if (head) {
            this.settleTo(head.rotation, "z", 6, motion.overshoot);
            this.settleTo(head.rotation, "x", 6, motion.overshoot * 0.6);
          }
          if (tail) this.settleTo(tail.userData, "extra", 8, motion.overshoot * 1.5);
        }
        }
        // an item under the monkey would be hidden inside it: slide it out in front of its feet
        const here = this.items.get(`${tx},${tz}`);
        if (here) {
          this.nudged = { key: `${tx},${tz}`, item: here, x: tx, z: tz };
          const [dx, dz] = STEP[this.facing];
          const sx = here.position.x;
          const sz = here.position.z;
          await this.tween(Math.max(d * 0.5, 120), (e) => {
            here.position.x = sx + (tx + dx * 0.42 - sx) * e;
            here.position.z = sz + (tz + dz * 0.42 - sz) * e;
          });
        }
        break;
      }
      case "swing": {
        const [fx, fz] = this.position;
        const [tx, tz] = event.to;
        this.position = event.to;
        await this.tween(d * 2, (e, p) => {
          monkey.position.x = fx + (tx - fx) * e;
          monkey.position.z = fz + (tz - fz) * e;
          monkey.position.y = Math.sin(p * Math.PI) * 0.9;
        });
        break;
      }
      case "climb": {
        const key = event.at.join(",");
        const item = this.items.get(key);
        const [x, z] = event.at;
        const [fx, fz] = this.position;
        const climb = (e) => {
          monkey.position.x = fx + (x - fx) * 0.45 * e;
          monkey.position.z = fz + (z - fz) * 0.45 * e;
          monkey.position.y = e * 0.9;
        };
        await this.tween(d * 1.2, climb);
        if (item) {
          this.remember(event.item);
          this.say(`+1 ${ITEM_EMOJI[this.level.pack.items[event.item]] || "⭐"}`);
          const start = item.position.clone();
          await this.tween(Math.max(d, 260), (e) => {
            item.position.y = start.y + e * 0.4;
            item.scale.setScalar(1 - e);
          });
          item.parent?.remove(item);
          this.items.delete(key);
          this.hideBubble();
        }
        await this.tween(d * 1.2, (e) => climb(1 - e));
        break;
      }
      case "build": {
        const key = event.at.join(",");
        const old = this.tiles.get(key);
        const bridge = this.makeTile("=");
        bridge.position.set(event.at[0], 0.4, event.at[1]);
        this.board.add(bridge);
        await this.tween(d * 1.5, (e) => (bridge.position.y = 0.4 - e * 0.45));
        if (old) this.board.remove(old);
        this.tiles.set(key, bridge);
        break;
      }
      case "crack": {
        const tile = this.tiles.get(event.at.join(","));
        const color = tile?.material.color.clone();
        await this.tween(700, (_, p) => {
          if (tile) tile.material.color.setRGB(1, 0.6 + 0.4 * (1 - Math.sin(p * Math.PI)), 0.6);
          monkey.rotation.z = Math.sin(p * Math.PI * 6) * 0.12 * (1 - p);
        });
        if (tile && color) tile.material.color.copy(color);
        break;
      }
      case "hide":
        await this.tween(d, (e) => monkey.scale.set(1, 1 - e * 0.4, 1));
        this.hidden = true;
        break;
      case "turn": {
        const from = monkey.rotation.y;
        let delta = (ANGLE[event.facing] - from) % (Math.PI * 2);
        if (delta > Math.PI) delta -= Math.PI * 2;
        if (delta < -Math.PI) delta += Math.PI * 2;
        this.facing = event.facing;
        if (monkey.userData.rig) {
          // a realistic animal steps round on the spot as it turns
          const gait = gaitOf(monkey, monkey.userData.motion?.archetype);
          const start = this.walkCycle || 0;
          await this.tween(d * 1.1, (e, p) => {
            monkey.rotation.y = from + delta * e;
            walkPose(monkey, start + p, gait, { stride: 0, amount: Math.sin(p * Math.PI) });
          });
          this.walkCycle = start + 1;
          const back = restBlend(monkey);
          this.tween(frames(6), back);
          break;
        }
        await this.tween(d * 0.8, (e) => (monkey.rotation.y = from + delta * e));
        break;
      }
      case "grab": {
        const key = event.at.join(",");
        const item = this.items.get(key);
        if (event.arm !== undefined) {
          const arm = this.arms.get(event.arm);
          const [fx, fz] = this.position;
          const [tx, tz] = event.at;
          const length = Math.hypot(tx - fx, tz - fz) || 0.3;
          const start = item?.position.clone();
          await this.tween(d, (e) => {
            const left = 1 - e;
            if (arm) {
              arm.scale.set(1, Math.max(length * left, 0.01), 1);
              arm.position.set(fx + ((tx - fx) * left) / 2, 0.12, fz + ((tz - fz) * left) / 2);
            }
            if (item && event.item && start) {
              item.position.x = start.x + (fx - start.x) * e;
              item.position.z = start.z + (fz - start.z) * e;
            }
          });
          arm?.parent?.remove(arm);
          this.arms.delete(event.arm);
          if (item && event.item) {
            this.remember(event.item);
            item.parent?.remove(item);
            this.items.delete(key);
          }
          break;
        }
        if (event.item && item && monkey.userData.rig?.neck) {
          await this.realGrab(item, event.item, key);
        } else if (event.item && item) {
          this.remember(event.item);
          // a lean back (anticipation), a crisp reach down, a short hold so the pickup reads,
          // then lift the item high above the head, show "+1" and tuck it away; slow enough
          // to see even at the fastest speed (food is eaten when the level is solved)
          const slow = Math.max(d, 260);
          const motion = monkey.userData.motion || motionOf("");
          const start = item.position.clone();
          await this.tween(frames(motion.anticipationFrames + 1), (e) => (monkey.rotation.x = -0.08 * Math.sin((e * Math.PI) / 2)));
          await this.tween(slow * 0.5, (e) => (monkey.rotation.x = -0.08 + 0.53 * e));
          await wait(frames(3));
          await this.tween(slow, (e) => {
            monkey.rotation.x = 0.45 * (1 - e);
            item.position.x = start.x + (monkey.position.x - start.x) * e;
            item.position.z = start.z + (monkey.position.z - start.z) * e;
            item.position.y = e * 1.25;
            item.scale.setScalar(1 + e * 0.4);
          });
          this.say(`+1 ${ITEM_EMOJI[this.level.pack.items[event.item]] || "⭐"}`);
          await wait(slow * 1.2);
          this.hideBubble();
          await this.tween(slow * 0.5, (e) => {
            item.position.y = 1.25 - e * 0.7;
            item.scale.setScalar(1.4 * (1 - e));
          });
          item.parent?.remove(item);
          this.items.delete(key);
          // follow-through: straightening up, the body rocks back a touch and settles
          const back = motion.overshoot;
          this.tween(frames(7), (e) => (monkey.rotation.x = -back * Math.sin(e * Math.PI) * (1 - e)));
        } else {
          await this.missed(event);
        }
        break;
      }
      case "say":
        this.say(event.text);
        await wait(d * 4);
        this.hideBubble();
        break;
      case "bump": {
        const x = monkey.position.x;
        const z = monkey.position.z;
        const [dx, dz] = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }[this.facing];
        await this.tween(650, (_, p) => {
          const push = Math.sin(p * Math.PI) * 0.25 * (1 - p);
          monkey.position.x = x + dx * push;
          monkey.position.z = z + dz * push;
          monkey.rotation.z = Math.sin(p * Math.PI * 6) * 0.15 * (1 - p);
        });
        break;
      }
      case "sense": {
        const head = monkey.userData.head;
        await this.tween(d * 0.8, (_, p) => (head.rotation.x = Math.sin(p * Math.PI) * 0.35));
        break;
      }
      default:
        await wait(d / 2);
    }
  }
}
