// Building a program with commands instead of dragging: "step", "3", "move", "2", "5".
//
// A command comes in as one word at a time, each with an id, wherever it is from: spoken
// (a plugin such as mse-voicekit) or a switch. Blocks are named by the code
// line shown beside them, and a mark in the program shows where the next block goes.
//
// Or as a whole sentence ("na riadku 2 zmeň na 4"): sentences() lists the ones that make sense
// now, each with the ids it stands for, and a plugin that hears one says those ids in a row.
//
// No page and no Blockly in here: what changes the blocks is `editor` (block-edit.js), what
// runs them is `runner` (app.js). Tests run it in Node.

import { PHRASES } from "./voice-phrases.js";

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

// What is said for each of them, in every language: voice-phrases.js, which `codezoo voice-phrases`
// exports and imports. Here it is sorted into the tables the sentences are built from.
// phrases(kind): [[what the kind's action does, as ids, the row]]; table(kind): {lang: {id: [its ways]}}
const phrases = (kind) => PHRASES.filter((one) => one.action.startsWith(`${kind} `)).map((one) => [one.action.split(" ").slice(1), one]);
const perLanguage = (make) => ({ en: make("en"), sk: make("sk") });
const table = (kind) => perLanguage((lang) => Object.fromEntries(phrases(kind).map(([ids, one]) => [ids[0], one[lang]])));
const SAID_NUMBERS = table("number");
// How each command may be said, the first one as it is shown. mse-voicekit's words.json has the
// same ids.
export const WORDS = perLanguage((lang) => ({ ...table("word")[lang], ...Object.fromEntries(NUMBERS.map((n) => [n, SAID_NUMBERS[lang][n]])) }));
// Numbers in sentences: a block's line can be more than 10. Whisper writes a number as a word or
// in digits, so both are allowed.
const LINES = 20; // blocks further down can't be named in a sentence
// a number as words, every way (and in digits, as Whisper may write it): 21 is "dvadsaťjeden"
// and "dvadsať jeden", "twenty one"
export function saidNumber(lang, n) {
  const numbers = SAID_NUMBERS[lang] || SAID_NUMBERS.en;
  if (n <= 20) return [...numbers[n], String(n)];
  const unit = n % 10;
  const tens = numbers[n - unit];
  if (!unit) return [...tens, String(n)];
  const both = (between) => tens.flatMap((ten) => numbers[unit].map((one) => ten + between + one));
  return [...(lang === "sk" ? both("") : []), ...both(" "), String(n)];
}
// the blocks a number belongs to when it is said with them: "krok tri"
const COUNTED = ["step", "repeat"];
// Whole sentences, by language: what is said -> the ids it stands for. In what is said, {line}, {to} and
// {pick} are a block's line, {numbered} one of a block with a number, {n} a number, {add} a block
// to add, {count} one that takes a number, {test} "if" or "while", {q} a question; in the ids
// "{count}" is the block said, "{n}" the number and so on. "insert" exists only here: the
// next block goes before the one on that line, so it takes its line. Forms with the same ids are
// aliases: the gallery shows them together ("pridaj / vlož [blok]").
const SENTENCES = perLanguage((lang) => phrases("say").flatMap(([ids, one]) => (ids[0] === "selectRange" ? [] : one[lang].map((form) => [form, ids]))));
// Line first, in two short sentences: "riadok 3" (or "riadky 2 až 5") picks blocks, lit up, and
// the next block goes after them; then these say what to do with them. Short sentences are heard
// surer, and a misheard line is seen before anything changes. Each: [form, ids, when] with when
// "any" (one block or several), "one", "number", "question", "text" (one block that has one);
// alt: an alias, or a variant ("aside") the gallery's map leaves out. {first} is the
// line of the first picked block, {last} of the last, {loop} "repeat", {past} a line under it.
const PICKED = perLanguage((lang) => phrases("picked").flatMap(([ids, one]) => one[lang].map((form, i) => [form, ids, one.when, ...(i || one.aside ? ["alt"] : [])])));
// several lines at once, one under the other: "riadky 2 až 5"
const RANGE = perLanguage((lang) => phrases("say").find(([ids]) => ids[0] === "selectRange")[1][lang]);
// what un-picks the picked blocks: whatever changes where the next block goes
const UNSELECTS = new Set([...Object.keys(ADDS), "goto", "insert", "delete", "else", "inside", "outside", "undo", "redo", "dropPicked"]);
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
// the other ways of saying a form of the map: "zmaž" for "vymaž"
export function aliasesOf(lang, form) {
  const row = PHRASES.find((one) => /^(say|picked) /.test(one.action) && one[lang]?.[0] === form);
  return row ? row[lang].slice(1) : [];
}
// said alone, as a sentence of one word
const ALONE = ["else", "inside", "outside", "undo", "run", "stop", "blocks"];
// The page's own buttons, only in sentences (like "insert"): the animal one step at a time, back
// to the start, its speed, the next or previous level, the Python and Console panes, a change
// taken back done again
const PAGE = perLanguage((lang) => phrases("page").flatMap(([[id], one]) => one[lang].map((form) => [form, id])));
// numbers on the buttons (numbers.js): shown, hidden, and a shown one pressed
const NUMBERED = table("numbers");
// Voice modes, like Vim's: which part of the page the sentences are for, the rest dimmed
// (commandbar.js). Two: the program (building it and running it: the blocks, the code, the
// playground, the console) and the top bar's menu. Saying a mode's name switches to it,
// and only its name, the one shown on the page. Two words: "menu" alone is so short that it was
// always taken for a noise (experiments/voice-sentences/README.md). A few sentences work in every
// mode. Not "kód": it sounds like "krok".
export const MODES = ["code", "menu"];
const MODE_NAMES = table("mode");
// the word that switches to a mode, as the hint on a dimmed part says it
export const modeWord = (lang, mode) => (MODE_NAMES[lang] || MODE_NAMES.en)[mode][0];
// taking a break from listening, and ending it: for a plugin that listens (its breaks())
const BREAKS = table("voice");
const EVERY_MODE = ["rest", "wake", "stop", "undo", "redo", "close", "mode", "showNumbers", "hideNumbers", "press", "hint", "goal", "scrollUp", "scrollDown", "scrollLeft", "scrollRight"];
// the top bar's menus, opened by name in "menu" mode ("otvor zvuky", or just "zvuky")
const MENUS = table("menu");
const OPEN = perLanguage((lang) => phrases("open")[0][1][lang]);
// while the animal walks: these still count, the blocks don't change under its feet; "znova"
// stops it and puts it back at the start, like the button
const WHILE_PLAYING = ["stop", "reset", "faster", "slower"];
// "posuň dole": [x, y]
const SCROLLS = { scrollUp: [0, -1], scrollDown: [0, 1], scrollLeft: [-1, 0], scrollRight: [1, 0] };
const PANES = { showCode: ["code", true], hideCode: ["code", false], showConsole: ["console", true], hideConsole: ["console", false] };
// The kinds of sentences, in the order the voice gallery (voice-gallery.js) shows them; a
// sentence's kind goes by its first command
export const SENTENCE_GROUPS = ["current", "select", "lines", "add", "place", "whole", "run", "around", "menus", "modes", "numbers", "scroll", "break", "help"];
const GROUP_OF = {
  select: "select", unselect: "select", selectRange: "lines", extendPicked: "lines",
  dropPicked: "select", numberPicked: "select", askPicked: "select", textPicked: "select", swapPicked: "select",
  movePicked: "select", wrapPicked: "select", copyPicked: "select",
  // the line and what to do with it in one sentence: "vymaž riadok 3", "na riadku 2 zmeň na 4"
  insert: "whole", change: "whole", move: "whole", delete: "whole", goto: "place", else: "place", inside: "place", outside: "place",
  run: "run", stop: "run", stepOnce: "run", reset: "run", faster: "run", slower: "run",
  showNumbers: "numbers", hideNumbers: "numbers", press: "numbers", close: "numbers", mode: "modes", openMenu: "menus",
  nextLevel: "around", previousLevel: "around", chooseLevel: "around", showCode: "around", hideCode: "around", showConsole: "around", hideConsole: "around",
  scrollUp: "scroll", scrollDown: "scroll", scrollLeft: "scroll", scrollRight: "scroll",
  rest: "break", wake: "break",
  undo: "help", redo: "help", blocks: "help", hint: "help", goal: "help",
};
const groupOf = (ids) => GROUP_OF[ids[0]] || "add";

