// CodeZoo web client: three panes (stage, blocks, code) over one program.
//
// Blocks change -> IR from blocks -> engine prints Python -> code pane.
// Code typed    -> engine parses -> IR -> blocks rebuilt (if the code parses).
// Run           -> engine runs the code in the world shown -> steps animate the stage and
//                  light up line + block; the engine also checks the level's other worlds.
//                  With a player chosen, the engine saves the result to their progress.

import { api, setPython } from "./api.js";
import { COMES_WITH, END_OF_PROGRAM, FOLD_OPEN, FOLD_SHUT, createWorkspace, describeBlock, galleryEntries, iconImage } from "./blocks.js";
import { MODE_AREAS, setupCommandBar } from "./commandbar.js";
import { BREED_KEY, breedOf, setBreedPlayer, setupBreedSelect } from "./breeds.js";
import { Classroom } from "./classroom.js";
import { CodeView } from "./code.js";
import { createDocuments } from "./documents.js";
import { placeText, setupDebugSwitches, Watch, WatchBar } from "./debug.js";
import { setupFileTabs } from "./filetabs.js";
import { Gallery } from "./gallery.js";
import { fillIcons, icon } from "./icons.js";
import { deviceLang, fillLangSelect, initialLang, lang, setLang, t, translatePage, urlLang } from "./i18n.js";
import { openList } from "./listpicker.js";
import { closeWord } from "./commands.js";
import { createNumbers, nativeListOpen } from "./numbers.js";
import { linkPanes } from "./linked.js";
import { setupPairTools, setupPaneToggles, setupSplitters } from "./layout.js";
import { drawLight, lockLook, openLook, reducedMotion, setupStageButton, setupThemeButton } from "./look.js";
import { setupPair } from "./pairmenu.js";
import { Pilot } from "./pilot.js";
import { Players } from "./players.js";
import { roomOn } from "./bodypaint.js";
import { DRAWN, TOOLS, drawSheet, pattern, roomFor } from "./drawing.js";
import { lookOf, setLooks } from "./looks.js";
import { sheetKey } from "./wardrobe.js";
import { coin, drawShelf, medalName, medalOf } from "./medals.js";
import { moduleReward, rewardOf } from "./rewards.js";
import { decodeShare } from "./share.js";
import { canSpeak, isMuted, onVoices, readAloudOn, setCub, setMuted, speak } from "./speech.js";
import { describeGoal } from "./goals.js";
import { Fun, setupAnimalVoiceButton, setupSoundButton, sfx, victoryDance } from "./fun.js";
import { setupRecordingPill } from "./anim-export.js";
import { Stage, animalOptions } from "./stage.js";
import { keepPageZoom, resetAllZoom, setupBlocksZoom, setupZoom } from "./zoom.js";
import { createTricks } from "./tricks.js";
import { taskHow, taskIcon, taskName } from "./tasks.js";
import { setupLevelMenu } from "./levelmenu.js";

const $ = (id) => document.getElementById(id);
// the level list with a mark for each level: done, started, not started (levelmenu.js)
const levelMenu = setupLevelMenu($("level-select"));
const HEARTBEAT_SECONDS = 30;
const VIEW_KEY = "codezoo.view";
const ANIMAL_KEY = "codezoo.animal";
const PYTHON_KEY = "codezoo.python";
// the Blocks bar's filter: "solution" (only the blocks the level's solution uses), "needed"
// (the level's own blocks), "soFar" (every block opened up to this level) or "all" (every
// block of the course); level.blockSets comes from the server. In a class the teacher can
// offer fewer (classroom.js onBlockFilters)
const BLOCK_FILTER_KEY = "codezoo.blockFilter";
const BLOCK_FILTERS = ["solution", "needed", "soFar", "all"];
let allowedFilters = BLOCK_FILTERS;
// ?tutor in the address: `codezoo tutorial` is recording a tutorial video (tutor.js)
const TUTOR = new URLSearchParams(location.search).has("tutor");

setLang(initialLang(), { save: false });

const state = {
  levels: [],
  level: null,
  commandPicks: new Set(), // the level list shows only levels using these blocks (renderCommandFilter)
  commandMode: "and", // ... all of them ("and") or any of them ("or")
  variant: 0, // which world of the level is on the stage
  // the program's text; the files beside it are in `docs` (documents.js)
  get text() {
    return docs.program.text;
  },
  set text(text) {
    docs.program.text = text;
  },
  run: null, // last run result from the engine
  lastRun: null, // {level, text, summary} of the last run, for the teacher's "Watch" (screenNow)
  stepIndex: 0,
  playing: false,
  token: 0, // bumps to cancel playback
  hintsShown: 0,
  player: null, // profile, or null for a guest
  progress: {}, // level id -> {stars, solved}
  over: false, // daily limit reached
  animals: [], // every animal pack
  animal: null, // the animal chosen for core levels (null: the level's own)
  stack: [], // the call stack while a run plays: one burrow per function call
  edit: { blocks: true, code: false }, // ✏️: what can be changed (the blocks; "let me type")
  cub: false, // Cub mode (ages 6-8, phase 7): the player's setting, from their progress
  cubForAll: false, // `codezoo serve --cub`: the guest plays Cub mode too (from /api/info)
  watchExpressions: [], // what the child watches in the debugger ("a * 2"), sent with each run
  tinted: new Set(), // statement ids whose code lines were tinted last time (new ones glow)
};

const stage2d = new Stage($("stage"));
const zoo = { habitat: null, view: null, animal: null, undo: [], redo: [], strip: "wear", turning: false, target: "body", level: null }; // view: the 3D habitat (zoo3d.js) while it is shown
let stage3d = null;
let stage = stage2d;

// what the code pane suggests while a child types (complete.js): this level's blocks, with the
// words on them. Building them takes a moment, so they are kept for a language and an animal
const suggesting = { for: "", entries: new Map() };
function suggestContext() {
  const names = state.level?.pack.actions || {};
  const now = `${lang()} ${JSON.stringify(names)}`;
  if (suggesting.for !== now) {
    suggesting.for = now;
    suggesting.entries = new Map(galleryEntries(names).map((entry) => [entry.key, entry]));
  }
  const keys = (state.level?.unlockedBlocks || []).flatMap((key) => [key, ...(COMES_WITH[key] || [])]);
  const blocks = [...new Set(keys)].map((key) => ({ key, words: suggesting.entries.get(key)?.name || "" }));
  return { blocks, names, lang: lang() };
}
const code = new CodeView({
  textarea: $("code"),
  gutter: $("gutter"),
  mark: $("line-mark"),
  onInput: (text) => debounce("parse", 350, () => codeChanged(text)),
  onLineTap: (line) => lineTapped(line),
  complete: {
    context: suggestContext,
    picture: (key) => (suggesting.entries.get(key)?.icon ? iconImage(suggesting.entries.get(key).icon) : null),
    t,
  },
});
// the debugger (debug.js): the variables after each step, in a bar and beside the code
const watch = new Watch();
const watchBar = new WatchBar($("watch"), {
  onBack: () => seek(Math.max(0, state.stepIndex - 1)),
  // a new watched expression needs a new run: the engine works the values out at each step
  onWatch: (text) => {
    if (!state.watchExpressions.includes(text) && state.watchExpressions.length < 5) state.watchExpressions.push(text);
    invalidateRun({ keepPlace: true });
  },
  onUnwatch: (text) => {
    state.watchExpressions = state.watchExpressions.filter((item) => item !== text);
    invalidateRun({ keepPlace: true });
  },
  onNext: () => {
    stopPlayback();
    play({ single: true });
  },
});

function renderWatch() {
  const total = state.run?.steps?.length || 0;
  const on = debugSwitches.get();
  $("watch").hidden = !on.console;
  if (!$("watch").hidden) watchBar.render(watch, total, state.over, state.watchExpressions);
  const step = watch.step;
  // the file being edited, and the level's file when it is shown (also beside it)
  for (const { name, code: view } of [{ name: docs.active.name, code }, files.code].filter(Boolean)) {
    const now = step && (step.file || null) === name ? step.file_line || step.line || 0 : 0;
    view.setValues(on.code ? watch.linesOf(name) : new Map(), now);
  }
}

let unprinted = false; // the blocks changed and their code, with the line numbers, isn't here yet
const blocks = createWorkspace($("blockly"), () => {
  unprinted = true;
  debounce("print", 150, blocksChanged);
});
// a menu's button in the top bar, when it can be seen and pressed
function menuButton(key) {
  const selector = { sounds: "#sounds", voice: "#media-menu", stage: "#stage-view", settings: "#look", player: "#player" }[key];
  const button = selector && document.querySelector(selector);
  return button && !button.hidden && !button.disabled && button.offsetParent !== null ? button : null;
}
// scrolls the first of these that has more to show that way, most of what is seen at a time
function scrollIn(nodes, x, y) {
  for (const node of nodes) {
    if (!node || !node.clientHeight) continue;
    const style = getComputedStyle(node);
    if (node !== document.scrollingElement && !/auto|scroll/.test(x ? style.overflowX : style.overflowY)) continue;
    const before = [node.scrollLeft, node.scrollTop];
    node.scrollBy({ left: x * node.clientWidth * 0.7, top: y * node.clientHeight * 0.7, behavior: "instant" });
    if (Math.abs(node.scrollLeft - before[0]) + Math.abs(node.scrollTop - before[1]) > 1) return true;
  }
  return false;
}
// a button pressed for a command: only when a click could press it
function press(id) {
  if ($(id).disabled) return false;
  $(id).click();
  return true;
}
// the level next to this one in the level list (by: 1 or -1), skipping headings
function levelBeside(by) {
  const options = [...$("level-select").options].filter((option) => option.value && !option.disabled);
  const at = options.findIndex((option) => option.value === $("level-select").value);
  return at < 0 ? null : options[at + by] || null;
}
// building with commands instead of dragging (commands.js), from a plugin
const commandBar = setupCommandBar({
  editor: blocks.editor,
  runner: {
    playing: () => state.playing,
    run() {
      if ($("run").disabled || state.playing) return false;
      $("run").click();
      return true;
    },
    // stops the animal; said again, it goes back to the start
    stop() {
      if (!state.playing && $("reset").disabled) return false;
      $(state.playing ? "run" : "reset").click();
      return true;
    },
    // the page's own buttons, so a command can do only what a click could
    step: () => press("step"),
    // back to the start, after stopping a step that is still under way
    reset() {
      if (state.playing) stopPlayback();
      updateButtons();
      return press("reset");
    },
    // the speed slider one notch up or down; false at its end
    speed(by) {
      const slider = $("speed");
      const next = Number(slider.value) + by;
      if (next < Number(slider.min) || next > Number(slider.max)) return false;
      slider.value = String(next);
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    },
  },
  // the level list and the pane toggles, by voice (commands.js PAGE)
  page: {
    // "ukáž čísla": every button by its number (numbers.js), in the part the voice mode is for
    numbers: createNumbers({ roots: () => MODE_AREAS[commandBar.mode()].flatMap((area) => [...document.querySelectorAll(area)]), openList: (select) => openList(select, { onToggle: () => commandBar.numberMenus() }) , closeWord: () => closeWord(lang()) }),
    // "vyber level": the level list, as numbered choices
    chooseLevel: () => !state.playing && openList($("level-select"), { onToggle: () => commandBar.numberMenus() }),
    // "prehraj nápovedu": the next hint, shown and read aloud even with Read aloud off (a child
    // who asks by voice may not read it)
    hasHint: () => Boolean(state.level?.hints?.length),
    // "prehraj zadanie": the level's task read aloud, as its 🔊 does
    readGoal() {
      const text = goalSpeech();
      if (text) speak(text, { force: true });
      return text || null;
    },
    hint() {
      const text = state.level?.hints?.length ? nextHint?.() : "";
      if (text) speak(text, { force: true });
      return text || null;
    },
    // the top bar's menus by name (commands.js MENUS)
    hasMenu: (key) => Boolean(menuButton(key)),
    openMenu(key) {
      const button = menuButton(key);
      if (!button) return false;
      button.click();
      return true;
    },
    // "posuň dole": the open menu or dialog, else the first of the blocks, the code, the console
    // and the page that has more to show that way. x, y: -1, 0 or 1; false at the end
    scroll(x, y) {
      const place = this.numbers.place();
      if (place) return scrollIn([place, ...place.querySelectorAll("*")], x, y);
      linked.lead("blocks");
      const { blocks: seen, textarea } = files.view || { blocks, textarea: $("code") };
      return seen.scroll(x, y) || scrollIn([textarea, document.querySelector(".code"), $("console"), document.querySelector(".stage-head"), document.scrollingElement], x, y);
    },
    hasLevel: (by) => Boolean(levelBeside(by)),
    level(by) {
      const option = levelBeside(by);
      if (!option || state.playing) return null;
      $("level-select").value = option.value;
      $("level-select").dispatchEvent(new Event("change", { bubbles: true }));
      return option.textContent.split(" · ").slice(1).join(" · ").replace(/\s*★+\s*$/, "").trim() || option.value;
    },
    // true or false, or null when the class doesn't have the pane
    paneShown(pane) {
      const toggle = document.querySelector(`.pane-toggles button[data-show="${pane}"]`);
      return !toggle || toggle.hidden ? null : toggle.getAttribute("aria-pressed") === "true";
    },
    pane(pane, on) {
      const shown = this.paneShown(pane);
      if (shown === null) return false;
      if (shown !== on) document.querySelector(`.pane-toggles button[data-show="${pane}"]`).click();
      return true;
    },
  },
  async settled() {
    await new Promise((resolve) => setTimeout(resolve, 20)); // Blockly tells changes a moment later
    for (let i = 0; unprinted && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 30));
  },
});
blocks.onLoad(() => {
  unprinted = false;
  commandBar.forget();
});
blocks.onTap((block) => speak(describeBlock(block)));
// 🔗: the same place of the program in Blocks and Python
const link = (view) =>
  linkPanes({
    button: $("link-panes"),
    blocks: view.blocks,
    code: view.code,
    places: { blocks: document.querySelector(".blocks-pane"), code: document.querySelector(".code-pane") },
    busy: () => state.playing,
    off: () => state.cub,
  });
