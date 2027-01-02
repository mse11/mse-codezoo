// The files of a level: the child's program and the helper files it can import (tricks.py). The
// title of Blocks and of Python has the name of the file shown, a button with the list of all of
// them (filemenu.js). Both panes always show the same file. A helper file of the level is to read,
// not to change; the child's own ones (documents.js) are edited like the program. A file of the
// level has a view of its own in each pane, laid over the program's, so the program's blocks stay
// where they are.
// Each pane can show two files at once (◫, pairmenu.js): the one being edited and, beside or under
// it, a file of the level; then its title has two names. The one clicked last is the open one.
// While a program runs, the file the animal is in opens (app.js markPlace).

import { api } from "./api.js";
import { createWorkspace } from "./blocks.js";
import { CodeView } from "./code.js";
import { t } from "./i18n.js";
import { setupFileMenu } from "./filemenu.js";

const SPLIT_KEY = "codezoo.split";
const PROGRAM = "main"; // what the program's file is called; no helper file can be

function make(tag, className) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

// the two halves of a pane: the first holds `place`, the second a file of the level beside it
function halvesOf(place, wide) {
  const halves = place.closest(".halves");
  new ResizeObserver(() => {
    const { clientWidth, clientHeight } = halves;
    halves.classList.toggle("wide", clientWidth >= wide && clientWidth > clientHeight * 1.3);
  }).observe(halves);
  const [first, second] = halves.children;
  return { halves, first, second };
}

// The view for helper files: blocks over the program's blocks, code over its code
function createView({ blocksPlace, codePlace, onLineTap }) {
  const blocksLayer = make("div", "file-layer");
  blocksPlace.append(blocksLayer);
  const blocks = createWorkspace(blocksLayer, () => {}, { readOnly: true });
  const codeLayer = make("div", "code file-layer");
  const gutter = make("pre", "gutter");
  gutter.setAttribute("aria-hidden", "true");
  const area = make("div", "code-area");
  const mark = make("div", "line-mark");
  mark.hidden = true;
  const textarea = document.createElement("textarea");
  textarea.readOnly = true;
  textarea.spellcheck = false;
  area.append(mark, textarea);
  codeLayer.append(gutter, area);
  codePlace.append(codeLayer);
  const code = new CodeView({ textarea, gutter, mark, onInput: () => {}, onLineTap });
  return { blocks, code, textarea, blocksLayer, codeLayer };
}

