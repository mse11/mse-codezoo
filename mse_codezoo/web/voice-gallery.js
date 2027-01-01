// The voice gallery: what can be said, opened with 📖🎤 from the command bar (or from a voice
// plugin's menu). Laid out like the block gallery (gallery.js): the kinds of sentences on the
// left, a card on the right with every way of saying it and examples made from the program as
// it is now, each to hear (🔊) and to do (▶). The sentences come from commands.js, the same
// list a voice plugin chooses from, so the gallery shows only what would be understood.

import { SENTENCE_GROUPS, WORDS, aliasesOf, languageMap, sentenceForms } from "./commands.js";
import { lang, t } from "./i18n.js";
import { icon } from "./icons.js";
import { speak } from "./speech.js";

// each kind: its picture, its name and what it does
const KINDS = {
  map: ["🗺️", "Language map", "Talking to the blocks is like a sentence: first say what (a line, or several), then what to do with it, then with what. The colours are the same on every card."],
  current: ["✍️", "The current line", "With nothing picked, the block commands are about the current line: the block you added last, which glows softly. Say “krok 3”, then “vymaž” or “zmeň na 5”."],
  lines: ["🧱", "Several lines", "Say “lines”, the first and the last: they light up together. Then delete them, move them, copy them, or wrap them in a repeat or an if. You can also pick one line and say “to” and the last one."],
  select: ["👉", "Pick a line", "Say “line” and its number: that block lights up, and a block you add goes after it. Then say in short what to do with it: delete it, change its number, insert a block before it, or move it."],
  add: ["➕", "Add a block", "Adds a block where the mark is. Some blocks take a number or a question at once."],
  whole: ["📜", "In one sentence", "The line and what to do with it, said at once: “vymaž riadok 3”, “na riadku 2 zmeň na 4”, “presuň 2 za 5”. Longer, so heard less surely than two short sentences."],
  place: ["🧭", "Where the next block goes", "Moves the mark: after a block, inside one, out of one, or into “else”."],
  run: ["▶️", "Run and stop", "Runs the program, step by step too, faster or slower; stops the animal, or puts it back at the start."],
  around: ["🗺️", "Levels and panes", "Goes to the next or the previous level, or opens the list of levels to pick one by its number, and shows or hides the Python and Console panes."],
  menus: ["📋", "Open a menu", "Opens a menu of the top bar by its name. In this mode the menus also have small numbers: say “number” and the number, there and inside the menu."],
  modes: ["🎛️", "Change the mode", "Says what your sentences are for: the program (building and running it) or the menu in the top bar. The other part gets darker, and what you say for it isn't done: say its name first. Stop, undo, close, the numbers and the names work everywhere."],
  numbers: ["🔢", "Numbers on the buttons", "Puts a number on every button you can see; say a number and that button is pressed. Works for every button, also those with no sentence of their own."],
  scroll: ["↕️", "Move the view", "Shows more of the open menu; with none open, of the blocks, or else of the code or the console: up, down, left or right."],
  break: ["💤", "A break from listening", "The microphone stays on, but nothing you say is done until you tell it to listen again. Good for talking with someone, or for a rest."],
  help: ["↩️", "Undo and help", "Takes back the last change or does it again, reads the level's task or its next hint aloud, or names the blocks you can add."],
};
// the list's sections: one for each voice mode (commands.js MODES), then what works in all of them
const SECTIONS = [
  ["code", "Program", ["add", "current", "select", "lines", "run", "around"]],
  ["menu", "Menu", ["menus"]],
  [null, "In every mode", ["modes", "numbers", "scroll", "break", "help"]],
];
// what a slot of a form stands for
const SLOTS = {
  add: "a block",
  count: "step or repeat",
  test: "if or while",
  q: "a question",
  n: "a number",
  line: "a line",
  to: "a line",
  numbered: "a line",
  pick: "a number",
  menu: "a menu",
  pick: "a number",
  past: "a line",
  loop: "repeat",
};
// The parts of a sentence, each in its colour (style.css): what is picked (a line), what is done,
// and with what (a block, a number, where to). Words that name a line, the line's slots, and "až"
// between two lines are "what".
const LINE_WORDS = new Set(["riadok", "riadku", "riadky", "line", "lines"]);
const LINE_SLOTS = new Set(["line", "pick", "numbered", "past"]);
function partsOf(form) {
  const parts = form.split(" ");
  let naming = false; // the part before was "what": "riadky {pick} až {to}"
  return parts.map((part, i) => {
    const slot = /^\{(\w+)\}$/.exec(part)?.[1];
    let kind = slot ? "with" : "do";
    if (LINE_WORDS.has(part) || (["na", "on"].includes(part) && LINE_WORDS.has(parts[i + 1]))) kind = "what";
    else if (slot && (LINE_SLOTS.has(slot) || (naming && slot === "to"))) kind = "what";
    else if (["až", "through", "to"].includes(part) && /^\{(to|past)\}$/.test(parts[i + 1] || "") && (naming || i === 0)) kind = "what";
    naming = kind === "what";
    return { part, slot, kind };
  });
}

