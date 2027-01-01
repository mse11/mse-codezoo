// Building with commands (web/commands.js) without a page: a small pretend editor keeps the
// program as nested lists. Prints JSON for tests/test_commands.py.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mse_codezoo", "web");
const { ADDS, QUESTIONS, COMMANDS, NUMBERS, WORDS, SENTENCE_GROUPS, createCommands, languageMap, modesOf, riskOf, saidNumber, sentenceForms } = await import(pathToFileURL(path.join(web, "commands.js")).href);

// blocks in a row, each with a line number; a loop is only marked, not nested
function pretend(keys = ["step", "turn_left", "grab", "for_range"], { cancel = null } = {}) {
  const log = [];
  const rows = [];
  const gone = []; // taken back, for redo
  let count = 0;
  let cur = null; // the current line: the block added or gone after last
  const block = (id) => rows.find((row) => row.id === id);
  const editor = {
    can: (key) => keys.includes(key),
    add(key) {
      const row = { id: `b${++count}`, key, n: key === "step" ? 1 : key === "for_range" ? 3 : null };
      if (key === "if" || key === "while") row.question = "?";
      if (key === "say") row.text = "Yum!";
      rows.push(row);
      cur = row.id;
      return row.id;
    },
    current: () => (block(cur) ? cur : (rows.at(-1)?.id ?? null)),
    takesNumber: (id) => block(id).n !== null,
    setNumber(id, n, { together = false } = {}) {
      if (block(id).n === null) return false;
      block(id).n = n;
      log.push(together ? "same step" : "own step");
      return true;
    },
    setText(id, text) {
      if (!("text" in block(id))) return false;
      block(id).text = text;
      return true;
    },
    takesQuestion: (id) => "question" in block(id),
    ask(id, key, { not, together }) {
      block(id).question = `${not ? "not " : ""}${key}`;
      log.push(together ? "same step" : "own step");
      return true;
    },
    goElse: () => rows.some((row) => row.key === "if"),
    at: (line) => rows[line - 1]?.id ?? null,
    goAfter: (id) => Boolean(log.push(`after ${id}`), (cur = id)),
    goBefore: (id) => Boolean(log.push(`before ${id}`)),
    pick: (first, last = first) => log.push(first === last ? `pick ${first}` : `pick ${first}-${last}`),
    // a row is every block from one to another; "b9" is out of the row (in another stack)
    range: (first, last) => {
      const [i, j] = [rows.indexOf(block(first)), rows.indexOf(block(last))];
      return i >= 0 && j >= i && !rows.slice(i, j + 1).some((row) => row.apart) ? [first, last] : null;
    },
    removeRange: (first, last) => Boolean(rows.splice(rows.indexOf(block(first)), rows.indexOf(block(last)) - rows.indexOf(block(first)) + 1)),
    moveRange: (first, last, to, { inside = false } = {}) => Boolean(log.push(`${first}-${last} ${inside ? "into" : "after"} ${to}`)),
    replaceRange(first, last, from, to) {
      const take = (a, b) => rows.splice(rows.indexOf(block(a)), rows.indexOf(block(b)) - rows.indexOf(block(a)) + 1);
      if ([first, last].some((id) => rows.indexOf(block(id)) >= rows.indexOf(block(from)) && rows.indexOf(block(id)) <= rows.indexOf(block(to)))) return false;
      const moved = take(first, last);
      const at = rows.indexOf(block(from));
      take(from, to);
      rows.splice(at, 0, ...moved);
      return true;
    },
    wrap(first, last, key) {
      const i = rows.indexOf(block(first));
      const inner = rows.splice(i, rows.indexOf(block(last)) - i + 1);
      const row = { id: `b${++count}`, key, n: key === "for_range" ? 3 : null, inner: inner.map((one) => one.key) };
      if (key === "if" || key === "while") row.question = "?";
      rows.splice(i, 0, row);
      return row.id;
    },
    duplicate(first, last) {
      const i = rows.indexOf(block(first));
      const j = rows.indexOf(block(last));
      const copies = rows.slice(i, j + 1).map((row) => ({ ...row, id: `b${++count}` }));
      rows.splice(j + 1, 0, ...copies);
      return [copies[0].id, copies.at(-1).id];
    },
    replace(id, key) {
      const old = block(id);
      const row = { id: `b${++count}`, key, n: key === "step" || key === "for_range" ? (old.n ?? (key === "step" ? 1 : 3)) : null };
      rows.splice(rows.indexOf(old), 1, row);
      return row.id;
    },
    takesText: (id) => "text" in block(id),
    editText: (id) => Boolean(log.push(`type ${id}`)),
    goInside: () => Boolean(log.push("inside")),
    goOutside: () => false,
    move: (id, to, { inside = false } = {}) => Boolean(log.push(`${id} ${inside ? "into" : "after"} ${to}`)),
    remove: (id) => Boolean(rows.splice(rows.indexOf(block(id)), 1)),
    undo: () => Boolean(rows.length && gone.push(rows.pop())),
    redo: () => Boolean(gone.length && rows.push(gone.pop())),
    describe: (id) => [block(id).key, block(id).n, block(id).question, block(id).text, block(id).inner && `[${block(id).inner.join(", ")}]`].filter((part) => part != null).join(" "),
  };
  let playing = false;
  const runner = { playing: () => playing, run: () => (playing = true), stop: () => { const was = playing; playing = false; return was; } };
  const t = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const commands = createCommands({ editor, runner, t, word: (id) => id, cancelWriting: () => cancel });
  const say = (...ids) => ids.map((id) => commands.say(id)).at(-1);
  return { commands, say, log, program: () => rows.map((row) => editor.describe(row.id)) };
}

