// Realistic 3D animals ("Animal style: Realistic"): the same zoo with natural proportions,
// rigged with a real skeleton so they walk on their legs (gait.js) instead of hopping.
//
// The skeleton (every bone is a joint the parts hang from; rigid parts, no skinning):
//   root ─ pelvis ─┬─ spine ─ chest ─┬─ neck ─ head ─ (face) ─┬─ jaw
//                  │                 │                        ├─ ear_left, ear_right
//                  │                 │                        └─ eye_left, eye_right
//                  │                 ├─ leg_fl_upper ─ leg_fl_lower ─ foot_fl   (and fr)
//                  ├─ leg_bl_upper ─ leg_bl_lower ─ foot_bl                     (and br)
//                  └─ tail_base ─ tail_tip
// The penguin is a biped (leg_l/leg_r, wing_l/wing_r for its flippers), the bee a flyer
// (thorax, abdomen, four wings, six small legs) and the octopus a crawler (eight arms of two
// bones each). Every model lists its bones in userData.bones (the animation exporter records
// them) and its rig in userData.rig (gait.js moves it). It faces +z, its feet on y = 0.
//
// Each animal's surface (fur, hide, feathers, wet skin, fuzz) gives its materials their fine
// detail (stage3d.js setSurface): built from simple shapes with the stage's helpers (`kit`).

let THREE;
let k;

// what each animal's skin is like (fur unless listed)
const SURFACE = { elephant: "hide", hippo: "hide", rhino: "hide", penguin: "feathers", octopus: "wet", bee: "fuzz" };

export function makeRealAnimal(kind, kit) {
  const build = BUILDERS[kind];
  if (!build) return null;
  k = kit;
  THREE = kit.THREE;
  kit.setSurface?.(SURFACE[kind] || "fur");
  try {
    const animal = build();
    animal.userData.realistic = true;
    // every bone's resting place and angle, for gait.js to come back to
    for (const bone of Object.values(animal.userData.bones || {})) {
      bone.userData.rest = { position: bone.position.clone(), rotation: bone.rotation.clone() };
    }
    return animal;
  } finally {
    kit.setSurface?.(null);
  }
}

// --- small parts ----------------------------------------------------------------------------

function mesh(geometry, color, options) {
  const result = new THREE.Mesh(geometry, k.soft(color, options));
  result.castShadow = true;
  result.receiveShadow = true;
  return k.shadeMesh ? k.shadeMesh(result) : result;
}

function cone(radius, height, color, options) {
  return mesh(new THREE.ConeGeometry(radius, height, k.seg(14, 5)), color, options);
}

// a limb segment hanging down from its joint (y = 0) to y = -length, thinner at the bottom
function taper(top, bottom, length, color) {
  const geometry = new THREE.CylinderGeometry(top, bottom, Math.max(length, 0.005), k.seg(14, 6), 1);
  geometry.translate(0, -length / 2, 0);
  return mesh(geometry, color);
}

function squash(object, x, y, z) {
  object.scale.set(x, y, z);
  return object;
}

function bone(name, x = 0, y = 0, z = 0) {
  const joint = new THREE.Group();
  joint.name = name;
  joint.position.set(x, y, z);
  return joint;
}

// a small, real eye: dark and glossy with a glint (no big cartoon whites); scaled flat to blink
function realEye(radius, iris = 0x1c130c) {
  const eye = new THREE.Group();
  const ball = k.blob(radius, iris, { gloss: true }, [16, 12]);
  const glint = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.28, k.seg(8, 4), k.seg(6, 3)), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  glint.position.set(radius * 0.3, radius * 0.35, radius * 0.78);
  eye.add(ball, glint);
  return eye;
}

// a point on an ellipsoid part (a blob scaled by `squash`), and the way out from it there
function onSurface(part, theta, phi) {
  const radius = part.geometry.parameters.radius;
  const [rx, ry, rz] = [radius * part.scale.x, radius * part.scale.y, radius * part.scale.z];
  const local = new THREE.Vector3(rx * Math.sin(theta) * Math.cos(phi), ry * Math.cos(theta), rz * Math.sin(theta) * Math.sin(phi));
  const normal = new THREE.Vector3(local.x / (rx * rx), local.y / (ry * ry), local.z / (rz * rz)).normalize();
  return { point: local.add(part.position), normal };
}

// marks painted on the coat, added beside the part they lie on (so they move with its bone):
// flat spots that follow the body's curve; `where` picks (theta, phi) for mark i
function coatMarks(parts, count, color, size, where, { stretch = 1, ring = false } = {}) {
  for (let i = 0; i < count; i++) {
    const part = parts[i % parts.length];
    const [theta, phi] = where(i);
    if (Math.cos(theta) < -0.35) continue; // not underneath, on the belly
    const { point, normal } = onSurface(part, theta, phi);
    const mark = k.blob(size * (0.75 + ((i * 37) % 10) / 20), color, {}, [12, 8]);
    mark.castShadow = false;
    squash(mark, 1, stretch, 0.25);
    mark.position.copy(point).addScaledVector(normal, -size * 0.12);
    mark.lookAt(point.clone().add(normal));
    mark.rotateZ(((i * 53) % 10) / 3);
    part.parent.add(mark);
    if (ring) {
      // a rosette: a lighter middle in the dark ring
      const middle = k.blob(size * 0.45, part.material.color.getHex(), {}, [10, 6]);
      middle.castShadow = false;
      squash(middle, 1, 1, 0.25);
      middle.position.copy(point).addScaledVector(normal, size * 0.02);
      middle.lookAt(point.clone().add(normal));
      part.parent.add(middle);
    }
  }
}

const golden = (i) => [0.35 + ((i * 0.618) % 1) * 1.6, (i * 2.399) % (Math.PI * 2)]; // spread evenly

// dark stripes across the back: arcs around a body part, from one side over the top to the
// other, at a few places along it; added beside the part (they move with its bone)
function bodyStripes(part, color, positions, thickness, arc = Math.PI * 1.2) {
  const radius = part.geometry.parameters.radius;
  positions.forEach((along, i) => {
    const rz = radius * part.scale.z;
    const shrink = Math.sqrt(Math.max(0.15, 1 - along * along));
    const stripe = mesh(new THREE.TorusGeometry(radius * part.scale.y * shrink * 1.01, thickness, k.seg(6, 3), k.seg(24, 8), arc), color);
    stripe.castShadow = false;
    // a torus lies around the z axis, so it already rings the body; turn the open part under
    // the belly and tip it a little, since a stripe is never quite straight
    stripe.scale.x = part.scale.x / part.scale.y;
    stripe.rotation.z = Math.PI / 2 - arc / 2;
    stripe.rotation.x = Math.sin(i * 1.7) * 0.18;
    stripe.position.set(part.position.x, part.position.y, part.position.z + along * rz);
    part.parent.add(stripe);
  });
}

