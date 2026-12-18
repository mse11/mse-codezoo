// Building a program with commands instead of dragging: "step", "3", "move", "2", "5".
//
// A command comes in as one word at a time, each with an id, wherever it is from: typed
// (parse), spoken (a plugin such as mse-voicekit) or a switch. Blocks are named by the code
// line shown beside them, and a mark in the program shows where the next block goes.
//
// Or as a whole sentence ("na riadku 2 zmeň na 4"): sentences() lists the ones that make sense
// now, each with the ids it stands for, and a plugin that hears one says those ids in a row.
//
// No page and no Blockly in here: what changes the blocks is `editor` (block-edit.js), what
// runs them is `runner` (app.js). Tests run it in Node.

export const NUMBERS = Array.from({ length: 10 }, (_, i) => String(i + 1));
// command -> the palette entry it adds (blocks.js PALETTE)
export const ADDS = {
  step: "step", left: "turn_left", right: "turn_right", grab: "grab", repeat: "for_range", if: "if", while: "while", say: "say",
  // the animals' tricks, each only in levels with such an animal
  swing: "swing", climb: "climb", slide: "slide", hide: "hide", roar: "roar", push: "push", smash: "smash", sprint: "sprint",
  jump: "jump", drink: "drink", charge: "charge", fly: "fly", stretch: "stretch", gallop: "gallop", swim: "swim",
};
// command -> the question it puts into an "if" or a "while" (also a palette entry)
export const QUESTIONS = { blocked: "is_blocked", here: "item_here", ahead: "item_ahead", guard: "guard_ahead" };
const ACTIONS = ["else", "goto", "inside", "outside", "move", "change", "delete", "undo", "run", "stop", "blocks"];
export const COMMANDS = [...Object.keys(ADDS), ...Object.keys(QUESTIONS), "not", ...ACTIONS];

