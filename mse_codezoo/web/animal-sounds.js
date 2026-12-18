// The animals' own voices. Most are real recordings: short CC0 clips in animal-sounds/
// (where each comes from: animal-sounds/CREDITS.md), kept offline by the service worker like
// every other file. The animals with no good free recording (the quiet ones, like the snail or
// the giraffe) keep a voice made on the spot with Web Audio, and so does any animal whose clip
// can't load.
//
// Each made-up voice is built from a few small parts:
//   - voice():  oscillators (optionally FM'd and pitch-jittered by noise, for rough throats)
//               through formant band-pass filters, with an ADSR envelope and vibrato
//   - breath(): white, pink or brown noise through a moving biquad filter, with an ADSR
//   - blip():   a short sine with a fast upward glide (bubbles, drops, clicks)
// and everything goes through one bus: a soft compressor and a little made-up room echo.
//
// Every call shuffles the pitch, the speed and the small details a bit (a recording plays a
// little higher or lower each time), so hearing the lion ten times in a row is ten slightly
// different roars.
//
//   const fx = new AnimalSoundFX({ getContext: () => myAudioContext });
//   fx.play("lion");            // → seconds until it is quiet again (0 when it can't play)
//   fx.preload("lion");         // fetch its recording now, so the first play starts at once
//   AnimalSoundFX.ANIMALS       // every animal it knows

const rand = (low, high) => low + Math.random() * (high - low);
const vary = (value, amount = 0.08) => value * rand(1 - amount, 1 + amount);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// the animals with a real recording, animal-sounds/<animal>.mp3 (the unicorn is a horse played
// higher, the dragon a lion played slower and deeper)
export const RECORDED = new Set([
  "bee", "cat", "chick", "dog", "dolphin", "dragon", "elephant", "flamingo", "fox", "frog",
  "gorilla", "hedgehog", "hippo", "horse", "hyena", "lemur", "lion", "monkey",
  "mouse", "owl", "parrot", "penguin", "pig", "rabbit", "rhino", "tiger", "turtle", "unicorn",
  "whale", "zebra",
]);
const clipUrl = (animal) => new URL(`./animal-sounds/${animal}.mp3`, import.meta.url).href;

// vowel formants (F1, F2, F3 in Hz), for the voices that sound like "ooh", "aah", "ee"
const VOWEL = {
  oo: [300, 870, 2240],
  oh: [500, 900, 2400],
  aa: [730, 1090, 2440],
  ae: [660, 1720, 2410],
  ee: [280, 2250, 2900],
  eh: [530, 1840, 2480],
};

export class AnimalSoundFX {
  // getContext: returns the AudioContext to play in, or null to stay quiet (sounds off).
  // volume: the overall loudness, 0..1 (kept soft: these are for children's ears).
  constructor({ getContext = null, context = null, volume = 0.7 } = {}) {
    this.getContext = getContext || (() => context || this.ownContext());
    this.volume = volume;
    this.graph = null; // the bus, built once per AudioContext
    this.noise = {}; // white / pink / brown buffers, made once
    this.clips = new Map(); // animal → its recording: a promise, then the AudioBuffer (or null)
    this.clipContext = null;
    this.until = 0; // when the last voice ends (performance.now())
  }

  // an animal's voice is heard now: a microphone should not take it for the child's
  get sounding() {
    return performance.now() < this.until;
  }

  static get ANIMALS() {
    return Object.keys(VOICES);
  }

  has(animal) {
    return Object.hasOwn(VOICES, animal);
  }

  // play an animal's voice now (or `delay` seconds from now); returns its length in seconds
  play(animal, { delay = 0, volume = 1 } = {}) {
    const make = VOICES[animal];
    const ctx = make && this.getContext();
    if (!ctx) return 0;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const bus = this.bus(ctx);
    // a voice of its own, so two quick clicks overlap instead of cutting each other off
    const out = ctx.createGain();
    out.gain.value = volume;
    const s = { ctx, out, t: ctx.currentTime + 0.02 + delay, pitch: rand(0.94, 1.06), pace: rand(0.92, 1.08) };
    const synth = () => {
      out.connect(bus);
      return make.call(this, s) || 1;
    };
    let length;
    const clip = this.clip(ctx, animal);
    if (clip === undefined) {
      length = synth();
    } else if (typeof clip.then === "function") {
      // still loading (the first time, before preload): play it the moment it's here
      length = 1.5;
      clip.then((buffer) => {
        s.t = Math.max(s.t, ctx.currentTime + 0.01);
        if (buffer) this.playClip(s, buffer);
        else synth();
      });
    } else {
      length = this.playClip(s, clip);
    }
    this.until = Math.max(this.until, performance.now() + (delay + length) * 1000);
    setTimeout(() => out.disconnect(), (delay + length + 3) * 1000);
    return length;
  }

  // fetch and decode an animal's recording ahead of its first play (nothing when it has none)
  preload(animal) {
    const ctx = RECORDED.has(animal) && this.getContext();
    if (ctx) this.clip(ctx, animal);
  }

