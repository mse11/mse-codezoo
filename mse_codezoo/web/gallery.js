// The block and command gallery: one picture book of everything the child can use, opened
// with 📖 from the Blocks pane or the Python pane. Every card shows the block and the Python
// it becomes side by side, so the two always reflect each other: both come from the palette
// entry itself (blocks.js galleryEntries), and the code is printed by the engine from the
// block's IR, never written by hand. Opened from Blocks the block leads; from Python the code.

import { api } from "./api.js";
import { COMES_WITH, FOLD_OPEN, FOLD_SHUT, GALLERY_GROUPS, GALLERY_PARENT, GROUP_NAMES, createPreview, galleryEntries, iconImage } from "./blocks.js";
import { Watch } from "./debug.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { speak, voiceLabel } from "./speech.js";
import { highlightPython } from "./syntax.js";

// how the list is arranged: "level" (this level's blocks, then the later ones by module) or
// "groups" (every block by its group: questions, saying, loops…; the locked ones marked)
const VIEW_KEY = "codezoo.galleryView";
const VIEWS = [
  ["level", "📍", "This level"],
  ["groups", "🗂️", "By group"],
];

function savedView() {
  try {
    return localStorage.getItem(VIEW_KEY) === "groups" ? "groups" : "level";
  } catch {
    return "level";
  }
}
// an animal's own trick: shown only when the level's animal has it
const TRICKS = new Set(["swing", "climb", "slide", "hide", "build", "inventory", "sniff", "guard_ahead", "fly", "stretch", "reach", "roar", "push", "peek", "gallop", "smash", "scout", "look_around", "sprint", "swim", "jump", "drink", "charge"]);

// a block's name as on the block: its picture on a white disc (blocks.js iconImage), then its words
function blockName(entry) {
  const words = entry.words || entry.key;
  const text = make("span", { class: "chip-words" }, words);
  return entry.icon ? [make("img", { class: "chip-icon", src: iconImage(entry.icon), alt: "" }), text] : [text];
}

function make(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "html") node.innerHTML = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

// The code each entry becomes, printed by the engine: one program with every entry, cut
// back into pieces by the source map. If that fails (one odd entry), each on its own.
async function printEntries(entries) {
  const cut = (text, map, entry) => {
    const ids = entry.stmts.map((s) => s.id);
    const spans = ids.map((id) => map[id]).filter(Boolean);
    if (!spans.length) return "";
    const lines = text.split("\n");
    const from = Math.min(...spans.map((s) => s.line));
    const to = Math.max(...spans.map((s) => s.end_line || s.line));
    return lines.slice(from - 1, to).join("\n");
  };
  try {
    const printed = await api.print({ type: "Program", id: "gallery", body: entries.flatMap((e) => e.stmts) });
    for (const entry of entries) entry.code = cut(printed.text, printed.sourceMap, entry) || entry.python;
  } catch {
    await Promise.all(
      entries.map(async (entry) => {
        try {
          const printed = await api.print({ type: "Program", id: "gallery", body: entry.stmts });
          entry.code = printed.text.trimEnd();
        } catch {
          entry.code = entry.python;
        }
      }),
    );
  }
}