// where a bone sits in the model (the bones are not turned while the model is built)
function modelPosition(joint) {
  const at = new THREE.Vector3();
  for (let node = joint; node && !node.userData.isRoot; node = node.parent) at.add(node.position);
  return at;
}

// --- four legs: the shared body ---------------------------------------------------------------

// A four-legged animal with its skeleton. Sizes in squares. Options: coat, belly, legLen
// (front), backLegLen, legThick, bodyLen, chestR, hipR, wide, neckLen, neckAngle, neckR,
// headR, headY (when no neck), muzzleLen, muzzleR, muzzleWide, muzzleColor, nose, ears
// ("pointed" | "round" | "long" | "none"), earColor, earInside, earSize, tailLen, tailR,
// tailLift, tailColor, tuft, feet ("hooves" | "paws"), footColor, lowerLeg, lowerThin,
// headDown, eyeR, eyeY, iris.
function quadruped(o) {
  const animal = new THREE.Group();
  animal.userData.isRoot = true;
  const wide = o.wide ?? 0.82;
  const front = o.legLen;
  const back = o.backLegLen ?? front;
  const chestR = o.chestR;
  const hipR = o.hipR ?? chestR * 0.88;
  const chestZ = o.bodyLen / 2 - chestR * 0.55;
  const hipZ = -o.bodyLen / 2 + hipR * 0.55;
  const chestY = front + chestR * 0.82;
  const hipY = back + hipR * 0.82;
  const bones = {};

  // pelvis (the hips), the spine and the chest: three bones, so the back can bend and sway
  const pelvis = bone("pelvis", 0, hipY, hipZ);
  const spine = bone("spine");
  const chestBone = bone("chest", 0, chestY - hipY, chestZ - hipZ);
  animal.add(pelvis);
  pelvis.add(spine);
  spine.add(chestBone);
  Object.assign(bones, { pelvis, spine, chest: chestBone });

  const hips = squash(k.blob(hipR, o.coat), wide, 1, 1.05);
  pelvis.add(hips);
  const chest = squash(k.blob(chestR, o.coat), wide, 1, 1.05);
  chestBone.add(chest);
  // the ribcage between them, as deep as the chest and narrowing a little to the loins
  const middle = Math.max(chestR, hipR) * 0.97;
  const length = (chestZ - hipZ) / (2 * middle) + 0.75;
  const barrel = k.at(squash(k.blob(middle, o.coat), wide * 0.96, 0.98, length), 0, (chestY - hipY) / 2, (chestZ - hipZ) / 2);
  const belly = k.at(squash(k.blob(middle * 0.8, o.belly ?? o.coat), wide * 0.8, 0.7, length - 0.4), 0, (chestY - hipY) / 2 - middle * 0.3, (chestZ - hipZ) / 2);
  spine.add(barrel, belly);
  // shoulder blades, standing out on top of the shoulders
  for (const side of [-1, 1]) chestBone.add(k.at(squash(k.blob(chestR * 0.42, o.coat), 0.55, 0.5, 1.1), side * chestR * 0.42 * wide, chestR * 0.62, -chestR * 0.1));

  // legs: shoulders hang from the chest, hips from the pelvis
  const thick = o.legThick ?? chestR * 0.3;
  const legs = {};
  for (const [key, side] of [["l", -1], ["r", 1]]) {
    legs[`f${key}`] = leg(o, `f${key}`, side * chestR * wide * 0.52, chestY - chestR * 0.35, thick, false, chestBone, chestY, bones);
    legs[`b${key}`] = leg(o, `b${key}`, side * hipR * wide * 0.52, hipY - hipR * 0.35, thick, true, pelvis, hipY, bones);
  }

  // the neck rises from the front of the chest; the head sits at its end. The head bone is
  // what the stage nods and tilts; the face inside it carries the animal's own pose (a
  // zebra holds its head low), so the animations add to that pose instead of undoing it
  const neck = bone("neck", 0, chestR * 0.35, chestR * 0.45);
  chestBone.add(neck);
  const neckModel = new THREE.Vector3(0, chestY + chestR * 0.35, chestZ + chestR * 0.45);
  const head = bone("head");
  if (o.neckLen) {
    const angle = o.neckAngle ?? 0.9;
    const end = [0, Math.sin(angle) * o.neckLen, Math.cos(angle) * o.neckLen];
    const neckR = o.neckR ?? chestR * 0.45;
    neck.add(k.tube([[0, 0, 0], [0, end[1] / 2, end[2] / 2 + 0.01], end], neckR, o.coat), k.at(k.blob(neckR * 1.05, o.coat), ...end));
    head.position.set(...end);
  } else {
    const headModel = new THREE.Vector3(0, chestY + chestR * (o.headY ?? 0.35), chestZ + chestR * 0.85);
    head.position.copy(headModel).sub(neckModel);
    // a short, thick neck joining the head to the shoulders
    neck.add(k.at(squash(k.blob(chestR * 0.55, o.coat), wide, 0.95, 1.1), 0, head.position.y * 0.5, head.position.z * 0.5));
  }
  neck.add(head);
  const face = new THREE.Group();
  head.add(face);
  const headR = o.headR;
  const skull = squash(k.blob(headR, o.coat), 0.88, 0.86, 1.05);
  const muzzleLen = o.muzzleLen ?? headR * 0.6;
  const muzzleR = o.muzzleR ?? headR * 0.55;
  const muzzleZ = headR * 0.55 + muzzleLen * 0.5;
  const muzzle = k.at(squash(k.blob(muzzleR, o.muzzleColor ?? o.coat), o.muzzleWide ?? 1, 0.72, muzzleLen / (2 * muzzleR) + 0.45), 0, -headR * 0.22, muzzleZ);
  const nose = k.at(squash(k.blob(muzzleR * 0.42, o.nose ?? 0x2a1d16, { gloss: true }), 1.35, 0.8, 0.6), 0, -headR * 0.22 + muzzleR * 0.28, muzzleZ + muzzleR * 0.45 + muzzleLen * 0.5);
  face.add(skull, muzzle, nose);
  // the lower jaw, hinged under the ears: it opens to grab, chew and pant
  const jaw = bone("jaw", 0, -headR * 0.3 - muzzleR * 0.25, headR * 0.35);
  jaw.add(k.at(squash(k.blob(muzzleR * 0.82, o.muzzleColor ?? o.coat), (o.muzzleWide ?? 1) * 0.9, 0.42, muzzleLen / (2 * muzzleR * 0.82) + 0.4), 0, -muzzleR * 0.02, muzzleZ - headR * 0.35 - muzzleLen * 0.05));
  jaw.add(k.at(squash(k.blob(muzzleR * 0.5, 0x5a2a2a), (o.muzzleWide ?? 1) * 0.8, 0.25, muzzleLen / (2 * muzzleR * 0.5) + 0.3), 0, muzzleR * 0.12, muzzleZ - headR * 0.35)); // inside the mouth
  face.add(jaw);
  const eyes = [-1, 1].map((side, i) => {
    const eye = k.at(realEye(o.eyeR ?? headR * 0.12, o.iris), side * headR * 0.58, headR * (o.eyeY ?? 0.2), headR * 0.44);
    eye.rotation.y = side * 0.75;
    eye.name = i ? "eye_right" : "eye_left";
    // a brow ridge over each eye: the eyes sit a little deeper, as real eyes do
    face.add(eye, k.at(squash(k.blob(headR * 0.17, o.coat), 1.3, 0.42, 0.9), side * headR * 0.5, headR * ((o.eyeY ?? 0.2) + 0.13), headR * 0.42));
    return eye;
  });
  face.rotation.x = o.headDown ?? 0;
  Object.assign(bones, { neck, head, jaw, eye_left: eyes[0], eye_right: eyes[1] });
  ears(face, o, headR, bones);

  let tail = null;
  if (o.tailLen) {
    const len = o.tailLen;
    const lift = o.tailLift ?? 0;
    const color = o.tailColor ?? o.coat;
    const radius = o.tailR ?? 0.015;
    tail = bone("tail_base", 0, hipR * 0.45, -hipR * 0.82);
    const mid = [0, -len * 0.45 + lift * 0.6, -len * 0.42];
    tail.add(k.tube([[0, 0, 0], [0, -len * 0.2 + lift * 0.3, -len * 0.3], mid], radius, color));
    const tip = bone("tail_tip", ...mid);
    const end = [0, -len + lift * 1.4 - mid[1], -len * 0.4 - mid[2]];
    tip.add(k.tube([[0, 0, 0], [0, end[1] * 0.5, end[2] * 0.5 - 0.01], end], radius * 0.85, color));
    if (o.tuft) tip.add(k.at(squash(k.blob(radius * 2.4, o.tuft), 1, 1.6, 1), ...end));
    tail.add(tip);
    pelvis.add(tail);
    Object.assign(bones, { tail_base: tail, tail_tip: tip });
  }

  const q = { animal, bones, legs, pelvis, spine, chestBone, neck, headBone: head, head: face, jaw, tail, eyes, chest, hips, barrel, headR, chestY, chestZ, hipY, hipZ, muzzleZ, skull, muzzle };
  // put a part on a bone, from where it would be in the whole model
  q.add = (part, boneName) => {
    const joint = bones[boneName];
    part.position.sub(modelPosition(joint));
    joint.add(part);
    return part;
  };
  // swap the tail for the animal's own (a fox's brush): `part` is placed in the model
  q.setTail = (part) => {
    if (q.tail) q.tail.parent.remove(q.tail);
    delete bones.tail_tip;
    part.name = "tail_base";
    q.add(part, "pelvis");
    bones.tail_base = part;
    q.tail = part;
  };
  return q;
}

