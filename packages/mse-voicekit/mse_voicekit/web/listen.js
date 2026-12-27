// Hands-free listening, for people who can't hold or press a button: the microphone stays on
// until it is switched off, and each single word said between two pauses is handed on.
//
// Only the last moment of sound is kept in memory, and only to find where a word begins.
// Talking (anything longer than the longest command) is not a command: it is thrown away unheard.
// A whole sentence (whisper.js) is let be longer, and a pause in it a little longer too.
import { RATE } from "./compare.js";

const PIECE = 0.02; // seconds, as listen-worklet.js sends them
const BEFORE = 25; // pieces kept from before the word (0.5 s): a soft first sound (s, š) counts
const START = 3; // this many loud pieces in a row begin a word
const PAUSE = 25; // this many quiet ones end it (0.5 s)
const LONGEST = 125; // 2.5 s
// for whole sentences: "na riadku dvanásť vlož opakuj päť" takes about 3 s, said slowly 5
// floor, sound: at least this loud (1 is the loudest there is) for this many seconds in all, or it
// isn't a voice: a click or a tap is over sooner, and a faint noise never gets there. The test
// voices pass at less than a third of their loudness.
export const SENTENCE = { longest: 6, pause: 0.7, floor: 0.01, sound: 0.12 };
const MEMORY = 150; // how loud the room is goes by the last 3 s

// Finds words in a stream of pieces. push(piece) -> a word's sound (Float32Array), or null.
// No microphone in here. longest, pause: in seconds (default: one word's); floor, sound: SENTENCE;
// over: how many times louder than the room a voice begins. tooLong: the seconds of what the piece
// just pushed ended, when that was longer than `longest` and dropped; else 0.
export function createWordFinder({ longest = LONGEST * PIECE, pause = PAUSE * PIECE, floor = 0.006, sound: least = 0, over = 3 } = {}) {
  const most = Math.round(longest / PIECE);
  const rest = Math.round(pause / PIECE);
  const enough = Math.round(least / PIECE);
  let recent = []; // how loud the last pieces were
  let before = [];
  let word = null; // the pieces of the word being said
  let loud = 0;
  let quiet = 0;
  let voiced = 0; // the loud pieces of the word so far
  let pieces = 0; // how long it is, also past the longest
  let tooLong = 0;
  return {
    get tooLong() {
      return tooLong;
    },
    get speaking() {
      return word !== null;
    },
    push(piece) {
      tooLong = 0;
      let sum = 0;
      for (const v of piece) sum += v * v;
      const level = Math.sqrt(sum / piece.length);
      recent.push(level);
      if (recent.length > MEMORY) recent.shift();
      const room = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 5)];
      if (word === null) {
        before.push(piece);
        if (before.length > BEFORE) before.shift();
        loud = level > Math.max(room * over, floor) ? loud + 1 : 0;
        if (loud >= START && recent.length > 15) {
          word = before;
          before = [];
          quiet = 0;
          pieces = word.length;
          voiced = loud;
        }
        return null;
      }
      // past the longest word the sound itself is dropped, and only the pause is waited for
      if (word.length <= most) word.push(piece);
      pieces++;
      if (level > floor) voiced++;
      quiet = level > Math.max(room * 2, 0.004) ? 0 : quiet + 1;
      if (quiet < rest) return null;
      const said = word;
      word = null;
      loud = 0;
      if (said.length > most) tooLong = pieces * PIECE;
      if (tooLong || voiced < enough) return null;
      const sound = new Float32Array(said.length * piece.length);
      said.forEach((p, i) => sound.set(p, i * piece.length));
      return sound;
    },
  };
}