const EXAMPLES = 4; // shown on a card

function make(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

// a form as coloured words and slots: "na riadku [a line] zmeň na [a number]"
function formLine(form) {
  return make(
    "span",
    { class: "voice-form" },
    ...partsOf(form).flatMap(({ part, slot, kind }, i, parts) => {
      // a line on its own ("presuň za [riadok]"): "riadok [číslo]", as it is said
      const bare = LINE_SLOTS.has(slot) || slot === "to";
      const named = bare && (LINE_WORDS.has(parts[i - 1]?.part) || ["až", "to", "through"].includes(parts[i - 1]?.part));
      if (bare && !named) {
        const piece = [make("span", { class: "voice-what" }, t("line")), make("span", { class: "voice-what voice-slot" }, t("a number"))];
        return i ? [" ", piece[0], " ", piece[1]] : [piece[0], " ", piece[1]];
      }
      const piece = make("span", { class: `voice-${slot === "to" ? "what" : kind}${slot ? " voice-slot" : ""}` }, slot ? t(SLOTS[slot] || slot) : part);
      return i ? [" ", piece] : [piece];
    }),
  );
}
// an action of the map: a form, or ways of saying it with another target, joined by "or"
function wayLine(action) {
  const line = (form) => aliasLine([form, ...aliasesOf(lang(), form)]);
  if (!Array.isArray(action)) return line(action);
  // one way a line, "ALEBO" at the end of each but the last
  return make("span", { class: "voice-ways" }, ...action.map((form, i) => make("span", {}, line(form), ...(i < action.length - 1 ? [" ", make("span", { class: "voice-or" }, t("or"))] : []))));
}
// Aliases in one row: the same end said after other words is drawn once, "pridaj / vlož [blok]";
// what has no words before it ("[blok]") or ends differently is a way of its own
function aliasLine(forms) {
  const rows = new Map(); // the slots at the end -> the words before them
  for (const form of forms) {
    const at = form.search(/\{/);
    const end = at < 0 ? "" : form.slice(at);
    const words = at < 0 ? form : form.slice(0, at).trim();
    const key = words ? end : `alone ${end}`;
    rows.set(key, [...(rows.get(key) || []), { form, end, words }]);
  }
  const row = (list) => {
    if (list.length < 2) return formLine(list[0].form);
    const words = list.flatMap((one, i) => [...(i ? [make("span", { class: "voice-alias-or" }, " / ")] : []), formLine(one.words)]);
    return make("span", { class: "voice-form voice-aliases" }, ...words, ...(list[0].end ? [" ", formLine(list[0].end)] : []));
  };
  const lines = [...rows.values()].map(row);
  return make("span", { class: "voice-ways" }, ...lines.map((line, i) => make("span", {}, line, ...(i < lines.length - 1 ? [" ", make("span", { class: "voice-or" }, t("or"))] : []))));
}
const formsOf = (action) => (Array.isArray(action) ? action : [action]);
// what a row of the map is about: a form ("riadok [číslo]"), or nothing picked: the current line
function whatLine(pick) {
  if (pick) return formLine(pick);
  return make("span", { class: "voice-form" }, make("span", { class: "voice-what voice-none" }, t("nothing picked")), " ", make("span", { class: "voice-or" }, t("or")), " ", make("span", { class: "voice-what voice-none" }, t("the current line")));
}
// the map's rows: the Bloky section of the list
const TREE = ["current", "select", "lines"];

// the colours' meaning, on the map
function legend() {
  return make(
    "p",
    { class: "voice-legend" },
    ...[
      ["what", "what"],
      ["do", "what to do"],
      ["with", "with what"],
    ].flatMap(([kind, name], i) => [i ? " " : "", make("span", { class: `voice-${kind}` }, t(name))]),
  );
}

// a good example among the sentences of one form: numbers as words in their usual form (the
// first way of saying a meaning), not 1 and not two of the same, near 3 ("zmeň tri na päť")
function examplesOf(list) {
  const seen = new Set();
  const first = list.filter((one) => {
    const key = JSON.stringify(one.ids);
    if (seen.has(key) || /\d/.test(one.text)) return false;
    seen.add(key);
    return true;
  });
  const from = first.length ? first : list;
  const score = (one) => {
    const numbers = one.ids.filter((id) => /^\d+$/.test(id)).map(Number);
    const same = new Set(numbers).size < numbers.length ? 10 : 0;
    return same + numbers.reduce((sum, n) => sum + (n === 1 ? 3 : Math.abs(n - 3)), 0);
  };
  return from.length ? [from.reduce((best, one) => (score(one) < score(best) ? one : best))] : [];
}

// the gallery's picture: the block gallery's book with a microphone on it
export function bookIcon() {
  return make("span", { class: "voice-book", "aria-hidden": "true" }, "📖", make("span", { class: "voice-book-mic" }, "🎤"));
}

export class VoiceGallery {
  // commands: the command bar (commandbar.js): sentences() and saySentence(ids)
  constructor(dialog, { commands }) {
    this.dialog = dialog;
    this.commands = commands;
    this.selected = "current";
    this.title = make("h2", { id: "voice-gallery-title" });
    this.close = make("button", { type: "button", class: "gallery-close" }, "✕");
    this.list = make("nav", { class: "gallery-list" });
    this.card = make("section", { class: "gallery-card", "aria-live": "polite" });
    dialog.replaceChildren(
      make("div", { class: "gallery-head" }, this.title, this.close),
      make("div", { class: "gallery-body" }, make("div", { class: "gallery-side" }, this.list), this.card),
    );
    dialog.setAttribute("aria-labelledby", "voice-gallery-title");
    this.close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  open(group = null) {
    this.now = this.commands.sentences({ all: true }); // what makes sense with the program as it is, in every mode
    this.mode = this.commands.mode?.() || "code";
    this.forms = sentenceForms(lang());
    this.title.replaceChildren(bookIcon(), ` ${t("What can I say?")}`);
    this.close.title = t("Close");
    this.close.setAttribute("aria-label", t("Close"));
    if (group) this.selected = group;
    this.renderList();
    this.select(this.selected);
    if (!this.dialog.open) this.dialog.showModal();
  }

  renderList() {
    const item = (group) => {
        // the Bloky section, as on the map: what is picked, plain; its card has the commands
        if (TREE.includes(group)) {
          const row = languageMap(lang()).find((one) => one.group === group);
          const can = this.now.some((one) => one.group === group);
          const button = make("button", { type: "button", class: `gallery-item voice-item voice-tree-item${group === this.selected ? " selected" : ""}${can ? "" : " locked"}`, "data-key": group }, whatLine(row.pick));
          button.addEventListener("click", () => this.select(group));
          return button;
        }
        const [emoji, name] = KINDS[group];
        const picture = `${emoji} `;
        const can = this.now.some((one) => one.group === group);
        const first = this.forms.find((one) => one.group === group && this.now.some((s) => s.form === one.form));
        const sample = first ? examplesOf(this.now.filter((s) => s.form === first.form))[0].text : this.forms.find((one) => one.group === group)?.form.replace(/\{\w+\}/g, "…") || "";
        const button = make(
          "button",
          { type: "button", class: `gallery-item voice-item${group === this.selected ? " selected" : ""}${can ? "" : " locked"}`, "data-key": group },
          make("span", { class: "gallery-chip" }, `${picture}${t(name)}`),
          make("code", { class: "gallery-code" }, sample),
        );
        if (!can) button.title = t("Not now: the program has no block for it yet.");
        button.addEventListener("click", () => this.select(group));
        return button;
    };
    this.list.replaceChildren(
      ...SECTIONS.map(([mode, name, groups]) =>
        make(
          "div",
          { class: `gallery-group gallery-by-group${mode === this.mode ? " voice-mode-now" : ""}` },
          make("h3", {}, mode ? t("Mode {name}", { name: t(name) }) : t(name), mode === this.mode ? make("span", { class: "voice-mode-tag" }, t("active")) : ""),
          ...groups.filter((group) => SENTENCE_GROUPS.includes(group)).map(item),
        ),
      ),
    );
  }

  // 🔊 says it the way to say it; ▶ does it, as if it was heard
  example(one) {
    const hear = make("button", { type: "button", class: "gallery-say", title: t("Hear how to say it"), "aria-label": t("Hear how to say it") }, icon("speaker"));
    hear.addEventListener("click", () => speak(one.text, { force: true }));
    const run = make("button", { type: "button", class: "small" }, `▶ ${t("Do it")}`);
    run.addEventListener("click", async () => {
      this.dialog.close();
      await this.commands.saySentence(one.ids);
    });
    return make("li", { class: "voice-example" }, make("span", { class: "voice-said" }, `„${one.text}“`), hear, run);
  }

  // what can be said right now; nothing at all when nothing can
  examples(list) {
    if (!list.length) return [];
    return [make("h4", {}, t("Now, for example")), make("ul", { class: "voice-examples" }, ...list.map((one) => this.example(one)))];
  }

  select(group) {
    this.selected = group;
    for (const node of this.list.querySelectorAll(".gallery-item")) node.classList.toggle("selected", node.dataset.key === group);
    const row = languageMap(lang()).find((one) => one.group === group);
    if (row) return this.blockCommands(row);
    const [picture, name, meaning] = KINDS[group];
    const forms = this.forms.filter((one) => one.group === group);
    const now = this.now.filter((one) => one.group === group);
    const say = make("button", { type: "button", class: "gallery-say", title: t("Read it aloud"), "aria-label": t("Read it aloud") }, icon("speaker"));
    say.addEventListener("click", () => speak(`${t(name)}. ${t(meaning)}`, { force: true }));
    // the forms with slots ("[a line]"); the words said alone are shown as words
    // aliases, forms that mean the same, share a row
    const same = new Map();
    for (const one of forms) same.set(one.same ?? one.form, [...(same.get(one.same ?? one.form) || []), one.form]);
    const ways = make("ul", { class: "voice-forms" }, ...[...same.values()].map((list) => make("li", {}, aliasLine(list))));
    const aliased = [...same.values()].some((list) => list.length > 1);
    // examples from the program as it is now, one for each form that can be said now
    const examples = [];
    for (const [first] of same.values()) {
      const one = { form: first };
      examples.push(...examplesOf(now.filter((s) => s.form === one.form)));
      if (examples.length >= EXAMPLES) break;
    }
    const parts = [
      make("h3", {}, `${picture} ${t(name)}`, say),
      make("p", { class: "gallery-meaning" }, t(meaning)),
      make("h4", {}, t("How to say it")),
      ways,
      ...(aliased ? [make("p", { class: "gallery-why" }, t("Words in one row mean the same: say whichever you like."))] : []),
      ...this.examples(examples),
    ];
    if (group === "add") parts.push(...this.blockWords(now));
    this.card.replaceChildren(...parts);
  }

  // A card of the map's rows (the current line, one line, several lines), as on the map: how
  // the language goes, its colours, what is picked with its commands, then examples now
  blockCommands({ pick, group, actions }) {
    const [, , meaning] = KINDS.map;
    const say = make("button", { type: "button", class: "gallery-say", title: t("Read it aloud"), "aria-label": t("Read it aloud") }, icon("speaker"));
    say.addEventListener("click", () => speak(t(meaning), { force: true }));
    const now = this.now.filter((one) => one.group === group);
    const examples = [];
    for (const form of [pick, ...actions.flatMap(formsOf)].filter(Boolean)) {
      examples.push(...examplesOf(now.filter((s) => s.form === form)));
      if (examples.length >= EXAMPLES) break;
    }
    this.card.replaceChildren(
      make("p", { class: "gallery-meaning" }, t(meaning), " ", say),
      legend(),
      make(
        "div",
        { class: "voice-map" },
        make(
          "div",
          { class: "voice-map-row" },
          make("span", { class: "voice-map-what" }, whatLine(pick)),
          make("span", { class: "voice-map-arrow", "aria-hidden": "true" }, "→"),
          make("ul", { class: "voice-map-actions" }, ...actions.map((action) => make("li", {}, wayLine(action)))),
        ),
      ),
      ...this.examples(examples),
    );
  }

  // this level's blocks and the words that add them: "vľavo / doľava"
  blockWords(now) {
    const ids = [...new Set(now.filter((one) => one.group === "add" && one.ids.length === 1).map((one) => one.ids[0]))];
    if (!ids.length) return [];
    const words = WORDS[lang()] || WORDS.en;
    return [
      make("h4", {}, t("The blocks of this level")),
      make("ul", { class: "voice-words" }, ...ids.map((id) => make("li", {}, (words[id] || [id]).join(" / ")))),
    ];
  }
}
