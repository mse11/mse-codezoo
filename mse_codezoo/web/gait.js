// How a realistic animal moves its skeleton (models-real.js): walking on its legs instead
// of hopping, and its idle life, with no squash and stretch (every scale stays 1).
//
// A walk is a cycle each leg goes through: a stance (the foot on the ground while the leg
// swings back under the body) and a swing (the foot lifted, the knee folded, the leg brought
// forward again). Legs start their cycle at different times; that is the gait:
//   walk (heavy)   four beats: left hind, left fore, right hind, right fore
//   trot (agile)   diagonal pairs together
//   pace (tall)    the two legs of one side together, like a giraffe
//   scamper(small) a quick trot
//   waddle         the penguin's (and the other birds') two legs, the body rolling over the
//                  standing leg
// Animals without legs move their own way: a flyer leans and bobs, a crawler waves its arms,
// a swimmer (the whale, the dolphin, the snail on its foot) sends a wave down its body.
// While a foot stands, the leg turns back exactly as fast as the body moves forward, so the
// foot stays where it is (no sliding); the girdle above dips by what the slanted leg loses
// in height, so the foot stays on the ground; the root itself never bobs.

export const GAITS = {
  heavy: { name: "walk", offsets: { bl: 0, fl: 0.25, br: 0.5, fr: 0.75 }, stance: 0.7, lift: 0.7, maxAngle: 0.36, sway: 0.05, flex: 0.008, bob: 0.03, pace: 1.9 },
  agile: { name: "trot", offsets: { fl: 0, br: 0, fr: 0.5, bl: 0.5 }, stance: 0.5, lift: 1.0, maxAngle: 0.5, sway: 0.025, flex: 0.01, bob: 0.05, pace: 1.5 },
  tall: { name: "pace", offsets: { fl: 0, bl: 0, fr: 0.5, br: 0.5 }, stance: 0.6, lift: 0.8, maxAngle: 0.38, sway: 0.055, flex: 0.006, bob: 0.07, pace: 1.8 },
  small: { name: "scamper", offsets: { fl: 0, br: 0, fr: 0.5, bl: 0.5 }, stance: 0.5, lift: 1.1, maxAngle: 0.55, sway: 0.03, flex: 0.01, bob: 0.04, pace: 1.4 },
  biped: { name: "waddle", offsets: { l: 0, r: 0.5 }, stance: 0.6, lift: 0.5, maxAngle: 0.35, sway: 0.16, flex: 0.03, bob: 0.03, pace: 1.6 },
};

export function gaitOf(model, archetype) {
  const rig = model.userData.rig;
  return rig?.type === "biped" ? GAITS.biped : GAITS[archetype] || GAITS.agile;
}

// how many leg cycles one board square takes: enough that no leg swings further than the
// gait allows (a long-legged giraffe needs fewer steps than a short-legged beaver)
export function cyclesPerSquare(model, gait) {
  const length = model.userData.rig?.legLength || 0.25;
  return Math.max(1, Math.ceil(gait.stance / (2 * length * Math.sin(gait.maxAngle))));
}


function restOf(bone, key, axis) {
  return bone.userData.rest?.[key]?.[axis] ?? 0;
}

// back to how the bone stands, then `angle` added (for the axis given)
function turn(bone, axis, angle) {
  if (bone) bone.rotation[axis] = restOf(bone, "rotation", axis) + angle;
}

function lift(bone, axis, amount) {
  if (bone) bone.position[axis] = restOf(bone, "position", axis) + amount;
}

