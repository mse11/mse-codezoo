// Building with commands (web/commands.js) without a page: a small pretend editor keeps the
// program as nested lists. Prints JSON for tests/test_commands.py.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mse_codezoo", "web");
const { ADDS, QUESTIONS, COMMANDS, NUMBERS, WORDS, SENTENCE_GROUPS, createCommands, parse, sentenceForms } = await import(pathToFileURL(path.join(web, "commands.js")).href);

// blocks in a row, each with a line number; a loop is only marked, not nested
function pretend(keys = ["step", "turn_left", "grab", "for_range"]) {
  const log = [];
  const rows = [];
  let count = 0;
  const block = (id) => rows.find((row) => row.id === id);
  const editor = {
    can: (key) => keys.includes(key),
    add(key) {
      const row = { id: `b${++count}`, key, n: key === "step" ? 1 : key === "for_range" ? 3 : null };
      if (key === "if" || key === "while") row.question = "?";
      if (key === "say") row.text = "Yum!";
      rows.push(row);
      return row.id;
    },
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
    goAfter: (id) => Boolean(log.push(`after ${id}`)),
    goBefore: (id) => Boolean(log.push(`before ${id}`)),
    goInside: () => Boolean(log.push("inside")),
    goOutside: () => false,
    move: (id, to, { inside = false } = {}) => Boolean(log.push(`${id} ${inside ? "into" : "after"} ${to}`)),
    remove: (id) => Boolean(rows.splice(rows.indexOf(block(id)), 1)),
    undo: () => Boolean(rows.pop()),
    describe: (id) => [block(id).key, block(id).n, block(id).question, block(id).text].filter((part) => part != null).join(" "),
  };
  let playing = false;
  const runner = { playing: () => playing, run: () => (playing = true), stop: () => { const was = playing; playing = false; return was; } };
  const t = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const commands = createCommands({ editor, runner, t, word: (id) => id });
  const say = (...ids) => ids.map((id) => commands.say(id)).at(-1);
  return { commands, say, log, program: () => rows.map((row) => editor.describe(row.id)) };
}

const out = { ids: [...COMMANDS, ...NUMBERS], adds: { ...ADDS, ...QUESTIONS, not: "not", else: "if_else" }, words: WORDS };
out.parse = {
  sk: ["krok 3", "Pridaj krok tri!", "presuň 2 za 5", "opakuj 4x", "otoč vlavo", "choď na štyri", "step 2", "krok bum", "ak nie je zatarasené", "povedz „Ahoj, opička!“"].map((text) => parse(text, "sk")),
  en: ["step three", "turn left", "pick up", "go to 12", "move 2 after 5", "change 2 to 4"].map((text) => parse(text, "en")),
};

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
  out.nevermind = [say("delete", "undo").text, program().length];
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
      "na riadku 4 vymaž", "krok 3", "opakuj 5 krát", "ak nie zatarasené", "kým zatarasené", "späť", "inak", "vľavo",
    ]),
    en: meaning("en", ["on line 3 change repeat to four", "move 1 into 3", "on line 1 insert left", "delete line 2", "if not blocked"]),
    count: commands.sentences("sk").length,
    unique: new Set(commands.sentences("sk").map((one) => one.text)).size,
  };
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
console.log(JSON.stringify(out));
