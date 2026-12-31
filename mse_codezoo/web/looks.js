// How the player painted and dressed each animal in "My zoo": {animal: {wear, paint}}
// (wardrobe.js draws it, profiles.py keeps it). The 3D stage asks for it when it builds the
// animal, and builds it again when the version changed.

let looks = {};
let others = {}; // for an animal without a look of its own (the outfit from before there were looks)
let version = 0;

export const looksVersion = () => version;
export const lookOf = (animal) => looks[animal] || others;

export function setLooks(next, rest) {
  if (JSON.stringify([next || {}, rest || {}]) === JSON.stringify([looks, others])) return;
  looks = next || {};
  others = rest || {};
  version += 1;
}
