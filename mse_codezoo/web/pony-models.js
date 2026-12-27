// The other looks of the horse and the unicorn (breeds.js), as 3D models: three real kinds of
// horse, a horse with an owl's wings, and two unicorns (of the sea and of winter). Our own
// designs, on the proportions of the zoo's foal (models-more.js horseLike).
//
//   makePony("fjord", kit)  → a THREE.Group, or null for a look not drawn here
//
// A pony has many small parts (locks of the mane, feathers), so parts that move together are
// joined into one mesh for each colour (`bake`): a pony costs about as much to draw as any
// other animal. Positions are the foal's: it faces +z with its feet on y = 0; ponies with
// shorter legs are lowered at the end.

let k;
let THREE;

export function makePony(breed, kit) {
  const build = PONIES[breed];
  if (!build) return null;
  k = kit;
  THREE = kit.THREE;
  return build();
}

const LEG = 0.3; // the foal's legs
const HEAD = [0, 0.86, 0.27];
const TAIL = [0, 0.5, -0.255];
const BODY = [0, 0.4625, -0.03];

// --- parts ----------------------------------------------------------------------------------

function mesh(geometry, color, options) {
  const part = new THREE.Mesh(geometry);
  part.userData = { color, options };
  return part;
}

function ball(radius, color, position, scale = [1, 1, 1], options, fine = radius < 0.05 ? [14, 10] : [28, 20]) {
  const part = mesh(new THREE.SphereGeometry(radius, k.seg(fine[0], 5), k.seg(fine[1], 4)), color, options);
  part.position.set(...position);
  part.scale.set(...scale);
  return part;
}

const curve = (points) => new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));

function tube(points, radius, color, options, along = 20) {
  return mesh(new THREE.TubeGeometry(curve(points), k.seg(along, 6), radius, k.seg(12, 5)), color, options);
}

// a lock of hair: thick near its root, thin at its end
function lock(points, radius, color) {
  const path = curve(points);
  const along = k.seg(16, 6);
  const around = k.seg(9, 5);
  const geometry = new THREE.TubeGeometry(path, along, radius, around);
  const position = geometry.attributes.position;
  const point = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    const p = i / along;
    const centre = path.getPointAt(p);
    const width = Math.max(0.03, Math.min(1, 0.55 + p * 2) * (1 - p) ** 0.55);
    for (let j = 0; j <= around; j++) {
      const at = i * (around + 1) + j;
      point.fromBufferAttribute(position, at).sub(centre).multiplyScalar(width).add(centre);
      position.setXYZ(at, point.x, point.y, point.z);
    }
  }
  geometry.computeVertexNormals();
  const group = new THREE.Group();
  group.add(mesh(geometry, color), ball(radius * 0.55, color, points[0]));
  return group;
}

// a feather hanging down from its root, with speckles when it has a colour for them
function feather(length, width, color, speckles = null) {
  const group = new THREE.Group();
  group.add(ball(1, color, [0, -length / 2, 0], [width, length / 2, 0.009], undefined, [10, 10]));
  if (speckles !== null) {
    for (const [down, side] of [[0.55, -1], [0.78, 1]]) {
      group.add(ball(0.0075, speckles, [side * width * 0.3, -length * down, 0], [1.2, 1, 1.4], undefined, [6, 5]));
    }
  }
  return group;
}

// Joins the parts into one mesh for each colour, placed around `origin`.
function bake(parts, origin = [0, 0, 0]) {
  const root = new THREE.Group();
  root.add(...parts);
  root.updateMatrixWorld(true);
  const colours = new Map();
  root.traverse((part) => {
    if (!part.isMesh) return;
    const { color, options } = part.userData;
    const name = `${color} ${JSON.stringify(options || {})}`;
    if (!colours.has(name)) colours.set(name, { color, options, geometries: [] });
    colours.get(name).geometries.push(part.geometry.applyMatrix4(part.matrixWorld));
  });
  return [...colours.values()].map(({ color, options, geometries }) => {
    const position = [];
    const normal = [];
    const index = [];
    for (const geometry of geometries) {
      const first = position.length / 3;
      for (const value of geometry.attributes.position.array) position.push(value);
      for (const value of geometry.attributes.normal.array) normal.push(value);
      const count = geometry.attributes.position.count;
      if (geometry.index) for (const value of geometry.index.array) index.push(first + value);
      else for (let i = 0; i < count; i++) index.push(first + i);
    }
    const joined = new THREE.BufferGeometry();
    joined.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    joined.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    joined.setIndex(index);
    joined.translate(-origin[0], -origin[1], -origin[2]);
    const result = new THREE.Mesh(joined, k.soft(color, options));
    result.castShadow = true;
    result.receiveShadow = true;
    return result;
  });
}