const linked = link({ blocks, code });
// the program and the child's own helper files: one is open to edit (documents.js)
const docs = createDocuments({
  blocks,
  code,
  names: () => state.level.pack.actions,
  settle: settleEdits,
  retype(text) {
    code.setText(text);
    codeChanged(text);
  },
  changed: (doc) => saveTrick(doc),
});
// 🧰 the files the player keeps for every level (tricks.js)
const tricks = createTricks({ onChange: () => files.draw() });
function saveTrick(doc) {
  if (doc.trick) tricks.changed(doc.name, doc.text, state.level.pack.id);
}
// the files' names in the panes' titles, with the level's helper files (filetabs.js)
const files = setupFileTabs({
  places: { blocks: document.querySelector(".blocks-pane .file-picks"), code: document.querySelector(".code-pane .file-picks") },
  panes: $("panes"),
  blocksPlace: $("blockly"),
  codePlace: document.querySelector(".code"),
  link,
  onLineTap: (line, view) => blockTapped(view, view.blockAt(line)),
  onShow() {
    showDiagnostics(docs.active.diagnostics);
    showPairs();
    showUndo();
    renderTints();
    showMark();
    renderWatch();
  },
  docs,
  tricks,
  animal: () => state.level.pack.id,
  parse: (text) => api.parse(text),
  // a file added, renamed or deleted: the run was another program's
  onChange: () => invalidateRun({ keepPlace: true }),
  onCopy: () => setEdit({ blocks: true, code: true }),
});
// a block of the program picked (by voice, in the gallery): the program is shown
blocks.onSelect((id) => id && !state.playing && files.leaveHelper());
// −, + and reset for each part of the page, and Ctrl + wheel over it (zoom.js)
// ↩️ ↪️ the last change to the file being edited, whether made with blocks or typed (documents.js):
// the buttons between the panes (or in the title of one alone), Ctrl + Z and the voice command
const undoButtons = [...document.querySelectorAll("[data-undo]")];
function showUndo() {
  const seen = !files.view || Object.values(files.split).some(Boolean); // not under a level's file
  for (const button of undoButtons) button.disabled = !seen || !(button.dataset.undo === "-1" ? docs.canUndo() : docs.canRedo());
}
function stepNow(by) {
  if (!docs.step(by)) return false;
  files.leaveHelper();
  const doc = docs.active;
  unprinted = false;
  saveTrick(doc);
  linked.clear();
  renderTints();
  showDiagnostics(doc.diagnostics);
  invalidateRun({ keepPlace: true });
  showUndo();
  return true;
}
const editing = () => docs.active.reading || timers.print !== undefined || timers.parse !== undefined;
let stepping = Promise.resolve(); // one after another, each after what was just changed is read
function stepSoon(by) {
  Blockly.hideChaff(); // a number being typed is finished first
  stepping = stepping.then(async () => {
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    await pause(20); // Blockly tells changes a moment later
    settleEdits();
    for (let i = 0; docs.active.reading && i < 100; i++) await pause(30);
    stepNow(by);
  });
}
for (const button of undoButtons) button.addEventListener("click", () => stepSoon(Number(button.dataset.undo)));
document.addEventListener(
  "keydown",
  (event) => {
    const key = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || event.altKey || (key !== "z" && key !== "y")) return;
    if (!event.target.closest?.(".blocks-pane, .code-pane") || event.target.matches("input")) return;
    event.preventDefault();
    event.stopImmediatePropagation(); // not Blockly's or the browser's own, which know one of the two
    stepSoon(key === "y" || event.shiftKey ? 1 : -1);
  },
  true,
);
const stepByVoice = (by) => {
  if (!editing()) return stepNow(by);
  stepSoon(by);
  return true;
};
blocks.history = { undo: () => stepByVoice(-1), redo: () => stepByVoice(1) };
setupBlocksZoom({ pane: document.querySelector(".blocks-pane"), workspace: blocks.workspace, shown: () => files.blocks(blocks).map((view) => view.workspace) });
for (const [selector, name] of [[".code-pane", "code"], [".console-pane", "console"]]) {
  const pane = document.querySelector(selector);
  setupZoom({
    area: pane,
    place: pane.querySelector(".pane-tools"),
    name,
    onChange: () => {
      code.resized();
      files.resize();
    },
  });
}
// the whole stage pane, so the stage can't shrink out from under the mouse; the goal
// inside it has its own zoom
setupZoom({
  area: document.querySelector(".stage-pane"),
  target: document.querySelector(".stage-pane"),
  place: document.querySelector(".stage-tools"),
  name: "stage",
  variable: "--stage-zoom",
  label: "Zoom the stage",
  min: 0.75,
  // over the 3D world the wheel alone zooms, unless it is needed to scroll the page (a phone, a low window)
  plain: (event) => Boolean(event.target.closest?.(".stage-3d")) && document.documentElement.scrollHeight <= window.innerHeight + 1,
});
setupZoom({
  area: document.querySelector(".stage-head"),
  place: document.querySelector(".stage-head"),
  name: "head",
  variable: "--head-zoom",
  label: "Zoom the goal and result",
});
// the pane titles: Ctrl + wheel over any of them zooms all of them, so they always match
setupZoom({ area: document.querySelectorAll(".pane-title"), target: $("panes"), name: "titles", variable: "--title-zoom" });
// the top bar: Ctrl + wheel only
setupZoom({ area: document.querySelector("header.bar"), name: "bar", variable: "--bar-zoom" });
keepPageZoom();
const players = new Players({ onChoose: playerChosen, onSettingsChanged: checkToday, onRemoved: playerRemoved });
// what this browser keeps about a removed player goes too
window.addEventListener("codezoo-player-removed", ({ detail: id }) => {
  for (const key of [`${ANIMAL_KEY}.${id}`, `${BREED_KEY}.${id}`]) localStorage.removeItem(key);
  victoryDance.forget(id);
});
// on a classroom hub (`codezoo class serve`); stays unused at home
const classroom = new Classroom({
  players,
  // the teacher's "Look" copies the page (classroom.js); the 3D stage gives a frame of its own
  snapshotFrames: async () => {
    const shown = [stage === stage3d ? stage3d : null, zoo.view?.stage].filter(Boolean);
    return new Map(await Promise.all(shown.map(async (one) => [one.renderer.domElement, await one.frame()])));
  },
  onLevelsChanged: refreshLevels,
  onPause: stopPlayback,
  onViews: applyViews,
  // sounds the teacher allows: both lets the child switch, one is set for everyone
  onSounds: (sounds) => lockLook({ sounds: sounds.length === 1 ? sounds[0] === "on" : null }),
  // colours the teacher allows: both lets the child switch, one is set for everyone
  onThemes: (themes) => lockLook({ theme: themes.length === 1 ? themes[0] : null }),
  // the panes the teacher allows for the class (the others are hidden and can't be shown)
  onPanes: (panes) => {
    classPanes = panes;
    paneToggles?.setAllowed(panes);
  },
  // the Blocks bar's filters the teacher offers (the others are hidden)
  onBlockFilters: setAllowedFilters,
  // the teacher picked a language for the class or for this child (null: the device's own)
  onLang: (code) => {
    const next = code || deviceLang();
    if (next !== lang()) changeLanguage(next, { save: false });
  },
  onPlayProgram: playSharedProgram,
  onPlayLevel: playSharedLevel,
});
let inClass = false;
// sounds, confetti, combos and a pokeable animal (the fun pass); only reacts to runs. The
// secret dance (every tenth poke) is the child's own victory dance when they kept one.
const fun = new Fun({
  getStage: () => stage,
  stageBox: $("stage"),
  ownDance: () => {
    const kept = victoryDance.get(state.player?.id);
    if (!kept || state.playing || stage.duration === 0) return false;
    playVictoryDance(kept);
    return true;
  },
});
setupSoundButton($("sounds"));
setupAnimalVoiceButton($("animal-voice"), $("animal-select"));
const showBreeds = setupBreedSelect($("breed-select"), $("animal-select"));
const showZooBreeds = setupBreedSelect($("zoo-breed"), $("zoo-animal"));
setupRecordingPill(); // Settings: Export records the animal; the ● REC pill stops it
let paneToggles = null; // set up with the splitters, at the end; the class may narrow it
let classPanes = null; // the teacher's choice, if it came before the toggles were set up
const debugSwitches = setupDebugSwitches($("debug-run"), [...document.querySelectorAll(".pane-bug, .pair-bug")], () => {
  renderWatch();
  showStart(); // a 🐞 turned on before the run: ▶ on the first line (off: it goes)
}, $("debug-pair"), $("debug-menu"));
setupThemeButton($("theme"));
$("stage").addEventListener("click", (event) => {
  if (state.playing || !stage.hitAnimal?.(event)) return;
  fun.poke();
});
// pilot readiness (phase 6): checks, smiley and error counts, only when the pilot is on
const pilotUI = new Pilot({ getPlayer: () => state.player });

// --- small helpers -----------------------------------------------------------------

const timers = {};
function debounce(key, ms, fn) {
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => {
    delete timers[key];
    fn();
  }, ms);
}

// an edit still waiting for its moment is read now, as the open file's
function settleEdits() {
  for (const [key, read] of [["print", blocksChanged], ["parse", () => codeChanged(code.text)]]) {
    if (timers[key] === undefined) continue;
    dropEdit(key);
    read();
  }
}
function dropEdit(key) {
  clearTimeout(timers[key]);
  delete timers[key];
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

function readSetting(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function saveSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: the default is used next time
  }
}

// the blocks the Blocks bar shows for `level`, by the filter
function paletteOf(level) {
  const filter = $("block-filter").querySelector('[aria-checked="true"]')?.dataset.filter || "needed";
  return (filter !== "needed" && level.blockSets?.[filter]) || level.unlockedBlocks;
}

// the filter button that is on: the child's own choice while the class allows it, else
// "this level's blocks", else the first one allowed
function pickFilter(filter) {
  const on = allowedFilters.includes(filter) ? filter : allowedFilters.includes("needed") ? "needed" : allowedFilters[0];
  for (const button of $("block-filter").querySelectorAll("button")) {
    button.setAttribute("aria-checked", String(button.dataset.filter === on));
  }
}

// the filters the teacher offers the class: the others are hidden, and with only one the
// whole switch is (the palette simply shows that one)
function setAllowedFilters(filters) {
  allowedFilters = BLOCK_FILTERS.filter((filter) => filters.includes(filter));
  if (!allowedFilters.length) allowedFilters = BLOCK_FILTERS;
  for (const button of $("block-filter").querySelectorAll("button")) {
    button.hidden = !allowedFilters.includes(button.dataset.filter);
  }
  $("block-filter").hidden = allowedFilters.length < 2;
  pickFilter(readSetting(BLOCK_FILTER_KEY));
  if (state.level) blocks.setPalette(paletteOf(state.level));
}

// ▼ before the Blocks bar's name: a tap folds every group and subgroup to its name (▶);
// another tap opens them all again (the default). A tap on one name folds just that one,
// and the ▼/▶ shows ▶ once every group is folded
function setupBlockFold() {
  const button = $("block-fold");
  button.addEventListener("click", () => blocks.setCollapsed(!blocks.isCollapsed()));
  blocks.onFold(() => showFold(button, blocks.isCollapsed()));
}

// a ▸/▾ toggle's picture and words (the words stay right when the language changes)
function showFold(button, collapsed) {
  const words = collapsed ? "Expand: the blocks too" : "Collapse: only the groups";
  button.textContent = collapsed ? FOLD_SHUT : FOLD_OPEN;
  button.setAttribute("aria-expanded", String(!collapsed));
  button.dataset.i18nTitle = words;
  button.dataset.i18nLabel = words;
  button.title = t(words);
  button.setAttribute("aria-label", t(words));
}

// only needed (a block with a star), this level's (a tick), used till now (a clock), all
// (a heap of blocks): pictures from icons.js, the words are the buttons' tooltips
function setupBlockFilter() {
  fillIcons($("block-filter"));
  const buttons = [...$("block-filter").querySelectorAll("button")];
  pickFilter(readSetting(BLOCK_FILTER_KEY));
  for (const button of buttons) {
    button.addEventListener("click", () => {
      pickFilter(button.dataset.filter);
      saveSetting(BLOCK_FILTER_KEY, button.dataset.filter);
      if (state.level) blocks.setPalette(paletteOf(state.level));
    });
  }
}

function showDiagnostics(diagnostics) {
  $("diagnostics").replaceChildren(
    ...diagnostics.map((d) => el("li", { class: d.severity }, t("line {line}: {message}", d))),
  );
}

// the line just under the program's last line, where the mark stands when it has ended
function endLine() {
  return state.text.replace(/\s+$/, "").split("\n").length + 1;
}

// the program's first line (not blank, not a # comment): where it starts
function startLine() {
  const index = state.text.split("\n").findIndex((line) => line.trim() && !line.trim().startsWith("#"));
  return index + 1; // 0: no code at all
}

// With a 🐞 on and nothing run yet (a new program, or after Reset), ▶ waits on the first
// line, as in an IDE: the program starts there, one line after another. Not while the
// animal is part-way (Continue after a change) or once a run has started.
function showStart() {
  if (state.run || state.resume || state.playing || files.shown) return;
  const on = debugSwitches.get();
  const line = Object.values(on).some(Boolean) ? startLine() : 0;
  code.highlight(line, "run", { show: !code.typing }); // never away from the cursor
  blocks.highlight(line ? blockAtLine(line) : null);
}

function blockAtLine(line) {
  for (const [id, span] of Object.entries(docs.active.sourceMap)) {
    if (span.line === line && blocks.workspace.getBlockById(id)) return id;
  }
  return null;
}

const starText = (n) => (n ? "★".repeat(n) + "☆".repeat(3 - n) : "");
const currentWorld = () => state.level.worlds[state.variant] || state.level.world;
const currentGoal = () => state.level.goals?.[state.variant] || state.level.goal;

// --- sync --------------------------------------------------------------------------

async function blocksChanged() {
  files.leaveHelper(); // changed by voice or from the gallery while the level's file was shown
  if (!state.edit.blocks) setEdit({ ...state.edit, blocks: true }); // asked for by voice or in the gallery
  const doc = docs.active;
  const mine = ++doc.edits;
  doc.reading = true;
  const program = blocks.toProgram(state.level.pack.actions);
  try {
    const printed = await api.print(program);
    if (mine !== doc.edits || !docs.alive(doc)) return;
    doc.text = printed.text;
    saveTrick(doc);
    doc.sourceMap = printed.sourceMap;
    doc.diagnostics = [];
    if (doc === docs.active) {
      code.setText(printed.text);
      renderTints();
      linked.picked();
      showDiagnostics([]);
      docs.commit({ moved: true });
      showUndo();
    }
    invalidateRun({ keepPlace: true });
  } catch (error) {
    showDiagnostics([{ line: 0, severity: "error", message: error.message }]);
    pilotUI.error(); // blocks that couldn't become code: a sync problem for the pilot metrics
  } finally {
    if (mine === doc.edits) unprinted = doc.reading = false;
  }
}

async function codeChanged(text) {
  const doc = docs.active;
  const mine = ++doc.edits;
  doc.reading = true;
  linked.clear(); // its lines may move
  doc.text = text;
  saveTrick(doc);
  invalidateRun({ keepPlace: true });
  const parsed = await api.parse(text).finally(() => {
    if (mine === doc.edits) doc.reading = false;
  });
  if (mine !== doc.edits || !docs.alive(doc)) return;
  doc.diagnostics = parsed.diagnostics;
  if (doc === docs.active) showDiagnostics(parsed.diagnostics);
  if (!parsed.ok) {
    // keep the last good blocks; the error is listed under the code
    if (doc === docs.active) docs.commit();
    showUndo();
    return;
  }
  doc.sourceMap = parsed.positions;
  if (doc !== docs.active) {
    doc.parsed = parsed; // another file was opened meanwhile: its blocks are made when it opens
    return;
  }
  blocks.load(parsed.program, state.level.pack.actions, text, parsed.positions);
  docs.commit();
  showUndo();
  renderTints();
  showStart();
  if (code.typing) linked.typed(); // the blocks are drawn again: back to the cursor's
}

async function loadProgram(text) {
  state.tinted = new Set(); // a new program: nothing glows as "new"
  files.show(null);
  linked.clear();
  if (!text) {
    code.setText("");
    docs.program.sourceMap = {};
    blocks.load({ type: "Program", id: "program", body: [] }, state.level.pack.actions, "", {});
    docs.begin();
    showUndo();
    renderTints();
    return;
  }
  const parsed = await api.parse(text);
  state.text = text;
  code.setText(text);
  if (parsed.ok) {
    docs.program.sourceMap = parsed.positions;
    blocks.load(parsed.program, state.level.pack.actions, text, parsed.positions);
  }
  renderTints();
  docs.program.diagnostics = parsed.diagnostics;
  docs.begin();
  showUndo();
  showDiagnostics(parsed.diagnostics);
  showStart();
}

// --- Cub mode (ages 6-8, phase 7) ----------------------------------------------------
// The same game and the same screen, with its own levels (make, fix), the goal read
// aloud and a hint for the grown-up beside the child. A grown-up turns it on per player.

function renderTints() {
  // every block shows its code line, for finding one in the other (blocks.js stepMarks)
  blocks.setLines(Object.fromEntries(Object.entries(docs.active.sourceMap).filter(([, span]) => span?.line).map(([id, span]) => [id, span.line])));
  code.setTints([]);
}
// a tap on a code line: its block wiggles and is read aloud
function lineTapped(line) {
  blockTapped(blocks, blockAtLine(line));
}
function blockTapped(view, id) {
  if (!id) return;
  view.wiggle(id);
  const block = view.workspace.getBlockById(id);
  if (block) speak(describeBlock(block));
}

// main-course players never see cub levels and cubs see only theirs, except the teacher's
// picks for today, which everyone sees (and every level, if nothing else is left)
function visibleLevels() {
  // the teacher's picks for today show for everyone, whichever course they are in
  const mine = state.levels.filter((l) => Boolean(l.cub) === state.cub || l.assigned);
  return mine.length ? mine : state.levels;
}

async function applyCub(on) {
  const changed = state.cub !== Boolean(on);
  state.cub = Boolean(on);
  document.documentElement.dataset.cub = String(state.cub);
  linked.show();
  setCub(state.cub); // read aloud (speech.js)
  if (!changed) return;
  renderLevelOptions();
  if (!state.level) return;
  if (!state.shared && !visibleLevels().some((l) => l.id === state.level.id)) {
    const next = visibleLevels().find((l) => !state.progress[l.id]?.solved) || visibleLevels()[0];
    if (next) await loadLevel(next.id);
    return;
  }
  renderGoal();
  await loadProgram(state.text);
}

// what Cub mode says the goal is: short, and read aloud
function cubGoalText(level) {
  if (level.cub === "fix") return t("Oops! One block is wrong. Watch, then fix it.");
  return `${describeGoal(level, currentGoal())}.`;
}

function readAloudButtons() {
  if (!(state.cub || readAloudOn()) || !canSpeak()) return null;
  const again = el("button", { type: "button", class: "small speak-again", "aria-label": t("Read it to me"), title: t("Read it to me") }, icon("speaker"));
  again.addEventListener("click", () => speak(goalSpeech(), { force: true }));
  if (!state.cub) return again;
  const mute = el(
    "button",
    { type: "button", class: "small", "aria-pressed": String(isMuted()) },
    icon(isMuted() ? "speaker-off" : "speaker-low"),
    " ",
    isMuted() ? t("Quiet") : t("Talking"),
  );
  mute.addEventListener("click", () => {
    setMuted(!isMuted());
    renderGoal();
  });
  return el("span", { class: "speak-buttons" }, again, mute);
}

function goalSpeech() {
  const level = state.level;
  if (!level) return "";
  const short = state.cub;
  // only the task, not the level's title: the two often start alike ("Kde zastane?" and
  // "Kde zastane plameniak? …"), which sounded like the voice saying it twice
  return short ? cubGoalText(level) : `${describeGoal(level, currentGoal())}.`;
}

onVoices(() => state.level && renderGoal());


// --- players and the daily limit ----------------------------------------------------

// Play as another animal: the menu, or a player's own animal when they start. Each player
// keeps the animal they last picked; a new player starts as their picture, when their
// picture is one of the zoo's animals.
function switchAnimal(animal) {
  state.animal = animal;
  saveSetting(ANIMAL_KEY, animal);
  if (state.player) saveSetting(`${ANIMAL_KEY}.${state.player.id}`, animal);
  if (!state.animals) return; // still starting: the levels load with this animal
  api.levels(animal).then((levels) => {
    state.levels = levels; // titles name this animal's items
    renderLevelOptions();
  });
  if (state.shared) loadShared(location.hash.slice(6));
  else if (state.level) loadLevel(state.level.id);
}

