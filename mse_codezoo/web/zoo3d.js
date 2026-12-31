// "My zoo" in 3D (app.js openZoo): the animal in a small world of its own, drawn by the same
// stage as the playground (its look, light, detail, clothes and paint), with what the child
// achieved standing in it (rewards.js; a sticker without a thing of its own is a round badge). A sticker keeps its place as in the flat habitat, in hundredths across
// and down the picture, so both views show the same zoo; the buttons over the badges (app.js)
// take the taps, the keyboard and the voice numbers.

import * as THREE from "./vendor/three/three.module.min.js";
import { addMarks, dabAt, radiusOf, rubOut, spots } from "./bodypaint.js";
import { Stage3D, soft, webglAvailable } from "./stage3d.js";
import { PITCH, TURN } from "./portrait.js";
import { makeReward, rewardOf } from "./rewards.js";
import { bodyParts, clothesColours, colourOf, coloursOf, partsOf } from "./wardrobe.js";

const SIZE = [5, 2]; // squares: wide, as the habitat is
const GROWN = 2.1; // the animal is what is looked at here: bigger than on a board,
const TALLEST = 1.75; // but not taller than this, with its horns or ears (a giraffe)
const RADIUS = 0.34;
const START = { turn: -0.45, tilt: -0.55 }; // at first: its face and clothes, not the top of its head
const MOST_TILT = Math.PI / 2; // seen from right above or right below
const LIGHTER = new THREE.Color(0xffffff);
const DARKER = new THREE.Color(0x222222);
const EDGE = 0.45; // how far past the squares a badge may still stand

const faces = new Map(); // emoji -> its picture, shared by every badge with it
function face(emoji) {
  if (!faces.has(emoji)) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const g = canvas.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 256, 256);
    g.font = '150px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(emoji, 128, 138);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    faces.set(emoji, texture);
  }
  return faces.get(emoji);
}

let shapes = null; // the same for every badge
function makeBadge(emoji) {
  shapes ??= {
    coin: new THREE.CylinderGeometry(RADIUS, RADIUS, 0.07, 40).rotateX(Math.PI / 2),
    picture: new THREE.CircleGeometry(RADIUS * 0.88, 40),
    rim: new THREE.MeshStandardMaterial({ color: 0xf2b84b, roughness: 0.4 }),
  };
  const badge = new THREE.Group();
  const coin = new THREE.Mesh(shapes.coin, shapes.rim);
  coin.castShadow = true;
  badge.add(coin);
  const material = new THREE.MeshBasicMaterial({ map: face(emoji), toneMapped: false });
  for (const side of [1, -1]) {
    const picture = new THREE.Mesh(shapes.picture, material);
    picture.position.z = side * 0.037;
    if (side < 0) picture.rotation.y = Math.PI;
    badge.add(picture);
  }
  badge.userData.material = material;
  return badge;
}

export class Zoo3D {
  constructor(container) {
    if (!webglAvailable()) throw new Error("no WebGL");
    this.container = container;
    this.stage = new Stage3D(container);
    this.stage.forExport = false; // Settings: Export records the playground's animal
    this.badges = new Map(); // sticker id -> its badge
    this.ray = new THREE.Raycaster();
    this.tick = this.tick.bind(this);
    // The stage frames the whole habitat: that view is kept as `whole`. Closer, the camera moves
    // from there towards the animal. A sticker's place is always in the whole view.
    this.whole = this.stage.camera.clone();
    this.near = { now: 0, wanted: 0 };
    const place = this.stage.placeCamera.bind(this.stage);
    this.stage.placeCamera = () => {
      place();
      this.whole.copy(this.stage.camera);
      this.whole.updateMatrixWorld();
      this.placed = false;
    };
  }

  // closer to the animal (by > 0) or back
  zoom(by) {
    this.near.wanted = Math.max(0, Math.min(1, this.near.wanted + by));
  }

  settleCamera(still) {
    const { near, whole } = this;
    const rest = near.wanted - near.now;
    near.now = still || Math.abs(rest) < 0.002 ? near.wanted : near.now + rest * 0.2;
    const { camera } = this.stage;
    const aim = new THREE.Vector3(this.home.x, this.home.y + this.middle, this.home.z);
    camera.position.lerpVectors(whole.position, aim, near.now * 0.68);
    camera.quaternion.copy(whole.quaternion);
    if (near.now > 0) {
      const closer = camera.clone();
      closer.lookAt(aim);
      camera.quaternion.slerp(closer.quaternion, near.now);
    }
    camera.updateMatrixWorld();
  }