// places: {blocks, code}, where the names go in the titles; panes: what holds both panes;
// blocksPlace, codePlace: where the program's blocks and code are; link(view): 🔗 for the helper
// files' view; onLineTap(line, blocks); onShow(): another file is shown; docs: the files to edit;
// parse(text): the engine reads it; tricks: the player's kept files (tricks.js); animal(): who
// plays now; onChange(): a file was added, renamed or deleted; onCopy(): a file of the level was
// copied, to change it
export function setupFileTabs({ places, panes, blocksPlace, codePlace, link, onLineTap, onShow, docs, tricks, animal, parse, onChange, onCopy }) {
  let canAdd = false; // the child can add files in this level
  let files = new Map(); // the level's: name -> {text, parsed, points: its breakpoints}
  let names = {}; // the animal's own command names
  let view = null; // made with the first level that has a helper file
  let linked = null;
  let shown = null; // the helper file shown; null: the program
  let loaded = null; // the file whose blocks the view holds
  let marked = { line: 0, kind: "run" };
  let coded = null; // the file whose code the view holds
  // the two halves of each pane, and in which panes the child wants two files
  const split = {
    blocks: halvesOf(blocksPlace, 640), // the palette takes its part
    code: halvesOf(codePlace, 480),
  };
  const PANES = Object.keys(split);
  let want = { blocks: false, code: false };
  try {
    const saved = localStorage.getItem(SPLIT_KEY);
    want = saved === "on" ? { blocks: false, code: true } : { ...want, ...JSON.parse(saved || "{}") };
  } catch {
    // storage blocked or unreadable: one file at a time
  }
  const isSplit = (pane) => want[pane] && files.size > 0;

  function mark() {
    view.code.highlight(marked.line, marked.kind);
    view.blocks.highlight(marked.line ? view.blocks.blockAt(marked.line) : null, marked.kind);
  }

  function loadBlocks() {
    const file = files.get(coded);
    if (!file?.parsed || loaded === file) return;
    loaded = file;
    const { program, positions } = file.parsed;
    view.blocks.load(program, names, file.text, positions);
    view.blocks.setLines(Object.fromEntries(Object.entries(positions).map(([id, span]) => [id, span.line])));
    view.blocks.toStart();
    mark();
  }

  // a file of the level in its view
  function loadCode(name) {
    if (coded === name) return;
    if (files.has(coded)) files.get(coded).points = view.code.breakpoints;
    coded = name;
    view.code.highlight(0);
    view.code.setBreakpoints([]);
    view.code.setText(files.get(name).text);
    view.code.setBreakpoints(files.get(name).points);
    view.textarea.setAttribute("aria-label", `${name}.py`);
    loadBlocks();
  }

  // one file or two in each pane
  function drawSplit() {
    for (const pane of PANES) {
      const on = isSplit(pane);
      const { halves, second } = split[pane];
      panes.classList.toggle(`split-${pane}`, on);
      halves.classList.toggle("two", on);
      second.hidden = !on;
      if (!view) continue;
      const layer = pane === "code" ? view.codeLayer : view.blocksLayer;
      const place = on ? second : pane === "code" ? codePlace : blocksPlace;
      if (layer.parentElement === place) continue;
      layer.classList.toggle("file-layer", !on);
      if (pane === "blocks") layer.classList.toggle("blockly", on);
      place.append(layer);
      if (pane === "blocks") view.blocks.toStart();
    }
    if (PANES.some(isSplit) && !files.has(coded)) loadCode(files.has(shown) ? shown : files.keys().next().value);
    drawNames();
  }
  // a click in one of the two: that file is the open one (before Blockly, which keeps the click)
  for (const pane of PANES) {
    split[pane].first.addEventListener("pointerdown", () => isSplit(pane) && files.has(shown) && show(docs.active.name), true);
    split[pane].second.addEventListener("pointerdown", () => isSplit(pane) && show(coded), true);
  }

  const labelOf = (name) => (name === null ? `🐾 ${PROGRAM}.py` : `${files.has(name) ? "📚" : docs.get(name)?.trick ? "🧰" : "📄"} ${name}.py`);
  const titleOf = (name) => {
    if (name === null) return t("My program");
    if (files.has(name)) return t("Helper file {name}.py: import it. It belongs to the level, so you can only read it.", { name });
    return docs.get(name)?.trick && tricks.isUnsaved(name) ? t("The newest changes are not saved in My tricks yet.") : "";
  };
  const fullLabel = (name) => `${labelOf(name)}${files.has(name) ? " 🔒" : docs.get(name)?.trick && tricks.isUnsaved(name) ? " ⚠️" : ""}`;
  const editable = () => [null, ...docs.names()];

  // the names in the titles: the file shown, or with ◫ the one being edited and the level's
  const picks = Object.fromEntries(
    PANES.map((pane) => {
      const buttons = [0, 1].map((half) => {
        const button = make("button", "file-pick");
        button.type = "button";
        button.setAttribute("aria-haspopup", "menu");
        button.setAttribute("aria-expanded", "false");
        const arrow = make("span", "file-arrow");
        arrow.textContent = "▼\uFE0E";
        arrow.setAttribute("aria-hidden", "true");
        button.append(make("span", "file-name"), arrow);
        button.addEventListener("click", () => openList(pane, half, button));
        return button;
      });
      places[pane].replaceChildren(...buttons);
      return [pane, buttons];
    }),
  );
  function openList(pane, half, button) {
    const two = isSplit(pane);
    const current = !two ? shown : half ? coded : docs.active.name;
    const names = !two ? [null, ...files.keys(), ...docs.names()] : half ? [...files.keys()] : editable();
    menu.pick(button, {
      items: names.map((name) => ({ name, label: fullLabel(name), title: titleOf(name), checked: name === current })),
      onPick: (name) => settled().then(() => show(name)),
      canAdd: canAdd && !half,
      own: docs.has(current) ? current : null,
    });
  }
  function drawNames() {
    const helper = files.has(shown);
    for (const pane of PANES) {
      const two = isSplit(pane);
      const [first, second] = picks[pane];
      second.hidden = !two;
      const put = (button, name, open) => {
        button.firstElementChild.textContent = fullLabel(name);
        button.title = titleOf(name);
        button.setAttribute("aria-label", `${t("Files")}: ${fullLabel(name)}`);
        button.classList.toggle("open", open);
      };
      put(first, two ? docs.active.name : shown, !two || !helper);
      if (two) put(second, coded, helper);
      split[pane].first.classList.toggle("open", two && !helper);
      split[pane].second.classList.toggle("open", two && helper);
    }
  }

  function draw() {
    const hide = !canAdd && files.size + docs.names().length === 0;
    for (const pane of PANES) places[pane].hidden = hide;
    drawNames();
  }

  const menu = setupFileMenu({
    taken: (name) => name === PROGRAM || files.has(name) || docs.has(name),
    count: () => docs.names().length,
    tricks,
    isTrick: (name) => Boolean(docs.get(name)?.trick),
    async add(name, { trick = false } = {}) {
      const level = files;
      const text = trick ? await tricks.text(name, animal()) : "";
      const parsed = text ? await parse(text) : null;
      if (level !== files || docs.has(name)) return; // another level was opened meanwhile
      docs.add(name, text, parsed).trick = trick;
      draw();
      show(name);
      onChange();
    },
    // the level's file as one of the child's own, which the program uses from now on
    async copy(name, to) {
      const level = files;
      const { text } = files.get(name);
      const parsed = await parse(text);
      if (level !== files) return;
      if (!docs.has(to)) docs.add(to, text, parsed);
      draw();
      show(to);
      docs.redirect(name, to); // now the program is not the open file
      onChange();
      onCopy();
    },
    async keep(name) {
      const doc = docs.get(name);
      await tricks.keep(name, doc.text, animal());
      doc.trick = true;
      draw();
    },
    // out of the drawer; the file stays in the level
    forget(name) {
      if (docs.has(name)) docs.get(name).trick = false;
      tricks.forget(name);
    },
    rename(from, to) {
      if (docs.get(from).trick) tricks.rename(from, to);
      docs.rename(from, to);
      if (shown === from) shown = to;
      draw();
      onChange();
    },
    remove(name) {
      if (shown === name) show(null);
      docs.remove(name);
      draw();
      onChange();
    },
    text: (name) => docs.modules()[name] || "",
  });

  function show(name) {
    const next = files.has(name) || docs.has(name) ? name : null;
    if (next === shown) return;
    shown = next;
    const helper = files.has(shown);
    if (!helper) docs.open(shown);
    panes.classList.toggle("helper-shown", helper);
    linked?.clear();
    if (helper) {
      marked = { line: 0, kind: "run" };
      loadCode(shown);
      mark();
    }
    drawNames();
    onShow();
  }

  // a number still being typed in a block is finished first; Blockly tells changes a moment later
  function settled() {
    Blockly.hideChaff();
    return new Promise((resolve) => setTimeout(resolve, 20));
  }

  return {
    // another level, animal or language: its helper files {name: Python}, the program shown
    setLevel(texts, actions, { canAdd: adding = false } = {}) {
      show(null);
      canAdd = adding;
      names = actions;
      loaded = null;
      if (files.has(coded)) files.get(coded).points = view.code.breakpoints;
      coded = null;
      const before = files;
      const mine = new Map(
        Object.entries(texts || {}).map(([name, text]) => {
          const same = before.get(name)?.text === text;
          return [name, { text, parsed: null, points: same ? before.get(name).points : new Set() }];
        }),
      );
      files = mine;
      draw();
      if (!files.size) return drawSplit();
      if (!view) {
        view = createView({ blocksPlace, codePlace, onLineTap: (line) => onLineTap(line, view.blocks) });
        linked = link(view);
      }
      view.code.setCommands(actions);
      drawSplit();
      for (const [name, file] of mine) {
        api.parse(file.text).then(
          (parsed) => {
            file.parsed = parsed.ok ? parsed : null;
            if (files === mine && coded === name) loadBlocks();
          },
          () => {}, // the engine is away: the code shows, without its blocks
        );
      }
    },
    show,
    get shown() {
      return shown;
    },
    has: (name) => files.has(name) || docs.has(name),
    draw,
    // names a file can't have (/api/info)
    reserve: (names) => menu.reserve(names),
    // ✏️ on a file of the level: it is locked, a copy of it can be changed
    offerCopy: (button) => files.has(shown) && menu.offerCopy(button, shown),
    // from a file of the level back to the one being edited
    leaveHelper() {
      if (files.has(shown)) show(docs.active.name);
    },
    // what both panes show now when it is a file of the level, else null
    get view() {
      return files.has(shown) ? view : null;
    },
    // the views in Blocks that are on the screen: `program`'s, a file of the level's, or both
    blocks: (program) => (isSplit("blocks") ? [program, view.blocks] : files.has(shown) ? [view.blocks] : [program]),
    // the file of the level whose code is on the screen, also beside another: {name, code} or null
    get code() {
      return files.has(shown) || isSplit("code") ? { name: coded, code: view.code } : null;
    },
    // ◫: {blocks, code}, where the child wants two files; they can, when the level has a file
    get split() {
      return want;
    },
    get canSplit() {
      return files.size > 0;
    },
    setSplit(next) {
      want = next;
      try {
        localStorage.setItem(SPLIT_KEY, JSON.stringify(want));
      } catch {
        // storage blocked: until the page is closed
      }
      drawSplit();
      onShow();
    },
    // ▶ is in the file being edited: not in the level's file beside it
    clearMark() {
      if (!view) return;
      marked = { line: 0, kind: "run" };
      mark();
    },
    // ▶ on a line of the file shown; 0: none
    highlight(line, kind = "run") {
      if (!files.has(shown)) return;
      marked = { line: line || 0, kind };
      mark();
    },
    hasBreakpoint: (name, line) => (name !== null && name === coded ? view.code.breakpoints : files.get(name)?.points)?.has(line) || false,
    clearLink: () => linked?.clear(),
    resize() {
      view?.blocks.resize();
      view?.code.resized();
    },
  };
}