// One leg, hanging from its girdle bone (the chest for the front legs, the pelvis for the
// hind legs): a muscled upper leg from the shoulder or hip to the knee (or hock), a slimmer
// lower leg, and a hoof or a paw flat on the ground.
function leg(o, key, x, top, thick, isBack, girdle, girdleY, bones) {
  const upper = bone(`leg_${key}_upper`, x, top - girdleY, 0);
  girdle.add(upper);
  const knee = top * 0.48;
  const upperLen = top - knee;
  const lowerR = thick * (o.lowerThin ?? 0.68);
  const hooves = o.feet === "hooves";
  const footTop = hooves ? 0.045 : lowerR * 0.6;
  const lowerLen = Math.max(knee - footTop, 0.01);
  // the muscle at the top: a thigh behind, a shoulder in front
  upper.add(k.at(squash(k.blob(thick * (isBack ? 1.55 : 1.3), o.coat), 0.72, 1.25, 1.15), 0, -upperLen * 0.18, isBack ? -thick * 0.15 : 0));
  upper.add(taper(thick, lowerR * 1.15, upperLen, o.coat));
  const lower = bone(`leg_${key}_lower`, 0, -upperLen, 0);
  upper.add(lower);
  lower.add(k.blob(lowerR * 1.12, o.lowerLeg ?? o.coat, {}, [14, 10])); // the knee joint
  lower.add(taper(lowerR * 1.05, lowerR * 0.85, lowerLen, o.lowerLeg ?? o.coat));
  const foot = bone(`foot_${key}`, 0, -lowerLen, 0);
  lower.add(foot);
  if (hooves) {
    foot.add(k.at(mesh(new THREE.CylinderGeometry(lowerR * 1.05, lowerR * 1.25, 0.045, k.seg(14, 6)), o.footColor ?? 0x2b241f, { gloss: true }), 0, -footTop / 2, 0));
  } else {
    foot.add(k.at(squash(k.blob(lowerR * 1.25, o.footColor ?? o.lowerLeg ?? o.coat), 1, 0.55, 1.35), 0, -footTop + lowerR * 0.69, lowerR * 0.35));
  }
  if (isBack) {
    // a hind leg stands with the hock bent back a little
    upper.rotation.x = 0.12;
    lower.rotation.x = -0.22;
    foot.rotation.x = 0.1;
  }
  Object.assign(bones, { [`leg_${key}_upper`]: upper, [`leg_${key}_lower`]: lower, [`foot_${key}`]: foot });
  return { upper, lower, foot, length: top, back: isBack };
}