// --- a pony ---------------------------------------------------------------------------------

// The plain animal, with lists the breeds add their own parts to: `still` (neck and mane),
// `body` (breathes), `head` (around the head's middle) and `tail` (sways).
function pony({ coat, light, hoof, iris, sock = null, bands = null, ear = light, leg = LEG, round = 1 }) {
  const size = [0.162 * round, 0.153 * round, 0.238];
  const p = { size, iris, leg, still: [], body: [], head: [], tail: [], wings: [] };
  p.body.push(ball(1, coat, BODY, size), ball(1, light, [0, 0.437, 0.04], [0.115 * round, 0.103 * round, 0.13]));
  p.legs = [];
  for (const x of [-0.085, 0.085]) {
    for (const z of [-0.17, 0.12]) {
      p.legs.push(tube([[x, 0.05, z], [x, leg / 2, z], [x, leg + 0.1, z]], 0.036, coat));
      if (sock !== null) p.legs.push(cylinder(0.039, 0.042, leg * 0.36, sock, [x, 0.05 + leg * 0.17, z]));
      for (const y of bands !== null ? [0.19, 0.23] : []) p.legs.push(cylinder(0.0375, 0.0375, 0.012, bands, [x, y, z]));
      p.legs.push(cylinder(0.04, 0.049, 0.055, hoof, [x, 0.028, z], { gloss: true }));
    }
  }
  p.still.push(tube([[0, 0.48, 0.09], [0, 0.66, 0.15], [0, 0.76, 0.2], [0, 0.85, 0.25]], 0.068, coat));
  const dark = 0x3a2a20;
  p.head.push(
    ball(0.13, coat, [0, 0, 0], [1.02, 0.95, 1]),
    ball(0.08, light, [0, -0.05, 0.11], [0.9, 0.8, 1.2]),
    ball(0.011, dark, [-0.03, -0.035, 0.2]),
    ball(0.011, dark, [0.03, -0.035, 0.2]),
    smile(dark),
  );
  for (const side of [-1, 1]) {
    const outer = mesh(new THREE.ConeGeometry(0.032, 0.09, k.seg(16, 6)), coat);
    outer.position.set(side * 0.075, 0.135, -0.01);
    outer.rotation.z = -side * 0.18;
    const inner = mesh(new THREE.ConeGeometry(0.018, 0.055, k.seg(12, 5)), ear);
    inner.position.set(0, -0.008, 0.017);
    outer.add(inner);
    p.head.push(outer);
  }
  return p;
}

function cylinder(top, bottom, height, color, position, options) {
  const part = mesh(new THREE.CylinderGeometry(top, bottom, height, k.seg(20, 8)), color, options);
  part.position.set(...position);
  return part;
}

// a smile that follows the round muzzle, so it shows from the side too
function smile(color) {
  const points = [];
  for (let i = 0; i <= 8; i++) {
    const p = i / 4 - 1; // -1..1 across the mouth
    const x = p * 0.052;
    const y = -0.02 - 0.014 * (1 - p * p); // from the muzzle's middle
    const z = 0.096 * Math.sqrt(Math.max(0, 1 - (x / 0.072) ** 2 - (y / 0.064) ** 2));
    points.push([x, -0.05 + y, 0.11 + z]);
  }
  return tube(points, 0.0045, color);
}

function finish(p) {
  const down = LEG - p.leg;
  const animal = new THREE.Group();
  const group = (parts, at, origin = at) => {
    const result = new THREE.Group();
    result.position.set(at[0], at[1] - down, at[2]);
    if (parts.length) result.add(...bake(parts, origin));
    return result;
  };
  const still = group(p.still, [0, 0, 0]);
  const body = group(p.body, BODY);
  const tail = group(p.tail, TAIL);
  const head = group(p.head, HEAD, [0, 0, 0]);
  for (const wing of p.wings) wing.position.y -= down;
  const eyes = k.cuteFace(head, { r: 0.039, y: 0.026, z: 0.1066, spread: 0.0546, iris: p.iris });
  k.cartoon(animal, [...bake(p.legs), still, body, tail, ...p.wings], head, { eyes, body, tail });
  if (p.wings.length) animal.userData.folding = p.wings; // open while it moves (stage3d.js foldWings)
  animal.userData.tall = LEG - down;
  return animal;
}