export class Gallery {
  // context(): {names, unlocked: [palette keys], modules: {key: module number}, typing: bool};
  // onUse(entry, typing) adds it
  constructor(dialog, { context, onUse }) {
    this.dialog = dialog;
    this.context = context;
    this.onUse = onUse;
    this.entries = [];
    this.selected = null;
    this.from = "blocks";
    this.preview = null;
    this.title = make("h2", { id: "gallery-title" });
    this.search = make("input", { type: "search", class: "gallery-search", autocomplete: "off", spellcheck: "false" });
    this.close = make("button", { type: "button", class: "gallery-close" }, "✕");
    // 🖨 a sheet of the cards shown (for a teacher: the blocks of a module, on paper)
    this.print = make("button", { type: "button", class: "gallery-print" }, "🖨");
    this.print.addEventListener("click", () => this.printSheet());
    // 📍 this level / 🗂️ by group: how the list is arranged
    this.view = savedView();
    this.viewSwitch = make("span", { class: "detail-switch gallery-view", role: "radiogroup" });
    for (const [value, picture] of VIEWS) {
      const option = make("button", { type: "button", role: "radio", "data-view": value }, picture);
      option.addEventListener("click", () => this.setView(value));
      this.viewSwitch.append(option);
    }
    // the groups and subgroups folded to their heading (a tap on one, or ▼/▶ above the
    // list for all at once); a folded group hides its subgroups too
    this.folded = new Set();
    this.fold = make("button", { type: "button", class: "fold-toggle gallery-fold" }, FOLD_OPEN);
    this.fold.addEventListener("click", () => this.setCollapsed(!this.isCollapsed()));
    // "filter levels" mode (openFilter): the level list keeps only levels that use the
    // picked blocks, all of them (AND) or any of them (OR)
    this.filter = null;
    this.filterBar = make("div", { class: "gallery-filter-bar" });
    this.filterBar.hidden = true;
    this.list = make("nav", { class: "gallery-list" });
    this.card = make("section", { class: "gallery-card", "aria-live": "polite" });
    this.blockBox = make("div", { class: "gallery-block" });
    dialog.replaceChildren(
      make("div", { class: "gallery-head" }, this.title, this.search, this.viewSwitch, this.print, this.close),
      this.filterBar,
      make("div", { class: "gallery-body" }, make("div", { class: "gallery-side" }, this.fold, this.list), this.card),
    );
    dialog.setAttribute("aria-labelledby", "gallery-title");
    this.close.addEventListener("click", () => dialog.close());

    // a tap on the backdrop (outside the box) closes it too
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    this.search.addEventListener("input", () => this.renderList());
  }

  // ▼/▶ above the list: every group and subgroup to its heading (their parent groups stay
  // open, so the subgroups' headings show), or all open again
  setCollapsed(on) {
    this.folded = on ? new Set(this.entries.map((e) => e.family)) : new Set();
    this.showFold();
    this.renderList();
  }

  isCollapsed() {
    const families = [...new Set(this.entries.map((e) => e.family))];
    return families.length > 0 && families.every((f) => this.folded.has(f) || this.folded.has(GALLERY_PARENT[f]));
  }

  // a search shows every block it finds, folded or not (a heading alone answers nothing)
  isFolded(key) {
    return !this.search.value.trim() && this.folded.has(key);
  }

  toggleFold(key) {
    if (!this.folded.delete(key)) this.folded.add(key);
    this.showFold();
    this.renderList();
  }

  // the ▼/▶ above the list: ▶ once every group is folded
  showFold() {
    const collapsed = this.isCollapsed();
    const words = collapsed ? "Expand: the blocks too" : "Collapse: only the groups";
    this.fold.textContent = collapsed ? FOLD_SHUT : FOLD_OPEN;
    this.fold.setAttribute("aria-expanded", String(!collapsed));
    this.fold.title = t(words);
    this.fold.setAttribute("aria-label", t(words));
  }

  // a group's or subgroup's heading: a tap folds its blocks away (▶) or opens them (▼)
  heading(tag, key, colour) {
    const open = !this.isFolded(key);
    const button = make(
      "button",
      { type: "button", class: "fold-head", "aria-expanded": String(open) },
      make("span", { class: "fold-mark", "aria-hidden": "true" }, open ? FOLD_OPEN : FOLD_SHUT),
      t(GROUP_NAMES[key] || key),
    );
    button.addEventListener("click", () => this.toggleFold(key));
    return make(tag, { style: `--c:${colour}` }, button);
  }

  setView(view) {
    this.view = view === "groups" ? "groups" : "level";
    try {
      localStorage.setItem(VIEW_KEY, this.view);
    } catch {
      // storage blocked: the choice lasts while the page is open
    }
    this.showView();
    this.renderList();
    this.list.querySelector(".gallery-item.selected")?.scrollIntoView({ block: "nearest" });
  }

  // the switch's words and which one is on (a cub sees only this level's blocks)
  showView() {
    if (this.cub) this.view = "level";
    this.viewSwitch.setAttribute("aria-label", t("Arrange the blocks"));
    for (const option of this.viewSwitch.children) {
      const [, picture, words] = VIEWS.find(([value]) => value === option.dataset.view);
      option.replaceChildren(`${picture} ${t(words)}`);
      option.setAttribute("aria-checked", String(option.dataset.view === this.view));
    }
  }