// the mode each kind of sentence is for (the voice gallery's sections); null: every mode
export const GROUP_MODE = { current: "code", select: "code", lines: "code", add: "code", whole: "code", place: "code", run: "code", around: "code", menus: "menu", modes: null, numbers: null, scroll: null, break: null, help: null };

// How much a wrongly heard sentence would cost, by its first command: a voice asks before a
// "high" one unless it is very sure, and does a "low" one even when less sure. High: it changes
// or picks several blocks, or leaves the level; low: it only lets go, undoes or tells.
const RISK_HIGH = new Set(["delete", "dropPicked", "move", "movePicked", "wrapPicked", "selectRange", "extendPicked", "swapPicked", "nextLevel", "previousLevel", "rest"]);
const RISK_LOW = new Set(["undo", "redo", "unselect", "stop", "close", "hideNumbers", "mode", "hint", "goal", "blocks", ...Object.keys(SCROLLS)]);
export const riskOf = (ids) => (RISK_HIGH.has(ids[0]) ? "high" : RISK_LOW.has(ids[0]) ? "low" : "normal");

// the modes a sentence is for, by its commands
export function modesOf(ids) {
  if (EVERY_MODE.includes(ids[0])) return MODES;
  return groupOf(ids) === "menus" ? ["menu"] : ["code"];
}

