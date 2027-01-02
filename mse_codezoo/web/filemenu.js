// The list under a file's name in a pane's title (filetabs.js), with ➕ and ⋯: a child's own helper
// file is added, renamed or deleted here, and kept in 🧰 "My tricks" (tricks.js) to add it in
// other levels. A name is made one Python can import ("Moje triky" -> moje_triky).

import { t } from "./i18n.js";

const MOST_FILES = 5; // as many as the engine takes (server.py MAX_MODULES)
const LONGEST = 24;

export function fileName(words) {
  return words
    .replace(/\.py\s*$/i, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[_\d]+|_+$/g, "")
    .slice(0, LONGEST);
}

function make(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

// taken(name): a file is called so; count(): the child's files now; add(name, text), rename(from,
// to), remove(name); text(name): what is in it; tricks: the kept files, keep(name) and
// forget(name) put one in and out, isTrick(name): this open file is one; copy(name, to): a file of
// the level as one of the child's
export function setupFileMenu({ taken, count, add, rename, remove, text, tricks, keep, forget, isTrick, copy }) {
  let reserved = new Set(); // Python's own words and modules
  let opener = null; // the button the panel is open for
  let shut = { button: null, at: 0 }; // and the one it was closed for, when
  const panel = make("div", { class: "voice-panel file-panel", popover: "auto", role: "dialog" });
  document.body.append(panel);
  panel.addEventListener("beforetoggle", (event) => {
    if (event.newState === "open") return opener?.setAttribute("aria-expanded", "true");
    opener?.setAttribute("aria-expanded", "false");
    shut = { button: opener, at: performance.now() };
  });

  const problem = (name) => {
    if (!name) return t("Type a name with letters, like moves.");
    if (reserved.has(name)) return t("Python already uses the name {name}. Pick another one.", { name });
    if (taken(name)) return t("There already is a file called {name}.py.", { name });
    if (tricks.has(name)) return t("My tricks already has {name}.py.", { name });
    return "";
  };

  // a name and its button; done(name) when it is a good one
  function nameForm(value, label, done) {
    const input = make("input", { type: "text", maxlength: "40", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": t("File name") });
    input.value = value;
    const wrong = make("p", { class: "file-wrong", role: "alert" });
    const form = make("form", { class: "file-form" }, make("span", { class: "file-field" }, input, ".py"), make("button", { class: "small" }, label), wrong);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = fileName(input.value);
      if (value && name === value) return panel.hidePopover();
      wrong.textContent = problem(name);
      if (wrong.textContent) return input.focus();
      panel.hidePopover();
      done(name);
    });
    return form;
  }

  function open(button, title, ...content) {
    panel.replaceChildren(make("p", { class: "voice-name" }, title), ...content);
    panel.setAttribute("aria-label", title);
    opener = button;
    if (!panel.matches(":popover-open")) panel.showPopover();
    const at = button.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(at.left, innerWidth - panel.offsetWidth - 8))}px`;
    const below = at.bottom + 6;
    panel.style.top = `${Math.max(8, below + panel.offsetHeight > innerHeight - 8 ? at.top - panel.offsetHeight - 6 : below)}px`;
    panel.querySelector("input")?.focus();
  }

  // the kept files: a tap adds one to this level
  function drawer() {
    const box = make("div", { class: "trick-drawer" }, make("p", { class: "voice-name" }, `🧰 ${t("My tricks")}`));
    const names = tricks.names();
    if (!names.length) box.append(make("p", { class: "hint" }, t("Empty. Keep a file with ⋯ and use it in other levels too.")));
    for (const name of names) {
      const use = make("button", { type: "button", class: "small trick-use" }, `➕ ${name}.py`);
      use.disabled = taken(name) || count() >= MOST_FILES;
      use.title = taken(name) ? t("There already is a file called {name}.py.", { name }) : t("Add {name}.py to this level", { name });
      const wrong = make("p", { class: "file-wrong", role: "alert" });
      use.addEventListener("click", () => {
        add(name, { trick: true }).then(
          () => panel.hidePopover(),
          (error) => (wrong.textContent = error.message),
        );
      });
      const bin = make("button", { type: "button", class: "small" }, "🗑️");
      bin.title = t("Take {name}.py out of My tricks", { name });
      bin.setAttribute("aria-label", bin.title);
      bin.addEventListener("click", () => {
        if (!window.confirm(t("Take {name}.py out of My tricks? Other levels can't use it any more.", { name }))) return;
        panel.hidePopover();
        forget(name);
      });
      box.append(make("div", { class: "trick-row" }, use, bin, wrong));
    }
    return box;
  }

  const openNew = (plus) => {
    if (count() >= MOST_FILES) return open(plus, t("New file"), make("p", {}, t("There is room for {n} files. Delete one first.", { n: MOST_FILES })), drawer());
    open(
      plus,
      t("New file"),
      nameForm("", t("Add"), (name) => add(name)),
      make("p", { class: "hint" }, t("Teach commands in it, then bring them into your program: from moves import hop")),
      drawer(),
    );
  };

  function keepSwitch(name) {
    const on = isTrick(name);
    const wrong = make("p", { class: "file-wrong", role: "alert" });
    const words = make("span", { class: "snd-toggle-text" }, make("span", { class: "snd-toggle-name" }, t("Keep in My tricks")), make("span", { class: "snd-toggle-hint" }, t("use it in other levels too")));
    const button = make(
      "button",
      { type: "button", role: "switch", class: "snd-toggle", "aria-checked": String(on) },
      make("span", { class: "snd-toggle-icon", "aria-hidden": "true" }, "🧰"),
      words,
      make("span", { class: "snd-toggle-knob", "aria-hidden": "true" }),
    );
    button.addEventListener("click", () => {
      if (on) {
        if (!window.confirm(t("Take {name}.py out of My tricks? Other levels can't use it any more.", { name }))) return;
        panel.hidePopover();
        forget(name);
      } else if (tricks.has(name)) {
        wrong.textContent = t("My tricks already has {name}.py.", { name });
      } else {
        button.disabled = true;
        keep(name).then(
          () => panel.hidePopover(),
          (error) => {
            button.disabled = false;
            wrong.textContent = error.message;
          },
        );
      }
    });
    return [button, wrong];
  }

  const openFile = (more, name) => {
    const trick = isTrick(name); // it stays in the drawer
    const bin = make("button", { type: "button", class: "small" }, trick ? `✖️ ${t("Take out of this level")}` : `🗑️ ${t("Delete")}`);
    bin.addEventListener("click", () => {
      if (!trick && text(name).trim() && !window.confirm(t("Delete {name}.py? This can't be undone.", { name }))) return;
      panel.hidePopover();
      remove(name);
    });
    open(more, `${trick ? "🧰" : "📄"} ${name}.py`, nameForm(name, t("Rename"), (to) => rename(name, to)), ...keepSwitch(name), bin);
  };

  return {
    // ✏️ on a file of the level
    offerCopy(button, name) {
      let to = `my_${name}`.slice(0, LONGEST);
      for (let n = 2; taken(to) || tricks.has(to); n++) to = `${`my_${name}`.slice(0, LONGEST - 3)}_${n}`;
      if (count() >= MOST_FILES) return open(button, `🔒 ${name}.py`, make("p", {}, t("There is room for {n} files. Delete one first.", { n: MOST_FILES })));
      const go = make("button", { type: "button", class: "small" }, `✏️ ${t("Make my copy")}`);
      const wrong = make("p", { class: "file-wrong", role: "alert" });
      go.addEventListener("click", () => {
        copy(name, to).then(
          () => panel.hidePopover(),
          (error) => (wrong.textContent = error.message),
        );
      });
      open(button, `🔒 ${name}.py`, make("p", {}, t("This file belongs to the level and stays as it is. You can change a copy of it: {name}.py. Your program will use the copy.", { name: to })), go, wrong);
      go.focus();
    },
    // the list of a file button: items [{name, label, title, checked}], onPick(name); canAdd: with
    // ➕; own: the child's own file it shows, with ⋯
    pick(button, { items, onPick, canAdd, own }) {
      if (shut.button === button && performance.now() - shut.at < 250) return; // this click closed it
      const list = make("div", { class: "file-items", role: "menu" });
      for (const { name, label, title, checked } of items) {
        const item = make("button", { type: "button", class: "file-item", role: "menuitemradio", "aria-checked": String(checked) }, label);
        if (title) item.title = title;
        item.addEventListener("click", () => {
          panel.hidePopover();
          onPick(name);
        });
        list.append(item);
      }
      const extra = (words, go) => {
        const item = make("button", { type: "button", class: "file-item", role: "menuitem" }, words);
        item.addEventListener("click", go);
        return item;
      };
      if (canAdd || own) list.append(make("hr"));
      if (canAdd) list.append(extra(`➕ ${t("New file")}…`, () => openNew(button)));
      if (own) list.append(extra(`⋯ ${t("Rename or delete {name}.py", { name: own })}…`, () => openFile(button, own)));
      list.addEventListener("keydown", (event) => {
        const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (!by) return;
        event.preventDefault();
        const all = [...list.querySelectorAll("button")];
        all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus();
      });
      open(button, t("Files"), list);
      (list.querySelector('[aria-checked="true"]') || list.firstElementChild)?.focus();
    },
    reserve(names) {
      reserved = new Set(names || []);
    },
  };
}