  // The catalog as the level list's filter: each block gets a ➕/✓ toggle and how many
  // levels use it. filter: {picks: Set of keys, mode: "and"|"or", counts: Map key -> levels,
  // matching(): how many levels the picks leave, onChange(): the picks or mode changed}
  async openFilter(filter) {
    await this.open({ from: "blocks", key: [...filter.picks][0] || null, filter });
  }

  // the bar over the list: all of them / any of them, how many levels, Clear
  renderFilterBar() {
    const filter = this.filter;
    if (!filter) return;
    const mode = make("span", { class: "detail-switch gallery-filter-mode", role: "radiogroup", "aria-label": t("Levels that use") });
    for (const [value, words] of [["and", "all of them (AND)"], ["or", "any of them (OR)"]]) {
      const option = make("button", { type: "button", role: "radio", "aria-checked": String(filter.mode === value) }, t(words));
      option.addEventListener("click", () => {
        filter.mode = value;
        this.filterChanged();
      });
      mode.append(option);
    }
    const count = filter.picks.size
      ? t("{n} levels", { n: filter.matching() })
      : t("Pick commands with ➕: the level list keeps only the levels that use them.");
    this.filterBar.replaceChildren(
      make("span", { class: "gallery-filter-name" }, `${t("Levels that use")}:`),
      mode,
      make("span", { class: "gallery-filter-count", "aria-live": "polite" }, count),
      // the picked ones: ✕ on one takes it out, "✕ Clear all" empties the filter
      make("span", { class: "command-picks" }, ...filter.chips(() => this.filterChanged())),
    );
  }

  filterChanged() {
    this.filter.onChange();
    this.renderFilterBar();
    this.renderList();
    // the open card's ➕/✓ follows
    const actions = this.card.querySelector(".gallery-actions");
    const entry = this.entries.find((e) => e.key === this.selected);
    if (actions && entry) actions.replaceWith(this.filterActions(entry));
  }

  // filter: the level list's filter (openFilter); without it, the plain catalog (📖)
  async open({ from = "blocks", key = null, word = null, filter = null } = {}) {
    this.from = from;
    this.filter = filter;
    this.dialog.classList.toggle("filtering", Boolean(filter));
    this.filterBar.hidden = !filter;
    const { names, unlocked, modules = {} } = this.context();
    const open = new Set(unlocked || []);
    const everything = galleryEntries(names);
    // the note over several lines comes with the # comment, False with True (blocks.js
    // COMES_WITH): each is open, and unlocks, with the block it comes with
    const companionOf = Object.fromEntries(Object.entries(COMES_WITH).flatMap(([key, with_]) => with_.map((w) => [w, key])));
    const keyOf = (entry) => companionOf[entry.key] || entry.key;
    for (const entry of everything) {
      entry.unlocked = !open.size || open.has(keyOf(entry));
      entry.module = modules[keyOf(entry)] || null; // the module that unlocks it
    }
    // other animals' tricks are not this level's business; a cub sees only their own blocks
    this.cub = document.documentElement.dataset.cub === "true";
    // filtering levels: every block, any animal's tricks too (one no level uses shows 0)
    this.entries = this.filter ? everything : everything.filter((e) => (this.cub ? e.unlocked : e.unlocked || !TRICKS.has(e.key)));
    this.title.textContent = this.filter ? `🧩 ${t("Filter the levels")}` : `📖 ${t("Blocks and commands")}`;
    this.renderFilterBar();
    this.search.placeholder = t("Find a block or a word");
    this.search.setAttribute("aria-label", t("Find a block or a word"));
    this.print.title = t("Print these cards");
    this.print.setAttribute("aria-label", t("Print these cards"));
    this.close.title = t("Close");
    this.close.setAttribute("aria-label", t("Close"));
    this.search.value = "";
    this.showView();
    this.showFold();
    if (!this.dialog.open) this.dialog.showModal();
    this.list.replaceChildren(make("p", { class: "gallery-wait" }, t("Loading...")));
    await printEntries(this.entries);
    const wanted =
      (key && this.entries.find((e) => e.key === key)) ||
      (word && this.findWord(word)) ||
      this.entries.find((e) => e.unlocked) ||
      this.entries[0];
    this.renderList();
    if (wanted) this.select(wanted.key);
  }

