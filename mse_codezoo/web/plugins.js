// Plugins' part of the main page (plugins.py): each one's module is loaded once the page has
// started, and gets a few things it may do. A plugin that fails is told in the browser's
// console; the game goes on without it.
//
//   export function setup(codezoo) {}
//     codezoo.lang()          the page's language ("en", "sk")
//     codezoo.player()        the id of who is playing; "guest" without a player
//     codezoo.onChange(call)  the player or the language is another one now
//     codezoo.onPlayerRemoved(call)  call(id): what is kept about this player has to go
//     codezoo.addToBar(button)  a button in the top bar, beside the sounds button (styled like it:
//                             class "look-button sound-button", a panel of class "voice-panel")
//     codezoo.icon(name)      a picture in the text's own colour, as the other buttons have (icons.js)
//     codezoo.addToMediaMenu({order, icons, opening})  a part in the voice and recording menu,
//                             beside the sounds button (media-menu.js)
//     codezoo.mediaSwitch(picture, onPress)  a switch for it: {row, set(checked, name, hint)}
//     codezoo.addForGrownUps({title, text, player})
//                             a part in the Grown-ups area (behind the gate). title and text
//                             are {en: "…", sk: "…"}; player(row, {id, name}) fills a row for
//                             each player and the guest
//   Only on the Learn page: addForGrownUps and commands. The Games page loads the plugins that
//   ask for it (register_web, games=True), without those two.
//     codezoo.commands        building with commands (commands.js, commandbar.js):
//       show(on)              the bar, the numbers and the mark, for this plugin
//       tools                 the place in the bar for the plugin's own buttons
//       stageNote             a small line under the answer, over the stage (hidden at first)
//       allowed()             the ids of the commands that make sense now
//       say([id, …])          do them; a promise of {ok, text}
//       sentences()           whole sentences that make sense now: [{text, ids}], in the page's language
//       saySentence([id, …])  do a heard sentence's ids, whatever a word left open before
//       guide()               open the gallery of what can be said (📖🎤)
//       mode()                the voice mode now: "code" or "menu" (sentences say theirs)
//       elsewhere([id, …], {quiet})  a heard sentence of another mode: not done, its mode shown
//       tell({ok, text, quiet})  show something in the bar (quiet: never read it aloud)
//       risk([id, …])         how much a wrong guess would cost: "low", "normal" or "high"
//       offer([{text, ids}], {onPick, onDrop, quiet})  close guesses as buttons, numbered: a tap does
//                             one; onDrop() when the program is run instead
//       quietFor()            milliseconds since the game itself last spoke
//       saying()              what it says aloud now, or said last
//       answers               {aloud(), set(on)}: whether the game says aloud what it did
//       hush()                stop talking, and a walking animal ("stop" said over the game's voice)
//       dictates(cancel)      the plugin can write down a said text: cancel() gives the sentence
//                             for "never mind", or null when it can't now. writing(): "zmeň text"
//                             was said, a text is waited for; write(text) puts it in, null: leave it
//       breaks({can, resting, set})  the plugin can take a break from listening: "oddýchni si" calls
//                             set(true) and "počúvaj" set(false); offered only while can() is true
//       wordFor(id)           how a command is said, in the page's language

import { icon } from "./icons.js";
import { lang, t } from "./i18n.js";
import { addToMediaMenu, mediaSwitch } from "./media-menu.js";
import { displayName } from "./players.js";

const $ = (id) => document.getElementById(id);

// page: {commands, player()} from app.js; {player(), games: true} from game.js
export async function loadPlugins(page) {
  let list = [];
  try {
    const response = await fetch("plugins/index.json");
    if (response.ok) list = await response.json();
  } catch {
    return; // offline before the list was kept: no plugins this time
  }
  for (const { name, module, games } of list) {
    if (page.games && !games) continue;
    try {
      const plugin = await import(new URL(module, document.baseURI).href);
      await plugin.setup?.(toolsFor(name, page));
    } catch (error) {
      console.error(`The plugin ${name} was left out:`, error);
    }
  }
}

const pick = (text) => (typeof text === "string" ? text : text?.[lang()] ?? text?.en ?? "");

function toolsFor(name, { commands, player }) {
  const tools = {
    lang,
    icon,
    player: () => player()?.id ?? "guest",
    onChange(call) {
      for (const event of ["codezoo-player", "codezoo-lang"]) window.addEventListener(event, () => call());
    },
    onPlayerRemoved: (call) => window.addEventListener("codezoo-player-removed", ({ detail }) => call(detail)),
    addToBar(button) {
      button.dataset.plugin = name;
      $("sounds").after(button);
    },
    addToMediaMenu,
    mediaSwitch,
  };
  return commands ? { ...tools, ...learnTools(name, commands) } : tools;
}

function learnTools(name, commands) {
  const { show, tools, stageNote, allowed, say, sentences, saySentence, tell, quietFor, guide, mode, elsewhere, risk, offer, saying, hush, breaks, wordFor, dictates, writing, write, answers } = commands;
  return {
    commands: { show, tools, stageNote, allowed, say, sentences, saySentence, tell, quietFor, guide, mode, elsewhere, risk, offer, saying, hush, breaks, wordFor, dictates, writing, write, answers },
    addForGrownUps({ title, text, player: fill }) {
      const section = document.createElement("section");
      section.dataset.plugin = name;
      const [heading, about, rows] = ["h3", "p", "div"].map((tag) => document.createElement(tag));
      const write = (players = []) => {
        heading.textContent = pick(title);
        about.textContent = pick(text);
        const people = [...players.map((one) => ({ id: one.id, name: displayName(one) })), { id: "guest", name: t("Guest") }];
        rows.replaceChildren(...people.map((person) => {
          const row = document.createElement("div");
          row.className = "plugin-player";
          fill?.(row, person);
          return row;
        }));
      };
      write();
      // the panel was opened, with the players there are now
      window.addEventListener("codezoo-grownups", ({ detail }) => write(detail));
      section.append(heading, about, rows);
      $("grownup-panel").querySelector(".support").before(section);
    },
  };
}
