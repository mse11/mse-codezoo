// The bar under "Blocks" for building with commands: a field to type them in, what happened,
// and room for a plugin's own way of giving them (a microphone, plugins.js). It shows when
// "Build with commands" is on in Look and feel, or when a plugin asks for it.
import { createCommands, parse, wordFor } from "./commands.js";
import { lang, t } from "./i18n.js";
import { look } from "./look.js";
import { isSpeaking, speak } from "./speech.js";
import { VoiceGallery } from "./voice-gallery.js";

const $ = (id) => document.getElementById(id);

// settled(): a promise that the line numbers fit the blocks again after a change
export function setupCommandBar({ editor, runner, settled }) {
  const commands = createCommands({ editor, runner, t, word: (id) => wordFor(id, lang()) });
  let wanted = false; // by a plugin
  let queue = Promise.resolve();
  let lastSpoke = -Infinity;
  setInterval(() => {
    if (isSpeaking()) lastSpoke = performance.now();
  }, 100);

  function tell({ ok, text, quiet = false }) {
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
  function show() {
    const on = wanted || look().commands;
    document.documentElement.dataset.commands = String(on); // style.css: the numbers show
    $("command-bar").hidden = !on;
    editor.showMark(on);
  }

  $("command-form").addEventListener("submit", (event) => {
    event.preventDefault();
    // a whole sentence of the voice gallery, typed: "na riadku 2 zmeň na 4"
    const typed = $("command-input").value.toLowerCase().replace(/[.!?,]/g, " ").replace(/\s+/g, " ").trim();
    const sentence = commands.sentences(lang()).find((one) => one.text === typed);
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

  const api = {
    say,
    allowed: () => commands.allowed(),
    // whole sentences that make sense now: [{text, ids}]; one heard is said as a whole
    sentences: () => commands.sentences(lang()),
    saySentence(ids) {
      commands.forget(); // whatever a word left open: a sentence says it all
      return say(ids);
    },
    forget: () => {
      commands.forget();
      $("command-answer").textContent = "";
    },
    // for plugins
    show(on) {
      wanted = on;
      show();
    },
    tools: $("command-tools"),
    tell,
    // milliseconds since the game itself last spoke: its own voice isn't a command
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
