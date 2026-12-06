// The realistic animals as glTF (.glb) files, to improve them in a 3D program such as
// Blender and bring them back. See docs/realistic-models.md for the round trip.
//
//   toGLB(model, THREE, { animations, extras })   → an ArrayBuffer: the .glb file
//   sampleClip(model, THREE, name, seconds, pose) → an animation for toGLB (pose(t) poses it)
//   parseGLB(buffer, THREE)                       → Promise of the model's THREE.Object3D
//   nameParts(model)                              gives every unnamed part a stable name
//   describeRig(model) / applyRig(model, rig)     the skeleton by bone names, and back
//   zipFiles([{name, data}])                      → an ArrayBuffer: a .zip of several files
//
// The skeleton is kept as the file's node tree: every bone (pelvis, leg_fl_upper, head …)
// is a node with its own name, the rigid parts hang from it as mesh nodes. A 3D program
// shows the bones as empties; reshape, recolour or replace the meshes under them, keep the
// bone names, and gait.js walks the improved animal just like the built-in one. There is
// no skinning (the stage has none either), so the file can't tear.
//
// Supported when reading: one binary buffer (.glb), meshes of triangles with positions,
// normals, texture coordinates and vertex colours, metallic-roughness materials with a
// base colour, an embedded base-colour picture, node matrices or translation/rotation/
// scale. No skins, morph targets or cameras: those are left out. No browser-only code
// except the picture decoding, so tests/js/model_gltf.mjs runs it in Node.

const MAGIC = 0x46546c67; // "glTF"
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORMALIZE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

// --- names ------------------------------------------------------------------------------

// Every part gets a name: bones keep theirs, an unnamed part is called after its parent and
// its place there ("head~3"), so the same model always gets the same names, and the names
// survive a trip through a 3D program.
export function nameParts(model, rootName = "animal") {
  if (!model.name) model.name = rootName;
  model.traverse((part) => {
    part.children.forEach((child, i) => {
      if (!child.name) child.name = `${part.name}~${i}`;
    });
  });
  return model;
}

// The animal's skeleton and moving parts (userData: rig, bones, head, eyes, tail, wings…)
// as plain data, with every part written as its name: {$: "leg_fl_upper"}.
export function describeRig(model) {
  const write = (value) => {
    if (value?.isObject3D) return { $: value.name };
    if (Array.isArray(value)) return value.map(write);
    if (value && typeof value === "object" && !(value.isVector3 || value.isEuler)) {
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, write(inner)]).filter(([, inner]) => inner !== undefined));
    }
    return ["number", "string", "boolean"].includes(typeof value) ? value : undefined;
  };
  const { rig, bones, head, eyes, tail, wings, wiggle, tall, realistic } = model.userData;
  const sides = {};
  model.traverse((part) => {
    if (part.userData.side) sides[part.name] = part.userData.side;
  });
  return write({ rig, bones, head, eyes, tail, wings, wiggle, tall, realistic, sides });
}

// Put the skeleton back on a model read from a file: finds every part by its name. Returns
// the model ready for gait.js, or null when a bone the skeleton needs is missing.
export function applyRig(model, description) {
  const byName = new Map();
  model.traverse((part) => {
    if (part.name && !byName.has(part.name)) byName.set(part.name, part);
  });
  const missing = [];
  const read = (value, optional = false) => {
    if (value && typeof value === "object" && "$" in value) {
      const part = byName.get(value.$);
      if (!part && !optional) missing.push(value.$);
      return part;
    }
    if (Array.isArray(value)) return value.map((inner) => read(inner, optional)).filter(Boolean);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, read(inner, optional)]));
    return value;
  };
  const { sides = {}, wiggle, ...needed } = description;
  const data = read(needed);
  data.wiggle = read(wiggle || [], true); // decoration (a trunk): fine to lose
  if (missing.length) return { model: null, missing: [...new Set(missing)] };
  for (const [name, side] of Object.entries(sides)) {
    const part = byName.get(name);
    if (part) part.userData.side = side;
  }
  model.rotation.order = "YXZ";
  model.userData.isRoot = true;
  for (const [key, value] of Object.entries(data)) if (value !== undefined) model.userData[key] = value;
  for (const bone of Object.values(model.userData.bones || {})) {
    bone.userData.rest = { position: bone.position.clone(), rotation: bone.rotation.clone() };
  }
  model.traverse((part) => {
    if (part.isMesh) part.castShadow = part.receiveShadow = true;
  });
  return { model, missing: [] };
}

