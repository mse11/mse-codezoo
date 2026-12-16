// Hands-free listening, for people who can't hold or press a button: the microphone stays on
// until it is switched off, and each single word said between two pauses is handed on.
//
// Only the last moment of sound is kept in memory, and only to find where a word begins.
// Talking (anything longer than LONGEST) is not a command: it is thrown away unheard.
import { RATE } from "./compare.js";

const PIECE = 0.02; // seconds, as listen-worklet.js sends them
const BEFORE = 25; // pieces kept from before the word (0.5 s): a soft first sound (s, š) counts
const START = 3; // this many loud pieces in a row begin a word
const PAUSE = 25; // this many quiet ones end it (0.5 s)
const LONGEST = 125; // 2.5 s
const MEMORY = 150; // how loud the room is goes by the last 3 s

// Finds words in a stream of pieces. push(piece) -> a word's sound (Float32Array), or null.
// No microphone in here.
export function createWordFinder() {
  let recent = []; // how loud the last pieces were
  let before = [];
  let word = null; // the pieces of the word being said
  let loud = 0;
  let quiet = 0;
  return {
    get speaking() {
      return word !== null;
    },
    push(piece) {
      let sum = 0;
      for (const v of piece) sum += v * v;
      const level = Math.sqrt(sum / piece.length);
      recent.push(level);
      if (recent.length > MEMORY) recent.shift();
      const room = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 5)];
      if (word === null) {
        before.push(piece);
        if (before.length > BEFORE) before.shift();
        loud = level > Math.max(room * 3, 0.006) ? loud + 1 : 0;
        if (loud >= START && recent.length > 15) {
          word = before;
          before = [];
          quiet = 0;
        }
        return null;
      }
      // past the longest word the sound itself is dropped, and only the pause is waited for
      if (word.length <= LONGEST) word.push(piece);
      quiet = level > Math.max(room * 2, 0.004) ? 0 : quiet + 1;
      if (quiet < PAUSE) return null;
      const said = word;
      word = null;
      loud = 0;
      if (said.length > LONGEST) return null;
      const sound = new Float32Array(said.length * piece.length);
      said.forEach((p, i) => sound.set(p, i * piece.length));
      return sound;
    },
  };
}

// The microphone with a word finder. {on, start(), stop()}; heard(sound) gets each word,
// changed({on, speaking, problem}) is told whenever what the person should see changes; a
// problem is "gone" (unplugged, or the permission taken back) or an Error.
export function createListener({ heard, changed }) {
  let context = null;
  let stream = null;
  let turn = 0; // a stop while the microphone is still starting wins
  const listener = {
    on: false, // what the person chose; the microphone itself rests while the page is hidden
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
      await context.resume();
      const pieces = new AudioWorkletNode(context, "pieces", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
      const finder = createWordFinder();
      let speaking = false;
      pieces.port.onmessage = ({ data }) => {
        if (mine !== turn) return;
        const sound = finder.push(data);
        if (finder.speaking !== speaking) changed({ on: true, speaking: (speaking = finder.speaking) });
        if (sound) heard(sound);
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
