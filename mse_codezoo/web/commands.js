// Building a program with commands instead of dragging: "step", "3", "move", "2", "5".
//
// A command comes in as one word at a time, each with an id, wherever it is from: typed
// (parse), spoken (a plugin such as mse-voicekit) or a switch. Blocks are named by the code
// line shown beside them, and a mark in the program shows where the next block goes.
//
// No page and no Blockly in here: what changes the blocks is `editor` (block-edit.js), what
// runs them is `runner` (app.js). Tests run it in Node.

export const NUMBERS = Array.from({ length: 10 }, (_, i) => String(i + 1));
// command -> the palette entry it adds (blocks.js PALETTE)
export const ADDS = { step: "step", left: "turn_left", right: "turn_right", grab: "grab", repeat: "for_range" };
const ACTIONS = ["goto", "inside", "outside", "move", "change", "delete", "undo", "run", "stop", "blocks"];
export const COMMANDS = [...Object.keys(ADDS), ...ACTIONS];

// How each command may be written, the first one as it is shown. mse-voicekit's words.json
// has the same ids.
export const WORDS = {
  en: {
    step: ["step", "steps"], left: ["left"], right: ["right"], grab: ["grab", "pick", "take"], repeat: ["repeat", "loop"],
    goto: ["go"], inside: ["inside", "in"], outside: ["outside", "out"], move: ["move"], change: ["change"],
    delete: ["delete", "remove"], undo: ["undo"], run: ["run"], stop: ["stop"], blocks: ["blocks", "help"],
    1: ["one"], 2: ["two"], 3: ["three"], 4: ["four"], 5: ["five"], 6: ["six"], 7: ["seven"], 8: ["eight"], 9: ["nine"], 10: ["ten"],
  },
  sk: {
    step: ["krok", "kroky", "krokov"], left: ["vľavo", "doľava"], right: ["vpravo", "doprava"], grab: ["chyť", "zober", "vezmi"],
    repeat: ["opakuj"], goto: ["choď"], inside: ["dnu", "dovnútra"], outside: ["von"], move: ["presuň"], change: ["zmeň"],
    delete: ["vymaž", "zmaž"], undo: ["späť"], run: ["spusti"], stop: ["stoj", "stop"], blocks: ["bloky", "pomoc"],
    1: ["jeden", "jedna", "jedno"], 2: ["dva", "dve", "dvakrát"], 3: ["tri", "trikrát"], 4: ["štyri"], 5: ["päť"],
    6: ["šesť"], 7: ["sedem"], 8: ["osem"], 9: ["deväť"], 10: ["desať"],
  },
};
// said or written around the commands, without a meaning here: "pridaj krok", "turn left"
const FILLERS = {
  en: ["add", "turn", "to", "up", "after", "the", "a", "times", "block", "line", "it"],
  sk: ["pridaj", "otoč", "sa", "na", "za", "po", "krát", "x", "blok", "riadok", "a"],
};
// small letters without accents: "Vlavo" is "vľavo" too
const plain = (word) => word.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const wordFor = (id, lang) => (WORDS[lang] || WORDS.en)[id]?.[0] ?? String(id);

// "presuň 2 za 5" -> {ids: ["move", "2", "5"], unknown: []}. English words are understood in
// every language of the page, so a class can use the words of the Python it learns.
export function parse(text, lang) {
  const meaning = new Map();
  for (const code of ["en", lang]) {
    for (const word of FILLERS[code] || []) meaning.set(plain(word), null);
    for (const [id, words] of Object.entries(WORDS[code] || {})) for (const word of words) meaning.set(plain(word), id);
  }
  const ids = [];
  const unknown = [];
  for (const word of text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    const number = /^(\d{1,3})(x|krát)?$/.exec(word);
    if (number) ids.push(String(Number(number[1])));
    else if (!meaning.has(plain(word))) unknown.push(word);
    else if (meaning.get(plain(word)) !== null) ids.push(meaning.get(plain(word)));
  }
  return { ids, unknown };
}

const isNumber = (id) => /^\d+$/.test(id);

// editor: {can(key), add(key), takesNumber(id), setNumber(id, n, {with}), at(line), goAfter(id),
//          goInside(id?), goOutside(), move(id, to, {inside}), remove(id), undo(), describe(id)}
//         the changing ones give a block id (or true), or null when it can't be done
// runner: {playing(), run(), stop()}
// t: translates a text; word(id): how a command is said, for the answers
export function createCommands({ editor, runner, t, word }) {
  // what the last word left open: {name, from}, a number has to come next
  let open = null;
  // the block just added, which a number may still change ("step" ... "3")
  let fresh = null;

  const yes = (text) => ({ ok: true, text });
  const no = (text) => ({ ok: false, text });
  const ASK = {
    goto: () => t("After which block? Say its number."),
    delete: () => t("Which block? Say its number."),
    change: (from) => (from ? t("To which number?") : t("Which block? Say its number.")),
    move: (from) => (from ? t("After which block? Say its number.") : t("Which block? Say its number.")),
  };

  function number(n) {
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
    if (name === "change" && !editor.takesNumber(id)) return no(t("There is no number to change there."));
    if ((name === "move" || name === "change") && !from) {
      open = { name, from: id };
      return yes(`${editor.describe(id)}. ${ASK[name](id)}`);
    }
    open = null;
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
    const asked = open;
    open = null;
    if (id !== "undo") fresh = null;
    if (id in ADDS) {
      if (!editor.can(ADDS[id])) return no(t("This level has no block “{word}”.", { word: word(id) }));
      const added = editor.add(ADDS[id]);
      if (!added) return no(t("A block can't go there."));
      if (editor.takesNumber(added)) fresh = added;
      return yes(t("Added: {what}", { what: editor.describe(added) }));
    }
    switch (id) {
      case "goto":
      case "delete":
      case "change":
      case "move":
        open = { name: id, from: null };
        return yes(ASK[id](null));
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
      return isNumber(String(id)) ? number(Number(id)) : command(id);
    },
    // the ids that make sense now: for a voice, the fewer the surer
    allowed() {
      if (runner.playing()) return ["stop"];
      if (open) return [...NUMBERS, "undo", "stop", ...(open.name === "move" && open.from ? ["inside"] : [])];
      const adds = Object.keys(ADDS).filter((id) => editor.can(ADDS[id]));
      return [...adds, ...ACTIONS, ...(fresh ? NUMBERS : [])];
    },
    // the blocks were changed in another way, or another level opened
    forget() {
      open = null;
      fresh = null;
    },
  };
  return api;
}
