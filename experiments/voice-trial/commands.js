// What was heard -> one command. The model writes any text it likes; the game knows only a few
// commands, so the text is compared with every sentence the game would accept, by sound, and the
// nearest one wins if it is near enough and clearly nearer than the next command.
//
// No page and no speech model in here: it runs in Node too (see README.md).

// --- the commands ------------------------------------------------------------------------
// A pattern has number slots {a} and {b}; a command may have several patterns (word forms).
export const COMMANDS = {
  en: {
    step: ["step {a}", "add step {a}"],
    turn_left: ["turn left"],
    turn_right: ["turn right"],
    // "grab" alone is heard as "proud", "track"…; the trial asks for the first wording
    grab: ["pick up", "pick it up", "take it", "collect", "grab it", "grab the fruit", "grab"],
    repeat: ["repeat {a}", "repeat {a} times"],
    goto: ["go to {a}"],
    inside: ["inside"],
    outside: ["outside"],
    move: ["move {a} after {b}"],
    change: ["change {a} to {b}"],
    delete: ["delete {a}"],
    undo: ["undo"],
    run: ["run"],
    stop: ["stop"],
    blocks: ["blocks"],
  },
  sk: {
    step: ["krok {a}", "kroky {a}", "{a} kroky", "{a} krokov", "pridaj krok {a}"],
    turn_left: ["otoč vľavo", "otoč doľava"],
    turn_right: ["otoč vpravo", "otoč doprava"],
    grab: ["zober"],
    repeat: ["opakuj {a}", "opakuj {a} krát"],
    goto: ["choď na {a}"],
    inside: ["dnu"],
    outside: ["von"],
    move: ["presuň {a} za {b}"],
    change: ["zmeň {a} na {b}"],
    delete: ["vymaž {a}"],
    undo: ["späť"],
    run: ["spusti"],
    stop: ["stoj"],
    blocks: ["bloky"],
  },
};

// 1-10, each with the other ways it may be written (homophones, word forms). The model is set
// to Polish for Slovak, so Polish number words count too.
const NUMBERS = {
  en: [["one", "won"], ["two", "to", "too"], ["three"], ["four", "for"], ["five"], ["six"], ["seven"], ["eight", "ate"], ["nine"], ["ten"]],
  sk: [
    ["jeden", "jedna", "jedno"], ["dva", "dve", "dwa"], ["tri", "trzy"], ["štyri", "cztery"], ["päť", "pięć"],
    ["šesť", "sześć"], ["sedem", "siedem"], ["osem", "osiem"], ["deväť", "dziewięć"], ["desať", "dziesięć"],
  ],
};

// What the trial asks for: every command, the pairs that sound alike, and several numbers
const ASK = [
  ["step", 3], ["step", 5], ["turn_left"], ["turn_right"], ["grab"], ["repeat", 4], ["repeat", 10], ["goto", 2],
  ["goto", 7], ["inside"], ["outside"], ["move", 2, 5], ["move", 6, 1], ["change", 2, 4], ["change", 3, 9],
  ["delete", 3], ["delete", 8], ["undo"], ["run"], ["stop"], ["blocks"], ["step", 1], ["turn_left"], ["turn_right"], ["step", 6],
];
export function prompts(lang) {
  return ASK.map(([name, a, b]) => {
    const says = COMMANDS[lang][name][0].replace("{a}", NUMBERS[lang][a - 1]?.[0]).replace("{b}", NUMBERS[lang][b - 1]?.[0]);
    return { key: keyOf(name, a, b), says };
  });
}
const keyOf = (name, a, b) => [name, a, b].filter((part) => part !== undefined).join(" ");