// One leg at its point in the cycle. `stride` is how far the body moves in one cycle (in
// squares), `amount` fades the whole walk in and out (0 standing, 1 walking). Returns how
// far the leg's slant lowers the girdle above it while the foot stands.
function legPose(leg, phase, gait, stride, amount) {
  const length = leg.length;
  const reach = Math.min((stride * gait.stance) / (2 * length), Math.sin(gait.maxAngle));
  const sweep = Math.asin(reach); // the leg turns from -sweep (forward) to +sweep (back)
  let angle;
  let knee = 0;
  let drop = 0;
  if (phase < gait.stance) {
    angle = -sweep + (2 * sweep * phase) / gait.stance;
    drop = length * (1 - Math.cos(angle));
  } else {
    // the swing brings the leg forward along a smooth curve that leaves the ground and comes
    // down again turning back at the stance's own speed: in the world the foot is still as
    // it lifts off and as it lands (no slide). The knee folds and unfolds softly.
    const u = (phase - gait.stance) / (1 - gait.stance);
    const speed = ((2 * sweep) / gait.stance) * (1 - gait.stance); // the stance's turn, per swing
    const [u2, u3] = [u * u, u * u * u];
    angle = (2 * u3 - 3 * u2 + 1) * sweep + (u3 - 2 * u2 + u) * speed + (-2 * u3 + 3 * u2) * -sweep + (u3 - u2) * speed;
    knee = Math.sin(u ** 1.5 * Math.PI) ** 2 * gait.lift; // highest late in the swing
  }
  angle *= amount;
  knee *= amount;
  // a fore leg folds at the wrist (foot back), a hind leg at the hock (foot forward-up)
  const fold = leg.back ? -knee : knee;
  turn(leg.upper, "x", angle);
  turn(leg.lower, "x", fold);
  turn(leg.foot, "x", -(angle + fold) * 0.8); // the foot stays near level
  return drop * amount;
}

// The walk at `cycle` (counted in leg cycles; the whole part is how many steps were taken).
// `stride` is how far one cycle carries the body; 0 steps on the spot (turning).
export function walkPose(model, cycle, gait, { stride = 0.3, amount = 1 } = {}) {
  const rig = model.userData.rig;
  if (!rig) return;
  const wave = Math.sin(cycle * Math.PI * 2);
  if (rig.type === "quadruped" || rig.type === "biped") {
    // the girdles dip by what the standing legs' slant takes away: by the smaller of the two
    // legs below, so no foot is ever pushed into the ground
    let front = Infinity;
    let back = Infinity;
    for (const [key, leg] of Object.entries(rig.legs)) {
      const phase = (((cycle + (gait.offsets[key] ?? 0)) % 1) + 1) % 1;
      const drop = legPose(leg, phase, gait, stride, amount);
      if (phase >= gait.stance) continue; // a lifted foot doesn't hold the body up
      if (leg.back) back = Math.min(back, drop);
      else front = Math.min(front, drop);
    }
    front = Number.isFinite(front) ? front : 0;
    back = Number.isFinite(back) ? back : 0;
    const pelvisDrop = rig.type === "biped" ? front : back;
    const chestDrop = rig.type === "biped" ? 0 : front - pelvisDrop;
    // the body sways over the standing legs (rolling round the standing foot, so the
    // hips rise a little as they roll), the spine bends, the head counterbalances
    const roll = wave * gait.sway * amount;
    const hipWidth = Math.max(...Object.values(rig.legs).map((leg) => Math.abs(leg.upper.position.x)));
    lift(rig.pelvis, "y", -pelvisDrop + Math.abs(Math.sin(roll)) * hipWidth);
    lift(rig.chest, "y", -chestDrop);
    turn(rig.pelvis, "z", roll);
    turn(rig.spine, "y", Math.sin(cycle * Math.PI * 2 + 0.6) * gait.flex * amount);
    turn(rig.chest, "z", -wave * gait.sway * 0.6 * amount);
    turn(rig.neck, "x", Math.sin(cycle * Math.PI * 4 - 0.8) * gait.bob * amount); // a nod each step
    turn(rig.neck, "z", -Math.sin(cycle * Math.PI * 2 - 0.5) * gait.sway * 0.8 * amount);
    if (rig.type === "biped") {
      // a waddle: the flippers held out for balance, flapping a little
      for (const [i, wing] of (rig.wings || []).entries()) turn(wing, "z", (i ? 1 : -1) * (0.35 + Math.sin(cycle * Math.PI * 4) * 0.12) * amount);
    }
  } else if (rig.type === "flyer") {
    // a bee leans into its flight and bobs a little
    lift(rig.chest, "y", Math.sin(cycle * Math.PI * 4) * 0.02 * amount);
    turn(rig.chest, "x", 0.15 * amount);
    turn(rig.abdomen, "x", Math.sin(cycle * Math.PI * 2) * 0.12 * amount);
  } else if (rig.type === "crawler") {
    // an octopus crawls: a wave runs round its arms, the mantle pulses
    for (const [i, arm] of rig.arms.entries()) {
      turn(arm, "x", Math.sin((cycle + i / 8) * Math.PI * 2) * 0.22 * amount);
      const tip = arm.children.find((child) => child.name?.endsWith("_tip"));
      turn(tip, "x", Math.sin((cycle + i / 8 - 0.15) * Math.PI * 2) * 0.35 * amount);
    }
    turn(rig.chest, "x", Math.sin(cycle * Math.PI * 2) * 0.08 * amount);
  } else if (rig.type === "swimmer") {
    // a wave runs from the head to the tail: the body rocks, the tail beats up and down
    turn(rig.chest, "x", Math.sin(cycle * Math.PI * 2) * 0.06 * amount);
    turn(rig.tailBone, "x", Math.sin(cycle * Math.PI * 2 - 1.2) * 0.35 * amount);
    turn(rig.tailEnd, "x", Math.sin(cycle * Math.PI * 2 - 2.0) * 0.3 * amount);
  }
}

