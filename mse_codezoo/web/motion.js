// How each animal moves: four species archetypes, so a hippo feels heavy and a fox light on
// its feet. The 3D stage (stage3d.js) reads an animal's preset for every animation: idle
// life (breathing, curious head tilts, tail flicks, blinks), steps, grabbing, celebrating
// and eating. Frame counts are at 30 frames a second; angles are in radians; heights and
// distances in board squares (1 = one square).
//
// The principles behind the numbers (docs/animation-export.md shows how to record a clip
// and check them):
// - anticipation: a small dip or lean-back before a step from rest, a grab and a celebration
// - overlapping action: the head and tail follow the body a few frames late
// - follow-through: they overshoot a little and settle when the body stops
// - different cycle lengths for breathing, head tilts and tail flicks, so nothing moves in
//   lock-step; blinks at uneven intervals, now and then a double blink
// - squash and stretch on landing, crouching and chewing, more for small animals

export const FRAME_MS = 1000 / 30;

export const ARCHETYPES = {
  // slow and deliberate: long wind-up, low bounce, a deep dip, a lazy tail
  heavy: {
    anticipationFrames: 5,
    stepBounceY: 0.07,
    stepDipY: 0.035,
    bodyRollZ: 0.05,
    headLagFrames: 3,
    tailLagFrames: 4,
    squashFactor: 0.06,
    idleFreqMultiplier: 0.75,
    blinkEverySeconds: [3.2, 6.5],
    blinkFrames: 5,
    doubleBlinkChance: 0.12,
    overshoot: 0.05,
    hops: 2,
    hopHeight: 0.16,
    chewTiltZ: 0.07,
    tailSwing: 0.2,
  },
  // snappy and light on its feet: a quick wind-up, a high bounce, a quick head and tail
  agile: {
    anticipationFrames: 2,
    stepBounceY: 0.2,
    stepDipY: 0.015,
    bodyRollZ: 0.08,
    headLagFrames: 1,
    tailLagFrames: 2,
    squashFactor: 0.1,
    idleFreqMultiplier: 1.35,
    blinkEverySeconds: [1.8, 4.2],
    blinkFrames: 3,
    doubleBlinkChance: 0.25,
    overshoot: 0.09,
    hops: 3,
    hopHeight: 0.36,
    chewTiltZ: 0.12,
    tailSwing: 0.32,
  },
  // graceful: the head swings late like a pendulum, wide arcs
  tall: {
    anticipationFrames: 4,
    stepBounceY: 0.1,
    stepDipY: 0.025,
    bodyRollZ: 0.06,
    headLagFrames: 5,
    tailLagFrames: 3,
    squashFactor: 0.05,
    idleFreqMultiplier: 0.85,
    blinkEverySeconds: [2.6, 5.5],
    blinkFrames: 4,
    doubleBlinkChance: 0.2,
    overshoot: 0.12,
    hops: 2,
    hopHeight: 0.24,
    chewTiltZ: 0.1,
    tailSwing: 0.25,
  },
  // twitchy: quick micro-movements, lots of squash and stretch
  small: {
    anticipationFrames: 2,
    stepBounceY: 0.16,
    stepDipY: 0.02,
    bodyRollZ: 0.07,
    headLagFrames: 1,
    tailLagFrames: 1,
    squashFactor: 0.14,
    idleFreqMultiplier: 1.6,
    blinkEverySeconds: [1.5, 3.5],
    blinkFrames: 3,
    doubleBlinkChance: 0.3,
    overshoot: 0.08,
    hops: 4,
    hopHeight: 0.3,
    chewTiltZ: 0.14,
    tailSwing: 0.3,
  },
};

// which archetype each animal is (an animal not listed moves like an agile one)
export const SPECIES = {
  elephant: "heavy",
  hippo: "heavy",
  rhino: "heavy",
  gorilla: "heavy",
  giraffe: "tall",
  fox: "agile",
  monkey: "agile",
  lemur: "agile",
  lion: "agile",
  leopard: "agile",
  tiger: "agile",
  hyena: "agile",
  zebra: "agile",
  gazelle: "agile",
  penguin: "small",
  bee: "small",
  beaver: "small",
  octopus: "small",
  // the farm, the magic land and the newer friends of the forest, the water and the jungle
  panda: "heavy",
  whale: "heavy",
  dragon: "heavy",
  pig: "heavy",
  horse: "tall",
  unicorn: "tall",
  flamingo: "tall",
  cat: "agile",
  dog: "agile",
  dolphin: "agile",
  parrot: "agile",
  rabbit: "small",
  mouse: "small",
  hedgehog: "small",
  turtle: "small",
  frog: "small",
  crab: "small",
  snail: "small",
  owl: "small",
  chick: "small",
  koala: "small",
  sloth: "small",
  butterfly: "small",
  ladybug: "small",
};