// the ears, each on its own pivot (ear_left, ear_right) so it can twitch
function ears(face, o, headR, bones) {
  if (o.ears === "none") return;
  const color = o.earColor ?? o.coat;
  for (const side of [-1, 1]) {
    let pivot;
    if (o.ears === "pointed") {
      pivot = bone("", side * headR * 0.48, headR * 0.5, -headR * 0.12);
      const ear = k.at(cone(headR * 0.3, headR * 0.75, color), 0, headR * 0.32, 0);
      ear.add(k.at(squash(cone(headR * 0.18, headR * 0.5, o.earInside ?? 0x3a2a20), 1, 1, 0.5), 0, -headR * 0.06, headR * 0.1));
      pivot.add(ear);
      pivot.rotation.z = -side * 0.3;
    } else if (o.ears === "long") {
      pivot = bone("", side * headR * 0.5, headR * 0.6, -headR * 0.25);
      pivot.add(k.at(squash(k.blob(headR * 0.3, color), 0.55, 1.5, 0.35), side * headR * 0.12, headR * 0.1, 0));
      pivot.rotation.z = -side * 0.75;
    } else {
      pivot = bone("", side * headR * 0.62, headR * 0.62, -headR * 0.2);
      const size = headR * (o.earSize ?? 0.3);
      pivot.add(squash(k.blob(size, color), 1, 1, 0.42));
      pivot.add(k.at(squash(k.blob(size * 0.6, o.earInside ?? 0xd9b59a), 1, 1, 0.4), 0, 0, headR * 0.05));
    }
    pivot.name = side < 0 ? "ear_left" : "ear_right";
    pivot.userData.side = side;
    bones[pivot.name] = pivot;
    face.add(pivot);
  }
}

function done(q, extra = {}) {
  const { animal } = q;
  animal.rotation.order = "YXZ";
  const legs = Object.values(q.legs);
  Object.assign(animal.userData, {
    head: q.headBone,
    eyes: q.eyes,
    tail: q.tail,
    bones: q.bones,
    rig: {
      type: "quadruped",
      legs: q.legs,
      pelvis: q.pelvis,
      spine: q.spine,
      chest: q.chestBone,
      neck: q.neck,
      jaw: q.jaw,
      tailTip: q.bones.tail_tip || null,
      ears: [q.bones.ear_left, q.bones.ear_right].filter(Boolean),
      legLength: Math.min(...legs.map((l) => l.length)),
    },
    ...extra,
  });
  return animal;
}

// --- the animals ------------------------------------------------------------------------------