// How each command may be written, the first one as it is shown. mse-voicekit's words.json
// has the same ids.
export const WORDS = {
  en: {
    step: ["step", "steps"], left: ["left"], right: ["right"], grab: ["grab", "pick", "take"], repeat: ["repeat", "loop"],
    if: ["if"], while: ["while"], say: ["say"],
    swing: ["swing"], climb: ["climb"], slide: ["slide"], hide: ["hide"], roar: ["roar"], push: ["push"], smash: ["smash"], sprint: ["sprint"],
    jump: ["jump"], drink: ["drink"], charge: ["charge"], fly: ["fly"], stretch: ["stretch"], gallop: ["gallop"], swim: ["swim"],
    blocked: ["blocked", "wall"], here: ["here"], ahead: ["ahead"], guard: ["guard"], not: ["not"], else: ["else"],
    goto: ["go"], inside: ["inside", "in"], outside: ["outside", "out"], move: ["move"], change: ["change"],
    delete: ["delete", "remove"], undo: ["undo"], run: ["run"], stop: ["stop"], blocks: ["blocks", "help"],
    1: ["one"], 2: ["two"], 3: ["three"], 4: ["four"], 5: ["five"], 6: ["six"], 7: ["seven"], 8: ["eight"], 9: ["nine"], 10: ["ten"],
  },
  sk: {
    step: ["krok", "kroky", "krokov"], left: ["vľavo", "doľava"], right: ["vpravo", "doprava"], grab: ["chyť", "zober", "vezmi"],
    repeat: ["opakuj"], if: ["ak", "keď"], while: ["kým", "pokiaľ"], say: ["povedz"],
    swing: ["hojdaj"], climb: ["šplhaj", "lez"], slide: ["šmýkaj", "kĺž"], hide: ["schovaj"], roar: ["reví", "zareví", "rev"], push: ["potlač", "tlač"],
    smash: ["rozbi"], sprint: ["šprintuj"], jump: ["skoč"], drink: ["napi", "pi"], charge: ["zaútoč"], fly: ["leť", "poleť"],
    stretch: ["natiahni"], gallop: ["cválaj"], swim: ["plávaj"],
    blocked: ["zatarasené", "zatarasená", "prekážka", "stena"], here: ["tu"], ahead: ["vpredu"], guard: ["stráž"], not: ["nie"], else: ["inak"],
    goto: ["choď"], inside: ["dnu", "dovnútra"], outside: ["von"], move: ["presuň"], change: ["zmeň"],
    delete: ["vymaž", "zmaž"], undo: ["späť"], run: ["spusti"], stop: ["stoj", "stop"], blocks: ["bloky", "pomoc"],
    1: ["jeden", "jedna", "jedno"], 2: ["dva", "dve", "dvakrát"], 3: ["tri", "trikrát"], 4: ["štyri"], 5: ["päť"],
    6: ["šesť"], 7: ["sedem"], 8: ["osem"], 9: ["deväť"], 10: ["desať"],
  },
};
// said or written around the commands, without a meaning here: "pridaj krok", "turn left"
const FILLERS = {
  en: ["add", "turn", "to", "up", "after", "the", "a", "times", "block", "line", "it", "is", "item", "path", "there"],
  sk: ["pridaj", "otoč", "sa", "na", "za", "po", "krát", "x", "blok", "riadok", "a", "je", "niečo", "čo", "cesta"],
};
// Numbers in sentences: a block's line can be more than 10. Whisper writes a number as a word or
// in digits, so both are allowed.
const SAID_NUMBERS = {
  en: ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"],
  sk: [["jeden", "jedna", "jedno"], ["dva", "dve"], "tri", "štyri", "päť", "šesť", "sedem", "osem", "deväť", "desať", "jedenásť", "dvanásť", "trinásť", "štrnásť", "pätnásť", "šestnásť", "sedemnásť", "osemnásť", "devätnásť", "dvadsať"],
};
const LINES = SAID_NUMBERS.en.length; // blocks further down can't be named in a sentence
const TENS = {
  en: ["twenty", "thirty", "forty", "fifty", "sixty"],
  sk: ["dvadsať", "tridsať", "štyridsať", "päťdesiat", "šesťdesiat"],
};
// a number as words, every way (and in digits, as Whisper may write it): 21 is "dvadsaťjeden"
// and "dvadsať jeden", "twenty one"
export function saidNumber(lang, n) {
  const numbers = SAID_NUMBERS[lang] || SAID_NUMBERS.en;
  if (n <= numbers.length) return [...[numbers[n - 1]].flat(), String(n)];
  const tens = (TENS[lang] || TENS.en)[Math.floor(n / 10) - 2];
  const unit = n % 10;
  if (!unit) return [tens, String(n)];
  const units = [numbers[unit - 1]].flat();
  return [...(lang === "sk" ? units.map((one) => tens + one) : []), ...units.map((one) => `${tens} ${one}`), String(n)];
}
// the blocks a number belongs to when it is said with them: "krok tri"
const COUNTED = ["step", "repeat"];
// Whole sentences, by language: what is said -> the ids it stands for. In what is said, {line}, {to} and
// {pick} are a block's line, {numbered} one of a block with a number, {n} a number, {add} a block
// to add, {count} one that takes a number, {test} "if" or "while", {q} a question; in the ids
// "{count}" is the block said, "{n}" the number and so on. "insert" exists only here: the
// next block goes before the one on that line, so it takes its line.
const SENTENCES = {
  en: [
    ["{add}", ["{add}"]],
    ["{count} {n}", ["{count}", "{n}"]],
    ["{count} {n} times", ["{count}", "{n}"]],
    ["add {add}", ["{add}"]],
    ["add {count} {n}", ["{count}", "{n}"]],
    ["{test} {q}", ["{test}", "{q}"]],
    ["{test} not {q}", ["{test}", "not", "{q}"]],
    ["delete {line}", ["delete", "{line}"]],
    ["delete line {line}", ["delete", "{line}"]],
    ["on line {line} delete", ["delete", "{line}"]],
    ["change {numbered} to {n}", ["change", "{numbered}", "{n}"]],
    ["change line {numbered} to {n}", ["change", "{numbered}", "{n}"]],
    ["on line {numbered} change to {n}", ["change", "{numbered}", "{n}"]],
    ["on line {numbered} change {count} to {n}", ["change", "{numbered}", "{n}"]],
    ["move {line} after {to}", ["move", "{line}", "{to}"]],
    ["move {line} into {to}", ["move", "{line}", "inside", "{to}"]],
    ["on line {line} insert {add}", ["insert", "{line}", "{add}"]],
    ["on line {line} insert {count} {n}", ["insert", "{line}", "{count}", "{n}"]],
    ["go after {line}", ["goto", "{line}"]],
    ["line {pick}", ["select", "{pick}"]],
  ],
  sk: [
    ["{add}", ["{add}"]],
    ["{count} {n}", ["{count}", "{n}"]],
    ["{count} {n} krát", ["{count}", "{n}"]],
    ["pridaj {add}", ["{add}"]],
    ["pridaj {count} {n}", ["{count}", "{n}"]],
    ["{test} {q}", ["{test}", "{q}"]],
    ["{test} nie {q}", ["{test}", "not", "{q}"]],
    ["vymaž {line}", ["delete", "{line}"]],
    ["vymaž riadok {line}", ["delete", "{line}"]],
    ["na riadku {line} vymaž", ["delete", "{line}"]],
    ["zmeň {numbered} na {n}", ["change", "{numbered}", "{n}"]],
    ["zmeň riadok {numbered} na {n}", ["change", "{numbered}", "{n}"]],
    ["na riadku {numbered} zmeň na {n}", ["change", "{numbered}", "{n}"]],
    ["na riadku {numbered} zmeň {count} na {n}", ["change", "{numbered}", "{n}"]],
    ["presuň {line} za {to}", ["move", "{line}", "{to}"]],
    ["presuň {line} do {to}", ["move", "{line}", "inside", "{to}"]],
    ["na riadku {line} vlož {add}", ["insert", "{line}", "{add}"]],
    ["na riadku {line} vlož {count} {n}", ["insert", "{line}", "{count}", "{n}"]],
    ["choď za {line}", ["goto", "{line}"]],
    ["riadok {pick}", ["select", "{pick}"]],
  ],
};
// Line first, in two short sentences: "riadok 3" (or "riadky 2 až 5") picks blocks, lit up, and
// the next block goes after them; then these say what to do with them. Short sentences are heard
// surer, and a misheard line is seen before anything changes. Each: [form, ids, when] with when
// "any" (one block or several), "one", "number", "question", "text" (one block that has one);
// alt: another way of saying one before it (the gallery's map leaves it out). {first} is the
// line of the first picked block, {last} of the last, {loop} "repeat", {past} a line under it.
const PICKED = {
  en: [
    ["delete", ["dropPicked"], "any"],
    ["remove", ["dropPicked"], "any", "alt"],
    ["change to {n}", ["numberPicked", "{n}"], "number"],
    ["change the number to {n}", ["numberPicked", "{n}"], "number", "alt"],
    ["change the question to {q}", ["askPicked", "{q}"], "question"],
    ["change the question to not {q}", ["askPicked", "not", "{q}"], "question", "alt"],
    ["change the text", ["textPicked"], "text"],
    ["change to {add}", ["swapPicked", "{add}"], "one"],
    ["insert before {add}", ["insert", "{first}", "{add}"], "any"],
    ["insert before {count} {n}", ["insert", "{first}", "{count}", "{n}"], "any", "alt"],
    ["insert after {add}", ["goto", "{last}", "{add}"], "any"],
    ["insert after {count} {n}", ["goto", "{last}", "{count}", "{n}"], "any", "alt"],
    ["insert {add}", ["insert", "{first}", "{add}"], "any", "alt"],
    ["insert {count} {n}", ["insert", "{first}", "{count}", "{n}"], "any", "alt"],
    ["move after {to}", ["movePicked", "{to}"], "any"],
    ["move into {to}", ["movePicked", "inside", "{to}"], "any"],
    ["move after lines {pick} to {to}", ["movePicked", "rows", "{pick}", "{to}"], "any"],
    ["move into lines {pick} to {to}", ["movePicked", "inside", "rows", "{pick}", "{to}"], "any"],
    ["wrap in {loop} {n}", ["wrapPicked", "{loop}", "{n}"], "any"],
    ["wrap in {test} {q}", ["wrapPicked", "{test}", "{q}"], "any"],
    ["duplicate", ["copyPicked"], "any"],
    ["copy", ["copyPicked"], "any", "alt"],
    ["through {past}", ["extendPicked", "{past}"], "one"],
    ["cancel", ["unselect"], "any"],
  ],
  sk: [
    ["vymaž", ["dropPicked"], "any"],
    ["zmaž", ["dropPicked"], "any", "alt"],
    ["zmeň na {n}", ["numberPicked", "{n}"], "number"],
    ["zmeň číslo na {n}", ["numberPicked", "{n}"], "number", "alt"],
    ["zmeň otázku na {q}", ["askPicked", "{q}"], "question"],
    ["zmeň otázku na nie {q}", ["askPicked", "not", "{q}"], "question", "alt"],
    ["zmeň text", ["textPicked"], "text"],
    ["zmeň na {add}", ["swapPicked", "{add}"], "one"],
    ["vlož pred {add}", ["insert", "{first}", "{add}"], "any"],
    ["vlož pred {count} {n}", ["insert", "{first}", "{count}", "{n}"], "any", "alt"],
    ["vlož za {add}", ["goto", "{last}", "{add}"], "any"],
    ["vlož za {count} {n}", ["goto", "{last}", "{count}", "{n}"], "any", "alt"],
    ["vlož {add}", ["insert", "{first}", "{add}"], "any", "alt"],
    ["vlož {count} {n}", ["insert", "{first}", "{count}", "{n}"], "any", "alt"],
    ["presuň za {to}", ["movePicked", "{to}"], "any"],
    ["presuň do {to}", ["movePicked", "inside", "{to}"], "any"],
    ["presuň za riadky {pick} až {to}", ["movePicked", "rows", "{pick}", "{to}"], "any"],
    ["presuň do riadky {pick} až {to}", ["movePicked", "inside", "rows", "{pick}", "{to}"], "any"],
    ["obal do {loop} {n}", ["wrapPicked", "{loop}", "{n}"], "any"],
    ["obal do {test} {q}", ["wrapPicked", "{test}", "{q}"], "any"],
    ["zduplikuj", ["copyPicked"], "any"],
    ["skopíruj", ["copyPicked"], "any", "alt"],
    ["až {past}", ["extendPicked", "{past}"], "one"],
    ["zruš", ["unselect"], "any"],
  ],
};
// several lines at once, one under the other: "riadky 2 až 5"
const RANGE = { en: ["lines {pick} to {to}"], sk: ["riadky {pick} až {to}"] };
// what un-picks the picked blocks: whatever changes where the next block goes
const UNSELECTS = new Set([...Object.keys(ADDS), "goto", "insert", "delete", "else", "inside", "outside", "undo", "dropPicked"]);
// The language, as the voice gallery's map and its cards show it (voice-gallery.js): what is
// picked, then what is done with it. [{pick: form or null (nothing picked: the current line),
// group, actions}]; an action is a form, or ways of saying the same with another target
// ("presuň za [riadok]" or "presuň za riadky [číslo] až [riadok]"): a list of forms.
export function languageMap(lang) {
  const picked = PICKED[lang] || PICKED.en;
  const forms = SENTENCES[lang] || SENTENCES.en;
  const first = (when) => {
    const actions = new Map();
    for (const [form, ids, one, alt] of picked) {
      if (alt || !when.includes(one)) continue;
      // the same but for the target: one line ("{to}") or a row of them ("rows", "{pick}")
      const key = ids.filter((id) => !["rows", "{pick}", "{to}"].includes(id)).join(" ");
      actions.set(key, [...(actions.get(key) || []), form]);
    }
    return [...actions.values()].map((ways) => (ways.length > 1 ? ways : ways[0]));
  };
  // a block's commands; "zruš" (let go) only with several lines, as the gallery shows them
  const aside = new Set(picked.filter(([, ids]) => ids[0] === "unselect").map(([form]) => form));
  const blockCommands = first(["any", "number", "question", "text", "one"]).filter((action) => !aside.has(action));
  return [
    { pick: null, group: "current", actions: blockCommands },
    { pick: forms.find(([, ids]) => ids[0] === "select")[0], group: "select", actions: blockCommands },
    { pick: (RANGE[lang] || RANGE.en)[0], group: "lines", actions: first(["any"]) },
  ];
}
// said alone, as a sentence of one word
const ALONE = ["else", "inside", "outside", "undo", "run", "stop", "blocks"];
// The page's own buttons, only in sentences (like "insert"): the animal one step at a time, back
// to the start, its speed, the next or previous level, the Python and Console panes
const PAGE = {
  en: [
    ["step through", "stepOnce"], ["reset", "reset"], ["start again", "reset"], ["faster", "faster"], ["slower", "slower"],
    ["next level", "nextLevel"], ["previous level", "previousLevel"],
    ["show python", "showCode"], ["hide python", "hideCode"], ["show console", "showConsole"], ["hide console", "hideConsole"],
    ["play hint", "hint"], ["hint", "hint"], ["give me a hint", "hint"],
    ["play the task", "goal"], ["read the task", "goal"],
  ],
  sk: [
    ["krokuj", "stepOnce"], ["znova", "reset"], ["od začiatku", "reset"], ["rýchlejšie", "faster"], ["pomalšie", "slower"],
    ["ďalší level", "nextLevel"], ["predchádzajúci level", "previousLevel"],
    ["ukáž python", "showCode"], ["skry python", "hideCode"], ["ukáž konzolu", "showConsole"], ["skry konzolu", "hideConsole"],
    ["prehraj nápovedu", "hint"], ["prehraj radu", "hint"], ["nápoveda", "hint"], ["poraď mi", "hint"],
    ["prehraj zadanie", "goal"], ["prečítaj zadanie", "goal"], ["čo mám robiť", "goal"],
  ],
};
// numbers on the buttons (numbers.js): shown, hidden, and a shown one pressed
const NUMBERED = {
  en: { show: ["show numbers"], hide: ["hide numbers"], press: ["{n}", "press {n}", "click {n}"], close: ["close"] },
  sk: { show: ["ukáž čísla"], hide: ["skry čísla"], press: ["{n}", "stlač {n}", "klikni {n}"], close: ["zavri"] },
};
// Voice modes, like Vim's: which part of the page the sentences are for, the rest dimmed
// (commandbar.js). Two: the program (building it and running it: the blocks, the code, the
// playground, the console) and the top bar's menu. Saying a mode's name switches to it, the
// first one is shown; a few sentences work in every mode. Not "kód": it sounds like "krok".
export const MODES = ["code", "menu"];
const MODE_NAMES = {
  en: { code: ["program", "code", "blocks", "playground"], menu: ["menu"] },
  sk: { code: ["program", "bloky", "ihrisko"], menu: ["menu"] },
};
// the word that switches to a mode, as the hint on a dimmed part says it
export const modeWord = (lang, mode) => (MODE_NAMES[lang] || MODE_NAMES.en)[mode][0];
const EVERY_MODE = ["stop", "undo", "close", "mode", "showNumbers", "hideNumbers", "press", "hint", "goal"];
// the top bar's menus, opened by name in "menu" mode ("otvor zvuky", or just "zvuky")
const MENUS = {
  en: { sounds: ["sounds"], voice: ["voice commands"], stage: ["stage view"], settings: ["settings"], player: ["player"] },
  sk: { sounds: ["zvuky"], voice: ["hlasové príkazy"], stage: ["scéna"], settings: ["nastavenia"], player: ["hráč"] },
};
const OPEN = { en: ["{menu}", "open {menu}"], sk: ["{menu}", "otvor {menu}"] };
// while the animal walks: these still count, the blocks don't change under its feet; "znova"
// stops it and puts it back at the start, like the button
const WHILE_PLAYING = ["stop", "reset", "faster", "slower"];
const PANES = { showCode: ["code", true], hideCode: ["code", false], showConsole: ["console", true], hideConsole: ["console", false] };
// The kinds of sentences, in the order the voice gallery (voice-gallery.js) shows them; a
// sentence's kind goes by its first command
export const SENTENCE_GROUPS = ["current", "select", "lines", "add", "place", "whole", "run", "around", "menus", "modes", "numbers", "help"];
const GROUP_OF = {
  select: "select", unselect: "select", selectRange: "lines", extendPicked: "lines",
  dropPicked: "select", numberPicked: "select", askPicked: "select", textPicked: "select", swapPicked: "select",
  movePicked: "select", wrapPicked: "select", copyPicked: "select",
  // the line and what to do with it in one sentence: "vymaž riadok 3", "na riadku 2 zmeň na 4"
  insert: "whole", change: "whole", move: "whole", delete: "whole", goto: "place", else: "place", inside: "place", outside: "place",
  run: "run", stop: "run", stepOnce: "run", reset: "run", faster: "run", slower: "run",
  showNumbers: "numbers", hideNumbers: "numbers", press: "numbers", close: "numbers", mode: "modes", openMenu: "menus",
  nextLevel: "around", previousLevel: "around", showCode: "around", hideCode: "around", showConsole: "around", hideConsole: "around",
  undo: "help", blocks: "help", hint: "help", goal: "help",
};
const groupOf = (ids) => GROUP_OF[ids[0]] || "add";

