// ScreenRecorder: a video of the whole page with its sounds, saved as a file on this
// computer. No look and no words of its own: menu.js has a ready menu for it.
//
// The browser asks each time what to share: a page can't record itself unasked. Nothing is
// sent anywhere: the video is in this tab's memory until it is saved or thrown away. The
// microphone is recorded only when the app asks for it: start({ microphone: true }).

const MAX_SECONDS = 15 * 60; // the video is in memory until saved: about 20-40 MB a minute
const VIDEO_BITS = 4_000_000; // text stays sharp at this rate
const PIECE_MS = 1000; // the recorder hands over a piece this often

const READY_MS = 8000; // the longest wait for the encoder

// the first one this browser can write. MP4 plays everywhere; "avc3" may change its size
// halfway (the window is made bigger), which "avc1" can't.
const TYPES = [
  "video/mp4;codecs=avc3.640033,mp4a.40.2",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
];

// Can this page be recorded here? Not on phones and tablets, and not over plain HTTP from
// another computer: browsers allow it only on a safe address (HTTPS or localhost).
export function canRecordScreen() {
  return Boolean(
    window.isSecureContext &&
      window.MediaRecorder &&
      navigator.mediaDevices?.getDisplayMedia &&
      !navigator.userAgentData?.mobile,
  );
}

export class ScreenRecorder {
  // `prefix`: what the file's name starts with. `now` gives milliseconds; tests bring their own clock
  constructor({ prefix = "recording", maxSeconds = MAX_SECONDS, now = () => performance.now() } = {}) {
    this.prefix = prefix;
    this.maxSeconds = maxSeconds;
    this.now = now;
    this.listeners = new Set();
    this.status = "idle"; // "asking" (the browser's question is open), "preparing", "recording", "paused", "ready"
    this.clear();
  }

