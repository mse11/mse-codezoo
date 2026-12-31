// The recording menu: a small pill in the corner that starts, pauses, stops and saves a
// ScreenRecorder's video (recorder.js). It brings its own style (style.css) and its words in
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
  const time = part("span", "mse-rec-time");
  const buttons = part("span", "mse-rec-buttons");
  const message = part("span", "mse-rec-message");
  message.setAttribute("role", "status");
  menu.append(time, buttons, message);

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
    message.textContent = "";
    if (!(await recorder.start())) message.textContent = t("notStarted");
  };
  const save = async (event) => {
    const pressed = event.currentTarget;
    pressed.disabled = true; // one Save dialog at a time
    const how = await recorder.save();
    pressed.disabled = false;
    if (how !== "cancelled") message.textContent = t(how);
  };
  const showTime = () => {
    const sign = { recording: "●", paused: "⏸", ready: "🎬" }[recorder.status];
    time.textContent = sign ? `${sign} ${clock(recorder.seconds)}` : "";
  };
  const update = () => {
    const { status } = recorder;
    menu.hidden = status === "idle" && !wanted();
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
  };
  recorder.onChange((status) => {
    message.textContent = "";
    if (status === "recording" && !recorder.hasSound) message.textContent = `🔇 ${t("noSound")}`;
    if (status === "ready" && recorder.stoppedAtLimit) message.textContent = t("longest");
    update();
  });
  setInterval(() => recorder.status === "recording" && showTime(), 500);
  // another page or a reload ends the recording and loses it: the browser asks first
  window.addEventListener("beforeunload", (event) => {
    if (recorder.unsaved) event.preventDefault();
  });
  update();
  document.body.append(menu);
  return { element: menu, update };
}
