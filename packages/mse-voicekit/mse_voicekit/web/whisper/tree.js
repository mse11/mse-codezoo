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
// more was wrong 1 to 3 times). fit: how well it fits the sound at all: one of the allowed
// sentences is always the best, for a cough too, but then its tokens are unlikely and the next
// meaning is close. The average token's log-probability, and a part of the lead.
export function ranked(done) {
  if (!done.length) return { meaning: null, text: "", margin: 0, fit: -Infinity, top: [] };
  const list = done.map((d) => ({ ...d, value: norm(d.score, d.length) })).sort((a, b) => b.value - a.value);
  const winner = list[0];
  const next = list.find((d) => d.meaning !== winner.meaning);
  const margin = next ? (winner.value - next.value) * Math.sqrt(winner.length) : 99;
  // the best three meanings, each with how far behind the winner it is (in margin's units), to
  // see why a sentence was chosen: whether a mistake is in the sound or in the scoring
  const top = [];
  for (const d of list) {
    if (top.length === 3) break;
    if (top.some((one) => one.meaning === d.meaning)) continue;
    top.push({ text: d.text, meaning: d.meaning, behind: (winner.value - d.value) * Math.sqrt(winner.length) });
  }
  return { meaning: winner.meaning, text: winner.text, margin, fit: winner.score / winner.length + 0.3 * Math.min(margin, 8), top };
}