// --- writing ----------------------------------------------------------------------------

// One animation, sampled: pose(t) puts the model in its pose at t seconds; every part that
// moves gets a translation and a rotation track. The model is put back as it was.
export function sampleClip(model, THREE, name, seconds, pose, steps = 30) {
  const parts = [];
  model.traverse((part) => {
    if (part !== model && !part.isMesh) parts.push(part);
  });
  const rest = parts.map((part) => [part.position.clone(), part.quaternion.clone()]);
  const times = [];
  const values = parts.map(() => ({ t: [], r: [] }));
  for (let i = 0; i <= steps; i++) {
    const time = (i / steps) * seconds;
    pose(time);
    times.push(time);
    parts.forEach((part, j) => {
      values[j].t.push(...part.position.toArray());
      values[j].r.push(...part.quaternion.toArray());
    });
  }
  parts.forEach((part, j) => {
    part.position.copy(rest[j][0]);
    part.quaternion.copy(rest[j][1]);
  });
  const moved = (list, start) => list.some((v, k) => Math.abs(v - start[k % start.length]) > 1e-5);
  const tracks = [];
  parts.forEach((part, j) => {
    if (moved(values[j].t, rest[j][0].toArray())) tracks.push({ part, path: "translation", values: values[j].t });
    if (moved(values[j].r, rest[j][1].toArray())) tracks.push({ part, path: "rotation", values: values[j].r });
  });
  return { name, times, tracks };
}

