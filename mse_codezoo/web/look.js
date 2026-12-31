// "Look and feel" (phase 6, accessibility basics): text size, easy-to-read text, high
// contrast, less motion and big targets (bigger blocks and buttons, tap a block in the
// palette to add it). Kept in this browser only and applied as attributes on <html>, so
// every page (game, editor, teacher's screen) can follow them with CSS.

import { t } from "./i18n.js";
import { animationExportPanel } from "./anim-export.js";
import { icon } from "./icons.js";
import { animalSay, canSpeak, isCub, isMuted, prepareNaturalVoice, setMuted, speak, voiceLabel } from "./speech.js";
import { resetAllZoom } from "./zoom.js";

const KEY = "codezoo.look";
const LOCK_KEY = "codezoo.look.locked"; // the teacher's colours (early-look.js)
// the colour themes (style.css :root[data-palette]): dark ones are dark mode with their own
// colours, light ones light mode; early-look.js knows them too
const DARK_THEMES = ["night-safari", "cozy-campfire", "deep-ocean", "cosmic-space"];
const LIGHT_THEMES = ["sunny-meadow", "morning-sky", "peach-sorbet", "botanical-mint"];
const DEFAULTS = {
  text: "normal", easy: false, contrast: false, motion: "system", targets: false, read: false, sounds: true,
  theme: "system", // colours: "system" (as the device), "light", "dark" or a theme (DARK_THEMES, LIGHT_THEMES)
  layout: "auto", // goal and result: "above" the stage, "side" (beside it) or "auto" (by window width)
  art: "cartoon", // how the 3D animals are drawn: "cartoon" or "movie" (stage3d.js)
  blocks: "bright", // the blocks' colours: "bright" (filled), "quiet" (a tint, a coloured edge),
  // "outline" (grey, a coloured edge) or "words" (grey, the words coloured)
  graphics: "auto", // 3D detail: "high", "medium", "low" or "auto" (guessed, lowered when it runs slowly)
  sayVoice: true, // the animals speak their say("...") lines aloud (with Sounds on)
  voiceSpeed: "normal", // how fast reading aloud and say() speak: "slow", "normal", "quick"
  animalVoice: "natural", // how the animals' say() sounds: "natural", "higher", "squeaky"
};

function read() {
  try {
    const saved = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    if (saved.art === "pixar") saved.art = "movie"; // the movie look's first, early name
    // gone: the realistic animals (and "watercolor", which drew them) are cartoons again
    if (saved.art === "watercolor" || saved.art === "realistic") saved.art = "cartoon";
    return saved;
  } catch {
    return { ...DEFAULTS };
  }
}

let settings = read();
// settings a classroom's teacher decides for this device (`sounds`, `theme`): they win
// over the child's own choice, and Look and feel shows them as set by the teacher
let locked = {};

export function look() {
  return { ...settings, ...locked };
}

// a value locks that setting; null unlocks it (the child's own choice again)
export function lockLook(next) {
  const merged = { ...locked, ...next };
  locked = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== null && value !== undefined));
  // the teacher's colours are remembered on this device, so early-look.js can put them on
  // the next page before it is drawn (no flash of the child's own colours first). Pages
  // from the hub have the hub's own address, so this never reaches the child's own zoo.
  try {
    if (locked.theme) localStorage.setItem(LOCK_KEY, JSON.stringify({ theme: locked.theme }));
    else localStorage.removeItem(LOCK_KEY);
  } catch {
    // storage blocked: the lock comes a moment after the page loads, as before
  }
  applyLook();
}

export function isLocked(key) {
  return key in locked;
}

// "automatic" layout: the goal and result beside the stage once the window is this wide,
// or on a landscape window from 1000px (a laptop or a tablet held sideways: height is short, so the goal
// goes to the side and the stage keeps its height)
const wideWindow = window.matchMedia("(min-width: 1300px), (min-width: 1000px) and (min-aspect-ratio: 4/3)");
export function layout() {
  const chosen = look().layout;
  if (chosen === "above" || chosen === "side") return chosen;
  return wideWindow.matches ? "side" : "above";
}

// less motion: the setting here, or the system's "reduce motion"
const systemReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
export function reducedMotion() {
  return settings.motion === "reduce" || (settings.motion === "system" && systemReduce.matches);
}