// Long pauses inside what was said, made short: "krok … tri" as "krok tri". The sentence model
// knows fluent sentences, and took one with a second of quiet in it for a noise. For who speaks
// slowly (profile.js); quiet: how much of a pause is left, in seconds.
export function closeGaps(sound, { quiet = 0.2 } = {}) {
  const size = Math.round(PIECE * RATE);
  const pieces = [];
  for (let i = 0; i < sound.length; i += size) pieces.push(sound.subarray(i, i + size));
  const levels = pieces.map((piece) => Math.sqrt(piece.reduce((sum, v) => sum + v * v, 0) / piece.length));
  const sorted = [...levels].sort((a, b) => a - b);
  // quiet: near the room's level, but never near the voice's (speech with hardly a pause in it)
  const loudest = sorted.at(-1);
  const limit = Math.max(loudest * 0.05, Math.min(sorted[Math.floor(sorted.length / 5)] * 2, loudest * 0.2));
  const most = Math.round(quiet / PIECE);
  const kept = [];
  for (let i = 0; i < pieces.length; ) {
    let end = i;
    while (end < pieces.length && levels[end] <= limit) end++;
    if (end === i) kept.push(pieces[i++]);
    else {
      // half of what is left from each side, so a soft end or beginning of a word stays
      const run = pieces.slice(i, end);
      const half = Math.ceil(most / 2);
      kept.push(...(run.length > most ? [...run.slice(0, half), ...run.slice(-half)] : run));
      i = end;
    }
  }
  const out = new Float32Array(kept.reduce((n, piece) => n + piece.length, 0));
  let at = 0;
  for (const piece of kept) {
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}

// The microphone with a word finder. {on, start(), stop()}; heard(sound) gets each word,
// changed({on, speaking, problem}) is told whenever what the person should see changes; a
// problem is "gone" (unplugged, or the permission taken back) or an Error. limits: how long a
// command may be ({longest, pause}, as createWordFinder), taken at each start. tooLong(seconds):
// something longer than that was said and dropped.
export function createListener({ heard, changed, tooLong = () => {}, limits = {} }) {
  let context = null;
  let stream = null;
  let turn = 0; // a stop while the microphone is still starting wins
  const listener = {
    on: false, // what the person chose; the microphone itself rests while the page is hidden
    limits,
    async start() {
      listener.on = true;
      await open();
    },
    stop() {
      listener.on = false;
      close();
      changed({ on: false, speaking: false });
    },
  };
  function close() {
    turn++;
    for (const track of stream?.getTracks() || []) track.stop();
    stream = null;
    context?.close();
    context = null;
  }
  async function open() {
    close();
    const mine = turn;
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (mine !== turn) return got.getTracks().forEach((track) => track.stop());
      stream = got;
      context = new AudioContext({ sampleRate: RATE });
      await context.audioWorklet.addModule(new URL("./listen-worklet.js", import.meta.url));
      if (mine !== turn) return;
      if (context.state !== "running") {
        // a page that opened listening by itself may get sound only once the person touches it:
        // waiting for that here would never end
        context.resume().catch(() => {});
        const wake = () => context?.resume().catch(() => {});
        for (const name of ["pointerdown", "keydown"]) document.addEventListener(name, wake, { once: true });
      }
      const pieces = new AudioWorkletNode(context, "pieces", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
      const finder = createWordFinder(listener.limits);
      let speaking = false;
      pieces.port.onmessage = ({ data }) => {
        if (mine !== turn) return;
        const sound = finder.push(data);
        if (finder.speaking !== speaking) changed({ on: true, speaking: (speaking = finder.speaking) });
        if (sound) heard(sound);
        else if (finder.tooLong) tooLong(finder.tooLong);
      };
      context.createMediaStreamSource(stream).connect(pieces);
      // the microphone was unplugged, or the permission taken back
      stream.getTracks()[0].addEventListener("ended", () => {
        if (mine === turn) fail("gone");
      });
      changed({ on: true, speaking: false });
    } catch (error) {
      if (mine === turn) fail(error);
    }
  }
  function fail(problem) {
    listener.on = false;
    close();
    changed({ on: false, speaking: false, problem });
  }
  // another tab or a locked screen: the microphone rests, and comes back by itself with the
  // page, because the person may not be able to press anything
  document.addEventListener("visibilitychange", () => {
    if (!listener.on) return;
    if (document.hidden) close();
    else open();
  });
  window.addEventListener("pagehide", close);
  return listener;
}