// Every way of saying something in this language, whatever the program: [{group, form, same}];
// forms with the same `same` mean the same. A form
// has slots in braces, as SENTENCES; a word said alone is its own form.
export function sentenceForms(lang) {
  const forms = (SENTENCES[lang] || SENTENCES.en).map(([form, ids]) => ({ group: groupOf(ids), form, same: ids.join(" ") }));
  for (const form of RANGE[lang] || RANGE.en) forms.push({ group: "lines", form, same: "selectRange" });
  for (const [form, ids, when] of PICKED[lang] || PICKED.en) {
    if (ids[0] !== "unselect") forms.push({ group: "current", form });
    forms.push({ group: "select", form });
    if (when === "any") forms.push({ group: "lines", form });
  }
  const words = (id) => (WORDS[lang] || WORDS.en)[id] || [];
  for (const id of ALONE) for (const form of words(id)) forms.push({ group: groupOf([id]), form, same: id });
  for (const [form, id] of PAGE[lang] || PAGE.en) forms.push({ group: groupOf([id]), form, same: id });
  const numbered = NUMBERED[lang] || NUMBERED.en;
  for (const id of ["show", "press", "close", "hide"]) for (const form of numbered[id]) forms.push({ group: "numbers", form, same: id });
  for (const form of OPEN[lang] || OPEN.en) forms.push({ group: "menus", form, same: "openMenu" });
  for (const [id, said] of Object.entries(BREAKS[lang] || BREAKS.en)) for (const form of said) forms.push({ group: "break", form, same: id });
  for (const [id, names] of Object.entries(MODE_NAMES[lang] || MODE_NAMES.en)) for (const form of names) forms.push({ group: "modes", form, same: id });
  return forms;
}

// what closes an open menu or dialog, as it is shown on it (numbers.js)
export const closeWord = (lang) => (NUMBERED[lang] || NUMBERED.en).close[0];

export const wordFor = (id, lang) => ((WORDS[lang] || WORDS.en)[id] ?? (BREAKS[lang] || BREAKS.en)[id])?.[0] ?? String(id);

const isNumber = (id) => /^\d+$/.test(id);