// 3D detail. "auto" starts from what the device reports (cores, memory) and the 3D stage
// lowers it by a step when frames come slowly (lowerGraphics), for the rest of the visit.
const GRAPHICS = ["low", "medium", "high"];
let slowSteps = 0;
let light = false; // the least detail for now (drawLight)
function guessGraphics() {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4; // gigabytes, only some browsers say
  if (cores <= 2 || memory <= 2) return "low";
  if (cores <= 4 || memory <= 4) return "medium";
  return "high";
}
export function graphics() {
  const chosen = look().graphics;
  if (GRAPHICS.includes(chosen)) return chosen;
  if (light) return "low";
  return GRAPHICS[Math.max(0, GRAPHICS.indexOf(guessGraphics()) - slowSteps)];
}
// true when it went down a step (only in "auto", and not below "low")
export function lowerGraphics() {
  if (GRAPHICS.includes(look().graphics) || graphics() === "low") return false;
  slowSteps += 1;
  applyLook();
  return true;
}

// The least 3D detail for a while, whatever refreshes the look meanwhile: "My zoo" opened from the
// flat playground, maybe on a slow computer. A detail picked in the settings stays.
export function drawLight(on) {
  if (light === on) return;
  light = on;
  applyLook();
}

export function applyLook() {
  const root = document.documentElement;
  root.dataset.text = settings.text;
  root.dataset.easy = String(settings.easy);
  root.dataset.contrast = String(settings.contrast);
  root.dataset.motion = reducedMotion() ? "reduce" : "full";
  root.dataset.targets = String(settings.targets);
  root.dataset.read = String(settings.read); // read aloud (speech.js, phase 7)
  root.dataset.sounds = String(look().sounds); // Sounds off: everything quiet, voices too (speech.js)
  root.dataset.layout = layout(); // style.css places the goal and result
  root.dataset.graphics = graphics(); // stage3d.js picks its detail
  const plain = light && !GRAPHICS.includes(look().graphics);
  root.dataset.art = !plain && ["cartoon", "movie"].includes(settings.art) ? settings.art : "cartoon";
  root.dataset.blocks = ["quiet", "outline", "words"].includes(settings.blocks) ? settings.blocks : "bright"; // style.css
  root.dataset.voiceSpeed = settings.voiceSpeed; // speech.js reads both voice settings
  root.dataset.animalVoice = settings.animalVoice;
  // colours: style.css and the blocks follow data-theme; without it, the device's own
  // a theme (Night safari, Sunny meadow…) is dark or light mode with its own colours (data-palette)
  const theme = look().theme;
  const palette = DARK_THEMES.includes(theme) || LIGHT_THEMES.includes(theme) ? theme : null;
  if (theme === "light" || theme === "dark" || palette) {
    root.dataset.theme = palette ? (DARK_THEMES.includes(palette) ? "dark" : "light") : theme;
  }
  else delete root.dataset.theme;
  if (palette) root.dataset.palette = palette;
  else delete root.dataset.palette;
  window.dispatchEvent(new CustomEvent("codezoo-look", { detail: settings }));
}

export function setLook(next) {
  save(next);
}