  clear() {
    this.pieces = [];
    this.video = null; // the finished Blob
    this.name = "";
    this.saved = false;
    this.hasSound = false; // the tab's own sound
    this.hasVoice = false; // the microphone
    this.stoppedAtLimit = false;
    this.before = 0; // milliseconds recorded before the last pause
    this.since = null; // when the running part began
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(status) {
    this.status = status;
    for (const listener of this.listeners) listener(status);
  }

  get active() {
    return this.status === "recording" || this.status === "paused";
  }

  // would leaving the page now lose something?
  get unsaved() {
    return this.active || (this.status === "ready" && !this.saved);
  }

  // recorded time, pauses left out
  get seconds() {
    return (this.before + (this.since === null ? 0 : this.now() - this.since)) / 1000;
  }

  // Asks the browser, then records. False when the person said no or it can't be done.
  // `microphone`: the voice too, mixed with the tab's sound. Without one (none there, or not
  // allowed) the page is recorded all the same, and hasVoice is false.
  async start({ microphone = false } = {}) {
    if (this.status === "asking" || this.status === "preparing" || this.active) return false;
    const old = this.status;
    this.set("asking");
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        // the sound as it is: the filters are made for speech and spoil music
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        preferCurrentTab: true, // Chrome and Edge offer this tab first; others ignore it
      });
    } catch {
      this.set(old); // a finished video from before is still there
      return false;
    }
    const hasSound = stream.getAudioTracks().length > 0;
    const voice = microphone ? await openMicrophone() : null;
    let mixer = null;
    const release = () => {
      for (const track of [...stream.getTracks(), ...(voice?.getTracks() || [])]) track.stop();
      mixer?.close();
    };
    try {
      let recorded = stream;
      if (voice) {
        // a video has room for one sound: both go into it
        mixer = new AudioContext();
        mixer.resume?.();
        const both = mixer.createMediaStreamDestination();
        for (const sound of hasSound ? [stream, voice] : [voice]) mixer.createMediaStreamSource(sound).connect(both);
        recorded = new MediaStream([...stream.getVideoTracks(), ...both.stream.getAudioTracks()]);
      }
      const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      const options = { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: VIDEO_BITS };
      this.set("preparing");
      await warmUp(recorded, options);
      // "Stop sharing" was pressed before it began
      if (stream.getVideoTracks()[0]?.readyState === "ended") throw new Error("not shared any more");
      const recorder = new MediaRecorder(recorded, options);
      const pieces = [];
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data?.size) pieces.push(event.data);
      });
      // also after an error, and when the browser's own "Stop sharing" was pressed
      recorder.addEventListener("stop", () => this.finish(recorder, release));
      for (const track of stream.getVideoTracks()) track.addEventListener("ended", () => this.stop());
      recorder.start(PIECE_MS);
      this.clear();
      this.pieces = pieces;
      this.recorder = recorder;
    } catch {
      release();
      this.set(old);
      return false;
    }
    this.hasSound = hasSound;
    this.hasVoice = Boolean(voice);
    this.voice = voice;
    this.since = this.now();
    this.timer = setInterval(() => this.checkLimit(), 500);
    this.set("recording");
    return true;
  }

  checkLimit() {
    if (this.status !== "recording" || this.seconds < this.maxSeconds) return;
    this.stoppedAtLimit = true;
    this.stop();
  }

  hold() {
    this.before = this.seconds * 1000;
    this.since = null;
  }

  pause() {
    if (this.status !== "recording") return;
    this.recorder.pause();
    this.hold();
    this.set("paused");
  }

  resume() {
    if (this.status !== "paused") return;
    this.recorder.resume();
    this.since = this.now();
    this.set("recording");
  }

  // the microphone off for the rest of this video (somebody else plays now); what was said stays
  stopVoice() {
    for (const track of this.voice?.getTracks() || []) track.stop();
    this.voice = null;
    if (this.active) this.set(this.status);
  }

  stop() {
    if (this.active && this.recorder.state !== "inactive") this.recorder.stop(); // finish() comes with its "stop"
  }

  finish(recorder, release) {
    if (recorder !== this.recorder) return;
    clearInterval(this.timer);
    this.hold();
    release(); // the browser's "sharing" and microphone signs go away
    this.voice = null;
    this.recorder = null;
    const type = (recorder.mimeType || "video/webm").split(";")[0];
    this.video = new Blob(this.pieces, { type });
    this.pieces = [];
    this.name = `${this.prefix}-${stamp(new Date())}.${type === "video/mp4" ? "mp4" : "webm"}`;
    this.set(this.video.size ? "ready" : "idle");
  }

  // Where to save it: the browser's Save dialog, or its Downloads folder where a page has no
  // dialog. Gives "saved", "downloaded", "cancelled" or "failed" (the video is kept).
  async save() {
    const { video, name } = this;
    if (!video) return "failed";
    let how = "downloaded";
    if (window.showSaveFilePicker) {
      let file;
      try {
        file = await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ accept: { [video.type]: [name.slice(name.lastIndexOf("."))] } }],
        });
      } catch (error) {
        if (error.name === "AbortError") return "cancelled";
      }
      if (file) {
        try {
          const out = await file.createWritable();
          await out.write(video);
          await out.close();
          how = "saved";
        } catch {
          return "failed"; // a full disk, a folder that can't be written to
        }
      }
    }
    if (how === "downloaded") {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(video);
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000); // a big file takes a while
    }
    if (this.video === video) this.saved = true;
    return how;
  }

  discard() {
    if (this.status !== "ready") return;
    this.clear();
    this.set("idle");
  }
}

// The first recording after the page opens starts slowly: the browser's encoder takes some 3 seconds
// to begin, and the picture of that time is lost. So a first recorder runs until it gives
// something, and is thrown away; the real one after it has everything from its start.
function warmUp(stream, options) {
  return new Promise((resolve) => {
    const first = new MediaRecorder(stream, options);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => (first.state === "inactive" ? done() : first.stop()), READY_MS);
    first.addEventListener("dataavailable", (event) => {
      if (event.data?.size && first.state !== "inactive") first.stop();
    });
    first.addEventListener("stop", done);
    first.start(100);
  });
}

// Null without a microphone, or when it isn't allowed. The browser takes the loudspeakers' sound
// out of it, so the game isn't in the video twice.
async function openMicrophone() {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    return null;
  }
}

function stamp(date) {
  const two = (n) => String(n).padStart(2, "0");
  return [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(two)
    .join("-");
}

export function clock(seconds) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