// editor: {can(key), add(key), takesNumber(id), setNumber(id, n, {together}), setText(id, text, {together}), at(line), goAfter(id),
//          ask(id, key, {not, together}), takesQuestion(id), goElse(), goInside(id?), goOutside(), move(id, to, {inside}), remove(id), undo(), redo(), describe(id),
//          the picked blocks: pick(first, last), range(first, last): [first, last] in one row or null,
//          removeRange, moveRange(first, last, to, {inside}), replaceRange(first, last, from, to), wrap(first, last, key), duplicate(first, last): [first, last],
//          replace(id, key), takesText(id), editText(id), typing(): editText's box is open, stopTyping()}
//         the changing ones give a block id (or true), or null when it can't be done
// runner: {playing(), run(), stop(), step(), reset(), speed(by)}: speed gives false at the end of the slider
// page: {level(by): its name or null, hasLevel(by), pane(name, on), paneShown(name): true, false, or null when the
//        class doesn't have it, numbers: numbers.js (shown(), count(), show(), hide(), press(n): its name or null,
//        canClose(), close(): the open menu or dialog), hasMenu(key), openMenu(key),
//        chooseLevel(): opens the level list, false when it can't,
//        scroll(x, y): false when there is no more that way}
// onMode(mode): the voice mode changed (commandbar.js dims the rest of the page)
// breaks(): {can(), resting(), set(on)} of a plugin that can take a break from listening, or null
// cancelWriting(): the sentence that means "never mind" to a plugin that writes said texts, or null
// t: translates a text; word(id): how a command is said, for the answers
export function createCommands({ editor, runner, page = null, t, word, onMode = null, breaks = () => null, cancelWriting = () => null }) {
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
    const what = editor.describe(id);
    // aloud only the line: the actions read out in a row sound like things being done
    return { ...yes(t("Line {n}: {what}. Say what to do with it: delete, change to …, insert before …, insert after …, move after …", { n, what })), spoken: t("Line {n}: {what}", { n, what }) };
  }
  function pickRange(first, last) {
    const range = editor.range(first, last);
    if (!range || range[0] === range[1]) return no(t("Those lines aren't one under the other."));
    editor.goAfter(range[1]);
    choose(...range);
    const [from, to] = pickedLines();
    return { ...yes(t("Lines {from} to {to}. Say what to do with them: delete, move after …, wrap in repeat …, duplicate.", { from, to })), spoken: t("Lines {from} to {to}", { from, to }) };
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
    if (open?.name === "text") {
      // "zmeň text", then the text: in place of the box for typing
      const { id } = open;
      editor.stopTyping?.();
      if (!editor.setText(id, words)) {
        editor.editText(id); // still asked: another try
        return no(t("That can't be written there. Say it another way, or type it."));
      }
      open = null;
      return yes(editor.describe(id));
    }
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
        if (!editor.editText?.(aim().first)) return no(t("There is no text to change there."));
        if (!cancelWriting()) return yes(t("Type the text, then press Enter."));
        open = { name: "text", id: aim().first };
        return { ...yes(t("Say the text, or type it and press Enter. To leave it, say “{word}”.", { word: cancelWriting() })), spoken: t("Say the text.") };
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
      case "redo":
        return editor.redo?.() ? yes(t("Done again.")) : no(t("There is nothing to redo."));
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
      case "chooseLevel":
        return page?.chooseLevel?.() ? yes(t("Say the number of a level.")) : no(t("That can't be done now."));
      case "showCode":
      case "hideCode":
      case "showConsole":
      case "hideConsole": {
        const [pane, on] = PANES[id];
        const name = pane === "code" ? "Python" : t("Console");
        if (!page?.pane(pane, on)) return no(t("That can't be done now."));
        return yes(on ? t("Shown: {what}", { what: name }) : t("Hidden: {what}", { what: name }));
      }
      case "scrollUp":
      case "scrollDown":
      case "scrollLeft":
      case "scrollRight":
        return page?.scroll?.(...SCROLLS[id]) ? yes(t("Moved the view.")) : no(t("There is nothing more that way."));
      case "close":
        if (!page?.numbers?.canClose()) return no(t("Nothing is open."));
        return page.numbers.close() ? yes(t("Closed.")) : no(t("That can't be done now."));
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
        if (!page?.numbers?.count()) return no(t("There are no numbers to press."));
        open = { name: "press" };
        return yes(t("Which number?"));
      default:
        return no(t("I don't know “{word}”.", { word: id }));
    }
  }

  // "oddýchni si", or "počúvaj" during a break
  function breakSentences(lang) {
    if (!breaks()?.can()) return [];
    const id = breaks().resting() ? "wake" : "rest";
    return (BREAKS[lang] || BREAKS.en)[id].map((text) => ({ text, ids: [id], group: "break", form: text }));
  }

  const api = {
    // one word; gives {ok, text}: what happened, or why nothing did
    say(id) {
      if (open?.name === "text" && !String(id).startsWith('"')) api.stopWriting();
      if (open?.name === "mode") {
        open = null;
        return api.setMode(id) ? yes(t("Mode: {name}", { name: t(MODE_LABEL[id]) })) : no(t("That can't be done now."));
      }
      if (open?.name === "openMenu") {
        open = null;
        return page?.openMenu?.(id) ? yes(t("Opened.")) : no(t("That can't be done now."));
      }
      // a break from listening changes nothing in the program: at any time
      if (id === "rest" || id === "wake") {
        if (!breaks()?.set(id === "rest")) return no(t("That can't be done now."));
        return yes(id === "rest" ? t("I'm taking a break. Say “{word}” and I listen again.", { word: word("wake") }) : t("I'm listening again."));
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
    // "zmeň text" was said and its text is waited for: what is said next is the text
    writing: () => open?.name === "text" && editor.typing?.() !== false,
    stopWriting() {
      if (open?.name !== "text") return;
      open = null;
      editor.stopTyping?.();
    },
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
      const list = [...breakSentences(lang), ...api.everySentence(lang)].map((one) => ({ ...one, modes: modesOf(one.ids) }));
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
            if (id === "chooseLevel") return Boolean(page?.chooseLevel);
            if (id in SCROLLS) return Boolean(page?.scroll);
            if (id === "hint") return Boolean(page?.hasHint?.());
            return true;
          })
          .map(([text, id]) => ({ text, ids: [id], group: groupOf([id]), form: text }));
      if (runner.playing()) return [...said("stop").map((text) => ({ text, ids: ["stop"], group: "run", form: text })), ...pageSentences(WHILE_PLAYING)];
      // numbers on the buttons: only they, and hiding them, the fewer the surer
      const numbered = NUMBERED[lang] || NUMBERED.en;
      const numbers = page?.numbers;
      const presses = () => {
        const out = [];
        for (let n = 1; n <= numbers.count(); n++) {
          for (const form of numbered.press) {
            for (const said of saidNumber(lang, n)) out.push({ text: form.replace("{n}", said), ids: ["press", String(n)], group: "numbers", form });
          }
        }
        return out;
      };
      if (numbers?.shown()) {
        const out = numbered.hide.map((text) => ({ text, ids: ["hideNumbers"], group: "numbers", form: text }));
        if (numbers.canClose()) out.push(...numbered.close.map((text) => ({ text, ids: ["close"], group: "numbers", form: text })));
        out.push(...presses(), ...pageSentences(Object.keys(SCROLLS)));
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
        if (ids.includes("not") && !editor.can("not")) continue;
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
      for (const id of ALONE) {
        if (id === "else" && !editor.can("if_else")) continue;
        for (const text of said(id)) out.push({ text, ids: [id], group: groupOf([id]), form: text });
      }
      for (const [one, words] of Object.entries(names)) for (const text of words) out.push({ text, ids: ["mode", one], group: "modes", form: text });
      // the top bar's menus by name
      const menus = Object.entries(MENUS[lang] || MENUS.en).filter(([key]) => page?.hasMenu?.(key));
      for (const form of OPEN[lang] || OPEN.en) {
        for (const [key, words] of menus) for (const name of words) out.push({ text: form.replace("{menu}", name), ids: ["openMenu", key], group: "menus", form });
      }
      out.push(...pageSentences());
      // the small numbers (the menu mode's, or an open list's), beside everything else that can be said
      if (numbers) out.push(...presses());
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