export function toGLB(model, THREE, { animations = [], extras = null } = {}) {
  const json = {
    asset: { version: "2.0", generator: "CodeZoo" },
    scene: 0,
    scenes: [{ name: model.name, nodes: [0] }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
  };
  const chunks = [];
  let length = 0;
  const view = (typed, target) => {
    const padding = (4 - (length % 4)) % 4;
    if (padding) {
      chunks.push(new Uint8Array(padding));
      length += padding;
    }
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    chunks.push(bytes);
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
    length += bytes.byteLength;
    return json.bufferViews.length - 1;
  };
  const accessor = (typed, type, componentType, target, bounds = false) => {
    const size = COMPONENTS[type];
    const entry = { bufferView: view(typed, target), componentType, count: typed.length / size, type };
    if (bounds) {
      entry.min = Array(size).fill(Infinity);
      entry.max = Array(size).fill(-Infinity);
      for (let i = 0; i < typed.length; i++) {
        entry.min[i % size] = Math.min(entry.min[i % size], typed[i]);
        entry.max[i % size] = Math.max(entry.max[i % size], typed[i]);
      }
    }
    json.accessors.push(entry);
    return json.accessors.length - 1;
  };
  const floats = (attribute) => {
    const out = new Float32Array(attribute.count * attribute.itemSize);
    for (let i = 0; i < attribute.count; i++) {
      for (let c = 0; c < attribute.itemSize; c++) out[i * attribute.itemSize + c] = attribute.getComponent(i, c);
    }
    return out;
  };
  const materials = new Map();
  const material = (source) => {
    const m = Array.isArray(source) ? source[0] : source;
    const color = m?.color ? m.color.toArray() : [1, 1, 1];
    const opacity = m?.transparent ? (m.opacity ?? 1) : 1;
    const entry = {
      pbrMetallicRoughness: { baseColorFactor: [...color, opacity], metallicFactor: m?.metalness ?? 0, roughnessFactor: m?.roughness ?? 0.9 },
      ...(opacity < 1 ? { alphaMode: "BLEND" } : {}),
      ...(m?.side === THREE.DoubleSide ? { doubleSided: true } : {}),
    };
    const key = JSON.stringify(entry);
    if (!materials.has(key)) {
      json.materials.push({ name: `color_${json.materials.length}`, ...entry });
      materials.set(key, json.materials.length - 1);
    }
    return materials.get(key);
  };
  const meshes = new Map();
  const meshOf = (part) => {
    if (meshes.has(part.geometry)) return meshes.get(part.geometry);
    const geometry = part.geometry;
    const attributes = { POSITION: accessor(floats(geometry.attributes.position), "VEC3", 5126, ARRAY_BUFFER, true) };
    if (geometry.attributes.normal) attributes.NORMAL = accessor(floats(geometry.attributes.normal), "VEC3", 5126, ARRAY_BUFFER);
    if (geometry.attributes.uv) attributes.TEXCOORD_0 = accessor(floats(geometry.attributes.uv), "VEC2", 5126, ARRAY_BUFFER);
    const primitive = { attributes, material: material(part.material), mode: 4 };
    if (geometry.index) {
      const big = geometry.attributes.position.count > 65535;
      const indices = big ? new Uint32Array(geometry.index.array) : new Uint16Array(geometry.index.array);
      primitive.indices = accessor(indices, "SCALAR", big ? 5125 : 5123, ELEMENT_ARRAY_BUFFER);
    }
    json.meshes.push({ name: part.name, primitives: [primitive] });
    meshes.set(geometry, json.meshes.length - 1);
    return json.meshes.length - 1;
  };
  const nodeIndex = new Map();
  const node = (part, isRoot) => {
    const entry = { name: part.name };
    nodeIndex.set(part, json.nodes.length);
    json.nodes.push(entry);
    // the root is written where it stands: at the origin, looking along +z
    if (!isRoot) {
      if (part.position.lengthSq()) entry.translation = part.position.toArray();
      const q = part.quaternion;
      if (q.x || q.y || q.z || q.w !== 1) entry.rotation = q.toArray();
      if (part.scale.x !== 1 || part.scale.y !== 1 || part.scale.z !== 1) entry.scale = part.scale.toArray();
    }
    if (part.isMesh && part.geometry?.attributes?.position) entry.mesh = meshOf(part);
    const children = part.children.filter((child) => child.isMesh || child.isGroup || child.type === "Object3D" || child.children.length);
    if (children.length) entry.children = children.map((child) => node(child, false));
    return nodeIndex.get(part);
  };
  node(model, true);
  if (extras) json.nodes[0].extras = extras;

  if (animations.length) {
    json.animations = animations.map((clip) => {
      const input = accessor(new Float32Array(clip.times), "SCALAR", 5126, null, true);
      const samplers = [];
      const channels = [];
      for (const track of clip.tracks) {
        if (!nodeIndex.has(track.part)) continue;
        const output = accessor(new Float32Array(track.values), track.path === "rotation" ? "VEC4" : "VEC3", 5126, null);
        samplers.push({ input, output, interpolation: "LINEAR" });
        channels.push({ sampler: samplers.length - 1, target: { node: nodeIndex.get(track.part), path: track.path } });
      }
      return { name: clip.name, samplers, channels };
    });
  }
  if (!json.materials.length) delete json.materials;
  if (!json.meshes.length) delete json.meshes;

  const binaryLength = length + ((4 - (length % 4)) % 4);
  json.buffers.push({ byteLength: binaryLength });
  let text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = text.length + ((4 - (text.length % 4)) % 4);
  const glb = new ArrayBuffer(12 + 8 + jsonLength + 8 + binaryLength);
  const header = new DataView(glb);
  header.setUint32(0, MAGIC, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, glb.byteLength, true);
  header.setUint32(12, jsonLength, true);
  header.setUint32(16, JSON_CHUNK, true);
  const bytes = new Uint8Array(glb);
  bytes.fill(0x20, 20, 20 + jsonLength); // JSON is padded with spaces
  bytes.set(text, 20);
  text = null;
  const binaryStart = 20 + jsonLength;
  header.setUint32(binaryStart, binaryLength, true);
  header.setUint32(binaryStart + 4, BIN_CHUNK, true);
  let offset = binaryStart + 8;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return glb;
}

// --- reading ----------------------------------------------------------------------------

export async function parseGLB(buffer, THREE, { loadImage = defaultImage } = {}) {
  const header = new DataView(buffer);
  if (buffer.byteLength < 20 || header.getUint32(0, true) !== MAGIC) throw new Error("not a .glb file");
  let offset = 12;
  let json = null;
  let binary = null;
  while (offset + 8 <= buffer.byteLength) {
    const size = header.getUint32(offset, true);
    const type = header.getUint32(offset + 4, true);
    const body = buffer.slice(offset + 8, offset + 8 + size);
    if (type === JSON_CHUNK) json = JSON.parse(new TextDecoder().decode(body));
    if (type === BIN_CHUNK) binary = body;
    offset += 8 + size;
  }
  if (!json) throw new Error("the .glb file has no description");

  const viewBytes = (index) => {
    const view = json.bufferViews[index];
    if (view.buffer !== 0 || !binary) throw new Error("only .glb files with their data inside are read");
    return { bytes: binary, offset: view.byteOffset || 0, length: view.byteLength, stride: view.byteStride || 0 };
  };
  const readAccessor = (index) => {
    const entry = json.accessors[index];
    const Type = TYPES[entry.componentType];
    const size = COMPONENTS[entry.type];
    const out = new Float32Array(entry.count * size);
    if (entry.bufferView === undefined) return { array: out, size, Type, entry };
    const { bytes, offset: start, stride } = viewBytes(entry.bufferView);
    const element = Type.BYTES_PER_ELEMENT;
    const step = stride || element * size;
    const data = new DataView(bytes, start + (entry.byteOffset || 0));
    const get = {
      5120: (o) => data.getInt8(o), 5121: (o) => data.getUint8(o), 5122: (o) => data.getInt16(o, true),
      5123: (o) => data.getUint16(o, true), 5125: (o) => data.getUint32(o, true), 5126: (o) => data.getFloat32(o, true),
    }[entry.componentType];
    const scale = entry.normalized ? NORMALIZE[entry.componentType] || 1 : 1;
    for (let i = 0; i < entry.count; i++) {
      for (let c = 0; c < size; c++) out[i * size + c] = get(i * step + c * element) / scale;
    }
    return { array: out, size, Type, entry };
  };

  const textures = await Promise.all(
    (json.textures || []).map(async (texture) => {
      const image = json.images?.[texture.source];
      if (image?.bufferView === undefined) return null;
      const { bytes, offset: start, length } = viewBytes(image.bufferView);
      const picture = await loadImage(new Uint8Array(bytes, start, length), image.mimeType || "image/png");
      if (!picture) return null;
      const result = new THREE.Texture(picture);
      result.flipY = false;
      result.colorSpace = THREE.SRGBColorSpace;
      result.needsUpdate = true;
      return result;
    }),
  );
  const materials = (json.materials || []).map((entry) => {
    const pbr = entry.pbrMetallicRoughness || {};
    const [r, g, b, a] = pbr.baseColorFactor || [1, 1, 1, 1];
    const material = new THREE.MeshStandardMaterial({
      roughness: pbr.roughnessFactor ?? 1,
      metalness: pbr.metallicFactor ?? 1,
      transparent: entry.alphaMode === "BLEND",
      opacity: a,
      side: entry.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
    material.name = entry.name || "";
    material.color.setRGB(r, g, b); // glTF colours are linear, like three's working colours
    const map = pbr.baseColorTexture && textures[pbr.baseColorTexture.index];
    if (map) material.map = map;
    return material;
  });
  const meshes = (json.meshes || []).map((entry) =>
    entry.primitives
      .filter((primitive) => (primitive.mode ?? 4) === 4)
      .map((primitive) => {
        const geometry = new THREE.BufferGeometry();
        const add = (name, key) => {
          if (primitive.attributes[key] === undefined) return;
          const { array, size } = readAccessor(primitive.attributes[key]);
          geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
        };
        add("position", "POSITION");
        add("normal", "NORMAL");
        add("uv", "TEXCOORD_0");
        add("color", "COLOR_0");
        if (primitive.indices !== undefined) {
          const { array } = readAccessor(primitive.indices);
          const count = geometry.attributes.position.count;
          geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? Uint32Array.from(array) : Uint16Array.from(array), 1));
        }
        if (!geometry.attributes.normal) geometry.computeVertexNormals();
        let material = primitive.material !== undefined ? materials[primitive.material] : new THREE.MeshStandardMaterial();
        if (geometry.attributes.color) {
          material = material.clone();
          material.vertexColors = true;
        }
        return { geometry, material };
      }),
  );

  const objects = json.nodes.map((entry) => {
    const parts = entry.mesh !== undefined ? meshes[entry.mesh] : [];
    let object;
    if (parts.length === 1) object = new THREE.Mesh(parts[0].geometry, parts[0].material);
    else {
      object = new THREE.Group();
      for (const part of parts) object.add(new THREE.Mesh(part.geometry, part.material));
    }
    object.name = entry.name || "";
    if (entry.matrix) new THREE.Matrix4().fromArray(entry.matrix).decompose(object.position, object.quaternion, object.scale);
    if (entry.translation) object.position.fromArray(entry.translation);
    if (entry.rotation) object.quaternion.fromArray(entry.rotation);
    if (entry.scale) object.scale.fromArray(entry.scale);
    if (entry.extras) object.userData.extras = entry.extras;
    return object;
  });
  json.nodes.forEach((entry, i) => {
    for (const child of entry.children || []) objects[i].add(objects[child]);
  });
  const roots = (json.scenes?.[json.scene ?? 0]?.nodes || [0]).map((i) => objects[i]);
  if (roots.length === 1) return roots[0];
  const root = new THREE.Group();
  root.add(...roots);
  return root;
}

async function defaultImage(bytes, mimeType) {
  if (typeof createImageBitmap !== "function") return null; // no pictures outside a browser
  return createImageBitmap(new Blob([bytes], { type: mimeType }), { imageOrientation: "none" });
}

// --- several files in one download ---------------------------------------------------------

// A .zip file of `files` ([{name, data}], data an ArrayBuffer, a typed array or a string),
// stored without compression (.glb files hardly shrink anyway): every program opens it.
export function zipFiles(files) {
  const encoder = new TextEncoder();
  const entries = files.map(({ name, data }) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength);
    return { name: encoder.encode(name), bytes, crc: crc32(bytes) };
  });
  const local = entries.reduce((sum, e) => sum + 30 + e.name.length + e.bytes.length, 0);
  const central = entries.reduce((sum, e) => sum + 46 + e.name.length, 0);
  const out = new Uint8Array(local + central + 22);
  const view = new DataView(out.buffer);
  let at = 0;
  const offsets = [];
  for (const e of entries) {
    offsets.push(at);
    view.setUint32(at, 0x04034b50, true); // local file header
    view.setUint16(at + 4, 20, true); // version needed
    view.setUint16(at + 6, 0x0800, true); // names in UTF-8
    view.setUint16(at + 8, 0, true); // stored
    view.setUint32(at + 10, DOS_TIME, true);
    view.setUint32(at + 14, e.crc, true);
    view.setUint32(at + 18, e.bytes.length, true);
    view.setUint32(at + 22, e.bytes.length, true);
    view.setUint16(at + 26, e.name.length, true);
    out.set(e.name, at + 30);
    out.set(e.bytes, at + 30 + e.name.length);
    at += 30 + e.name.length + e.bytes.length;
  }
  const centralStart = at;
  entries.forEach((e, i) => {
    view.setUint32(at, 0x02014b50, true); // central directory header
    view.setUint16(at + 4, 20, true);
    view.setUint16(at + 6, 20, true);
    view.setUint16(at + 8, 0x0800, true);
    view.setUint16(at + 10, 0, true);
    view.setUint32(at + 12, DOS_TIME, true);
    view.setUint32(at + 16, e.crc, true);
    view.setUint32(at + 20, e.bytes.length, true);
    view.setUint32(at + 24, e.bytes.length, true);
    view.setUint16(at + 28, e.name.length, true);
    view.setUint32(at + 42, offsets[i], true);
    out.set(e.name, at + 46);
    at += 46 + e.name.length;
  });
  view.setUint32(at, 0x06054b50, true); // end of central directory
  view.setUint16(at + 8, entries.length, true);
  view.setUint16(at + 10, entries.length, true);
  view.setUint32(at + 12, at - centralStart, true);
  view.setUint32(at + 16, centralStart, true);
  return out.buffer;
}

const DOS_TIME = ((2026 - 1980) << 25) | (1 << 21) | (1 << 16); // 2026-01-01 00:00, fixed
let CRC_TABLE = null;
function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