function save(next) {
  settings = { ...settings, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // storage blocked: the setting lasts until the page is closed
  }
  applyLook();
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

function checkbox(key, label) {
  const on = look()[key];
  const input = el("input", { type: "checkbox", ...(on ? { checked: "" } : {}), ...(isLocked(key) ? { disabled: "" } : {}) });
  input.addEventListener("change", () => save({ [key]: input.checked }));
  const note = isLocked(key) ? el("span", { class: "note" }, ` (${t("set by the teacher")})`) : null;
  return el("label", { class: "check" }, input, " ", el("span", {}, label), note);
}

function select(key, label, options) {
  const box = el("select", isLocked(key) ? { disabled: "" } : {}, ...options.map(([value, text]) => el("option", { value }, text)));
  box.value = look()[key];
  box.addEventListener("change", () => save({ [key]: box.value }));
  const note = isLocked(key) ? el("span", { class: "note" }, ` (${t("set by the teacher")})`) : null;
  return el("label", {}, el("span", {}, label), box, note);
}

// "Colours": a row of picks, each a small round picture in its theme's colours (a sun for
// light, a moon for the dark ones), its name below; a native <select> can't show pictures
const THEME_SWATCHES = [
  // value, name, circle, picture colour, picture, ring (the picture's colour if not given)
  ["system", "as this device is set", "#f6f4ee", "#20231e", "half"],
  // light: plain light, then the light themes
  ["light", "light", "#fff4cc", "#e0a800", "sun"],
  ["sunny-meadow", "sunny meadow", "#C9EFC4", "#F59E0B", "sun", "#16A34A"], // a golden sun over a meadow
  ["morning-sky", "morning sky", "#E0F2FE", "#0284C7", "sun"],
  ["peach-sorbet", "peach sorbet", "#FFEDD5", "#EA580C", "sun"],
  ["botanical-mint", "botanical mint", "#CCFBF1", "#0D9488", "sun"],
  // dark: plain dark, then the dark themes
  ["dark", "dark", "#20231e", "#e6e8e1", "moon"],
  ["night-safari", "night safari", "#1C2033", "#60A5FA", "moon"],
  ["cozy-campfire", "cozy campfire", "#231E1B", "#FBBF24", "moon"],
  ["deep-ocean", "deep ocean", "#15222B", "#38BDF8", "moon"],
  ["cosmic-space", "cosmic space", "#1A1829", "#C084FC", "moon"],
];
// the colours menu's groups: a heading before plain light and plain dark
const THEME_GROUP_BEFORE = { light: "Light", dark: "Dark" };
const SWATCH_PICTURES = {
  moon: (c) => `<path d="M24.5 21.5A9 9 0 0 1 14.5 9.6 9 9 0 1 0 24.5 21.5z" fill="${c}"/>`,
  sun: (c) => `<circle cx="18" cy="18" r="5" fill="${c}"/><g stroke="${c}" stroke-width="2.2" stroke-linecap="round">` +
    [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M18 9.5v-2" transform="rotate(${a} 18 18)"/>`).join("") + "</g>",
  half: (c) => `<path d="M18 4a14 14 0 0 1 0 28z" fill="${c}"/>`,
};
function themeSwatch(circle, colour, picture, ring = colour) {
  const span = el("span", { class: "theme-swatch", "aria-hidden": "true" });
  span.innerHTML = `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16.5" fill="${circle}" stroke="${ring}" stroke-width="2"/>${SWATCH_PICTURES[picture](colour)}</svg>`;
  return span;
}
function themePicker() {
  const locked = isLocked("theme");
  const group = el("div", { class: "theme-picker", role: "radiogroup", "aria-label": t("Colours") });
  const pick = (value) => {
    for (const row of group.children) row.setAttribute("aria-checked", String(row.dataset.value === value));
  };
  for (const [value, name, circle, colour, picture, ring] of THEME_SWATCHES) {
    const row = el("button", { type: "button", role: "radio", class: "theme-pick", "data-value": value, title: t(name) },
      themeSwatch(circle, colour, picture, ring), el("span", { class: "theme-pick-name" }, t(name)));
    row.disabled = locked;
    row.addEventListener("click", () => {
      save({ theme: value });
      pick(value);
    });
    group.append(row);
  }
  pick(look().theme);
  const note = locked ? el("span", { class: "note" }, ` (${t("set by the teacher")})`) : null;
  return el("div", { class: "theme-field" }, el("span", {}, t("Colours")), group, note);
}

// Read aloud uses the device's own voices; say so when there is none for this language
function voiceNote() {
  if (!("speechSynthesis" in window)) {
    return el("p", { class: "hint" }, t("This browser can't read aloud."));
  }
  if (!canSpeak()) {
    return el("p", { class: "hint" }, t("This device has no voice for this language, so nothing is read aloud. A voice can be added in the device's settings (speech or text-to-speech)."));
  }
  const test = el("button", { type: "button", class: "small", title: voiceLabel() }, t("Try the voice"));
  test.addEventListener("click", () => prepareNaturalVoice().finally(() => speak(t("Hello! I will read the goals to you."), { force: true })));
  return el("p", { class: "hint" }, test, " ", el("span", { class: "voice-name" }, voiceLabel()));
}

// The dialog is built here, so every page gets the same one from a single button.
// `advanced`: what the "🔒 Advanced" button at the end opens (the grown-ups' area, behind its
// grown-up check); left out where there is none (the teacher's screen, a classroom hub).
// `extra`: a page's own rows, first (the Learn page's Python release). Gives the dialog.
export function openLook({ advanced = null, extra = [] } = {}) {
  let dialog = document.getElementById("look-dialog");
  dialog?.remove();
  dialog = el(
    "dialog",
    { id: "look-dialog", class: "dialog", "aria-labelledby": "look-title" },
    el("h2", { id: "look-title" }, `⚙️ ${t("Settings")}`),
    ...extra,
    select("text", t("Text size"), [
      ["normal", t("normal")],
      ["large", t("large")],
      ["larger", t("larger")],
    ]),
    themePicker(),
    select("layout", t("Goal and result"), [
      ["auto", t("automatic: beside the stage on a wide screen")],
      ["above", t("above the stage")],
      ["side", t("beside the stage")],
    ]),
    checkbox("easy", t("Easy-to-read text (simple letters, more space)")),
    checkbox("contrast", t("High contrast")),
    select("motion", t("Motion"), [
      ["system", t("as this device is set")],
      ["reduce", t("less motion")],
      ["full", t("all animations")],
    ]),
    select("art", t("Animal style"), [
      ["cartoon", t("🎈 cartoon: bright and simple")],
      ["movie", t("🎬 movie: shiny, warm light")],
    ]),
    select("graphics", t("3D detail"), [
      ["auto", t("automatic: lower when the computer is slow")],
      ["high", t("high: smooth and shiny")],
      ["medium", t("medium")],
      ["low", t("low: for older computers")],
    ]),
    checkbox("targets", t("Big targets: bigger blocks and buttons; tap a block to add it")),
    checkbox("read", t("Read aloud: goals, hints, results and tapped blocks")),
    checkbox("sounds", t("Sounds: steps, pops and a little tune when you solve a level")),
    checkbox("sayVoice", t("Animal voice: the animals say their say() lines aloud")),
    select("voiceSpeed", t("Speaking speed"), [
      ["slow", t("slow")],
      ["normal", t("normal pace")],
      ["quick", t("quick")],
    ]),
    select("animalVoice", t("The animal's voice in say()"), [
      ["natural", t("natural")],
      ["higher", t("a bit higher")],
      ["squeaky", t("squeaky")],
    ]),
    voiceNote(),
    el(
      "p",
      { class: "hint" },
      el("button", { type: "button", class: "small", onclick: resetAllZoom }, t("Everything back to normal size")),
      " ",
      t("(Ctrl + mouse wheel zooms the part under the mouse)"),
    ),
    animationExportPanel(), // Export: record the 3D animal's motion as JSON (anim-export.js)
    el("p", { class: "hint" }, t("These settings are kept in this browser only.")),
    el(
      "div",
      { class: "dialog-buttons" },
      advanced
        ? el("button", {
            type: "button",
            class: "advanced-button",
            title: t("For grown-ups: players, time limits and more"),
            onclick: () => {
              dialog.close();
              advanced();
            },
          }, `🔒 ${t("Advanced")}`)
        : null,
      el("button", { type: "button", class: "primary", onclick: () => dialog.close() }, t("Done")),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
export function isDark() {
  const theme = look().theme;
  if (theme === "light" || LIGHT_THEMES.includes(theme)) return false;
  return theme === "dark" || DARK_THEMES.includes(theme) || systemDark.matches;
}

// The colours button in a page's top bar, like the sound and stage buttons: it shows the
// picked theme's picture (its moon, or the light sun) and opens a panel with every theme to
// pick, the same picks as "Colours" in Look and feel. Hidden when a classroom's teacher
// picked the colours for everyone.
export function setupThemeButton(button) {
  if (!button) return;
  button.classList.add("theme-button");
  const panel = el("div", { class: "voice-panel stage-panel theme-panel", popover: "auto", role: "dialog" });
  document.body.append(panel);
  const heading = el("p", { class: "stage-panel-heading" });
  const rows = THEME_SWATCHES.map(([value, , circle, colour, picture, ring]) => {
    const row = el("button", { type: "button", role: "radio", class: "snd-toggle pick-row", "data-value": value });
    const name = el("span", { class: "snd-toggle-name" });
    row.append(
      el("span", { class: "snd-toggle-icon", "aria-hidden": "true" }, themeSwatch(circle, colour, picture, ring)),
      el("span", { class: "snd-toggle-text" }, name),
      el("span", { class: "pick-dot", "aria-hidden": "true" }),
    );
    row.addEventListener("click", () => {
      if (!isLocked("theme")) save({ theme: value });
    });
    return { value, row, name };
  });
  const groupHeadings = {};
  const group = el(
    "div",
    { role: "radiogroup" },
    heading,
    ...rows.flatMap((r) => {
      if (!THEME_GROUP_BEFORE[r.value]) return [r.row];
      groupHeadings[r.value] = el("p", { class: "theme-group-heading" });
      return [groupHeadings[r.value], r.row];
    }),
  );
  panel.append(group);
  const themeName = (value) => t(THEME_SWATCHES.find(([v]) => v === value)?.[1] ?? "as this device is set");
  const show = () => {
    const theme = look().theme;
    // the picture: the theme's own; "as this device is set" shows what the device uses now
    const shown = DARK_THEMES.includes(theme) || LIGHT_THEMES.includes(theme) ? theme : isDark() ? "dark" : "light";
    const [, , circle, colour, picture, ring] = THEME_SWATCHES.find(([value]) => value === shown);
    button.replaceChildren(themeSwatch(circle, colour, picture, ring));
    button.hidden = isLocked("theme");
    const label = `${t("Colours")}: ${themeName(theme)}`;
    button.title = label;
    button.setAttribute("aria-label", label);
    heading.textContent = t("Colours");
    panel.setAttribute("aria-label", t("Colours"));
    group.setAttribute("aria-label", t("Colours"));
    for (const [value, words] of Object.entries(THEME_GROUP_BEFORE)) groupHeadings[value].textContent = t(words);
    for (const { value, row, name } of rows) {
      row.setAttribute("aria-checked", String(theme === value));
      name.textContent = themeName(value);
    }
  };
  button.popoverTargetElement = panel;
  panel.addEventListener("toggle", (event) => button.classList.toggle("menu-open", event.newState === "open"));
  panel.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") return;
    show();
    const box = button.getBoundingClientRect();
    panel.style.top = `${box.bottom + 6}px`;
    panel.style.left = `${box.left}px`;
    requestAnimationFrame(() => {
      panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8))}px`;
    });
  });
  window.addEventListener("codezoo-look", show);
  systemDark.addEventListener("change", show);
  new MutationObserver(show).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  show();
}

// the small "3D detail" switch in a page's top bar (the same setting as in Look and feel):
// Auto, then low, medium and high drawn as signal bars, with a sliding knob like the modes
const DETAIL_LEVELS = { low: 1, medium: 2, high: 3 };
function detailLabel(level) {
  if (level === "low") return t("3D detail: low, for older computers");
  if (level === "medium") return t("3D detail: medium");
  if (level === "high") return t("3D detail: high, smooth and shiny");
  return t("3D detail: automatic, lower when the computer is slow");
}

export function setupGraphicsSwitch(holder, { name = true } = {}) {
  if (!holder) return;
  holder.className = "detail-switch";
  holder.setAttribute("role", "radiogroup");
  const buttons = ["auto", "low", "medium", "high"].map((value) => {
    const button = el("button", { type: "button", role: "radio", "data-level": value });
    if (value === "auto") button.textContent = "Auto";
    else {
      const bars = el("span", { class: "bars", "data-n": String(DETAIL_LEVELS[value]), "aria-hidden": "true" });
      bars.append(el("i"), el("i"), el("i"));
      button.append(bars);
    }
    button.addEventListener("click", () => save({ graphics: value }));
    return button;
  });
  const tag = name ? el("span", { class: "detail-name", "aria-hidden": "true" }, "3D") : null;
  holder.replaceChildren(...[tag, ...buttons].filter(Boolean));
  const show = () => {
    const chosen = look().graphics;
    holder.setAttribute("aria-label", t("3D detail"));
    for (const button of buttons) {
      const value = button.dataset.level;
      const on = value === chosen || (value === "auto" && !(chosen in DETAIL_LEVELS));
      button.setAttribute("aria-checked", String(on));
      // while Auto is on, it says which detail it picked for this computer
      const picked = detailLabel(graphics()).split(": ")[1] ?? graphics();
      const label = value === "auto" && on ? `${detailLabel("auto")} (${t("now")}: ${picked})` : detailLabel(value);
      button.title = label;
      button.setAttribute("aria-label", label);
    }
  };
  window.addEventListener("codezoo-look", show);
  new MutationObserver(show).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  show();
}

// the sound button in a page's top bar: one button for everything you hear. Its picture
// shows what is on: 🎵 sounds (crossed out when everything is quiet), a little "say" bubble
// when the animals speak their say() lines, 🗣️ when the guide reads goals and hints aloud.
// A click opens a panel with those three switches, and under each voice's switch its setting
// (the animal's voice, the speaking speed) with a 🔊 beside it to hear it.
const VOICE_CHOICES = {
  voiceSpeed: [["slow", "🐢", "slow"], ["normal", "▶", "normal pace"], ["quick", "🐇", "quick"]],
  animalVoice: [["natural", "♪", "natural"], ["higher", "♪♪", "a bit higher"], ["squeaky", "♪♪♪", "squeaky"]],
};

// the guide voice: "Read aloud" in Look and feel; in Cub mode it is on unless muted
function guideOn() {
  return isCub() ? !isMuted() : Boolean(look().read);
}
function setGuide(on) {
  if (isCub()) {
    setMuted(!on);
    applyLook(); // the page redraws what depends on it (the goal's 🔈 button)
  } else {
    save({ read: on });
  }
}

// `music` (the game page): the game's music, {on(), set(on)}; it gets its own switch in the
// panel and its own badge on the button, and like every sound it follows "Sounds".
export function setupSoundButton(button, { onSoundsOn = null, music = null } = {}) {
  if (!button) return null;
  button.classList.add("sound-button");
  // the button's picture: the note, then a badge for each voice that is on (and the music)
  const note = icon("note");
  const sayBadge = el("span", { class: "snd-say", "aria-hidden": "true" }, "say");
  const guideBadge = icon("guide");
  const musicBadge = icon("music");
  button.replaceChildren(note, ...(music ? [musicBadge] : []), sayBadge, guideBadge);

  const panel = el("div", { class: "voice-panel sound-panel", popover: "auto", role: "dialog" });
  document.body.append(panel);
  // a switch row: its icon, its name and a small explanation; on/off like a light switch
  const toggle = (icon, onClick) => {
    const row = el("button", { type: "button", role: "switch", class: "snd-toggle" });
    const name = el("span", { class: "snd-toggle-name" });
    const hint = el("span", { class: "snd-toggle-hint" });
    row.append(el("span", { class: "snd-toggle-icon", "aria-hidden": "true" }, icon), el("span", { class: "snd-toggle-text" }, name, hint), el("span", { class: "snd-toggle-knob", "aria-hidden": "true" }));
    row.addEventListener("click", onClick);
    return { row, name, hint };
  };
  const sounds = toggle(icon("note"), () => {
    if (isLocked("sounds")) return;
    save({ sounds: !look().sounds });
    if (look().sounds) onSoundsOn?.();
  });
  const tune = music
    ? toggle(icon("music"), () => {
        music.set(!music.on());
        show();
      })
    : null;
  const sayVoice = toggle(el("span", { class: "snd-say" }, "say"), () => save({ sayVoice: !look().sayVoice }));
  const guide = toggle(icon("guide"), () => setGuide(!guideOn()));
  const locked = el("p", { class: "hint" });

  const choice = (key) => {
    const group = el("span", { class: "detail-switch", role: "radiogroup" });
    for (const [value, icon, word] of VOICE_CHOICES[key]) {
      const option = el("button", { type: "button", role: "radio", "data-value": value }, icon);
      option.addEventListener("click", () => save({ [key]: value }));
      option.dataset.word = word;
      group.append(option);
    }
    return group;
  };
  const speed = choice("voiceSpeed");
  const animal = choice("animalVoice");
  const name = el("p", { class: "voice-name" });
  const speedLabel = el("span");
  const animalLabel = el("span");
  // 🔊 beside a setting: hear it as it is picked now. The natural voice may still be loading on
  // this device: wait for it, so the try is real.
  const tryButton = (say) => {
    const node = el("button", { type: "button", class: "small voice-try" }, "🔊");
    node.addEventListener("click", () => prepareNaturalVoice().finally(say));
    return node;
  };
  const trySpeed = tryButton(() => speak(t("Hello! I will read the goals to you."), { force: true }));
  const tryAnimal = tryButton(() => animalSay(t("Hello! I am your animal. Listen to me.")));
  const row = (label, group, tryIt) => el("div", { class: "voice-row" }, label, el("div", { class: "voice-pick" }, group, tryIt));
  // the sounds and which voice speaks, then each voice's switch with its setting under it
  const animalRow = row(animalLabel, animal, tryAnimal);
  const speedRow = row(speedLabel, speed, trySpeed);
  const part = (...rows) => el("div", { class: "snd-part" }, ...rows);
  panel.append(
    part(sounds.row, ...(tune ? [tune.row] : []), locked, name),
    part(sayVoice.row, animalRow),
    part(guide.row, speedRow),
  );

  const show = () => {
    const on = Boolean(look().sounds);
    const say = on && look().sayVoice;
    const reads = on && guideOn();
    const plays = Boolean(music && on && music.on());
    // the picture
    button.classList.toggle("is-off", !on);
    musicBadge.hidden = !plays;
    sayBadge.hidden = !say;
    guideBadge.hidden = !reads;
    button.setAttribute("aria-pressed", String(on));
    const parts = [on ? t("Sounds on") : t("Sounds off")];
    if (plays) parts.push(t("game music"));
    if (say) parts.push(t("the animal speaks"));
    if (reads) parts.push(t("the guide reads aloud"));
    const label = parts.join(" · ");
    button.title = on && (say || reads) ? `${label}\n${voiceLabel()}` : label;
    button.setAttribute("aria-label", `${t("Sounds and voices")}: ${label}`);
    // the panel
    panel.setAttribute("aria-label", t("Sounds and voices"));
    const set = (item, checked, title, hint, disabled = false) => {
      item.row.setAttribute("aria-checked", String(checked));
      item.row.disabled = disabled;
      item.name.textContent = title;
      item.hint.textContent = hint;
    };
    set(sounds, on, t("Sounds"), t("steps, pops, a tune when you solve a level"), isLocked("sounds"));
    if (tune) set(tune, music.on(), t("Game music"), t("a soft tune that follows the game"), !on);
    set(sayVoice, Boolean(look().sayVoice), t("Animal voice"), t("the animal says its say() lines"), !on);
    set(guide, guideOn(), t("Guide voice"), t("reads goals, hints and results"), !on);
    locked.textContent = isLocked("sounds") ? t("Sounds are set by the teacher.") : "";
    locked.hidden = !locked.textContent;
    name.hidden = !(say || reads);
    animalRow.hidden = !say;
    speedRow.hidden = !(say || reads); // the animal speaks at this speed too
    name.textContent = voiceLabel();
    speedLabel.textContent = t("Speaking speed");
    animalLabel.textContent = t("The animal's voice in say()");
    for (const [key, group, tryIt] of [["voiceSpeed", speed, trySpeed], ["animalVoice", animal, tryAnimal]]) {
      const label = key === "voiceSpeed" ? t("Speaking speed") : t("The animal's voice in say()");
      group.setAttribute("aria-label", label);
      tryIt.title = `${t("Try the voice")}: ${label}`;
      tryIt.setAttribute("aria-label", tryIt.title);
      for (const option of group.children) {
        const word = t(option.dataset.word);
        option.title = word;
        option.setAttribute("aria-label", word);
        option.setAttribute("aria-checked", String(settings[key] === option.dataset.value));
      }
    }
  };
  // the button opens and closes the panel itself (a click outside closes it too)
  button.popoverTargetElement = panel;
  panel.addEventListener("toggle", (event) => button.classList.toggle("menu-open", event.newState === "open"));
  panel.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") return;
    prepareNaturalVoice(); // a grown-up looking at the voices: get the natural one ready
    show();
    const box = button.getBoundingClientRect();
    panel.style.top = `${box.bottom + 6}px`;
    panel.style.left = `${box.left}px`;
    // keep it inside the window once its width is known (it is drawn right after this)
    requestAnimationFrame(() => {
      panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8))}px`;
    });
  });
  window.addEventListener("codezoo-look", show);
  window.addEventListener("codezoo-voices", show);
  show();
  return show;
}