  // the entry whose code starts with (or names) this word: `while`, `step`, `append`
  findWord(word) {
    if (!word) return null;
    const starts = (e) => new RegExp(`^\\s*(\\w+\\.)?${word}\\b`).test(e.code || "");
    const names = (e) => new RegExp(`\\b${word}\\b`).test(e.code || "");
    return this.entries.find((e) => e.unlocked && starts(e)) || this.entries.find(starts) || this.entries.find((e) => e.unlocked && names(e)) || null;
  }

  matches(entry, query) {
    if (!query) return true;
    const parent = GROUP_NAMES[GALLERY_PARENT[entry.family]] || "";
    const hay = `${entry.words} ${entry.code} ${entry.meaning} ${entry.key} ${t(GROUP_NAMES[entry.family] || "")} ${parent && t(parent)}`.toLowerCase();
    return query.toLowerCase().split(/\s+/).every((part) => hay.includes(part));
  }

  renderList() {
    const query = this.search.value.trim();
    const section = (title, entries, later) => {
      const groups = GALLERY_GROUPS.map((family) => [family, entries.filter((e) => e.family === family)]).filter(([, list]) => list.length);
      if (!groups.length) return null;
      return make(
        "div",
        { class: `gallery-section${later ? " later" : ""}` },
        make("h3", {}, title),
        ...groups.map(([family, list]) =>
          make(
            "div",
            { class: "gallery-group" },
            this.heading("h4", family, list[0].colour),
            ...(this.isFolded(family) ? [] : list.map((entry) => this.item(entry))),
          ),
        ),
      );
    };
    const shown = this.entries.filter((e) => this.matches(e, query));
    if (this.view === "groups" || this.filter) {
      // every group, its blocks open in this level first, then the later ones by module
      const order = (e) => (e.unlocked ? 0 : e.module || 99);
      const groups = GALLERY_GROUPS.map((family) => [family, shown.filter((e) => e.family === family).sort((a, b) => order(a) - order(b))])
        .filter(([, list]) => list.length);
      // the animal's own commands: one group (its colour), their families as subgroups
      const parts = [];
      for (const [family, list] of groups) {
        const parent = GALLERY_PARENT[family];
        const items = this.isFolded(family) ? [] : list.map((entry) => this.item(entry));
        if (parent) {
          let box = parts.find((part) => part.dataset.parent === parent);
          if (!box) {
            box = make("div", { class: "gallery-group gallery-by-group", "data-parent": parent }, this.heading("h3", parent, list[0].colour));
            parts.push(box);
          }
          if (!this.isFolded(parent)) box.append(this.heading("h4", family, list[0].colour), ...items);
          continue;
        }
        parts.push(make("div", { class: "gallery-group gallery-by-group" }, this.heading("h3", family, list[0].colour), ...items));
      }
      this.list.replaceChildren(...(parts.length ? parts : [make("p", { class: "gallery-wait" }, t("Nothing found."))]));
      return;
    }
    // later ones by the module that unlocks them ("Module 6"), in order; unknown ones last
    const later = shown.filter((e) => !e.unlocked);
    const modules = [...new Set(later.map((e) => e.module))].sort((a, b) => (a ?? 99) - (b ?? 99));
    const parts = [
      section(t("In this level"), shown.filter((e) => e.unlocked), false),
      ...modules.map((n) => section(`🔒 ${n ? t("Module {n}", { n }) : t("Later")}`, later.filter((e) => e.module === n), true)),
    ].filter(Boolean);
    this.list.replaceChildren(...(parts.length ? parts : [make("p", { class: "gallery-wait" }, t("Nothing found."))]));
  }

