// Whisper's tokenizer (byte-level BPE, as GPT-2's), enough to turn the allowed sentences into
// tokens: the text is split into words, each word's bytes are merged by the tokenizer's rules,
// and each piece is looked up; and back, for a text said freely. Reads the tokenizer.json the model comes with.

// GPT-2's split: a word goes with the space before it
const SPLIT = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;

// every byte as a printable character, as the tokenizer's vocabulary writes them
const BYTE = (() => {
  const plain = [];
  for (let b = 33; b <= 126; b++) plain.push(b);
  for (let b = 161; b <= 172; b++) plain.push(b);
  for (let b = 174; b <= 255; b++) plain.push(b);
  const map = new Array(256);
  let extra = 0;
  for (let b = 0; b < 256; b++) map[b] = String.fromCodePoint(plain.includes(b) ? b : 256 + extra++);
  return map;
})();

// tokenizer: the parsed tokenizer.json -> {encode(text) -> token ids, decode(ids) -> text,
// special: {name: id}}
export function createTokenizer(tokenizer) {
  const { vocab, merges } = tokenizer.model;
  const rank = new Map();
  merges.forEach((merge, i) => rank.set(Array.isArray(merge) ? merge.join(" ") : merge, i));
  const special = Object.fromEntries(tokenizer.added_tokens.map((t) => [t.content, t.id]));
  const byteOf = new Map(BYTE.map((c, b) => [c, b]));
  let pieces = null; // id -> piece, made when it is first needed
  const known = new Map(); // a word's tokens, worked out once

  function word(piece) {
    if (known.has(piece)) return known.get(piece);
    let parts = [...new TextEncoder().encode(piece)].map((b) => BYTE[b]);
    while (parts.length > 1) {
      let best = -1;
      let bestRank = Infinity;
      for (let i = 0; i < parts.length - 1; i++) {
        const r = rank.get(`${parts[i]} ${parts[i + 1]}`);
        if (r !== undefined && r < bestRank) {
          bestRank = r;
          best = i;
        }
      }
      if (best < 0) break;
      const joined = parts[best] + parts[best + 1];
      const next = [];
      for (let i = 0; i < parts.length; i++) {
        if (i < parts.length - 1 && parts[i] === parts[best] && parts[i + 1] === parts[best + 1]) {
          next.push(joined);
          i++;
        } else next.push(parts[i]);
      }
      parts = next;
    }
    const ids = parts.map((p) => {
      if (!(p in vocab)) throw new Error(`the tokenizer has no piece ${JSON.stringify(p)}`);
      return vocab[p];
    });
    known.set(piece, ids);
    return ids;
  }

  return {
    special,
    // special tokens have no text and are left out
    decode(ids) {
      pieces ??= new Map(Object.entries(vocab).map(([piece, id]) => [id, piece]));
      const skip = new Set(Object.values(special));
      const bytes = ids.filter((id) => !skip.has(id)).flatMap((id) => [...(pieces.get(id) || "")].map((c) => byteOf.get(c)));
      return new TextDecoder().decode(Uint8Array.from(bytes));
    },
    encode: (text) => [...text.matchAll(SPLIT)].flatMap(([piece]) => word(piece)),
  };
}