function playerAnimal(profile) {
  if (!profile) return null;
  const kept = readSetting(`${ANIMAL_KEY}.${profile.id}`);
  const zoo = (state.animals || []).map((a) => a.id);
  if (kept && (!zoo.length || zoo.includes(kept))) return kept;
  return zoo.includes(profile.picture) ? profile.picture : null;
}

async function playerChosen(profile) {
  // the files open now stay, but are not the new player's tricks
  if (profile?.id !== state.player?.id) {
    for (const name of docs.names()) docs.get(name).trick = false;
    tricks.load(profile?.id);
  }
  state.player = profile;
  setBreedPlayer(profile?.id);
  const animal = playerAnimal(profile);
  if (animal && animal !== state.animal) switchAnimal(animal);
  state.progress = {};
  state.over = false;
  zoo.habitat = null; // also the clothes and the paint: they are the player's
  setLooks({});
  if (!profile) {
    pilotUI.setProgress(null);
    await applyCub(state.cubForAll); // a guest plays the main course (or Cub mode: serve --cub)
  }
  if (profile) {
    const progress = await api.progress(profile.id);
    state.progress = progress.levels;
    applyToday(progress.today);
    pilotUI.setProgress(progress);
    await applyCub(progress.cub);
    if (state.level && !state.shared) pilotUI.opened(state.level);
    try {
      useHabitat(await api.habitat(profile.id));
    } catch {
      // no habitat yet
    }
  }
  showOutfit();
  $("zoo").hidden = !profile;
  renderLevelOptions();
  updateButtons();
  window.dispatchEvent(new Event("codezoo-player")); // plugins.js
}

// The player who was playing was removed: no name, stars or program of theirs stays on the page
async function playerRemoved() {
  await playerChosen(null);
  const first = visibleLevels()[0];
  if (first) await loadLevel(first.id);
}

function applyToday(today) {
  state.over = Boolean(today?.over);
  updateButtons();
  if (state.over && !state.playing) players.showGoodbye(state.level?.pack);
}

async function checkToday() {
  if (!state.player) {
    state.over = false;
    updateButtons();
    if (!players.chosen && !players.classroom) players.choose(); // the one who played was removed
    return;
  }
  try {
    const progress = await api.progress(state.player.id);
    applyToday(progress.today);
    const wasOn = pilotUI.on;
    pilotUI.setProgress(progress); // a grown-up may have turned the pilot on or off
    await applyCub(progress.cub); // ... or Cub mode
    if (pilotUI.on && !wasOn && state.level && !state.shared) pilotUI.opened(state.level);
  } catch {
    // the player was removed by a grown-up: ask who is playing
    players.choose();
  }
}

setInterval(async () => {
  if (!state.player || document.visibilityState !== "visible" || document.querySelector("dialog[open]")) return;
  try {
    applyToday(await api.addTime(state.player.id, HEARTBEAT_SECONDS));
  } catch {
    // server stopped or player removed; nothing to count
  }
}, HEARTBEAT_SECONDS * 1000);

// --- level -------------------------------------------------------------------------

function renderLevelOptions() {
  const select = $("level-select");
  const option = (l) => {
    const progress = state.progress[l.id];
    const stars = starText(progress?.stars || 0);
    // done, started (run but not solved yet) or not started: the mark in the list
    const status = progress?.solved ? "done" : progress ? "started" : "new";
    const only = l.signature ? `${animalEmoji(l.animal)} ` : "";
    const island = l.minPython ? ` [${l.locked ? "🔒 " : ""}Python ${l.minPython}]` : "";
    const kind = l.task && l.task !== "build" ? `${taskIcon(l.task)} ` : ""; // 🐞 fix the bug
    // the tooltip names the commands the level is about, after the kind of practice
    const commands = commandsText(l);
    const title = commands ? `${taskName(l.task)} · 🧩 ${commands}` : taskName(l.task);
    return el("option", { value: l.id, title, "data-status": status }, `${l.id} · ${kind}${only}${l.title}${island}${stars ? `  ${stars}` : ""}`);
  };
  // the command filter keeps only the levels that use the picked commands
  const levels = visibleLevels().filter(levelMatches);
  // before the list: how many levels it shows of all of them (lit while the filter is on)
  const total = visibleLevels().length;
  const count = $("level-count");
  count.textContent = `${levels.length}/${total}`;
  count.classList.toggle("on", levels.length !== total);
  count.title = t("{shown} of {total} levels", { shown: levels.length, total });
  renderCommandFilter(); // the funnel round the count
  // a level opened by its link that isn't in this player's list still shows in the menu
  const open = state.levels.find((l) => l.id === state.level?.id);
  if (open && !levels.includes(open)) levels.unshift(open);
  // in a class: the teacher's picks for today first, then every other level
  const today = levels.filter((l) => l.assigned);
  if (today.length && today.length < levels.length) {
    select.replaceChildren(
      el("optgroup", { label: t("⭐ Today") }, ...today.map(option)),
      el("optgroup", { label: t("All levels") }, ...levels.filter((l) => !l.assigned).map(option)),
    );
  } else {
    select.replaceChildren(...levels.map(option));
  }
  if (state.level) select.value = state.level.id;
  levelMenu.refresh();
}

// --- the commands a level is about ---------------------------------------------------
// level.blocks (from the server): the blocks the level's solution uses, else the ones it
// opens. Named like the gallery names them, with this animal's words (catch, not grab).
let commandCache = null;
function commandEntries() {
  const names = state.level?.pack.actions || {};
  const key = `${lang()}|${JSON.stringify(names)}`;
  if (commandCache?.key !== key) {
    let entries = [];
    try {
      entries = galleryEntries(names);
    } catch {
      // the blocks can't be built (no Blockly): the commands go by their keys
    }
    commandCache = { key, byKey: new Map(entries.map((entry) => [entry.key, entry])) };
  }
  return commandCache.byKey;
}
// "step", "repeat -times (count with i )": the block's own words (blocks.js ownWords)
// blocks whose own words are only an example value ("0", "count") get a name
const COMMAND_NAMES = { var: "a variable", number: "a number", text: "a text" };
const commandWords = (key) => (COMMAND_NAMES[key] ? t(COMMAND_NAMES[key]) : commandEntries().get(key)?.name || key);
const commandsText = (level) => (level.blocks || []).map(commandWords).join(", ");

// the funnel next to the level list: the commands picked in the catalog (gallery.js
// openFilter); the level list keeps the levels that use all of them (AND) or any (OR)
const levelMatches = (level) => {
  const picks = [...state.commandPicks];
  if (!picks.length) return true;
  const uses = (key) => level.blocks?.includes(key);
  return state.commandMode === "or" ? picks.some(uses) : picks.every(uses);
};