  item(entry) {
    const first = (entry.code || entry.python || "").split("\n")[0];
    const button = make(
      "button",
      { type: "button", class: `gallery-item${entry.key === this.selected ? " selected" : ""}`, style: `--c:${entry.colour}`, "data-key": entry.key },
      make("span", { class: "gallery-chip" }, ...blockName(entry)),
      make("code", { class: "gallery-code" }, first),
    );
    if (this.filter) return this.filterRow(entry, button);
    // arranged by group, a block that isn't open yet says when it opens
    if (!entry.unlocked && this.view === "groups") {
      button.classList.add("locked");
      button.append(make("span", { class: "gallery-lock" }, entry.module ? `🔒 ${entry.module}` : "🔒"));
    }
    if (!entry.unlocked) button.title = entry.module ? t("This one unlocks in module {n}.", { n: entry.module }) : t("This one unlocks in a later level.");
    button.addEventListener("click", () => {
      this.select(entry.key);
      if (this.cub) speak(this.spoken(entry), { force: true }); // a cub hears what they tapped
    });
    return button;
  }

  // filtering levels: the block, how many levels use it, and ➕ (✓ once picked)
  filterRow(entry, button) {
    button.addEventListener("click", () => this.select(entry.key));
    const picked = this.filter.picks.has(entry.key);
    const toggle = make(
      "button",
      {
        type: "button",
        class: `gallery-pick${picked ? " on" : ""}`,
        "aria-pressed": String(picked),
        title: picked ? t("Take it out of the filter") : t("Add it to the filter"),
        "aria-label": `${picked ? t("Take it out of the filter") : t("Add it to the filter")}: ${entry.words || entry.key}`,
      },
      picked ? "✓" : "➕",
    );
    toggle.addEventListener("click", () => {
      if (!this.filter.picks.delete(entry.key)) this.filter.picks.add(entry.key);
      this.filterChanged();
    });
    const uses = this.filter.counts.get(entry.key) || 0;
    button.append(make("span", { class: "gallery-uses", title: t("Levels that use it") }, String(uses)));
    return make("div", { class: `gallery-row${picked ? " picked" : ""}${uses ? "" : " unused"}` }, button, toggle);
  }

  // the card's buttons while filtering levels: ➕ add to the filter / ✓ take it out
  filterActions(entry) {
    const picked = this.filter.picks.has(entry.key);
    const toggle = make(
      "button",
      { type: "button", class: `gallery-use${picked ? "" : " primary"}`, "aria-pressed": String(picked) },
      picked ? `✓ ${t("Take it out of the filter")}` : `➕ ${t("Add it to the filter")}`,
    );
    toggle.addEventListener("click", () => {
      if (!this.filter.picks.delete(entry.key)) this.filter.picks.add(entry.key);
      this.filterChanged();
    });
    const uses = this.filter.counts.get(entry.key) || 0;
    return make(
      "div",
      { class: "gallery-actions" },
      toggle,
      make("span", { class: "gallery-why" }, t("Levels that use it: {n}", { n: uses })),
    );
  }

  // what 🔊 says: the block's words, then what it does (no code: it reads oddly aloud)
  spoken(entry) {
    return `${entry.words || entry.key}. ${entry.meaning || ""}`;
  }

