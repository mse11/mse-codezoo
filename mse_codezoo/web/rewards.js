// What stands in "My zoo" for what was achieved: a finished module gives its own 3D thing, and so do
// the first level, the star goals and the paper cards (the server calls them stickers, profiles.py).
// Each has a small life of its own and does something when it is tapped (zoo3d.js); the flat zoo and
// the strip show its emoji.

import * as THREE from "./vendor/three/three.module.min.js";
import { t } from "./i18n.js";

let soft; // stage3d.js: the material of the picked style and detail

// --- small parts --------------------------------------------------------------------------------

function mesh(geometry, colour, [x, y, z] = [0, 0, 0], options) {
  const part = new THREE.Mesh(geometry, soft(colour, options));
  part.position.set(x, y, z);
  part.castShadow = true;
  part.receiveShadow = true;
  return part;
}
const ball = (r, colour, at, options) => mesh(new THREE.SphereGeometry(r, 24, 18), colour, at, options);
const tube = (r, h, colour, at, top = r, options) => mesh(new THREE.CylinderGeometry(top, r, h, 22), colour, at, options);
const cone = (r, h, colour, at, sides = 22) => mesh(new THREE.ConeGeometry(r, h, sides), colour, at);
const box = (w, h, d, colour, at, options) => mesh(new THREE.BoxGeometry(w, h, d), colour, at, options);
const ring = (r, thick, colour, at, options) => mesh(new THREE.TorusGeometry(r, thick, 10, 30), colour, at, options);
function group(...parts) {
  const all = new THREE.Group();
  all.add(...parts);
  return all;
}
function moved(node, [x, y, z], [rx = 0, ry = 0, rz = 0] = []) {
  node.position.set(x, y, z);
  node.rotation.set(rx, ry, rz);
  return node;
}
// n copies in a circle; make(i, angle) gives one, which is turned outwards
const around = (n, r, y, make) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return moved(make(i, a), [Math.sin(a) * r, y, Math.cos(a) * r], [0, a, 0]);
  });
function star(size, thick, colour, at = [0, 0, 0]) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? size * 0.45 : size;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    shape[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: size * 0.06, bevelThickness: size * 0.06, bevelSegments: 2 });
  return mesh(geometry.translate(0, 0, -thick / 2), colour, at, { gloss: true });
}
// idle(s): seconds; play(p): from 0 to 1 while it plays, 0 again after
const alive = (node, { idle = () => {}, play = () => {}, ...more } = {}) => Object.assign(node, { userData: { idle, play, ...more } });
const hump = (p) => Math.sin(p * Math.PI); // up and down once
const wave = (p, times) => Math.sin(p * Math.PI * 2 * times) * (1 - p);

const RED = 0xe5484d, BLUE = 0x3b82f6, YELLOW = 0xffc93c, GREEN = 0x4caf50, WHITE = 0xfdfdfd, WOOD = 0xa9713f, DARK = 0x5f4030, GREY = 0x9aa5b1, PINK = 0xff7fa8, PURPLE = 0x8e5cc9, ORANGE = 0xff9736, WATER = 0x4fc3f7;

// --- the things ---------------------------------------------------------------------------------

