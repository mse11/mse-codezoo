// How a person speaks, set by a grown-up per player: slowly or with long pauses, softly, or so
// that the voice should ask more (or less) often before it does something. Kept in this browser
// only, and gone with the player: it says something about the person.
//
// The numbers are starting values from computer voices, to be tuned with real people.
import { SENTENCE } from "./listen.js";
import { UNSURE } from "./whisper.js";

// the first of each is how it is without a choice
export const CHOICES = {
  pace: ["normal", "slow", "slower"],
  loud: ["normal", "soft", "noisy"],
  ask: ["normal", "more", "less"],
};
export const NORMAL = Object.fromEntries(Object.entries(CHOICES).map(([name, [first]]) => [name, first]));

// seconds: the pause that ends what is said, and the longest it may be, the pause included
const PACE = {
  sentences: { normal: { pause: SENTENCE.pause, longest: SENTENCE.longest }, slow: { pause: 1.3, longest: 11 }, slower: { pause: 2.2, longest: 18 } },
  words: { normal: {}, slow: { pause: 0.9, longest: 4 }, slower: { pause: 1.4, longest: 6 } },
};
// floor: how loud a voice is at least; over: how many times louder than the room (listen.js)
const LOUD = { normal: {}, soft: { floor: 0.004, over: 2.2 }, noisy: { floor: 0.02, over: 4 } };
// How sure a heard sentence must be (its margin, whisper.js) before it is done, by what a wrong
// guess would cost (CodeZoo's risk): deleting or moving blocks, or picking several, needs more;
// "zruš" or "späť" less. Below it the close guesses are offered instead. Starting values, to be
// tuned with the debug view: the right sentences of the test voices were mostly 3 or more ahead.
const SURE = { low: 0.5, normal: UNSURE, high: 2.5 };
const ASK = { normal: 1, more: 2, less: 0.5 };

// what was kept (JSON), or anything else -> a whole profile
export function readProfile(text) {
  let kept = null;
  try {
    kept = JSON.parse(text);
  } catch {
    // unreadable: as without a choice
  }
  return Object.fromEntries(Object.entries(CHOICES).map(([name, list]) => [name, list.includes(kept?.[name]) ? kept[name] : list[0]]));
}

// createWordFinder's limits (listen.js) for this person
export const limitsOf = (profile, { sentences = false } = {}) => ({
  ...(sentences ? SENTENCE : {}),
  ...PACE[sentences ? "sentences" : "words"][profile.pace],
  ...LOUD[profile.loud],
});

export const sureOf = (profile, risk = "normal") => (SURE[risk] ?? SURE.normal) * ASK[profile.ask];