// the mode each kind of sentence is for (the voice gallery's sections); null: every mode
export const GROUP_MODE = { current: "code", select: "code", lines: "code", add: "code", whole: "code", place: "code", run: "code", around: "code", menus: "menu", modes: null, numbers: null, help: null };

// How much a wrongly heard sentence would cost, by its first command: a voice asks before a
// "high" one unless it is very sure, and does a "low" one even when less sure. High: it changes
// or picks several blocks, or leaves the level; low: it only lets go, undoes or tells.
const RISK_HIGH = new Set(["delete", "dropPicked", "move", "movePicked", "wrapPicked", "selectRange", "extendPicked", "swapPicked", "nextLevel", "previousLevel"]);
const RISK_LOW = new Set(["undo", "unselect", "stop", "close", "hideNumbers", "mode", "hint", "goal", "blocks"]);
export const riskOf = (ids) => (RISK_HIGH.has(ids[0]) ? "high" : RISK_LOW.has(ids[0]) ? "low" : "normal");

// the modes a sentence is for, by its commands
export function modesOf(ids) {
  if (EVERY_MODE.includes(ids[0])) return MODES;
  return groupOf(ids) === "menus" ? ["menu"] : ["code"];
}

// Every way of saying something in this language, whatever the program: [{group, form}]. A form
// has slots in braces, as SENTENCES; a word said alone is its own form.
export function sentenceForms(lang) {
  const forms = (SENTENCES[lang] || SENTENCES.en).map(([form, ids]) => ({ group: groupOf(ids), form }));
  for (const form of RANGE[lang] || RANGE.en) forms.push({ group: "lines", form });
  for (const [form, ids, when] of PICKED[lang] || PICKED.en) {
    if (ids[0] !== "unselect") forms.push({ group: "current", form });
    forms.push({ group: "select", form });
    if (when === "any") forms.push({ group: "lines", form });
  }
  const words = (id) => (WORDS[lang] || WORDS.en)[id] || [];
  const modeNames = Object.values(MODE_NAMES[lang] || MODE_NAMES.en).flat();
  for (const id of ALONE) for (const form of words(id)) if (!modeNames.includes(form)) forms.push({ group: groupOf([id]), form });
  for (const [form, id] of PAGE[lang] || PAGE.en) forms.push({ group: groupOf([id]), form });
  const numbered = NUMBERED[lang] || NUMBERED.en;
  for (const form of [...numbered.show, ...numbered.press, ...numbered.close, ...numbered.hide]) forms.push({ group: "numbers", form });
  for (const form of OPEN[lang] || OPEN.en) forms.push({ group: "menus", form });
  for (const form of modeNames) forms.push({ group: "modes", form });
  return forms;
}

