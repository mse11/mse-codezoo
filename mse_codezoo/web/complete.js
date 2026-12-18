// Suggestions while a child types Python: "st" offers step(1), and so does the block's own
// word ("kr" for "krok"). Only what this level has is offered, with the program's own names.
//
// What is put in has holes to type over, ‹like this›; the first one is selected. Tab or a tap
// takes a suggestion; Enter does only once ↓ went into the list, else it is a new line as ever.
//
// suggest() knows no page, so tests run it in Node; Completer is the list at the cursor.

import { ADDS, QUESTIONS, WORDS } from "./commands.js";
import { highlightPython } from "./syntax.js";

// palette entry (blocks.js PALETTE) -> the Python it is. "@name" is a command an animal may
// have its own name for. ROWS: a line of its own; VALUES: inside a line; DOTTED: after a dot.
export const ROWS = {
  step: "@step(‹1›)", turn_left: "@turn_left()", turn_right: "@turn_right()", grab: "@grab()",
  say: '@say("‹Yum!›")', print: 'print("‹hello›")',
  for_range: "for i in range(‹3›):\n    ", for_each: "for item in ‹›:\n    ",
  while: "while ‹›:\n    ", if: "if ‹›:\n    ", if_else: "if ‹›:\n    \nelse:\n    ",
  break: "break", continue: "continue",
  def: "def ‹hop›():\n    ", return: "return ‹›", yield: "yield ‹1›",
  try: "try:\n    ‹›\nexcept Exception:\n    ", raise: 'raise ValueError("‹oops›")',
  import: "import ‹math›", global: "global ‹count›",
  class: "class ‹Dog›:\n    ", async_def: "async def ‹hop›():\n    ", await: "await ‹›",
  with: 'with open("‹log.txt›") as log:\n    ', match: "match ‹›:\n    case ",
  ...Object.fromEntries(
    ["swing", "climb", "slide", "hide", "roar", "push", "smash", "sprint", "jump", "drink", "charge"].map((name) => [name, `@${name}()`]),
  ),
  fly: "@fly(‹2›)", stretch: "@stretch(‹0›)", gallop: "@gallop(‹3›)", swim: "@swim(‹1›)",
  build: '@build("‹oak›")', dance: 'dance("‹hop›")', play: 'play("‹C›", 1)', drum: 'drum("‹boom›")', rest: "rest(‹1›)",
};
export const VALUES = {
  ...Object.fromEntries(
    ["is_blocked", "item_here", "item_ahead", "guard_ahead", "inventory", "sniff", "peek", "scout", "look_around"].map((name) => [name, `@${name}()`]),
  ),
  reach: "await @reach(‹0›)",
  not: "not ‹›", logic: "and ‹›", or: "or ‹›", bool: "True", false: "False",
  for_range: "range(‹3›)", len: "len(‹›)", str: "str(‹›)", lambda: "lambda x: ‹x›",
};
export const DOTTED = {
  append: ["append(‹1›)"], get: ['get(‹"oak"›, 0)'], items: ["items()"],
  text_method: ["upper()", "lower()"],
};
const MOST = 6; // longer lists aren't read

// small letters without accents: "vlavo" finds "vľavo"
const plain = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const named = (code, names) => code.replace(/@(\w+)/g, (_, name) => names[name] || name);