// The idle life of a realistic animal (no scaling): the chest rises and falls as it
// breathes, the back eases with it, the weight shifts now and then, the ears twitch, and the
// tail's tip follows its base. Called every frame; `still` when no animation moves the body.
export function idlePose(model, t, idle, still) {
  const rig = model.userData.rig;
  if (!rig) return;
  if (still) {
    lift(rig.chest, "y", idle.breath * 0.25);
    turn(rig.spine, "x", idle.breath * 0.5);
    turn(rig.pelvis, "z", Math.sin(t * 0.31) * 0.012); // shifting its weight
  }
  // an ear twitch: now and then a quick flick
  for (const [i, ear] of rig.ears.entries()) {
    const now = Math.max(0, Math.sin(t * 0.7 + i * 2.1 + (model.userData.seed || 0))) ** 40;
    turn(ear, "z", Math.sin(t * 30) * 0.25 * now * (ear.userData.side || 1));
  }
  // the tail's tip trails its base
  if (rig.tailTip && model.userData.tail) {
    const target = model.userData.tail.rotation.y * 0.8;
    rig.tailTip.rotation.y += (target - rig.tailTip.rotation.y) * 0.12;
  }
}

// everything gait.js moves, eased back to standing over `e` 0..1 (after a walk or a turn)
export function restBlend(model) {
  const rig = model.userData.rig;
  if (!rig) return () => {};
  const bones = new Set([rig.pelvis, rig.spine, rig.chest, rig.neck, rig.abdomen, rig.tailBone, rig.tailEnd]);
  for (const leg of Object.values(rig.legs || {})) for (const part of [leg.upper, leg.lower, leg.foot]) bones.add(part);
  for (const wing of rig.wings || []) bones.add(wing);
  for (const arm of rig.arms || []) {
    bones.add(arm);
    bones.add(arm.children.find((child) => child.name?.endsWith("_tip")));
  }
  const from = [...bones].filter((bone) => bone?.userData.rest).map((bone) => [bone, bone.position.clone(), bone.rotation.clone()]);
  return (e) => {
    for (const [bone, position, rotation] of from) {
      const rest = bone.userData.rest;
      bone.position.lerpVectors(position, rest.position, e);
      bone.rotation.set(
        rotation.x + (rest.rotation.x - rotation.x) * e,
        rotation.y + (rest.rotation.y - rotation.y) * e,
        rotation.z + (rest.rotation.z - rotation.z) * e,
      );
    }
  };
}
