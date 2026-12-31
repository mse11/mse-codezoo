// The recording menu: a small tab at the top of the page that starts, pauses, stops and saves a
// ScreenRecorder's video (recorder.js). It opens under the mouse, with a tap or a key press, and
// closes again by itself; it stays open while a video waits to be saved. It brings its own style (style.css) and its words in
// English and Slovak.

import { clock } from "./recorder.js";

const TEXTS = {
  menu: { en: "Screen recording", sk: "Nahrávanie obrazovky" },
  record: { en: "Record the page", sk: "Nahrať stránku" },
  pause: { en: "Pause recording", sk: "Pozastaviť nahrávanie" },
  resume: { en: "Continue recording", sk: "Pokračovať v nahrávaní" },
  stop: { en: "Stop recording", sk: "Zastaviť nahrávanie" },
  save: { en: "Save the video", sk: "Uložiť video" },
  again: { en: "Record again", sk: "Nahrať znova" },
  discard: { en: "Throw the video away", sk: "Zahodiť video" },
  sure: { en: "The video isn't saved. Throw it away?", sk: "Video nie je uložené. Zahodiť ho?" },
  notStarted: { en: "Recording didn't start.", sk: "Nahrávanie sa nezačalo." },
  saved: { en: "Saved.", sk: "Uložené." },
  downloaded: { en: "Saved in the Downloads folder.", sk: "Uložené v priečinku Stiahnuté." },
  failed: { en: "It couldn't be saved. Try another folder.", sk: "Nepodarilo sa uložiť. Skús iný priečinok." },
  noSound: { en: "no sound", sk: "bez zvuku" },
  longest: { en: "(the longest video)", sk: "(najdlhšie video)" },
};

const LEAVE_MS = 500; // the mouse may slip off for a moment
const TELL_MS = 6000; // a message is read, then the menu closes

function addStyle() {
  const href = new URL("./style.css", import.meta.url).href;
  if ([...document.styleSheets].some((sheet) => sheet.href === href)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.append(link);
}

// recorder: a ScreenRecorder. lang(): "en" or "sk". wanted(): should the menu show now? A video
// that was begun keeps it there until it is saved or thrown away. Gives {element, update()}:
// call update() when the language or wanted() changed.
export function createMenu(recorder, { lang = () => document.documentElement.lang, wanted = () => true } = {}) {
  addStyle();
  const t = (name) => TEXTS[name][lang() === "sk" ? "sk" : "en"];
  const part = (tag, className) => Object.assign(document.createElement(tag), { className });
  const menu = part("div", "mse-rec");
  menu.setAttribute("role", "group");
  const tab = part("button", "mse-rec-tab"); // always there: the time, or what the menu is
  tab.type = "button";
  const buttons = part("span", "mse-rec-buttons");
  const message = part("span", "mse-rec-message");
  message.setAttribute("role", "status");
  const body = part("span", "mse-rec-body");
  body.append(buttons, message);
  menu.append(tab, body);

  // --- open or closed ---
  let hover = false;
  let pinned = false; // opened with a tap, a key or by voice
  let telling = null; // the timer of a message, or of the menu's first moments
  let leaving = null;
  const showOpen = () => {
    const waits = recorder.status === "asking" || (recorder.status === "ready" && !recorder.saved);
    const keys = Boolean(body.querySelector(":focus-visible"));
    const open = hover || pinned || waits || keys || telling !== null;
    menu.classList.toggle("is-open", open);
    tab.setAttribute("aria-expanded", String(open));
  };
  const tell = (text) => {
    clearTimeout(telling);
    message.textContent = text;
    telling = setTimeout(() => {
      telling = null;
      message.textContent = "";
      showOpen();
    }, TELL_MS);
    showOpen();
  };
  menu.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") return; // a tap pins it instead
    clearTimeout(leaving);
    hover = true;
    showOpen();
  });
  menu.addEventListener("pointerleave", () => {
    leaving = setTimeout(() => {
      hover = false;
      showOpen();
    }, LEAVE_MS);
  });
  menu.addEventListener("focusout", () => setTimeout(showOpen));
  tab.addEventListener("click", () => {
    pinned = !pinned;
    showOpen();
  });

  const button = (sign, name, onClick, { short = false } = {}) => {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = short ? sign : `${sign} ${t(name)}`;
    if (short) {
      node.title = t(name);
      node.setAttribute("aria-label", t(name));
    }
    node.addEventListener("click", onClick);
    return node;
  };
  const mayThrowAway = () => !recorder.unsaved || window.confirm(t("sure"));
  const start = async () => {
    if (!mayThrowAway()) return;
    if (!(await recorder.start())) tell(t("notStarted"));
  };
  const save = async (event) => {
    const pressed = event.currentTarget;
    pressed.disabled = true; // one Save dialog at a time
    const how = await recorder.save();
    pressed.disabled = false;
    showTime();
    if (how !== "cancelled") tell(t(how));
  };
  const showTime = () => {
    const { status } = recorder;
    const sign = { recording: "●", paused: "⏸", ready: recorder.saved ? "✓" : "🎬" }[status];
    const mute = recorder.active && !recorder.hasSound ? " 🔇" : "";
    tab.textContent = sign ? `${sign} ${clock(recorder.seconds)}${mute}` : "● REC";
  };
  const update = () => {
    const { status } = recorder;
    const hidden = status === "idle" && !wanted();
    if (menu.hidden && !hidden) tell(""); // just turned on: open for a moment, to be noticed
    menu.hidden = hidden;
    tab.title = t("menu");
    menu.setAttribute("aria-label", t("menu"));
    menu.classList.toggle("is-recording", status === "recording");
    const focused = buttons.contains(document.activeElement);
    // while recording the menu is in the video too: signs only, so it stays small
    const short = { short: true };
    const stop = () => button("■", "stop", () => recorder.stop(), short);
    if (status === "recording") buttons.replaceChildren(button("⏸", "pause", () => recorder.pause(), short), stop());
    else if (status === "paused") buttons.replaceChildren(button("▶", "resume", () => recorder.resume(), short), stop());
    else if (status === "ready") {
      buttons.replaceChildren(
        button("💾", "save", save),
        button("●", "again", start),
        button("✕", "discard", () => mayThrowAway() && recorder.discard(), short),
      );
    } else {
      const record = button("●", "record", start);
      record.disabled = status === "asking";
      buttons.replaceChildren(record);
    }
    if (focused) buttons.querySelector("button")?.focus(); // the keyboard stays in the menu
    showTime();
    showOpen();
  };
  recorder.onChange((status) => {
    clearTimeout(telling);
    telling = null;
    message.textContent = "";
    pinned = false;
    update();
    if (status === "recording" && !recorder.hasSound) tell(`🔇 ${t("noSound")}`);
    if (status === "ready" && recorder.stoppedAtLimit) tell(t("longest"));
  });
  setInterval(() => recorder.status === "recording" && showTime(), 500);
  // another page or a reload ends the recording and loses it: the browser asks first
  window.addEventListener("beforeunload", (event) => {
    if (recorder.unsaved) event.preventDefault();
  });
  menu.hidden = true;
  update();
  document.body.append(menu);
  return { element: menu, update };
}
