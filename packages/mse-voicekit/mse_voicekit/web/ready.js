// Ready-made examples: words that are understood without anyone teaching them. They were
// spoken by a computer voice (the repository's scripts/build_voice_examples.mjs); kept are only
// the model's notes about them, not the sound, so they fit this one model.
//
// examples/<language>.json: {voice, size, words: {"krok": [frames of each recording]}}
// examples/<language>.bin:  the average frame (size × float32), then every frame of every
//                           recording in that order (size × int8 each)

// what the two files hold -> {mean, words: {"krok": [{frames, size, data}]}}, each frame at length 1
export function unpack({ size, words }, buffer) {
  const mean = Float64Array.from(new Float32Array(buffer, 0, size));
  const bytes = new Int8Array(buffer, size * 4);
  let at = 0;
  const out = {};
  for (const [word, recordings] of Object.entries(words)) {
    out[word] = recordings.map((frames) => {
      const data = new Float32Array(frames * size);
      for (let t = 0; t < frames; t++, at += size) {
        let sum = 0;
        for (let i = 0; i < size; i++) sum += bytes[at + i] ** 2;
        const length = Math.sqrt(sum) || 1;
        for (let i = 0; i < size; i++) data[t * size + i] = bytes[at + i] / length;
      }
      return { frames, size, data };
    });
  }
  if (at !== bytes.length) throw new Error("the ready-made examples don't fit their list");
  return { mean, words: out };
}

const loaded = new Map(); // language -> a promise of what unpack gives, or null

// The examples of a language; null when there are none (every word has to be taught then).
export function readyExamples(language) {
  if (!loaded.has(language)) {
    const file = (end) => fetch(new URL(`./examples/${language}.${end}`, import.meta.url));
    const work = (async () => {
      const [list, data] = await Promise.all([file("json"), file("bin")]);
      return list.ok && data.ok ? unpack(await list.json(), await data.arrayBuffer()) : null;
    })().catch((error) => {
      console.error("No ready-made examples:", error);
      loaded.delete(language); // offline just now: try again next time
      return null;
    });
    loaded.set(language, work);
  }
  return loaded.get(language);
}