// the stage button in a page's top bar, drawn like the sound button: a flat board of
// squares for 2D or a cube for 3D, and in 3D a small badge for how the animals are drawn.
// A click opens a panel (like the sound panel) to pick the view, the animal style and the
// 3D detail. The page owns the view itself: `onPick("2d" | "3d")` asks for one, and the
// page tells the button what it shows with update({view, can3d, locked}) (no WebGL: no 3D;
// a teacher's single view: locked).
const ART_STYLES = [
  ["cartoon", "Cartoon", "bright and simple"],
  ["movie", "Movie", "shiny, warm light, like a film"],
];
// how the blocks are coloured (style.css html[data-blocks])
const BLOCK_STYLES = [
  ["bright", "Bright", "each block filled with its colour"],
  ["quiet", "Calm", "calm blocks, the colour on the edge and the picture"],
  ["outline", "Outline", "grey blocks, the colour only on the edge and the picture"],
  ["words", "Coloured words", "grey blocks, the words in the colour"],
];
export function setupStageButton(button, { onPick }) {
  if (!button) return null;
  const now = { view: "2d", can3d: true, locked: null };
  button.classList.add("stage-button");
  const viewIcon = el("span", { class: "stage-view-icon" });
  const styleBadge = el("span", { class: "stage-style-badge" });
  // the picked block colours, as a second small badge (always: blocks are there in 2D too)
  const blockBadge = el("span", { class: "stage-style-badge stage-blocks-badge" });
  button.replaceChildren(viewIcon, styleBadge, blockBadge);

  const panel = el("div", { class: "voice-panel stage-panel", popover: "auto", role: "dialog" });
  document.body.append(panel);
  // a row to pick: its picture, its name and a small explanation, and a dot when picked
  const pickRow = (picture, onClick) => {
    const row = el("button", { type: "button", role: "radio", class: "snd-toggle pick-row" });
    const name = el("span", { class: "snd-toggle-name" });
    const hint = el("span", { class: "snd-toggle-hint" });
    row.append(el("span", { class: "snd-toggle-icon", "aria-hidden": "true" }, picture), el("span", { class: "snd-toggle-text" }, name, hint), el("span", { class: "pick-dot", "aria-hidden": "true" }));
    row.addEventListener("click", onClick);
    return { row, name, hint };
  };
  const viewRows = {
    "2d": pickRow(icon("flat"), () => onPick("2d")),
    "3d": pickRow(icon("cube"), () => onPick("3d")),
  };
  const styleRows = Object.fromEntries(
    ART_STYLES.map(([value]) => [value, pickRow(icon(value), () => save({ art: value }))]),
  );
  const blockRows = Object.fromEntries(
    BLOCK_STYLES.map(([value]) => [value, pickRow(icon(`blocks-${value}`), () => save({ blocks: value }))]),
  );
  const heading = () => el("p", { class: "stage-panel-heading" });
  const viewHeading = heading();
  const styleHeading = heading();
  const detailHeading = heading();
  const viewGroup = el("div", { role: "radiogroup" }, viewHeading, viewRows["2d"].row, viewRows["3d"].row);
  const styleGroup = el("div", { role: "radiogroup", class: "stage-panel-part" }, styleHeading, ...Object.values(styleRows).map((r) => r.row));
  const detail = el("span");
  setupGraphicsSwitch(detail, { name: false }); // the heading already says "3D detail"
  const detailGroup = el("div", { class: "stage-panel-part" }, detailHeading, detail);
  const note = el("p", { class: "hint" });
  const blockHeading = heading();
  const blockGroup = el("div", { role: "radiogroup", class: "stage-panel-part" }, blockHeading, ...Object.values(blockRows).map((r) => r.row));
  panel.append(viewGroup, styleGroup, detailGroup, note, blockGroup);

  const artName = (value) => t(ART_STYLES.find(([v]) => v === value)?.[1] ?? "Cartoon");
  const show = () => {
    const name = t("Stage view");
    const art = document.documentElement.dataset.art || "cartoon";
    const in3d = now.view === "3d";
    // the picture
    viewIcon.replaceChildren(icon(in3d ? "cube" : "flat"));
    styleBadge.replaceChildren(icon(art));
    styleBadge.hidden = !in3d;
    const blockStyle = document.documentElement.dataset.blocks || "bright";
    blockBadge.replaceChildren(icon(`blocks-${blockStyle}`));
    const blockName = t(BLOCK_STYLES.find(([v]) => v === blockStyle)?.[1] ?? "Bright");
    const label = `${in3d ? `3D · ${artName(art)}` : "2D"} · ${t("Block colours")}: ${blockName}`;
    button.title = in3d ? `${name}: ${label}\n${detailLabel(look().graphics)}` : `${name}: ${label}`;
    button.setAttribute("aria-label", `${name}: ${label}`);
    // the panel
    panel.setAttribute("aria-label", name);
    viewHeading.textContent = name;
    styleHeading.textContent = t("Animal style");
    detailHeading.textContent = t("3D detail");
    viewGroup.setAttribute("aria-label", name);
    styleGroup.setAttribute("aria-label", t("Animal style"));
    const set = (item, checked, title, hint, disabled = false) => {
      item.row.setAttribute("aria-checked", String(checked));
      item.row.disabled = disabled;
      item.name.textContent = title;
      item.hint.textContent = hint;
    };
    set(viewRows["2d"], !in3d, "2D", t("a flat picture, quick on every computer"));
    set(viewRows["3d"], in3d, "3D", t("a little world to look into"), !now.can3d);
    for (const [value, title, hint] of ART_STYLES) set(styleRows[value], art === value, t(title), t(hint));
    const blocks = document.documentElement.dataset.blocks || "bright";
    blockHeading.textContent = t("Block colours");
    blockGroup.setAttribute("aria-label", t("Block colours"));
    for (const [value, title, hint] of BLOCK_STYLES) set(blockRows[value], blocks === value, t(title), t(hint));
    viewGroup.hidden = Boolean(now.locked); // the teacher picked the view for the class
    styleGroup.hidden = !in3d; // the styles change only the 3D animals
    detailGroup.hidden = !in3d;
    note.textContent = !now.can3d
      ? t("This device can't draw 3D, so the stage stays flat.")
      : now.locked
        ? t("The teacher picked the stage view for the class.")
        : !in3d
          ? t("Pick 3D to choose how the animals look.")
          : "";
    note.hidden = !note.textContent;
    // the block colours can always be picked, so the button stays even with the view locked
  };
  button.popoverTargetElement = panel;
  panel.addEventListener("toggle", (event) => button.classList.toggle("menu-open", event.newState === "open"));
  panel.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") return;
    show();
    const box = button.getBoundingClientRect();
    panel.style.top = `${box.bottom + 6}px`;
    panel.style.left = `${box.left}px`;
    requestAnimationFrame(() => {
      panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8))}px`;
    });
  });
  window.addEventListener("codezoo-look", show);
  new MutationObserver(show).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  show();
  return {
    update(next) {
      Object.assign(now, next);
      show();
    },
  };
}

systemReduce.addEventListener("change", applyLook);
wideWindow.addEventListener("change", applyLook);
applyLook();