  // the recording: undefined (none, or it failed to load), its AudioBuffer, or a promise of it
  clip(ctx, animal) {
    if (!RECORDED.has(animal) || typeof fetch !== "function") return undefined;
    if (this.clipContext !== ctx) {
      this.clipContext = ctx;
      this.clips = new Map();
    }
    if (!this.clips.has(animal)) {
      const loading = fetch(clipUrl(animal))
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(response.status))))
        .then((data) => ctx.decodeAudioData(data))
        .catch(() => null)
        .then((buffer) => {
          this.clips.set(animal, buffer);
          return buffer;
        });
      this.clips.set(animal, loading);
    }
    return this.clips.get(animal) ?? undefined;
  }

  // a recording, a little higher or lower each time; straight into the compressor (it was
  // recorded in a real place already, so no made-up room)
  playClip(s, buffer) {
    const source = s.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rand(0.93, 1.07);
    source.connect(s.out).connect(this.graph.dry);
    source.start(s.t);
    const length = buffer.duration / source.playbackRate.value;
    this.until = Math.max(this.until, performance.now() + (s.t - s.ctx.currentTime + length) * 1000);
    return length;
  }

  // --- the bus: compressor + a small room -------------------------------------------------

  ownContext() {
    if (!this.context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      this.context = Context ? new Context() : null;
    }
    return this.context;
  }

  bus(ctx) {
    if (this.graph?.ctx === ctx) return this.graph.input;
    const input = ctx.createGain();
    const master = ctx.createGain();
    master.gain.value = this.volume;
    const squeeze = ctx.createDynamicsCompressor();
    squeeze.threshold.value = -18;
    squeeze.knee.value = 12;
    squeeze.ratio.value = 4;
    squeeze.attack.value = 0.004;
    squeeze.release.value = 0.2;
    // the room: a convolver with a short impulse of fading stereo noise
    const room = ctx.createConvolver();
    room.buffer = this.impulse(ctx, 1.3, 3.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.16;
    input.connect(squeeze);
    input.connect(room).connect(wet).connect(squeeze);
    squeeze.connect(master).connect(ctx.destination);
    this.graph = { ctx, input, dry: squeeze };
    this.noise = {};
    return input;
  }

  impulse(ctx, seconds, decay) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay;
    }
    return buffer;
  }

  // two seconds of noise, looped: white (hiss), pink (rain, breath), brown (rumble)
  noiseBuffer(ctx, color = "white") {
    if (this.noise[color]) return this.noise[color];
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (color === "pink") {
        // Paul Kellet's filter: -3 dB per octave
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else if (color === "brown") {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      } else {
        data[i] = white;
      }
    }
    this.noise[color] = buffer;
    return buffer;
  }

  noiseSource(ctx, color, start, stop) {
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer(ctx, color);
    source.loop = true;
    source.start(start, Math.random() * 1.5); // a different stretch of noise each time
    source.stop(stop);
    return source;
  }

  // --- the parts --------------------------------------------------------------------------

  // attack, decay, sustain (a fraction of the peak), release, over `dur` seconds from `t`
  static adsr(param, t, dur, { a = 0.02, d = 0.1, s = 0.7, r = 0.1 } = {}, peak = 1) {
    const attackEnd = t + Math.min(a, dur * 0.5);
    const decayEnd = Math.min(attackEnd + d, t + dur);
    const releaseStart = Math.max(decayEnd, t + dur - r);
    param.cancelScheduledValues(t);
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(peak, attackEnd);
    param.linearRampToValueAtTime(peak * s, decayEnd);
    param.linearRampToValueAtTime(peak * s, releaseStart);
    param.linearRampToValueAtTime(0, t + dur);
  }

  // a curve of [seconds, value] points, gliding between them (exponential for pitch)
  static curve(param, t, points, exp = true) {
    const [[, first], ...rest] = points;
    param.setValueAtTime(first, t + points[0][0]);
    for (const [at, value] of rest) {
      if (exp) param.exponentialRampToValueAtTime(Math.max(value, 1), t + at);
      else param.linearRampToValueAtTime(value, t + at);
    }
  }

  // a throat: oscillator(s) → (formants | low-pass) → envelope → out
  //   pitch:    [[sec, Hz], …] the melody of the call
  //   type:     the wave; `detune` adds a second, slightly out-of-tune one (a thicker voice)
  //   vibrato:  { rate, depth } in Hz; `jitter`: Hz of rough noise on the pitch (growls)
  //   fm:       { ratio, index } a modulator at pitch × ratio, for buzzy, brassy colour
  //   am:       { rate, depth } a flutter on the loudness (purrs, growls, trills)
  //   formants: [[Hz, Q, gain], …] or a vowel name; `vowelTo` slides to another vowel
  voice(s, {
    at = 0, dur = 0.5, pitch, type = "sawtooth", detune = 0, vibrato = null, jitter = 0, fm = null,
    am = null, formants = null, vowelTo = null, lowpass = 0, env = {}, vol = 0.3, drive = 0, pan = 0,
  }) {
    const { ctx } = s;
    const t = s.t + at;
    const end = t + dur;
    const points = pitch.map(([sec, hz]) => [sec, hz * s.pitch]);
    const oscillators = [];
    const make = (cents) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      AnimalSoundFX.curve(osc.frequency, t, points);
      osc.detune.value = cents;
      oscillators.push(osc);
      return osc;
    };
    const mix = ctx.createGain();
    make(0).connect(mix);
    if (detune) make(detune).connect(mix);
    mix.gain.value = detune ? 0.6 : 1;

    // movement on the pitch: vibrato, noise jitter and FM, added to every oscillator
    const wobble = [];
    if (vibrato) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = vary(vibrato.rate, 0.15);
      const depth = ctx.createGain();
      depth.gain.value = vibrato.depth * s.pitch;
      lfo.connect(depth);
      wobble.push([lfo, depth]);
    }
    if (jitter) {
      const rough = this.noiseSource(ctx, "brown", t, end + 0.05);
      const depth = ctx.createGain();
      depth.gain.value = jitter * s.pitch;
      rough.connect(depth);
      wobble.push([rough, depth]);
    }
    if (fm) {
      const mod = ctx.createOscillator();
      mod.type = fm.type || "sine";
      AnimalSoundFX.curve(mod.frequency, t, points.map(([sec, hz]) => [sec, hz * fm.ratio]));
      const depth = ctx.createGain();
      AnimalSoundFX.curve(depth.gain, t, points.map(([sec, hz]) => [sec, hz * fm.index]), false);
      mod.connect(depth);
      wobble.push([mod, depth]);
    }
    for (const [, depth] of wobble) for (const osc of oscillators) depth.connect(osc.frequency);

    // a little saturation for rough throats
    let body = mix;
    if (drive) {
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * (1 + drive * 6)) / Math.tanh(1 + drive * 6);
      }
      shaper.curve = curve;
      body = body.connect(shaper);
    }

    // the mouth: formant band-passes in parallel, or one low-pass
    const shaped = ctx.createGain();
    const bands = typeof formants === "string" ? VOWEL[formants].map((f, i) => [f, [6, 8, 10][i], [1, 0.5, 0.25][i]]) : formants;
    if (bands) {
      const target = vowelTo && VOWEL[vowelTo];
      bands.forEach(([freq, q, gain], i) => {
        const band = ctx.createBiquadFilter();
        band.type = "bandpass";
        band.Q.value = q;
        band.frequency.setValueAtTime(vary(freq, 0.05), t);
        if (target) band.frequency.linearRampToValueAtTime(vary(target[i] ?? freq, 0.05), t + dur * 0.8);
        const level = ctx.createGain();
        level.gain.value = gain * Math.sqrt(q) * 0.9; // a narrow band passes little: make up for it
        body.connect(band).connect(level).connect(shaped);
      });
    } else if (lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lowpass;
      filter.Q.value = 0.8;
      body.connect(filter).connect(shaped);
    } else {
      body.connect(shaped);
    }

    const envelope = ctx.createGain();
    AnimalSoundFX.adsr(envelope.gain, t, dur, env, vol);
    let tail = shaped.connect(envelope);
    if (am) {
      const flutter = ctx.createGain();
      flutter.gain.value = 1 - am.depth / 2;
      const lfo = ctx.createOscillator();
      lfo.type = am.type || "sine";
      lfo.frequency.value = vary(am.rate, 0.1);
      const depth = ctx.createGain();
      depth.gain.value = am.depth / 2;
      lfo.connect(depth).connect(flutter.gain);
      wobble.push([lfo, depth]);
      tail = tail.connect(flutter);
    }
    this.toOut(s, tail, pan);

    for (const osc of oscillators) {
      osc.start(t);
      osc.stop(end + 0.05);
    }
    for (const [source] of wobble) {
      if (source instanceof OscillatorNode) {
        source.start(t);
        source.stop(end + 0.05);
      }
    }
  }

  // air: noise → a filter that can move → envelope → out
  breath(s, { at = 0, dur = 0.3, color = "white", type = "bandpass", freq = 1000, to = 0, q = 1, env = {}, vol = 0.2, pan = 0 }) {
    const { ctx } = s;
    const t = s.t + at;
    const source = this.noiseSource(ctx, color, t, t + dur + 0.05);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, t);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const envelope = ctx.createGain();
    AnimalSoundFX.adsr(envelope.gain, t, dur, env, vol);
    this.toOut(s, source.connect(filter).connect(envelope), pan);
  }

  // a drop or a bubble: a sine whose pitch jumps up as it fades
  blip(s, { at = 0, freq = 600, to = 1400, dur = 0.08, vol = 0.15, pan = 0, type = "sine" }) {
    const { ctx } = s;
    const t = s.t + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime(vol, t + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    this.toOut(s, osc.connect(envelope), pan);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // a hollow knock: a falling sine with a click of noise (chest beats, thumps, slaps)
  thump(s, { at = 0, freq = 120, to = 60, dur = 0.18, vol = 0.4, click = 0.15, clickFreq = 900, pan = 0 }) {
    this.blip(s, { at, freq, to, dur, vol, pan });
    if (click) this.breath(s, { at, dur: 0.05, color: "white", freq: clickFreq, q: 1.2, env: { a: 0.002, d: 0.03, s: 0.2, r: 0.02 }, vol: click, pan });
  }

  toOut(s, node, pan) {
    if (pan && s.ctx.createStereoPanner) {
      const panner = s.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(panner).connect(s.out);
    } else {
      node.connect(s.out);
    }
  }
}

// --- the voices ------------------------------------------------------------------------
// Each one gets `s` (the context, start time, and this call's random pitch and pace) and
// returns how long it lasts. `this` is the AnimalSoundFX.

const VOICES = {
  // a big roar: a rough sawtooth that rises and sinks, an open "aah" mouth, brown-noise breath
  lion(s) {
    const d = 1.5 * s.pace;
    this.voice(s, {
      dur: d, type: "sawtooth", detune: 14, pitch: [[0, 85], [d * 0.25, vary(160)], [d * 0.6, 120], [d, 70]],
      jitter: 18, fm: { ratio: 0.5, index: 0.25 }, am: { rate: 28, depth: 0.35 }, formants: "oh", vowelTo: "aa",
      env: { a: 0.12, d: 0.3, s: 0.75, r: 0.5 }, vol: 0.55, drive: 0.6,
    });
    this.breath(s, { dur: d, color: "brown", type: "lowpass", freq: 500, to: 250, env: { a: 0.1, d: 0.3, s: 0.6, r: 0.5 }, vol: 0.35 });
    this.breath(s, { at: 0.05, dur: d * 0.8, color: "pink", freq: 1200, to: 700, q: 2, env: { a: 0.15, s: 0.5, r: 0.4 }, vol: 0.08 });
    return d;
  },

  // a growl that swells into a snarl, then a "chuff" (the tiger's friendly hello)
  tiger(s) {
    const d = 1.1 * s.pace;
    this.voice(s, {
      dur: d, type: "sawtooth", detune: 20, pitch: [[0, 70], [d * 0.4, vary(120)], [d, 60]],
      jitter: 25, am: { rate: 22, depth: 0.55, type: "triangle" }, formants: [[350, 4, 1], [900, 6, 0.5], [2200, 8, 0.2]],
      env: { a: 0.2, d: 0.2, s: 0.8, r: 0.35 }, vol: 0.55, drive: 0.8,
    });
    this.breath(s, { dur: d, color: "brown", type: "lowpass", freq: 400, env: { a: 0.2, s: 0.7, r: 0.3 }, vol: 0.3 });
    const chuff = d + rand(0.12, 0.2);
    for (let i = 0; i < 2; i++) {
      this.breath(s, { at: chuff + i * 0.17 * s.pace, dur: 0.12, color: "pink", freq: 700, to: 300, q: 1.5, env: { a: 0.01, d: 0.05, s: 0.4, r: 0.05 }, vol: 0.35 });
    }
    return chuff + 0.4;
  },

  // the leopard's "sawing": in-out rasps, like a saw through wood, slowing down
  leopard(s) {
    let at = 0;
    const count = Math.round(rand(5, 7));
    for (let i = 0; i < count; i++) {
      const out = i % 2 === 0; // breathing out is louder and lower
      const d = (out ? 0.22 : 0.16) * s.pace;
      this.voice(s, {
        at, dur: d, type: "sawtooth", pitch: [[0, out ? 95 : 130], [d, out ? 80 : 115]], jitter: 30,
        am: { rate: 35, depth: 0.6 }, formants: [[400, 3, 1], [1100, 5, 0.4]], env: { a: 0.03, d: 0.05, s: 0.8, r: 0.08 },
        vol: out ? 0.45 : 0.25, drive: 0.7,
      });
      this.breath(s, { at, dur: d, color: "pink", freq: out ? 600 : 1100, q: 2, env: { a: 0.02, s: 0.6, r: 0.06 }, vol: out ? 0.15 : 0.1 });
      at += d + rand(0.08, 0.12) * s.pace * (1 + i * 0.12);
    }
    return at + 0.2;
  },

  // a trumpet: a brassy buzz (FM) through the trunk, wavering, with a breathy rush at the start
  elephant(s) {
    const d = 1.3 * s.pace;
    const top = vary(520);
    this.voice(s, {
      dur: d, type: "sawtooth", detune: 9, pitch: [[0, top * 0.75], [0.12, top], [d * 0.7, top * 1.08], [d, top * 0.8]],
      vibrato: { rate: 9, depth: 18 }, fm: { ratio: 1, index: 0.6, type: "square" },
      formants: [[600, 3, 1], [1400, 5, 0.6], [2600, 6, 0.3]], env: { a: 0.06, d: 0.25, s: 0.8, r: 0.3 }, vol: 0.4, drive: 0.5,
    });
    this.breath(s, { dur: d * 0.9, color: "pink", freq: 1800, to: 2600, q: 1, env: { a: 0.03, d: 0.2, s: 0.3, r: 0.4 }, vol: 0.12 });
    // the low rumble elephants keep under their calls
    this.voice(s, { at: 0.1, dur: d, type: "sine", pitch: [[0, 45], [d, 40]], env: { a: 0.3, s: 0.8, r: 0.4 }, vol: 0.25 });
    return d + 0.1;
  },

  // deep wheezing honks that bubble in the water
  hippo(s) {
    const count = Math.round(rand(3, 5));
    let at = 0;
    for (let i = 0; i < count; i++) {
      const d = vary(0.28, 0.15) * s.pace;
      this.voice(s, {
        at, dur: d, type: "square", pitch: [[0, 110 - i * 6], [d * 0.3, 150 - i * 8], [d, 90 - i * 5]],
        jitter: 12, am: { rate: 18, depth: 0.5 }, formants: "oh", env: { a: 0.02, d: 0.08, s: 0.7, r: 0.1 }, vol: 0.45, drive: 0.5,
      });
      this.breath(s, { at: at + d * 0.6, dur: d * 0.6, color: "pink", freq: 1500, to: 900, q: 1.5, env: { a: 0.04, s: 0.5, r: 0.1 }, vol: 0.12 });
      at += d + rand(0.05, 0.1) * s.pace;
    }
    for (let i = 0; i < 6; i++) this.blip(s, { at: at + i * rand(0.04, 0.09), freq: rand(200, 400), to: rand(600, 1000), dur: 0.06, vol: 0.08, pan: rand(-0.4, 0.4) });
    return at + 0.5;
  },

  // a rhino doesn't roar: it snorts out its nose, then grunts
  rhino(s) {
    for (let i = 0; i < 2; i++) {
      const at = i * 0.32 * s.pace;
      this.breath(s, { at, dur: 0.22, color: "white", freq: vary(700), to: 400, q: 2.5, env: { a: 0.01, d: 0.06, s: 0.6, r: 0.1 }, vol: 0.4 });
      this.breath(s, { at, dur: 0.22, color: "brown", type: "lowpass", freq: 300, env: { a: 0.01, s: 0.6, r: 0.1 }, vol: 0.4 });
    }
    const grunt = 0.7 * s.pace;
    this.voice(s, {
      at: grunt, dur: 0.35, type: "sawtooth", pitch: [[0, 90], [0.35, 65]], jitter: 20, am: { rate: 25, depth: 0.5 },
      formants: [[300, 3, 1], [700, 4, 0.4]], env: { a: 0.03, d: 0.1, s: 0.6, r: 0.15 }, vol: 0.4, drive: 0.6,
    });
    return grunt + 0.5;
  },

  // giraffes are quiet: a soft low hum, like at night, that breathes in and out
  giraffe(s) {
    const d = 1.6 * s.pace;
    this.voice(s, {
      dur: d, type: "triangle", detune: 6, pitch: [[0, 92], [d * 0.5, 98], [d, 88]], vibrato: { rate: 4.5, depth: 1.5 },
      am: { rate: 3.2, depth: 0.5 }, lowpass: 600, env: { a: 0.3, d: 0.2, s: 0.85, r: 0.5 }, vol: 0.5,
    });
    this.voice(s, { dur: d, type: "sine", pitch: [[0, 184], [d, 176]], env: { a: 0.4, s: 0.8, r: 0.5 }, vol: 0.12 });
    this.breath(s, { at: d - 0.2, dur: 0.35, color: "pink", freq: 900, to: 500, q: 1, env: { a: 0.05, s: 0.5, r: 0.2 }, vol: 0.1 });
    return d + 0.2;
  },

  // a zebra's "kwa-ha-ha": a bark that turns into a braying, hiccupping run
  zebra(s) {
    let at = 0;
    const count = Math.round(rand(4, 6));
    for (let i = 0; i < count; i++) {
      const inhale = i % 2 === 1;
      const d = vary(inhale ? 0.12 : 0.16, 0.12) * s.pace;
      const f = (inhale ? 900 : 620) * (1 - i * 0.04);
      this.voice(s, {
        at, dur: d, type: "square", pitch: [[0, f * 0.85], [d * 0.3, f], [d, f * 0.8]], vibrato: { rate: 30, depth: 25 },
        formants: inhale ? "ee" : "ae", env: { a: 0.01, d: 0.05, s: 0.6, r: 0.05 }, vol: 0.35, drive: 0.3,
      });
      this.breath(s, { at, dur: d, color: "pink", freq: 2000, q: 1.5, env: { a: 0.01, s: 0.4, r: 0.05 }, vol: 0.06 });
      at += d + rand(0.02, 0.05);
    }
    return at + 0.25;
  },

  // a gazelle's sharp warning snort, and a thin bleat
  gazelle(s) {
    this.breath(s, { dur: 0.1, color: "white", freq: 1800, to: 900, q: 2, env: { a: 0.005, d: 0.04, s: 0.4, r: 0.04 }, vol: 0.35 });
    const at = 0.22 * s.pace;
    const d = 0.45 * s.pace;
    this.voice(s, {
      at, dur: d, type: "sawtooth", pitch: [[0, 620], [0.08, 760], [d, 560]], vibrato: { rate: 13, depth: 30 },
      am: { rate: 13, depth: 0.4 }, formants: "eh", env: { a: 0.02, d: 0.08, s: 0.7, r: 0.15 }, vol: 0.32,
    });
    return at + d + 0.2;
  },

  // the hyena's whoop, rising, then a short run of giggles
  hyena(s) {
    const whoops = Math.random() < 0.5 ? 1 : 2;
    let at = 0;
    for (let i = 0; i < whoops; i++) {
      const d = vary(0.6, 0.1) * s.pace;
      this.voice(s, {
        at, dur: d, type: "triangle", detune: 8, pitch: [[0, 280], [d * 0.85, vary(900)], [d, 850]],
        vibrato: { rate: 6, depth: 12 }, formants: "oo", vowelTo: "ee", env: { a: 0.08, d: 0.1, s: 0.85, r: 0.15 }, vol: 0.5,
      });
      at += d + 0.15;
    }
    const giggles = Math.round(rand(4, 7));
    for (let i = 0; i < giggles; i++) {
      const f = vary(500 + (i % 2) * 120, 0.06);
      this.voice(s, {
        at, dur: 0.09, type: "sawtooth", pitch: [[0, f], [0.09, f * 1.15]], formants: "aa",
        env: { a: 0.01, d: 0.03, s: 0.6, r: 0.03 }, vol: 0.35, drive: 0.3,
      });
      at += rand(0.11, 0.14) * s.pace;
    }
    return at + 0.2;
  },

  // a gorilla's chest beat: fast hollow pok-pok-pok, after a deep hoot
  gorilla(s) {
    this.voice(s, {
      dur: 0.45 * s.pace, type: "sawtooth", pitch: [[0, 110], [0.2, 130], [0.45, 95]], jitter: 8, formants: "oo",
      env: { a: 0.05, d: 0.1, s: 0.8, r: 0.15 }, vol: 0.4, drive: 0.3,
    });
    let at = 0.55 * s.pace;
    const beats = Math.round(rand(7, 11));
    for (let i = 0; i < beats; i++) {
      const left = i % 2 === 0;
      this.thump(s, { at, freq: vary(left ? 190 : 170, 0.05), to: 75, dur: 0.16, vol: 0.5, click: 0.12, clickFreq: 500, pan: left ? -0.3 : 0.3 });
      at += rand(0.075, 0.095) * s.pace;
    }
    return at + 0.3;
  },

  // "ooh-ooh-aah-aah": a voice whose mouth opens from "oo" to "aa" and climbs, a bit faster each time
  monkey(s) {
    let at = 0;
    const calls = Math.round(rand(4, 6));
    for (let i = 0; i < calls; i++) {
      const open = i >= calls / 2;
      const d = vary(open ? 0.17 : 0.2, 0.1) * s.pace;
      const f = (open ? 560 : 420) * (1 + i * 0.05);
      this.voice(s, {
        at, dur: d, type: "sawtooth", detune: 10, pitch: [[0, f * 0.85], [d * 0.4, f * 1.1], [d, f]],
        vibrato: { rate: 8, depth: 15 }, formants: open ? "aa" : "oo", vowelTo: open ? "ae" : "oh",
        env: { a: 0.02, d: 0.05, s: 0.75, r: 0.07 }, vol: 0.4, drive: 0.2,
      });
      at += d + rand(0.03, 0.07) * s.pace;
    }
    return at + 0.2;
  },

  // a ring-tailed lemur's wailing "mew", a little cat-like
  lemur(s) {
    let at = 0;
    const count = Math.random() < 0.6 ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const d = vary(0.45, 0.12) * s.pace;
      const f = vary(780, 0.06);
      this.voice(s, {
        at, dur: d, type: "sawtooth", pitch: [[0, f * 0.8], [d * 0.3, f * 1.15], [d, f * 0.7]],
        vibrato: { rate: 7, depth: 20 }, formants: "ee", vowelTo: "aa", env: { a: 0.05, d: 0.1, s: 0.75, r: 0.18 }, vol: 0.32,
      });
      at += d + rand(0.1, 0.2) * s.pace;
    }
    return at + 0.2;
  },

  // a fox's bark: short, high and hoarse, two or three "yaps"
  fox(s) {
    let at = 0;
    const count = Math.round(rand(2, 3));
    for (let i = 0; i < count; i++) {
      const d = vary(0.17, 0.12) * s.pace;
      const f = vary(720, 0.08);
      this.voice(s, {
        at, dur: d, type: "sawtooth", pitch: [[0, f * 1.2], [0.03, f * 1.35], [d, f * 0.7]], jitter: 40,
        fm: { ratio: 0.5, index: 0.3 }, formants: "aa", vowelTo: "oh", env: { a: 0.008, d: 0.05, s: 0.55, r: 0.08 }, vol: 0.4, drive: 0.5,
      });
      this.breath(s, { at, dur: d, color: "white", freq: 2500, q: 1.5, env: { a: 0.005, d: 0.04, s: 0.3, r: 0.05 }, vol: 0.08 });
      at += d + rand(0.25, 0.4) * s.pace;
    }
    return at;
  },

  // a bee flies past: buzzing wings (a fast-fluttering sawtooth), louder and higher as it nears
  bee(s) {
    const d = 1.4 * s.pace;
    const f = vary(230, 0.06);
    const from = pick([-1, 1]);
    const { ctx } = s;
    const t = s.t;
    // the fly-by: the buzz moves across, as a pan sweep on its own little bus
    const fly = { ...s, out: ctx.createGain() };
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(from * 0.8, t);
      panner.pan.linearRampToValueAtTime(-from * 0.8, t + d);
      fly.out.connect(panner).connect(s.out);
    } else {
      fly.out.connect(s.out);
    }
    this.voice(fly, {
      dur: d, type: "sawtooth", detune: 18, pitch: [[0, f * 0.92], [d * 0.5, f * 1.08], [d, f * 0.9]],
      vibrato: { rate: 11, depth: 9 }, am: { rate: 190, depth: 0.5, type: "triangle" }, lowpass: 2200,
      env: { a: 0.3, d: 0.3, s: 0.7, r: 0.5 }, vol: 0.28,
    });
    this.breath(fly, { dur: d, color: "pink", freq: 3000, q: 0.8, env: { a: 0.3, s: 0.6, r: 0.4 }, vol: 0.05 });
    return d + 0.1;
  },

  // a beaver's tail slap on the water: a flat smack, a splash, the drops falling back
  beaver(s) {
    this.thump(s, { freq: 160, to: 55, dur: 0.22, vol: 0.55, click: 0.4, clickFreq: 1400 });
    this.breath(s, { dur: 0.5, color: "white", type: "highpass", freq: 2500, to: 5000, q: 0.7, env: { a: 0.005, d: 0.12, s: 0.25, r: 0.3 }, vol: 0.3 });
    this.breath(s, { at: 0.02, dur: 0.35, color: "pink", freq: 900, to: 500, q: 1, env: { a: 0.01, d: 0.1, s: 0.3, r: 0.2 }, vol: 0.2 });
    const drops = Math.round(rand(6, 10));
    for (let i = 0; i < drops; i++) {
      const at = 0.18 + rand(0, 0.6) * s.pace;
      this.blip(s, { at, freq: rand(500, 1100), to: rand(1600, 2800), dur: rand(0.04, 0.07), vol: rand(0.04, 0.09), pan: rand(-0.6, 0.6) });
    }
    return 1.0;
  },

  // an octopus: bubbles rising from the deep, wobbling, and a soft water swish
  octopus(s) {
    const d = 1.3 * s.pace;
    this.breath(s, { dur: d, color: "brown", type: "lowpass", freq: 350, to: 200, env: { a: 0.2, s: 0.7, r: 0.4 }, vol: 0.25 });
    this.breath(s, { dur: d * 0.7, color: "pink", freq: 500, to: 1200, q: 3, env: { a: 0.15, s: 0.4, r: 0.3 }, vol: 0.08 });
    const bubbles = Math.round(rand(9, 14));
    for (let i = 0; i < bubbles; i++) {
      const size = rand(0.5, 1.5); // bigger bubbles: lower and longer
      this.blip(s, { at: rand(0.05, d - 0.15), freq: 380 / size, to: 1100 / size, dur: 0.05 * size + 0.03, vol: 0.17, pan: rand(-0.5, 0.5) });
    }
    return d + 0.2;
  },

  // a penguin's donkey-like bray: breathing in and out, honk after honk, rising to a long call
  penguin(s) {
    let at = 0;
    const honks = Math.round(rand(3, 5));
    for (let i = 0; i < honks; i++) {
      const last = i === honks - 1;
      const inhale = i % 2 === 1 && !last;
      const d = (last ? 0.55 : inhale ? 0.12 : 0.2) * s.pace;
      const f = inhale ? 520 : vary(340, 0.05) * (1 + i * 0.04);
      this.voice(s, {
        at, dur: d, type: "sawtooth", detune: 25, pitch: [[0, f * 0.9], [d * 0.3, f * 1.1], [d, f * (last ? 0.85 : 0.95)]],
        vibrato: { rate: last ? 16 : 22, depth: 18 }, am: { rate: 26, depth: 0.3 }, formants: inhale ? "ee" : "ae",
        env: { a: 0.02, d: 0.06, s: 0.75, r: last ? 0.2 : 0.06 }, vol: inhale ? 0.22 : 0.38, drive: 0.4,
      });
      at += d + rand(0.03, 0.06) * s.pace;
    }
    return at + 0.2;
  },
  // --- the farm -----------------------------------------------------------------------------

  // "mi-aa-ow": the mouth opens from "ee" to "aa" and closes to "oo"; now and then a purr instead
  cat(s) {
    if (Math.random() < 0.25) {
      const d = 1.4 * s.pace;
      this.voice(s, { dur: d, type: "sawtooth", pitch: [[0, 28], [d, 26]], am: { rate: 2.2, depth: 0.7 }, lowpass: 380, env: { a: 0.2, s: 0.9, r: 0.4 }, vol: 0.6, drive: 0.4 });
      this.breath(s, { dur: d, color: "brown", type: "lowpass", freq: 300, env: { a: 0.2, s: 0.8, r: 0.4 }, vol: 0.2 });
      return d + 0.1;
    }
    const d = vary(0.7, 0.12) * s.pace;
    const f = vary(560, 0.08);
    this.voice(s, {
      dur: d, type: "sawtooth", pitch: [[0, f * 0.85], [d * 0.35, f * 1.25], [d, f * 0.75]], vibrato: { rate: 6, depth: 12 },
      formants: "ee", vowelTo: "oo", env: { a: 0.06, d: 0.1, s: 0.8, r: 0.25 }, vol: 0.6,
    });
    return d + 0.2;
  },

  // "woof woof": a bark is a burst of breath and a quickly falling, rough "oh"
  dog(s) {
    let at = 0;
    const count = Math.round(rand(2, 3));
    for (let i = 0; i < count; i++) {
      const d = vary(0.18, 0.1) * s.pace;
      const f = vary(330, 0.08);
      this.voice(s, {
        at, dur: d, type: "sawtooth", detune: 15, pitch: [[0, f * 0.9], [0.03, f * 1.2], [d, f * 0.55]], jitter: 25,
        formants: "oh", env: { a: 0.008, d: 0.05, s: 0.6, r: 0.08 }, vol: 0.5, drive: 0.6,
      });
      this.breath(s, { at, dur: d * 0.7, color: "pink", freq: 900, to: 500, q: 1.2, env: { a: 0.005, d: 0.05, s: 0.3, r: 0.05 }, vol: 0.2 });
      at += d + rand(0.12, 0.22) * s.pace;
    }
    return at + 0.15;
  },

  // "oink oink": short nasal grunts, buzzing through the snout
  pig(s) {
    let at = 0;
    const count = Math.round(rand(2, 4));
    for (let i = 0; i < count; i++) {
      const d = vary(0.17, 0.15) * s.pace;
      const f = vary(190, 0.1);
      this.voice(s, {
        at, dur: d, type: "square", pitch: [[0, f * 1.2], [d, f * 0.8]], am: { rate: 45, depth: 0.7 }, jitter: 15,
        formants: [[450, 4, 1], [1300, 6, 0.5], [2600, 8, 0.2]], env: { a: 0.01, d: 0.04, s: 0.7, r: 0.06 }, vol: 0.4, drive: 0.5,
      });
      this.breath(s, { at, dur: d, color: "pink", freq: 1200, q: 2, env: { a: 0.01, s: 0.5, r: 0.05 }, vol: 0.08 });
      at += d + rand(0.06, 0.14) * s.pace;
    }
    return at + 0.15;
  },

  // a neigh: a high whinny that shakes and falls, then a snort through the nose
  horse(s) {
    const d = 1.1 * s.pace;
    const top = vary(900, 0.06);
    this.voice(s, {
      dur: d, type: "sawtooth", detune: 12, pitch: [[0, top * 0.6], [0.15, top], [d * 0.6, top * 0.75], [d, top * 0.4]],
      vibrato: { rate: 11, depth: 70 }, formants: "ee", vowelTo: "eh", env: { a: 0.05, d: 0.2, s: 0.7, r: 0.3 }, vol: 0.36, drive: 0.3,
    });
    this.breath(s, { at: d + 0.08, dur: 0.3, color: "pink", freq: 700, to: 350, q: 1.3, env: { a: 0.01, d: 0.1, s: 0.5, r: 0.12 }, vol: 0.3 });
    return d + 0.45;
  },

  // a chick's "peep peep": quick high chirps that dip and rise
  chick(s) {
    let at = 0;
    const count = Math.round(rand(3, 5));
    for (let i = 0; i < count; i++) {
      const d = vary(0.1, 0.15) * s.pace;
      const f = vary(3200, 0.06);
      this.voice(s, { at, dur: d, type: "sine", pitch: [[0, f], [d * 0.4, f * 0.85], [d, f * 1.12]], env: { a: 0.01, d: 0.03, s: 0.7, r: 0.04 }, vol: 0.2 });
      at += d + rand(0.06, 0.12) * s.pace;
    }
    return at + 0.1;
  },

  // a mouse's squeaks: tiny, very high and quick
  mouse(s) {
    let at = 0;
    const count = Math.round(rand(2, 4));
    for (let i = 0; i < count; i++) {
      const d = vary(0.07, 0.2) * s.pace;
      const f = vary(3400, 0.08);
      this.voice(s, { at, dur: d, type: "triangle", pitch: [[0, f * 0.92], [d * 0.5, f * 1.08], [d, f]], vibrato: { rate: 40, depth: 80 }, env: { a: 0.006, d: 0.02, s: 0.7, r: 0.02 }, vol: 0.16 });
      at += d + rand(0.05, 0.11) * s.pace;
    }
    return at + 0.1;
  },

  // rabbits are nearly silent: a sniff-sniff and a thump of the hind foot
  rabbit(s) {
    for (let i = 0; i < 3; i++) {
      this.breath(s, { at: i * 0.11 * s.pace, dur: 0.06, color: "white", freq: 3500, q: 1.5, env: { a: 0.01, d: 0.02, s: 0.4, r: 0.02 }, vol: 0.12 });
    }
    const thump = 0.45 * s.pace;
    this.thump(s, { at: thump, freq: 140, to: 55, dur: 0.16, vol: 0.5, click: 0.12, clickFreq: 400 });
    this.thump(s, { at: thump + 0.22, freq: 130, to: 50, dur: 0.16, vol: 0.4, click: 0.1, clickFreq: 400 });
    return thump + 0.5;
  },

  // --- the magic land -------------------------------------------------------------------------

  // a unicorn: a bright, clean whinny and a sprinkle of sparkly bells
  unicorn(s) {
    const d = 0.9 * s.pace;
    const top = vary(1100, 0.05);
    this.voice(s, {
      dur: d, type: "triangle", detune: 8, pitch: [[0, top * 0.7], [0.12, top], [d * 0.6, top * 0.8], [d, top * 0.55]],
      vibrato: { rate: 10, depth: 60 }, lowpass: 4000, env: { a: 0.04, d: 0.2, s: 0.7, r: 0.25 }, vol: 0.28,
    });
    const notes = [1568, 1976, 2349, 2637, 3136];
    for (let i = 0; i < 7; i++) {
      this.blip(s, { at: 0.15 + i * rand(0.06, 0.1), freq: pick(notes), to: pick(notes) * 1.02, dur: 0.35, vol: 0.06, pan: rand(-0.6, 0.6) });
    }
    return d + 0.45;
  },

  // a dragon: a deep, rough roar and a rushing breath of fire
  dragon(s) {
    const d = 1.4 * s.pace;
    this.voice(s, {
      dur: d, type: "sawtooth", detune: 25, pitch: [[0, 55], [d * 0.3, vary(95)], [d, 45]], jitter: 20,
      fm: { ratio: 0.5, index: 0.4 }, am: { rate: 20, depth: 0.45 }, formants: "oh", vowelTo: "aa",
      env: { a: 0.15, d: 0.3, s: 0.75, r: 0.4 }, vol: 0.55, drive: 0.8,
    });
    this.breath(s, { at: d * 0.35, dur: d * 0.8, color: "white", freq: 300, to: 2500, q: 0.7, env: { a: 0.1, s: 0.7, r: 0.4 }, vol: 0.2 });
    for (let i = 0; i < 10; i++) {
      this.breath(s, { at: d * 0.4 + rand(0, d * 0.6), dur: 0.02, color: "white", type: "highpass", freq: 3000, env: { a: 0.002, d: 0.01, s: 0.2, r: 0.005 }, vol: 0.15, pan: rand(-0.5, 0.5) });
    }
    return d + 0.3;
  },

  // --- the forest -----------------------------------------------------------------------------

  // an owl's "hoo, hoo-hoo": soft, round and low, like blowing over a bottle
  owl(s) {
    const pattern = [0, 0.55, 0.85];
    for (const [i, start] of pattern.entries()) {
      const d = (i === 0 ? 0.42 : 0.26) * s.pace;
      const f = vary(i === 0 ? 390 : 360, 0.04);
      this.voice(s, { at: start * s.pace, dur: d, type: "sine", pitch: [[0, f * 0.95], [d * 0.3, f], [d, f * 0.9]], vibrato: { rate: 5, depth: 3 }, env: { a: 0.05, d: 0.08, s: 0.8, r: 0.12 }, vol: 0.4 });
      this.breath(s, { at: start * s.pace, dur: d, color: "pink", freq: f * 2, q: 6, env: { a: 0.05, s: 0.6, r: 0.1 }, vol: 0.08 });
    }
    return 1.35 * s.pace;
  },

  // a hedgehog snuffles and huffs as it noses through the leaves
  hedgehog(s) {
    let at = 0;
    for (let i = 0; i < 8; i++) {
      const d = rand(0.05, 0.09);
      this.breath(s, { at, dur: d, color: "pink", freq: rand(1200, 2200), q: 2, env: { a: 0.01, d: 0.03, s: 0.5, r: 0.02 }, vol: 0.18 });
      at += d + rand(0.03, 0.08) * s.pace;
    }
    this.voice(s, { at, dur: 0.18, type: "sawtooth", pitch: [[0, 160], [0.18, 120]], am: { rate: 30, depth: 0.6 }, formants: "oh", env: { a: 0.02, s: 0.6, r: 0.08 }, vol: 0.25, drive: 0.4 });
    return at + 0.3;
  },

  // koalas bellow: a deep, snoring in-breath and a rumbling, belching out-breath
  koala(s) {
    let at = 0;
    for (let i = 0; i < 2; i++) {
      const inhale = 0.35 * s.pace;
      this.breath(s, { at, dur: inhale, color: "pink", freq: 700, to: 1100, q: 2, env: { a: 0.1, s: 0.7, r: 0.1 }, vol: 0.2 });
      this.voice(s, { at, dur: inhale, type: "sawtooth", pitch: [[0, 70], [inhale, 80]], am: { rate: 35, depth: 0.8 }, lowpass: 600, env: { a: 0.1, s: 0.7, r: 0.1 }, vol: 0.3, drive: 0.5 });
      at += inhale + 0.04;
      const exhale = 0.45 * s.pace;
      this.voice(s, { at, dur: exhale, type: "sawtooth", detune: 20, pitch: [[0, 60], [exhale, 48]], jitter: 12, am: { rate: 22, depth: 0.6 }, formants: "oh", env: { a: 0.05, s: 0.8, r: 0.15 }, vol: 0.45, drive: 0.7 });
      at += exhale + 0.12;
    }
    return at;
  },

  // a garden snail: a slow, wet squelch and a bubble or two
  snail(s) {
    const d = 1.0 * s.pace;
    this.breath(s, { dur: d, color: "brown", type: "lowpass", freq: 500, env: { a: 0.3, s: 0.6, r: 0.3 }, vol: 0.18 });
    this.voice(s, { dur: d, type: "sine", pitch: [[0, 140], [d * 0.5, 180], [d, 120]], am: { rate: 6, depth: 0.8 }, env: { a: 0.3, s: 0.6, r: 0.3 }, vol: 0.12 });
    for (let i = 0; i < 4; i++) this.blip(s, { at: rand(0.1, d), freq: rand(300, 500), to: rand(800, 1200), dur: 0.06, vol: 0.08 });
    return d + 0.15;
  },

  // a butterfly's wings: soft flaps of air, and a faint shimmer
  butterfly(s) {
    const flaps = Math.round(rand(7, 10));
    let at = 0;
    for (let i = 0; i < flaps; i++) {
      this.breath(s, { at, dur: 0.07, color: "pink", type: "lowpass", freq: 900, env: { a: 0.02, d: 0.03, s: 0.3, r: 0.02 }, vol: 0.6, pan: Math.sin(i) * 0.4 });
      at += rand(0.09, 0.12) * s.pace;
    }
    for (let i = 0; i < 4; i++) this.blip(s, { at: rand(0, at), freq: pick([2093, 2637, 3136]), to: 3200, dur: 0.25, vol: 0.07 });
    return at + 0.25;
  },

  // a ladybird opens its shell and buzzes off: a tiny, light hum
  ladybug(s) {
    this.breath(s, { dur: 0.05, color: "white", freq: 4000, q: 2, env: { a: 0.005, d: 0.02, s: 0.3, r: 0.02 }, vol: 0.15 });
    const d = 0.8 * s.pace;
    this.voice(s, {
      at: 0.08, dur: d, type: "sawtooth", detune: 15, pitch: [[0, 320], [d * 0.5, vary(400)], [d, 460]], vibrato: { rate: 13, depth: 8 },
      am: { rate: 150, depth: 0.5, type: "triangle" }, lowpass: 2500, env: { a: 0.1, d: 0.1, s: 0.7, r: 0.4 }, vol: 0.2,
    });
    return d + 0.2;
  },

  // --- the water ------------------------------------------------------------------------------

  // a whale's song: slow, wide glides that echo far
  whale(s) {
    const d = 2.2 * s.pace;
    const f = vary(220, 0.1);
    const shape = pick([
      [[0, f], [d * 0.4, f * 2.4], [d * 0.7, f * 1.6], [d, f * 0.9]],
      [[0, f * 1.8], [d * 0.3, f * 0.9], [d * 0.6, f * 2.2], [d, f * 1.2]],
    ]);
    this.voice(s, { dur: d, type: "sine", pitch: shape, vibrato: { rate: 4, depth: 6 }, env: { a: 0.4, d: 0.3, s: 0.8, r: 0.6 }, vol: 0.4 });
    this.voice(s, { dur: d, type: "triangle", pitch: shape.map(([t, hz]) => [t, hz * 2.01]), lowpass: 1200, env: { a: 0.5, s: 0.7, r: 0.6 }, vol: 0.12 });
    this.breath(s, { dur: d, color: "brown", type: "lowpass", freq: 200, env: { a: 0.6, s: 0.6, r: 0.6 }, vol: 0.12 });
    return d + 0.3;
  },

  // a dolphin: a quick train of clicks and a bright, squeaky whistle
  dolphin(s) {
    const clicks = Math.round(rand(10, 16));
    for (let i = 0; i < clicks; i++) {
      this.breath(s, { at: i * 0.028, dur: 0.008, color: "white", type: "bandpass", freq: 4000, q: 3, env: { a: 0.001, d: 0.004, s: 0.2, r: 0.002 }, vol: 0.4 });
    }
    const at = clicks * 0.028 + 0.1;
    const d = 0.6 * s.pace;
    const f = vary(2400, 0.08);
    this.voice(s, { at, dur: d, type: "sine", pitch: [[0, f], [d * 0.3, f * 1.6], [d * 0.6, f * 1.1], [d, f * 1.7]], vibrato: { rate: 12, depth: 60 }, env: { a: 0.03, d: 0.1, s: 0.8, r: 0.12 }, vol: 0.18 });
    return at + d + 0.2;
  },

  // a crab: its claws click and clack, and bubbles rise
  crab(s) {
    let at = 0;
    const count = Math.round(rand(5, 8));
    for (let i = 0; i < count; i++) {
      this.breath(s, { at, dur: 0.02, color: "white", freq: vary(3200, 0.15), q: 4, env: { a: 0.001, d: 0.008, s: 0.2, r: 0.006 }, vol: 0.5, pan: i % 2 ? 0.4 : -0.4 });
      this.blip(s, { at, freq: 1800, to: 900, dur: 0.02, vol: 0.06 });
      at += rand(0.07, 0.15) * s.pace;
    }
    for (let i = 0; i < 4; i++) this.blip(s, { at: at + i * 0.07, freq: rand(400, 700), to: rand(1200, 1800), dur: 0.05, vol: 0.08 });
    return at + 0.4;
  },

  // a frog's "rib-bit": a croak of fast pulses, then a second, higher one
  frog(s) {
    const count = Math.random() < 0.5 ? 1 : 2;
    let at = 0;
    for (let c = 0; c < count; c++) {
      for (const [d, f] of [[0.12, 260], [0.16, 330]]) {
        this.voice(s, {
          at, dur: d * s.pace, type: "sawtooth", pitch: [[0, vary(f, 0.05)], [d * s.pace, f * 0.9]], am: { rate: 38, depth: 0.9, type: "square" },
          formants: [[600, 4, 1], [1400, 6, 0.5]], env: { a: 0.01, d: 0.03, s: 0.8, r: 0.04 }, vol: 0.4, drive: 0.4,
        });
        at += d * s.pace + 0.06;
      }
      at += 0.25;
    }
    return at;
  },

  // a turtle is quiet: a slow hiss as it pulls into its shell, then a plop into the water
  turtle(s) {
    const d = 0.6 * s.pace;
    this.breath(s, { dur: d, color: "white", freq: 2800, to: 1800, q: 1.2, env: { a: 0.1, s: 0.6, r: 0.2 }, vol: 0.12 });
    const plop = d + 0.15;
    this.blip(s, { at: plop, freq: 220, to: 900, dur: 0.12, vol: 0.3 });
    this.breath(s, { at: plop, dur: 0.3, color: "pink", freq: 1200, to: 500, q: 1, env: { a: 0.005, d: 0.08, s: 0.3, r: 0.15 }, vol: 0.15 });
    for (let i = 0; i < 4; i++) this.blip(s, { at: plop + 0.12 + i * rand(0.05, 0.09), freq: rand(500, 900), to: rand(1500, 2200), dur: 0.05, vol: 0.06 });
    return plop + 0.5;
  },

  // a flamingo honks like a goose: nasal "honk honk"s in a little row
  flamingo(s) {
    let at = 0;
    const count = Math.round(rand(3, 4));
    for (let i = 0; i < count; i++) {
      const d = vary(0.16, 0.12) * s.pace;
      const f = vary(480, 0.06);
      this.voice(s, {
        at, dur: d, type: "square", detune: 20, pitch: [[0, f * 0.9], [d * 0.3, f * 1.05], [d, f * 0.85]], vibrato: { rate: 25, depth: 15 },
        formants: "ae", env: { a: 0.01, d: 0.04, s: 0.7, r: 0.05 }, vol: 0.32, drive: 0.4,
      });
      at += d + rand(0.06, 0.12) * s.pace;
    }
    return at + 0.15;
  },

  // --- the jungle -----------------------------------------------------------------------------

  // a parrot: a harsh squawk, then a cheeky two-note whistle
  parrot(s) {
    const d = 0.32 * s.pace;
    const f = vary(1100, 0.08);
    this.voice(s, {
      dur: d, type: "sawtooth", detune: 30, pitch: [[0, f * 0.8], [0.05, f * 1.2], [d, f * 0.9]], jitter: 120, fm: { ratio: 0.5, index: 0.5 },
      formants: "aa", env: { a: 0.01, d: 0.06, s: 0.7, r: 0.1 }, vol: 0.34, drive: 0.6,
    });
    const at = d + 0.15;
    for (const [i, note] of [vary(1700, 0.05), vary(2300, 0.05)].entries()) {
      this.voice(s, { at: at + i * 0.18, dur: 0.15, type: "sine", pitch: [[0, note * 0.95], [0.15, note * 1.02]], env: { a: 0.02, s: 0.8, r: 0.05 }, vol: 0.2 });
    }
    return at + 0.5;
  },

  // a panda cub bleats like a little goat
  panda(s) {
    let at = 0;
    const count = Math.round(rand(2, 3));
    for (let i = 0; i < count; i++) {
      const d = vary(0.3, 0.12) * s.pace;
      const f = vary(420, 0.06);
      this.voice(s, {
        at, dur: d, type: "sawtooth", pitch: [[0, f * 0.9], [d * 0.3, f * 1.1], [d, f * 0.95]], vibrato: { rate: 14, depth: 25 },
        am: { rate: 14, depth: 0.4 }, formants: "eh", env: { a: 0.03, d: 0.06, s: 0.75, r: 0.1 }, vol: 0.3,
      });
      at += d + rand(0.1, 0.18) * s.pace;
    }
    return at + 0.15;
  },

  // a sloth's soft, high "ahh-eee", slow as everything a sloth does
  sloth(s) {
    const d = 1.2 * s.pace;
    const f = vary(1300, 0.06);
    this.voice(s, {
      dur: d, type: "triangle", pitch: [[0, f * 0.8], [d * 0.4, f], [d, f * 0.7]], vibrato: { rate: 5, depth: 25 },
      lowpass: 3000, env: { a: 0.25, d: 0.2, s: 0.7, r: 0.4 }, vol: 0.3,
    });
    this.breath(s, { dur: d, color: "pink", freq: 2000, q: 2, env: { a: 0.3, s: 0.5, r: 0.4 }, vol: 0.04 });
    return d + 0.2;
  },
};
