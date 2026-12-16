// Text to phonemes for the natural voice (tts-worker.js), for as many sentences as it takes.
//
// The vendored Piper phonemizer is a program meant to run once: every run leaves something
// behind in its fixed 16 MB of memory. One instance lasts about 100 short sentences, or 15
// very long ones, and then every sentence fails. So a new instance takes over well before
// that; with its files in memory that takes about 10 ms.

export const MOST_RUNS = 25;
export const MOST_LETTERS = 4000;

// start(print): a promise of a new instance, which prints its lines with print(line).
// Gives run(language, text): a promise of the printed lines. One run at a time.
export function createPhonemizer(start) {
  let current = null; // {module, lines, runs, letters}

  async function fresh() {
    const next = { lines: [], runs: 0, letters: 0 };
    next.module = await start((line) => next.lines.push(line));
    return next;
  }

  async function once(language, text) {
    if (current && (current.runs >= MOST_RUNS || current.letters + text.length > MOST_LETTERS)) current = null;
    current ??= await fresh();
    const mine = current;
    mine.lines.length = 0;
    mine.runs += 1;
    mine.letters += text.length;
    try {
      mine.module.callMain(["-l", language, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
    } catch (error) {
      current = null; // a broken instance stays broken
      throw error;
    }
    return [...mine.lines];
  }

  return async function run(language, text) {
    const used = current !== null;
    try {
      return await once(language, text);
    } catch (error) {
      if (!used) throw error; // a new instance failed too: it isn't the memory
      return once(language, text);
    }
  };
}
