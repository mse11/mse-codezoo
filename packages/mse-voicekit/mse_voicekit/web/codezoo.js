// mse-voicekit inside CodeZoo (codezoo_plugin.py): a child builds a program by speaking, through
// CodeZoo's command layer. An experiment: a grown-up turns it on per player. The words work at
// once (ready-made examples); a word that isn't understood can be taught on the teach page.
// When the sentence model of the language is on the computer (download --sentences), whole
// sentences are understood instead: "na riadku 2 zmeň na 4" (whisper.js).
import { RATE } from "./compare.js";
import { SENTENCE, createListener } from "./listen.js";
import { decode, pushToTalk } from "./sound.js";
import { createVoice, forgetPerson } from "./voice.js";
import { UNSURE, createSentences } from "./whisper.js";

const TEXTS = {
  title: { en: "Voice commands (experiment)", sk: "Hlasové príkazy (pokus)" },
  about: {
    en: "A child says “step” or “left” instead of dragging blocks. The words work at once, with examples from a computer voice. A word that isn't understood well can be taught in the child's own voice, or replaced by another word: “Teach words”. It makes mistakes; “undo” is always there. The sound stays on this device and isn't saved; only what the model noted about each taught word is kept in this browser, until you forget the words or remove the player.",
    sk: "Dieťa namiesto ťahania blokov povie „krok“ alebo „vľavo“. Slová fungujú hneď, s príkladmi od počítačového hlasu. Slovo, ktorému dobre nerozumie, sa dá naučiť hlasom dieťaťa alebo nahradiť iným: „Učiť slová“. Robí to chyby; „späť“ je vždy poruke. Zvuk ostáva v tomto zariadení a neukladá sa; v tomto prehliadači ostáva iba to, čo si model zapísal o každom naučenom slove, kým slová nezabudnete alebo hráča neodstránite.",
  },
  teach: { en: "Teach words", sk: "Učiť slová" },
  start: { en: "🎤 Voice", sk: "🎤 Hlas" },
  startTitle: { en: "Start voice commands (the first time, about 215 MB are loaded)", sk: "Zapnúť hlasové príkazy (prvýkrát sa načíta asi 215 MB)" },
  startSentences: { en: "Start voice commands in whole sentences (the first time, about 80 MB are loaded)", sk: "Zapnúť hlasové príkazy celými vetami (prvýkrát sa načíta asi 80 MB)" },
  sentences: { en: "Say a whole sentence, like “on line 2 change to 4” or “step 3”.", sk: "Povedz celú vetu, napríklad „na riadku 2 zmeň na 4“ alebo „krok 3“." },
  heard: { en: "“{text}”: {answer}", sk: "„{text}“: {answer}" },
  sure: { en: "Did you say “{text}”? Say it once more.", sk: "Povedal si „{text}“? Povedz to ešte raz." },
  loading: { en: "Loading the model: {got} of {total} MB", sk: "Načítava sa model: {got} z {total} MB" },
  failed: { en: "Voice commands can't start: {error}", sk: "Hlasové príkazy sa nedajú zapnúť: {error}" },
  missing: { en: "The speech model isn't on this computer yet. A grown-up gets it with: codezoo voice-commands download", sk: "Model reči ešte nie je v tomto počítači. Dospelý ho stiahne príkazom: codezoo voice-commands download" },
  hold: { en: "🎤 Hold and speak", sk: "🎤 Podrž a hovor" },
  holding: { en: "🔴 Listening…", sk: "🔴 Počúvam…" },
  listen: { en: "Keep listening", sk: "Počúvaj stále" },
  stop: { en: "🔴 Stop listening", sk: "🔴 Prestaň počúvať" },
  ready: { en: "Hold the button and speak, or let it keep listening.", sk: "Podrž tlačidlo a hovor, alebo zapni stále počúvanie." },
  // the about text's last part, when sentences can be used
  aboutSentences: {
    en: "With the sentence model (a grown-up gets it with: codezoo voice-commands download --sentences en), whole sentences work instead of single words: “on line 2 change to 4”, “move 3 after 5”. Nothing has to be taught for them.",
    sk: "S modelom na vety (dospelý ho stiahne príkazom: codezoo voice-commands download --sentences sk) fungujú namiesto jednotlivých slov celé vety: „na riadku 2 zmeň na 4“, „presuň 3 za 5“. Netreba ich nič učiť.",
  },
  listening: { en: "The microphone is on. Just say a word.", sk: "Mikrofón je zapnutý. Stačí povedať slovo." },
  untaught: { en: "No words can be understood yet. A grown-up teaches them on the teach page in the Grown-ups area.", sk: "Zatiaľ nerozumiem žiadnym slovám. Dospelý ich naučí na stránke na učenie v časti pre dospelých." },
  again: { en: "I didn't understand. Say it once more.", sk: "Nerozumel som. Povedz to ešte raz." },
  which: { en: "Was it “{a}” or “{b}”? Say it once more.", sk: "Bolo to „{a}“ alebo „{b}“? Povedz to ešte raz." },
  mic: { en: "The microphone can't be used: {error}", sk: "Mikrofón sa nedá použiť: {error}" },
  gone: { en: "The microphone went away.", sk: "Mikrofón sa odpojil." },
};

