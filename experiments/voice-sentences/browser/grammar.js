// The Slovak test grammar (the same 977 sentences as whisper_measure.py), as token sequences
// joined from each word's tokens (tokens-sk.json): no tokenizer needed in the browser.
const NUM = ["jeden", "dva", "tri", "štyri", "päť", "šesť", "sedem", "osem", "deväť", "desať"];
const ADDS = ["krok", "vľavo", "vpravo", "zober", "opakuj"];

export function sentences() {
  const out = [];
  const num = (i) => ({ 1: ["jeden", "jedna"], 2: ["dva", "dve"] })[i] ?? [NUM[i - 1]];
  const add = (words, meaning) => out.push({ words, meaning });
  const n = [...Array(10).keys()].map((i) => i + 1);
  for (const a of ADDS) add([a], a);
  for (const a of ["krok", "opakuj"]) for (const x of n) for (const w of num(x)) add([a, w], `${a} ${x}`);
  for (const x of n) {
    for (const w of num(x)) {
      add(["vymaž", w], `delete ${x}`);
      add(["na", "riadku", w, "vymaž"], `delete ${x}`);
      for (const a of ADDS) add(["na", "riadku", w, "vlož", a], `insert ${x} ${a}`);
      for (const y of n) {
        for (const v of num(y)) {
          add(["zmeň", w, "na", v], `change ${x} ${y}`);
          add(["presuň", w, "za", v], `move ${x} ${y}`);
          add(["na", "riadku", w, "zmeň", "na", v], `change ${x} ${y}`);
          for (const a of ["krok", "opakuj"]) add(["na", "riadku", w, "zmeň", a, "na", v], `change ${x} ${y}`);
          add(["na", "riadku", w, "vlož", "krok", v], `insert ${x} krok ${y}`);
        }
      }
    }
  }
  return out;
}

// numbers also as digits, as Whisper often writes them
const DIGIT = Object.fromEntries([...NUM.map((w, i) => [w, String(i + 1)]), ["jedna", "1"], ["dve", "2"]]);

// {token: node}, a finished sentence's node has .meaning (the end token leads to it)
export function tokenTree(list, table) {
  const end = table.special["<|endoftext|>"];
  const root = new Map();
  const words = (form) => form.map((w, i) => table.words[" " + (i === 0 ? w[0].toUpperCase() + w.slice(1) : w)]);
  for (const { words: form, meaning } of list) {
    for (const variant of new Set([form.join(" "), form.map((w) => DIGIT[w] ?? w).join(" ")])) {
      const ids = [...words(variant.split(" ")).flat(), ...table.words["."], end];
      let node = root;
      for (const t of ids) {
        if (!node.has(t)) node.set(t, new Map());
        node = node.get(t);
      }
      node.meaning = meaning;
    }
  }
  return root;
}