// how many of the player's levels use each command
function commandCounts() {
  const counts = new Map();
  for (const level of visibleLevels()) {
    for (const key of level.blocks || []) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

// the funnel: lit with how many commands are picked; its tooltip names them
function renderCommandFilter() {
  const button = $("command-filter");
  const picks = [...state.commandPicks];
  button.classList.toggle("on", picks.length > 0);
  $("command-filter-count").textContent = picks.length ? String(picks.length) : "";
  const joined = picks.map(commandWords).join(state.commandMode === "or" ? ` ${t("or")} ` : ` ${t("and")} `);
  const what = picks.length ? `${t("Levels that use")}: ${joined}` : t("Filter the levels by their commands");
  const words = `${what} · ${$("level-count").title}`;
  button.title = words;
  button.setAttribute("aria-label", words);
}

// the picked commands as chips: ✕ on one takes it out of the filter, the last ✕ clears all;
// "and"/"or" between them says how they combine (in the catalog's filter bar)
function pickChips(changed) {
  const picks = [...state.commandPicks];
  if (!picks.length) return [];
  const entries = commandEntries();
  const parts = [];
  picks.forEach((key, i) => {
    if (i) parts.push(el("span", { class: "command-pick-join" }, t(state.commandMode === "or" ? "or" : "and")));
    const entry = entries.get(key);
    const chip = el(
      "button",
      { type: "button", class: "command-chip command-pick", title: `${t("Take it out of the filter")}: ${commandWords(key)}` },
      ...(entry?.icon ? [el("img", { class: "chip-icon", src: iconImage(entry.icon), alt: "" })] : []),
      commandWords(key),
      el("span", { class: "command-pick-x", "aria-hidden": "true" }, "✕"),
    );
    if (entry?.colour) chip.style.setProperty("--chip", entry.colour);
    chip.addEventListener("click", () => {
      state.commandPicks.delete(key);
      changed();
    });
    parts.push(chip);
  });
  const all = el("button", { type: "button", class: "command-pick-clear small", title: t("Clear the filter"), "aria-label": t("Clear the filter") }, `✕ ${t("Clear all")}`);
  all.addEventListener("click", () => {
    state.commandPicks.clear();
    changed();
  });
  parts.push(all);
  return parts;
}

function openCommandFilter() {
  gallery.openFilter({
    picks: state.commandPicks,
    get mode() {
      return state.commandMode;
    },
    set mode(value) {
      state.commandMode = value;
    },
    counts: commandCounts(),
    matching: () => visibleLevels().filter(levelMatches).length,
    chips: (changed) => pickChips(changed), // the picked ones with ✕, in the catalog's bar
    onChange: commandFilterChanged,
  });
}

function addCommandFilter(key) {
  state.commandPicks.add(key);
  commandFilterChanged();
}

// the picks or AND/OR changed: the level list follows, and an open level the filter leaves
// out gives way to the first level that matches (with none, it stays)
function commandFilterChanged() {
  renderLevelOptions();
  const open = state.levels.find((l) => l.id === state.level?.id);
  if (state.shared || !open || levelMatches(open)) return;
  const first = visibleLevels().find(levelMatches);
  if (first) loadLevel(first.id);
}

// the commands of the open level as coloured chips with their pictures; a tap on one adds
// it to the level list's filter
function commandChips(level) {
  const keys = state.levels.find((l) => l.id === level.id)?.blocks || level.blockSets?.solution || level.unlockedBlocks || [];
  if (!keys.length) return null;
  const entries = commandEntries();
  const chips = keys.map((key) => {
    const entry = entries.get(key);
    const chip = el(
      "button",
      { type: "button", class: "command-chip", title: `${t("Add it to the filter")}: ${commandWords(key)}` },
      ...(entry?.icon ? [el("img", { class: "chip-icon", src: iconImage(entry.icon), alt: "" })] : []),
      commandWords(key),
    );
    if (entry?.colour) chip.style.setProperty("--chip", entry.colour);
    chip.addEventListener("click", () => addCommandFilter(key));
    return chip;
  });
  return el("p", { class: "command-chips" }, el("span", { class: "command-chips-name" }, `🧩 ${t("Commands:")}`), ...chips);
}

const MUST_USE = {
  For: "for", While: "while", If: "if", Compare: "== <", BoolOp: "and / or", UnaryOp: "not",
  FString: 'f"…"', MethodCall: ".method()", Subscript: "[ ]", Assign: "x = …",
  AugAssign: "x += …", BinOp: "+ * /", Comment: "#", Break: "break", Continue: "continue",
  FunctionDef: "def", Return: "return", Try: "try / except", Raise: "raise", Assert: "assert",
  Import: "import", List: "[…]", Tuple: "(a, b)", Dict: "{key: value}", Set: "{a, b}",
  Global: "global", Comprehension: "[… for …]", Recursion: t("a function that calls itself"),
  Lambda: "lambda", Yield: "yield", YieldFrom: "yield from", Generator: "yield",
  GeneratorExp: "(… for …)", ClassDef: "class", Inheritance: "class A(B)", Decorator: "@decorator",
  With: "with", Match: "match / case", AsyncFunction: "async def", Await: "await",
  AnnAssign: "x: int", TString: 't"…"', TypeAlias: "type X = …",
};

const animalEmoji = (id) => state.animals.find((a) => a.id === id)?.emoji || "🐾";


let nextHint = null; // renderGoal's: shows the level's next hint and gives it
function renderGoal() {
  const level = state.level;
  const rules = [];
  if (level.constraints.maxLines) rules.push(t("{n} lines or fewer", { n: level.constraints.maxLines }));
  if (level.constraints.mustUse?.length) {
    rules.push(t("use {what}", { what: level.constraints.mustUse.map((n) => MUST_USE[n] || n).join(", ") }));
  }
  const hintButton = el("button", { type: "button", class: "small" }, t("Hint"));
  const hint = el("span", { class: "hint", "aria-live": "polite" }); // read out when shown
  const showHint = () => {
    hint.textContent = level.hints[state.hintsShown - 1] || "";
    hintButton.disabled = state.hintsShown >= level.hints.length;
  };
  // the next hint (the last one again when all are out): the button, and "prehraj nápovedu"
  nextHint = () => {
    if (state.hintsShown < level.hints.length) state.hintsShown += 1;
    showHint();
    return hint.textContent;
  };
  hintButton.addEventListener("click", () => speak(nextHint()));
  showHint();
  hintButton.disabled = level.hints.length === 0 || state.hintsShown >= level.hints.length;
  const task = level.task || "build";
  const parts = [
    // what kind of practice it is: 🐞 fix the bug, 🧩 finish the code, ...
    el("p", { class: `task-badge task-${task}` }, `${taskIcon(task)} ${taskName(task)}`),
    el("h2", {}, level.title, " ", readAloudButtons()),
    el("p", {}, `${describeGoal(level, currentGoal())}.`),
    el("p", {}, t("Stars for: {rules}", { rules: rules.length ? rules.join("; ") : t("just solving it") })),
    commandChips(level),
  ];
  if (task === "fix" || task === "finish") parts.push(el("p", {}, taskHow(task)));
  // for the grown-up beside a cub (read by the grown-up, so it isn't read aloud)
  if (level.coplay) parts.push(el("p", { class: "coplay" }, `👪 ${level.coplay}`));
  if (level.ask) parts.push(renderAsk(level.ask));
  if (level.locked) parts.push(el("p", { class: "message err" }, `🔒 ${level.locked}`));
  parts.push(el("div", { class: "hint-row" }, hintButton, hint));
  $("goal").replaceChildren(...parts.filter(Boolean));
}

// A debugger question (level "ask"): what a variable holds after a line runs. The child
// guesses first; when the run passes that line, the guess is checked against the value the
// debugger saw. It doesn't change the stars: it is practice in reading a program.
function renderAsk(ask) {
  const input = el("input", { type: "text", class: "ask-guess", size: "8", autocomplete: "off", spellcheck: "false", "aria-label": t("My guess") });
  input.value = state.askGuess || "";
  input.addEventListener("input", () => {
    state.askGuess = input.value;
  });
  const answer = el("span", { class: "ask-answer", "aria-live": "polite" });
  state.askAnswer = answer;
  return el(
    "div",
    { class: "ask" },
    el("p", {}, `❓ ${t("What will {name} hold after line {line} runs? Guess, then press Step.", ask)}`),
    el("label", { class: "ask-row" }, el("span", {}, t("My guess")), input),
    answer,
  );
}

const plainValue = (text) => String(text ?? "").trim().replace(/^(['"])(.*)\1$/, "$2").trim();

// the run passed the asked line: check the guess (once per run)
function checkAsk(step) {
  const ask = state.level?.ask;
  if (!ask || state.askDone || step.error || step.line !== ask.line || !state.askAnswer) return;
  state.askDone = true;
  const value = watch.locals.get(ask.name) ?? watch.globals.get(ask.name);
  const guess = plainValue(state.askGuess);
  let text;
  if (value === undefined) text = t("{name} has no value yet after line {line}.", ask);
  else if (!guess) text = t("{name} holds {value}.", { ...ask, value });
  else if (guess === plainValue(value)) text = `✅ ${t("Right! {name} holds {value}.", { ...ask, value })}`;
  else text = `🤔 ${t("{name} holds {value}, you guessed {guess}. Step through again and watch it change.", { ...ask, value, guess })}`;
  state.askAnswer.textContent = text;
  speak(text);
}

function renderWorlds() {
  const worlds = state.level.worlds || [state.level.world];
  if (worlds.length < 2) {
    $("worlds").replaceChildren();
    return;
  }
  const buttons = worlds.map((_, index) => {
    const button = el("button", { type: "button", "aria-pressed": String(index === state.variant) }, `${t("World")} ${index + 1}`);
    button.addEventListener("click", () => chooseWorld(index));
    return button;
  });
  $("worlds").replaceChildren(...buttons, el("span", { class: "note" }, t("Your program must work in every world. Try them all!")));
}

function chooseWorld(index) {
  if (index === state.variant) return;
  state.variant = index;
  invalidateRun();
  renderWorlds();
  renderGoal();
  stage.load(state.level, currentWorld(), currentGoal());
  describeStage();
}

function renderAnimals() {
  const select = $("animal-select");
  select.replaceChildren(...animalOptions(state.animals)); // grouped by habitat
  const level = state.level;
  if (!level) return;
  select.value = level.pack.id;
  showBreeds();
  select.disabled = level.signature || level.animals.length < 2;
  select.title = level.signature ? t("Only the {animal} can play this level.", { animal: level.pack.animalName }) : "";
}

function renderFiles() {
  const level = state.level;
  // files of their own from module 7, where `import` is taught
  const canAdd = !level.cub && (level.blockSets?.soFar || level.unlockedBlocks || []).includes("import");
  files.setLevel(level.files, level.pack.actions, { canAdd });
}

async function loadLevel(id) {
  stopPlayback();
  state.shared = null;
  const level = await api.level(id, state.animal);
  location.hash = id;
  $("level-select").value = id;
  levelMenu.refresh();
  await showLevel(level);
  pilotUI.opened(level);
}

// A level from the editor or a share link (index.html#play=...): checked by the engine like
// a level file, played like any other, but nothing is saved to a player's progress.
async function loadShared(link) {
  try {
    return await playSharedLevel(decodeShare(link).level, { quiet: false });
  } catch (error) {
    $("result").replaceChildren(el("div", { class: "message err" }, t("This shared level can't be played: {message}", { message: error.message })));
    return false;
  }
}

async function playSharedLevel(level, { quiet = true } = {}) {
  stopPlayback();
  try {
    state.shared = level;
    $("level-select").value = "";
    levelMenu.refresh();
    await showLevel(await api.previewLevel(level, state.animal));
  } catch (error) {
    state.shared = null;
    if (!quiet) throw error;
    $("result").replaceChildren(el("div", { class: "message err" }, t("This shared level can't be played: {message}", { message: error.message })));
    return false;
  }
  return true;
}

async function showLevel(level) {
  state.level = level;
  code.setCommands(level.pack.actions); // the animal's own command names, in their blocks' colours
  state.variant = 0;
  state.hintsShown = 0;
  state.askGuess = ""; // the debugger question's guess (renderAsk)
  code.setBreakpoints([]); // a new level starts without breakpoints
  state.askDone = false;
  for (const key of ["print", "parse"]) dropEdit(key);
  docs.reset();
  invalidateRun();

  renderGoal();
  renderWorlds();
  renderAnimals();
  renderFiles();
  if (!state.shared) renderLevelOptions(); // also the cub strip; marks the open level
  stage.load(level, currentWorld(), currentGoal());
  describeStage();
  showOutfit();
  showDiagnostics([]);
  const typing = level.mode === "both_editable" || level.mode === "code_first";
  setEdit({ blocks: true, code: typing });
  if (level.debug && !state.cub) debugSwitches.turnAllOn(); // a level about the debugger (m01-l07b)
  blocks.setPalette(paletteOf(level));
  await loadProgram(level.starter);
  blocks.resize();
  updateButtons();
  speak(goalSpeech());
}

// A classmate's program from the class gallery: their level with their code in the panes.
async function playSharedProgram(payload) {
  try {
    await loadLevel(payload.level);
    await loadProgram(payload.source);
  } catch (error) {
    $("result").replaceChildren(el("div", { class: "message err" }, error.message));
  }
}

// The teacher picked other levels (or unlocked all of them): show the new list.
async function refreshLevels() {
  state.levels = await api.levels(state.animal);
  renderLevelOptions();
  if (state.shared || !state.levels.length) return;
  // the teacher picked today's levels: go to the first one (unless already on one of them)
  const today = visibleLevels().filter((l) => l.assigned);
  if (today.length && !today.some((l) => l.id === state.level?.id)) {
    await loadLevel(today[0].id);
  } else if (!visibleLevels().some((l) => l.id === state.level?.id)) {
    await loadLevel(visibleLevels()[0].id);
  }
}

// For screen readers: the world in words (the stage itself is a picture).
const DIRECTIONS = { north: "up", east: "right", south: "down", west: "left" };
function describeStage() {
  const world = currentWorld();
  const pack = state.level.pack;
  const items = (world.items || []).map(([x, y, tile]) =>
    t("{item} at ({x}, {y})", { item: pack.itemNames?.[tile]?.one || pack.items?.[tile] || tile, x, y }),
  );
  const parts = [
    t("{width} by {height} squares.", { width: world.size[0], height: world.size[1] }),
    t("The {animal} is at ({x}, {y}), facing {direction}.", {
      animal: pack.animalName || pack.animal,
      x: world.position[0],
      y: world.position[1],
      direction: t(DIRECTIONS[world.facing] || world.facing),
    }),
    items.length ? `${items.join(", ")}.` : "",
    world.walls?.length ? t("Rocks: {list}.", { list: world.walls.map(([x, y]) => `(${x}, ${y})`).join(", ") }) : "",
  ];
  $("stage-description").textContent = parts.filter(Boolean).join(" ");
}

// --- stage view: 2D or 3D -----------------------------------------------------------

// The teacher can allow only one stage view for the class (a slow tablet: 2D only). Then the
// 3D switch goes away and the child's own choice is kept for later; with both allowed it's back.
let classViews = null;
// the 2D/3D button in the player's group, with the 3D detail in its panel (look.js)
const stageView = setupStageButton($("stage-view"), { onPick: (view) => useView(view === "3d") });
async function applyViews(views) {
  classViews = views.length === 1 ? views[0] : null;
  stageView.update({ locked: classViews });
  const want3d = classViews ? classViews === "3d" : readSetting(VIEW_KEY) !== "2d";
  if (want3d !== (stage !== stage2d)) await useView(want3d, { save: false });
}

async function useView(want3d, { save = true } = {}) {
  stopPlayback();
  let next = stage2d;
  if (want3d) {
    try {
      const module = await import("./stage3d.js");
      if (!module.webglAvailable()) throw new Error("no WebGL");
      stage3d ??= new module.Stage3D($("stage"));
      next = stage3d;
    } catch {
      stageView.update({ can3d: false }); // this device can't draw 3D; the 2D stage works everywhere
      next = stage2d;
    }
  }
  if (next !== stage) stage.detach();
  stage = next;
  stageView.update({ view: stage === stage2d ? "2d" : "3d" });
  showOutfit();
  stage.setSpeed(Number($("speed").value));
  if (save && !classViews) saveSetting(VIEW_KEY, stage === stage2d ? "2d" : "3d");
  if (state.level) {
    invalidateRun();
    stage.load(state.level, currentWorld(), currentGoal());
    describeStage();
  }
}

// --- language ------------------------------------------------------------------------

function renderLanguages() {
  fillLangSelect($("lang")); // a drawn flag and "SK"; the full name on hover
}

// (the language is `langCode`: `code` is the Python pane, used further down)
async function changeLanguage(langCode, { save = true } = {}) {
  stopPlayback();
  setLang(langCode, { save });
  translatePage();
  players.relabel();
  updateButtons();
  debugSwitches.relabel();
  renderWatch();
  state.levels = await api.levels(state.animal);
  state.animals = await api.animals();
  renderLevelOptions();
  if (!state.level) return;
  const level = state.shared
    ? await api.previewLevel(state.shared, state.animal)
    : await api.level(state.level.id, state.animal);
  state.level = level;
  code.setCommands(level.pack.actions); // the animal's own command names, in their blocks' colours
  renderGoal();
  renderWorlds();
  renderAnimals();
  renderFiles();
  invalidateRun();
  stage.load(level, currentWorld(), currentGoal());
  describeStage();
  blocks.redefine();
  blocks.setPalette(paletteOf(level));
  const text = state.text;
  if (text) {
    const parsed = await api.parse(text);
    if (parsed.ok) blocks.load(parsed.program, level.pack.actions, text, parsed.positions);
  } else {
    blocks.load({ type: "Program", id: "program", body: [] }, level.pack.actions, "", {});
  }
  renderTints();
}

// --- the console: what print() writes, as the run reaches each print() ----------------

const MAX_CONSOLE = 20000; // characters kept; older text scrolls away

function printToConsole(text, glow, error = false) {
  const box = $("console");
  const piece = el("span", { class: [glow ? "fresh" : "", error ? "console-error" : ""].join(" ").trim() }, text);
  box.append(piece);
  while (box.textContent.length > MAX_CONSOLE && box.firstChild !== piece) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
  if (glow) setTimeout(() => piece.classList.remove("fresh"), 50);
}

// where an error stopped the run, before its message: "Line 3: ", or "tricks.py, line 3: "
function errorPlace(error) {
  if (error.file) return `${placeText(error)}: `;
  return error.line ? t("Line {line}: ", { line: error.line }) : "";
}
// one call of a traceback
function frameText(frame) {
  if (frame.function !== "<program>") {
    return frame.file ? t("{place}, in {function}()", { place: placeText(frame), function: frame.function }) : t("line {line}, in {function}()", frame);
  }
  return frame.file ? placeText(frame) : t("line {line}, in the program", frame);
}

// An error that stopped the run, like Python prints it: where it happened (from the outside
// in), then the line and what went wrong. A program Python can't read shows its first
// problem. In red, after what was printed before it.
function problemsToConsole(run) {
  const lines = [];
  const error = run.error;
  if (error) {
    const trace = error.traceback || [];
    if (trace.length > 1) {
      lines.push(t("Where it happened, from the outside in:"));
      for (const frame of trace.slice(-8)) {
        lines.push(`  ${frameText(frame)}`);
      }
    }
    lines.push(errorPlace(error) + error.message);
  } else {
    const problem = (run.diagnostics || []).find((d) => d.severity === "error");
    if (problem) lines.push(t("line {line}: {message}", problem));
  }
  if (!lines.length) return;
  const box = $("console");
  box.append(el("span", { class: "console-error" }, `${lines.join("\n")}\n`));
  box.scrollTop = box.scrollHeight;
}

function clearConsole() {
  $("console").replaceChildren();
}

// --- running -----------------------------------------------------------------------

// A new program (or a new level, world or view) needs a new run. With `keepPlace` (only the
// code changed) the animal stays where the old run left it: the steps it already played are
// kept in state.resume, and "▶ Continue" goes on from there with the new program (ensureRun).
function invalidateRun({ keepPlace = false } = {}) {
  if (!keepPlace) state.resume = null;
  else if (state.run?.steps && state.stepIndex > 0) state.resume = state.run.steps.slice(0, state.stepIndex);
  stopPlayback();
  state.run = null;
  asking = null; // an answer still on its way is about the old program
  state.mark = null;
  state.stepIndex = 0;
  renderLanes(null);
  $("result").replaceChildren();
  $("feeling").replaceChildren();
  clearConsole();
  state.stack = [];
  renderStack();
  code.highlight(0);
  blocks.highlight(null);
  watch.reset();
  renderWatch();
  state.askDone = false;
  if (state.askAnswer) state.askAnswer.textContent = "";
  updateButtons();
  showStart();
  classroom.screenChanged(screenNow);
}

// What the teacher sees with "Watch" (classroom.js): the open level, the program, and how
// its last run went ("changed" once the program is no longer the one that ran).
function screenNow() {
  const level = state.level;
  const ran = state.lastRun;
  return {
    level: level?.id || "",
    title: level?.title || "",
    animal: level?.pack?.animalName || "",
    text: state.text,
    run: ran?.level === level?.id ? { ...ran.summary, changed: ran.text !== state.text } : null,
  };
}

function runSummary(run) {
  const check = run.check;
  return {
    solved: Boolean(check?.solved),
    stars: check ? check.stars.filter((s) => s.earned).length : 0,
    message: check ? check.message : t("Python can't read this program yet. Look under the code."),
    line: run.error?.line || null,
  };
}

// The call stack as nested burrows: one box for every function that is still running.
// Without a change it draws the whole stack at once (reset, step back); with "push" a new
// call lands on top of the others, with "pop" the newest one lifts off, so a child can
// follow a call going in and coming back out. Instant when nothing plays (stepping back,
// speed "instant") and with less motion.
const stackFrame = (frame, i) =>
  el("div", { class: "frame", style: `margin-left:${i * 14}px` }, `${frame.name}(${frame.args.join(", ")})`);

// The stack stands in the drawing's bottom left corner and grows up, as a stack does: the
// first call at the bottom, each new call on top. At most as tall as the drawing; placed
// again whenever the stage, its pane or the stack changes size.
function placeStack() {
  const box = $("callstack");
  const pane = box.offsetParent;
  const drawing = $("stage").firstElementChild || $("stage");
  if (!pane || !box.childElementCount) return;
  const area = pane.getBoundingClientRect();
  const rect = drawing.getBoundingClientRect();
  box.style.maxHeight = `${Math.max(0, rect.height - 16)}px`;
  box.style.top = `${rect.bottom - area.top - pane.clientTop + pane.scrollTop - 8 - box.offsetHeight}px`;
  box.style.left = `${rect.left - area.left - pane.clientLeft + pane.scrollLeft + 8}px`;
}
// the choices of a "Which number?" (commandbar.js) stand in the middle of its
// bottom. They take no room, so nothing moves when they come or go
function placeNote() {
  const choices = $("stage-choices");
  const pane = document.querySelector(".stage-pane");
  if (!pane.offsetParent) return;
  const area = pane.getBoundingClientRect();
  const rect = ($("stage").firstElementChild || $("stage")).getBoundingClientRect();
  const top = rect.top - area.top - pane.clientTop + pane.scrollTop;
  const left = rect.left - area.left - pane.clientLeft + pane.scrollLeft;
  choices.style.maxWidth = `${Math.max(0, rect.width - 16)}px`;
  choices.style.top = `${top + Math.max(8, rect.height - choices.offsetHeight - 8)}px`;
  choices.style.left = `${left + (rect.width - choices.offsetWidth) / 2}px`;
}
// What the voice does and says (commandbar.js) lies in the world's top left corner, where it takes
// no room, and never on the board: over it, or in a narrower box to its left. Only when a board
// leaves room for neither, it is a line of its own over the drawing. On a narrow screen the
// panes are tabs: with the stage out of sight, it is beside the blocks.
let lineFor = ""; // the level and size it has a line of its own for (with it the drawing is lower:
// asking again would make it jump in and out)
const BESIDE = 104; // px, how tall it may get beside a board
let placedFor = ""; // what it was placed for: the page isn't touched again for the same
function placeCommandBar() {
  const bar = $("command-bar");
  const pane = document.querySelector(".stage-pane");
  const home = pane.offsetParent ? pane : document.querySelector(".blocks-pane .pane-title");
  if (bar.parentElement !== home) (home === pane ? $("stage") : home.querySelector(".pane-tools")).before(bar);
  if (home !== pane || bar.hidden) {
    placedFor = "";
    bar.classList.remove("in-world");
    bar.removeAttribute("style");
    return;
  }
  // (offset sizes: a scrollbar that comes or goes is no other size)
  const key = [state.level?.id, pane.offsetWidth, pane.offsetHeight, $("stage-note").hidden, stage === stage2d].join(" ");
  if (key === lineFor) return;
  const rect = $("stage").getBoundingClientRect();
  const board = stage.boardBox?.();
  const spots = [rect.left, rect.top, rect.width, board?.top, board?.back.x, board?.back.y, board?.front.x, board?.front.y];
  const asked = `${key} ${pane.scrollTop} ${pane.scrollLeft} ${spots.map(Math.round).join(" ")} ${bar.offsetHeight}`;
  if (asked === placedFor) return;
  lineFor = "";
  bar.classList.add("in-world");
  // from where it would be at 0, 0 (beside the goal the pane is a grid, which counts from the column)
  bar.style.top = bar.style.left = "0px";
  const zero = bar.getBoundingClientRect();
  bar.style.top = `${rect.top - zero.top + 8}px`;
  bar.style.left = `${rect.left - zero.left + 8}px`;
  bar.style.maxWidth = `${Math.max(0, rect.width - 16)}px`;
  bar.style.maxHeight = "";
  bar.classList.remove("beside");
  const placed = () => (placedFor = `${asked.slice(0, asked.lastIndexOf(" "))} ${bar.offsetHeight}`);
  if (!board || rect.top + 8 + bar.offsetHeight <= board.top) return placed();
  // beside the board, in more lines: as wide as the board's edge leaves at the lowest of them
  const low = rect.top + 8 + BESIDE;
  const part = Math.max(0, Math.min(1, (low - board.back.y) / Math.max(1, board.front.y - board.back.y)));
  const room = board.back.x + (board.front.x - board.back.x) * part - rect.left - 16;
  if (room >= 140) {
    bar.style.maxWidth = `${room}px`;
    bar.style.maxHeight = `${BESIDE}px`;
    bar.classList.add("beside");
    return placed();
  }
  bar.classList.remove("in-world");
  bar.removeAttribute("style");
  lineFor = key;
  placedFor = "";
}
setInterval(() => {
  if (!$("command-bar").hidden && !nativeListOpen()) placeCommandBar(); // another level, or the camera moved
}, 300);
new MutationObserver(placeCommandBar).observe($("command-bar"), { attributes: true, attributeFilter: ["hidden"] });
const placer = new ResizeObserver(() => {
  placeStack();
  placeNote();
  placeCommandBar();
});
placer.observe($("stage"));
placer.observe($("stage-choices")); // shown, or another text

function renderStack(change) {
  const box = $("callstack");
  const moving = change && !state.seeking && stage.duration > 0 && !reducedMotion();
  // burrows still sinking away are not part of the stack any more
  for (const gone of box.querySelectorAll(".frame.pop")) if (!moving) gone.remove();
  const live = () => [...box.children].filter((node) => !node.classList.contains("pop"));
  if (change === "push" && live().length === state.stack.length - 1) {
    const node = stackFrame(state.stack.at(-1), state.stack.length - 1);
    if (moving) node.classList.add("push");
    node.addEventListener("animationend", () => node.classList.remove("push"), { once: true });
    box.append(node);
  } else if (change === "pop" && live().length === state.stack.length + 1) {
    const node = live().at(-1);
    if (moving) {
      node.classList.remove("push", "active");
      node.classList.add("pop");
      const remove = () => {
        if (!node.isConnected) return;
        node.remove();
        placeStack();
      };
      node.addEventListener("animationend", remove, { once: true });
      setTimeout(remove, 500); // in case the animation never runs
    } else node.remove();
  } else {
    box.replaceChildren(...state.stack.map(stackFrame));
  }
  live().forEach((node, i, all) => node.classList.toggle("active", i === all.length - 1));
  placeStack();
}

function stopPlayback() {
  state.token += 1;
  state.playing = false;
  updateButtons();
}

// Has the animal moved since the start? Then "▶ Run" becomes "▶ Continue" and Reset puts
// it back. A run that solved the level starts again from the beginning: "▶ Run".
function started() {
  return state.stepIndex > 0 || Boolean(state.resume);
}

function solvedAndDone() {
  const run = state.run;
  return Boolean(run?.steps && state.stepIndex >= run.steps.length && run.check?.solved);
}

function updateButtons() {
  const going = started() && !solvedAndDone();
  $("run").textContent = state.playing ? t("⏸ Pause") : going ? t("▶ Continue") : t("▶ Run");
  $("reset").disabled = state.playing ? false : !started();
  $("run").disabled = state.over && !state.playing;
  $("step").disabled = state.over;
}

// --- lanes: tasks and threads that run at the same time, on a simulated clock ---------------

const LANE_COLOURS = ["#4C97FF", "#59C059", "#FFAB19", "#CF63CF", "#5CB1D6", "#FF8C1A", "#995BA5", "#D65C5C"];
const lanes = { marks: [], rows: new Map(), cursor: null, end: 1 };

function renderLanes(run) {
  const box = $("lanes");
  lanes.marks = [];
  lanes.rows = new Map();
  if (!run?.lanes?.length || !run.steps) {
    box.hidden = true;
    box.replaceChildren();
    $("timeline").hidden = true;
    return;
  }
  lanes.end = Math.max(run.time || 0, 1);
  const rows = run.lanes.map((name, i) => {
    const track = el("div", { class: "lane-track" });
    track.style.setProperty("--lane", LANE_COLOURS[i % LANE_COLOURS.length]);
    const row = el("div", { class: "lane" }, el("span", { class: "lane-name", title: name }, name), track);
    lanes.rows.set(name, { row, track });
    return row;
  });
  const waitingSince = new Map(); // lane -> the tick it started waiting
  run.steps.forEach((step, index) => {
    const lane = lanes.rows.get(step.lane || "main");
    if (!lane) return;
    const waiting = step.note === t("waiting");
    const since = waitingSince.get(step.lane);
    if (since !== undefined && step.time > since) {
      // a bar for the time this lane waited while the others went on
      const bar = el("span", { class: "lane-span" });
      bar.style.left = `${(since / lanes.end) * 100}%`;
      bar.style.width = `${((step.time - since) / lanes.end) * 100}%`;
      lane.track.append(bar);
    }
    if (waiting) waitingSince.set(step.lane, step.time);
    else waitingSince.delete(step.lane);
    const mark = el("span", { class: `lane-mark${waiting ? " wait" : ""}`, title: `${step.lane} @ ${step.time}` });
    mark.style.left = `${((step.time || 0) / lanes.end) * 100}%`;
    lane.track.append(mark);
    lanes.marks[index] = mark;
  });
  lanes.cursor = el("span", { class: "lane-cursor" });
  rows[0].querySelector(".lane-track").append(lanes.cursor);
  box.replaceChildren(el("div", { class: "note" }, t("At the same time (done by tick {n}):", { n: run.time })), ...rows);
  box.hidden = false;
  const slider = $("timeline-range");
  slider.max = String(run.steps.length);
  slider.value = "0";
  $("timeline").hidden = false;
}

function markLanes(index) {
  const run = state.run;
  if (!run?.lanes?.length) return;
  lanes.marks.forEach((mark, i) => mark?.classList.toggle("done", i < index));
  const step = run.steps[Math.max(index - 1, 0)];
  for (const [name, { row }] of lanes.rows) row.classList.toggle("active", name === step?.lane);
  if (lanes.cursor) lanes.cursor.style.left = `${((step?.time || 0) / lanes.end) * 100}%`;
  $("timeline-range").value = String(index);
}

// Jump to a moment on the timeline: replay the steps up to it without waiting.
// With `stageAsIs` the stage already shows those steps (Continue after the code changed):
// only the code mark, the console and the values catch up, and the animal stays put.
async function seek(index, { stageAsIs = false } = {}) {
  const run = state.run;
  if (!run?.steps) return;
  stopPlayback();
  const token = state.token;
  state.stepIndex = index; // now, so a second "step back" while this replays goes one further
  if (!stageAsIs) stage.reset();
  clearConsole();
  state.stack = [];
  renderStack();
  watch.reset();
  state.askDone = false; // stepping back over the asked line asks again
  if (state.askAnswer) state.askAnswer.textContent = "";
  code.highlight(0);
  blocks.highlight(null);
  state.mark = null;
  const saved = stage.duration;
  stage.duration = 0;
  state.seeking = true;
  state.quietStage = stageAsIs;
  for (let i = 0; i < index && token === state.token; i++) await playStep(run.steps[i], i + 1);
  state.seeking = false;
  state.quietStage = false;
  stage.duration = saved;
  state.stepIndex = index;
  markLanes(index);
  renderWatch();
  updateButtons();
}

// The run of the program as it is now; null when the program changed before the answer came.
// Run and Step pressed again meanwhile wait for the same answer: one request, not one for each.
let asking = null;
function ensureRun() {
  if (!asking) {
    if (state.run) return state.run;
    const mine = {};
    mine.answer = askRun(mine).finally(() => {
      if (asking === mine) asking = null;
    });
    asking = mine;
  }
  return asking.answer;
}

async function askRun(mine) {
  const level = state.level.id;
  const resume = state.resume;
  if (!resume) stage.reset();
  const result = state.shared
    ? await api.runLevelData(state.shared, state.text, state.variant, docs.modules())
    : await api.run(state.level.id, state.text, state.player?.id, state.variant, { animal: state.level.pack.id, hints: state.hintsShown, watch: state.watchExpressions, modules: docs.modules() });
  if (asking !== mine) {
    if (result.progress) state.progress[level] = result.progress; // it was saved all the same
    return null;
  }
  state.run = result;
  state.lastRun = { level: state.level.id, text: state.text, summary: runSummary(result) };
  classroom.screenChanged(screenNow);
  state.stepIndex = 0;
  renderLanes(result);
  docs.program.diagnostics = result.diagnostics || [];
  if (!result.steps) files.show(null); // the program can't be read: the problem is there
  if (!files.shown) showDiagnostics(docs.program.diagnostics);
  if (result.progress) {
    state.medalBefore = medalOf(state.progress[state.level.id]);
    state.progress[state.level.id] = result.progress;
    renderLevelOptions();
  }
  // Continue after the code changed: where the new program starts by doing all the old one
  // did (a child added blocks after it), the animal goes on from where it stopped, without
  // moving back. Where the two differ earlier, it jumps back (at once) to where they part
  // and goes on from there. A program that can't run (no steps) leaves the animal where it
  // is, still to continue.
  if (resume && result.steps) {
    const same = (a, b) => JSON.stringify(a.events) === JSON.stringify(b.events);
    let done = 0;
    while (done < resume.length && done < result.steps.length && same(resume[done], result.steps[done])) done += 1;
    if (done === resume.length) await seek(done, { stageAsIs: true });
    else if (done) await seek(done);
    else stage.reset();
    if (asking !== mine) return null;
    state.resume = null; // only now: until here the button still says "▶ Continue"
  }
  return result;
}

// ▶ where a step is: on its line and its block, in the program or (its tab opens) in a helper file
function markPlace(step, kind, { ended = false } = {}) {
  const file = files.has(step?.file) ? step.file : null;
  state.mark = { file, line: (file ? step.file_line : step?.line) || 0, kind, ended };
  if (file === files.shown) showMark();
  else files.show(file); // and its mark (onShow)
}

// the mark of the file shown now: where the run is, if it is in this one
function showMark() {
  const { line, kind, ended } = state.mark?.file === files.shown ? state.mark : { line: 0, kind: "run", ended: false };
  if (files.view) {
    code.highlight(0); // both may be on the screen, ▶ is in one
    blocks.highlight(null);
    return files.highlight(line, kind);
  }
  files.clearMark();
  code.highlight(line, kind);
  blocks.highlight(ended ? END_OF_PROGRAM : line ? blockAtLine(line) : null, kind);
  if (!state.mark) showStart();
}

async function playStep(step, index) {
  // as in an IDE, the mark (and ▶) is on the line that runs next; the stage and the values
  // show what the line before did. After an error the mark stays on the line that broke.
  // After the last step the mark goes on the line under the program: it has ended.
  const kind = step.error ? "error" : "run";
  const steps = state.run?.steps || [];
  const ended = !step.error && index >= steps.length;
  const next = step.error || ended ? null : steps[index];
  markPlace(ended ? { line: endLine() } : next || step, kind, { ended });
  watch.apply(step, index);
  watch.next = next;
  checkAsk(step);
  if (!state.seeking) renderWatch();
  for (const event of step.events) {
    if (event.type === "call") {
      state.stack.push(event);
      renderStack("push");
    } else if (event.type === "return") {
      state.stack.pop();
      renderStack("pop");
    } else if (event.type === "print") {
      printToConsole(event.text, stage.duration > 0);
    } else if (!state.quietStage) {
      if (stage.duration > 0) fun.event(event);
      await stage.play(event);
    }
  }
}

let presses = 0; // pressed again before the run is here: the last press counts
async function play({ single = false } = {}) {
  if (state.over) return players.showGoodbye(state.level?.pack);
  const press = ++presses;
  let run;
  try {
    run = await ensureRun();
  } catch (error) {
    if (press !== presses) return;
    // e.g. the teacher paused the class, or picked other levels for today
    $("result").replaceChildren(el("div", { class: "message err" }, error.message));
    if (error.status !== 423 && error.status !== 403) pilotUI.error();
    return;
  }
  if (!run || press !== presses) return;
  if (!run.steps) {
    showResult(run);
    problemsToConsole(run);
    return;
  }
  const token = ++state.token;
  if (state.stepIndex === 0) fun.runStarted();
  state.playing = !single;
  linked.clear(); // ▶ marks the lines now
  files.clearLink();
  updateButtons();
  while (state.stepIndex < run.steps.length) {
    // steps of different lanes at the same tick happen together: play them together
    const first = run.steps[state.stepIndex];
    const batch = [first];
    while (
      !single && run.lanes?.length && state.stepIndex + batch.length < run.steps.length &&
      batch.length < 16 && run.steps[state.stepIndex + batch.length].time === first.time
    ) {
      batch.push(run.steps[state.stepIndex + batch.length]);
    }
    const start = state.stepIndex;
    state.stepIndex += batch.length;
    await Promise.all(batch.map((step, i) => playStep(step, start + i + 1)));
    markLanes(state.stepIndex);
    if (token !== state.token) return;
    if (single) break;
    // a breakpoint (a red dot on a line number): pause before that line runs
    const upcoming = run.steps[state.stepIndex];
    if (upcoming && (files.hasBreakpoint(upcoming.file, upcoming.file_line) || docs.hasBreakpoint(upcoming.file, upcoming.file_line || upcoming.line))) {
      state.playing = false;
      updateButtons();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, stage.duration / 2));
    if (token !== state.token) return;
  }
  state.playing = false;
  updateButtons();
  if (state.stepIndex >= run.steps.length) finish(run);
}

function finish(run) {
  // a run without print events (made by an older engine): show its output at the end
  if (run.output?.length && !$("console").textContent) printToConsole(`${run.output.join("\n")}\n`, false);
  problemsToConsole(run);
  // the mark stays where the program stopped: on the line under it, or on the line that broke
  showResult(run);
  stage.showFeeling(run.feeling);
  fun.finished(run, $("result"));
  if (state.over) setTimeout(() => players.showGoodbye(state.level?.pack), 1500); // let them see the result first
  else celebrateWithDance(run);
}

// --- the victory dance (Zoo party) ---------------------------------------------------
// A level whose goal is a dance, once solved, lets the child keep the program as their
// victory dance (in this browser only, fun.js victoryDance). After any other level solved
// with three stars, the animal dances it on its square once the stars have popped: only the
// dance's moves and sounds (the engine runs it again, dance.py), never moving the animal.
// Run, Reset, Step or another level stop it (state.token); "less motion" keeps the moves
// small and the Sounds switch keeps it quiet, as everywhere.

function isDanceLevel(level) {
  const goal = level?.goal;
  return goal?.type === "dance" || (goal?.type === "all" && goal.goals.some((g) => g.type === "dance"));
}

function celebrateWithDance(run) {
  const kept = victoryDance.get(state.player?.id);
  const earned = run.check ? run.check.stars.filter((s) => s.earned).length : 0;
  if (!kept || earned < 3 || isDanceLevel(state.level) || state.shared) return;
  const token = state.token;
  const delay = (stage.celebrationDelay?.() ?? 0) + 2200; // after the stars and the hearts
  setTimeout(() => {
    if (token === state.token && !state.playing) playVictoryDance(kept);
  }, delay);
}

async function playVictoryDance(source) {
  if (stage.duration === 0) return; // "instant" speed: no time to see a dance
  const token = state.token;
  let result;
  try {
    result = await api.dance(source, state.level?.pack?.id);
  } catch {
    return; // e.g. the teacher paused the class: no dance now
  }
  for (const event of result.events || []) {
    if (token !== state.token || state.playing) return;
    fun.event(event);
    await stage.play(event);
    await new Promise((resolve) => setTimeout(resolve, stage.duration / 2));
  }
}

// under a solved dance level: keep this program as the victory dance (or forget the old one)
function victoryDanceTools() {
  const player = state.player?.id;
  const note = el("span", { class: "note", "aria-live": "polite" });
  const keep = el("button", { type: "button", class: "small" }, t("💃 Keep as my victory dance"));
  const forget = el("button", { type: "button", class: "small" }, t("🗑️ Forget my victory dance"));
  forget.hidden = !victoryDance.get(player);
  keep.addEventListener("click", async () => {
    keep.disabled = true;
    const source = state.text;
    let result;
    try {
      result = await api.dance(source, state.level?.pack?.id);
    } catch (error) {
      result = { error: error.message };
    }
    keep.disabled = false;
    if (result.error) {
      note.textContent = result.error;
      return;
    }
    victoryDance.keep(player, source);
    forget.hidden = false;
    note.textContent = player
      ? t("Kept! After every level you solve with three stars, your animal dances it.")
      : t("Kept until you close the page: “Just try it” saves nothing.");
  });
  forget.addEventListener("click", () => {
    victoryDance.forget(player);
    forget.hidden = true;
    note.textContent = t("Your victory dance is forgotten.");
  });
  return el("div", { class: "result-tools victory-dance" }, keep, forget, note);
}

function showFeeling(feeling) {
  if (!feeling) {
    $("feeling").replaceChildren();
    return;
  }
  $("feeling").replaceChildren(
    el("span", { class: "face", "aria-hidden": "true" }, feeling.face),
    el("span", {}, feeling.text),
  );
}

// the medal this run is worth, when it goes on the shelf: the first one, or a better one
function medalWon(run, stars) {
  if (!run.progress || !run.check.solved) return null;
  const medal = medalOf({ solved: true, stars });
  if (medal <= (state.medalBefore ?? 0)) return null;
  return el("div", { class: "medal-won" }, coin(medal), el("span", {}, `${t("New on your shelf:")} ${medalName(medal)}`));
}

function showResult(run) {
  const parts = [];
  showFeeling(run.feeling);
  if (!run.check) {
    parts.push(el("div", { class: "message err" }, t("Python can't read this program yet. Look under the code.")));
  } else {
    const earned = run.check.stars.filter((s) => s.earned).length;
    const prefix = run.error ? errorPlace(run.error) : "";
    parts.push(
      el("div", { class: "stars", "aria-label": t("{n} of 3 stars", { n: earned }) }, "★".repeat(earned) + "☆".repeat(3 - earned)),
      el("div", { class: `message ${run.check.solved ? "ok" : "err"}` }, prefix + run.check.message),
      medalWon(run, earned),
      el("ul", {}, ...run.check.stars.map((s) => el("li", {}, `${s.earned ? "✓" : "✗"} ${s.label}`))),
    );
    let trace = run.error?.traceback || [];
    if (trace.length > 6) {
      // deep recursion: the start and the end tell the story
      trace = [...trace.slice(0, 3), { gap: trace.length - 5 }, ...trace.slice(-2)];
    }
    if (trace.length > 1) {
      parts.push(
        el("p", {}, t("Where it happened, from the outside in:")),
        el(
          "ol",
          { class: "traceback" },
          ...trace.map((f) =>
            el("li", {}, f.gap ? t("… {n} more …", { n: f.gap }) : frameText(f)),
          ),
        ),
      );
    }
    const files = Object.entries(run.files || {});
    if (files.length) {
      parts.push(
        el(
          "div",
          { class: "files-written" },
          ...files.map(([name, text]) => el("details", {}, el("summary", {}, `📄 ${name}`), el("pre", {}, text))),
        ),
      );
    }
  }
  for (const sticker of run.newStickers || []) {
    const reward = rewardOf(sticker.id);
    parts.push(el("div", { class: "sticker-new" }, reward ? `${reward.emoji} ${t("New in your zoo: {thing} ({name})", { thing: reward.name, name: sticker.name })}` : `${sticker.emoji} ${t("New sticker: {name}", sticker)}`));
  }
  if (run.suggestion) {
    const go = el("button", { type: "button", class: "small" }, t("Practise first"));
    go.addEventListener("click", () => loadLevel(run.suggestion.level));
    parts.push(
      el(
        "div",
        { class: "suggestion" },
        // the idea by its name ("for loops"), as the engine gives it in the page's language
        t("Tricky one! Want to practise {concept} on “{title}” first? You can come back any time.", {
          ...run.suggestion,
          concept: run.suggestion.name || run.suggestion.concept,
        }),
        " ",
        go,
      ),
    );
  }
  if (run.savedRun) {
    const story = el("button", { type: "button", class: "small" }, t("📖 Make a storybook"));
    story.addEventListener("click", () => openStory(run.savedRun));
    const save = el("button", { type: "button", class: "small" }, t("💾 Save this run"));
    save.addEventListener("click", () => download(`${run.level}.run.json`, JSON.stringify(run.savedRun)));
    const tools = el("div", { class: "result-tools" }, story, save);
    if (inClass && !state.shared && state.player) {
      const share = el("button", { type: "button", class: "small" }, t("🙋 Share with the class"));
      share.addEventListener("click", async () => {
        share.disabled = true;
        const message = await classroom.shareProgram(state.level, state.text, state.level.pack.id);
        tools.append(el("span", { class: "note" }, message));
      });
      tools.append(share);
    }
    parts.push(tools);
  }
  if (run.check?.solved && isDanceLevel(state.level) && !state.shared) parts.push(victoryDanceTools());
  if (run.check?.solved) parts.push(pilotUI.smileyRow());
  $("result").replaceChildren(...parts.filter(Boolean));
  speak([run.feeling?.text, run.check?.message].filter(Boolean).join(" "));
  pilotUI.afterRun(run);
}

async function openStory(savedRun) {
  const page = window.open("", "_blank");
  try {
    const { html } = await api.story(savedRun);
    if (page) {
      page.document.open();
      page.document.write(html);
      page.document.close();
    } else {
      download("storybook.html", html);
    }
  } catch (error) {
    page?.close();
    showDiagnostics([{ line: 0, severity: "error", message: error.message }]);
  }
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = el("a", { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- the zoo: stickers in the habitat, outfits, card codes ------------------------------

let zoo3d = null; // made once, the first time it is wanted

// The editor is in 3D also when the playground is flat: an emoji can't be painted. Flat where 3D
// fails, or where the child switched it to 2D (kept in this browser), for a slow computer.
const ZOO_VIEW_KEY = "codezoo.zooView";

async function zooView() {
  zoo.slow = false;
  if (readSetting(ZOO_VIEW_KEY) === "2d") return null;
  drawLight(stage === stage2d || zoo.light); // who plays in 2D, here or on the playground, may have a slow computer
  try {
    if (!zoo3d) {
      const { Zoo3D } = await import("./zoo3d.js");
      zoo3d = new Zoo3D(el("div", { class: "zoo-3d", "aria-hidden": "true" }));
      zoo3d.container.addEventListener("pointerdown", startTurning);
      zoo3d.onSlow = () => {
        zoo.slow = true;
        renderZoo();
      };
      // the mouse over the animal: what a tap would paint
      zoo3d.container.addEventListener("pointermove", (event) => {
        if (event.pointerType === "mouse" && !event.buttons && filling()) showPart(zoo3d.colourAt(event));
      });
      zoo3d.container.addEventListener("pointerdown", () => showPart(null));
      zoo3d.container.addEventListener("pointerleave", () => showPart(null));
      zoo3d.container.addEventListener("wheel", (event) => {
        event.preventDefault();
        zoo.view?.zoom(-Math.sign(event.deltaY) * 0.12);
      }, { passive: false });
    }
    zoo3d.open(state.level?.pack.id === zooAnimal() ? state.level.pack : { id: zooAnimal(), items: {} });
    return zoo3d;
  } catch (error) {
    console.error("My zoo stays flat:", error);
    zoo.no3d = true; // no brush either
    return null;
  }
}

async function openZoo() {
  if (!state.player) return players.choose();
  useHabitat(await api.habitat(state.player.id));
  $("zoo-error").textContent = "";
  $("card-code").value = "";
  const cardAnimal = state.level?.pack.id || "monkey";
  $("cards-link").href = window.CODEZOO_OFFLINE
    ? `cards-${cardAnimal}-${lang()}.html`
    : `cards.html?animal=${encodeURIComponent(cardAnimal)}&lang=${lang()}`;
  $("scan-card").hidden = !("BarcodeDetector" in window && navigator.mediaDevices?.getUserMedia);
  $("zoo-animal").replaceChildren(...animalOptions(state.animals || []));
  $("zoo-animals").replaceChildren(
    ...[...$("zoo-animal").options].map((option) => {
      const [face, ...name] = option.textContent.trim().split(" ");
      const button = el("button", { type: "button", title: name.join(" "), "aria-label": name.join(" "), "data-id": option.value }, face);
      button.addEventListener("click", () => showZooAnimal(option.value));
      return button;
    }),
  );
  await showZooAnimal(state.level?.pack.id || "monkey");
  $("zoo-dialog").showModal();
}

// To the flat view, or by the brush to the simple 3D world, where an animal can be painted. What was
// done can still be undone.
async function switchZooView(to) {
  if (zoo.switching) return;
  zoo.switching = true;
  saveSetting(ZOO_VIEW_KEY, to);
  zoo.light = to === "3d";
  if (zoo.view) zoo.side = zoo.view.side(); // the flat view shows the side that was seen
  // the animal stays where it stands in the flat view
  const stood = $("habitat").querySelector(".home-animal img")?.getBoundingClientRect();
  const area = $("habitat").getBoundingClientRect();
  zoo.view?.close();
  zoo.view = await zooView();
  if (stood?.height) {
    zoo.view?.standAs({
      side: zoo.side || "right",
      x: (stood.left + stood.width / 2 - area.left - area.width / 2) / area.height,
      bottom: (stood.bottom - area.top) / area.height,
      size: stood.height / area.height,
    });
  }
  zoo.switching = false;
  if (!$("zoo-dialog").open) return leaveZoo(); // closed meanwhile
  stage3d?.pause(Boolean(zoo.view));
  zoo.strip = zoo.view ? "draw" : "wear";
  renderZoo();
  $("zoo-tab-draw").focus({ preventScroll: true });
}

// Any animal can be dressed here, not only the one that is playing now
async function showZooAnimal(animal) {
  zoo.animal = animal;
  zoo.undo = [];
  zoo.redo = [];
  $("zoo-animal").value = animal;
  showZooBreeds();
  const chosen = $("zoo-animals").querySelector(`[data-id="${animal}"]`);
  for (const button of $("zoo-animals").children) button.setAttribute("aria-pressed", String(button === chosen));
  $("zoo-face").textContent = chosen?.textContent || "🐾";
  zoo.view = await zooView();
  stage3d?.pause(Boolean(zoo.view));
  renderZoo();
}

// the game's own animal menu says who can play this level
function playable(animal) {
  const menu = $("animal-select");
  return !menu.disabled && animal !== state.level?.pack.id && [...menu.options].some((option) => option.value === animal && !option.disabled);
}

function renderZoo() {
  const { stickers, placed } = zoo.habitat;
  const area = $("habitat");
  const wearing = outfitEmoji();
  const animal = el("div", { class: "home-animal", "aria-hidden": "true" }, state.animals?.find((a) => a.id === zooAnimal())?.emoji || state.level?.pack.emoji || "🐾");
  if (wearing) animal.append(el("span", { class: "outfit" }, wearing));
  // flat: its picture as it was dressed and painted, where there is 3D to take one; also with
  // nothing on, so that it is the same animal when the brush opens the 3D world
  if (!zoo.view) {
    const id = zooAnimal();
    const side = zoo.side || "right"; // as it stands at first on the playground, or as it was turned in 3D
    pictureOf(id, { always: true, sides: [side] }).then((made) => made?.[0] && id === zooAnimal() && animal.replaceChildren(el("img", { src: made[0], alt: "" })));
  }
  // what a sticker is here: its thing's emoji and name, or its own
  const face = (s) => rewardOf(s.id)?.emoji ?? s.emoji;
  const called = (s) => rewardOf(s.id)?.name ?? s.name;
  const pieces = stickers
    .filter((s) => placed[s.id])
    .map((s) => {
      // a button, so that the keyboard and a voice number reach it too
      const words = zoo.view ? t("Play with: {name}", { name: called(s) }) : t("Take out: {name}", { name: called(s) });
      const node = el("button", { type: "button", class: "placed", title: words, "aria-label": words, "data-said": called(s), "data-id": s.id }, el("span", {}, face(s)));
      node.style.left = `${placed[s.id][0]}%`;
      node.style.top = `${placed[s.id][1]}%`;
      node.addEventListener("pointerdown", (event) => startDrag(event, s.id, node));
      // the keyboard or a voice number (detail 0); a tap was already handled by startDrag
      node.addEventListener("click", (event) => event.detail === 0 && touch(s.id));
      return node;
    });
  area.classList.toggle("in-3d", Boolean(zoo.view)); // the buttons are there, their pictures are the badges
  const turning = zoo.view ? turnButtons() : null;
  area.replaceChildren(...(zoo.view ? [zoo.view.container] : [animal]), ...pieces, ...(turning ? [turning] : []));
  zoo.view?.show(stickers.filter((s) => placed[s.id]).map((s) => ({ id: s.id, emoji: s.emoji, at: placed[s.id], node: pieces.find((node) => node.dataset.id === s.id) })));
  // the rewards still to be won: a module of this player's levels each
  const modules = new Map(visibleLevels().map((level) => [level.module, level.moduleName]));
  const ahead = [...modules].filter(([module]) => moduleReward(module) && !stickers.some((s) => s.id === `module:${module}`));
  // only what can be done now, with the strip that is open
  const hints = {
    draw: [filling() ? t("Pick a colour, then tap a part of the animal. A part blinks when the mouse is on its colour.") : sheetItem() ? t("Draw with your finger or the mouse. Both sides are drawn at once.") : t("Draw right on the animal. Drag beside it to turn it.")],
    stickers: [
      !stickers.length ? t("Finish a module and something new stands in your zoo!") : zoo.view ? t("Tap a thing below to put it in or take it away. Tap it in the picture to play with it, or drag it.") : t("Tap a thing below to put it in or take it away. In the picture you can drag it."),
    ],
  }[zoo.strip] || [zoo.view ? t("Drag the picture to turn the animal.") : ""];
  $("zoo-hint").textContent = zoo.slow && zoo.view ? t("Is it slow? The 2D button at the top makes it quicker.") : hints.filter(Boolean).join(" ");
  $("zoo-hint").hidden = !$("zoo-hint").textContent;
  $("sticker-tray").replaceChildren(
    ...stickers.map((s) => {
      const words = `${called(s)}: ${s.name}`;
      const button = el("button", { type: "button", title: words, "aria-label": words, "aria-pressed": String(Boolean(placed[s.id])), "data-id": s.id }, face(s));
      button.addEventListener("click", async () => {
        if (placed[s.id]) return takeOut(s.id);
        await place(s.id, freeSpot());
        $("sticker-tray").querySelector(`[data-id="${CSS.escape(s.id)}"]`)?.focus({ preventScroll: true });
        zoo.view?.play(s.id);
      });
      return button;
    }),
    ...ahead.map(([module, name]) => {
      const reward = moduleReward(module);
      const words = t("{thing}: finish {module}", { thing: reward.name, module: name });
      return el("button", { type: "button", class: "ahead", disabled: "", title: words, "aria-label": words }, reward.emoji, el("span", { class: "needs", "aria-hidden": "true" }, "🔒"));
    }),
  );
  renderWardrobe();
  renderPaint();
  renderDrawing();
  $("zoo-play").hidden = !playable(zooAnimal());
  $("look-undo").disabled = !zoo.undo.length;
  $("zoo-flat").hidden = !zoo.view; // back by the brush
  $("look-redo").disabled = !zoo.redo.length;
  const { wear, paint, draw, marks } = zooLook();
  $("look-clear").disabled = !Object.keys(wear).length && !Object.keys(paint).length && !draw && !marks;
  showStrip();
}

// One strip at a time, or none: the picture is what matters
function showStrip(strip = zoo.strip) {
  if (strip === "draw" && !zoo.view) strip = "wear"; // paint is for 3D
  zoo.strip = strip;
  $("zoo-tab-draw").hidden = !zoo.view && Boolean(zoo.no3d); // flat, it opens the 3D world
  $("sheet").hidden = strip !== "draw" || !sheetItem();
  for (const section of $("zoo-strip").children) section.hidden = section.dataset.strip !== strip;
  $("zoo-strip").hidden = !strip || strip === "medals";
  $("habitat").classList.toggle("tooled", strip === "draw"); // things are in nobody's way
  $("medals").hidden = strip !== "medals";
  if (strip === "medals") {
    $("zoo-hint").hidden = true;
    drawShelf($("medals"), {
      levels: visibleLevels(),
      progress: state.progress,
      chosen: zoo.level,
      onPick: (level) => {
        zoo.level = level.id;
        showStrip();
        $("medals").querySelector(`[data-id="${CSS.escape(level.id)}"]`)?.focus({ preventScroll: true });
      },
      onPlay: (level) => {
        $("zoo-dialog").close();
        loadLevel(level.id);
      },
    });
  }
  for (const button of $("zoo-dialog").querySelectorAll("button[data-strip]")) button.setAttribute("aria-expanded", String(button.dataset.strip === strip));
}

// In 3D the picture is dragged to turn the animal: sideways round, up and down to tilt it. A tap
// with the bucket paints the part under it; beside the animal, it closes
// a strip that isn't a tool.
function startTurning(event) {
  if (event.button !== 0 || !zoo.view) return;
  event.preventDefault();
  const place = event.currentTarget;
  place.setPointerCapture(event.pointerId);
  // with a tool in the hand, the animal is drawn on; beside it, the picture turns it as always
  // (the bucket fills a part with a tap: dragged, it turns the animal too)
  if (zoo.strip === "draw" && !sheetItem() && !filling() && zoo.view.onAnimal(event)) return startMark(event, place);
  let last = event;
  let moved = false;
  // a tap to paint may slip further before it turns the animal instead
  const slip = filling() && zoo.view.colourAt(event) ? TAP * 3 : TAP;
  const move = (e) => {
    moved ||= Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) > slip;
    if (!moved) return;
    zoo.view?.rotate((e.clientX - last.clientX) * 0.012, (e.clientY - last.clientY) * 0.012);
    last = e;
  };
  const stop = (e) => {
    for (const [name, call] of [["pointermove", move], ["pointerup", stop], ["pointercancel", stop]]) place.removeEventListener(name, call);
    if (e.type !== "pointerup" || moved) return;
    // painting only with the bucket in the hand, so that a tap never paints by accident
    const colour = filling() ? zoo.view?.colourAt(e) : null;
    if (colour) return void paintPart(colour);
    // a tool in the hand stays there: only its own button puts it away
    if (["draw", "stickers"].includes(zoo.strip)) return;
    zoo.strip = "";
    renderZoo();
  };
  place.addEventListener("pointermove", move);
  place.addEventListener("pointerup", stop);
  place.addEventListener("pointercancel", stop);
}

// the same with buttons, for the keyboard and voice numbers
function turnButtons() {
  const step = Math.PI / 6;
  const ways = [
    ["up", "↑", t("Tilt up"), [0, -step]],
    ["left", "←", t("Turn it left"), [-step, 0]],
    ["home", "⟲", t("As it was"), null],
    ["right", "→", t("Turn it right"), [step, 0]],
    ["down", "↓", t("Tilt down"), [0, step]],
    ["closer", "+", t("Closer"), 0.25],
    ["further", "−", t("Further away"), -0.25],
  ];
  const pad = el("div", { class: "turning", role: "group", "aria-label": t("Turn the animal") }, ...ways.map(([id, sign, words, by]) => {
    const button = el("button", { type: "button", class: `turn-${id}`, title: words, "aria-label": words }, sign);
    button.addEventListener("click", () => (by === null ? zoo.view?.straighten() : Array.isArray(by) ? zoo.view?.rotate(...by, { smooth: true }) : zoo.view?.zoom(by)));
    return button;
  }));
  // behind one button: most turn it by dragging
  const open = el("button", { type: "button", class: "round turning-open", title: t("Turn the animal"), "aria-label": t("Turn the animal") }, icon("turn"));
  const show = () => {
    pad.hidden = !zoo.turning;
    open.setAttribute("aria-expanded", String(zoo.turning));
  };
  open.addEventListener("click", () => {
    zoo.turning = !zoo.turning;
    show();
  });
  show();
  return el("div", { class: "zoo-turn" }, pad, open);
}

// Every animal has clothes and colours of its own: one piece for each place (head, face, neck,
// back), as many places as wanted
const OUTFIT_NAMES = {
  hat: () => t("top hat"), cap: () => t("cap"), sunhat: () => t("straw hat"), flowers: () => t("flower wreath"),
  party: () => t("party hat"), graduate: () => t("graduation cap"), crown: () => t("crown"), wizard: () => t("wizard's hat"),
  round: () => t("glasses"), glasses: () => t("sunglasses"), bow: () => t("bow tie"), scarf: () => t("scarf"),
  medal: () => t("medal"), cape: () => t("cape"), wings: () => t("wings"),
};
const zooAnimal = () => zoo.animal || state.level?.pack.id || "monkey";

// a look as it is kept: without a drawing when there is none
const wholeLook = ({ wear = {}, paint = {}, draw = {}, marks = [] }) => {
  const sheets = Object.fromEntries(Object.entries(draw).filter(([, lines]) => lines.length));
  return { wear, paint, ...(Object.keys(sheets).length ? { draw: sheets } : {}), ...(marks.length ? { marks } : {}) };
};
const zooLook = () => wholeLook(lookOf(zooAnimal()));

function saveLook(change) {
  const now = zooLook();
  zoo.undo.push(now);
  zoo.redo = [];
  return saveHabitat({ look: { animal: zooAnimal(), ...wholeLook({ ...now, ...change }) } });
}
// one step back (from undo to redo) or forward again
function stepLook(from, to) {
  if (!from.length) return;
  to.push(zooLook());
  saveHabitat({ look: { animal: zooAnimal(), ...from.pop() } });
}

// 🎲 clothes that are unlocked and any colours; undo takes it back
function surprise() {
  const one = (list) => list[Math.floor(Math.random() * list.length)];
  const wear = {};
  for (const [place, often] of [["head", 0.9], ["face", 0.4], ["neck", 0.6], ["back", 0.4]]) {
    const choice = zoo.habitat.outfits.filter((o) => o.open && o.place === place);
    if (choice.length && Math.random() < often) wear[place] = one(choice).id;
  }
  const paint = {};
  for (const colour of zoo.view?.colours().slice(0, 6) || []) if (Math.random() < 0.7) paint[colour] = one(PAINTS)[0];
  return saveLook(zoo.view ? { wear, paint } : { wear });
}

function renderWardrobe() {
  const { wear = {} } = lookOf(zooAnimal());
  const name = (o) => (o.place ? OUTFIT_NAMES[o.id]?.() ?? o.id : t("nothing"));
  const button = (o) => {
    const on = o.place ? wear[o.place] === o.id : !Object.keys(wear).length;
    const label = o.open ? name(o) : `${name(o)}: ${t("Needs {n} things in your zoo", { n: o.needs })}`;
    const node = el(
      "button",
      { type: "button", "aria-pressed": String(on), title: label, "aria-label": label, "data-id": o.id },
      o.emoji || t("nothing"),
      o.open ? null : el("span", { class: "needs", "aria-hidden": "true" }, `🔒${o.needs}`),
    );
    node.disabled = !o.open;
    node.addEventListener("click", async () => {
      const { [o.place]: old, ...rest } = wear;
      await saveLook({ wear: !o.place ? {} : old === o.id ? rest : { ...rest, [o.place]: o.id } });
      $("outfits").querySelector(`[data-id="${o.id}"]`)?.focus({ preventScroll: true });
    });
    return node;
  };
  // a row for each place: one thing can be worn there
  const places = [["", ""], ["head", t("On the head")], ["face", t("On the eyes")], ["neck", t("Round the neck")], ["back", t("On the back")]];
  $("outfits").replaceChildren(
    ...places.map(([place, words]) =>
      el("div", { class: "outfit-row", role: "group", "aria-label": words }, words ? el("span", { class: "outfit-place" }, words) : null, ...zoo.habitat.outfits.filter((o) => o.place === place).map(button)),
    ),
  );
}

// Paint (3D only): pick a colour, then tap a part of the animal, or its colour in the row of parts
const PAINTS = [
  ["e53935", () => t("red")], ["fb8c00", () => t("orange")], ["fdd835", () => t("yellow")], ["7cb342", () => t("green")],
  ["26a69a", () => t("sea green")], ["4fc3f7", () => t("light blue")], ["1e63d6", () => t("blue")], ["8e44ad", () => t("purple")],
  ["ff80ab", () => t("pink")], ["8d5a3b", () => t("brown")], ["ffffff", () => t("white")], ["9e9e9e", () => t("grey")], ["2b2b2b", () => t("black")],
];
let brush = PAINTS[0][0];

// --- the crayon: lines on the wings or the cape, whichever is worn (drawing.js) ---
let crayon = 2; // how thick: 1-3
let tool = "bucket"; // a whole part of the animal; or one of TOOLS, or "rubber"
const filling = () => zoo.strip === "draw" && tool === "bucket" && !sheetItem();
const TOOL_NAMES = { bucket: () => t("bucket: a whole part"), crayon: () => t("crayon"), brush: () => t("brush"), pencil: () => t("pencil"), spray: () => t("spray"), rubber: () => t("rubber") };
// a line drawn with what is picked now (the crayon is what a line without a tool was drawn with)
const newLine = (p) => ({ c: tool === "rubber" ? "" : brush, s: crayon, ...(tool === "crayon" || tool === "rubber" ? {} : { t: tool }), p });
let patterns = 0; // which pattern comes next
// what is drawn on: the animal itself (null), or the wings or the cape while they are worn
const sheetItem = () => {
  const { back } = lookOf(zooAnimal()).wear || {};
  return zoo.target === back && DRAWN.includes(back) ? back : null;
};
const marksOf = () => lookOf(zooAnimal()).marks || [];

// A line on the animal, or its rubber
function startMark(event, place) {
  const lines = marksOf();
  const line = newLine([]);
  const mark = zoo.view.startMark(line, lines.length);
  const view = zoo.view;
  const move = (e) => {
    for (const one of e.getCoalescedEvents?.() || []) mark.go(one);
    mark.go(e);
  };
  const stop = (e) => {
    for (const [name, call] of [["pointermove", move], ["pointerup", stop], ["pointercancel", stop]]) place.removeEventListener(name, call);
    const p = mark.end();
    if (e.type !== "pointerup" || !p.length || zoo.view !== view) return;
    if (tool === "rubber") {
      const left = view.rubbedOut(lines, p, crayon);
      if (left.some((one, i) => one !== lines[i]) || left.length !== lines.length) saveLook({ marks: left });
    } else addMark({ ...line, p });
  };
  mark.go(event);
  place.addEventListener("pointermove", move);
  place.addEventListener("pointerup", stop);
  place.addEventListener("pointercancel", stop);
}
function addMark(line) {
  if (roomOn(marksOf(), line)) return saveLook({ marks: [...marksOf(), line] });
  $("zoo-error").textContent = t("The animal is full of drawings. Rub something out, or undo.");
}
const baseOf = (item) => lookOf(zooAnimal()).paint?.[sheetKey(item)] ?? null;
const linesOf = (item) => lookOf(zooAnimal()).draw?.[item] || [];
const saveLines = (item, lines) => saveLook({ draw: { ...lookOf(zooAnimal()).draw, [item]: lines } });

function addLines(item, more) {
  const lines = [...linesOf(item)];
  for (const line of more) {
    if (!roomFor(lines, line)) {
      $("zoo-error").textContent = t("This sheet is full. Take a clean one, or undo.");
      break;
    }
    lines.push(line);
  }
  if (lines.length === linesOf(item).length) return drawSheet($("sheet"), item, lines, { base: baseOf(item) });
  return saveLines(item, lines);
}

function renderDrawing() {
  if (!zoo.view) return;
  if (!sheetItem()) zoo.target = "body"; // the wings were taken off
  const item = sheetItem();
  const pick = (id, sign, label, on, press, extra = {}) => {
    const button = el("button", { type: "button", title: label, "aria-label": label, "data-id": id, ...extra }, sign);
    button.setAttribute(extra.role ? "aria-checked" : "aria-pressed", String(on));
    button.addEventListener("click", () => {
      press();
      // the strip was drawn again: the keyboard stays on the same button
      $("zoo-strip").querySelector(`[data-strip="draw"] [data-id="${id}"]`)?.focus({ preventScroll: true });
    });
    return button;
  };
  const body = pick("body", $("zoo-face").textContent, t("the animal"), !item, () => {
    zoo.target = "body";
    renderZoo();
  });
  $("sheets").replaceChildren(
    body,
    ...DRAWN.map((id) => {
      const outfit = zoo.habitat.outfits.find((o) => o.id === id);
      const name = OUTFIT_NAMES[id]();
      const label = outfit.open ? name : `${name}: ${t("Needs {n} things in your zoo", { n: outfit.needs })}`;
      const button = pick(id, outfit.emoji, label, id === item, () => {
        zoo.target = id;
        if (tool === "bucket") tool = "crayon"; // only the animal has parts to fill
        if (lookOf(zooAnimal()).wear?.back === id) renderZoo();
        else saveLook({ wear: { ...lookOf(zooAnimal()).wear, back: id } });
      });
      button.disabled = !outfit.open;
      if (!outfit.open) button.append(el("span", { class: "needs", "aria-hidden": "true" }, `🔒${outfit.needs}`));
      return button;
    }),
  );
  const radio = { role: "radio" };
  $("draw-tools").replaceChildren(
    ...[...(item ? [] : ["bucket"]), ...TOOLS, "rubber"].map((id) =>
      pick(id, icon(id), TOOL_NAMES[id](), id === tool, () => {
        tool = id;
        renderZoo(); // the hint too
      }, radio)),
  );
  $("zoo-tab-draw").replaceChildren(icon(tool));
  // the bucket has no thickness and leaves no lines; the others don't fill parts
  const fills = tool === "bucket" && !item;
  $("paint-line").hidden = !fills;
  for (const id of ["crayon-sizes", "draw-pattern", "draw-clear"]) $(id).hidden = fills;
  $("crayon-sizes").replaceChildren(
    ...[[1, t("thin")], [2, t("medium thick")], [3, t("thick")]].map(([size, label]) =>
      pick(String(size), el("span", { class: `dot dot-${size}` }), label, size === crayon, () => {
        crayon = size;
        renderDrawing();
      }, radio)),
  );
  $("crayons").replaceChildren(
    ...PAINTS.map(([colour, name]) => {
      const button = pick(colour, "", name(), tool !== "rubber" && colour === brush, () => {
        brush = colour;
        if (tool === "rubber") tool = "crayon";
        renderPaint();
        renderDrawing();
      }, radio);
      button.style.background = `#${colour}`;
      return button;
    }),
  );
  $("draw-clear").disabled = !(item ? linesOf(item) : marksOf()).length;
  if (item) {
    drawSheet($("sheet"), item, linesOf(item), { base: baseOf(item) });
  }
}

function startCrayon(event) {
  const item = sheetItem();
  if (event.button !== 0 || !item) return;
  event.preventDefault();
  const sheet = $("sheet");
  sheet.setPointerCapture(event.pointerId);
  const box = sheet.getBoundingClientRect();
  const line = newLine([]);
  const lines = linesOf(item);
  const add = (e) => {
    const spot = [((e.clientX - box.left) / box.width) * 255, ((e.clientY - box.top) / box.height) * 255].map((value) => Math.max(0, Math.min(255, Math.round(value))));
    const [x, y] = line.p.slice(-2);
    if (line.p.length && Math.hypot(spot[0] - x, spot[1] - y) < 2) return;
    line.p.push(...spot);
  };
  const move = (e) => {
    for (const one of e.getCoalescedEvents?.() || []) add(one);
    add(e);
    drawSheet(sheet, item, lines, { now: line, base: baseOf(item) });
  };
  const stop = (e) => {
    for (const [name, call] of [["pointermove", move], ["pointerup", stop], ["pointercancel", stop]]) sheet.removeEventListener(name, call);
    if (e.type === "pointerup") addLines(item, [line]);
    else drawSheet(sheet, item, lines, { base: baseOf(item) });
  };
  add(event);
  drawSheet(sheet, item, lines, { now: line, base: baseOf(item) });
  sheet.addEventListener("pointermove", move);
  sheet.addEventListener("pointerup", stop);
  sheet.addEventListener("pointercancel", stop);
}

function paintPart(colour) {
  const { paint = {} } = lookOf(zooAnimal());
  return saveLook({ paint: { ...paint, [colour]: brush } });
}

// a part of the animal and its colour in the row, shown together
function showPart(colour) {
  zoo.view?.point(colour, brush);
  for (const button of $("paint-parts").querySelectorAll("button")) button.classList.toggle("pointed", button.dataset.id === colour);
}

function renderPaint() {
  if (!zoo.view) return;
  const { paint = {} } = lookOf(zooAnimal());
  zoo.view.point(null);
  const swatch = (colour, label) => {
    const button = el("button", { type: "button", title: label, "aria-label": label, "data-id": colour });
    button.style.background = `#${paint[colour] || colour.slice(-6)}`;
    // where on the animal this one is
    button.addEventListener("pointerenter", () => showPart(colour));
    button.addEventListener("pointerleave", () => showPart(null));
    button.addEventListener("focus", () => button.matches(":focus-visible") && showPart(colour));
    button.addEventListener("blur", () => showPart(null));
    button.addEventListener("click", async () => {
      await paintPart(colour);
      $("paint-parts").querySelector(`[data-id="${colour}"]`)?.focus({ preventScroll: true });
    });
    return button;
  };
  const worn = zoo.view.clothesColours();
  $("paint-parts").replaceChildren(
    el("span", { class: "outfit-place" }, t("Its colours:")),
    ...zoo.view.colours().slice(0, 10).map((colour, i) => swatch(colour, t("Paint part {n} (it blinks on the animal)", { n: i + 1 }))),
    ...(worn.length ? [el("span", { class: "outfit-place" }, t("Its clothes:"))] : []),
    ...worn.map((colour) => swatch(colour, t("Paint: {name}", { name: OUTFIT_NAMES[colour.split(":")[0]]() }))),
  );
  $("zoo-tab-draw").style.setProperty("--brush", `#${brush}`); // what a tap paints with
  $("paint-reset").disabled = !Object.keys(paint).length;
}

// what the server keeps about the zoo: the looks go to the 3D stages, an emoji to the flat one
function useHabitat(habitat) {
  zoo.habitat = habitat;
  const { outfits, outfit, looks } = habitat;
  const old = outfits.find((o) => o.id === outfit);
  setLooks(looks, old?.place ? { wear: { [old.place]: old.id } } : {});
  showOutfit();
}
function outfitEmoji(animal = zooAnimal()) {
  const { wear = {} } = lookOf(animal);
  const first = ["head", "face", "neck", "back"].map((place) => wear[place]).find(Boolean);
  return zoo.habitat?.outfits.find((o) => o.id === first)?.emoji || "";
}
// An animal's pictures as it was made in "My zoo", one looking to each of the sides; null: nothing was made, or there is no 3D to take it
async function pictureOf(animal, { always = false, sides = ["right"] } = {}) {
  const look = lookOf(animal);
  if (!always && !["wear", "paint", "marks"].some((part) => Object.keys(look[part] || {}).length)) return null;
  try {
    const { portrait } = await import("./portrait.js");
    return look === lookOf(animal) ? sides.map((side) => portrait(animal, breedOf(animal), look, side)) : null; // null: changed meanwhile
  } catch (error) {
    console.error("No picture of the animal:", error);
    return null;
  }
}
// The flat playground shows that picture, else the emoji of what the animal wears
async function showOutfit() {
  if (stage !== stage2d) return; // the 3D stage dresses its own; asked again when the view changes
  const animal = state.level?.pack.id || "monkey";
  const look = lookOf(animal);
  const [left, right] = (await pictureOf(animal, { sides: ["left", "right"] })) || [];
  if (look !== lookOf(animal) || animal !== (state.level?.pack.id || "monkey")) return; // changed meanwhile
  stage2d.setPortrait(right ? { id: animal, left, right } : null);
  stage2d.setOutfit(right ? "" : outfitEmoji(animal));
}

// A look shows at once and is saved behind it: a child draws the next line before the server has
// answered about the last one. Changes are sent one after another, and of the looks that wait,
// only the newest: it has the others in it.
let saving = Promise.resolve();
let changes = 0;
const newest = new Map(); // animal -> the number of its last change of look
async function saveHabitat(body) {
  const player = state.player.id;
  const mine = ++changes;
  if (body.look) {
    const { animal, ...look } = body.look;
    newest.set(animal, mine);
    useHabitat({ ...zoo.habitat, looks: { ...zoo.habitat.looks, [animal]: look } });
    renderZoo();
  }
  const outdated = () => body.look && newest.get(body.look.animal) !== mine;
  const sent = saving.then(() => (outdated() ? null : api.setHabitat(player, body)));
  saving = sent.catch(() => {});
  try {
    const kept = await sent;
    if (!kept || mine !== changes || state.player?.id !== player) return; // a newer change is on its way
    useHabitat(kept);
    renderZoo();
    $("zoo-error").textContent = "";
  } catch (error) {
    $("zoo-error").textContent = error.message;
    if (mine !== changes || state.player?.id !== player) return;
    useHabitat(await api.habitat(player)); // as it was kept
    renderZoo();
  }
}

// a place for a new thing: the freest of a few on the meadow, away from the animal in the middle
function freeSpot() {
  const taken = [[50, 45], [50, 60], ...Object.values(zoo.habitat.placed)];
  const tries = Array.from({ length: 14 }, () => [16 + Math.random() * 68, 34 + Math.random() * 30]);
  const room = ([x, y]) => Math.min(...taken.map(([a, b]) => Math.hypot(x - a, (y - b) * 0.8)));
  return tries.sort((a, b) => room(b) - room(a))[0];
}

// tapped in the picture: in 3D it is played with, in the flat zoo it goes back to the strip
function touch(id) {
  if (!zoo.view) return takeOut(id);
  sfx.poke();
  zoo.view.play(id);
}

function place(id, spot) {
  return saveHabitat({ placed: { ...zoo.habitat.placed, [id]: spot.map((v) => Math.round(Math.max(0, Math.min(100, v)))) } });
}

// back to the row below: the sticker stays the child's
async function takeOut(id) {
  const { [id]: _, ...placed } = zoo.habitat.placed;
  await saveHabitat({ placed });
  $("sticker-tray").querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}

const TAP = 6; // pixels a finger may slip and it is still a tap
// moved, it stays where it is dropped, or goes back when that is on the strip; tapped: touch()
function startDrag(event, id, node) {
  if (event.button !== 0) return;
  event.preventDefault();
  node.setPointerCapture(event.pointerId);
  const box = $("habitat").getBoundingClientRect();
  const across = (e) => ((e.clientX - box.left) / box.width) * 100;
  const down = (e) => ((e.clientY - box.top) / box.height) * 100;
  const strip = $("zoo-strip").hidden ? null : $("zoo-strip").getBoundingClientRect();
  const onStrip = (e) => strip && e.clientX > strip.left && e.clientX < strip.right && e.clientY > strip.top;
  const outside = (e) => across(e) < 0 || across(e) > 100 || down(e) < 0 || down(e) > 100 || onStrip(e);
  let moved = false;
  const move = (e) => {
    moved ||= Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) > TAP;
    if (!moved) return;
    node.style.left = `${across(e)}%`;
    node.style.top = `${down(e)}%`;
    zoo.view?.move(id, outside(e) ? [-1, -1] : zoo.view.placeOf([across(e), down(e)], id));
    $("habitat").classList.toggle("letting-go", outside(e));
  };
  const stop = () => {
    for (const [name, call] of [["pointermove", move], ["pointerup", up], ["pointercancel", cancel]]) node.removeEventListener(name, call);
    $("habitat").classList.remove("letting-go");
  };
  const up = (e) => {
    stop();
    if (!moved) touch(id);
    else if (outside(e)) takeOut(id);
    else place(id, zoo.view ? zoo.view.placeOf([across(e), down(e)], id) : [across(e), down(e)]);
  };
  const cancel = () => {
    stop();
    renderZoo(); // back where it was
  };
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", cancel);
}

async function unlockCard(code) {
  try {
    const result = await api.unlock(state.player.id, code);
    $("zoo-error").textContent = "";
    useHabitat(await api.habitat(state.player.id));
    renderZoo();
    const open = el("button", { type: "button", class: "small" }, t("Play it now"));
    open.addEventListener("click", () => {
      $("zoo-dialog").close();
      loadLevel(result.card.level);
    });
    $("card-result").replaceChildren(
      `${rewardOf(result.sticker.id)?.emoji ?? result.sticker.emoji} ${result.new ? t("New in your zoo: {thing} ({name})", { thing: rewardOf(result.sticker.id)?.name ?? "", name: result.sticker.name }) : t("You already have what this card gives.")} `,
      open,
    );
  } catch (error) {
    $("card-result").replaceChildren();
    $("zoo-error").textContent = error.message;
  }
}

// Optional: read the QR code on a card with the camera. The picture stays on this device.
async function scanCard() {
  const video = $("scan-video");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  } catch {
    $("zoo-error").textContent = t("The camera is not available. Type the code instead.");
    return;
  }
  video.hidden = false;
  video.srcObject = stream;
  await video.play();
  const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
  const stop = () => {
    for (const track of stream.getTracks()) track.stop();
    video.hidden = true;
  };
  const started = Date.now();
  while (!video.hidden && Date.now() - started < 20000 && $("zoo-dialog").open) {
    const codes = await detector.detect(video).catch(() => []);
    const found = codes.find((c) => c.rawValue.toLowerCase().startsWith("codezoo:card:"));
    if (found) {
      stop();
      $("card-code").value = found.rawValue.slice("codezoo:card:".length);
      return unlockCard(found.rawValue);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  stop();
}

// --- wiring ------------------------------------------------------------------------

$("run").addEventListener("click", () => {
  if (state.playing) return stopPlayback();
  if (solvedAndDone()) {
    // solved: "▶ Run" plays it again from the start
    invalidateRun();
    stage.reset();
  }
  play();
});
$("step").addEventListener("click", () => {
  stopPlayback();
  play({ single: true });
});
$("reset").addEventListener("click", () => {
  files.show(null); // where it starts
  invalidateRun(); // also forgets where the animal had got to: back to "▶ Run"
  stage.reset();
});
$("speed").addEventListener("input", (event) => stage.setSpeed(Number(event.target.value)));
$("timeline-range").addEventListener("input", (event) => seek(Number(event.target.value)));
$("python-select").addEventListener("change", async (event) => {
  setPython(event.target.value || null);
  saveSetting(PYTHON_KEY, event.target.value);
  state.levels = await api.levels(state.animal);
  renderLevelOptions();
  if (state.level) loadLevel(state.level.id);
});
// ✏️ what can be changed, in Blocks and in Python ("let me type"); ◫ where two files show at once.
// Each is a button with a menu between the panes, as for 🐞 (pairmenu.js). Every level opens with
// its blocks unlocked. A file of the level is locked: there ✏️ offers a copy (filemenu.js)
const LOCKED = { blocks: false, code: false };
const pairOf = (kind, more) =>
  setupPair({ menu: $(`${kind}-menu`), master: $(`${kind}-pair`), buttons: [...document.querySelectorAll(`[data-pair="${kind}"]`)], ...more });
const editPair = pairOf("edit", {
  get: () => (files.view ? LOCKED : state.edit),
  set: setEdit,
  instead: (button) => Boolean(files.view) && (files.offerCopy(button), true),
});
const splitPair = pairOf("split", { get: () => files.split, set: (next) => files.setSplit(next) });
function setEdit(next) {
  state.edit = next;
  code.setEditable(next.code);
  blocks.setLocked(!next.blocks);
  $("panes").classList.toggle("blocks-locked", !next.blocks);
  showPairs();
}
function showPairs() {
  editPair.show();
  splitPair.show();
  for (const button of [$("split-menu"), $("split-blocks"), $("split-code")]) button.hidden = !files.canSplit;
}

// 🐸 the pond: Python's >>> prompt under the console (repl.py on the engine). Its variables
// live as long as this page; ↑ and ↓ go through the lines typed, like the 3.13 REPL
const pond = { session: null, history: [], back: 0, more: false };
$("pond-input").placeholder = t("Try Python here, then press Enter");
$("pond").addEventListener("submit", async (event) => {
  event.preventDefault();
  const line = $("pond-input").value;
  if (!line.trim() && !pond.more) return;
  $("pond-input").value = "";
  if (line.trim()) pond.history.push(line);
  pond.back = 0;
  printToConsole(`${pond.more ? "..." : ">>>"} ${line}\n`, false);
  try {
    const reply = await api.pond(pond.session, line);
    pond.session = reply.session;
    pond.more = reply.more;
    if (reply.output.length) printToConsole(`${reply.output.join("\n")}\n`, true);
    if (reply.error) printToConsole(`${reply.error}\n`, true, true);
  } catch (error) {
    pond.more = false;
    printToConsole(`${error.message}\n`, false, true);
  }
  $("pond-prompt").textContent = pond.more ? "..." : ">>>";
});
$("pond-input").addEventListener("keydown", (event) => {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  pond.back = Math.max(0, Math.min(pond.history.length, pond.back + (event.key === "ArrowUp" ? 1 : -1)));
  $("pond-input").value = pond.back ? pond.history[pond.history.length - pond.back] : "";
});

// 📖 the block and command gallery (gallery.js), from the Blocks pane or the Python pane
const gallery = new Gallery($("block-gallery"), {
  context: () => ({
    names: state.level?.pack.actions || {},
    levelId: state.shared ? null : state.level?.id, // where a gallery example plays
    unlocked: state.level?.unlockedBlocks || [],
    modules: state.level?.blockModules || {},
    typing: state.edit.code,
  }),
  onUse(entry, typing) {
    files.leaveHelper();
    if (typing) {
      // the code at the cursor, on a line of its own, indented like the line it goes into
      const area = $("code");
      const before = area.value.slice(0, area.selectionStart);
      const lineStart = before.lastIndexOf("\n") + 1;
      const indent = before.slice(lineStart).match(/^\s*/)[0];
      const atLineStart = before.slice(lineStart).trim() === "";
      const text = entry.code.split("\n").map((line, i) => (i ? indent + line : line)).join("\n");
      area.focus();
      area.setRangeText(atLineStart ? `${text}\n${indent}` : `\n${indent}${text}`, area.selectionStart, area.selectionEnd, "end");
      area.dispatchEvent(new Event("input"));
      return true;
    }
    return blocks.addEntry(entry.key);
  },
});
// "📖 Show in the gallery" from a block's menu (right click or long press, blocks.js)
window.addEventListener("codezoo-gallery", (event) => gallery.open({ from: "blocks", key: event.detail }));
for (const button of document.querySelectorAll(".gallery-open")) {
  button.addEventListener("click", () => {
    if (button.dataset.gallery === "blocks") {
      gallery.open({ from: "blocks", key: blocks.selectedEntry() });
    } else {
      // the word at the cursor in the code, if it names a block
      const area = $("code");
      const at = area.selectionStart;
      const word = (area.value.slice(0, at).match(/\w+$/)?.[0] || "") + (area.value.slice(at).match(/^\w*/)?.[0] || "");
      gallery.open({ from: "code", word: /^[A-Za-z_]\w*$/.test(word) ? word : null });
    }
  });
}
renderWatch();
$("level-select").addEventListener("change", (event) => loadLevel(event.target.value));
$("command-filter").addEventListener("click", openCommandFilter);
$("player").addEventListener("click", () => players.choose());
$("lang").addEventListener("change", (event) => changeLanguage(event.target.value));
window.addEventListener("hashchange", () => {
  const id = location.hash.slice(1);
  if (id.startsWith("play=")) {
    loadShared(id.slice(5));
    return;
  }
  if (id !== state.level?.id && visibleLevels().some((l) => l.id === id)) loadLevel(id);
});
$("animal-select").addEventListener("change", (event) => switchAnimal(event.target.value));
$("zoo").addEventListener("click", () => openZoo());
// ⚙️ settings; its "Advanced" opens the grown-ups' area (not on a classroom hub: the
// teacher's screen has those settings)
// ⚙️ Settings; the Python release is shown there, lent from its place in the page while it is open
$("look").addEventListener("click", () => {
  const python = el("label", {}, el("span", {}, t("Python release")), $("python-select"));
  const dialog = openLook({ advanced: players.classroom ? null : () => players.openGrownups(), extra: [python] });
  dialog.addEventListener("close", () => $("python-home").append($("python-select")));
});
// The level and what runs it: in the Playground's title, beside the stage they are about; on a
// narrow screen, where the panes are tabs, back in the top bar so ▶ Run is there from every tab
const narrow = window.matchMedia("(max-width: 800px)");
function placeRunRow() {
  const row = document.querySelector(".run-group");
  if (narrow.matches) document.querySelector(".run-home").after(row);
  else document.querySelector(".stage-title").after(row);
}
narrow.addEventListener("change", placeRunRow);
placeRunRow();
$("reset-view").addEventListener("click", resetAllZoom);
$("card-form").addEventListener("submit", (event) => {
  event.preventDefault();
  unlockCard($("card-code").value);
});
$("scan-card").addEventListener("click", () => scanCard());
$("paint-reset").addEventListener("click", () => saveLook({ paint: {} }));
for (const button of $("zoo-dialog").querySelectorAll("button[data-strip]")) {
  button.addEventListener("click", () => {
    if (button.dataset.strip === "draw" && !zoo.view) return switchZooView("3d");
    zoo.strip = zoo.strip === button.dataset.strip ? "" : button.dataset.strip;
    renderZoo();
  });
}
fillIcons($("zoo-dialog"));
$("sheet").addEventListener("pointerdown", startCrayon);
$("draw-clear").addEventListener("click", () => (sheetItem() ? saveLines(sheetItem(), []) : saveLook({ marks: [] })));
$("draw-pattern").addEventListener("click", () => {
  const own = TOOLS.includes(tool) ? tool : "crayon";
  if (sheetItem()) addLines(sheetItem(), pattern(patterns++, brush, crayon, own));
  else addMark({ c: brush, s: crayon, ...(own === "crayon" ? {} : { t: own }), p: zoo.view.spots() });
});
$("zoo-flat").addEventListener("click", () => switchZooView("2d"));
$("look-clear").addEventListener("click", () => saveLook({ wear: {}, paint: {}, draw: {}, marks: [] }));
// another breed is another model, with other colours to paint
$("zoo-breed").addEventListener("change", () => showZooAnimal(zooAnimal()));
$("zoo-play").addEventListener("click", () => {
  const animal = zooAnimal();
  $("zoo-dialog").close();
  switchAnimal(animal);
});
$("look-undo").addEventListener("click", () => stepLook(zoo.undo, zoo.redo));
$("look-redo").addEventListener("click", () => stepLook(zoo.redo, zoo.undo));
$("look-surprise").addEventListener("click", surprise);
$("zoo-close").addEventListener("click", () => $("zoo-dialog").close());
$("zoo-dialog").addEventListener("close", leaveZoo);
function leaveZoo() {
  zoo.side = null;
  zoo.light = false;
  zoo.view?.close();
  zoo.view = null;
  zoo.animal = null;
  drawLight(false);
  stage3d?.pause(false);
}

for (const tab of document.querySelectorAll(".tabs button")) {
  tab.addEventListener("click", () => {
    for (const other of document.querySelectorAll(".tabs button")) other.classList.toggle("active", other === tab);
    for (const pane of document.querySelectorAll(".pane")) pane.classList.toggle("active", pane.dataset.pane === tab.dataset.tab);
    if (tab.dataset.tab === "blocks") blocks.resize();
    files.resize();
  });
}

setupSplitters({
  panes: $("panes"),
  stageSplit: $("split-stage"),
  paneSplit: $("split-panes"),
  headSplit: $("split-head"),
  consoleSplit: $("split-console"),
  onResize: () => {
    blocks.resize();
    files.resize();
  },
});
setupPairTools({ panes: $("panes"), tools: $("pair-tools"), splitter: $("split-panes") });
// the Blocks / Python / Console toggles beside the modes: which panes are shown
paneToggles = setupPaneToggles({
  panes: $("panes"),
  buttons: [...document.querySelectorAll(".pane-toggles button")],
  stageSplit: $("split-stage"),
  paneSplit: $("split-panes"),
  consoleSplit: $("split-console"),
  tabs: document.querySelector(".tabs"),
});
if (classPanes) paneToggles.setAllowed(classPanes);

async function start() {
  translatePage();
  setupBlockFilter();
  setupBlockFold();
  players.relabel();
  renderLanguages();
  updateButtons();
  stage.setSpeed(Number($("speed").value));
  await useView(readSetting(VIEW_KEY) !== "2d");
  state.animal = readSetting(ANIMAL_KEY);
  const info = await api.info();
  files.reserve(info.reserved);
  state.cubForAll = Boolean(info.cub);
  if (!state.player && state.cubForAll) await applyCub(true);
  if (info.hub) {
    // a classroom hub: open in the class's language (unless the link names one); a child
    // can still switch, and that choice is remembered in this browser
    if (info.hub.lang && !urlLang() && info.hub.lang !== lang()) {
      setLang(info.hub.lang, { save: false });
      translatePage();
      players.relabel();
      renderLanguages();
      updateButtons();
      blocks.redefine();
    }
    // join with the class code before anything else (levels need it)
    inClass = true;
    players.classroom = classroom;
    pageReady(); // the join box is a screen of its own
    await classroom.start(info);
  }
  const releases = info.releases.filter((r) => r.readable).map((r) => r.version);
  $("python-select").replaceChildren(
    el("option", { value: "" }, t("Python {version} (newest)", { version: info.default })),
    ...releases.map((v) => el("option", { value: v }, `Python ${v}`)),
  );
  const python = readSetting(PYTHON_KEY);
  if (python && releases.includes(python)) {
    $("python-select").value = python;
    setPython(python);
  }
  [state.levels, state.animals] = await Promise.all([api.levels(state.animal), api.animals()]);
  renderLevelOptions();
  const wanted = location.hash.slice(1);
  if (!(wanted.startsWith("play=") && (await loadShared(wanted.slice(5))))) {
    // any level in the address; Cub mode (known once the player is) moves on if it isn't theirs
    const first = visibleLevels().find((l) => l.assigned) || visibleLevels()[0]; // today's first
    await loadLevel(state.levels.some((l) => l.id === wanted) ? wanted : first.id);
  }
  pageReady();
  if (!TUTOR) import("./plugins.js").then((m) => m.loadPlugins({ commands: commandBar, player: () => state.player })).catch(() => {}); // what plugins add
  if (TUTOR) {
    // a tutorial video being recorded (tutor.js): no player, so nothing is saved
    const { setupTutor } = await import("./tutor.js");
    setupTutor({ state, blocks, goalSpeech });
    return;
  }
  if (!inClass) await players.start(); // in a class, joining picked the player
}

// the loading screen (index.html) goes once the level is open, before "Who's playing?"
function pageReady() {
  const box = $("page-loading");
  if (!box || box.classList.contains("failed")) return;
  box.classList.add("done");
  setTimeout(() => box.remove(), 400);
}

start().catch((error) => {
  const message = t("Could not start: {message}", { message: error.message });
  $("result").replaceChildren(el("div", { class: "message err" }, message));
  window.codezooLoading?.fail?.(error.message); // still loading: the error shows there too
});
