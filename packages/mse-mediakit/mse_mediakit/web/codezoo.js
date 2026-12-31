// mse-mediakit inside CodeZoo (codezoo_plugin.py): a switch in the voice and recording
// menu shows the recording tab on the Learn and Games pages. Off at first; kept in this browser. The microphone
// is recorded only for the players a grown-up allows it for, in the Grown-ups area.
import { createMenu } from "./menu.js";
import { ScreenRecorder, canRecordScreen } from "./recorder.js";

const TEXTS = {
  name: { en: "Screen recording", sk: "Nahrávanie obrazovky" },
  off: { en: "Off", sk: "Vypnuté" },
  hintOff: { en: "a video of the page with its sounds", sk: "video stránky aj so zvukmi" },
  hintOn: { en: "start with the ● REC tab at the top", sk: "začni záložkou ● REC hore" },
  about: {
    en: "Makes a video of the whole page. The browser asks what to share: pick this tab and leave its sound on. The video stays on this computer.",
    sk: "Urobí video z celej stránky. Prehliadač sa opýta, čo chceš zdieľať: vyber túto kartu a nechaj zapnutý jej zvuk. Video zostane v tomto počítači.",
  },
  voices: {
    en: "The natural voice is in the video; the computer's own voice usually isn't.",
    sk: "Prirodzený hlas vo videu bude, vlastný hlas počítača zvyčajne nie.",
  },
  voiceTitle: { en: "The voice in screen recordings", sk: "Hlas v nahrávkach obrazovky" },
  voiceAbout: {
    en: "The videos of the page can have the voice from the microphone too, for example to show how voice commands work. The recording menu then has a 🎤 switch, off for each new video. While it records, the tab at the top then shows 🎤. The video is saved only on this computer. A child's voice is personal data: send such a video on only with the parents' consent.",
    sk: "Vo videách stránky môže byť aj hlas z mikrofónu, napríklad na ukážku hlasových príkazov. V ponuke nahrávania je potom prepínač 🎤, pri každom novom videu vypnutý. Počas nahrávania záložka hore ukazuje 🎤. Video sa uloží iba v tomto počítači. Hlas dieťaťa je osobný údaj: také video posielajte ďalej iba so súhlasom rodičov.",
  },
};
const KEY = "mse-mediakit.menu";
const voiceKey = (player) => `mse-mediakit.voice.${player}`;
const mayRecordVoice = (player) => {
  try {
    return localStorage.getItem(voiceKey(player)) === "true";
  } catch {
    return false;
  }
};

export function setup(codezoo) {
  if (!canRecordScreen()) return; // no switch where it can't work
  const t = (name) => TEXTS[name][codezoo.lang() === "sk" ? "sk" : "en"];
  let on = false;
  try {
    on = localStorage.getItem(KEY) === "true";
  } catch {
    // storage blocked: off, as at first
  }
  const recorder = new ScreenRecorder({ prefix: "codezoo" });
  const microphone = () => mayRecordVoice(codezoo.player());
  const menu = createMenu(recorder, { lang: codezoo.lang, wanted: () => on, microphone });
  codezoo.onChange(() => {
    if (recorder.voice && !microphone()) recorder.stopVoice(); // another player, without it
    menu.update();
  });
  codezoo.onPlayerRemoved((player) => localStorage.removeItem(voiceKey(player)));
  // only the Learn page has the Grown-ups area
  codezoo.addForGrownUps?.({
    title: TEXTS.voiceTitle,
    text: TEXTS.voiceAbout,
    player(row, { id, name }) {
      const label = document.createElement("label");
      label.className = "check";
      const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: mayRecordVoice(id) });
      box.addEventListener("change", () => {
        if (box.checked) localStorage.setItem(voiceKey(id), "true");
        else localStorage.removeItem(voiceKey(id));
        if (recorder.voice && !microphone()) recorder.stopVoice();
      });
      label.append(box, " ", name);
      row.append(label);
    },
  });
  const place = codezoo.addToMediaMenu({ order: 2, icons: [codezoo.icon("record")] });
  const choice = codezoo.mediaSwitch(codezoo.icon("record"), () => {
    on = !on;
    try {
      localStorage.setItem(KEY, String(on));
    } catch {
      // storage blocked: until the page is closed
    }
    menu.update();
    show();
  });
  place.rows.append(choice.row);
  function show() {
    choice.set(on, t("name"), t(on ? "hintOn" : "hintOff"));
    choice.row.title = `${t("about")}\n${t("voices")}`;
    place.set({ visible: true, on, label: on ? t("name") : `${t("name")}: ${t("off")}` });
  }
  codezoo.onChange(show);
  show();
}
