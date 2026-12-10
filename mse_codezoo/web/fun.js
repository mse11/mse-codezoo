// The fun pass: sounds, confetti, collect combos, popping stars, a solve streak and an
// animal that likes to be poked. Nothing here changes what the engine checks or saves;
// it only reacts to the run that the engine sent back.
//
// Sounds are made on the spot with Web Audio (no files, so it works offline) and follow
// the "Sounds" switch in Look and feel. Confetti and floating texts follow "less motion".
// Nothing is recorded or sent.

import { t } from "./i18n.js";
import { look, reducedMotion, setupSoundButton as setupSoundPanel } from "./look.js";
import { EMOJI } from "./stage.js";
import { animalSay } from "./speech.js";
import { AnimalSoundFX } from "./animal-sounds.js";
import { icon } from "./icons.js";

// --- sounds ---------------------------------------------------------------------------

let ctx = null;
function audio() {
  if (!look().sounds) return null;
  if (!ctx) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    try {
      ctx = new Context();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

// one note: a frequency (optionally sliding to `to`), a wave and a short envelope (a soft
// `attack` for a flute-like start)
function tone({ freq, to, type = "sine", dur = 0.12, vol = 0.12, delay = 0, attack = 0.01 }) {
  const a = audio();
  if (!a) return;
  const start = a.currentTime + delay;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + Math.min(attack, dur / 2));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

// a puff of filtered noise: whooshes, cracks and rustles
function puff({ dur = 0.25, vol = 0.08, from = 400, to = 2400, q = 1.5, delay = 0 }) {
  const a = audio();
  if (!a) return;
  const start = a.currentTime + delay;
  const length = Math.ceil(a.sampleRate * dur);
  const buffer = a.createBuffer(1, length, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const source = a.createBufferSource();
  source.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + dur);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + dur * 0.3);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  source.connect(filter).connect(gain).connect(a.destination);
  source.start(start);
  source.stop(start + dur + 0.02);
}

// the animals' own voices (animal-sounds.js), in the same audio as every sound here, so
// they follow the "Sounds" switch too
export const animalSounds = new AnimalSoundFX({ getContext: audio });

// a happy scale, so a row of collected items climbs like a little tune
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093];

// Zoo party: every habitat plays play("C") on an instrument of its own, made of a main
// tone and a quiet overtone (`mult` times the note). Comfort limits as everywhere here: the
// engine keeps notes between C3 and B5, volumes stay soft and no note rings past 1.6 s.
const INSTRUMENTS = {
  // marimba: a round, wooden knock
  jungle: [{ type: "sine", mult: 1, vol: 0.1, dur: 0.45 }, { type: "sine", mult: 4, vol: 0.02, dur: 0.12 }],
  // flute: a breathy start, held
  forest: [{ type: "sine", mult: 1, vol: 0.08, dur: 0.7, attack: 0.06 }, { type: "sine", mult: 2, vol: 0.012, dur: 0.5, attack: 0.06 }],
  // bells: long and shimmering
  water: [{ type: "sine", mult: 1, vol: 0.08, dur: 1.1 }, { type: "sine", mult: 2.76, vol: 0.02, dur: 0.5 }],
  // kalimba: a short plucked tine
  savanna: [{ type: "triangle", mult: 1, vol: 0.1, dur: 0.35 }, { type: "sine", mult: 3, vol: 0.02, dur: 0.15 }],
  // banjo: a bright pluck
  farm: [{ type: "triangle", mult: 1, vol: 0.09, dur: 0.3 }, { type: "square", mult: 2, vol: 0.01, dur: 0.12 }],
  // harp: soft and sparkly
  fantasy: [{ type: "triangle", mult: 1, vol: 0.08, dur: 0.9 }, { type: "sine", mult: 2, vol: 0.03, dur: 0.6 }],
};

