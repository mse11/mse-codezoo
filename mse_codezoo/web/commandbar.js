// The bar under "Blocks" for building with commands: a field to type them in, what happened,
// and room for a plugin's own way of giving them (a microphone, plugins.js). It shows when
// "Build with commands" is on in Look and feel, or when a plugin asks for it.
import { MODES, createCommands, modeWord, modesOf, parse, riskOf, wordFor } from "./commands.js";
import { animalSounds } from "./fun.js";
import { lang, t } from "./i18n.js";
import { look } from "./look.js";
import { isSpeaking, speak } from "./speech.js";
import { VoiceGallery } from "./voice-gallery.js";

const $ = (id) => document.getElementById(id);

// Voice modes (commands.js MODES): each is a part of the page, the rest dimmed (style.css). A
// tap in a part switches to its mode; numbers (numbers.js) are put only on its buttons.
export const MODE_AREAS = {
  code: [".stage-pane", ".run-group", ".blocks-pane", ".code-pane", ".console-pane"],
  menu: ["header.bar > :not(.run-group):not(.bar-break)"],
};
const MODE_LOOK = { code: ["🧩", "Program"], menu: ["📋", "Menu"] };
// where the hint on a dimmed part sits: always at the part's right end ([part, the row it is
// beside])
const HINT_AT = {
  code: [".stage-pane", ".stage-tools"],
  menu: ["header.bar", "header.bar"],
};

// settled(): a promise that the line numbers fit the blocks again after a change
// page: the level list and the panes (commands.js)
export function setupCommandBar({ editor, runner, page, settled }) {
  const commands = createCommands({ editor, runner, page, t, word: (id) => wordFor(id, lang()), onMode: () => modeChanged() });
  let wanted = false; // by a plugin
  let queue = Promise.resolve();
  let lastSpoke = -Infinity;
  let misplaced = false; // the answer shown is "That is for Menu…" (elsewhere)
  setInterval(() => {
    if (isSpeaking() || animalSounds.sounding) lastSpoke = performance.now();
  }, 100);

  function tell({ ok, text, quiet = false }) {
    misplaced = false;
    $("command-answer").textContent = text;
    $("command-answer").title = text; // the whole of it, when the row cuts it short
    $("command-answer").className = ok ? "ok" : "err";
    if (!ok && !quiet) speak(text); // only with Read aloud on, for a child who can't read it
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
      await settled();
      return answer;
    }).catch((error) => {
      console.error(error);
      tell({ ok: false, text: t("That didn't work: {error}", { error: error.message }) });
      return null;
    });
    return queue;
  }
  // in another mode now: "That is for Program. Say “program”." isn't so any more
  function modeChanged() {
    showMode();
    if (misplaced) tell({ ok: true, text: "" });
  }
  // which part of the page is dimmed, and the bubble on it that switches to it
  function showMode() {
    document.documentElement.dataset.voiceMode = commands.mode();
    placeHints();
  }
  // On every dimmed part, a bubble with the word that switches to it ("Povedz „menu“"); a tap
  // on the bubble switches too. In a layer of their own, so the dimming doesn't dim them.
  const hints = document.createElement("div");
  hints.className = "mode-hints";
  document.body.append(hints);
  const bubbles = Object.fromEntries(
    MODES.map((mode) => {
      const bubble = document.createElement("button");
      bubble.type = "button";
      bubble.className = "mode-hint";
      bubble.addEventListener("click", () => commands.setMode(mode));
      hints.append(bubble);
      return [mode, bubble];
    }),
  );
  function placeHints() {
    const on = !$("command-bar").hidden;
    hints.hidden = !on;
    if (!on) return;
    for (const mode of MODES) {
      const bubble = bubbles[mode];
      const [part, beside] = HINT_AT[mode];
      const box = document.querySelector(part)?.getBoundingClientRect();
      const row = document.querySelector(beside)?.getBoundingClientRect();
      bubble.hidden = mode === commands.mode() || !box || !row || box.width < 40 || box.height < 20;
      if (bubble.hidden) continue;
      const [picture] = MODE_LOOK[mode];
      bubble.textContent = `${picture} ${t("Say “{word}”", { word: modeWord(lang(), mode) })}`;
      bubble.title = bubble.textContent;
      const top = row.top + row.height / 2 - bubble.offsetHeight / 2;
      const left = box.right - bubble.offsetWidth - 12;
      bubble.style.top = `${Math.max(4, top)}px`;
      bubble.style.left = `${Math.max(4, left)}px`;
    }
  }
  // panes move and resize: the bubbles follow
  window.addEventListener("resize", placeHints);
  window.addEventListener("scroll", placeHints, true);
  setInterval(placeHints, 1000);
  // a tap in a part of the page: its mode (not in the bar itself, a menu or a dialog)
  document.addEventListener(
    "pointerdown",
    (event) => {
      if ($("command-bar").hidden || event.target.closest?.("#command-bar, [popover], dialog")) return;
      const mode = MODES.find((one) => MODE_AREAS[one].some((area) => event.target.closest?.(area)));
      if (mode) commands.setMode(mode);
    },
    true,
  );
  window.addEventListener("codezoo-lang", showMode);

  function show() {
    const on = wanted || look().commands;
    document.documentElement.dataset.commands = String(on); // style.css: the numbers show
    $("command-bar").hidden = !on;
    editor.showMark(on);
    placeHints();
  }

  $("command-form").addEventListener("submit", (event) => {
    event.preventDefault();
    // a whole sentence of the voice gallery, typed: "na riadku 2 zmeň na 4"
    const typed = $("command-input").value.toLowerCase().replace(/[.!?,]/g, " ").replace(/\s+/g, " ").trim();
    const sentence = commands.sentences(lang(), { all: true }).find((one) => one.text === typed);
    if (sentence) {
      $("command-input").value = "";
      return api.saySentence(sentence.ids);
    }
    const { ids, unknown } = parse($("command-input").value, lang());
    if (unknown.length) return tell({ ok: false, text: t("I don't know “{word}”.", { word: unknown[0] }) });
    $("command-input").value = "";
    if (ids.length) say(ids);
  });
  window.addEventListener("codezoo-look", show);
  show();
  showMode();

  const api = {
    say,
    allowed: () => commands.allowed(),
    // whole sentences that make sense now, in the voice mode ({all: true}: in every mode):
    // [{text, ids, modes}]; one heard is said as a whole
    sentences: (options) => commands.sentences(lang(), options),
    // A sentence typed or picked in the gallery (deliberate: one of another mode switches to it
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
      $("command-answer").textContent = "";
    },
    // for plugins
    show(on) {
      wanted = on;
      show();
    },
    tools: $("command-tools"),
    tell,
    risk: (ids) => riskOf(ids),
    // Close guesses as numbered buttons in the answer's place, for a child who wasn't heard
    // clearly: a tap does one (onPick(i), else as if it was said); "1", "2" said back is the
    // plugin's. Gone with the next answer.
    offer(choices, { onPick = null, quiet = false } = {}) {
      const answer = $("command-answer");
      // read aloud (with Read aloud on) for a child who can't read the buttons
      if (!quiet) speak(`${t("Which one?")} ${choices.map((one, i) => `${i + 1}: ${one.text}`).join(", ")}`);
      answer.className = "err";
      answer.title = "";
      answer.replaceChildren(
        `${t("Which one?")} `,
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
