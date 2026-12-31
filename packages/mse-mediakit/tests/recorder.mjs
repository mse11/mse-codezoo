// Drives the real ScreenRecorder (web/recorder.js) with a pretend browser recorder and
// clock, headless, and prints what happened as JSON for test_media_recorder.py.
// Run: node recorder.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "..", "mse_mediakit", "web");

globalThis.window = globalThis;

class Track extends EventTarget {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}
let sound = true;
let refuse = false;
let video;
let microphone = null; // the last one opened
let noMicrophone = false;
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    language: "en",
    mediaDevices: {
      async getUserMedia() {
        if (noMicrophone) throw new DOMException("no", "NotFoundError");
        microphone = new Track();
        return { getTracks: () => [microphone] };
      },
      async getDisplayMedia() {
        if (refuse) throw new DOMException("no", "NotAllowedError");
        video = new Track();
        const audio = sound ? [new Track()] : [];
        return { getVideoTracks: () => [video], getAudioTracks: () => audio, getTracks: () => [video, ...audio] };
      },
    },
  },
});
let mixed = 0; // sounds that went into the mix
let recordedStream = null;
globalThis.AudioContext = class {
  createMediaStreamDestination = () => ({ stream: { getAudioTracks: () => ["mix"] } });
  createMediaStreamSource = () => ({ connect: () => (mixed += 1) });
  close() {}
};
globalThis.MediaStream = class {
  constructor(tracks) {
    this.tracks = tracks;
  }
};
globalThis.MediaRecorder = class extends EventTarget {
  static isTypeSupported = (type) => type.startsWith("video/webm");
  state = "inactive";
  constructor(stream, options) {
    super();
    this.mimeType = options.mimeType;
    recordedStream = stream;
  }
  start(piece) {
    this.state = "recording";
    // the recorder that only warms the encoder up asks for small pieces: what it gives is thrown away
    if (piece < 1000) setTimeout(() => this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob(["thrown away"]) })));
  }
  pause() {
    this.state = "paused";
  }
  resume() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob(["film"]) }));
    this.dispatchEvent(new Event("stop"));
  }
};

const { ScreenRecorder, canRecordScreen, clock } = await import(pathToFileURL(path.join(web, "recorder.js")).href);
let time = 0;
const make = (options) => new ScreenRecorder({ prefix: "zoo", now: () => time, ...options });
const out = {};

globalThis.isSecureContext = true;
const safe = canRecordScreen();
globalThis.isSecureContext = false;
out.can = { safe, plainHttp: canRecordScreen() };

// record 2 s, pause for 5 s, record 3 s more
const recorder = make();
const statuses = [];
recorder.onChange((status) => statuses.push(status));
await recorder.start();
const hasSound = recorder.hasSound;
time += 2000;
recorder.pause();
time += 5000;
recorder.resume();
time += 3000;
recorder.stop();
time += 9000;
out.pause = {
  statuses: [...statuses], hasSound, seconds: recorder.seconds, size: recorder.video.size, name: recorder.name,
  released: video.stopped, unsaved: recorder.unsaved,
};

// saving: cancelled, a disk that fails, then saved
const saves = [];
const saving = async (picker) => {
  globalThis.showSaveFilePicker = picker;
  saves.push([await recorder.save(), recorder.unsaved]);
};
let written = 0;
await saving(async () => {
  throw new DOMException("closed", "AbortError");
});
await saving(async () => ({
  createWritable: async () => {
    throw new Error("disk full");
  },
}));
await saving(async () => ({ createWritable: async () => ({ write: async (blob) => (written = blob.size), close: async () => {} }) }));
out.saves = { saves, written };

// saying no keeps the finished video
refuse = true;
const answer = await recorder.start();
out.refused = { answer, status: recorder.status, kept: recorder.video !== null };
refuse = false;
recorder.discard();
out.discarded = { status: recorder.status, video: recorder.video };

// the browser's own "Stop sharing", here while paused, and no sound shared
sound = false;
const shared = make();
await shared.start();
shared.pause();
video.dispatchEvent(new Event("ended"));
out.stopSharing = { status: shared.status, hasSound: shared.hasSound, size: shared.video.size };

// the longest video
const long = make({ maxSeconds: 10 });
await long.start();
time += 9000;
long.checkLimit();
const before = long.status;
time += 1000;
long.checkLimit();
out.limit = { before, after: long.status, stoppedAtLimit: long.stoppedAtLimit };

// the microphone: only when asked for, mixed with the tab's sound, let go at the end
sound = true;
microphone = null;
const quiet = make();
await quiet.start();
const unasked = microphone === null && !quiet.hasVoice;
quiet.stop();
const spoken = make();
await spoken.start({ microphone: true });
const during = { hasVoice: spoken.hasVoice, mixed, last: recordedStream.tracks.at(-1) };
spoken.stop();
const released = microphone.stopped;
const other = make();
await other.start({ microphone: true });
other.stopVoice();
const switched = { off: microphone.stopped, status: other.status, inside: other.hasVoice, on: Boolean(other.voice) };
other.stop();
noMicrophone = true;
const without = make();
const started = await without.start({ microphone: true });
out.voice = { unasked, during, released, switched, without: [started, without.hasVoice, without.hasSound] };
without.stop(); // its timer would keep Node running

out.clock = [clock(0), clock(75.9), clock(900)];
console.log(JSON.stringify(out));
