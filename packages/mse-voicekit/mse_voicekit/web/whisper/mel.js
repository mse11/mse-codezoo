// Whisper's sound features: 80 log-mel rows for each 10 ms of 30 seconds (whisper's
// WhisperFeatureExtractor, written out). Only the frames with sound are computed: the rest of
// the 30 seconds is quiet and all its frames are alike.
export const RATE = 16000;
const N_FFT = 400;
const HOP = 160;
const FRAMES = 3000;
const BINS = N_FFT / 2 + 1;

const window = Float64Array.from({ length: N_FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT)); // periodic Hann
const cos = new Float64Array(BINS * N_FFT);
const sin = new Float64Array(BINS * N_FFT);
for (let k = 0; k < BINS; k++) {
  for (let n = 0; n < N_FFT; n++) {
    cos[k * N_FFT + n] = Math.cos((2 * Math.PI * k * n) / N_FFT);
    sin[k * N_FFT + n] = Math.sin((2 * Math.PI * k * n) / N_FFT);
  }
}

// sound: 16 kHz mono; filters: Float32Array [80][201] -> Float32Array [80][3000]
export function logMel(sound, filters, mels = 80) {
  const total = FRAMES * HOP; // 30 s
  const audio = new Float32Array(total);
  audio.set(sound.subarray(0, total));
  // a sample with reflection at the start (center=True, pad_mode="reflect"); the end is quiet anyway
  const at = (i) => (i < 0 ? audio[-i] : i < total ? audio[i] : audio[2 * total - 2 - i]);
  const loud = Math.min(FRAMES, Math.ceil((Math.min(sound.length, total) + N_FFT / 2) / HOP) + 1);
  const out = new Float32Array(mels * FRAMES).fill(-10); // log10(1e-10): a quiet frame
  const frame = new Float64Array(N_FFT);
  const power = new Float64Array(BINS);
  let top = -10;
  for (let t = 0; t < loud; t++) {
    const start = t * HOP - N_FFT / 2;
    for (let n = 0; n < N_FFT; n++) frame[n] = at(start + n) * window[n];
    for (let k = 0; k < BINS; k++) {
      let re = 0;
      let im = 0;
      for (let n = 0, o = k * N_FFT; n < N_FFT; n++) {
        re += frame[n] * cos[o + n];
        im -= frame[n] * sin[o + n];
      }
      power[k] = re * re + im * im;
    }
    for (let m = 0; m < mels; m++) {
      let s = 0;
      for (let k = 0, o = m * BINS; k < BINS; k++) s += filters[o + k] * power[k];
      const v = Math.log10(Math.max(s, 1e-10));
      out[m * FRAMES + t] = v;
      if (v > top) top = v;
    }
  }
  const floor = top - 8;
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], floor) + 4) / 4;
  return out;
}