// a point down the back of the neck: 1 at the head, 0 at the shoulders
const neck = (up) => [0, 0.58 + 0.32 * up, 0.055 + 0.125 * up];

// a flat patch of colour on the round body: `turn` round it (0 on top), `z` along it
function onBody({ size }, turn, z, lift = 1) {
  const slim = Math.sqrt(Math.max(0, 1 - (z / size[2]) ** 2));
  return [Math.sin(turn) * size[0] * slim * lift, BODY[1] + Math.cos(turn) * size[1] * slim * lift, BODY[2] + z * lift];
}

function facingOut({ size }, part, [x, y, z]) {
  part.position.set(x, y, z);
  part.lookAt(x + x / size[0] ** 2, y + (y - BODY[1]) / size[1] ** 2, z + (z - BODY[2]) / size[2] ** 2);
  return part;
}

function patch(p, turn, z, radius, color, [wide, high] = [1, 1]) {
  return facingOut(p, ball(radius, color, [0, 0, 0], [wide, high, 0.22]), onBody(p, turn, z, 0.985));
}

// locks side by side down from the tail's root
function tail(p, colors, radius, points) {
  colors.forEach((color, i) => {
    const x = (i - (colors.length - 1) / 2) * 0.03;
    p.tail.push(lock(points(x, i), radius, color));
  });
}