const key = (player) => `mse-voicekit.on.${player}`;
const isOn = (player) => {
  try {
    return localStorage.getItem(key(player)) === "true";
  } catch {
    return false; // storage blocked: off, as for everyone at first
  }
};

export async function setup(codezoo) {
  const { commands } = codezoo;
  const t = (name, values = {}) => TEXTS[name][codezoo.lang() === "sk" ? "sk" : "en"].replace(/\{(\w+)\}/g, (all, one) => values[one] ?? all);
  const lists = await (await fetch(new URL("./words.json", import.meta.url))).json();
  let voice = null; // this player's, in this language; null while it is off
  let sentences = null; // whole sentences in this language, when its model is on the computer
  let busy = false;
  const loaded = () => Boolean(sentences?.loaded || voice?.device);

  // --- the Grown-ups area: on or off per player, and the way to the teach page ---
  codezoo.addForGrownUps({
    title: TEXTS.title,
    text: { en: `${TEXTS.about.en} ${TEXTS.aboutSentences.en}`, sk: `${TEXTS.about.sk} ${TEXTS.aboutSentences.sk}` },
    player(row, { id, name }) {
      const label = document.createElement("label");
      label.className = "check";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = isOn(id);
      box.addEventListener("change", () => {
        if (box.checked) localStorage.setItem(key(id), "true");
        else localStorage.removeItem(key(id));
        renew();
      });
      label.append(box, " ", name);
      const link = document.createElement("a");
      link.textContent = t("teach");
      link.target = "_blank";
      link.rel = "noopener";
      const address = new URL("./index.html", import.meta.url);
      address.searchParams.set("lang", codezoo.lang());
      address.hash = `person=${id}`;
      link.href = address.href;
      row.append(label, link);
    },
  });
  codezoo.onPlayerRemoved((id) => {
    localStorage.removeItem(key(id));
    forgetPerson(id).catch(console.error);
  });

  // --- the buttons in the command bar ---
  const button = () => Object.assign(document.createElement("button"), { type: "button", hidden: true });
  const [start, hold, listen] = [button(), button(), button()];
  hold.style.touchAction = "none";
  commands.tools.append(start, hold, listen);

  // a whole sentence: the allowed one that fits best, said as its commands
  async function understandSentence(sound, handsFree) {
    const mine = sentences;
    const allowed = commands.sentences().map(({ text, ids }) => ({ text, meaning: JSON.stringify(ids) }));
    const got = await mine.choose(sound instanceof Blob ? await decode(sound) : sound, allowed);
    if (mine !== sentences) return;
    if (got.meaning === null) {
      if (!handsFree) commands.tell({ ok: false, text: t("again") });
    } else if (got.margin < UNSURE) {
      commands.tell({ ok: false, text: t("sure", { text: got.text }), quiet: handsFree });
    } else {
      const answer = await commands.saySentence(JSON.parse(got.meaning));
      if (answer) commands.tell({ ok: answer.ok, text: t("heard", { text: got.text, answer: answer.text }), quiet: true });
    }
  }

  const understand = async (sound, handsFree) => {
    if (!loaded() || busy) return;
    // the game's own voice isn't the child's: what was heard while it spoke is let go
    if (handsFree && commands.quietFor() < (sound.length / RATE) * 1000 + 300) return;
    busy = true;
    const mine = voice;
    try {
      if (sentences?.loaded) return await understandSentence(sound, handsFree);
      const got = await mine.understand(sound, { only: commands.allowed() });
      if (mine !== voice) return; // another player meanwhile
      // "later": a word that doesn't fit now; CodeZoo says why, or takes it as a new command
      if (got.status === "match" || got.status === "later") await commands.say([got.id]);
      else if (got.status === "unsure") commands.tell({ ok: false, text: t("which", { a: mine.words[got.id], b: mine.words[got.next] }) });
      // hands-free hears every noise: it says so in writing only
      else if (got.status === "none" || !handsFree) commands.tell({ ok: false, text: t(mine.known().length ? "again" : "untaught"), quiet: handsFree });
    } catch (error) {
      console.error(error);
      commands.tell({ ok: false, text: t("failed", { error: error.message }) });
    } finally {
      busy = false;
    }
  };
  const problem = (error) => commands.tell({ ok: false, text: error === "gone" ? t("gone") : t("mic", { error: error.message }) });

  const listener = createListener({
    heard: (sound) => understand(sound, true),
    changed({ on, speaking, problem: wrong }) {
      listen.classList.toggle("primary", on);
      listen.style.outline = speaking ? "3px solid #2e9d4a" : "";
      show();
      if (wrong) problem(wrong);
      else if (on && !speaking && !commands.tools.dataset.told) {
        commands.tools.dataset.told = "yes";
        commands.tell({ ok: true, text: t("listening") });
      }
    },
  });
  listen.addEventListener("click", () => {
    delete commands.tools.dataset.told;
    if (listener.on) listener.stop();
    else listener.start();
  });
  pushToTalk(hold, {
    space: false, // the page uses the Space key itself
    heard: (sound) => understand(sound, false),
    changed(now) {
      if (now instanceof Error) return problem(now);
      hold.classList.toggle("primary", now === "on");
      hold.textContent = t(now === "on" ? "holding" : "hold");
      if (now === "ready") commands.tell({ ok: true, text: t("ready") });
    },
  });

  function show() {
    start.hidden = !voice || loaded();
    hold.hidden = listen.hidden = !loaded();
    hold.disabled = listener.on;
    start.textContent = t("start");
    start.title = t(sentences ? "startSentences" : "startTitle");
    hold.textContent = t("hold");
    listen.textContent = t(listener.on ? "stop" : "listen");
  }
  const progress = (got, total) => commands.tell({ ok: true, text: t("loading", { got: Math.round(got / 1e6), total: Math.round(total / 1e6) }) });
  start.addEventListener("click", async () => {
    const mine = voice;
    start.disabled = true;
    try {
      if (sentences) {
        await sentences.load(progress);
        listener.limits = SENTENCE;
        return commands.tell({ ok: true, text: t("sentences") });
      }
      await mine.open();
      if (!mine.known().length) return commands.tell({ ok: false, text: t("untaught") });
      await mine.load("auto", progress);
      commands.tell({ ok: true, text: t("ready") });
    } catch (error) {
      if (mine === voice) commands.tell({ ok: false, text: /^404 /.test(error.message) ? t("missing") : t("failed", { error: error.message }) });
    } finally {
      start.disabled = false;
      show();
    }
  });

  // another player, another language, or the switch
  let now = "";
  async function renew() {
    const player = codezoo.player();
    const list = lists.find(({ language }) => language === codezoo.lang());
    const on = isOn(player) && Boolean(list);
    const wanted = on ? `${list.language}:${player}` : "";
    if (wanted !== now) {
      now = wanted;
      if (listener.on) listener.stop();
      voice?.close();
      sentences?.close();
      voice = on ? createVoice({ commands: list.commands, language: list.language, person: player }) : null;
      listener.limits = {};
      const whole = on ? createSentences({ language: list.language }) : null;
      sentences = whole && (await whole.available()) ? whole : null;
      commands.show(on);
      await voice?.open();
    }
    show();
  }
  codezoo.onChange(renew);
  // back from the teach page: the words may be new
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) voice?.open().catch(console.error);
  });
  await renew();
}
