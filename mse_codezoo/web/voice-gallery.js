// The voice gallery: what can be said, opened with 📖🎤 from the command bar (or from a voice
// plugin's menu). Laid out like the block gallery (gallery.js): the kinds of sentences on the
// left, a card on the right with every way of saying it and examples made from the program as
// it is now, each to hear (🔊) and to do (▶). The sentences come from commands.js, the same
// list a voice plugin chooses from, so the gallery shows only what would be understood.

import { SENTENCE_GROUPS, WORDS, sentenceForms } from "./commands.js";
import { lang, t } from "./i18n.js";
import { icon } from "./icons.js";
import { speak } from "./speech.js";

// each kind: its picture, its name and what it does
const KINDS = {
  add: ["➕", "Add a block", "Adds a block where the mark is. Some blocks take a number or a question at once."],
  insert: ["📍", "Insert on a line", "Puts a block in the place of the block on that line; that one moves under it."],
  change: ["✏️", "Change a number", "Changes the number in the block on that line, like how many steps."],
  move: ["↕️", "Move", "Moves the block on one line after another block, or into it."],
  delete: ["🗑️", "Delete a block", "Deletes the block on that line."],
  place: ["🧭", "Where the next block goes", "Moves the mark: after a block, inside one, out of one, or into “else”."],
  run: ["▶️", "Run and stop", "Runs the program, or stops the animal."],
  help: ["↩️", "Undo and help", "Takes back the last change, or names the blocks you can add."],
};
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
};
const EXAMPLES = 4; // shown on a card

function make(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

// a form as words and slots: "na riadku [a line] zmeň na [a number]"
function formLine(form) {
  return make(
    "span",
    { class: "voice-form" },
    ...form.split(" ").flatMap((part, i) => {
      const slot = /^\{(\w+)\}$/.exec(part)?.[1];
      const piece = slot ? make("span", { class: "voice-slot" }, t(SLOTS[slot] || slot)) : part;
      return i ? [" ", piece] : [piece];
    }),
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
    this.selected = "add";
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
    this.now = this.commands.sentences(); // what makes sense with the program as it is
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
    this.list.replaceChildren(
      ...SENTENCE_GROUPS.map((group) => {
        const [picture, name] = KINDS[group];
        const can = this.now.some((one) => one.group === group);
        const first = this.forms.find((one) => one.group === group && this.now.some((s) => s.form === one.form));
        const sample = first ? examplesOf(this.now.filter((s) => s.form === first.form))[0].text : this.forms.find((one) => one.group === group)?.form.replace(/\{\w+\}/g, "…") || "";
        const button = make(
          "button",
          { type: "button", class: `gallery-item voice-item${group === this.selected ? " selected" : ""}${can ? "" : " locked"}`, "data-key": group },
          make("span", { class: "gallery-chip" }, `${picture} ${t(name)}`),
          make("code", { class: "gallery-code" }, sample),
        );
        if (!can) button.title = t("Not now: the program has no block for it yet.");
        button.addEventListener("click", () => this.select(group));
        return button;
      }),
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

  select(group) {
    this.selected = group;
    for (const node of this.list.querySelectorAll(".gallery-item")) node.classList.toggle("selected", node.dataset.key === group);
    const [picture, name, meaning] = KINDS[group];
    const forms = this.forms.filter((one) => one.group === group);
    const now = this.now.filter((one) => one.group === group);
    const say = make("button", { type: "button", class: "gallery-say", title: t("Read it aloud"), "aria-label": t("Read it aloud") }, icon("speaker"));
    say.addEventListener("click", () => speak(`${t(name)}. ${t(meaning)}`, { force: true }));
    // the forms with slots ("[a line]"); the words said alone are shown as words
    const ways = make("ul", { class: "voice-forms" }, ...forms.map((one) => make("li", {}, formLine(one.form))));
    // examples from the program as it is now, one for each form that can be said now
    const examples = [];
    for (const one of forms) {
      examples.push(...examplesOf(now.filter((s) => s.form === one.form)));
      if (examples.length >= EXAMPLES) break;
    }
    const parts = [
      make("h3", {}, `${picture} ${t(name)}`, say),
      make("p", { class: "gallery-meaning" }, t(meaning)),
      make("h4", {}, t("How to say it")),
      ways,
      make("h4", {}, t("Now, for example")),
      examples.length
        ? make("ul", { class: "voice-examples" }, ...examples.map((one) => this.example(one)))
        : make("p", { class: "gallery-why" }, t("Not now: the program has no block for it yet.")),
    ];
    if (group === "add") parts.push(...this.blockWords(now));
    this.card.replaceChildren(...parts);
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