const PONIES = {
  // a Shetland pony: small and round, with a thick shaggy mane and white socks
  cocoa() {
    const p = pony({ coat: 0x6b4028, light: 0xa87850, hoof: 0x3a2a20, iris: 0x4a2c17, sock: 0xfff4e4, leg: 0.19, round: 1.15 });
    const hair = [0xe2ad6a, 0xcf9450, 0xf0c488];
    for (let i = 0; i < 8; i++) {
      const [, y, z] = neck(1 - i / 7);
      const long = 0.16 + 0.02 * (i % 3);
      for (const side of [-1, 1]) {
        const color = hair[(i + (side > 0 ? 1 : 0)) % 3];
        p.still.push(lock([[0, y + 0.03, z - 0.02], [side * 0.065, y + 0.015, z - 0.015], [side * 0.1, y - 0.07, z + (i % 2 ? 0.01 : -0.03)], [side * 0.085, y - long, z - 0.01]], 0.032, color));
      }
    }
    [-0.05, -0.017, 0.017, 0.05].forEach((x, i) => p.head.push(lock([[x * 0.4, 0.125, -0.03], [x * 0.9, 0.15, 0.05], [x * 1.3, 0.11, 0.115], [x * 1.35, 0.075, 0.135]], 0.027, hair[i % 3])));
    tail(p, [hair[1], hair[0], hair[2], hair[0], hair[1]], 0.04, (x, i) => [TAIL, [x, 0.52, -0.32], [x * 2, 0.38, -0.37], [x * 1.8, 0.19 + 0.03 * (i % 2), -0.33]]);
    return finish(p);
  },

  // a Norwegian Fjord horse: sandy, a short upright mane with a dark middle, a dark line
  // down the back, bands on the legs
  fjord() {
    const cream = 0xfff3d8;
    const dark = 0x4a3526;
    const p = pony({ coat: 0xd9b27c, light: 0xf3e2c2, hoof: 0x3d3028, iris: 0x4a2c17, bands: 0x7a5a3c, leg: 0.26, round: 1.06 });
    const crest = (high, thick, color) => {
      const shape = new THREE.Shape();
      shape.moveTo(-0.02, 0.54);
      shape.quadraticCurveTo(-high * 0.45, 0.76, 0.115 - high * 0.5, 0.96 + high * 0.3);
      shape.quadraticCurveTo(0.19, 1.01 + high * 0.45, 0.27, 0.985);
      shape.lineTo(0.2, 0.88);
      shape.lineTo(0.08, 0.6);
      shape.closePath();
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: thick, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: k.seg(4, 1), curveSegments: k.seg(20, 6),
      });
      geometry.translate(0, 0, -thick / 2);
      const part = mesh(geometry, color);
      part.rotation.y = -Math.PI / 2;
      return part;
    };
    p.still.push(crest(0.025, 0.05, cream), crest(0.065, 0.014, dark));
    for (let i = 0; i < 9; i++) p.body.push(patch(p, 0, -0.21 + i * 0.045, 0.026, dark, [0.7, 1.3]));
    tail(p, [cream, dark, cream], 0.038, (x) => [TAIL, [x, 0.52, -0.31], [x * 1.6, 0.36, -0.35], [x * 1.3, 0.15, -0.32]]);
    return finish(p);
  },

  // a pinto horse: brown with white patches, a mane in both colours, a green scarf
  patches() {
    const white = 0xfff6ea;
    const p = pony({ coat: 0xa65f35, light: white, hoof: 0x4a382c, iris: 0x4a2c17, sock: white });
    const spots = [[1.2, -0.1, 0.06], [0.85, -0.13, 0.05], [0.5, -0.12, 0.055], [0.95, -0.07, 0.05], [1.55, -0.08, 0.045],
      [1.3, -0.05, 0.045], [1.5, 0.07, 0.05], [1.75, 0.03, 0.05], [1.25, 0.09, 0.038], [1.85, 0.1, 0.045]];
    spots.forEach(([turn, z, radius], i) => {
      p.body.push(patch(p, turn, z, radius, white, [1 + 0.25 * (i % 3), 1]));
      p.body.push(patch(p, -turn - 0.12, z * 0.8 + 0.03, radius, white, [1, 1 + 0.2 * (i % 2)]));
    });
    p.head.push(ball(0.04, white, [0, 0.06, 0.108], [0.55, 1.5, 0.45])); // a blaze
    const hair = [0x4a2c1c, white, 0x5d3824];
    for (let i = 0; i < 8; i++) {
      const [, y, z] = neck(1 - i / 7);
      p.still.push(lock([[-0.01, y + 0.03, z - 0.03], [0.06, y + 0.02, z - 0.03], [0.09, y - 0.05, z - 0.02], [0.085, y - 0.11, z - 0.005]], 0.03, hair[i > 2 && i < 5 ? 1 : 0]));
    }
    [-0.025, 0.02].forEach((x) => p.head.push(lock([[x * 0.4, 0.125, -0.03], [x, 0.15, 0.05], [x * 1.5 + 0.01, 0.1, 0.12]], 0.028, hair[0])));
    tail(p, hair, 0.036, (x) => [TAIL, [x, 0.52, -0.31], [x * 1.8, 0.35, -0.36], [x * 1.5, 0.15, -0.32]]);
    const scarf = mesh(new THREE.TorusGeometry(0.08, 0.028, k.seg(12, 5), k.seg(30, 10)), 0x5fa845);
    scarf.position.set(0, 0.665, 0.155);
    scarf.rotation.x = Math.PI / 2 + 0.4;
    p.still.push(
      scarf,
      ball(0.032, 0x4d9136, [0.045, 0.635, 0.235]),
      lock([[0.045, 0.63, 0.24], [0.065, 0.57, 0.265], [0.06, 0.5, 0.262]], 0.03, 0x5fa845),
      lock([[0.045, 0.63, 0.24], [0.02, 0.58, 0.272], [0.01, 0.53, 0.265]], 0.026, 0x6fbb53),
    );
    return finish(p);
  },

  // a horse with a barn owl's feathers: speckled wings, a mane and tail of feathers
  barnowl() {
    const p = pony({ coat: 0xf7ecd9, light: 0xffffff, hoof: 0x8a6a4a, iris: 0x2a1c12, ear: 0xd9a866 });
    const tawny = [0xc98f4e, 0xe0b57a, 0xa87340];
    const pale = [0xe6cda4, 0xf3e3c8];
    const speckle = 0x5d4128;
    for (const side of [-1, 1]) p.wings.push(owlWing(side, tawny, pale, speckle));
    for (let i = 0; i < 9; i++) {
      const [, y, z] = neck(1 - i / 8);
      for (const side of [-1, 1]) {
        const part = feather(0.13, 0.026, tawny[(i + (side > 0 ? 1 : 0)) % 3], i % 2 ? null : speckle);
        part.position.set(side * 0.03, y + 0.045, z - 0.035);
        part.rotation.set(0.35, side * 1.1, side * 0.38);
        p.still.push(part);
      }
    }
    [-0.035, 0, 0.035].forEach((x, i) => {
      const part = feather(0.1, 0.022, tawny[i]);
      part.position.set(x * 0.5, 0.14, 0.03);
      part.rotation.set(-0.95, 0, x * 7);
      p.head.push(part);
    });
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) / 3;
      const part = feather(0.3 - 0.04 * Math.abs(x), 0.034, i % 2 ? tawny[1] : pale[1], speckle);
      part.position.set(0, 0.52, -0.24 - 0.004 * i);
      part.rotation.set(0.45, 0, x * 0.42);
      p.tail.push(part);
    }
    return finish(p);
  },

  // a unicorn of the sea: a wavy mane like seaweed and a horn like a spiral shell
  coral() {
    const p = pony({ coat: 0xffb899, light: 0xffe3d2, hoof: 0xe07a5f, iris: 0x1f7a78 });
    const weed = [0x2a9d8f, 0x57c2a8, 0x1f7f7a];
    for (let i = 0; i < 9; i++) {
      const [, y, z] = neck(1 - i / 8);
      for (const side of [-1, 1]) {
        const long = 0.19 + 0.04 * ((i + (side > 0 ? 1 : 0)) % 2);
        const points = [[0, y + 0.03, z - 0.03]];
        for (let j = 1; j <= 6; j++) {
          const d = j / 6;
          points.push([side * (0.06 + 0.045 * Math.sin(d * 2.4)), y + 0.03 - long * d, z - 0.035 + Math.sin(d * 9 + i) * 0.022 - d * 0.03]);
        }
        p.still.push(lock(points, 0.025, weed[(i + (side > 0 ? 1 : 0)) % 3]));
      }
    }
    [-0.05, 0.045].forEach((x, i) => p.head.push(lock([[x * 0.3, 0.125, -0.04], [x * 0.9, 0.15, 0.03], [x * 1.7, 0.11, 0.09], [x * 2.4, 0.06, 0.07], [x * 2.6, 0, 0.07]], 0.024, weed[i])));
    tail(p, [weed[0], weed[1], weed[2], weed[1], weed[0]], 0.029, (x, i) => {
      const points = [TAIL];
      for (let j = 1; j <= 7; j++) {
        const d = j / 7;
        points.push([x * 2.2 * Math.min(1, d * 2) + Math.sin(d * 9 + i) * 0.012, 0.52 - 0.42 * d * d - 0.02 * d, -0.27 - 0.12 * Math.sin(d * 2.2) + Math.sin(d * 10 + i * 1.4) * 0.022]);
      }
      return points;
    });
    const horn = new THREE.Group();
    horn.position.set(0, 0.115, 0.055);
    horn.rotation.x = 0.35;
    const cone = mesh(new THREE.ConeGeometry(0.027, 0.2, k.seg(20, 8)), 0xfff1dc, { gloss: true });
    cone.position.y = 0.1;
    const spiral = [];
    for (let j = 0; j <= 60; j++) {
      const d = j / 60;
      const r = 0.028 * (1 - d) + 0.001;
      spiral.push([Math.cos(d * 31) * r, d * 0.19, Math.sin(d * 31) * r]);
    }
    horn.add(cone, tube(spiral, 0.0055, 0xf08a6c, { gloss: true }, 140));
    p.head.push(horn);
    return finish(p);
  },

  // a unicorn of winter: a mane like icicles, a horn of ice, a blue blanket with a snowflake
  frost() {
    const p = pony({ coat: 0xc3ccd6, light: 0xf2f6fa, hoof: 0x7f93a8, iris: 0x3a6ea5 });
    const ice = [0xffffff, 0xdcecf8, 0xb4d5ee];
    for (let i = 0; i < 10; i++) {
      const [, y, z] = neck(1 - i / 9);
      const long = 0.15 + 0.025 * ((i * 2) % 3);
      for (const side of [-1, 1]) {
        p.still.push(lock([[0, y + 0.03, z - 0.03], [side * 0.06, y + 0.015, z - 0.03], [side * 0.082, y - 0.05, z - 0.03], [side * 0.088, y - long, z - 0.03]], 0.022, ice[(i + (side > 0 ? 1 : 0)) % 3]));
      }
    }
    [-0.045, -0.015, 0.015, 0.045].forEach((x, i) => p.head.push(lock([[x * 0.5, 0.125, -0.03], [x, 0.148, 0.05], [x * 1.15, 0.1, 0.12], [x * 1.15, 0.07 + 0.01 * (i % 2), 0.135]], 0.02, ice[i % 3])));
    tail(p, [ice[1], ice[0], ice[2], ice[0], ice[1]], 0.027, (x, i) => [TAIL, [x, 0.52, -0.31], [x * 1.6, 0.34, -0.34], [x * 1.7, 0.09 + 0.05 * (i % 2), -0.34]]);
    const horn = mesh(new THREE.ConeGeometry(0.032, 0.2, 6), 0x8fd0f5, { gloss: true, flatShading: true, transparent: true, opacity: 0.88 });
    horn.position.set(0, 0.205, 0.09);
    horn.rotation.x = 0.35;
    p.head.push(horn);
    p.body.push(blanket(p, 1.05, 1.75, 0.115, 0xffffff), blanket(p, 1.075, 1.68, 0.1, 0x2f6fae));
    for (const side of [-1, 1]) p.body.push(snowflake(p, side));
    return finish(p);
  },
};