  // a point of the picture as it is now, as a place in the whole view
  placeOf([across, down], id = null) {
    if (this.near.now === 0) return [across, down];
    const { reward, tall } = this.badges.get(id)?.userData ?? {};
    const seen = this.pointAt([across, down], this.stage.camera, reward ? tall / 2 : undefined).project(this.whole);
    return [(seen.x + 1) * 50, (1 - seen.y) * 50];
  }

  // pack: the animal's, as a level has it
  open(pack) {
    const world = { size: SIZE, position: [(SIZE[0] - 1) / 2, (SIZE[1] - 1) / 2], facing: "south", terrain: [], items: [], walls: [] };
    this.show([]);
    this.point(null);
    this.stage.load({ id: "my-zoo", title: "", pack, world, goal: null }, world, null);
    const high = new THREE.Box3().setFromObject(this.stage.monkey).max.y;
    this.stage.monkey.scale.setScalar(Math.min(GROWN, TALLEST / high));
    // where it stands, and how high its middle is
    this.home = new THREE.Vector3((SIZE[0] - 1) / 2, 0, SIZE[1] - 1.1); // near the front: room above it
    this.middle = new THREE.Box3().setFromObject(this.stage.monkey).getCenter(new THREE.Vector3()).y;
    this.start = START;
    this.pose = { ...START };
    this.wanted = { ...START };
    this.picture = null;
    this.size = this.stage.monkey.scale.x;
    this.near = { now: 0, wanted: 0 };
    this.pace = undefined;
    if (!this.on) requestAnimationFrame(this.tick);
    this.on = true;
  }

  close() {
    this.point(null);
    this.on = false;
    this.stage.detach();
  }

  // Turned (sideways) and tilted (up and down) by so many radians, whichever way it faces now:
  // every side of it can be seen, also from above and below. `smooth`: it glides there.
  rotate(sideways, down, { smooth = false } = {}) {
    this.wanted.turn += sideways;
    this.wanted.tilt = Math.max(-MOST_TILT, Math.min(MOST_TILT, this.wanted.tilt + down));
    if (!smooth) Object.assign(this.pose, this.wanted);
  }

  // the side of the animal that is seen now: where it looks
  side() {
    return Math.sin(this.wanted.turn) > 0 ? "right" : "left";
  }

  // From the flat view: the animal stands where its picture (portrait.js) was, as big and turned the
  // same way. picture: {side, x, bottom, size}, where it
  // looks, and its middle, foot and side in parts of the habitat's height
  // (x from the habitat's middle). Kept when the window changes.
  standAs(picture) {
    this.picture = picture;
    this.placed = false;
    this.start = null;
  }

