// The allowed sentences as a tree of tokens, which the decoder may only follow: Whisper is
// never asked what was said, only which allowed sentence fits the sound best.
//
// Whisper writes a sentence with a capital letter and a full stop, so each one is turned into
// that first: "zmeň 2 na 4" -> " Zmeň 2 na 4." Saying it the app's way is up to the app: numbers
// as words and as digits, other ways of saying the same thing.

// sentences: [{text, meaning}] (meaning: any string; sentences may share one)
// encode(text) -> token ids (bpe.js); end: the end-of-text token
// -> Map {token: node}; the node reached by the end token has .meaning and .text
export function tokenTree(sentences, encode, end) {
  const root = new Map();
  for (const { text, meaning } of sentences) {
    const said = text.trim().replace(/\s+/g, " ");
    if (!said) continue;
    const written = ` ${said[0].toUpperCase()}${said.slice(1)}.`;
    let node = root;
    for (const t of [...encode(written), end]) {
      if (!node.has(t)) node.set(t, new Map());
      node = node.get(t);
    }
    node.meaning = meaning;
    node.text = said;
  }
  return root;
}

// A sentence's score is the sum of its tokens' log-probabilities divided by the square root of
// its length: otherwise a short sentence wins just by having fewer tokens ("na riadku 8 vlož
// krok 1" -> "krok 1"). Measured: 76 and 74 of 80 instead of 73 and 68.
export const norm = (score, length) => score / Math.sqrt(length);

// done: [{score, length, meaning, text}] -> the best one, and how far ahead of the best with
// another meaning it is, in whole-sentence units (computer voices, 80 sentences each: 2 and
// more was wrong 1 to 3 times)
export function ranked(done) {
  if (!done.length) return { meaning: null, text: "", margin: 0 };
  const list = done.map((d) => ({ ...d, value: norm(d.score, d.length) })).sort((a, b) => b.value - a.value);
  const winner = list[0];
  const next = list.find((d) => d.meaning !== winner.meaning);
  const margin = next ? (winner.value - next.value) * Math.sqrt(winner.length) : 99;
  return { meaning: winner.meaning, text: winner.text, margin };
}