// a cloth over the back: `turn` down each side, `half` its length each way
function blanket(p, lift, turn, half, color) {
  const [across, along] = [k.seg(36, 12), k.seg(14, 5)];
  const position = [];
  const index = [];
  for (let i = 0; i <= across; i++) {
    for (let j = 0; j <= along; j++) position.push(...onBody(p, -turn + (2 * turn * i) / across, half * (-1 + (2 * j) / along) - 0.03, lift));
  }
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < along; j++) {
      const at = i * (along + 1) + j;
      index.push(at, at + 1, at + along + 1, at + 1, at + along + 2, at + along + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return mesh(geometry, color, { side: THREE.DoubleSide });
}

function snowflake(p, side) {
  const flake = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 3;
    for (const [length, x, y, turn] of [[0.05, 0, 0.027, 0], [0.016, 0.008, 0.042, -0.8], [0.016, -0.008, 0.042, 0.8]]) {
      const bar = mesh(new THREE.CapsuleGeometry(0.0042, length, k.seg(4, 1), k.seg(8, 4)), 0xffffff);
      bar.position.set(x, y, 0);
      bar.rotation.z = turn;
      arm.add(bar);
    }
    flake.add(arm);
  }
  return facingOut(p, flake, onBody(p, side * 1.15, -0.03, 1.09));
}

