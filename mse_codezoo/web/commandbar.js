// The line over the stage for building with commands: what happened, and room for a plugin's way
// of giving them (a microphone, plugins.js). It shows when a plugin asks for it. Who types,
// types Python (complete.js).
import { MODES, createCommands, modeWord, modesOf, riskOf, wordFor } from "./commands.js";
import { animalSounds } from "./fun.js";
import { lang, t } from "./i18n.js";
import { listOpen } from "./listpicker.js";
import { isSpeaking, lastSaid, speak, stopSpeaking } from "./speech.js";
import { VoiceGallery } from "./voice-gallery.js";

const $ = (id) => document.getElementById(id);

// Voice modes (commands.js MODES): each is a part of the page, the rest dimmed (style.css). A
// tap in a part switches to its mode; numbers (numbers.js) are put only on its buttons.
export const MODE_AREAS = {
  code: [".stage-pane", ".run-group", ".blocks-pane", ".pair-tools", ".code-pane", ".console-pane"],
  menu: ["header.bar > :not(.run-group):not(.bar-break)"],
};
const MODE_LOOK = { code: ["🧩", "Program"], menu: ["📋", "Menu"] };

// settled(): a promise that the line numbers fit the blocks again after a change
// page: the level list and the panes (commands.js)
export function setupCommandBar({ editor, runner, page, settled }) {
  const commands = createCommands({ editor, runner, page, t, word: (id) => wordFor(id, lang()), onMode: () => modeChanged(), breaks: () => breaks, cancelWriting: () => cancelWriting() });
  let breaks = null; // a plugin's: taking a break from listening (commands.js)
  let cancelWriting = () => null; // what a plugin that writes said texts now takes for "never mind"
  let wanted = false; // by a plugin
  let queue = Promise.resolve();
  let lastSpoke = -Infinity;
  let misplaced = false; // the answer shown is "That is for Menu…" (elsewhere)
  setInterval(() => {
    if (isSpeaking() || animalSounds.sounding) lastSpoke = performance.now();
  }, 100);

  // the guesses of offer() on the stage are answered, or something else happened
  let asking = null; // offer()'s onDrop while its question is open
  function closeChoices() {
    asking = null;
    $("stage-choices").hidden = true;
    $("stage-choices").replaceChildren();
  }
  // the program run by hand: nobody waits for the answer any more, and the stage is needed
  document.querySelector(".run-group").addEventListener("click", () => {
    if (!asking) return;
    asking();
    tell({ ok: true, text: "" });
  });

  // Spoken answers: what was done, said aloud too ("krok 3"), for a child who can't read the
  // answer. On from the start; a switch in the plugin's menu turns them off, for this browser. While the game
  // speaks the microphone waits, so they are short and nothing is said twice.
  const ALOUD_KEY = "codezoo.voice-answers";
  let aloud = true;
  try {
    aloud = localStorage.getItem(ALOUD_KEY) !== "false";
  } catch {
    // storage blocked: on
  }
  // these speak themselves, or the animal does
  const SPEAKS_ITSELF = ["hint", "goal", "run", "stepOnce"];
  const soundsOn = () => document.documentElement.dataset.sounds !== "false"; // Sounds off: all quiet
  // Off means quiet, also with the guide's voice on (Read aloud): it reads tasks, hints and results,
  // not the answers. Without voice commands there is no such switch, and the guide's voice says them.
  function sayAloud(text) {
    if (!wanted) speak(text);
    else if (text && aloud && soundsOn()) speak(text, { force: true });
  }
  function setAloud(on) {
    aloud = on;
    try {
      localStorage.setItem(ALOUD_KEY, String(aloud));
    } catch {
      // storage blocked: for this visit
    }
    if (!aloud) stopSpeaking();
    else sayAloud(t("I will say the answers aloud.")); // only heard: the switch shows it already
  }

  function tell({ ok, text, quiet = false }) {
    misplaced = false;
    closeChoices();
    $("command-answer").textContent = text;
    $("command-answer").title = text; // the whole of it, when the row cuts it short
    $("command-answer").className = ok ? "ok" : "err";
    if (!ok && !quiet) sayAloud(text); // for a child who can't read it
  }
  // one after the other, each with the numbers the one before has left
  function say(ids) {
    queue = queue.then(async () => {
      let answer = null;
      for (const id of ids) {
        await settled();
        answer = commands.say(id);
        if (!answer.ok) break;
      }
      if (answer) tell(answer);
      // `spoken`: a shorter way to say it
      if (answer?.ok && !SPEAKS_ITSELF.includes(ids[0]) && !runner.playing()) sayAloud(answer.spoken ?? answer.text);
      await settled();
      return answer;
    }).catch((error) => {
      console.error(error);
      tell({ ok: false, text: t("That didn't work: {error}", { error: error.message }) });
      return null;
    });
    return queue;
  }
  // in another mode now: "That is for Program. Say “mode program”." isn't so any more
  function modeChanged() {
    showMode();
    if (misplaced) tell({ ok: true, text: "" });
  }
  // which part of the page is dimmed, and the bubble on it that switches to it
  function showMode() {
    document.documentElement.dataset.voiceMode = commands.mode();
    placeHints();
    numberMenus();
  }
  // in the menu mode the menus have small numbers, to say instead of their names; an open list
  // of choices (listpicker.js) has them in every mode, or nothing in it could be picked
  function numberMenus() {
    page.numbers.small(wanted && (commands.mode() === "menu" || listOpen()));
  }
  // For the dimmed part, a bubble with the word that switches to it ("Povedz „mode menu“"); a tap
  // on the bubble switches too. Both sit at one place, on the top bar's bottom edge (style.css),
  // where they cover no button; only the one for the other mode shows.
  const bubbles = Object.fromEntries(
    MODES.map((mode) => {
      const bubble = document.createElement("button");
      bubble.type = "button";
      bubble.className = "mode-hint";
      bubble.hidden = true;
      bubble.addEventListener("click", () => commands.setMode(mode));
      const bar = document.querySelector("header.bar");
      bar.insertBefore(bubble, bar.querySelector(":scope > .bar-break"));
      return [mode, bubble];
    }),
  );
  function placeHints() {
    const on = !$("command-bar").hidden;
    for (const mode of MODES) {
      const bubble = bubbles[mode];
      bubble.hidden = !on;
      // the part in use needs no hint
      bubble.classList.toggle("unneeded", mode === commands.mode());
      bubble.textContent = `${MODE_LOOK[mode][0]} ${t("Say “{word}”", { word: modeWord(lang(), mode) })}`;
      bubble.title = bubble.textContent;
    }
  }
  // a tap in a part of the page: its mode (not in the bar itself, a menu or a dialog)
  document.addEventListener(
    "pointerdown",
    (event) => {
      if ($("command-bar").hidden || event.target.closest?.("#command-bar, #voice-gallery-open, [popover], dialog")) return;
      const mode = MODES.find((one) => MODE_AREAS[one].some((area) => event.target.closest?.(area)));
      if (mode) commands.setMode(mode);
    },
    true,
  );
  window.addEventListener("codezoo-lang", showMode);

  function show() {
    const on = wanted;
    document.documentElement.dataset.commands = String(on); // style.css: the numbers show
    $("command-bar").hidden = !on;
    $("voice-gallery-open").hidden = !on;
    editor.showMark(on);
    placeHints();
    numberMenus();
  }

  show();
  showMode();

  const api = {
    say,
    allowed: () => commands.allowed(),
    // whole sentences that make sense now, in the voice mode ({all: true}: in every mode):
    // [{text, ids, modes}]; one heard is said as a whole
    sentences(options) {
      numberMenus(); // a list may have closed a moment ago, its "close" event still to come
      return commands.sentences(lang(), options);
    },
    // A sentence picked in the gallery (deliberate: one of another mode switches to it
    // first, and says so), or heard and for the mode now (a heard one of another mode: elsewhere)
    async saySentence(ids) {
      commands.forget(); // whatever a word left open: a sentence says it all
      const modes = modesOf(ids);
      const switched = !modes.includes(commands.mode()) && commands.setMode(modes[0]);
      const answer = await say(ids);
      if (!switched || !answer) return answer;
      const [picture, name] = MODE_LOOK[commands.mode()];
      const told = { ...answer, text: `${picture} ${t(name)} · ${answer.text}` };
      tell({ ...told, quiet: true });
      return told;
    },
    mode: () => commands.mode(),
    setMode: (mode) => commands.setMode(mode),
    // A heard sentence for another mode: not done (talk in the room can't change what isn't
    // lit), but said where it belongs, and that part's bubble pulses
    elsewhere(ids, { quiet = false } = {}) {
      const mode = modesOf(ids)[0];
      const [picture, name] = MODE_LOOK[mode];
      tell({ ok: false, text: t("That is for {mode}. Say “{word}”.", { mode: `${picture} ${t(name)}`, word: modeWord(lang(), mode) }), quiet });
      misplaced = true;
      const bubble = bubbles[mode];
      bubble.classList.remove("pulse");
      void bubble.offsetWidth; // start the pulse again
      bubble.classList.add("pulse");
    },
    forget: () => {
      commands.forget({ selection: true });
      closeChoices();
      $("command-answer").textContent = "";
      $("stage-note").replaceChildren(); // it was about that answer
    },
    numberMenus,
    // for plugins
    show(on) {
      wanted = on;
      if (!on) closeChoices();
      show();
    },
    tools: $("command-tools"),
    stageNote: $("stage-note"),
    tell,
    risk: (ids) => riskOf(ids),
    // Close guesses as numbered buttons over the stage, where they push nothing around (in the
    // answer's place when the stage isn't on the screen: a narrow one, on another tab), for a child who wasn't heard
    // clearly: a tap does one (onPick(i), else as if it was said); onDrop(): nobody answers any more; "1", "2" said back is the
    // plugin's. Gone with the next answer.
    offer(choices, { onPick = null, onDrop = () => {}, quiet = false } = {}) {
      const answer = $("command-answer");
      // read aloud for a child who can't read the buttons
      if (aloud || !quiet) sayAloud(`${t("Which number?")} ${choices.map((one, i) => `${i + 1}: ${one.text}`).join(", ")}`);
      answer.className = "err";
      answer.title = "";
      answer.textContent = "";
      closeChoices();
      asking = onDrop;
      const box = document.querySelector(".stage-pane").offsetParent ? $("stage-choices") : answer;
      box.hidden = false;
      box.replaceChildren(
        `${t("Which number?")} `,
        ...choices.map((one, i) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "command-choice";
          button.textContent = `${i + 1} „${one.text}“`;
          button.addEventListener("click", () => (onPick ? onPick(i) : api.saySentence(one.ids)));
          return button;
        }),
      );
    },
    // taking a break from listening, by voice ("oddýchni si", "počúvaj"): the plugin's
    // {can(), resting(), set(on)}
    breaks(plugin) {
      breaks = plugin;
    },
    // A text said freely ("zmeň text", then the text), for a plugin that can write it down.
    // dictates(cancel): cancel() gives what it takes for "never mind", null when it can't write
    // now; writing(): a text is waited for; write(words) puts it in, null: never mind
    dictates(cancel) {
      cancelWriting = cancel;
    },
    writing: () => commands.writing(),
    async write(words) {
      if (words !== null) return say([`"${words}`]);
      commands.stopWriting();
      const answer = { ok: true, text: t("The text stays as it was.") };
      tell(answer);
      return answer;
    },
    // how a command is said, in the page's language
    wordFor: (id) => wordFor(id, lang()),
    // the spoken answers' switch, for the plugin's menu
    answers: { aloud: () => aloud, set: setAloud },
    // what the game says aloud now, or said last
    saying: lastSaid,
    // "stoj" said while the game was talking: it is quiet, and a walking animal stops. Never
    // back to the start, as "stoj" does for an animal that stands: only the talking was meant
    async hush() {
      stopSpeaking();
      if (runner.playing()) return api.saySentence(["stop"]);
      const answer = { ok: true, text: t("I'm quiet now.") };
      tell(answer);
      return answer;
    },
    // milliseconds since the game itself last spoke, or an animal: its own voice isn't a command
    quietFor: () => performance.now() - lastSpoke,
    // 📖🎤 what can be said, with examples from the program as it is (voice-gallery.js)
    guide(group = null) {
      gallery ??= new VoiceGallery($("voice-gallery"), { commands: api });
      gallery.open(group);
    },
  };
  let gallery = null;
  $("voice-gallery-open").addEventListener("click", () => api.guide());
  return api;
}