export function motionOf(kind) {
  const name = SPECIES[kind] || "agile";
  return { archetype: name, ...ARCHETYPES[name] };
}

export const frames = (count) => count * FRAME_MS;

// --- blinks --------------------------------------------------------------------------------

// How shut the eyes are at time t (0 open, 1 shut), for one animal: blinks at uneven times
// within its archetype's range, each blinkFrames down and as many up (to scale 0.12), and
// now and then a second blink right after the first. Keeps its own state on the animal.
export function blinkAmount(animal, t, motion, random = Math.random) {
  const state = (animal.userData.blink ??= { next: t + 0.6 + random() * 2, start: -1, double: false });
  if (state.start < 0 && t >= state.next) state.start = t;
  if (state.start < 0) return 0;
  const length = (motion.blinkFrames * 2) / 30;
  const p = (t - state.start) / length;
  if (p < 1) return Math.sin(p * Math.PI);
  state.start = -1;
  if (!state.double && random() < motion.doubleBlinkChance) {
    state.double = true;
    state.next = t + 0.12; // a second, quick blink
  } else {
    state.double = false;
    const [least, most] = motion.blinkEverySeconds;
    state.next = t + least + random() * (most - least);
  }
  return 0;
}

// --- idle life ----------------------------------------------------------------------------------

// The waiting animal: breathing, the head's curious tilts and glances, and tail flicks, each
// on its own cycle length (so they never line up), all quicker for small animals and
// slower for heavy ones. `seed` keeps animals on one board out of step with each other.
export function idleMotion(t, motion, seed = 0) {
  const f = motion.idleFreqMultiplier;
  const s = seed * 1.37;
  // a flick: a quick swish that comes and goes on a slow cycle
  const flickWindow = Math.max(0, Math.sin(t * 0.45 * f + s)) ** 6;
  return {
    breath: Math.sin(t * 2.1 * f + s) * 0.02,
    headTilt: Math.sin(t * 1.15 * f + s) * 0.05 + Math.sin(t * 0.37 * f + s * 2) * 0.025,
    headTurn: Math.sin(t * 0.23 * f + s * 3) * 0.07 * Math.max(0, Math.sin(t * 0.11 + s)), // a glance now and then
    tail: Math.sin(t * 1.6 * f + s) * motion.tailSwing * 0.7 + Math.sin(t * 9 * f + s) * 0.18 * flickWindow,
  };
}

// --- steps --------------------------------------------------------------------------------------

// One square of a walk, at progress p (0..1, already eased for the body): how high the body
// is, its roll to the stepping side, and the head and tail following late. `side` is 1 or
// -1, swapping every step. `duration` is the step's length in milliseconds.
export function stepPose(p, side, motion, duration) {
  const lag = (count) => Math.min(Math.max(p - frames(count) / Math.max(duration, 1), 0), 1);
  const head = lag(motion.headLagFrames);
  const tail = lag(motion.tailLagFrames);
  const arc = Math.sin(p * Math.PI);
  return {
    y: arc * motion.stepBounceY,
    roll: side * motion.bodyRollZ * arc,
    headRoll: -side * motion.bodyRollZ * 0.7 * Math.sin(head * Math.PI), // counterbalance
    headNod: Math.sin(head * Math.PI * 2) * 0.06,
    tail: -side * motion.tailSwing * Math.sin(tail * Math.PI),
  };
}

// a value settling from `from` to 0 with a small overshoot past it (follow-through), at e 0..1
export function settle(from, e, overshoot) {
  return from * (1 - e) * Math.cos(e * Math.PI * 1.5) - Math.sign(from) * overshoot * Math.sin(e * Math.PI) * (1 - e);
}