  // moved and sized until it covers the picture
  place() {
    this.placed = true;
    const { whole, picture, stage } = this;
    const pitch = Math.asin(-whole.getWorldDirection(new THREE.Vector3()).y);
    const first = !this.start;
    this.start = { turn: TURN[picture.side], tilt: PITCH - pitch };
    if (first) Object.assign(this.pose, this.start);
    if (first) Object.assign(this.wanted, this.start);
    const now = { pose: { ...this.pose }, wanted: { ...this.wanted } };
    Object.assign(this.pose, this.start);
    Object.assign(this.wanted, this.start);
    const right = new THREE.Vector3().setFromMatrixColumn(whole.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(whole.matrixWorld, 1);
    const animal = stage.monkey;
    const high = 2 * Math.tan(THREE.MathUtils.degToRad(whole.fov) / 2);
    const point = new THREE.Vector3();
    for (let i = 0; i < 5; i++) {
      this.settleAnimal(true);
      animal.updateMatrixWorld(true);
      let [left, far, low, top] = [Infinity, -Infinity, Infinity, -Infinity];
      animal.traverse((part) => {
        const places = !part.isInstancedMesh && part.isMesh && part.visible && part.geometry.attributes.position;
        for (let n = 0; places && n < places.count; n++) {
          point.fromBufferAttribute(places, n).applyMatrix4(part.matrixWorld).project(whole);
          const x = (point.x / 2) * whole.aspect;
          left = Math.min(left, x);
          far = Math.max(far, x);
          low = Math.min(low, point.y / 2);
          top = Math.max(top, point.y / 2);
        }
      });
      const bigger = picture.size / Math.max(far - left, top - low);
      if (!Number.isFinite(bigger)) break;
      const deep = animal.position.distanceTo(whole.position) * high; // the picture's height, there
      this.home.addScaledVector(right, (picture.x - (left + far) / 2) * deep);
      this.home.addScaledVector(up, (0.5 - picture.bottom - low) * deep);
      this.size *= bigger;
      this.middle *= bigger;
    }
    Object.assign(this.pose, now.pose);
    Object.assign(this.wanted, now.wanted);
  }

  // as it stood at first, the short way round
  straighten() {
    this.pose.turn = Math.atan2(Math.sin(this.pose.turn), Math.cos(this.pose.turn));
    this.wanted = { ...this.start };
    this.near.wanted = 0;
  }

  // The animal turns round its middle, not its feet, and rises a little when tilted, so that it
  // stays in the middle of the picture and out of the ground. Set for each frame: a new look
  // (clothes, paint) is a new model.
  settleAnimal(still) {
    const { pose, wanted, home } = this;
    for (const way of ["turn", "tilt"]) {
      const rest = wanted[way] - pose[way];
      pose[way] = still || Math.abs(rest) < 0.002 ? wanted[way] : pose[way] + rest * 0.2;
    }
    const animal = this.stage.monkey;
    animal.rotation.set(pose.tilt, pose.turn, 0, "XYZ"); // the tilt is towards the child, whatever the turn
    const middle = new THREE.Vector3(0, this.middle, 0);
    const moved = middle.clone().applyEuler(animal.rotation);
    animal.scale.setScalar(this.size);
    animal.position.copy(home).add(middle).sub(moved);
    animal.position.y += Math.abs(Math.sin(pose.tilt)) * this.middle * 0.3;
    // two jumps when something is played with
    const glad = this.joy === undefined ? 1 : (performance.now() - this.joy - 250) / 900;
    if (glad > 0 && glad < 1 && !still) animal.position.y += Math.abs(Math.sin(glad * Math.PI * 2)) * 0.32;
  }

  // the animal's colours before any paint, the biggest first
  colours() {
    return coloursOf(this.stage.monkey);
  }

  // --- drawing on the animal (bodypaint.js) ---
  // the first thing at this point of the page that belongs to the animal
  hitAt(x, y) {
    const box = this.container.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), this.stage.camera);
    return this.ray.intersectObject(this.stage.monkey, true)[0] ?? null;
  }

  onAnimal({ clientX, clientY }) {
    return Boolean(this.hitAt(clientX, clientY));
  }

  // A line being drawn: go(event) for each move, end() gives its places. Dabs are set close
  // enough together that they touch, also when the mouse is quick.
  startMark({ c, s, t }, under) {
    const parts = bodyParts(this.stage.monkey);
    const p = [];
    let last = null;
    let undo = () => {};
    const box = this.container.getBoundingClientRect();
    const dab = (x, y) => {
      const hit = this.hitAt(x, y);
      const one = hit && dabAt(parts, hit);
      if (one) p.push(...one);
      return hit;
    };
    // how many pixels a dab is wide here
    const wide = (hit) => {
      const { camera } = this.stage;
      const far = hit.point.distanceTo(camera.position);
      const seen = (radiusOf(s, t) * this.stage.monkey.scale.x) / (far * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      return Math.max(2, (seen * box.height) / 2);
    };
    let step = 4;
    return {
      go: ({ clientX: x, clientY: y }) => {
        if (last) {
          const far = Math.hypot(x - last[0], y - last[1]);
          if (far < step * 0.7) return;
          const count = Math.min(60, Math.ceil(far / step));
          for (let i = 1; i <= count; i++) dab(last[0] + ((x - last[0]) * i) / count, last[1] + ((y - last[1]) * i) / count);
        } else {
          const hit = dab(x, y);
          if (hit) step = wide(hit) * (t === "spray" ? 0.7 : 0.45);
        }
        last = [x, y];
        if (!c) return; // the rubber leaves nothing
        undo();
        undo = this.showLine(parts, { c, s, t, p }, under);
      },
      end: () => {
        undo();
        return p;
      },
    };
  }

  // the line on the model as it stands now: put on as if it were at rest
  showLine(parts, line, under) {
    return addMarks(this.stage.monkey, parts, [line], { soft, first: under });
  }

  rubbedOut(lines, places, s) {
    return rubOut(bodyParts(this.stage.monkey), lines, places, s);
  }

  spots() {
    return spots(bodyParts(this.stage.monkey));
  }

  // Shows where a colour is on the animal: its parts blink in the picked colour
  // (null: nothing does). Parts that can't
  // be seen from here (a tail, the hooves behind) shine through the rest.
  point(colour, picked = "ffffff") {
    this.shade = new THREE.Color(`#${picked}`);
    if (colour === this.pointed) return;
    for (const { part, colour: own, sheet } of this.blinking || []) {
      part.material.color.copy(own);
      if (sheet) Object.assign(part.material, sheet, { needsUpdate: true });
      part.material.depthTest = true;
      part.renderOrder = 0;
    }
    this.pointed = colour;
    const parts = colour ? partsOf(this.stage.monkey, colour) : [];
    this.blinking = parts.map((part) => {
      const { material } = part;
      const own = { part, colour: material.color.clone() };
      if (material.map) {
        // a sheet with a drawing: plain while it blinks, or its own colour would mix in
        own.sheet = { map: material.map, emissiveMap: material.emissiveMap, emissiveIntensity: material.emissiveIntensity };
        Object.assign(material, { map: null, emissiveMap: null, emissiveIntensity: 0, needsUpdate: true });
      }
      return own;
    });
    // seen when a few places on it can be: one alone may be under a scarf
    const eye = this.stage.camera.position;
    const seen = parts.some((part) => {
      const { position } = part.geometry.attributes;
      const step = Math.max(1, Math.floor(position.count / 24));
      for (let i = 0; i < position.count; i += step) {
        const spot = part.localToWorld(new THREE.Vector3().fromBufferAttribute(position, i));
        this.ray.set(eye, spot.sub(eye).normalize());
        const [first] = this.ray.intersectObject(this.stage.monkey, true);
        if (first && parts.includes(first.object)) return true;
      }
      return false;
    });
    if (seen) return;
    for (const part of parts) {
      part.material.depthTest = false;
      part.renderOrder = 10;
    }
  }

  blink(now, still) {
    const strong = still ? 0.8 : 0.5 + 0.5 * Math.sin(now / 130);
    for (const { part, colour } of this.blinking || []) {
      // in the picked colour, as it would be; when it has that one already, lighter or darker
      const same = Math.hypot(colour.r - this.shade.r, colour.g - this.shade.g, colour.b - this.shade.b) < 0.12;
      const { l } = colour.getHSL({ h: 0, s: 0, l: 0 });
      part.material.color.copy(colour).lerp(same ? (l > 0.6 ? DARKER : LIGHTER) : this.shade, same ? strong * 0.6 : strong);
    }
  }

  clothesColours() {
    return clothesColours(this.stage.monkey);
  }

  // the colour (before any paint) of the animal's part at this point of the page, or null
  colourAt({ clientX, clientY }) {
    const box = this.container.getBoundingClientRect();
    const spot = new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2);
    this.ray.setFromCamera(spot, this.stage.camera);
    // eyes and the glass of glasses have no colour to paint: what is behind them has
    for (const { object } of this.ray.intersectObject(this.stage.monkey, true)) {
      const colour = colourOf(this.stage.monkey, object);
      if (colour) return colour;
    }
    return null;
  }

  // stickers: [{id, emoji, at: [across, down], node}], the ones that are in; node: its button
  show(stickers) {
    const wanted = new Set(stickers.map(({ id }) => id));
    for (const [id, thing] of this.badges) {
      if (wanted.has(id)) continue;
      this.stage.scene.remove(thing);
      thing.userData.material?.dispose();
      this.badges.delete(id);
    }
    for (const { id, emoji, at, node } of stickers) {
      if (!this.badges.has(id)) {
        const reward = rewardOf(id);
        const thing = reward ? makeReward(reward.thing, soft) : makeBadge(emoji);
        if (reward) {
          const size = new THREE.Box3().setFromObject(thing).getSize(new THREE.Vector3());
          Object.assign(thing.userData, { reward: true, tall: size.y, wide: Math.max(size.x, size.z) });
        }
        this.badges.set(id, thing);
        this.stage.scene.add(thing);
      }
      this.move(id, at);
      this.badges.get(id).userData.node = node;
    }
  }

  // while it is dragged; out of the picture it isn't drawn
  move(id, at) {
    const thing = this.badges.get(id);
    if (thing) thing.userData.at = at;
  }

  // The middle of a thing is on the line of sight through its place in the picture: on the ground
  // where that line meets it, else at the far edge or the near one. high: its middle over the ground
  pointAt([across, down], camera, high = RADIUS + 0.02) {
    this.ray.setFromCamera(new THREE.Vector2(across / 50 - 1, 1 - down / 50), camera);
    const { origin, direction } = this.ray.ray;
    const along = direction.y < 0 ? (high - origin.y) / direction.y : Infinity;
    const z = origin.z + direction.z * along;
    const far = -0.5 - EDGE;
    const near = SIZE[1] - 0.5 + EDGE;
    const reach = z >= far && z <= near ? along : ((z > near ? near : far) - origin.z) / direction.z;
    return direction.clone().multiplyScalar(reach).add(origin);
  }

  settle(thing) {
    const { at, node, reward, flies, tall, wide } = thing.userData;
    const [across, down] = at;
    thing.visible = across >= 0 && across <= 100 && down >= 0 && down <= 100;
    if (!thing.visible) return;
    const high = reward ? tall / 2 : undefined;
    const spot = this.pointAt(at, this.whole, high);
    if (reward) {
      // a balloon may float where it was put; the others stand on the meadow
      if (!flies || spot.y < high) spot.y = high;
      spot.x = Math.max(-0.5 - EDGE, Math.min(SIZE[0] - 0.5 + EDGE, spot.x));
      spot.y -= high;
    }
    thing.position.copy(spot);
    // its button lies over it, as big as it looks
    const { camera } = this.stage;
    const middle = spot.clone();
    if (reward) middle.y += high;
    const seen = middle.clone().project(camera);
    node.style.left = `${(seen.x + 1) * 50}%`;
    node.style.top = `${(1 - seen.y) * 50}%`;
    if (!reward) return;
    const pixels = this.container.clientHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * middle.distanceTo(camera.position));
    node.style.width = `${Math.max(44, wide * pixels * 0.85)}px`;
    node.style.height = `${Math.max(44, tall * pixels * 0.95)}px`;
  }

  // Tapped: the thing does what it can do, and the animal turns to it and jumps for joy
  play(id) {
    const thing = this.badges.get(id);
    if (!thing) return;
    const now = performance.now();
    thing.userData.since = now;
    this.joy = now;
    const animal = this.stage.monkey.position;
    const towards = Math.atan2(thing.position.x - animal.x, thing.position.z - animal.z);
    const { turn } = this.wanted;
    this.wanted.turn = turn + Math.atan2(Math.sin(towards - turn), Math.cos(towards - turn)); // the short way
  }

  // the life of a thing: always a little, and more while it plays
  enliven(thing, now, still) {
    const { reward, since, idle, play, quick = 0, long = 1500, goes } = thing.userData;
    if (!reward) return;
    let p = since === undefined ? 0 : (now - since) / long;
    if (p >= 1) {
      thing.userData.since = undefined;
      p = 0;
    }
    if (still) p = p ? 0.5 : 0; // less motion: it only shows what it does
    // a windmill turns faster while it plays, and goes on from where it is
    const { clock = now / 1000, last = now } = thing.userData;
    const pace = still ? 0 : 1 + quick * Math.sin(p * Math.PI);
    Object.assign(thing.userData, { clock: clock + ((now - last) / 1000) * pace, last: now });
    idle(clock);
    play(p);
    if (goes && p) {
      const animal = this.stage.monkey.position;
      const way = Math.sin(p * Math.PI) * 0.72;
      thing.position.x += (animal.x - thing.position.x) * way;
      thing.position.z += (animal.z + 0.35 - thing.position.z) * way;
    }
  }

  // under about 14 pictures a second for some seconds: onSlow() once
  watchPace(now) {
    const gap = now - (this.lastTick ?? now);
    this.lastTick = now;
    if (gap <= 0 || gap > 1000) return; // a hidden tab
    const pace = (this.pace ??= { count: 0, time: 0, told: false });
    pace.count += 1;
    pace.time += gap;
    if (pace.time < 4000) return;
    const slow = pace.time / pace.count > 70;
    Object.assign(pace, { count: 0, time: 0 });
    if (!slow || pace.told) return;
    pace.told = true;
    this.onSlow?.();
  }

  tick(now) {
    if (!this.on) return;
    this.watchPace(now);
    const still = document.documentElement.dataset.motion === "reduce";
    if (this.picture && !this.placed && this.container.clientHeight) this.place();
    this.settleAnimal(still);
    this.settleCamera(still);
    this.blink(now, still);
    let i = 0;
    for (const badge of this.badges.values()) {
      this.settle(badge);
      if (badge.userData.reward) {
        this.enliven(badge, now, still);
        continue;
      }
      // turned to the child, swaying a little so that it is seen to be round
      badge.lookAt(this.stage.camera.position);
      if (!still) badge.rotateY(Math.sin(now / 900 + i) * 0.35);
      i += 1;
    }
    requestAnimationFrame(this.tick);
  }
}