// A wing along the side, on a pivot at the shoulder: feathers in three rows, fanned from down
// to back. stage3d.js foldWings turns the pivot out while the animal moves.
function owlWing(side, tawny, pale, speckle) {
  const fan = new THREE.Group();
  fan.rotation.y = (side * Math.PI) / 2; // drawn flat; x becomes back, z becomes outward
  const row = (count, first, last, width, colors, out, from, to) => {
    for (let i = 0; i < count; i++) {
      const d = i / (count - 1);
      const part = feather(first + (last - first) * d, width, colors[i % 2], speckle);
      part.position.set(side * (0.01 + 0.09 * d), 0.01 + 0.07 * d, out + i * 0.0015);
      part.rotation.z = side * (from + (to - from) * d);
      fan.add(part);
    }
  };
  row(8, 0.14, 0.31, 0.03, pale, 0.006, 0.75, 1.6);
  row(7, 0.1, 0.2, 0.028, [0xd6a566, tawny[1]], 0.02, 0.7, 1.55);
  row(6, 0.075, 0.12, 0.026, [tawny[2], tawny[0]], 0.034, 0.6, 1.5);
  fan.add(lock([[0, -0.02, 0.036], [side * 0.02, 0.035, 0.042], [side * 0.07, 0.08, 0.042], [side * 0.14, 0.09, 0.036]], 0.028, tawny[0]));
  const pivot = new THREE.Group();
  pivot.position.set(side * 0.145, 0.5, 0.09);
  pivot.rotation.order = "YXZ";
  pivot.add(...bake([fan]));
  pivot.userData.side = side;
  return pivot;
}