// --- how words sound -----------------------------------------------------------------------
const SOUNDS = {
  en: [[/[^a-z ]/g, ""], [/\bkn/g, "n"], [/\bwr/g, "r"], [/igh/g, "i"], [/ph/g, "f"], [/ck/g, "k"], [/c(?=[eiy])/g, "s"], [/c(?!h)/g, "k"], [/(.)\1/g, "$1"]],
  // Slovak words, and Slovak words as Polish would spell them, to one spelling
  sk: [
    [/dzi|dź/g, "ď"], [/ci(?=[aeiouąęó])/g, "ť"], [/si(?=[aeiouąęó])/g, "s"], [/cz|ć/g, "č"], [/sz|ś/g, "š"], [/rz|ż|ź/g, "ž"],
    [/ch/g, "h"], [/w/g, "v"], [/ł/g, "l"], [/ó/g, "u"], [/ą/g, "on"], [/ę/g, "e"], [/ä/g, "e"], [/y/g, "i"], [/q/g, "k"], [/x/g, "ks"],
    [/ď/g, "d"], [/ť/g, "t"], [/ň|ń/g, "n"], [/ľ|ĺ/g, "l"], [/ŕ/g, "r"], [/á/g, "a"], [/é/g, "e"], [/í|ý/g, "i"], [/ú|ů/g, "u"], [/ô/g, "o"],
    [/[^a-zčšž ]/g, ""], [/(.)\1/g, "$1"],
  ],
};
// the spaces go: the model may join or split words ("do lava")
const sound = (text, lang) => SOUNDS[lang].reduce((s, [from, to]) => s.replace(from, to), text.toLowerCase().normalize("NFC")).replace(/ /g, "");

// letters that are nearly the same sound cost little to swap
const VOWELS = "aeiou";
const NEAR = ["bp", "dt", "gk", "gh", "kh", "vf", "zs", "žš", "šs", "žz", "čc", "čš", "mn", "lu", "lv", "ij", "uv", "rž"];
function swap(a, b) {
  if (a === b) return 0;
  if (VOWELS.includes(a) && VOWELS.includes(b)) return 0.5;
  return NEAR.some((pair) => pair.includes(a) && pair.includes(b)) ? 0.4 : 1;
}
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + swap(a[i - 1], b[j - 1]));
    row = next;
  }
  return row[b.length];
}

// --- matching -----------------------------------------------------------------------------
// every sentence the game would accept: [{key, sound}]
const sentences = {};
function allSentences(lang) {
  if (sentences[lang]) return sentences[lang];
  const list = [];
  const ones = NUMBERS[lang].flatMap((words, i) => words.map((word) => [i + 1, word]));
  for (const [name, patterns] of Object.entries(COMMANDS[lang])) {
    for (const pattern of patterns) {
      if (!pattern.includes("{a}")) list.push({ key: name, sound: sound(pattern, lang) });
      else {
        for (const [a, first] of ones) {
          const half = pattern.replace("{a}", first);
          if (!pattern.includes("{b}")) list.push({ key: keyOf(name, a), sound: sound(half, lang) });
          else for (const [b, second] of ones) if (a !== b) list.push({ key: keyOf(name, a, b), sound: sound(half.replace("{b}", second), lang) });
        }
      }
    }
  }
  return (sentences[lang] = list);
}

export const ENOUGH = 0.6; // how alike (0-1) the best command must be to count
export const CLEARLY = 0.06; // and how much more alike than the next command

// {status: "match" | "unsure" | "none", key, score, next: {key, score}}
export function match(text, lang) {
  const words = text.replace(/\d+/g, (n) => ` ${NUMBERS[lang][n - 1]?.[0] ?? n} `);
  const heard = sound(words, lang);
  if (!heard) return { status: "none", key: null, score: 0 };
  const best = new Map(); // command -> how alike its nearest sentence is
  for (const s of allSentences(lang)) {
    const score = 1 - distance(heard, s.sound) / Math.max(heard.length, s.sound.length);
    if (score > (best.get(s.key) ?? -1)) best.set(s.key, score);
  }
  const [first, second] = [...best].map(([key, score]) => ({ key, score })).sort((x, y) => y.score - x.score);
  const status = first.score < ENOUGH ? "none" : first.score - second.score < CLEARLY ? "unsure" : "match";
  return { status, ...first, next: second };
}