const BUILD = {
  ball() {
    const inside = group(ball(0.24, WHITE));
    for (const [i, colour] of [RED, BLUE, YELLOW, RED, BLUE, YELLOW].entries()) inside.add(mesh(new THREE.SphereGeometry(0.243, 12, 18, (i * Math.PI) / 3, Math.PI / 6), colour));
    inside.position.y = 0.24;
    // it rolls to the animal and back (zoo3d.js moves it)
    return alive(group(inside), {
      goes: true,
      play: (p) => {
        inside.rotation.z = -hump(p) * 9;
        inside.position.y = 0.24 + Math.abs(Math.sin(p * Math.PI * 4)) * 0.22 * (p ? 1 : 0);
      },
    });
  },
  carousel() {
    const top = group(cone(0.52, 0.28, RED, [0, 0.86, 0], 12), tube(0.52, 0.07, YELLOW, [0, 0.7, 0]), ball(0.06, YELLOW, [0, 1.03, 0]));
    const seats = around(5, 0.36, 0, (i) => group(tube(0.014, 0.6, GREY, [0, 0.4, 0]), moved(group(ball(0.09, [BLUE, PINK, GREEN, ORANGE, PURPLE][i]), ball(0.05, WHITE, [0.09, 0.08, 0])), [0, 0.32, 0])));
    const turning = group(top, ...seats);
    return alive(group(tube(0.55, 0.08, WOOD, [0, 0.04, 0]), tube(0.06, 0.8, WHITE, [0, 0.42, 0]), turning), {
      idle: (s) => {
        turning.rotation.y = s * 0.5;
        seats.forEach((seat, i) => (seat.children[1].position.y = 0.32 + Math.sin(s * 2 + i * 1.3) * 0.06));
      },
      play: (p) => (turning.scale.y = 1 + hump(p) * 0.08),
      quick: 6,
    });
  },
  balloons() {
    const bunch = [[RED, -0.2, 0.95, 0], [YELLOW, 0.2, 0.9, 0.05], [BLUE, 0, 1.12, -0.05], [GREEN, 0.05, 0.8, 0.18]].map(([colour, x, y, z]) => {
      const one = group(ball(0.17, colour, [x, y, z], { gloss: true }), mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, 0.12, 0), new THREE.Vector3(x, y - 0.17, z)), 1, 0.006, 5), DARK));
      one.children[0].scale.y = 1.15;
      return one;
    });
    return alive(group(box(0.2, 0.14, 0.2, PURPLE, [0, 0.07, 0]), ...bunch), {
      idle: (s) => bunch.forEach((one, i) => (one.rotation.z = Math.sin(s * 1.2 + i) * 0.07)),
      play: (p) => bunch.forEach((one, i) => (one.position.y = hump(p) * (0.25 + i * 0.09))),
    });
  },
  chest() {
    const lid = moved(group(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.62, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), WOOD, [0, 0, 0.2]), box(0.07, 0.03, 0.42, YELLOW, [-0.18, 0.19, 0.2]), box(0.07, 0.03, 0.42, YELLOW, [0.18, 0.19, 0.2])), [0, 0.3, -0.2]);
    const gold = around(7, 0.13, 0.3, () => ball(0.06, YELLOW, [0, 0, 0], { gloss: true }));
    return alive(group(box(0.62, 0.3, 0.4, WOOD, [0, 0.15, 0]), box(0.64, 0.05, 0.42, YELLOW, [0, 0.05, 0]), box(0.09, 0.11, 0.03, YELLOW, [0, 0.27, 0.21]), ...gold, lid), {
      play: (p) => {
        lid.rotation.x = -hump(p) * 1.5;
        gold.forEach((coin, i) => (coin.position.y = 0.3 - (p ? 0 : 0.05) + hump(p) * (0.2 + (i % 3) * 0.12)));
      },
    });
  },
  mailbox() {
    const flag = moved(group(box(0.02, 0.2, 0.03, RED, [0, 0.1, 0]), box(0.02, 0.08, 0.12, RED, [0, 0.19, 0.05])), [0.17, 0.62, 0.05], [1.5]);
    const letter = box(0.2, 0.13, 0.015, WHITE, [0, 0.68, 0.1]);
    const seal = ball(0.02, RED, [0, 0, 0.01]);
    letter.add(seal);
    return alive(group(tube(0.035, 0.55, WOOD, [0, 0.27, 0]), box(0.3, 0.2, 0.46, BLUE, [0, 0.62, 0]), mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.46, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), BLUE, [0, 0.72, 0]), flag, letter), {
      play: (p) => {
        flag.rotation.x = 1.5 - hump(p) * 1.5;
        letter.position.z = 0.1 + hump(p) * 0.38;
        letter.position.y = 0.68 + hump(p) * 0.18;
      },
    });
  },
  lights() {
    const lamps = [[RED, 0.86], [YELLOW, 0.7], [GREEN, 0.54]].map(([colour, y]) => ball(0.07, colour, [0, y, 0.09]));
    const show = (lit) => lamps.forEach((lamp, i) => lamp.scale.setScalar(i === lit ? 1.25 : 0.75));
    let playing = false;
    return alive(group(tube(0.04, 0.5, GREY, [0, 0.25, 0]), box(0.26, 0.54, 0.18, 0x30343c, [0, 0.7, 0]), tube(0.16, 0.05, GREY, [0, 0.025, 0]), ...lamps), {
      idle: (s) => !playing && show([0, 0, 1, 2, 2, 1][Math.floor(s) % 6]),
      play: (p) => {
        playing = p > 0;
        if (playing) show(Math.floor(p * 12) % 3);
      },
    });
  },
  windmill() {
    const blades = moved(group(ball(0.06, RED), ...[0, 1, 2, 3].map((i) => moved(group(box(0.13, 0.5, 0.02, WHITE, [0.05, 0.3, 0]), box(0.03, 0.56, 0.03, WOOD, [0, 0.29, 0])), [0, 0, 0], [0, 0, (i * Math.PI) / 2]))), [0, 0.88, 0.24]);
    return alive(group(tube(0.3, 0.8, 0xf2e3c6, [0, 0.4, 0], 0.2), cone(0.26, 0.26, RED, [0, 0.93, 0]), box(0.14, 0.24, 0.05, DARK, [0, 0.12, 0.28]), box(0.09, 0.09, 0.05, BLUE, [0, 0.5, 0.24]), blades), { idle: (s) => (blades.rotation.z = -s * 0.9), quick: 9 });
  },
  fountain() {
    const drops = around(10, 0.12, 0.62, () => ball(0.03, WATER, [0, 0, 0], { gloss: true }));
    const flow = (s, high) =>
      drops.forEach((drop, i) => {
        const p = (s * 0.8 + i / 10) % 1;
        const a = (i / 10) * Math.PI * 2;
        drop.position.set(Math.sin(a) * p * 0.34, 0.62 + Math.sin(p * Math.PI) * high - p * 0.4, Math.cos(a) * p * 0.34);
      });
    let high = 0.22;
    return alive(group(tube(0.48, 0.16, GREY, [0, 0.08, 0]), tube(0.42, 0.03, WATER, [0, 0.16, 0]), tube(0.06, 0.45, GREY, [0, 0.36, 0]), tube(0.1, 0.07, GREY, [0, 0.58, 0], 0.2), ...drops), { idle: (s) => flow(s, high), play: (p) => (high = 0.22 + hump(p) * 0.6) });
  },
  tent() {
    const flap = moved(group(mesh(new THREE.PlaneGeometry(0.24, 0.34).translate(0.12, 0, 0), WHITE, [0, 0, 0], { side: THREE.DoubleSide })), [-0.12, 0.19, 0.38]);
    const lamp = ball(0.05, YELLOW, [0, 0.72, 0]);
    return alive(group(moved(cone(0.52, 0.66, ORANGE, [0, 0, 0], 4), [0, 0.33, 0], [0, Math.PI / 4]), box(0.09, 0.03, 0.02, RED, [0, 0.46, 0.21]), box(0.03, 0.09, 0.02, RED, [0, 0.46, 0.21]), lamp, flap), {
      play: (p) => {
        flap.rotation.y = -hump(p) * 1.9;
        lamp.scale.setScalar(1 + hump(p) * 0.8);
      },
    });
  },
  basket() {
    const fruit = [[RED, -0.13, 0.05], [ORANGE, 0.12, 0.08], [GREEN, 0, -0.1], [YELLOW, 0.02, 0.14], [PURPLE, -0.1, -0.08]].map(([colour, x, z]) => ball(0.1, colour, [x, 0.3, z], { gloss: true }));
    return alive(group(tube(0.24, 0.28, WOOD, [0, 0.14, 0], 0.32), moved(ring(0.32, 0.03, DARK), [0, 0.28, 0], [Math.PI / 2]), moved(mesh(new THREE.TorusGeometry(0.29, 0.025, 8, 26, Math.PI), DARK), [0, 0.28, 0]), ...fruit), {
      play: (p) => fruit.forEach((one, i) => (one.position.y = 0.3 + Math.abs(Math.sin(p * Math.PI * 2 + i * 0.6)) * 0.4 * hump(p))),
    });
  },
  dolls() {
    const doll = (size, colour) => {
      const one = group(ball(0.2, colour, [0, 0.2, 0]), ball(0.14, colour, [0, 0.44, 0]), ball(0.1, 0xffe0c2, [0, 0.45, 0.06]), ball(0.02, DARK, [-0.04, 0.47, 0.155]), ball(0.02, DARK, [0.04, 0.47, 0.155]), ball(0.07, YELLOW, [0, 0.2, 0.15]));
      one.scale.setScalar(size);
      return one;
    };
    const all = [doll(1.15, RED), doll(0.85, BLUE), doll(0.6, GREEN), doll(0.4, PURPLE)];
    [-0.42, -0.02, 0.28, 0.5].forEach((x, i) => (all[i].position.x = x));
    return alive(group(...all), {
      play: (p) =>
        all.forEach((one, i) => {
          one.position.y = Math.max(0, Math.sin(p * Math.PI * 3 - i * 0.7)) * 0.3 * (p ? 1 : 0);
          one.rotation.y = p * Math.PI * 2;
        }),
    });
  },
  flowers() {
    const all = [[PINK, -0.36, 0], [YELLOW, -0.12, 0.1], [PURPLE, 0.12, -0.05], [RED, 0.36, 0.08]].map(([colour, x, z]) => {
      const bloom = moved(group(ball(0.06, YELLOW), ...Array.from({ length: 6 }, (_, k) => ball(0.055, colour, [Math.cos((k * Math.PI) / 3) * 0.09, Math.sin((k * Math.PI) / 3) * 0.09, 0]))), [0, 0.46, 0], [-0.4]);
      return moved(group(tube(0.015, 0.44, GREEN, [0, 0.24, 0]), ball(0.05, GREEN, [0.05, 0.2, 0]), bloom), [x, 0.06, z]);
    });
    return alive(group(box(1, 0.12, 0.4, WOOD, [0, 0.06, 0]), box(0.92, 0.04, 0.32, DARK, [0, 0.12, 0]), ...all), {
      idle: (s) => all.forEach((one, i) => (one.rotation.z = Math.sin(s * 1.3 + i) * 0.06)),
      play: (p) => all.forEach((one, i) => one.scale.setScalar(1 + Math.max(0, Math.sin(p * Math.PI * 2 - i * 0.5)) * 0.4 * (p ? 1 : 0))),
    });
  },
  house() {
    const door = moved(group(box(0.18, 0.32, 0.03, WOOD, [0.09, 0, 0]), ball(0.015, YELLOW, [0.15, 0, 0.03])), [-0.09, 0.17, 0.28]);
    const smoke = [0, 1, 2].map(() => ball(0.06, WHITE));
    return alive(group(box(0.7, 0.5, 0.55, 0xfff0cf, [0, 0.25, 0]), moved(cone(0.62, 0.38, RED, [0, 0, 0], 4), [0, 0.69, 0], [0, Math.PI / 4]), box(0.1, 0.26, 0.1, RED, [0.2, 0.8, -0.05]), box(0.13, 0.13, 0.03, WATER, [-0.24, 0.3, 0.28]), box(0.13, 0.13, 0.03, WATER, [0.24, 0.3, 0.28]), door, ...smoke), {
      idle: (s) =>
        smoke.forEach((puff, i) => {
          const p = (s * 0.3 + i / 3) % 1;
          puff.position.set(0.2 + p * 0.1, 0.95 + p * 0.45, -0.05);
          puff.scale.setScalar(0.4 + Math.sin(p * Math.PI) * 0.8);
        }),
      play: (p) => (door.rotation.y = -hump(p) * 1.7),
    });
  },
  garland() {
    const path = new THREE.CatmullRomCurve3([-0.6, -0.3, 0, 0.3, 0.6].map((x) => new THREE.Vector3(x, 0.98 - Math.cos((x / 0.6) * (Math.PI / 2)) * 0.2, 0)));
    const lamps = Array.from({ length: 9 }, (_, i) => ball(0.055, [RED, YELLOW, GREEN, BLUE, PINK][i % 5], path.getPointAt((i + 0.5) / 9).add(new THREE.Vector3(0, -0.05, 0)).toArray(), { gloss: true }));
    return alive(group(tube(0.03, 1, WOOD, [-0.6, 0.5, 0]), tube(0.03, 1, WOOD, [0.6, 0.5, 0]), mesh(new THREE.TubeGeometry(path, 30, 0.01, 6), DARK), ...lamps), {
      idle: (s) => lamps.forEach((lamp, i) => lamp.scale.setScalar(0.85 + Math.sin(s * 2.5 + i * 1.2) * 0.18)),
      play: (p) => lamps.forEach((lamp, i) => p && lamp.scale.setScalar(1 + Math.max(0, Math.sin(p * 20 - i)) * 0.8)),
    });
  },
  train() {
    const wheels = [];
    const wagon = (x, colour, engine) => {
      const one = group(box(0.3, 0.16, 0.24, colour, [0, 0.18, 0]));
      if (engine) one.add(tube(0.05, 0.16, DARK, [0.09, 0.33, 0]), box(0.13, 0.17, 0.22, colour, [-0.08, 0.33, 0]), ball(0.045, YELLOW, [0.16, 0.19, 0]));
      else one.add(ball(0.08, YELLOW, [-0.06, 0.28, 0]), ball(0.08, GREEN, [0.07, 0.28, 0]));
      for (const [dx, dz] of [[-0.09, 0.13], [0.09, 0.13], [-0.09, -0.13], [0.09, -0.13]]) {
        const wheel = mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 14).rotateX(Math.PI / 2), DARK, [dx, 0.075, dz]);
        wheels.push(wheel);
        one.add(wheel);
      }
      one.position.x = x;
      return one;
    };
    const train = group(wagon(0.36, RED, true), wagon(0, BLUE), wagon(-0.36, PURPLE));
    return alive(group(box(1.5, 0.02, 0.05, GREY, [0, 0.01, 0.13]), box(1.5, 0.02, 0.05, GREY, [0, 0.01, -0.13]), ...[-0.6, -0.3, 0, 0.3, 0.6].map((x) => box(0.07, 0.015, 0.38, WOOD, [x, 0.006, 0])), train), { play: (p) => (train.position.x = Math.sin(p * Math.PI * 2) * 0.24) });
  },
  rocket() {
    const fire = moved(cone(0.09, 0.3, ORANGE, [0, 0, 0]), [0, 0.02, 0], [Math.PI]);
    const ship = group(tube(0.15, 0.5, WHITE, [0, 0.42, 0]), cone(0.15, 0.28, RED, [0, 0.81, 0]), ball(0.07, WATER, [0, 0.52, 0.11]), ...around(3, 0.17, 0.24, () => box(0.03, 0.24, 0.16, RED)), fire);
    fire.visible = false;
    return alive(group(tube(0.32, 0.05, GREY, [0, 0.025, 0]), ship), {
      play: (p) => {
        ship.position.y = hump(p) ** 1.5 * 1.3;
        ship.rotation.y = p * Math.PI * 2;
        fire.visible = p > 0;
        fire.scale.y = 1 + Math.sin(p * 60) * 0.3;
      },
      long: 2200,
    });
  },
  stones() {
    const all = [[-0.45, 0.12], [-0.15, -0.12], [0.15, 0.12], [0.45, -0.12]].map(([x, z], i) => {
      const stone = tube(0.15, 0.07, [GREY, 0xb7c0ca][i % 2], [x, 0.035, z]);
      stone.add(...[[0, 0.035, 0.035, 0.05], [-0.06, 0.035, -0.04, 0.025], [0, 0.035, -0.06, 0.025], [0.06, 0.035, -0.04, 0.025]].map(([dx, y, dz, r]) => {
        const pad = ball(r, PINK, [dx, y, dz]);
        pad.scale.y = 0.3;
        return pad;
      }));
      return stone;
    });
    return alive(group(...all), { play: (p) => all.forEach((one, i) => (one.position.y = 0.035 + Math.max(0, Math.sin(p * Math.PI * 2.5 - i * 0.9)) * 0.22 * (p ? 1 : 0))) });
  },
  swing() {
    const seat = moved(group(tube(0.012, 0.6, DARK, [-0.16, -0.3, 0]), tube(0.012, 0.6, DARK, [0.16, -0.3, 0]), box(0.4, 0.035, 0.18, RED, [0, -0.61, 0])), [0, 0.92, 0]);
    const legs = [[-0.42, 0.25], [-0.42, -0.25], [0.42, 0.25], [0.42, -0.25]].map(([x, z]) => moved(tube(0.03, 0.98, WOOD), [x, 0.47, z / 1.6], [-Math.sign(z) * 0.32]));
    return alive(group(...legs, moved(tube(0.035, 0.95, WOOD), [0, 0.94, 0], [0, 0, Math.PI / 2]), seat), { idle: (s) => (seat.rotation.x = Math.sin(s * 1.6) * 0.14), play: (p) => (seat.position.z = wave(p, 3) * 0.12), quick: 1 });
  },
  signpost() {
    const arms = [[YELLOW, 0.72, 0.3], [BLUE, 0.52, -2.6], [PINK, 0.34, 0.9]].map(([colour, y, turn]) => moved(group(box(0.4, 0.13, 0.03, colour, [0.18, 0, 0]), moved(cone(0.092, 0.12, colour, [0, 0, 0], 4), [0.43, 0, 0], [0, 0, -Math.PI / 2])), [0, y, 0], [0, turn]));
    const turns = arms.map((arm) => arm.rotation.y);
    return alive(group(tube(0.035, 0.9, WOOD, [0, 0.45, 0]), ball(0.05, RED, [0, 0.92, 0]), ...arms), { play: (p) => arms.forEach((arm, i) => (arm.rotation.y = turns[i] + (p ? p * p * (3 - 2 * p) : 0) * Math.PI * 2 * (i % 2 ? -1 : 1))) });
  },
  igloo() {
    const snow = around(8, 0.35, 0.2, () => ball(0.035, WHITE));
    return alive(group(mesh(new THREE.SphereGeometry(0.45, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0xe8f4fb), ...[0.12, 0.26].map((y) => moved(ring(Math.sqrt(0.45 ** 2 - y * y) + 0.002, 0.008, 0xb5d3e4), [0, y, 0], [Math.PI / 2])), moved(tube(0.17, 0.26, 0xd5eaf5), [0, 0.1, 0.42], [Math.PI / 2]), moved(tube(0.12, 0.27, 0x4a6577), [0, 0.09, 0.425], [Math.PI / 2]), ...snow), {
      play: (p) =>
        snow.forEach((flake, i) => {
          flake.visible = p > 0;
          flake.position.y = 0.4 + Math.sin(p * Math.PI) * (0.4 + (i % 3) * 0.15);
        }),
    });
  },
  book() {
    const page = moved(group(box(0.34, 0.012, 0.44, WHITE, [0.17, 0, 0])), [0, 0.2, 0]);
    const half = (side) => moved(group(box(0.38, 0.03, 0.5, PURPLE, [side * 0.19, 0, 0]), box(0.34, 0.05, 0.45, WHITE, [side * 0.17, 0.035, 0]), ...[-0.12, 0, 0.12].map((z) => box(0.22, 0.004, 0.02, GREY, [side * 0.17, 0.063, z]))), [0, 0.12, 0], [0, 0, side * 0.14]);
    return alive(moved(group(half(-1), half(1), page, box(0.3, 0.12, 0.3, WOOD, [0, 0.05, 0])), [0, 0, 0], [0.35]), { play: (p) => (page.rotation.z = 0.14 + (p ? (1 - Math.cos(p * Math.PI)) / 2 : 0) * (Math.PI - 0.28)) });
  },
  palm() {
    const crown = moved(group(...around(7, 0.02, 0, () => moved(group(moved(ball(0.24, GREEN), [0, -0.05, 0.22], [0.45])), [0, 0, 0]))), [0.12, 0.98, 0]);
    for (const leaf of crown.children) leaf.children[0].scale.set(0.3, 0.09, 1.1);
    const nuts = [[0.06, 0.88, 0.07], [0.18, 0.88, 0.05]].map((at) => ball(0.055, DARK, at));
    const trunk = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0.02, 0.4, 0], [0.12, 0.98, 0]].map((at) => new THREE.Vector3(...at))), 16, 0.05, 10), WOOD);
    return alive(group(ball(0.5, 0xf3dca0, [0, -0.42, 0]), trunk, crown, ...nuts), {
      idle: (s) => (crown.rotation.z = Math.sin(s * 1.1) * 0.05),
      play: (p) => {
        crown.rotation.x = wave(p, 3) * 0.25;
        nuts[0].position.y = p ? Math.max(0.12, 0.88 - (p * 2.2) ** 2 * 0.8) : 0.88;
      },
    });
  },
  lighthouse() {
    const beam = moved(group(mesh(new THREE.ConeGeometry(0.16, 0.8, 18, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.42), 0xfff3a8, [0, 0, 0], { transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide })), [0, 0.95, 0]);
    beam.children[0].castShadow = false;
    return alive(group(tube(0.24, 0.29, WHITE, [0, 0.145, 0], 0.21), tube(0.21, 0.29, RED, [0, 0.435, 0], 0.18), tube(0.18, 0.25, WHITE, [0, 0.705, 0], 0.16), tube(0.2, 0.04, GREY, [0, 0.85, 0]), tube(0.1, 0.16, YELLOW, [0, 0.95, 0]), cone(0.16, 0.16, RED, [0, 1.1, 0]), beam), { idle: (s) => (beam.rotation.y = s * 0.8), quick: 5 });
  },
  boat() {
    const boat = group(moved(ball(0.3, WOOD), [0, 0.16, 0]), tube(0.02, 0.7, DARK, [0, 0.5, 0]), mesh(new THREE.ShapeGeometry(new THREE.Shape([[0.03, 0.22], [0.36, 0.26], [0.03, 0.82]].map(([x, y]) => new THREE.Vector2(x, y)))), WHITE, [0, 0, 0], { side: THREE.DoubleSide }), mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.03, 0.26], [-0.24, 0.28], [-0.03, 0.7]].map(([x, y]) => new THREE.Vector2(x, y)))), RED, [0, 0, 0], { side: THREE.DoubleSide }));
    boat.children[0].scale.set(1.3, 0.45, 0.6);
    return alive(group(tube(0.52, 0.04, WATER, [0, 0.02, 0]), boat), { idle: (s) => (boat.rotation.z = Math.sin(s * 1.4) * 0.06), play: (p) => (boat.rotation.y = p * Math.PI * 2) });
  },
  airship() {
    const stripes = Array.from({ length: 8 }, (_, i) => mesh(new THREE.SphereGeometry(0.34, 10, 18, (i * Math.PI) / 4, Math.PI / 4), [RED, YELLOW][i % 2]));
    const ropes = around(4, 0.1, 0.42, () => tube(0.007, 0.26, DARK));
    const all = group(moved(group(...stripes), [0, 0.86, 0]), ...ropes, box(0.2, 0.15, 0.2, WOOD, [0, 0.25, 0]));
    return alive(group(all), { flies: true, idle: (s) => (all.position.y = Math.sin(s * 0.9) * 0.06), play: (p) => (all.rotation.y = p * Math.PI * 2) });
  },
  telescope() {
    const tubeOf = moved(group(moved(tube(0.07, 0.4, BLUE, [0, 0, 0], 0.09), [0, 0, 0.05], [Math.PI / 2]), moved(tube(0.055, 0.2, YELLOW), [0, 0, -0.22], [Math.PI / 2])), [0, 0.68, 0], [-0.5]);
    const legs = around(3, 0.16, 0.32, () => group(moved(tube(0.02, 0.7, WOOD), [0, 0, 0], [-0.42])));
    return alive(group(...legs, ball(0.06, DARK, [0, 0.64, 0]), tubeOf), { idle: (s) => (tubeOf.rotation.y = Math.sin(s * 0.4) * 0.5), play: (p) => (tubeOf.rotation.x = -0.5 - hump(p) * 0.6), quick: 2 });
  },
  balloon() {
    const one = group(ball(0.22, PINK, [0, 0.72, 0], { gloss: true }), cone(0.04, 0.05, PINK, [0, 0.48, 0]), tube(0.006, 0.46, DARK, [0, 0.23, 0]));
    one.children[0].scale.y = 1.15;
    return alive(group(one), { flies: true, idle: (s) => (one.rotation.z = Math.sin(s * 1.1) * 0.1), play: (p) => (one.position.y = hump(p) * 0.5) });
  },
  starlamp() {
    const top = star(0.2, 0.07, YELLOW, [0, 0.8, 0]);
    return alive(group(tube(0.13, 0.05, DARK, [0, 0.025, 0]), tube(0.025, 0.6, DARK, [0, 0.33, 0]), top), { idle: (s) => (top.rotation.y = Math.sin(s) * 0.5), play: (p) => top.scale.setScalar(1 + hump(p) * 0.7) });
  },
  startree() {
    const stars = [[0, 0.98, 0, 0.13], [-0.2, 0.62, 0.2, 0.07], [0.2, 0.52, 0.24, 0.07], [0.02, 0.4, 0.34, 0.07], [0.1, 0.75, 0.16, 0.06]].map(([x, y, z, size]) => star(size, 0.03, YELLOW, [x, y, z]));
    return alive(group(tube(0.06, 0.2, WOOD, [0, 0.1, 0]), cone(0.4, 0.4, GREEN, [0, 0.36, 0]), cone(0.32, 0.36, GREEN, [0, 0.58, 0]), cone(0.22, 0.32, GREEN, [0, 0.79, 0]), ...stars), {
      idle: (s) => stars.forEach((one, i) => (one.rotation.z = Math.sin(s * 1.5 + i) * 0.2)),
      play: (p) => stars.forEach((one, i) => (one.rotation.y = p * Math.PI * 4 * (i % 2 ? -1 : 1))),
    });
  },
  comet() {
    const all = group(star(0.17, 0.06, YELLOW, [0.22, 0.05, 0]), ...[0, 1, 2, 3].map((i) => ball(0.09 - i * 0.018, [ORANGE, PINK, PURPLE, BLUE][i], [0.02 - i * 0.14, -0.03 - i * 0.06, 0])));
    return alive(group(moved(group(all), [0, 0.5, 0])), { flies: true, idle: (s) => (all.position.y = Math.sin(s * 1.6) * 0.05), play: (p) => (all.rotation.z = p * Math.PI * 2) });
  },
  trophy() {
    const gold = { gloss: true };
    const cup = group(mesh(new THREE.LatheGeometry([[0.03, 0], [0.05, 0.14], [0.2, 0.26], [0.25, 0.52], [0.22, 0.52], [0.17, 0.28], [0, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 30), YELLOW, [0, 0.24, 0], { ...gold, side: THREE.DoubleSide }), ...[-1, 1].map((side) => ring(0.1, 0.022, YELLOW, [side * 0.27, 0.62, 0], gold)), star(0.08, 0.02, WHITE, [0, 0.62, 0.23]));
    return alive(group(box(0.36, 0.12, 0.36, DARK, [0, 0.06, 0]), box(0.26, 0.12, 0.26, DARK, [0, 0.18, 0]), cup), {
      play: (p) => {
        cup.rotation.y = p * Math.PI * 2;
        cup.position.y = hump(p) * 0.25;
      },
    });
  },
  kite() {
    const all = group(mesh(new THREE.ShapeGeometry(new THREE.Shape([[0, 0.3], [0.22, 0.05], [0, -0.32], [-0.22, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)))), RED, [0, 0.75, 0], { side: THREE.DoubleSide }), box(0.44, 0.012, 0.012, WOOD, [0, 0.8, 0.01]), box(0.012, 0.62, 0.012, WOOD, [0, 0.74, 0.01]), ...[0, 1, 2].map((i) => box(0.1, 0.05, 0.01, [YELLOW, BLUE, GREEN][i], [Math.sin(i * 2) * 0.05, 0.34 - i * 0.13, 0])));
    return alive(group(all), {
      flies: true,
      idle: (s) => {
        all.rotation.z = Math.sin(s * 1.2) * 0.16;
        all.position.x = Math.sin(s * 0.7) * 0.06;
      },
      play: (p) => (all.position.y = Math.sin(p * Math.PI * 2) * 0.3),
    });
  },
};

// --- which one for what ---------------------------------------------------------------------------

// sticker id -> [thing, emoji, its name]
const THINGS = {
  "module:cub-sequences": ["stones", "🐾", () => t("stepping stones")],
  "module:cub-loops": ["swing", "🛝", () => t("swing")],
  "module:cub-conditions": ["signpost", "🪧", () => t("signpost")],
  "module:cub-tricks": ["igloo", "🧊", () => t("igloo")],
  "module:cub-story": ["book", "📖", () => t("big book")],
  "module:sequences": ["ball", "🏐", () => t("ball")],
  "module:loops-1": ["carousel", "🎠", () => t("carousel")],
  "module:zoo-party": ["balloons", "🎉", () => t("balloons")],
  "module:variables": ["chest", "🧰", () => t("treasure chest")],
  "module:text": ["mailbox", "📬", () => t("mailbox")],
  "module:conditions": ["lights", "🚦", () => t("traffic lights")],
  "module:loops-2": ["windmill", "🌬️", () => t("windmill")],
  "module:functions": ["fountain", "⛲", () => t("fountain")],
  "module:errors": ["tent", "⛺", () => t("first-aid tent")],
  "module:collections": ["basket", "🧺", () => t("fruit basket")],
  "module:recursion": ["dolls", "🪆", () => t("nesting dolls")],
  "module:comprehensions-and-generators": ["flowers", "🌷", () => t("flower bed")],
  "module:objects": ["house", "🏠", () => t("little house")],
  "module:decorators": ["garland", "🏮", () => t("string of lights")],
  "module:concurrency": ["train", "🚂", () => t("train")],
  "module:first-project": ["rocket", "🚀", () => t("rocket")],
  "module:island-baseline": ["palm", "🌴", () => t("palm tree")],
  "module:island-3.12": ["boat", "⛵", () => t("sailing boat")],
  "module:island-3.13": ["lighthouse", "🗼", () => t("lighthouse")],
  "module:island-3.14": ["airship", "🪂", () => t("hot-air balloon")],
  "module:island-3.15": ["telescope", "🔭", () => t("telescope")],
  "first:solve": ["balloon", "🎈", () => t("balloon")],
  "stars:10": ["starlamp", "⭐", () => t("star lamp")],
  "stars:30": ["startree", "🎄", () => t("star tree")],
  "stars:60": ["comet", "☄️", () => t("comet")],
  "stars:100": ["trophy", "🏆", () => t("golden cup")],
};
const KITE = ["kite", "🪁", () => t("kite")];

// {thing, emoji, name} for a sticker id, or null when it has none
export function rewardOf(id) {
  const [thing, emoji, name] = THINGS[id] ?? (id.startsWith("card:") ? KITE : []);
  return thing ? { thing, emoji, name: name() } : null;
}
export const moduleReward = (module) => rewardOf(`module:${module}`);
export const EVERY_THING = Object.keys(BUILD);

// a new model of a thing, standing on y = 0
export function makeReward(thing, material) {
  soft = material;
  return BUILD[thing]();
}