  // the cards shown (after a search, too) as a sheet for paper: block words, code, meaning
  printSheet() {
    const shown = new Set([...this.list.querySelectorAll(".gallery-item")].map((node) => node.dataset.key));
    const sheet = make("div", { id: "gallery-print" }, make("h1", {}, `📖 ${t("Blocks and commands")}`));
    let heading = null;
    // this level's blocks first, then by the module that unlocks them (unknown ones last)
    const order = (e) => (e.unlocked ? 0 : e.module || 99);
    const cards = this.entries.filter((e) => shown.has(e.key)).sort((a, b) => order(a) - order(b));
    for (const entry of cards) {
      const section = entry.unlocked ? t("In this level") : entry.module ? t("Module {n}", { n: entry.module }) : t("Later");
      if (section !== heading) {
        heading = section;
        sheet.append(make("h2", {}, section));
      }
      sheet.append(
        make(
          "div",
          { class: "print-card", style: `--c:${entry.colour}` },
          make("span", { class: "gallery-chip" }, ...blockName(entry)),
          make("pre", { class: "print-code" }, entry.code || entry.python || ""),
          make("p", {}, entry.meaning || ""),
        ),
      );
    }
    document.getElementById("gallery-print")?.remove();
    document.body.append(sheet);
    document.documentElement.classList.add("printing-gallery");
    this.dialog.close(); // a modal dialog would print on top of everything
    const done = () => {
      document.documentElement.classList.remove("printing-gallery");
      sheet.remove();
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  // ▶ the example plays once: the code runs (in this level's world, nothing is recorded), and
  // the card's code shows the debugger's ▶ on the line that runs next and the values beside
  // the lines that ran, one step at a time
  async playExample(entry, pre, button) {
    const token = (this.playing = (this.playing || 0) + 1);
    const { levelId } = this.context();
    const source = entry.code || entry.python || "";
    if (!levelId || !source) return;
    button.disabled = true;
    let run;
    try {
      run = await api.run(levelId, `${source}\n`, undefined, 0);
    } catch {
      button.disabled = false;
      return;
    }
    const lines = source.split("\n");
    const watch = new Watch();
    const draw = (index) => {
      const next = run.steps?.[index]?.line || 0;
      pre.replaceChildren(
        ...lines.map((text, i) => {
          const line = i + 1;
          const value = watch.lines.get(line);
          return make(
            "div",
            { class: `play-line${line === next ? " next" : ""}` },
            make("span", { class: "play-arrow", "aria-hidden": "true" }, line === next ? "▶" : ""),
            make("span", { html: highlightPython(text).replace(/\n $/, "") }),
            value ? make("span", { class: "code-value" }, value) : "",
          );
        }),
      );
    };
    draw(0);
    for (const [index, step] of (run.steps || []).entries()) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      if (token !== this.playing || !this.dialog.open) return;
      watch.apply(step, index + 1);
      draw(index + 1);
    }
    button.disabled = false;
  }

  select(key) {
    const entry = this.entries.find((e) => e.key === key);
    if (!entry) return;
    this.selected = key;
    this.playing = (this.playing || 0) + 1; // another card: an example still playing stops
    for (const node of this.list.querySelectorAll(".gallery-item")) node.classList.toggle("selected", node.dataset.key === key);
    this.list.querySelector(".gallery-item.selected")?.scrollIntoView({ block: "nearest" });
    const { typing } = this.context();
    const code = make("pre", { class: "gallery-python", html: highlightPython(entry.code || entry.python || "").replace(/\n $/, "") });
    const parts = this.from === "code" ? [code, this.blockBox] : [this.blockBox, code];
    // a block of a later module can be added too: to try it out, or for a teacher to show it
    const canUse = typing || entry.statement;
    // its tooltip also names the voice that reads (the natural voice or this computer's own)
    const say = make("button", { type: "button", class: "gallery-say", title: `${t("Read it aloud")}
${voiceLabel()}`, "aria-label": t("Read it aloud") }, icon("speaker"));
    say.addEventListener("click", () => speak(this.spoken(entry), { force: true }));
    const use = make("button", { type: "button", class: "gallery-use primary" }, typing ? `✏️ ${t("Write it in my code")}` : `➕ ${t("Add it to my program")}`);
    use.disabled = !canUse;
    use.addEventListener("click", () => {
      if (this.onUse(entry, typing)) this.dialog.close();
    });
    const later = entry.module ? t("This one unlocks in module {n}.", { n: entry.module }) : t("This one unlocks in a later level.");
    const why = !canUse
      ? t("This block goes into a socket of another block, so it can't stand on its own.")
      : !entry.unlocked
        ? `${later} ${t("You can still try it out now.")}`
        : "";
    // a block that can stand on its own can show what it does
    const play = make("button", { type: "button", class: "gallery-play" }, `▶ ${t("Play the example")}`);
    play.hidden = !entry.statement;
    play.addEventListener("click", () => this.playExample(entry, code, play));
    // filtering levels: the card adds the block to the filter (or takes it out) and says
    // how many levels use it, instead of adding it to the program
    const actions = this.filter
      ? this.filterActions(entry)
      : make("div", { class: "gallery-actions" }, use, play, why ? make("span", { class: "gallery-why" }, why) : "");
    this.card.replaceChildren(
      make("h3", { style: `--c:${entry.colour}` }, ...blockName(entry), say),
      ...parts,
      make("p", { class: "gallery-meaning" }, entry.meaning || ""),
      actions,
    );
    this.preview ||= createPreview(this.blockBox);
    this.preview.resize();
    this.preview.show(key);
  }
}