let foot = 0;
export const sfx = {
  start() {
    tone({ freq: 330, to: 660, type: "triangle", dur: 0.12, vol: 0.07 });
  },
  step() {
    foot = 1 - foot;
    tone({ freq: foot ? 240 : 200, to: foot ? 180 : 150, type: "triangle", dur: 0.07, vol: 0.07 });
  },
  turn() {
    puff({ dur: 0.14, vol: 0.05, from: 600, to: 1800 });
  },
  grab(combo = 1) {
    const note = SCALE[Math.min(combo - 1, SCALE.length - 1)];
    tone({ freq: note * 0.75, to: note, type: "sine", dur: 0.08, vol: 0.12 });
    tone({ freq: note * 2, type: "sine", dur: 0.18, vol: 0.05, delay: 0.06 });
  },
  miss() {
    tone({ freq: 420, to: 360, type: "triangle", dur: 0.12, vol: 0.07 });
    tone({ freq: 380, to: 300, type: "triangle", dur: 0.16, vol: 0.07, delay: 0.13 });
  },
  bump() {
    tone({ freq: 260, to: 70, type: "sine", dur: 0.3, vol: 0.16 });
    tone({ freq: 140, to: 90, type: "square", dur: 0.08, vol: 0.03 });
  },
  whoosh() {
    puff({ dur: 0.35, vol: 0.09, from: 300, to: 3000, q: 2 });
  },
  build() {
    tone({ freq: 150, to: 110, type: "square", dur: 0.06, vol: 0.06 });
    tone({ freq: 150, to: 110, type: "square", dur: 0.06, vol: 0.06, delay: 0.12 });
  },
  crack() {
    puff({ dur: 0.18, vol: 0.12, from: 3000, to: 900, q: 0.8 });
  },
  hide() {
    tone({ freq: 900, to: 300, type: "sine", dur: 0.3, vol: 0.06 });
  },
  // the animal speaks the words aloud; little blips when the device has no voice for them
  say(text = "") {
    if (look().sounds && look().sayVoice && animalSay(text)) return;
    const blips = Math.min(4, Math.max(2, Math.ceil(text.length / 6)));
    for (let i = 0; i < blips; i++) {
      tone({ freq: 700 + Math.random() * 500, type: "square", dur: 0.05, vol: 0.025, delay: i * 0.07 });
    }
  },
  sense() {
    tone({ freq: 1200, to: 1600, type: "sine", dur: 0.06, vol: 0.04 });
    tone({ freq: 1400, to: 1800, type: "sine", dur: 0.06, vol: 0.04, delay: 0.08 });
  },
  star(index) {
    const note = [1047, 1319, 1568][index] || 1568;
    tone({ freq: note, type: "triangle", dur: 0.35, vol: 0.09 });
    tone({ freq: note * 2, type: "sine", dur: 0.25, vol: 0.03, delay: 0.02 });
  },
  win(big) {
    const notes = big ? [523, 659, 784, 1047, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((freq, i) => tone({ freq, type: "triangle", dur: 0.22, vol: 0.1, delay: i * 0.09 }));
    tone({ freq: 262, type: "sine", dur: 0.5, vol: 0.08, delay: notes.length * 0.09 - 0.05 });
  },
  oops() {
    // not a buzzer: a soft, curious "boo-bwoop?"
    tone({ freq: 392, to: 330, type: "sine", dur: 0.18, vol: 0.08 });
    tone({ freq: 330, to: 440, type: "sine", dur: 0.22, vol: 0.08, delay: 0.2 });
  },
  sticker() {
    for (let i = 0; i < 8; i++) tone({ freq: 880 + i * 160, type: "sine", dur: 0.12, vol: 0.05, delay: i * 0.04 });
  },
  poke() {
    tone({ freq: 700 + Math.random() * 300, to: 1500, type: "sine", dur: 0.09, vol: 0.09 });
    tone({ freq: 1400, to: 900, type: "sine", dur: 0.12, vol: 0.07, delay: 0.09 });
  },
  secret() {
    [784, 988, 1175, 1568, 1175, 1568, 2093].forEach((freq, i) => tone({ freq, type: "square", dur: 0.1, vol: 0.04, delay: i * 0.08 }));
  },
  // game mode: the world's own sounds, and the ones a game's code plays with sound("...").
  // Comfort limits as everywhere here: soft volumes, nothing shrill, short notes.
  ding() {
    tone({ freq: 1047, type: "sine", dur: 0.3, vol: 0.08 });
    tone({ freq: 1568, type: "sine", dur: 0.25, vol: 0.03, delay: 0.02 });
  },
  boing() {
    tone({ freq: 180, to: 520, type: "sine", dur: 0.22, vol: 0.1 });
  },
  pop() {
    tone({ freq: 600, to: 250, type: "sine", dur: 0.07, vol: 0.1 });
  },
  drum() {
    tone({ freq: 150, to: 55, type: "sine", dur: 0.25, vol: 0.14 });
    puff({ dur: 0.08, vol: 0.05, from: 1500, to: 600, q: 0.7 });
  },
  tada() {
    [523, 659, 784].forEach((freq, i) => tone({ freq, type: "triangle", dur: 0.18, vol: 0.08, delay: i * 0.07 }));
    tone({ freq: 1047, type: "triangle", dur: 0.4, vol: 0.09, delay: 0.24 });
  },
  click() {
    tone({ freq: 900, to: 500, type: "square", dur: 0.04, vol: 0.04 });
  },
  door(open = true) {
    puff({ dur: 0.3, vol: 0.07, from: open ? 300 : 1200, to: open ? 1200 : 300, q: 1.2 });
    tone({ freq: open ? 220 : 330, to: open ? 330 : 220, type: "triangle", dur: 0.2, vol: 0.05 });
  },
  power() {
    [659, 880, 1047, 1319].forEach((freq, i) => tone({ freq, type: "sine", dur: 0.12, vol: 0.06, delay: i * 0.05 }));
  },
  // Zoo party: play("C") in the habitat's instrument; a longer note rings a little longer
  note(freq, beats = 1, group = "jungle") {
    const longer = Math.min(1 + (beats - 1) * 0.4, 2);
    for (const part of INSTRUMENTS[group] || INSTRUMENTS.jungle) {
      tone({ freq: freq * part.mult, type: part.type, vol: part.vol, attack: part.attack, dur: Math.min(part.dur * longer, 1.6) });
    }
  },
  // drum("boom" | "tick" | "clap" | "shaker")
  beat(sound) {
    switch (sound) {
      case "tick":
        tone({ freq: 1600, to: 1200, type: "triangle", dur: 0.04, vol: 0.05 });
        break;
      case "clap":
        puff({ dur: 0.08, vol: 0.09, from: 1100, to: 1700, q: 0.9 });
        puff({ dur: 0.1, vol: 0.07, from: 1200, to: 1800, q: 0.9, delay: 0.025 });
        break;
      case "shaker":
        puff({ dur: 0.12, vol: 0.05, from: 3000, to: 4500, q: 1.2 });
        break;
      default:
        this.drum();
    }
  },
  // dance("hop" | "spin" | "wiggle" | "bow"): a quiet touch for each move
  move(move) {
    switch (move) {
      case "spin":
        puff({ dur: 0.3, vol: 0.05, from: 400, to: 2000, q: 2 });
        break;
      case "wiggle":
        [0, 0.12, 0.24].forEach((delay) => tone({ freq: 660, to: 590, type: "triangle", dur: 0.05, vol: 0.04, delay }));
        break;
      case "bow":
        tone({ freq: 520, to: 330, type: "sine", dur: 0.35, vol: 0.05 });
        break;
      default:
        tone({ freq: 260, to: 520, type: "sine", dur: 0.16, vol: 0.06 });
    }
  },
};

// --- the layer over the page: confetti, floating texts, banners --------------------------

let layer = null;
function funLayer() {
  if (!layer || !layer.isConnected) {
    layer = document.createElement("div");
    layer.className = "fun-layer";
    layer.setAttribute("aria-hidden", "true");
    document.body.append(layer);
  }
  return layer;
}

// "+1 🍌" rising from the animal
// --- game music: a soft bass line that follows the game (the game page) ----------------

const MUSIC_KEY = "codezoo.music";
const BASS = [131, 165, 196, 165, 147, 175, 220, 175]; // C E G E, D F A F: calm, never shrill

export const music = {
  on() {
    try {
      return localStorage.getItem(MUSIC_KEY) !== "off";
    } catch {
      return true;
    }
  },
  set(on) {
    try {
      localStorage.setItem(MUSIC_KEY, on ? "on" : "off");
    } catch {
      // storage blocked: the choice lasts until the page is closed
    }
  },
  // one game tick; `danger` (0 calm .. 1 a critter next to the animal) sets the pace: a note
  // every 4 ticks when calm, every 2, then every tick an octave up when a critter is close
  beat(tick, danger = 0) {
    if (!this.on()) return;
    const every = danger > 0.66 ? 1 : danger > 0.33 ? 2 : 4;
    if (tick % every) return;
    const note = BASS[Math.floor(tick / every) % BASS.length] * (danger > 0.66 ? 2 : 1);
    tone({ freq: note, type: "triangle", dur: 0.2, vol: 0.035 });
  },
};

export function floatText(point, text, kind = "") {
  if (!point) return;
  const node = document.createElement("div");
  node.className = `fun-float ${kind}`;
  node.textContent = text;
  node.style.left = `${point.x}px`;
  node.style.top = `${point.y}px`;
  funLayer().append(node);
  setTimeout(() => node.remove(), 1300);
}

// a big friendly banner across the stage ("3 levels in a row!")
export function banner(text, near) {
  const node = document.createElement("div");
  node.className = "fun-banner";
  node.textContent = text;
  if (near) {
    const box = near.getBoundingClientRect();
    node.style.left = `${box.left + box.width / 2}px`;
    node.style.top = `${box.top + Math.min(box.height * 0.3, 140)}px`;
  }
  funLayer().append(node);
  setTimeout(() => node.remove(), 2600);
}

const COLORS = ["#ffcf33", "#ff6b6b", "#4dabf7", "#69db7c", "#b197fc", "#ff922b", "#f783ac"];

// confetti from a point on the screen; some pieces are the level's own emoji. With `within`
// (an element, the stage) it stays inside that element's box, and the burst is sized to it,
// so it celebrates on the playground instead of flying over the blocks and the code.
export function confetti(origin, { count = 90, emoji = [], within = null } = {}) {
  if (reducedMotion()) return;
  const area = within?.getBoundingClientRect();
  const box = area?.width && area?.height ? area : { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const canvas = document.createElement("canvas");
  canvas.className = "fun-confetti";
  Object.assign(canvas.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = box.width * scale;
  canvas.height = box.height * scale;
  funLayer().append(canvas);
  const g = canvas.getContext("2d");
  if (!g) return canvas.remove();
  g.scale(scale, scale);
  // the full burst suits a box about 700px tall; a smaller stage gets a gentler one
  const reach = Math.min(1, Math.max(0.45, box.height / 700));
  const gravity = 0.28 * reach;
  const pieces = Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.2;
    const speed = (6 + Math.random() * 9) * reach;
    return {
      x: origin.x - box.left, y: origin.y - box.top,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      spin: Math.random() * Math.PI, vs: (Math.random() - 0.5) * 0.4,
      size: 6 + Math.random() * 7,
      color: COLORS[i % COLORS.length],
      emoji: emoji.length && i % 6 === 0 ? emoji[i % emoji.length] : null,
    };
  });
  const started = performance.now();
  let last = started;
  const frame = (now) => {
    const age = now - started;
    // move by the time that passed (in 60 fps ticks), so slow tablets see the same burst
    const ticks = Math.min(Math.round((now - last) / 16.7), 40);
    last = now;
    g.clearRect(0, 0, box.width, box.height);
    for (const p of pieces) {
      for (let k = 0; k < ticks; k++) {
        p.vy += gravity;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.spin += p.vs;
      }
      g.save();
      g.globalAlpha = Math.max(0, 1 - age / 2600);
      g.translate(p.x, p.y);
      g.rotate(p.spin);
      if (p.emoji) {
        g.font = `${p.size * 3}px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(p.emoji, 0, 0);
      } else {
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      }
      g.restore();
    }
    if (age < 2600) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

// --- the victory dance (Zoo party) -------------------------------------------------------
// The child's own dance program, kept in this browser only (like a game's draft code), one
// per player. "Just try it" saves nothing: a guest's dance lasts until the page is closed.

const DANCE_KEY = "codezoo.dance";
let guestDance = null;

function savedDances() {
  try {
    const saved = JSON.parse(localStorage.getItem(DANCE_KEY) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

export const victoryDance = {
  get(player) {
    if (!player) return guestDance;
    const source = savedDances()[player];
    return typeof source === "string" && source ? source : null;
  },
  keep(player, source) {
    if (!player) {
      guestDance = source;
      return;
    }
    try {
      localStorage.setItem(DANCE_KEY, JSON.stringify({ ...savedDances(), [player]: source }));
    } catch {
      guestDance = source; // storage blocked: kept until the page is closed
    }
  },
  forget(player) {
    if (!player) {
      guestDance = null;
      return;
    }
    const saved = savedDances();
    delete saved[player];
    try {
      localStorage.setItem(DANCE_KEY, JSON.stringify(saved));
    } catch {
      // storage blocked: nothing was kept there
    }
  },
};

// --- poking the animal --------------------------------------------------------------

// each line is its own t() call, so the Slovak check finds it
const POKES = [
  () => t("Hee hee, that tickles!"),
  () => t("Boop!"),
  () => t("Let's write some code!"),
  () => t("Wheee!"),
  () => t("Again! Again!"),
  () => t("Hello, programmer!"),
  () => t("Psst… blocks can go inside a loop!"),
  () => t("I'm ready when you are!"),
  () => t("Do I have something on my nose?"),
  () => t("Ready, steady… Run!"),
];
const SECRET_POKES = 10;

// --- the conductor: app.js tells it what happens -----------------------------------------

export class Fun {
  constructor({ getStage, stageBox, ownDance = null }) {
    this.getStage = getStage; // the stage on screen (2D or 3D)
    this.stageBox = stageBox; // the stage's element, for banners and confetti
    // the secret dance (every tenth poke): the child's own victory dance when they kept
    // one; ownDance() starts it and says whether it did
    this.ownDance = ownDance;
    this.combo = 0;
    this.solvedToday = new Set(); // levels solved since the page opened (not saved)
    this.pokes = 0;
    this.lastPokeLine = -1;
  }

  pack() {
    return this.getStage()?.level?.pack;
  }

  itemEmoji(tile) {
    const noun = this.pack()?.items?.[tile];
    return EMOJI[noun] || "⭐";
  }

  where() {
    try {
      return this.getStage()?.animalPoint?.() || null;
    } catch {
      return null;
    }
  }

  runStarted() {
    this.combo = 0;
    sfx.start();
    animalSounds.preload(this.pack()?.animal || "lion"); // ready for a roar() in this run
  }

  // one world event, just before the stage plays it
  event(event) {
    switch (event.type) {
      case "move":
        if (event.slide || event.sprint || event.charge || event.swim) sfx.whoosh();
        else sfx.step();
        break;
      case "turn":
        sfx.turn();
        break;
      case "grab":
        if (event.item) {
          this.combo += 1;
          sfx.grab(this.combo);
          // the animal is where the item was, except for the octopus's long arms
          const point = event.arm === undefined ? this.where() : null;
          floatText(point, `+1 ${this.itemEmoji(event.item)}`);
          if (this.combo >= 3 && point) {
            setTimeout(() => floatText({ x: point.x + 34, y: point.y - 18 }, `×${this.combo}!`, "combo"), 120);
          }
        } else {
          this.combo = 0;
          sfx.miss();
        }
        break;
      case "bump":
        this.combo = 0;
        sfx.bump();
        floatText(this.where(), "💫", "bonk");
        break;
      case "fly":
      case "swing":
      case "gallop":
      case "jump":
        sfx.whoosh();
        break;
      case "roar":
        if (!animalSounds.play(this.pack()?.animal || "lion")) sfx.bump();
        break;
      case "push":
      case "smash":
        sfx.bump();
        break;
      case "climb":
        sfx.sense();
        break;
      case "build":
      case "drink":
        sfx.build();
        break;
      case "crack":
        sfx.crack();
        break;
      case "hide":
        sfx.hide();
        break;
      case "say":
        sfx.say(event.text);
        break;
      case "sense":
        sfx.sense();
        break;
      case "dance":
        sfx.move(event.move);
        break;
      case "note":
        sfx.note(event.freq, event.beats, this.pack()?.group);
        floatText(this.where(), `🎵 ${event.note}`, "note");
        break;
      case "drum":
        sfx.beat(event.sound);
        floatText(this.where(), "🥁", "note");
        break;
      default:
    }
  }

  // the run is over and the result is on screen
  finished(run, resultNode) {
    const solved = Boolean(run.check?.solved);
    const earned = run.check ? run.check.stars.filter((s) => s.earned).length : 0;
    this.popStars(resultNode, earned);
    if (!solved) {
      sfx.oops();
      return;
    }
    const big = earned >= 3;
    sfx.win(big);
    // the same happy touch as poking the animal: it hops (the stage's feeling) and hearts,
    // sparkles and stars float up from it, one after another; more of them for all stars
    const sparkles = big ? ["💛", "✨", "⭐", "💚", "🎈"] : ["💛", "✨", "⭐"];
    const delay = this.getStage()?.celebrationDelay?.() ?? 0; // the 3D animal eats first
    sparkles.forEach((sparkle, i) => {
      setTimeout(() => {
        const point = this.where();
        if (point) floatText({ x: point.x + (i - (sparkles.length - 1) / 2) * 28, y: point.y - (i % 2) * 14 }, sparkle, "heart");
      }, delay + 150 + i * 220);
    });

    const level = run.level || this.getStage()?.level?.id;
    const fresh = level && !this.solvedToday.has(level);
    if (level) this.solvedToday.add(level);
    const n = this.solvedToday.size;
    if (fresh && n >= 2) {
      setTimeout(() => banner(t("🔥 {n} levels solved! You're on fire!", { n }), this.stageBox), delay + 900);
    } else if (big) {
      setTimeout(() => banner(t("⭐ ⭐ ⭐ Perfect!"), this.stageBox), delay + 700);
    }
    if (run.newStickers?.length) setTimeout(() => sfx.sticker(), delay + 1300);
  }

  // the result's stars appear one by one, each with a ding
  popStars(resultNode, earned) {
    const stars = resultNode?.querySelector(".stars");
    if (!stars) return;
    const text = stars.textContent;
    stars.replaceChildren(
      ...[...text].map((ch, i) => {
        const span = document.createElement("span");
        span.className = `star ${ch === "★" ? "earned" : "empty"}`;
        span.style.animationDelay = `${0.25 + i * 0.28}s`;
        span.textContent = ch;
        return span;
      }),
    );
    for (let i = 0; i < earned; i++) setTimeout(() => sfx.star(i), 250 + i * 280);
  }

  // a tap on the animal while nothing is running
  poke() {
    const stage = this.getStage();
    if (!stage?.poke) return;
    this.pokes += 1;
    sfx.poke();
    if (this.pokes % SECRET_POKES === 0) {
      sfx.secret();
      if (this.ownDance?.()) {
        floatText(this.where(), "💃", "heart");
        return;
      }
      stage.poke(t("🎉 You found my secret dance!"), { dance: true });
      const point = this.where();
      if (point) confetti(point, { count: 40, emoji: ["🎉", "💃", "🕺", "⭐"], within: this.stageBox });
      return;
    }
    let line;
    do line = Math.floor(Math.random() * POKES.length);
    while (line === this.lastPokeLine && POKES.length > 1);
    this.lastPokeLine = line;
    stage.poke(POKES[line]());
    floatText(this.where(), ["💛", "✨", "😆", "💚", "🎈"][this.pokes % 5], "heart");
  }
}

// the button beside the animal picker: hear the chosen animal's voice. `select` gives the
// animal's id (its pack's id is the animal's name); a pack without a voice makes no sound.
export function setupAnimalVoiceButton(button, select) {
  if (!button || !select) return;
  button.replaceChildren(icon("animal-voice"));
  button.title = t("Hear the animal");
  button.setAttribute("aria-label", button.title);
  // fetch the chosen animal's recording before its first click, so it plays at once
  const preload = () => animalSounds.preload(select.value);
  select.addEventListener("change", preload);
  button.addEventListener("pointerenter", preload);
  button.addEventListener("focus", preload);
  button.addEventListener("click", () => {
    const animal = select.value;
    if (!animalSounds.has(animal)) return;
    button.classList.remove("is-playing");
    void button.offsetWidth; // restart the little wiggle
    button.classList.add("is-playing");
    const seconds = animalSounds.play(animal);
    clearTimeout(button.playing);
    button.playing = setTimeout(() => button.classList.remove("is-playing"), Math.max(seconds, 0.4) * 1000);
  });
}

// the 🎵 button in the header: sounds on or off (the same switch as in Look and feel)
// the top bar's sound button: sounds, the animal's voice and the guide's voice in one
// (look.js); switching sounds back on plays a little pop
export function setupSoundButton(button, { music = null } = {}) {
  return setupSoundPanel(button, { onSoundsOn: () => sfx.poke(), music });
}