// small letters without accents: "Vlavo" is "vľavo" too
const plain = (word) => word.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const wordFor = (id, lang) => (WORDS[lang] || WORDS.en)[id]?.[0] ?? String(id);

// "presuň 2 za 5" -> {ids: ["move", "2", "5"], unknown: []}; a text in quotes is an id that
// starts with one: 'say "Hi"' -> ["say", '"Hi']. English words are understood in
// every language of the page, so a class can use the words of the Python it learns.
export function parse(text, lang) {
  const meaning = new Map();
  for (const code of ["en", lang]) {
    for (const word of FILLERS[code] || []) meaning.set(plain(word), null);
    for (const [id, words] of Object.entries(WORDS[code] || {})) for (const word of words) meaning.set(plain(word), id);
  }
  const ids = [];
  const unknown = [];
  for (const [, quoted, word] of text.matchAll(/["„“”]([^"„“”]+)["„“”]|([\p{L}\p{N}]+)/gu)) {
    if (quoted) {
      ids.push(`"${quoted}`);
      continue;
    }
    const number = /^(\d{1,3})(x|krát)?$/.exec(word);
    if (number) ids.push(String(Number(number[1])));
    else if (!meaning.has(plain(word))) unknown.push(word);
    else if (meaning.get(plain(word)) !== null) ids.push(meaning.get(plain(word)));
  }
  return { ids, unknown };
}

const isNumber = (id) => /^\d+$/.test(id);

// editor: {can(key), add(key), takesNumber(id), setNumber(id, n, {together}), setText(id, text, {together}), at(line), goAfter(id),
//          ask(id, key, {not, together}), takesQuestion(id), goElse(), goInside(id?), goOutside(), move(id, to, {inside}), remove(id), undo(), describe(id),
//          the picked blocks: pick(first, last), range(first, last): [first, last] in one row or null,
//          removeRange, moveRange(first, last, to, {inside}), replaceRange(first, last, from, to), wrap(first, last, key), duplicate(first, last): [first, last],
//          replace(id, key), takesText(id), editText(id)}
//         the changing ones give a block id (or true), or null when it can't be done
// runner: {playing(), run(), stop(), step(), reset(), speed(by)}: speed gives false at the end of the slider
// page: {level(by): its name or null, hasLevel(by), pane(name, on), paneShown(name): true, false, or null when the
//        class doesn't have it, numbers: numbers.js (shown(), count(), show(), hide(), press(n): its name or null,
//        canClose(), close(): the open menu or dialog), hasMenu(key), openMenu(key)}
// onMode(mode): the voice mode changed (commandbar.js dims the rest of the page)
// t: translates a text; word(id): how a command is said, for the answers
export function createCommands({ editor, runner, page = null, t, word, onMode = null }) {
  let mode = "code";
  const MODE_LABEL = { code: "Program", menu: "Menu" };
  // what the last word left open: {name, from}, a number has to come next
  let open = null;
  // (after "if" and "while", {name: "ask", from, not}: a question has to come next)
  // the block just added, which a number or a text may still change ("step" ... "3")
  let fresh = null;
  // the blocks "riadok 3" or "riadky 2 až 5" picked, lit up: {first, last} (ids, the same for
  // one block), or null
  let chosen = null;
  function choose(first, last = first) {
    chosen = first ? { first, last } : null;
    editor.pick?.(first, last);
  }
  const lineOf = (id) => {
    for (let n = 1; n <= LINES; n++) if (editor.at(n) === id) return n;
    return null;
  };
  // What the short sentences (PICKED) are about: the picked blocks, else the current line (the
  // block the mark is after, like a cursor's line): "krok 3", then "vymaž". Picked blocks gone,
  // or too far down to be said, are let go.
  function aim() {
    if (chosen) {
      if (lineOf(chosen.first) && lineOf(chosen.last) && editor.range(chosen.first, chosen.last)) return chosen;
      choose(null);
    }
    const id = editor.current?.();
    return id && lineOf(id) ? { first: id, last: id, current: true } : null;
  }
  // their lines [first, last], or null
  function pickedLines() {
    const p = aim();
    return p ? [lineOf(p.first), lineOf(p.last)] : null;
  }
  const one = () => {
    const p = aim();
    return Boolean(p) && p.first === p.last;
  };
  // what is picked, for the answers: the block, or "Riadky 2 až 5"
  function pickedName() {
    if (one()) return editor.describe(aim().first);
    const [from, to] = pickedLines() || [];
    return t("Lines {from} to {to}", { from, to });
  }
  function pickOne(id, n) {
    editor.goAfter(id);
    choose(id);
    return yes(t("Line {n}: {what}. Say what to do with it: delete, change to …, insert before …, insert after …, move after …", { n, what: editor.describe(id) }));
  }
  function pickRange(first, last) {
    const range = editor.range(first, last);
    if (!range || range[0] === range[1]) return no(t("Those lines aren't one under the other."));
    editor.goAfter(range[1]);
    choose(...range);
    const [from, to] = pickedLines();
    return yes(t("Lines {from} to {to}. Say what to do with them: delete, move after …, wrap in repeat …, duplicate.", { from, to }));
  }

  const yes = (text) => ({ ok: true, text });
  const no = (text) => ({ ok: false, text });
  const ASK = {
    ask: () => t("Which question? You can say: {words}", { words: [...questions(), "not"].map(word).join(", ") }),
    goto: () => t("After which block? Say its number."),
    delete: () => t("Which block? Say its number."),
    change: (from) => (from ? t("To which number?") : t("Which block? Say its number.")),
    move: (from) => (from ? t("After which block? Say its number.") : t("Which block? Say its number.")),
    insert: () => t("Before which block? Say its number."),
    select: () => t("Which line? Say its number."),
    selectRange: () => t("Which line? Say its number."),
  };

  const questions = () => Object.keys(QUESTIONS).filter((id) => editor.can(QUESTIONS[id]));

  // "blocked", "not" ... "blocked"
  function question(id) {
    if (open?.name !== "ask") return no(t("Say “{word}” first.", { word: word("if") }));
    if (id === "not") {
      if (!editor.can("not")) return no(t("This level has no block “{word}”.", { word: word(id) }));
      open = { ...open, not: !open.not };
      return yes(ASK.ask());
    }
    // the question stays open: the child can say another one
    if (!editor.can(QUESTIONS[id])) return no(t("This level has no block “{word}”.", { word: word(id) }));
    const { from, not, together } = open;
    open = null;
    return editor.ask(from, QUESTIONS[id], { not, together }) ? yes(editor.describe(from)) : no(t("A block can't go there."));
  }

  function text(words) {
    const id = fresh;
    const done = !open && id && editor.setText(id, words, { together: true });
    return done ? yes(editor.describe(id)) : no(t("Say a command first, like “{word}”.", { word: word("say") }));
  }

  function number(n) {
    if (open?.name === "ask") return no(ASK.ask());
    if (open?.name === "press") {
      open = null;
      const name = page?.numbers?.press(n);
      return name ? yes(t("Pressed: {what}", { what: name })) : no(t("There is no number {n}.", { n }));
    }
    if (!open) {
      if (!fresh) return no(t("Say a command first, like “{word}”.", { word: word("step") }));
      const id = fresh;
      return editor.setNumber(id, n, { together: true }) ? yes(editor.describe(id)) : no(t("There is no number to change there."));
    }
    const { name, from, inside } = open;
    if (name === "numberPicked") {
      open = null;
      const p = aim();
      return p && editor.setNumber(p.first, n) ? yes(editor.describe(p.first)) : no(t("There is no number to change there."));
    }
    if (name === "change" && from) {
      open = null;
      return editor.setNumber(from, n) ? yes(editor.describe(from)) : no(t("There is no number to change there."));
    }
    const id = editor.at(n);
    // the question stays open: the child can say another number
    if (!id) return no(t("There is no block {n}.", { n }));
    if (name === "selectRange" && !from) {
      open = { name, from: id };
      return yes(t("To which line? Say its number."));
    }
    if (name === "selectRange" || name === "extendPicked") {
      open = null;
      return pickRange(name === "selectRange" ? from : aim()?.first, id);
    }
    if (name === "movePicked" && open.rows && !open.rows.length) {
      open = { ...open, rows: [id] }; // "presuň za riadky 6 až 8": the first of them
      return yes(t("To which line? Say its number."));
    }
    if (name === "movePicked") {
      const { rows } = open;
      open = null;
      const p = aim();
      if (!p) return no(t("Pick a line first: say “line” and its number."));
      // after several lines: after the last of their row (after a loop with its inside, too);
      // into several lines: in their place, they are gone
      const row = rows ? editor.range(rows[0], id) : null;
      const to = rows ? row?.[1] : id;
      if (!to) return no(t("Those lines aren't one under the other."));
      const what = pickedName();
      if (rows && inside) {
        const [from, till] = [lineOf(row[0]), n];
        return editor.replaceRange(p.first, p.last, ...row) ? yes(t("In place of lines {from} to {to}: {what}", { from, to: till, what })) : no(t("A block can't go there."));
      }
      return editor.moveRange(p.first, p.last, to, { inside }) ? yes(t("Moved: {what}", { what })) : no(t("A block can't go there."));
    }
    if (name === "change" && editor.takesQuestion(id)) {
      open = { name: "ask", from: id, not: false, together: false };
      return yes(`${editor.describe(id)}. ${ASK.ask()}`);
    }
    if (name === "change" && !editor.takesNumber(id)) return no(t("There is no number to change there."));
    if ((name === "move" || name === "change") && !from) {
      open = { name, from: id };
      return yes(`${editor.describe(id)}. ${ASK[name](id)}`);
    }
    open = null;
    if (name === "select") return pickOne(id, n);
    if (name === "insert") return editor.goBefore(id) ? yes(t("The next block goes before: {what}", { what: editor.describe(id) })) : no(t("A block can't go there."));
    if (name === "goto") return editor.goAfter(id) ? yes(t("The next block goes after: {what}", { what: editor.describe(id) })) : no(t("A block can't go there."));
    if (name === "delete") {
      const what = editor.describe(id);
      return editor.remove(id) ? yes(t("Deleted: {what}", { what })) : no(t("A block can't go there."));
    }
    return editor.move(from, id, { inside }) ? yes(t("Moved: {what}", { what: editor.describe(from) })) : no(t("A block can't go there."));
  }

  // "zmeň na vľavo": another block in the picked one's place; "obal do opakuj": the picked
  // blocks go inside a new one
  function pickedBlock(id) {
    const { name } = open;
    open = null;
    if (!(id in ADDS)) return no(t("Which block?"));
    if (!editor.can(ADDS[id])) return no(t("This level has no block “{word}”.", { word: word(id) }));
    if (!pickedLines()) return no(t("Pick a line first: say “line” and its number."));
    const picked = aim();
    if (name === "swapPicked") {
      if (!one()) return no(t("Pick one line for that."));
      const added = editor.replace(picked.first, ADDS[id]);
      if (!added) return no(t("A block can't go there."));
      choose(added);
      return yes(t("Changed to: {what}", { what: editor.describe(added) }));
    }
    const around = editor.wrap(picked.first, picked.last, ADDS[id]);
    if (!around) return no(t("A block can't go there."));
    choose(around);
    const what = t("Inside: {what}", { what: editor.describe(around) });
    if (editor.takesQuestion(around) && questions().length) {
      open = { name: "ask", from: around, not: false, together: true };
      return yes(`${what}. ${ASK.ask()}`);
    }
    fresh = around; // "obal do opakuj" ... "3"
    return yes(what);
  }

  function command(id) {
    if (open?.name === "movePicked" && id === "inside" && !open.rows) {
      open = { ...open, inside: true };
      return yes(t("Inside which block? Say its number."));
    }
    if (open?.name === "swapPicked" || open?.name === "wrapPicked") return pickedBlock(id);
    if (open?.name === "movePicked" && id === "rows") {
      open = { ...open, rows: [] };
      return yes(t("Which line? Say its number."));
    }
    if (open && id === "inside" && open.name === "move" && open.from) {
      open = { ...open, inside: true };
      return yes(t("Inside which block? Say its number."));
    }
    if (id === "not" || id in QUESTIONS) return question(id);
    const was = pickedLines() ? { ...aim(), name: pickedName() } : null;
    if (chosen && UNSELECTS.has(id)) choose(null);
    const asked = id === "dropPicked" ? was : open;
    open = null;
    if (id !== "undo") fresh = null;
    if (id in ADDS) {
      if (!editor.can(ADDS[id])) return no(t("This level has no block “{word}”.", { word: word(id) }));
      const added = editor.add(ADDS[id]);
      if (!added) return no(t("A block can't go there."));
      const what = t("Added: {what}", { what: editor.describe(added) });
      if (editor.takesQuestion(added) && questions().length) {
        open = { name: "ask", from: added, not: false, together: true };
        return yes(`${what}. ${ASK.ask()}`);
      }
      fresh = added;
      return yes(what);
    }
    switch (id) {
      case "goto":
      case "insert":
      case "delete":
      case "change":
      case "move":
      case "select":
      case "selectRange":
        open = { name: id, from: null };
        return yes(ASK[id](null));
      case "unselect":
        choose(null);
        return yes(t("Nothing is picked now."));
      case "numberPicked":
      case "movePicked":
      case "swapPicked":
      case "wrapPicked":
      case "extendPicked":
        if (!pickedLines()) return no(t("Pick a line first: say “line” and its number."));
        open = { name: id };
        return yes(id === "numberPicked" ? t("To which number?") : id === "swapPicked" || id === "wrapPicked" ? t("Which block?") : t("Which line? Say its number."));
      case "askPicked":
        if (!pickedLines() || !editor.takesQuestion(aim().first)) return no(t("There is no question to change there."));
        open = { name: "ask", from: aim().first, not: false, together: false };
        return yes(ASK.ask());
      case "textPicked":
        if (!pickedLines()) return no(t("Pick a line first: say “line” and its number."));
        return editor.editText?.(aim().first) ? yes(t("Type the text, then press Enter.")) : no(t("There is no text to change there."));
      case "dropPicked": {
        if (!asked) return no(t("Pick a line first: say “line” and its number."));
        const { first, last, name } = asked;
        return editor.removeRange(first, last) ? yes(t("Deleted: {what}", { what: name })) : no(t("A block can't go there."));
      }
      case "copyPicked": {
        if (!pickedLines()) return no(t("Pick a line first: say “line” and its number."));
        const copy = editor.duplicate(aim().first, aim().last);
        if (!copy) return no(t("A block can't go there."));
        const what = pickedName();
        choose(...copy); // the copy is picked: "presuň za 7" moves it
        return yes(t("Copied: {what}", { what }));
      }
      case "else":
        return editor.goElse() ? yes(t("The next block goes into “{word}”.", { word: word("else") })) : no(t("There is no “{word}” to add this to.", { word: word("if") }));
      case "inside":
        return editor.goInside() ? yes(t("The next block goes inside.")) : no(t("This block has no room inside."));
      case "outside":
        return editor.goOutside() ? yes(t("The next block goes outside.")) : no(t("The mark isn't inside a block."));
      case "undo":
        fresh = null;
        if (asked) return yes(t("Never mind."));
        return editor.undo() ? yes(t("Undone.")) : no(t("There is nothing to undo."));
      case "run":
        return runner.run() ? yes(t("Running…")) : no(t("It can't run now."));
      case "stop":
        if (asked) return yes(t("Never mind."));
        return runner.stop() ? yes(t("Stopped.")) : no(t("Nothing is running."));
      case "blocks":
        return yes(t("You can say: {words}", { words: api.allowed().filter((one) => !isNumber(one)).map(word).join(", ") }));
      case "stepOnce":
        return runner.step?.() ? yes(t("One step.")) : no(t("It can't run now."));
      case "reset":
        return runner.reset?.() ? yes(t("Back to the start.")) : no(t("It is at the start already."));
      case "faster":
        return runner.speed?.(1) ? yes(t("Faster.")) : no(t("That is the fastest."));
      case "slower":
        return runner.speed?.(-1) ? yes(t("Slower.")) : no(t("That is the slowest."));
      case "nextLevel":
      case "previousLevel": {
        const name = page?.level(id === "nextLevel" ? 1 : -1);
        return name ? yes(t("Level: {name}", { name })) : no(t("There is no level there."));
      }
      case "showCode":
      case "hideCode":
      case "showConsole":
      case "hideConsole": {
        const [pane, on] = PANES[id];
        const name = pane === "code" ? "Python" : t("Console");
        if (!page?.pane(pane, on)) return no(t("That can't be done now."));
        return yes(on ? t("Shown: {what}", { what: name }) : t("Hidden: {what}", { what: name }));
      }
      case "close":
        return page?.numbers?.close() ? yes(t("Closed.")) : no(t("Nothing is open."));
      case "mode": // the mode's name comes next
        open = { name: "mode" };
        return yes("");
      case "openMenu":
        open = { name: "openMenu" };
        return yes("");
      case "hint": {
        const text = page?.hint?.();
        return text ? yes(t("Hint: {text}", { text })) : no(t("This level has no hint."));
      }
      case "goal": {
        const text = page?.readGoal?.();
        return text ? yes(t("Task: {text}", { text })) : no(t("That can't be done now."));
      }
      case "showNumbers":
        return page?.numbers?.show() ? yes(t("Say the number of a button.")) : no(t("That can't be done now."));
      case "hideNumbers":
        return page?.numbers?.hide() ? yes(t("The numbers are gone.")) : no(t("There are no numbers to hide."));
      case "press": // the number comes next
        if (!page?.numbers?.shown()) return no(t("There are no numbers to hide."));
        open = { name: "press" };
        return yes(t("Which number?"));
      default:
        return no(t("I don't know “{word}”.", { word: id }));
    }
  }

  const api = {
    // one word; gives {ok, text}: what happened, or why nothing did
    say(id) {
      if (open?.name === "mode") {
        open = null;
        return api.setMode(id) ? yes(t("Mode: {name}", { name: t(MODE_LABEL[id]) })) : no(t("That can't be done now."));
      }
      if (open?.name === "openMenu") {
        open = null;
        return page?.openMenu?.(id) ? yes(t("Opened.")) : no(t("That can't be done now."));
      }
      // while the animal walks, only "stop" counts: the blocks don't change under its feet
      if (runner.playing() && !WHILE_PLAYING.includes(id)) return no(t("Say “{word}” first.", { word: word("stop") }));
      if (String(id).startsWith('"')) return text(id.slice(1));
      return isNumber(String(id)) ? number(Number(id)) : command(id);
    },
    // the ids that make sense now: for a voice, the fewer the surer
    allowed() {
      if (runner.playing()) return ["stop"];
      if (open?.name === "ask") return [...questions(), ...(editor.can("not") ? ["not"] : []), "undo", "stop"];
      if (open) return [...NUMBERS, "undo", "stop", ...(open.name === "move" && open.from ? ["inside"] : [])];
      const adds = Object.keys(ADDS).filter((id) => editor.can(ADDS[id]));
      const actions = ACTIONS.filter((id) => id !== "else" || editor.can("if_else"));
      return [...adds, ...actions, ...(fresh && editor.takesNumber(fresh) ? NUMBERS : [])];
    },
    // Whole sentences that make sense now, in this language: [{text, ids, group, form}]. Said from the start:
    // whatever a word left open before is let go (forget()).
    mode: () => mode,
    setMode(next) {
      if (!MODES.includes(next)) return false;
      if (next !== mode) {
        mode = next;
        onMode?.(mode);
      }
      return true;
    },
    // all: every mode's, else only the ones for the mode now (and those for every mode); each
    // also says its modes
    sentences(lang, { all = false } = {}) {
      const list = api.everySentence(lang).map((one) => ({ ...one, modes: modesOf(one.ids) }));
      // the animal walking, or numbers shown: the list is short already, whatever the mode
      if (all || runner.playing() || page?.numbers?.shown()) return list;
      return list.filter((one) => one.modes.includes(mode));
    },
    everySentence(lang) {
      const forms = SENTENCES[lang] || SENTENCES.en;
      const said = (id) => (WORDS[lang] || WORDS.en)[id] || [];
      const number = (n) => ({ id: String(n), said: saidNumber(lang, n) });
      const pageSentences = (only = null) =>
        (PAGE[lang] || PAGE.en)
          .filter(([, id]) => (only ? only.includes(id) : true))
          .filter(([, id]) => {
            if (id === "nextLevel" || id === "previousLevel") return Boolean(page?.hasLevel(id === "nextLevel" ? 1 : -1));
            if (id in PANES) return page?.paneShown(PANES[id][0]) === !PANES[id][1]; // shown can hide, hidden can show
            if (id === "hint") return Boolean(page?.hasHint?.());
            return true;
          })
          .map(([text, id]) => ({ text, ids: [id], group: groupOf([id]), form: text }));
      if (runner.playing()) return [...said("stop").map((text) => ({ text, ids: ["stop"], group: "run", form: text })), ...pageSentences(WHILE_PLAYING)];
      // numbers on the buttons: only they, and hiding them, the fewer the surer
      const numbered = NUMBERED[lang] || NUMBERED.en;
      const numbers = page?.numbers;
      if (numbers?.shown()) {
        const out = numbered.hide.map((text) => ({ text, ids: ["hideNumbers"], group: "numbers", form: text }));
        if (numbers.canClose()) out.push(...numbered.close.map((text) => ({ text, ids: ["close"], group: "numbers", form: text })));
        for (let n = 1; n <= numbers.count(); n++) {
          for (const form of numbered.press) {
            for (const said of saidNumber(lang, n)) out.push({ text: form.replace("{n}", said), ids: ["press", String(n)], group: "numbers", form });
          }
        }
        return out;
      }
      const lines = [];
      for (let n = 1; n <= LINES; n++) if (editor.at(n)) lines.push(n);
      const adds = Object.keys(ADDS).filter((id) => editor.can(ADDS[id]));
      const slots = {
        add: adds.map((id) => ({ id, said: said(id) })),
        count: COUNTED.filter((id) => adds.includes(id)).map((id) => ({ id, said: said(id) })),
        test: ["if", "while"].filter((id) => adds.includes(id)).map((id) => ({ id, said: said(id) })),
        q: Object.keys(QUESTIONS).filter((id) => editor.can(QUESTIONS[id])).map((id) => ({ id, said: said(id) })),
        n: NUMBERS.map(Number).map(number),
        line: lines.map(number),
        to: lines.map(number),
        loop: ["repeat"].filter((id) => adds.includes(id)).map((id) => ({ id, said: said(id) })),
        pick: lines.map(number), // "riadok {pick}": shown as "riadok [a number]", not "riadok [a line]"
        numbered: lines.filter((n) => editor.takesNumber(editor.at(n))).map(number),
      };
      // picked blocks: what to do with them, in short
      const pickedAt = pickedLines();
      const single = one();
      const fits = (when) =>
        when === "any" || (single && (when === "one" || (when === "number" && editor.takesNumber(aim().first)) || (when === "question" && editor.takesQuestion(aim().first)) || (when === "text" && editor.takesText?.(aim().first))));
      const short = pickedAt
        ? (PICKED[lang] || PICKED.en)
            .filter(([, ids, when]) => fits(when) && (ids[0] !== "unselect" || chosen))
            .map(([form, ids]) => [form, ids.map((id) => (id === "{first}" ? String(pickedAt[0]) : id === "{last}" ? String(pickedAt[1]) : id)), !chosen ? "current" : single ? "select" : "lines"])
        : [];
      // "presuň za riadky 6 až 8": made below, for the lines one under the other only
      const rowForms = short.filter(([, ids]) => ids.includes("rows"));
      short.splice(0, short.length, ...short.filter(([, ids]) => !ids.includes("rows")));
      // "až 5" from the picked line: only to lines it makes a row with
      if (pickedAt && single) slots.past = lines.filter((n) => n > pickedAt[0] && editor.range(aim().first, editor.at(n))).map(number);
      const out = [];
      for (const [form, ids, group = groupOf(ids)] of [...forms, ...short]) {
        if (form.includes(" not ") || form.includes(" nie ")) if (!editor.can("not")) continue;
        // every way of saying it: [[words so far], {slot: id}]
        let ways = [[[], {}]];
        for (const part of form.split(" ")) {
          const slot = /^\{(\w+)\}$/.exec(part)?.[1];
          const options = slot ? slots[slot].flatMap(({ id, said: words }) => words.map((word) => [word, slot, id])) : [[part]];
          ways = ways.flatMap(([words, values]) => options.map(([word, name, id]) => [[...words, word], name ? { ...values, [name]: id } : values]));
        }
        for (const [words, values] of ways) {
          const said = ids.map((id) => id.replace(/^\{(\w+)\}$/, (all, name) => values[name]));
          // a step is one step anyway: "krok" and "krok 1" mean the same, not two close guesses
          if (said.at(-2) === "step" && said.at(-1) === "1") said.pop();
          out.push({ text: words.join(" "), ids: said, group, form });
        }
      }
      // "riadky 2 až 5" (and "presuň za riadky 6 až 8"): every two lines one under the other
      const rows = [];
      for (const a of lines) for (const b of lines) if (b > a && editor.range(editor.at(a), editor.at(b))) rows.push([a, b]);
      const ranges = [...(RANGE[lang] || RANGE.en).map((form) => [form, ["selectRange", "{pick}", "{to}"], "lines"]), ...rowForms];
      for (const [form, ids, group] of ranges) {
        for (const [a, b] of rows) {
          for (const x of saidNumber(lang, a)) {
            for (const y of saidNumber(lang, b)) out.push({ text: form.replace("{pick}", x).replace("{to}", y), ids: ids.map((id) => (id === "{pick}" ? String(a) : id === "{to}" ? String(b) : id)), group, form });
          }
        }
      }
      const names = MODE_NAMES[lang] || MODE_NAMES.en;
      const modeNames = Object.values(names).flat();
      for (const id of ALONE) {
        if (id === "else" && !editor.can("if_else")) continue;
        for (const text of said(id)) if (!modeNames.includes(text)) out.push({ text, ids: [id], group: groupOf([id]), form: text });
      }
      for (const [one, words] of Object.entries(names)) for (const text of words) out.push({ text, ids: ["mode", one], group: "modes", form: text });
      // the top bar's menus by name
      const menus = Object.entries(MENUS[lang] || MENUS.en).filter(([key]) => page?.hasMenu?.(key));
      for (const form of OPEN[lang] || OPEN.en) {
        for (const [key, words] of menus) for (const name of words) out.push({ text: form.replace("{menu}", name), ids: ["openMenu", key], group: "menus", form });
      }
      out.push(...pageSentences());
      if (numbers) out.push(...numbered.show.map((text) => ({ text, ids: ["showNumbers"], group: "numbers", form: text })));
      // an open menu or dialog closes by voice, with or without numbers
      if (numbers?.canClose()) out.push(...numbered.close.map((text) => ({ text, ids: ["close"], group: "numbers", form: text })));
      return out;
    },
    // the lines picked by "riadok 3" or "riadky 2 až 5": [first, last], or null
    selected: () => (chosen ? pickedLines() : null),
    // the current line, what the short sentences are about when nothing is picked
    current: () => {
      const p = aim();
      return p?.current ? lineOf(p.first) : null;
    },
    // what a word left open; selection: the picked block too (the blocks were changed in another
    // way, or another level opened). A new sentence keeps it: it is what the sentence is about.
    forget({ selection = false } = {}) {
      open = null;
      fresh = null;
      if (selection) choose(null);
    },
  };
  return api;
}
