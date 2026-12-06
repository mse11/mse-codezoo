// Runs web/motion.js (the animals' archetype presets and motion maths) headless and prints
// what it computes as JSON for tests/test_motion.py. Run: node motion.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const motionModule = path.resolve(here, "..", "..", "mse_codezoo", "web", "motion.js");
const { ARCHETYPES, SPECIES, blinkAmount, idleMotion, motionOf, settle, stepPose } = await import(pathToFileURL(motionModule).href);

// a steady "random" so the test is the same every time
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const out = { archetypes: ARCHETYPES, species: SPECIES, motionOf: { hippo: motionOf("hippo").archetype, unknown: motionOf("kraken").archetype } };

// blinks over two minutes: when each starts, how long it is, how shut it gets
for (const name of Object.keys(ARCHETYPES)) {
  const animal = { userData: {} };
  const motion = ARCHETYPES[name];
  const starts = [];
  let shut = false;
  let deepest = 0;
  for (let t = 0; t < 120; t += 1 / 120) {
    const amount = blinkAmount(animal, t, motion, random);
    deepest = Math.max(deepest, amount);
    if (amount > 0 && !shut) starts.push(t);
    shut = amount > 0;
  }
  const gaps = starts.slice(1).map((t, i) => t - starts[i]);
  out[`blink_${name}`] = { count: starts.length, deepest, shortest: Math.min(...gaps), longest: Math.max(...gaps), doubles: gaps.filter((g) => g < 0.6).length };
}

// one step: the head and tail come later than the body
const agile = ARCHETYPES.agile;
const tall = ARCHETYPES.tall;
const peak = (motion, key) => {
  let best = 0;
  let at = 0;
  for (let p = 0; p <= 1; p += 0.01) {
    const value = Math.abs(stepPose(p, 1, motion, 250)[key]);
    if (value > best) [best, at] = [value, p];
  }
  return { value: best, at };
};
out.step = {
  agile: { roll: peak(agile, "roll"), head: peak(agile, "headRoll"), tail: peak(agile, "tail"), y: peak(agile, "y") },
  tall: { roll: peak(tall, "roll"), head: peak(tall, "headRoll") },
  ends: stepPose(0, 1, agile, 250),
  side: [stepPose(0.5, 1, agile, 250).roll, stepPose(0.5, -1, agile, 250).roll],
};

// idle: breathing, head tilts and tail flicks have different rhythms
const zeros = (key) => {
  let crossings = 0;
  let last = idleMotion(0, agile)[key];
  for (let t = 0.01; t < 60; t += 0.01) {
    const value = idleMotion(t, agile)[key];
    if (Math.sign(value) !== Math.sign(last)) crossings++;
    last = value;
  }
  return crossings;
};
out.idle = { breath: zeros("breath"), headTilt: zeros("headTilt"), slowerWhenHeavy: idleMotion(1, ARCHETYPES.heavy).breath !== idleMotion(1, agile).breath };

// settling: from a value back to 0, past it a little on the way
const path_ = Array.from({ length: 11 }, (_, i) => settle(0.2, i / 10, 0.05));
out.settle = { start: path_[0], end: path_[10], dipsBelow: Math.min(...path_) < 0 };

console.log(JSON.stringify(out));
