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
// the blocks a number belongs to when it is said with them: "krok tri"
const COUNTED = ["step", "repeat"];
// Whole sentences, by language: what is said -> the ids it stands for. In what is said, {line} and
// {to} are a block's line, {numbered} one of a block with a number, {n} a number, {add} a block
// to add, {count} one that takes a number, {test} "if" or "while", {q} a question; in the ids
// "{count}" is the block said, "{n}" the number and so on. "insert" exists only here: the
// next block goes before the one on that line, so it takes its line.
const SENTENCES = {
  en: [
    ["{add}", ["{add}"]],
    ["{count} {n}", ["{count}", "{n}"]],
    ["{count} {n} times", ["{count}", "{n}"]],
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
  ],
  sk: [
    ["{add}", ["{add}"]],
    ["{count} {n}", ["{count}", "{n}"]],
    ["{count} {n} krát", ["{count}", "{n}"]],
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
  ],
};
// said alone, as a sentence of one word
const ALONE = ["else", "inside", "outside", "undo", "run", "stop", "blocks"];
// The kinds of sentences, in the order the voice gallery (voice-gallery.js) shows them; a
// sentence's kind goes by its first command
export const SENTENCE_GROUPS = ["add", "insert", "change", "move", "delete", "place", "run", "help"];
const GROUP_OF = { insert: "insert", change: "change", move: "move", delete: "delete", goto: "place", else: "place", inside: "place", outside: "place", run: "run", stop: "run", undo: "help", blocks: "help" };
const groupOf = (ids) => GROUP_OF[ids[0]] || "add";

// Every way of saying something in this language, whatever the program: [{group, form}]. A form
// has slots in braces, as SENTENCES; a word said alone is its own form.
export function sentenceForms(lang) {
  const forms = (SENTENCES[lang] || SENTENCES.en).map(([form, ids]) => ({ group: groupOf(ids), form }));
  const words = (id) => (WORDS[lang] || WORDS.en)[id] || [];
  for (const id of ALONE) for (const form of words(id)) forms.push({ group: groupOf([id]), form });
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
//          ask(id, key, {not, together}), takesQuestion(id), goElse(), goInside(id?), goOutside(), move(id, to, {inside}), remove(id), undo(), describe(id)}
//         the changing ones give a block id (or true), or null when it can't be done
// runner: {playing(), run(), stop()}
// t: translates a text; word(id): how a command is said, for the answers
export function createCommands({ editor, runner, t, word }) {
  // what the last word left open: {name, from}, a number has to come next
  let open = null;
  // (after "if" and "while", {name: "ask", from, not}: a question has to come next)
  // the block just added, which a number or a text may still change ("step" ... "3")
  let fresh = null;

  const yes = (text) => ({ ok: true, text });
  const no = (text) => ({ ok: false, text });
  const ASK = {
    ask: () => t("Which question? You can say: {words}", { words: [...questions(), "not"].map(word).join(", ") }),
    goto: () => t("After which block? Say its number."),
    delete: () => t("Which block? Say its number."),
    change: (from) => (from ? t("To which number?") : t("Which block? Say its number.")),
    move: (from) => (from ? t("After which block? Say its number.") : t("Which block? Say its number.")),
    insert: () => t("Before which block? Say its number."),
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
    if (!open) {
      if (!fresh) return no(t("Say a command first, like “{word}”.", { word: word("step") }));
      const id = fresh;
      return editor.setNumber(id, n, { together: true }) ? yes(editor.describe(id)) : no(t("There is no number to change there."));
    }
    const { name, from, inside } = open;
    if (name === "change" && from) {
      open = null;
      return editor.setNumber(from, n) ? yes(editor.describe(from)) : no(t("There is no number to change there."));
    }
    const id = editor.at(n);
    // the question stays open: the child can say another number
    if (!id) return no(t("There is no block {n}.", { n }));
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
    if (name === "insert") return editor.goBefore(id) ? yes(t("The next block goes before: {what}", { what: editor.describe(id) })) : no(t("A block can't go there."));
    if (name === "goto") return editor.goAfter(id) ? yes(t("The next block goes after: {what}", { what: editor.describe(id) })) : no(t("A block can't go there."));
    if (name === "delete") {
      const what = editor.describe(id);
      return editor.remove(id) ? yes(t("Deleted: {what}", { what })) : no(t("A block can't go there."));
    }
    return editor.move(from, id, { inside }) ? yes(t("Moved: {what}", { what: editor.describe(from) })) : no(t("A block can't go there."));
  }

  function command(id) {
    if (open && id === "inside" && open.name === "move" && open.from) {
      open = { ...open, inside: true };
      return yes(t("Inside which block? Say its number."));
    }
    if (id === "not" || id in QUESTIONS) return question(id);
    const asked = open;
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
        open = { name: id, from: null };
        return yes(ASK[id](null));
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
      default:
        return no(t("I don't know “{word}”.", { word: id }));
    }
  }

  const api = {
    // one word; gives {ok, text}: what happened, or why nothing did
    say(id) {
      // while the animal walks, only "stop" counts: the blocks don't change under its feet
      if (runner.playing() && id !== "stop") return no(t("Say “{word}” first.", { word: word("stop") }));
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
    sentences(lang) {
      const forms = SENTENCES[lang] || SENTENCES.en;
      const said = (id) => (WORDS[lang] || WORDS.en)[id] || [];
      const number = (n) => {
        const words = (SAID_NUMBERS[lang] || SAID_NUMBERS.en)[n - 1];
        return { id: String(n), said: [...[words].flat(), String(n)] };
      };
      if (runner.playing()) return said("stop").map((text) => ({ text, ids: ["stop"], group: "run", form: text }));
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
        numbered: lines.filter((n) => editor.takesNumber(editor.at(n))).map(number),
      };
      const out = [];
      for (const [form, ids] of forms) {
        if (form.includes(" not ") || form.includes(" nie ")) if (!editor.can("not")) continue;
        // every way of saying it: [[words so far], {slot: id}]
        let ways = [[[], {}]];
        for (const part of form.split(" ")) {
          const slot = /^\{(\w+)\}$/.exec(part)?.[1];
          const options = slot ? slots[slot].flatMap(({ id, said: words }) => words.map((word) => [word, slot, id])) : [[part]];
          ways = ways.flatMap(([words, values]) => options.map(([word, name, id]) => [[...words, word], name ? { ...values, [name]: id } : values]));
        }
        for (const [words, values] of ways) out.push({ text: words.join(" "), ids: ids.map((id) => id.replace(/^\{(\w+)\}$/, (all, name) => values[name])), group: groupOf(ids), form });
      }
      for (const id of ALONE) {
        if (id === "else" && !editor.can("if_else")) continue;
        for (const text of said(id)) out.push({ text, ids: [id], group: groupOf([id]), form: text });
      }
      return out;
    },
    // the blocks were changed in another way, or another level opened
    forget() {
      open = null;
      fresh = null;
    },
  };
  return api;
}