const { chaptersOf } = await import(pathToFileURL(path.join(web, "listpicker.js")).href);
const out = { ids: [...COMMANDS, ...NUMBERS], adds: { ...ADDS, ...QUESTIONS, not: "not", else: "if_else" }, words: WORDS };
out.map = languageMap("sk");
out.risk = Object.fromEntries(
  [["dropPicked"], ["delete", "2"], ["selectRange", "2", "5"], ["movePicked", "3"], ["wrapPicked", "repeat", "3"], ["nextLevel"], ["step", "3"], ["select", "2"], ["insert", "1", "left"], ["undo"], ["unselect"], ["stop"], ["mode", "menu"]].map((ids) => [ids.join(" "), riskOf(ids)]),
);
{
  const { say, program, log, commands } = pretend();
  say("step", "3", "left", "repeat", "4", "grab");
  out.built = program();
  out.number = say("7"); // "grab" takes none
  out.move = [say("move").text, say("1").ok, say("3").ok];
  out.moveInside = [say("move", "1", "inside").ok, say("3").ok];
  out.change = [say("change", "1", "9").text, say("change", "2").text];
  out.log = log;
  out.missing = [say("delete", "8"), say("2")]; // the question stays open: another number will do
  out.deleted = program();
  out.level = say("right"); // not in this level
  out.unknown = say("jump");
  {
    // "zmeň text", then the text itself, with a plugin that writes it down
    const { commands: writer, program: now, say: tell } = pretend(["step", "say"], { cancel: "zruš písanie" });
    tell("say");
    const steps = [writer.writing(), tell("textPicked").text, writer.writing(), tell('"Ako sa máš?').text, now(), writer.writing()];
    tell("textPicked");
    writer.stopWriting();
    steps.push(writer.writing());
    tell("textPicked", "step"); // a command instead: the text is let go
    out.chapters = chaptersOf(["m01-l02", "m01-l01", "m01-l02", "m02-l04b", "cub-loops-l01", ""].map((value) => ({ value }))).map(({ key, options }) => [key, options.map((one) => one.value)]);
    out.writing = [...steps, writer.writing(), now()];
    const none = pretend(["say"]);
    none.say("say");
    out.typing = [none.say("textPicked").text, none.commands.writing()];
  }
  out.nevermind = [say("delete", "undo").text, program().length];
  {
    const { say: tell, program: now } = pretend();
    tell("step", "3", "left");
    out.redo = [tell("redo").text, tell("undo").text, now(), tell("redo").text, now(), tell("redo").ok];
  }
  out.allowed = { start: commands.allowed(), open: (say("delete"), commands.allowed()), fresh: (say("step"), commands.allowed()) };
  say("run");
  out.playing = { allowed: commands.allowed(), step: say("step").ok, stop: say("stop").ok, again: say("stop").ok };
}
{
  const level = ["step", "if", "while", "is_blocked", "item_here", "not", "if_else", "say", "jump"];
  const { say, program, log, commands } = pretend(level);
  out.question = { else: say("else").ok, early: say("blocked").ok, asked: say("if").text, allowed: commands.allowed(), number: say("3").ok, missing: say("ahead").ok };
  say("not", "blocked", "jump", "while", "here", "say", '"Hi');
  out.questions = program();
  // a block instead of an answer: the question is dropped, the new command counts
  out.question.skipped = [say("if", "step").ok, program().at(-2)];
  out.question.changed = [say("change", "1", "here").text, log.at(-1)];
  out.question.elseAfter = say("else").ok;
  out.question.text = [say("step", '"Hi').ok, commands.allowed().includes("guard")];
}
{
  // whole sentences: the ones that make sense now, and what each stands for
  const { say, log, commands } = pretend(["step", "turn_left", "for_range", "if", "while", "is_blocked", "not"]);
  say("step", "left", "repeat");
  const meaning = (lang, texts) => {
    const all = commands.sentences(lang);
    return texts.map((text) => all.find((one) => one.text === text)?.ids ?? null);
  };
  out.sentences = {
    sk: meaning("sk", [
      "na riadku 3 zmeň na 4", "na riadku tri zmeň opakuj na štyri", "zmeň 1 na desať", "na riadku 2 zmeň na 4",
      "presuň jedna za 3", "presuň 1 do 3", "na riadku 1 vlož vľavo", "na riadku 2 vlož krok päť", "vymaž dva",
      "na riadku 4 vymaž", "krok 3", "opakuj 5 krát", "ak nie zatarasené", "kým zatarasené", "späť", "inak", "vľavo", "pridaj krok", "pridaj opakuj štyri",
    ]),
    en: meaning("en", ["on line 3 change repeat to four", "move 1 into 3", "on line 1 insert left", "delete line 2", "if not blocked"]),
    count: commands.sentences("sk").length,
    unique: new Set(commands.sentences("sk").map((one) => one.text)).size,
  };
  const adding = (words, said) => said.flatMap((block) => ["", ...words].map((word) => `${word} ${block}`.trim()));
  out.sentences.aliases = {
    sk: meaning("sk", adding(["pridaj", "pridaj blok", "vlož", "vlož blok"], ["krok", "krok 3"])),
    en: meaning("en", adding(["add", "add block", "insert", "insert block"], ["step", "step 3"])),
  };
  out.sentences.oneStep = meaning("sk", ["krok", "krok jeden", "krok 1", "na riadku 2 vlož krok 1", "opakuj 1", "zmeň 1 na 1"]);
  // for the voice gallery: each sentence's kind, and every form whatever the program
  const all = commands.sentences("sk");
  out.sentences.groups = SENTENCE_GROUPS;
  out.sentences.kinds = Object.fromEntries(["na riadku 3 zmeň na 4", "presuň 1 za 3", "spusti", "späť", "dnu", "krok 3", "na riadku 1 vlož vľavo"].map((text) => [text, all.find((one) => one.text === text)?.group]));
  out.sentences.form = all.find((one) => one.text === "na riadku tri zmeň opakuj na štyri")?.form;
  out.sentences.forms = Object.fromEntries(["sk", "en"].map((lang) => [lang, sentenceForms(lang)]));
  out.sentences.inserted = [say("insert").text, say("2").text, log.at(-1), say("step").ok];
  say("run");
  out.sentences.playing = commands.sentences("sk");
}
{
  // line first: "riadok 2" picks a block, then short sentences are about it
  const { commands, log, program } = pretend(["step", "turn_left", "for_range"]);
  const sentence = (text) => {
    const found = commands.sentences("sk").find((one) => one.text === text);
    if (!found) return null;
    commands.forget();
    return [found.ids, found.group, found.ids.map((id) => commands.say(id)).at(-1).text];
  };
  for (const text of ["krok 2", "vľavo", "opakuj 3"]) sentence(text);
  const before = commands.sentences("sk").map((one) => one.text);
  out.selection = {
    before: ["vymaž", "zmeň na 4", "zruš"].map((text) => before.includes(text)),
    picked: sentence("riadok dva"),
    line: commands.selected(),
    log: log.slice(-2),
    // "vľavo" has no number: no "zmeň na"
    short: ["vymaž", "zmeň na 4", "presuň za 3", "presuň do 3", "vlož krok", "zruš"].map((text) => commands.sentences("sk").find((one) => one.text === text)?.ids ?? null),
    unique: new Set(commands.sentences("sk").map((one) => one.text)).size === commands.sentences("sk").length,
    changed: [sentence("riadok 1"), sentence("zmeň na 4"), commands.selected(), program()[0]],
    moved: [sentence("presuň za 3")?.[0], commands.selected()],
    cancelled: [sentence("zruš"), commands.selected(), log.at(-1)],
    deleted: [sentence("riadok 3"), sentence("vymaž")?.[2], commands.selected(), program()],
    added: [sentence("riadok 1"), sentence("pridaj krok")?.[0], commands.selected(), log.slice(-3)],
    kept: (sentence("riadok 2"), commands.forget(), commands.selected()),
    forgotten: (commands.forget({ selection: true }), commands.selected()),
    english: (sentence("riadok 1"), ["delete", "change to 4", "insert left", "cancel"].map((text) => commands.sentences("en").find((one) => one.text === text)?.ids ?? null)),
  };
}
{
  // nothing picked: the short sentences are about the current line (the block added last)
  const { commands, program, log } = pretend(["step", "turn_left", "for_range"]);
  const sentence = (text) => {
    const found = commands.sentences("sk").find((one) => one.text === text);
    if (!found) return null;
    commands.forget();
    return [found.ids, found.ids.map((id) => commands.say(id)).at(-1).text];
  };
  for (const text of ["krok 2", "vľavo", "opakuj 3", "krok 4"]) sentence(text);
  const texts = () => commands.sentences("sk").map((one) => one.text);
  out.current = {
    line: [commands.current(), commands.selected()],
    offered: ["vymaž", "zmeň na 5", "zruš", "presuň za riadky jeden až dva"].map((text) => texts().includes(text)),
    changed: [sentence("zmeň na 5"), program().at(-1)],
    deleted: [sentence("vymaž")?.[1], program(), commands.current()],
    // after lines 1 to 2: after the last of them
    rows: [sentence("presuň za riadky jeden až dva")?.[0], log.at(-1)],
  };
  // into several lines: in their place; "riadok 3" (opakuj) goes where lines 1 and 2 were
  sentence("riadok 3");
  out.current.replaced = [sentence("presuň do riadky jeden až dva"), program()];
  // "vlož pred" / "vlož za": before or after the picked line
  sentence("riadok 1");
  out.current.before = sentence("vlož pred krok")?.[0];
  sentence("riadok 1");
  out.current.after = [sentence("vlož za krok")?.[0], log.at(-1)];
}
{
  // several lines, and the rest of the language: another block, the question, the text, wrapping, copies
  const level = ["step", "turn_left", "turn_right", "for_range", "if", "is_blocked", "item_here", "not", "say"];
  const { commands, log, program } = pretend(level);
  const sentence = (text, lang = "sk") => {
    const found = commands.sentences(lang).find((one) => one.text === text);
    if (!found) return null;
    commands.forget();
    return [found.ids, found.group, found.ids.map((id) => commands.say(id)).at(-1).text];
  };
  for (const text of ["krok 2", "vľavo", "vpravo", "krok 5"]) sentence(text);
  const texts = () => commands.sentences("sk").map((one) => one.text);
  out.lines = {
    range: sentence("riadky dva až štyri"),
    picked: [commands.selected(), log.slice(-2)],
    // several lines: no number, no other block, no "až"
    short: ["vymaž", "presuň za 1", "obal do opakuj 3", "zduplikuj", "zruš", "zmeň na 4", "zmeň na krok", "až 4"].map((text) => texts().includes(text)),
    wrapped: [sentence("obal do opakuj 3"), commands.selected(), program()],
    loopNumber: [sentence("zmeň na 5")?.[2], program()[1]],
    extend: [sentence("riadok 1"), sentence("až 2")?.[0], commands.selected()],
    copied: [sentence("zduplikuj")?.[2], commands.selected(), program()],
    moved: [sentence("presuň za 1")?.[2], log.at(-1)],
    dropped: [sentence("vymaž")?.[2], commands.selected(), program()],
    swapped: [sentence("riadok 1"), sentence("zmeň na vpravo")?.[2], commands.selected(), program()[0]],
    noNumber: texts().includes("zmeň na 4"),
  };
  sentence("ak zatarasené");
  sentence("povedz");
  const last = program().length;
  out.lines.question = [sentence(`riadok ${last - 1}`)?.[0], ["zmeň otázku na tu", "zmeň otázku na nie tu", "zmeň text"].map((text) => texts().includes(text)), sentence("zmeň otázku na nie tu")?.[2]];
  out.lines.text = [sentence(`riadok ${last}`)?.[0], sentence("zmeň text")?.[2], log.at(-1)];
  out.lines.wrapIf = [sentence(`riadok 1`)?.[0], sentence("obal do ak tu")?.[2]];
  out.lines.spoken = [commands.say("select"), commands.say("2")].at(-1).spoken;
  out.lines.english = ["lines one to two", "wrap in repeat 3", "through 3"].map((text) => commands.sentences("en").some((one) => one.text === text));
}
{
  // the page's buttons by sentence: running, the speed, levels and panes
  const log = [];
  const editor = { can: () => true, at: () => null, takesNumber: () => false, describe: () => "" };
  let playing = false;
  let speed = 4;
  const runner = {
    playing: () => playing,
    run: () => (playing = true),
    stop: () => !(playing = false),
    step: () => Boolean(log.push("step")),
    // as app.js: a walk under way is stopped first
    reset: () => Boolean(log.push(playing ? "stop, reset" : "reset"), (playing = false)),
    speed(by) {
      if (speed + by < 1 || speed + by > 5) return false;
      speed += by;
      return true;
    },
  };
  const shown = { code: true, console: false };
  // numbers on three buttons (numbers.js), a menu open after the second is pressed
  const buttons = ["Spusti", "Zvuky a hlasy", "Python"];
  let numbered = false;
  let menu = false;
  let small = false; // the menu mode's own
  const scrolled = [];
  const numbers = {
    shown: () => numbered,
    count: () => (numbered || small ? buttons.length : 0),
    show: () => (numbered = true),
    hide: () => numbered && !(numbered = false),
    press: (n) => ((numbered || small) && buttons[n - 1] ? ((menu = n === 2), buttons[n - 1]) : null),
    canClose: () => menu,
    close: () => menu && !(menu = false),
  };
  const hints = ["Choď dvakrát.", "Potom chyť."];
  let hintsShown = 0;
  const page = {
    numbers,
    hasHint: () => true,
    scroll: (x, y) => Boolean(scrolled.push([x, y]) && y >= 0),
    hasMenu: () => true,
    readGoal: () => "Zober banán.",
    hint: () => hints[(hintsShown = Math.min(hintsShown + 1, hints.length)) - 1],
    hasLevel: (by) => by === 1,
    level: (by) => (by === 1 ? "Za roh" : null),
    paneShown: (name) => shown[name] ?? null,
    pane(name, on) {
      if (!(name in shown)) return false;
      shown[name] = on;
      return true;
    },
  };
  const t = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const modes = [];
  const commands = createCommands({ editor, runner, page, t, word: (id) => id, onMode: (mode) => modes.push(mode) });
  // voice modes: the program's sentences (blocks and playground) only in theirs, the menus' too
  const page_ = {};
  const groups = () => [...new Set(commands.sentences("sk").map((one) => one.group))].sort();
  page_.modes = { start: commands.mode(), codeGroups: groups() };
  page_.modes.switch = [commands.say("mode").ok, commands.say("menu").text, commands.mode(), modes.slice()];
  page_.modes.menuGroups = groups();
  page_.modes.all = commands.sentences("sk", { all: true }).length > commands.sentences("sk").length;
  page_.modes.of = Object.fromEntries([["step"], ["run"], ["stop"], ["nextLevel"], ["openMenu", "sounds"], ["mode", "menu"], ["press", "3"], ["blocks"]].map((ids) => [ids.join(" "), modesOf(ids)]));
  page_.modes.names = commands.sentences("sk").filter((one) => one.group === "modes").map((one) => [one.text, one.ids.join(" ")]);
  commands.setMode("code");
  const texts = () => commands.sentences("sk").filter((one) => ["run", "around"].includes(one.group)).map((one) => one.text);
  page_.offered = texts();
  page_.answers = ["stepOnce", "reset", "faster", "faster", "nextLevel", "previousLevel", "showConsole", "hideCode"].map((id) => commands.say(id).text);
  page_.after = { speed, shown: { ...shown }, log: [...log], offered: texts() };
  const all = () => commands.sentences("sk");
  page_.numbers = { before: all().filter((one) => one.group === "numbers").map((one) => one.text) };
  page_.numbers.show = commands.say("showNumbers").text;
  page_.numbers.offered = all().map((one) => [one.text, one.ids.join(" ")]);
  page_.numbers.pressed = [commands.say("press").text, commands.say("2").text, commands.say("press").text, commands.say("7").text];
  page_.numbers.menuOpen = ["zavri", "zavri menu", "skry menu"].map((said) => all().find((one) => one.text === said)?.ids.join(" "));
  page_.numbers.close = commands.say("close").text;
  page_.numbers.hide = [commands.say("hideNumbers").text, commands.say("hideNumbers").ok, all().some((one) => one.group === "numbers" && one.text !== "ukáž čísla")];
  // the menu mode's small numbers stand beside every other sentence
  page_.small = { code: all().some((one) => one.ids[0] === "press"), none: commands.say("press").text };
  small = true;
  commands.setMode("menu");
  const menuTexts = all().map((one) => one.text);
  page_.small.offered = ["číslo dva", "zvuky", "mode program", "stoj", "ukáž čísla", "posuň dole", "skry čísla"].map((text) => menuTexts.includes(text));
  page_.small.pressed = [commands.say("press").text, commands.say("2").text];
  menu = false;
  small = false;
  commands.setMode("code");
  page.chooseLevel = () => true;
  page_.chooseLevel = [all().filter((one) => one.ids[0] === "chooseLevel").map((one) => one.text), commands.say("chooseLevel").text, ((page.chooseLevel = () => false), commands.say("chooseLevel").ok)];
  delete page.chooseLevel;
  page_.scroll = [commands.say("scrollDown").text, commands.say("scrollLeft").ok, commands.say("scrollUp"), scrolled, all().filter((one) => one.group === "scroll").map((one) => one.text)];
  // "prehraj nápovedu" in every mode: the hints one by one, then the last one again
  commands.setMode("menu");
  page_.hint = { offered: all().filter((one) => one.ids[0] === "hint").map((one) => one.text), answers: [1, 2, 3].map(() => commands.say("hint").text) };
  page_.goal = { offered: all().filter((one) => one.ids[0] === "goal").map((one) => one.text), answer: commands.say("goal").text };
  commands.setMode("stage");
  page_.said = { sk21: saidNumber("sk", 21), sk40: saidNumber("sk", 40), en35: saidNumber("en", 35), sk2: saidNumber("sk", 2) };
  commands.say("run");
  page_.playing = { offered: commands.sentences("sk").map((one) => one.text), slower: commands.say("slower").ok, reset: commands.say("reset").ok, speed, log: log.at(-1), still: runner.playing() };
  out.page = page_;

  // a break from listening (a plugin's): "oddýchni si", then only "počúvaj", at any time
  let plugin = null;
  let resting = false;
  const second = createCommands({ editor, runner, page, t, word: (id) => id, breaks: () => plugin });
  const offered = () => second.sentences("sk").filter((one) => one.group === "break").map((one) => one.text);
  out.breaks = { without: [offered(), second.say("rest").ok] };
  plugin = { can: () => true, resting: () => resting, set: (on) => ((resting = on), true) };
  out.breaks.awake = offered();
  out.breaks.rest = [second.say("rest").text, resting, offered()];
  playing = true;
  out.breaks.playing = [offered(), second.say("wake").ok, resting];
  playing = false;
  out.breaks.modes = modesOf(["wake"]);
  out.breaks.risk = riskOf(["rest"]);
}
console.log(JSON.stringify(out));