const BUILDERS = {
  lion() {
    const q = quadruped({
      coat: 0xc49a5c, belly: 0xdcc394, legLen: 0.25, bodyLen: 0.62, chestR: 0.15, hipR: 0.13, headR: 0.12,
      muzzleR: 0.065, muzzleLen: 0.06, muzzleColor: 0xd9bf91, nose: 0x5a3326, ears: "round", earSize: 0.25,
      tailLen: 0.34, tailR: 0.016, tuft: 0x4a2c18, feet: "paws", iris: 0x6b4a16,
    });
    // a mane: uneven tufts of different sizes, deeper towards the back, framing the face
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 + Math.sin(i * 2.3) * 0.15;
      const size = 0.06 + ((i * 7) % 5) * 0.008;
      const reach = 0.105 + ((i * 3) % 4) * 0.01;
      q.head.add(k.at(k.lumpy(size, [0x7a4a22, 0x8f5a2a, 0x6a3e1c][i % 3], i), Math.cos(angle) * reach, Math.sin(angle) * reach - 0.02, -0.03 - (i % 3) * 0.03));
    }
    q.head.add(k.at(squash(k.lumpy(0.14, 0x6e4220, 3), 1.05, 1.15, 1), 0, -0.03, -0.11));
    q.add(k.at(squash(k.lumpy(0.12, 0x7a4a22, 7), 0.9, 1, 1), 0, q.chestY + 0.05, q.chestZ + 0.04), "chest");
    return done(q);
  },

  leopard() {
    const q = quadruped({
      coat: 0xd8a85a, belly: 0xf1dfba, legLen: 0.19, bodyLen: 0.64, chestR: 0.12, hipR: 0.115, headR: 0.1,
      muzzleR: 0.05, muzzleLen: 0.04, muzzleColor: 0xeedbb5, nose: 0x8a4a40, ears: "round", earSize: 0.24,
      tailLen: 0.44, tailR: 0.016, tuft: 0x2a2018, tailLift: 0.12, feet: "paws", iris: 0x8a8a20,
    });
    coatMarks([q.barrel, q.chest, q.hips], 78, 0x2e2418, 0.016, golden, { ring: true });
    coatMarks([q.skull], 8, 0x2e2418, 0.01, (i) => [0.3 + (i % 4) * 0.25, Math.PI * 1.5 + ((i % 3) - 1) * 0.6]);
    return done(q);
  },

  tiger() {
    const q = quadruped({
      coat: 0xd8782a, belly: 0xf4e9d8, legLen: 0.2, bodyLen: 0.7, chestR: 0.15, hipR: 0.14, headR: 0.12,
      muzzleR: 0.065, muzzleLen: 0.045, muzzleColor: 0xf6efe4, nose: 0x8a4a40, ears: "round", earSize: 0.22, earInside: 0xf5efe4,
      tailLen: 0.42, tailR: 0.018, tuft: 0x1a1512, tailLift: 0.05, feet: "paws", iris: 0x9a8a2a,
    });
    bodyStripes(q.barrel, 0x1a1512, [-0.7, -0.4, -0.1, 0.2, 0.5], 0.012);
    bodyStripes(q.chest, 0x1a1512, [-0.2, 0.3], 0.011);
    bodyStripes(q.hips, 0x1a1512, [-0.4, 0.1], 0.011);
    for (const side of [-1, 1]) q.head.add(k.at(squash(k.blob(0.05, 0xf6efe4), 0.6, 0.8, 0.5), side * 0.07, -0.035, 0.07)); // white cheeks
    return done(q);
  },

  hyena() {
    const q = quadruped({
      coat: 0xb39b74, belly: 0xc9b58f, legLen: 0.29, backLegLen: 0.2, bodyLen: 0.56, chestR: 0.15, hipR: 0.11, headR: 0.11,
      muzzleR: 0.055, muzzleLen: 0.08, muzzleColor: 0x3d3128, nose: 0x161210, ears: "round", earSize: 0.36, earColor: 0x8c7552,
      tailLen: 0.2, tailR: 0.02, tuft: 0x2a2219, feet: "paws", lowerLeg: 0xa48c66, iris: 0x3a2412,
    });
    coatMarks([q.barrel, q.chest, q.hips], 30, 0x3f3122, 0.025, golden);
    q.add(k.at(squash(k.blob(0.04, 0x4a3a28), 0.5, 0.6, 2.6), 0, q.chestY + 0.14, q.chestZ - 0.08), "chest"); // a short dark mane
    return done(q);
  },

  zebra() {
    const q = quadruped({
      coat: 0xf3f1ec, legLen: 0.32, bodyLen: 0.62, chestR: 0.14, hipR: 0.14, neckLen: 0.22, neckAngle: 0.85, neckR: 0.055,
      headR: 0.085, muzzleR: 0.05, muzzleLen: 0.17, muzzleColor: 0xf3f1ec, nose: 0x2a2a2a, ears: "long", headDown: 0.55,
      tailLen: 0.26, tailR: 0.012, tuft: 0x1c1c1c, feet: "hooves", lowerThin: 0.75, iris: 0x1a120c,
    });
    bodyStripes(q.barrel, 0x1c1c1c, [-0.8, -0.55, -0.3, -0.05, 0.2, 0.45, 0.7], 0.014, Math.PI * 1.35);
    bodyStripes(q.chest, 0x1c1c1c, [-0.3, 0.2], 0.013, Math.PI * 1.3);
    bodyStripes(q.hips, 0x1c1c1c, [-0.6, -0.2, 0.25], 0.013, Math.PI * 1.3);
    // a black muzzle and the upright mane along the neck
    q.head.add(k.at(squash(k.blob(0.05, 0x2a2a2a), 1, 0.85, 0.9), 0, -0.024, q.muzzleZ + 0.07));
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      q.add(k.at(squash(k.blob(0.026, i % 2 ? 0x1c1c1c : 0xf3f1ec), 0.45, 1.2, 0.9), 0, q.chestY + 0.17 + t * 0.15, q.chestZ + 0.06 + t * 0.12), "neck");
    }
    return done(q);
  },

  gazelle() {
    const q = quadruped({
      coat: 0xc98c52, belly: 0xf6f1e8, legLen: 0.33, bodyLen: 0.5, chestR: 0.1, hipR: 0.095, legThick: 0.022, neckLen: 0.19,
      neckAngle: 1.0, neckR: 0.034, headR: 0.068, muzzleR: 0.036, muzzleLen: 0.08, nose: 0x2a2420, ears: "long",
      headDown: 0.35, tailLen: 0.08, tailR: 0.012, tailColor: 0x2a1e16, feet: "hooves", iris: 0x1a120c,
    });
    // the dark stripe along the side, and lyre-shaped ringed horns
    for (const side of [-1, 1]) {
      const stripe = k.at(squash(k.blob(0.03, 0x3a2a1c), 0.3, 0.45, 5.5), side * 0.083, q.chestY - 0.03, (q.chestZ + q.hipZ) / 2);
      stripe.castShadow = false;
      q.add(stripe, "spine");
      q.head.add(k.tube([[side * 0.025, 0.05, -0.01], [side * 0.04, 0.13, -0.04], [side * 0.025, 0.21, -0.05], [side * 0.035, 0.26, -0.02]], 0.009, 0x2a2420, { gloss: true }));
    }
    q.head.add(k.at(squash(k.blob(0.025, 0xf6f1e8), 0.6, 1.4, 0.4), 0, 0.02, 0.07)); // white face blaze
    return done(q);
  },

  giraffe() {
    const q = quadruped({
      coat: 0xe2b273, belly: 0xefd2a4, legLen: 0.55, backLegLen: 0.48, bodyLen: 0.56, chestR: 0.15, hipR: 0.12, legThick: 0.034,
      neckLen: 0.6, neckAngle: 1.2, neckR: 0.05, headR: 0.075, muzzleR: 0.042, muzzleLen: 0.1, muzzleColor: 0xe9c48e,
      nose: 0x4a3020, ears: "long", headDown: 0.6, tailLen: 0.3, tailR: 0.01, tuft: 0x2a1a10, feet: "hooves", lowerThin: 0.8,
    });
    coatMarks([q.barrel, q.chest, q.hips], 36, 0x8c4f22, 0.042, golden, { stretch: 0.85 });
    // patches up the neck, the dark mane and the two furry horns
    for (let i = 0; i < 9; i++) {
      const t = (i + 0.5) / 9;
      const side = i % 2 ? 1 : -1;
      const patch = k.at(squash(k.blob(0.03, 0x8c4f22), 0.3, 1, 1), side * 0.043, q.chestY + 0.07 + t * 0.54, q.chestZ + 0.08 + t * 0.2);
      patch.castShadow = false;
      q.add(patch, "neck");
      q.add(k.at(squash(k.blob(0.02, 0x6e3c1a), 0.4, 1.2, 1), 0, q.chestY + 0.12 + t * 0.52, q.chestZ + 0.04 + t * 0.19), "neck");
    }
    for (const side of [-1, 1]) {
      const horn = k.at(k.limb(0.012, 0.06, 0xe2b273), side * 0.028, 0.1, -0.03);
      horn.add(k.at(k.blob(0.017, 0x2a1a10), 0, 0.04, 0));
      q.head.add(horn);
    }
    const giraffe = done(q);
    giraffe.userData.tall = 0.55; // the speech bubble goes above its head
    return giraffe;
  },

  elephant() {
    const q = quadruped({
      coat: 0x8c8884, legLen: 0.3, bodyLen: 0.68, chestR: 0.24, hipR: 0.22, wide: 0.86, legThick: 0.075, lowerThin: 0.92,
      headR: 0.16, headY: 0.55, muzzleR: 0.075, muzzleLen: 0.03, nose: 0x8c8884, ears: "none",
      tailLen: 0.3, tailR: 0.012, tuft: 0x3a3836, feet: "paws", footColor: 0xbfb6a6, eyeR: 0.016, eyeY: 0.1,
    });
    // big ears that can flap (ear bones), a long trunk reaching to the ground, two tusks
    for (const side of [-1, 1]) {
      const ear = bone(side < 0 ? "ear_left" : "ear_right", side * 0.12, 0.05, -0.06);
      ear.add(k.at(squash(k.blob(0.17, 0x85807b), 0.16, 1.1, 0.9), side * 0.05, -0.03, 0));
      ear.rotation.y = side * 0.5;
      ear.userData.side = side;
      q.head.add(ear);
      q.bones[ear.name] = ear;
      q.head.add(k.tube([[side * 0.05, -0.1, 0.12], [side * 0.06, -0.17, 0.19], [side * 0.05, -0.19, 0.25]], 0.014, 0xf1e9d6, { gloss: true }));
    }
    const trunk = k.tube([[0, -0.06, 0.15], [0, -0.16, 0.21], [0, -0.3, 0.23], [0, -0.42, 0.25], [0, -0.48, 0.3]], 0.038, 0x8c8884);
    const tip = k.at(k.blob(0.03, 0x7a7672), 0, -0.48, 0.3);
    q.head.add(trunk, tip);
    return done(q, { wiggle: [trunk, tip] });
  },

  hippo() {
    const q = quadruped({
      coat: 0x8e7b84, belly: 0xc9a1a9, legLen: 0.12, bodyLen: 0.7, chestR: 0.22, hipR: 0.21, wide: 1.0, legThick: 0.06, lowerThin: 0.95,
      headR: 0.13, headY: 0.2, muzzleR: 0.12, muzzleLen: 0.1, muzzleWide: 1.35, muzzleColor: 0xa48c95, nose: 0x6e5a64, ears: "round",
      earSize: 0.16, tailLen: 0.08, tailR: 0.015, feet: "paws", footColor: 0x6e5a64, eyeR: 0.018, eyeY: 0.55,
    });
    // pink cheeks and two nostrils on top of the wide muzzle
    for (const side of [-1, 1]) {
      q.head.add(k.at(squash(k.blob(0.05, 0xd6a3ad), 0.7, 0.6, 0.6), side * 0.12, -0.08, q.muzzleZ - 0.02));
      q.head.add(k.at(k.blob(0.014, 0x3a2e34), side * 0.035, 0.0, q.muzzleZ + 0.1));
    }
    return done(q);
  },

  rhino() {
    const q = quadruped({
      coat: 0x8b867e, legLen: 0.17, bodyLen: 0.72, chestR: 0.2, hipR: 0.19, wide: 0.92, legThick: 0.06, lowerThin: 0.9,
      headR: 0.12, headY: 0.1, muzzleR: 0.085, muzzleLen: 0.14, nose: 0x6e6a63, ears: "pointed", earInside: 0x6e6a63,
      headDown: 0.35, tailLen: 0.14, tailR: 0.01, tuft: 0x3a3836, feet: "paws", footColor: 0x5e5a54, eyeR: 0.014,
    });
    const big = k.at(cone(0.04, 0.17, 0xd5ccb8, { gloss: true }), 0, 0.03, q.muzzleZ + 0.07);
    big.rotation.x = -0.35;
    const small = k.at(cone(0.028, 0.08, 0xd5ccb8, { gloss: true }), 0, 0.03, q.muzzleZ - 0.06);
    small.rotation.x = -0.2;
    q.head.add(big, small);
    // the armour-like folds at the shoulder and the hip
    const along = (z) => (z - modelPosition(q.spine).z - q.barrel.position.z) / (q.barrel.geometry.parameters.radius * q.barrel.scale.z);
    bodyStripes(q.barrel, 0x7a756e, [along(q.chestZ - 0.08), along(q.hipZ + 0.08)], 0.012, Math.PI * 1.1);
    return done(q);
  },

  fox() {
    const q = quadruped({
      coat: 0xc8642a, belly: 0xf2ebdc, legLen: 0.2, bodyLen: 0.5, chestR: 0.1, hipR: 0.09, legThick: 0.025, lowerLeg: 0x2a1e18,
      headR: 0.085, headY: 0.55, muzzleR: 0.036, muzzleLen: 0.09, muzzleColor: 0xf2ebdc, nose: 0x111111, ears: "pointed",
      earInside: 0x2a1e18, feet: "paws", iris: 0x9a5a12,
    });
    // a big bushy tail with a white tip
    const tail = k.at(new THREE.Group(), 0, q.hipY + 0.02, q.hipZ - 0.08);
    const brush = k.at(squash(k.blob(0.07, 0xc8642a), 0.8, 0.8, 2.3), 0, -0.04, -0.14);
    brush.rotation.x = 0.45;
    tail.add(brush, k.at(squash(k.blob(0.05, 0xf6f1e8), 0.8, 0.8, 1.1), 0, -0.1, -0.28));
    q.setTail(tail);
    q.head.add(k.at(squash(k.blob(0.05, 0xf2ebdc), 0.9, 0.7, 0.6), 0, -0.04, 0.06)); // white cheeks
    return done(q);
  },

  lemur() {
    const q = quadruped({
      coat: 0x9b9b9f, belly: 0xebe9e4, legLen: 0.2, backLegLen: 0.22, bodyLen: 0.45, chestR: 0.1, hipR: 0.11, legThick: 0.025,
      lowerLeg: 0x8a8a8e, headR: 0.08, headY: 0.6, muzzleR: 0.03, muzzleLen: 0.05, muzzleColor: 0x2a2a2a, nose: 0x111111,
      ears: "round", earSize: 0.32, earColor: 0x8a8a8e, feet: "paws", footColor: 0x2a2a2a, iris: 0xe08a12, eyeR: 0.016,
    });
    // a white face with dark eye patches, and the long black-and-white ringed tail held up
    q.head.add(k.at(squash(k.blob(0.07, 0xf4f2ee), 0.9, 0.85, 0.6), 0, 0, 0.035));
    for (const side of [-1, 1]) q.head.add(k.at(squash(k.blob(0.024, 0x1c1c1c), 1, 1.2, 0.5), side * 0.048, 0.016, 0.06));
    const tail = k.at(new THREE.Group(), 0, q.hipY + 0.05, q.hipZ - 0.1);
    const path = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.1, -0.12], [0, 0.32, -0.18], [0, 0.55, -0.1], [0, 0.66, 0.03]].map((p) => new THREE.Vector3(...p)));
    for (let i = 0; i < 16; i++) tail.add(k.at(k.blob(0.028, i % 2 ? 0x1c1c1c : 0xf4f2ee, {}, [12, 8]), ...path.getPoint(i / 15).toArray()));
    q.setTail(tail);
    return done(q);
  },

  beaver() {
    const q = quadruped({
      coat: 0x6b4a2f, belly: 0x86603e, legLen: 0.08, bodyLen: 0.5, chestR: 0.14, hipR: 0.16, wide: 0.9, legThick: 0.035,
      headR: 0.1, headY: 0.35, muzzleR: 0.05, muzzleLen: 0.05, muzzleColor: 0x5a3e28, nose: 0x1a120c, ears: "round",
      earSize: 0.18, feet: "paws", footColor: 0x2f241c,
    });
    for (const side of [-1, 1]) q.head.add(k.at(mesh(new THREE.BoxGeometry(0.018, 0.035, 0.01), 0xe8a23a, { gloss: true }), side * 0.01, -0.075, q.muzzleZ + 0.035));
    const tail = k.at(new THREE.Group(), 0, 0.05, q.hipZ - 0.12);
    tail.add(k.at(squash(k.blob(0.1, 0x3a2c24), 0.9, 0.18, 1.6), 0, 0, -0.12)); // the flat paddle
    q.setTail(tail);
    return done(q);
  },

  monkey() {
    const q = quadruped({
      coat: 0x6b4a2c, belly: 0x8a6a4a, legLen: 0.27, backLegLen: 0.2, bodyLen: 0.42, chestR: 0.12, hipR: 0.1, legThick: 0.03,
      headR: 0.1, headY: 0.75, muzzleR: 0.045, muzzleLen: 0.04, muzzleColor: 0xd5ae8a, nose: 0x5a3a28, ears: "round",
      earSize: 0.26, earColor: 0xc9a07e, earInside: 0xb38a6a, feet: "paws", footColor: 0x4a3220, tailLen: 0.4, tailR: 0.016,
      tailLift: 0.35, iris: 0x3a2412,
    });
    q.head.add(k.at(squash(k.blob(0.075, 0xd5ae8a), 0.9, 0.9, 0.55), 0, -0.01, 0.045)); // the bare face
    return done(q);
  },

  gorilla() {
    const q = quadruped({
      coat: 0x26262a, belly: 0x2e2e32, legLen: 0.34, backLegLen: 0.2, bodyLen: 0.48, chestR: 0.19, hipR: 0.13, wide: 0.95,
      legThick: 0.06, headR: 0.13, headY: 0.55, muzzleR: 0.07, muzzleLen: 0.04, muzzleColor: 0x3a3838, nose: 0x1a1a1a,
      ears: "round", earSize: 0.15, feet: "paws", footColor: 0x1c1c1e, iris: 0x3a2412,
    });
    // a flat dark face with a heavy brow, a crest on top and a silver saddle
    q.head.add(k.at(squash(k.blob(0.09, 0x353333), 1, 0.95, 0.55), 0, -0.02, 0.06), k.at(squash(k.blob(0.1, 0x26262a), 1.2, 0.35, 0.6), 0, 0.05, 0.07));
    q.head.add(k.at(squash(k.blob(0.07, 0x26262a), 0.5, 1, 1.2), 0, 0.11, -0.03));
    q.add(k.at(squash(k.blob(0.13, 0x6a6a6e), 0.95, 0.4, 1.1), 0, (q.chestY + q.hipY) / 2 + 0.11, (q.chestZ + q.hipZ) / 2), "spine");
    return done(q);
  },

  penguin() {
    // an emperor penguin, a biped: tall and upright, black back, white front, golden ear
    // patches; two short legs with webbed feet and two flippers (wings) on the chest
    const penguin = new THREE.Group();
    penguin.userData.isRoot = true;
    const bones = {};
    const pelvis = bone("pelvis", 0, 0.12, 0);
    const spine = bone("spine");
    const chest = bone("chest", 0, 0.17, 0);
    penguin.add(pelvis);
    pelvis.add(spine);
    spine.add(chest);
    pelvis.add(k.at(squash(k.blob(0.15, 0x1e2228), 0.88, 1, 0.85), 0, 0.06, -0.01), k.at(squash(k.blob(0.135, 0xf4f2ec), 0.82, 0.95, 0.72), 0, 0.05, 0.035));
    chest.add(k.at(squash(k.blob(0.13, 0x1e2228), 0.85, 1.25, 0.82), 0, 0, -0.01), k.at(squash(k.blob(0.115, 0xf4f2ec), 0.78, 1.2, 0.7), 0, -0.01, 0.035));
    const legs = {};
    for (const [key, side] of [["l", -1], ["r", 1]]) {
      const upper = bone(`leg_${key}_upper`, side * 0.055, -0.02, 0.01);
      upper.add(taper(0.028, 0.022, 0.06, 0x2a2a2e));
      const lower = bone(`leg_${key}_lower`, 0, -0.06, 0);
      lower.add(taper(0.02, 0.018, 0.03, 0x3a3a3e));
      const foot = bone(`foot_${key}`, 0, -0.03, 0);
      foot.add(k.at(squash(k.blob(0.04, 0x3a3a3e), 1, 0.3, 1.5), 0, -0.004, 0.04));
      lower.add(foot);
      upper.add(lower);
      pelvis.add(upper);
      Object.assign(bones, { [`leg_${key}_upper`]: upper, [`leg_${key}_lower`]: lower, [`foot_${key}`]: foot });
      legs[key] = { upper, lower, foot, length: 0.1, back: false };
      // a flipper on each side of the chest, in two bones so it can fold
      const wing = bone(`wing_${key}_upper`, side * 0.115, 0.06, 0);
      wing.add(k.at(squash(k.blob(0.055, 0x1e2228), 0.18, 1.2, 0.6), 0, -0.05, 0));
      const tip = bone(`wing_${key}_lower`, 0, -0.1, 0);
      tip.add(k.at(squash(k.blob(0.045, 0x1e2228), 0.16, 1.1, 0.55), 0, -0.04, 0));
      wing.add(tip);
      wing.rotation.z = side * 0.18;
      chest.add(wing);
      Object.assign(bones, { [wing.name]: wing, [tip.name]: tip });
    }
    const tail = bone("tail_base", 0, 0.0, -0.11);
    tail.add(k.at(squash(cone(0.03, 0.06, 0x1e2228), 1, 1, 0.5), 0, -0.02, -0.02));
    pelvis.add(tail);
    const neck = bone("neck", 0, 0.16, 0.01);
    chest.add(neck);
    const head = bone("head", 0, 0.08, 0.01);
    neck.add(head);
    head.add(squash(k.blob(0.085, 0x1e2228), 0.95, 1, 1.05));
    for (const side of [-1, 1]) head.add(k.at(squash(k.blob(0.035, 0xf0b432), 0.4, 1.2, 0.8), side * 0.07, -0.03, -0.005));
    const beak = k.at(squash(cone(0.022, 0.12, 0x1e2228, { gloss: true }), 1, 1, 0.7), 0, -0.015, 0.11);
    beak.rotation.x = Math.PI / 2 + 0.25;
    beak.add(k.at(squash(cone(0.01, 0.06, 0xe8823a), 1.6, 1, 0.6), 0, -0.02, -0.01));
    head.add(beak);
    const jaw = bone("jaw", 0, -0.035, 0.05); // the lower half of the beak opens
    const lowerBeak = k.at(squash(cone(0.016, 0.1, 0x2a2a2e, { gloss: true }), 1, 1, 0.55), 0, -0.005, 0.05);
    lowerBeak.rotation.x = Math.PI / 2 + 0.1;
    jaw.add(lowerBeak);
    head.add(jaw);
    const eyes = [-1, 1].map((side, i) => {
      const eye = k.at(realEye(0.012), side * 0.052, 0.02, 0.06);
      eye.rotation.y = side * 0.7;
      eye.name = i ? "eye_right" : "eye_left";
      head.add(eye);
      return eye;
    });
    Object.assign(bones, { pelvis, spine, chest, neck, head, jaw, tail_base: tail, eye_left: eyes[0], eye_right: eyes[1] });
    penguin.rotation.order = "YXZ";
    Object.assign(penguin.userData, {
      head,
      eyes,
      tail,
      bones,
      rig: {
        type: "biped",
        legs,
        pelvis,
        spine,
        chest,
        neck,
        jaw,
        wings: [bones.wing_l_upper, bones.wing_r_upper],
        ears: [],
        legLength: 0.12,
      },
    });
    return penguin;
  },

  bee() {
    // a honeybee, a flyer: a fuzzy golden thorax, a banded abdomen on its own joint, big
    // dark eyes, four veined wings and six small legs
    const bee = new THREE.Group();
    bee.userData.isRoot = true;
    const thorax = bone("thorax", 0, 0.38, 0);
    bee.add(thorax);
    thorax.add(k.blob(0.075, 0x9a6a24));
    const abdomen = bone("abdomen", 0, -0.01, -0.07);
    abdomen.add(k.at(squash(k.blob(0.085, 0xd9a032), 0.85, 0.8, 1.45), 0, -0.01, -0.08));
    for (const z of [-0.03, -0.08, -0.13, -0.18]) {
      const across = 0.085 * Math.sqrt(Math.max(0.1, 1 - ((z + 0.08) / 0.123) ** 2));
      const band = k.at(mesh(new THREE.TorusGeometry(across * 0.82, 0.016, k.seg(8, 3), k.seg(24, 8)), 0x2a1a0c), 0, -0.01, z);
      band.scale.y = 0.95;
      abdomen.add(band);
    }
    thorax.add(abdomen);
    const bones = { thorax, abdomen };
    let n = 0;
    for (const z of [0.03, 0, -0.03]) {
      for (const side of [-1, 1]) {
        const leg = bone(`leg_${side < 0 ? "l" : "r"}${(n >> 1) + 1}`, side * 0.03, -0.05, z);
        leg.add(k.tube([[0, 0, 0], [side * 0.04, -0.04, 0.01], [side * 0.045, -0.08, 0.025]], 0.006, 0x2a1a0c));
        thorax.add(leg);
        bones[leg.name] = leg;
        n++;
      }
    }
    const wings = [];
    for (const [side, back] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
      const pivot = bone(`wing_${back ? "b" : "f"}${side < 0 ? "l" : "r"}`, side * 0.03, 0.07, -back * 0.04);
      const wing = k.blob(0.13 - back * 0.03, 0xdcecff, { transparent: true, opacity: 0.62, depthWrite: false });
      wing.castShadow = false;
      squash(wing, 1, 0.06, 0.42);
      wing.position.x = side * (0.11 - back * 0.03);
      wing.rotation.z = side * 0.3;
      wing.rotation.y = -side * (0.35 + back * 0.3);
      pivot.add(wing);
      pivot.userData.side = side;
      thorax.add(pivot);
      bones[pivot.name] = pivot;
      wings.push(pivot);
    }
    const head = bone("head", 0, 0.01, 0.1);
    thorax.add(head);
    head.add(squash(k.blob(0.055, 0x2a1e14), 1.1, 1, 0.8));
    const eyes = [-1, 1].map((side, i) => {
      const eye = k.at(new THREE.Group(), side * 0.045, 0.01, 0.01);
      eye.add(squash(k.blob(0.028, 0x161210, { gloss: true }), 0.7, 1.3, 0.9));
      eye.name = i ? "eye_right" : "eye_left";
      head.add(eye);
      return eye;
    });
    for (const side of [-1, 1]) head.add(k.tube([[side * 0.015, 0.04, 0.03], [side * 0.03, 0.1, 0.05], [side * 0.05, 0.12, 0.1]], 0.005, 0x1a120c));
    Object.assign(bones, { head, eye_left: eyes[0], eye_right: eyes[1] });
    bee.rotation.order = "YXZ";
    Object.assign(bee.userData, { head, eyes, wings, bones, rig: { type: "flyer", chest: thorax, abdomen, ears: [] } });
    return bee;
  },

  octopus() {
    // a common octopus, a crawler: a soft mantle behind the eyes, eight long tapering arms of
    // two bones each that curl as it crawls, mottled wet skin
    const octopus = new THREE.Group();
    octopus.userData.isRoot = true;
    const skin = 0xb5523b;
    const bones = {};
    const arms = [];
    for (let i = 0; i < 8; i++) {
      const arm = bone(`arm_${i}`);
      arm.rotation.y = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const curl = (i % 2 ? 1 : -1) * 0.06;
      const base = [[0, 0.17, 0.03], [0, 0.08, 0.13], [curl, 0.04, 0.24], [curl * 2, 0.04, 0.32]];
      arm.add(k.tube(base, 0.034, skin), k.at(k.blob(0.026, skin), ...base[3]));
      const tip = bone(`arm_${i}_tip`, ...base[3]);
      tip.add(k.tube([[0, 0, 0], [curl * 0.4, 0.02, 0.07], [-curl * 0.6, 0.06, 0.1]], 0.017, skin));
      arm.add(tip);
      octopus.add(arm);
      bones[arm.name] = arm;
      bones[tip.name] = tip;
      arms.push(arm);
    }
    const head = bone("head", 0, 0.22, 0);
    octopus.add(head);
    const face = squash(k.blob(0.1, skin), 1, 0.85, 0.95);
    const mantleBone = bone("mantle", 0, 0.08, -0.04);
    const mantle = k.at(squash(k.blob(0.15, 0xa84a35), 0.92, 1.15, 1.2), 0, 0.08, -0.08);
    mantle.rotation.x = -0.6;
    mantleBone.add(mantle);
    head.add(face, mantleBone);
    coatMarks([mantle], 14, 0xd8846a, 0.02, golden);
    const eyes = [-1, 1].map((side, i) => {
      const eye = k.at(new THREE.Group(), side * 0.07, 0.04, 0.05);
      eye.add(k.blob(0.026, 0xe8c070, { gloss: true }, [14, 10]));
      eye.add(k.at(squash(k.blob(0.018, 0x111111, { gloss: true }), 1.4, 0.4, 0.5), 0, 0, 0.018)); // a slit pupil
      eye.rotation.y = side * 0.6;
      eye.name = i ? "eye_right" : "eye_left";
      head.add(eye);
      return eye;
    });
    Object.assign(bones, { head, mantle: mantleBone, eye_left: eyes[0], eye_right: eyes[1] });
    octopus.rotation.order = "YXZ";
    Object.assign(octopus.userData, { head, eyes, wiggle: arms, bones, rig: { type: "crawler", arms, chest: mantleBone, ears: [] } });
    return octopus;
  },
};
