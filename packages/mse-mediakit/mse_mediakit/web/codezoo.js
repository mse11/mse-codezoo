// mse-mediakit inside CodeZoo (codezoo_plugin.py): a switch in the Settings shows the
// recording menu on the Learn and Games pages. Off at first; kept in this browser.
import { createMenu } from "./menu.js";
import { ScreenRecorder, canRecordScreen } from "./recorder.js";

const TEXTS = {
  on: { en: "Screen recording: a small menu to record the page with its sounds", sk: "Nahrávanie obrazovky: malé menu na nahratie stránky aj so zvukmi" },
  about: {
    en: "Makes a video of the whole page. The browser asks what to share: pick this tab and leave its sound on. The video stays on this computer.",
    sk: "Urobí video z celej stránky. Prehliadač sa opýta, čo chceš zdieľať: vyber túto kartu a nechaj zapnutý jej zvuk. Video zostane v tomto počítači.",
  },
  voices: {
    en: "The natural voice is in the video; the computer's own voice usually isn't.",
    sk: "Prirodzený hlas vo videu bude, vlastný hlas počítača zvyčajne nie.",
  },
};
const KEY = "mse-mediakit.menu";

export function setup(codezoo) {
  if (!canRecordScreen()) return; // no switch where it can't work
  const t = (name) => TEXTS[name][codezoo.lang() === "sk" ? "sk" : "en"];
  let on = false;
  try {
    on = localStorage.getItem(KEY) === "true";
  } catch {
    // storage blocked: off, as at first
  }
  const menu = createMenu(new ScreenRecorder({ prefix: "codezoo" }), { lang: codezoo.lang, wanted: () => on });
  codezoo.onChange(menu.update);
  codezoo.addToSettings(() => {
    const part = document.createElement("section");
    part.className = "export-panel";
    const label = document.createElement("label");
    label.className = "check";
    const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: on });
    box.addEventListener("change", () => {
      on = box.checked;
      try {
        localStorage.setItem(KEY, String(on));
      } catch {
        // storage blocked: until the page is closed
      }
      menu.update();
    });
    label.append(box, " ", t("on"));
    const hints = ["about", "voices"].map((name) => Object.assign(document.createElement("p"), { className: "hint", textContent: t(name) }));
    part.append(label, ...hints);
    return part;
  });
}