// whether the end of this text is inside a comment or a text in quotes
function insideText(before) {
  const rest = before.replace(
    /"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:[^"\\\n]|\\.)*["\n]|'(?:[^'\\\n]|\\.)*['\n]|#[^\n]*\n/g,
    (one) => (/^("""|''')/.test(one) && (one.length < 6 || !one.endsWith(one.slice(0, 3))) ? "#" : " "),
  );
  return /["'#]/.test(rest);
}

// the names the program made itself: [{name, kind: "function" | "variable", code}]
function ownNames(text) {
  const found = new Map();
  for (const [, name, inputs] of text.matchAll(/\bdef\s+([A-Za-z_]\w*)\s*\(([^)\n]*)/g)) {
    found.set(name, { name, kind: "function", code: inputs.trim() ? `${name}(‹›)` : `${name}()` });
    for (const one of inputs.split(",")) variable(one.match(/^\s*\**([A-Za-z_]\w*)/)?.[1]);
  }
  for (const [, names] of text.matchAll(/^[ \t]*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*=(?!=)/gm)) names.split(",").forEach((one) => variable(one.trim()));
  for (const [, names] of text.matchAll(/\bfor\s+([\w\s,]+?)\s+in\b/g)) names.split(",").forEach((one) => variable(one.trim()));
  return [...found.values()];
  function variable(name) {
    if (name && !found.has(name)) found.set(name, { name, kind: "variable", code: name });
  }
}

// What fits at the cursor: {from, items: [{code, key?, kind?, words?}]}, the word being typed
// starting at `from`; null when there is nothing to say.
// blocks: [{key, words}] the level's palette entries with the words on the block
// names: the animal's own command names; empty: also before a first letter (a hole)
export function suggest({ text, at, blocks, names = {}, lang = "en", empty = false }) {
  const before = text.slice(0, at);
  const after = text.slice(at).split("\n", 1)[0];
  const word = /[\p{L}_][\p{L}\p{N}_]*$/u.exec(before)?.[0] || "";
  const from = at - word.length;
  if ((!word && !empty) || /^[\p{L}\p{N}_(]/u.test(after) || /\d$/.test(before.slice(0, from))) return null;
  if (insideText(before)) return null;
  const line = before.slice(before.lastIndexOf("\n") + 1, from);
  if (/\b(def|class|for|import|from|as|global|nonlocal)\s+$/.test(line)) return null; // a name of their own choice
  const dotted = /[\p{L}\p{N}_)\]"']\.$/u.test(line);
  const first = line.trim() === "";
  // after a whole value only "and" and "or" go on: "item_here() |"
  const joins = /[\p{L}\p{N}_)\]"'}]\s*$/u.test(line) && !/\b(if|elif|while|not|and|or|in|is|return|yield|await|lambda|print|else|assert|raise)\s*$/.test(line);
  const asks = /\b(if|elif|while|not|and|or)\s*$/.test(line); // a question fits best

  const all = [];
  const add = (code, more) => all.push({ code: named(code, names), ...more });
  for (const { key, words = "" } of blocks) {
    const entry = { key, words };
    if (dotted) for (const code of DOTTED[key] || []) add(code, entry);
    else if (first) {
      // a block over several lines needs the line for itself
      if (ROWS[key] && !(ROWS[key].includes("\n") && after.trim())) add(ROWS[key], entry);
      if (key === "if_else" && !after.trim()) for (const code of ["else:\n    ", "elif ‹›:\n    "]) add(code, { key, words: "" });
    } else if (VALUES[key] && joins === /^(and|or) /.test(VALUES[key])) add(VALUES[key], entry);
  }
  if (!dotted && !joins) {
    // without the word being typed: it isn't a name yet
    for (const own of ownNames(`${text.slice(0, from)} ${text.slice(at)}`)) all.push({ code: own.code, kind: own.kind });
  }

  const typed = plain(word);
  const said = (key) => {
    const id = Object.keys(ADDS).find((one) => ADDS[one] === key) || Object.keys(QUESTIONS).find((one) => QUESTIONS[one] === key);
    return (WORDS[lang] || WORDS.en)[id] || [];
  };
  const rank = (one) => {
    if (!typed) return asks && Object.values(QUESTIONS).includes(one.key) ? 0 : one.kind ? 1 : 2;
    if (one.code.startsWith(word)) return 0;
    if (plain(one.code).startsWith(typed)) return 1;
    // the words on the block, from two letters: one letter would fit half of them
    const words = [...plain(one.words || "").split(/[^\p{L}\p{N}]+/u), ...(one.key ? said(one.key).map(plain) : [])];
    return typed.length > 1 && words.some((each) => each.startsWith(typed)) ? 2 : 9;
  };
  const seen = new Set();
  const items = all
    .filter((one) => word || one.key !== "for_range" || /\bin\s*$/.test(line)) // range() isn't a condition
    .map((one) => ({ ...one, rank: rank(one) }))
    .filter((one) => one.rank < 9 && one.code !== word && !seen.has(one.code) && seen.add(one.code))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MOST)
    .map(({ rank: _, ...one }) => one);
  return items.length ? { from, items } : null;
}

// The text to put in, its lines indented like the one it goes into, and the part to select
export function filled(code, indent = "") {
  const text = code.replace(/\n/g, `\n${indent}`);
  const start = text.indexOf("‹");
  const end = text.indexOf("›") - 1;
  const bare = text.replace(/[‹›]/g, "");
  return start < 0 ? { text: bare, start: bare.length, end: bare.length } : { text: bare, start, end };
}

// The list at the cursor of one textarea, and the keys that write Python's layout: a new line
// keeps its indent (deeper after a colon), Backspace takes a whole indent.
// context(): {blocks, names, lang}; picture(key): the block's picture or null; t: i18n.js
export class Completer {
  constructor(textarea, { context, picture = () => null, t = (text) => text }) {
    this.area = textarea;
    this.context = context;
    this.picture = picture;
    this.t = t;
    this.found = null;
    this.active = -1; // -1: ↓ didn't go into the list yet
    this.let = -1; // where a word starts whose list was closed with Esc
    this.filling = false; // a hole was just put in: Enter and Tab leave it, not cut its line
    this.list = document.createElement("ul");
    this.list.id = `${textarea.id}-suggestions`;
    this.list.className = "suggestions";
    this.list.setAttribute("role", "listbox");
    this.list.hidden = true;
    document.body.append(this.list);
    textarea.setAttribute("aria-autocomplete", "list");
    textarea.setAttribute("aria-controls", this.list.id);

    textarea.addEventListener("keydown", (event) => this.key(event));
    // a closing bracket or quote that is there already: typed again, it is only passed
    textarea.addEventListener("beforeinput", (event) => {
      const at = textarea.selectionStart;
      if (!this.filling || at !== textarea.selectionEnd || !/^[)"]$/.test(event.data || "") || textarea.value[at] !== event.data) return;
      event.preventDefault();
      textarea.setSelectionRange(at + 1, at + 1);
      this.close();
    });
    // not for text put in by the page itself (its event has no inputType)
    textarea.addEventListener("input", (event) => (event.inputType ? this.look() : this.close()));
    textarea.addEventListener("blur", () => this.close());
    textarea.addEventListener("scroll", () => this.close());
    textarea.addEventListener("pointerdown", () => {
      this.filling = false;
      this.close();
    });
    window.addEventListener("resize", () => this.close());
    // the cursor stays in the code while the list is tapped
    this.list.addEventListener("pointerdown", (event) => event.preventDefault());
    this.list.addEventListener("mousedown", (event) => event.preventDefault());
    this.list.addEventListener("click", (event) => {
      const row = event.target.closest("[role=option]");
      if (row) this.take([...this.list.children].indexOf(row));
    });
  }

  // put in as if typed, so Ctrl+Z takes it back
  write(text, from = this.area.selectionStart, to = this.area.selectionEnd) {
    this.area.setSelectionRange(from, to);
    const done = text ? document.execCommand("insertText", false, text) : document.execCommand("delete");
    if (done) return;
    this.area.setRangeText(text, from, to, "end");
    this.area.dispatchEvent(new Event("input"));
  }

  look({ empty = false } = {}) {
    const { area } = this;
    const none = area.readOnly || area.selectionStart !== area.selectionEnd;
    const found = none ? null : suggest({ text: area.value, at: area.selectionStart, ...this.context(), empty });
    if (!found || found.from === this.let) return this.close({ keep: Boolean(found) });
    this.let = -1;
    this.found = found;
    this.show();
  }

  close({ keep = false } = {}) {
    if (!keep) this.let = -1;
    this.found = null;
    this.active = -1;
    this.list.hidden = true;
    this.area.removeAttribute("aria-activedescendant");
  }

  show() {
    const { t } = this;
    this.active = -1;
    this.area.removeAttribute("aria-activedescendant");
    this.list.setAttribute("aria-label", t("Suggestions"));
    this.list.replaceChildren(
      ...this.found.items.map((one, i) => {
        const row = document.createElement("li");
        row.id = `${this.list.id}-${i}`;
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", "false");
        const icon = document.createElement("span");
        icon.className = "suggestion-icon";
        const source = one.key && this.picture(one.key);
        if (source) icon.append(Object.assign(document.createElement("img"), { src: source, alt: "" }));
        const code = document.createElement("code");
        code.innerHTML = highlightPython(shown(one.code)).trim(); // escapes the text itself
        const words = document.createElement("span");
        words.className = "suggestion-words";
        words.textContent = one.kind === "function" ? t("your function") : one.kind ? t("your variable") : told(one);
        row.append(icon, code, words);
        if (!i) row.append(Object.assign(document.createElement("kbd"), { textContent: "Tab" }));
        return row;
      }),
    );
    this.list.hidden = false;
    this.place();
  }

  // under the word being typed, or over it when there is no room
  place() {
    const { area, list } = this;
    const style = getComputedStyle(area);
    const before = area.value.slice(0, this.found.from);
    const line = before.slice(before.lastIndexOf("\n") + 1).replace(/\t/g, "    ");
    this.measure ||= document.createElement("canvas").getContext("2d");
    this.measure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const box = area.getBoundingClientRect();
    const height = parseFloat(style.lineHeight);
    const top = box.top + parseFloat(style.paddingTop) + (before.split("\n").length - 1) * height - area.scrollTop;
    const left = box.left + parseFloat(style.paddingLeft) + this.measure.measureText(line).width - area.scrollLeft;
    const under = top + height + 4;
    const fits = under + list.offsetHeight <= window.innerHeight - 4;
    list.style.top = `${fits ? under : Math.max(4, top - list.offsetHeight - 4)}px`;
    list.style.left = `${Math.max(4, Math.min(left, window.innerWidth - list.offsetWidth - 4))}px`;
  }

  move(by) {
    const rows = [...this.list.children];
    this.active = (this.active + by + rows.length) % rows.length;
    rows.forEach((row, i) => row.setAttribute("aria-selected", String(i === this.active)));
    this.area.setAttribute("aria-activedescendant", rows[this.active].id);
  }

  take(index) {
    const { area, found } = this;
    const { code } = found.items[index];
    const { from } = found;
    const start = area.value.lastIndexOf("\n", from - 1) + 1;
    const indent = /^[ \t]*/.exec(area.value.slice(start, from))[0];
    const put = filled(code, indent);
    this.write(put.text, from, area.selectionEnd);
    area.setSelectionRange(from + put.start, from + put.end);
    // a value taken into a hole ("if item_here()|:") leaves the rest of that line to finish too
    this.filling = this.filling || code.includes("‹");
    this.close();
    if (code.includes("‹›")) this.look({ empty: true });
  }

  // out of a filled-in hole: into the empty line under the colon, or to the line's end
  // (true: there is nothing more to do)
  leave() {
    const { area } = this;
    const at = area.selectionEnd;
    const [rest, next] = area.value.slice(at).split("\n", 2);
    this.filling = false;
    const end = at + rest.length;
    if (rest.trimEnd().endsWith(":") && next && !next.trim()) {
      area.setSelectionRange(end + 1 + next.length, end + 1 + next.length);
      return true;
    }
    area.setSelectionRange(end, end);
    return false;
  }

  key(event) {
    const { area } = this;
    if (area.readOnly || event.isComposing || event.defaultPrevented) return;
    const bare = !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
    if (event.ctrlKey && event.code === "Space") {
      event.preventDefault();
      this.let = -1;
      return this.look({ empty: true });
    }
    if (!bare) return;
    const { key } = event;
    if (this.found) {
      if (key === "ArrowDown" || (key === "ArrowUp" && this.active >= 0)) {
        event.preventDefault();
        return this.move(key === "ArrowDown" ? 1 : -1);
      }
      if (key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.let = this.found.from;
        return this.close({ keep: true });
      }
      if (key === "Tab" || (key === "Enter" && this.active >= 0)) {
        event.preventDefault();
        return this.take(Math.max(0, this.active));
      }
    }
    if (/^(Arrow|Home|End|Page)/.test(key)) {
      if (key !== "ArrowLeft" && key !== "ArrowRight") this.filling = false;
      return this.close();
    }
    const at = area.selectionStart;
    const picked = at !== area.selectionEnd;
    if (key === "Tab" && this.filling) {
      event.preventDefault();
      this.close();
      return void this.leave();
    }
    const line = area.value.slice(area.value.lastIndexOf("\n", at - 1) + 1, at);
    if (key === "Enter") {
      event.preventDefault();
      this.close();
      if (this.filling && this.leave()) return;
      const end = area.selectionEnd;
      const whole = area.value.slice(area.value.lastIndexOf("\n", area.selectionStart - 1) + 1, area.selectionStart);
      const deeper = /:\s*(#.*)?$/.test(whole) ? "    " : "";
      this.write(`\n${/^[ \t]*/.exec(whole)[0]}${deeper}`, area.selectionStart, end);
    } else if (key === "Backspace" && !picked && /^ +$/.test(line)) {
      event.preventDefault();
      this.write("", at - (((line.length - 1) % 4) + 1), at);
    }
  }
}

// a suggestion in one line: "for i in range(3):"
const shown = (code) => filled(code.replace("‹›", "…")).text.split("\n")[0].trimEnd() + (code.includes("\nelse:") ? " else:" : "");

// the words on the block beside it, the gap for a number as "…"; nothing when they only say the
// code again ("not")
function told({ code, words }) {
  const said = words.replace(/\s*\([^)]*\)/g, "").replace(/ -(?=\p{L})/gu, " …-").trim();
  return said === /^\w*/.exec(code)[0] ? "" : said;
}
