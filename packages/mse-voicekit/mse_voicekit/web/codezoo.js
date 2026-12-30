// mse-voicekit inside CodeZoo (codezoo_plugin.py): a child builds a program by speaking, through
// CodeZoo's command layer. An experiment: a grown-up turns it on per player. The words work at
// once (ready-made examples); a word that isn't understood can be taught on the teach page.
// When the sentence model of the language is on the computer (download --sentences), whole
// sentences are understood instead: "na riadku 2 zmeň na 4" (whisper.js).
import { RATE } from "./compare.js";
import { closeGaps, createListener } from "./listen.js";
import { CHOICES, limitsOf, readProfile, sureOf } from "./profile.js";
import { createQueue, saidOver } from "./queue.js";
import { createVoice, forgetPerson } from "./voice.js";
import { UNSURE, createSentences } from "./whisper.js";


const TEXTS = {
  title: { en: "Voice commands (experiment)", sk: "Hlasové príkazy (pokus)" },
  about: {
    en: "A child says “step” or “left” instead of dragging blocks. The words work at once, with examples from a computer voice. A word that isn't understood well can be taught in the child's own voice, or replaced by another word: “Teach words”. It makes mistakes; “undo” is always there. The sound stays on this device and isn't saved; only what the model noted about each taught word is kept in this browser, until you forget the words or remove the player.",
    sk: "Dieťa namiesto ťahania blokov povie „krok“ alebo „vľavo“. Slová fungujú hneď, s príkladmi od počítačového hlasu. Slovo, ktorému dobre nerozumie, sa dá naučiť hlasom dieťaťa alebo nahradiť iným: „Učiť slová“. Robí to chyby; „späť“ je vždy poruke. Zvuk ostáva v tomto zariadení a neukladá sa; v tomto prehliadači ostáva iba to, čo si model zapísal o každom naučenom slove, kým slová nezabudnete alebo hráča neodstránite.",
  },
  teach: { en: "Teach words", sk: "Učiť slová" },
  // the microphone button in the top bar and its menu: one switch; on, it keeps listening
  voice: { en: "Voice commands", sk: "Hlasové príkazy" },
  off: { en: "Off", sk: "Vypnuté" },
  offHint: { en: "the microphone is off", sk: "mikrofón je vypnutý" },
  answers: { en: "Spoken answers", sk: "Hovorené odpovede" },
  answersOn: { en: "the game says aloud what it did", sk: "hra povie nahlas, čo urobila" },
  answersOff: { en: "the game only writes what it did", sk: "hra iba napíše, čo urobila" },
  guide: { en: "What can I say?", sk: "Čo môžem povedať?" },
  alwaysName: { en: "Keep listening", sk: "Počúvaj stále" },
  alwaysHint: { en: "the microphone stays on: say a sentence, then pause", sk: "mikrofón počúva stále: povedz vetu a urob pauzu" },
  sentences: { en: "Say a whole sentence, like “on line 2 change to 4” or “step 3”.", sk: "Povedz celú vetu, napríklad „na riadku 2 zmeň na 4“ alebo „krok 3“." },
  heard: { en: "“{text}”: {answer}", sk: "„{text}“: {answer}" },
  sure: { en: "Did you say “{text}”? Say it once more.", sk: "Povedal si „{text}“? Povedz to ešte raz." },
  loading: { en: "Loading the model: {got} of {total} MB", sk: "Načítava sa model: {got} z {total} MB" },
  failed: { en: "Voice commands can't start: {error}", sk: "Hlasové príkazy sa nedajú zapnúť: {error}" },
  missing: { en: "The speech model isn't on this computer yet. A grown-up gets it with: codezoo voice-commands download", sk: "Model reči ešte nie je v tomto počítači. Dospelý ho stiahne príkazom: codezoo voice-commands download" },
  // the about text's last part, when sentences can be used
  aboutSentences: {
    en: "With the sentence model (a grown-up gets it with: codezoo voice-commands download --sentences en), whole sentences work instead of single words: “on line 2 change to 4”, “move 3 after 5”. Nothing has to be taught for them.",
    sk: "S modelom na vety (dospelý ho stiahne príkazom: codezoo voice-commands download --sentences sk) fungujú namiesto jednotlivých slov celé vety: „na riadku 2 zmeň na 4“, „presuň 3 za 5“. Netreba ich nič učiť.",
  },
  listening: { en: "The microphone is on. Just say a word.", sk: "Mikrofón je zapnutý. Stačí povedať slovo." },
  listeningSentences: { en: "The microphone is on. Say a whole sentence, like “step 3”.", sk: "Mikrofón je zapnutý. Povedz celú vetu, napríklad „krok 3“." },
  untaught: { en: "No words can be understood yet. A grown-up teaches them on the teach page in the Grown-ups area.", sk: "Zatiaľ nerozumiem žiadnym slovám. Dospelý ich naučí na stránke na učenie v časti pre dospelých." },
  again: { en: "I didn't understand. Say it once more.", sk: "Nerozumel som. Povedz to ešte raz." },
  which: { en: "Was it “{a}” or “{b}”? Say it once more.", sk: "Bolo to „{a}“ alebo „{b}“? Povedz to ešte raz." },
  mic: { en: "The microphone can't be used: {error}", sk: "Mikrofón sa nedá použiť: {error}" },
  gone: { en: "The microphone went away.", sk: "Mikrofón sa odpojil." },
  // how a player speaks (profile.js), chosen in the Grown-ups area
  pace: { en: "Speaks", sk: "Hovorí" },
  paceNormal: { en: "as usual", sk: "bežne" },
  paceSlow: { en: "slowly, with pauses", sk: "pomaly, s prestávkami" },
  paceSlower: { en: "very slowly, with long pauses", sk: "veľmi pomaly, s dlhými prestávkami" },
  loud: { en: "Voice and room", sk: "Hlas a miestnosť" },
  loudNormal: { en: "as usual", sk: "bežne" },
  loudSoft: { en: "a soft voice", sk: "tichý hlas" },
  loudNoisy: { en: "a noisy room", sk: "hlučná miestnosť" },
  ask: { en: "When not sure", sk: "Pri neistote" },
  askNormal: { en: "ask sometimes", sk: "pýtať sa niekedy" },
  askMore: { en: "ask more often", sk: "pýtať sa častejšie" },
  askLess: { en: "ask less, just do it", sk: "pýtať sa menej, rovno to urobiť" },
  // the sign in the command bar: what the microphone is doing
  stateListen: { en: "Listening", sk: "Počúvam" },
  stateHear: { en: "I hear you", sk: "Počujem ťa" },
  stateThink: { en: "Thinking", sk: "Rozmýšľam" },
  stateMissed: { en: "Say it again", sk: "Povedz znova" },
  stateLong: { en: "Too long", sk: "Príliš dlhé" },
  stateOver: { en: "I was talking", sk: "Hovoril som" },
  stateRest: { en: "Taking a break", sk: "Oddychujem" },
  takeBreak: { en: "Take a break from listening", sk: "Prestať na chvíľu počúvať" },
  endBreak: { en: "Listen again", sk: "Znova počúvať" },
  restHint: { en: "the microphone is on, but I only wait for “{word}”", sk: "mikrofón je zapnutý, ale čakám iba na „{word}“" },
  heardRest: { en: "taking a break: nothing done", sk: "oddychujem: nič som neurobil" },
  heardOver: { en: "said while the game was talking: nothing done", sk: "povedané, kým hovorila hra: nič som neurobil" },
  debug: { en: "Show the prediction", sk: "Ukáž predikciu" },
  debugHint: { en: "under the answer: what I heard, and what else it could be", sk: "pod odpoveďou: čo som počul a čo iné to mohlo byť" },
  prediction: { en: "Prediction", sk: "Predikcia" },
  none: { en: "Nothing was done.", sk: "Nič som neurobil." },
  // the debug row: what was heard, what came of it, what else it could have been
  heardNoise: { en: "only a noise: nothing done", sk: "iba hluk: nič som neurobil" },
  heardUnclear: { en: "not a sentence I know: nothing done", sk: "nie je to veta, ktorú poznám: nič som neurobil" },
  heardAsked: { en: "not sure: I ask", sk: "nie som si istý: pýtam sa" },
  heardElsewhere: { en: "for another voice mode: nothing done", sk: "patrí do iného hlasového režimu: nič som neurobil" },
  heardDone: { en: "done", sk: "urobené" },
  heardFailed: { en: "can't be done now", sk: "teraz sa to nedá" },
  heardNearest: { en: "nearest: {list}", sk: "najbližšie: {list}" },
  heardOthers: { en: "also possible: {list}", sk: "ďalšie možnosti: {list}" },
  heardHelp: {
    en: "The number is how far behind the first guess it was: under 1 hard to tell apart, over 5 clear. Fit {fit} (higher is better), noise {quiet} (higher is more like noise), {threads} threads.",
    sk: "Číslo hovorí, o koľko zaostala za prvou možnosťou: pod 1 sa ťažko rozlíšia, nad 5 je to jasné. Zhoda {fit} (viac je lepšie), hluk {quiet} (viac znamená skôr hluk), vlákna: {threads}.",
  },
};
// the debug view, for whoever tunes the voice: on or off in this browser
const DEBUG = "mse-voicekit.debug";
const NEAR = 6; // a guess this far behind the best isn't worth offering
const OFFERED_FOR = 20000; // ms the offer can be answered by voice
// an offered guess said back by its number, or none of them. No digits ("3"): they are so short
// that "krok tri", a guess said again, was surely "3", the third one. "dva" alone is mostly taken
// for a noise, "číslo dva" and "dvojka" never were: so the question is "Ktoré číslo?"
const PICKS = {
  sk: [["číslo jedna", "jednotka", "jedna", "jeden", "jedno", "prvá", "prvý", "prvé"], ["číslo dva", "dvojka", "dva", "dve", "druhá", "druhý", "druhé"], ["číslo tri", "trojka", "tri", "tretia", "tretí", "tretie"]],
  en: [["number one", "one", "first"], ["number two", "two", "second"], ["number three", "three", "third"]],
};
// "never mind" while a text is waited for; the first is the one shown
const NO_TEXT = { sk: ["zruš písanie", "nechaj tak"], en: ["cancel writing", "never mind"] };
const NONE = { sk: ["zruš", "nie", "ani jedna"], en: ["cancel", "no", "none"] };

const key = (player) => `mse-voicekit.on.${player}`;
// whether the microphone listens, per player: "off" or "always" (an older "hold" counts as on)
const modeKey = (player) => `mse-voicekit.mode.${player}`;
const modeOf = (player) => {
  try {
    const mode = localStorage.getItem(modeKey(player));
    return mode && mode !== "off" ? "always" : "off";
  } catch {
    return "off";
  }
};
// how the player speaks (profile.js)
const speechKey = (player) => `mse-voicekit.speech.${player}`;
const profileOf = (player) => {
  try {
    return readProfile(localStorage.getItem(speechKey(player)));
  } catch {
    return readProfile(null);
  }
};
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
  let resting = false; // "oddýchni si": only "počúvaj" is done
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
        else {
          localStorage.removeItem(key(id));
          localStorage.removeItem(modeKey(id));
        }
        choices.hidden = !box.checked;
        renew();
      });
      const choices = document.createElement("span");
      choices.style.cssText = "display:inline-flex;flex-wrap:wrap;gap:0.3rem 1rem";
      choices.hidden = !box.checked;
      choices.append(...Object.entries(CHOICES).map(([part, list]) => {
        const choice = document.createElement("label");
        const select = document.createElement("select");
        select.append(...list.map((one) => new Option(t(part + one[0].toUpperCase() + one.slice(1)), one)));
        select.value = profileOf(id)[part];
        select.addEventListener("change", () => {
          localStorage.setItem(speechKey(id), JSON.stringify({ ...profileOf(id), [part]: select.value }));
          if (id === codezoo.player()) useProfile();
        });
        choice.append(`${t(part)}: `, select);
        return choice;
      }));
      label.append(box, " ", name);
      const link = document.createElement("a");
      link.textContent = t("teach");
      link.target = "_blank";
      link.rel = "noopener";
      const address = new URL("./index.html", import.meta.url);
      address.searchParams.set("lang", codezoo.lang());
      address.hash = `person=${id}`;
      link.href = address.href;
      row.append(label, link, choices);
    },
  });
  codezoo.onPlayerRemoved((id) => {
    localStorage.removeItem(key(id));
    localStorage.removeItem(modeKey(id));
    localStorage.removeItem(speechKey(id));
    forgetPerson(id).catch(console.error);
  });

  // --- the microphone button in the top bar, beside the sounds, and its menu ---
  let mode = "off";
  const mic = Object.assign(document.createElement("button"), { type: "button", hidden: true });
  mic.className = "look-button sound-button";
  const micIcon = codezoo.icon("mic");
  const micBadge = codezoo.icon("rest");
  // as the sound button does: a picture for each setting that is on
  const micAnswers = codezoo.icon("megaphone");
  mic.append(micIcon, micBadge, micAnswers);
  codezoo.addToBar(mic);
  const panel = Object.assign(document.createElement("div"), { className: "voice-panel sound-panel" });
  panel.setAttribute("popover", "auto");
  panel.setAttribute("role", "dialog");
  // switches, as in the sound menu
  const el = (tag, className, text = "") => Object.assign(document.createElement(tag), { className, textContent: text });
  function makeSwitch(icon, press) {
    const toggle = el("button", "snd-toggle");
    toggle.type = "button";
    toggle.setAttribute("role", "switch");
    const name = el("span", "snd-toggle-name");
    const hint = el("span", "snd-toggle-hint");
    const text = el("span", "snd-toggle-text");
    text.append(name, hint);
    const picture = el("span", "snd-toggle-icon");
    picture.append(codezoo.icon(icon));
    toggle.append(picture, text, el("span", "snd-toggle-knob"));
    toggle.addEventListener("click", press);
    return { toggle, name, hint };
  }
  // on, the microphone keeps listening
  const { toggle, name: toggleName, hint: toggleHint } = makeSwitch("mic", () => choose(mode === "off" ? "always" : "off"));
  // on, the game also says what it did (an older CodeZoo has no such choice)
  const answers = makeSwitch("megaphone", () => {
    commands.answers.set(!commands.answers.aloud());
    show();
  });
  answers.toggle.hidden = !commands.answers;
  // the gallery of what can be said (CodeZoo's voice-gallery.js)
  const guide = el("button", "small");
  guide.type = "button";
  guide.addEventListener("click", () => {
    panel.hidePopover();
    commands.guide?.();
  });
  // the prediction: the small line under the answer, after each sound: the sentence heard, what
  // came of it (unless the answer says both already), and the next guesses with how far behind they were. To see whether a mistake is in the
  // sound or in the scoring; nothing of it is kept.
  let predicting = localStorage.getItem(DEBUG) === "on";
  const debug = makeSwitch("search", () => {
    predicting = !predicting;
    if (predicting) localStorage.setItem(DEBUG, "on");
    else localStorage.removeItem(DEBUG);
    show();
  });
  const heard = commands.stageNote ?? el("div", "");
  heard.classList.add("voice-heard");
  heard.hidden = true;
  // came: what came of it ("Noise", "Unclear", "Asked", "Elsewhere", "Done", "Failed")
  // told: the answer over it is „heard“: what was done
  function showHeard(got, came, { told = false } = {}) {
    console.debug("mse-voicekit heard", { came, ...got });
    if (!predicting || !got.top?.length) return;
    const guess = (one, i) => `„${one.text}“${i ? ` (${one.behind.toFixed(1)})` : ""}`;
    const ignored = came === "Noise" || came === "Unclear";
    const took = `${(got.ms / 1000).toFixed(1)} s`;
    const others = got.top.slice(ignored ? 0 : 1).map((one, i) => guess(one, ignored ? i : i + 1)).join(", ");
    heard.replaceChildren(
      `${t("prediction")}: `,
      ...(told ? [took] : [...(ignored ? [] : [el("strong", "", guess(got.top[0], 0)), " → "]), t(`heard${came}`), ` · ${took}`]),
      ...(others ? [` · ${t(ignored ? "heardNearest" : "heardOthers", { list: others })}`] : []),
    );
    heard.title = `${heard.textContent}\n${t("heardHelp", { fit: got.fit.toFixed(1), quiet: got.quiet.toFixed(1), threads: got.threads ?? "?" })}`;
    heard.hidden = false;
  }
  panel.append(toggle, answers.toggle, debug.toggle, guide);
  document.body.append(panel);
  mic.popoverTargetElement = panel;
  panel.addEventListener("toggle", (event) => mic.classList.toggle("menu-open", event.newState === "open"));
  panel.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") return;
    show();
    const box = mic.getBoundingClientRect();
    panel.style.top = `${box.bottom + 6}px`;
    panel.style.left = `${box.left}px`;
    requestAnimationFrame(() => {
      panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8))}px`;
    });
  });


  // What the microphone is doing, in the command bar, always in sight: a child who isn't
  // understood sees whether it was heard at all. A tap takes a break from listening, or ends it.
  const SIGNS = { listen: "👂", hear: "🗣️", think: "💭", missed: "❓", long: "❓", over: "❓", rest: "💤" };
  const MISSED_FOR = 4000; // ms "say it again" stays
  let speaking = false;
  let missed = null; // "missed", "long" or "over", for a moment
  let missedTimer = 0;
  const sign = el("button", "pane-switch voice-sign");
  sign.type = "button";
  sign.hidden = true;
  sign.addEventListener("click", () => rest(!resting));
  commands.tools.append(sign);
  function showSign() {
    const state = resting ? "rest" : speaking ? "hear" : queue.busy ? "think" : missed || "listen";
    sign.hidden = !listener.on;
    sign.dataset.state = state;
    sign.textContent = `${SIGNS[state]} ${t(`state${state[0].toUpperCase()}${state.slice(1)}`)}`;
    // a break ends by voice only with sentences: without them there is none, or a child who
    // can't press the button couldn't come back
    sign.disabled = !canRest();
    sign.title = canRest() ? t(resting ? "endBreak" : "takeBreak") : "";
    sign.setAttribute("aria-label", sign.title || t("voice"));
    mic.style.outline = listener.on && speaking && !resting ? "3px solid #2e9d4a" : "";
  }
  function miss(why) {
    if (resting) return;
    missed = why;
    clearTimeout(missedTimer);
    missedTimer = setTimeout(() => {
      missed = null;
      showSign();
    }, MISSED_FOR);
    showSign();
  }
  const canRest = () => Boolean(sentences?.loaded && listener.on);
  function rest(on) {
    if (on && !canRest()) return false;
    resting = on;
    offered = null;
    missed = null;
    show();
    return true;
  }
  commands.breaks?.({ can: canRest, resting: () => resting, set: rest });
  // tapped, not said: the answer says how to come back
  sign.addEventListener("click", () => commands.tell({ ok: true, text: resting ? t("restHint", { word: wakeWord() }) : t("listeningSentences") }));
  const wakeWord = () => commands.wordFor?.("wake") ?? "";

  // a whole sentence: the allowed one that fits best, said as its commands
  // CodeZoo's voice modes: the sentence is chosen among every mode's, so that what was said wins
  // (among a mode's few sentences one always fits, wrongly: "pridaj krok" in the menu was
  // "hráč"), but only one for the mode now is done. One for another mode is shown where it
  // belongs ("To je pre Menu. Povedz „mode menu“."): talk in the room can't change what isn't lit.
  // the close guesses offered, to tap or say back by number ("dva"): {choices, until}
  let offered = null;
  async function pick(choice) {
    offered = null;
    const answer = await commands.saySentence(choice.ids);
    if (answer) commands.tell({ ok: answer.ok, text: t("heard", { text: choice.text, answer: answer.text }), quiet: true });
  }
  function offer(got, handsFree) {
    const choices = (got.top || []).filter((one) => one.behind <= NEAR).map((one) => ({ text: one.text, ids: JSON.parse(one.meaning) }));
    if (!commands.offer || !choices.length) return commands.tell({ ok: false, text: t("sure", { text: got.text }), quiet: handsFree });
    offered = { choices, until: performance.now() + OFFERED_FOR };
    commands.offer(choices, { onPick: (i) => pick(choices[i]), onDrop: () => (offered = null) });
  }

  const langNow = () => (codezoo.lang() === "sk" ? "sk" : "en");
  commands.dictates?.(() => (sentences?.loaded && listener.on ? NO_TEXT[langNow()][0] : null));
  // "zmeň text" was said: what comes now is the text, whatever it is
  async function writeText(sound) {
    const mine = sentences;
    const got = await mine.dictate(profileOf(codezoo.player()).pace === "normal" ? sound : closeGaps(sound), { cancel: NO_TEXT[langNow()] });
    if (mine !== sentences || !commands.writing()) return; // typed meanwhile
    showHeard({ ...got, top: [{ text: got.text, behind: 0 }] }, got.heard === "noise" ? "Noise" : "Done", { told: got.heard === "speech" });
    if (got.heard === "noise") return miss("missed");
    const answer = await commands.write(got.heard === "cancel" ? null : got.text);
    if (answer && got.heard === "speech") commands.tell({ ok: answer.ok, text: t("heard", { text: got.text, answer: answer.text }), quiet: true });
  }

  async function understandSentence(sound, handsFree, over) {
    if (commands.writing?.() && !resting && !over) return writeText(sound);
    const mine = sentences;
    const every = commands.sentences({ all: true });
    const mode = commands.mode?.();
    const modesOf = new Map(every.map(({ ids, modes }) => [JSON.stringify(ids), modes]));
    // while guesses are offered: also their numbers and "zruš"; a guess said again is that guess,
    // and any other sentence is new (the offer doesn't trap a child who goes on)
    if (offered && performance.now() > offered.until) offered = null;
    const profile = profileOf(codezoo.player());
    const sure = (risk) => sureOf(profile, risk);
    const now = offered;
    const answers = [];
    if (now) {
      const lang = codezoo.lang() === "sk" ? "sk" : "en";
      now.choices.forEach((one, i) => {
        for (const text of [one.text, ...PICKS[lang][i]]) answers.push({ text, meaning: `pick:${i}` });
      });
      for (const text of NONE[lang]) answers.push({ text, meaning: "none" });
    }
    // another way of saying a guess ("krok tri" for "krok 3") is that guess too
    const meaningOf = (ids) => {
      const i = now ? now.choices.findIndex((one) => JSON.stringify(one.ids) === JSON.stringify(ids)) : -1;
      return i < 0 ? JSON.stringify(ids) : `pick:${i}`;
    };
    const taken = new Set(answers.map(({ text }) => text));
    const list = [...answers, ...every.filter(({ text }) => !taken.has(text)).map(({ text, ids }) => ({ text, meaning: meaningOf(ids), easy: ids[0] === "mode" }))];
    const got = await mine.choose(profile.pace === "normal" ? sound : closeGaps(sound), list);
    if (mine !== sentences) return;
    if (got.heard === "noise") return showHeard(got, "Noise"); // nobody spoke: nothing happens, an offer stays
    // taking a break: only "počúvaj" counts, whatever else is said in the room
    if (resting) {
      const wake = got.heard === "sentence" && got.meaning === JSON.stringify(["wake"]) && got.margin >= sure("normal");
      showHeard(got, wake ? "Done" : "Rest");
      if (wake) await commands.saySentence(["wake"]);
      return;
    }
    // said while the game was talking: it may be the game's own voice, so only "stoj" is done,
    // when it is clear and the game didn't just say it itself
    if (over) {
      const stop = got.heard === "sentence" && got.meaning === JSON.stringify(["stop"]) && got.margin >= sure("normal");
      const echo = (commands.saying?.() || "").toLowerCase().includes(got.text.toLowerCase());
      showHeard(got, stop && !echo ? "Done" : "Over");
      if (stop && !echo) await commands.hush?.();
      else if (!echo) miss("over");
      return;
    }
    if (got.heard === "unclear") {
      showHeard(got, "Unclear");
      miss("missed");
      if (!now) commands.tell({ ok: false, text: t("again"), quiet: handsFree });
      return;
    }
    // an answer to the offer
    if (got.meaning === "none" || got.meaning.startsWith("pick:")) {
      if (got.margin < UNSURE) {
        miss("missed");
        return showHeard(got, "Unclear");
      }
      showHeard(got, "Done", { told: got.meaning !== "none" });
      if (got.meaning !== "none") return pick(now.choices[Number(got.meaning.slice(5))]);
      offered = null;
      return commands.tell({ ok: true, text: t("none") });
    }
    offered = null;
    const ids = JSON.parse(got.meaning);
    const elsewhere = mode && !(modesOf.get(got.meaning) || [mode]).includes(mode);
    if (got.margin < sure(commands.risk?.(ids))) {
      showHeard(got, "Asked");
      offer(got, handsFree);
    } else if (elsewhere && commands.elsewhere) {
      showHeard(got, "Elsewhere");
      commands.elsewhere(ids, { quiet: handsFree });
    } else {
      const answer = await commands.saySentence(ids);
      showHeard(got, answer?.ok ? "Done" : "Failed", { told: Boolean(answer) });
      if (answer) commands.tell({ ok: answer.ok, text: t("heard", { text: got.text, answer: answer.text }), quiet: true });
    }
  }

  // one sound at a time (queue.js); what is said meanwhile waits. over: said while the game was
  // talking, noted when it was heard
  async function understand({ sound, handsFree, over }) {
    if (!loaded()) return;
    missed = null; // what was missed before is over
    showSign();
    const mine = voice;
    try {
      if (sentences?.loaded) return await understandSentence(sound, handsFree, over);
      const got = await mine.understand(sound, { only: commands.allowed() });
      if (mine !== voice) return; // another player meanwhile
      if (over) {
        // as with sentences: only "stop" gets through the game's own voice
        const echo = (commands.saying?.() || "").toLowerCase().includes((mine.words[got.id] || "").toLowerCase());
        if (got.status === "match" && got.id === "stop" && !echo) await commands.hush?.();
        else if (got.status !== "silent" && got.status !== "none" && !echo) miss("over");
        return;
      }
      // "later": a word that doesn't fit now; CodeZoo says why, or takes it as a new command
      if (got.status === "match" || got.status === "later") await commands.say([got.id]);
      else if (got.status === "unsure") commands.tell({ ok: false, text: t("which", { a: mine.words[got.id], b: mine.words[got.next] }) });
      // hands-free hears every noise: it says so in writing only
      else if (got.status === "none" || !handsFree) commands.tell({ ok: false, text: t(mine.known().length ? "again" : "untaught"), quiet: handsFree });
    } catch (error) {
      console.error(error);
      commands.tell({ ok: false, text: t("failed", { error: error.message }) });
    }
  }
  const queue = createQueue({ work: understand, lost: () => miss("missed") });
  // what went wrong with the microphone: told under the switch, which it turned off
  let trouble = "";
  const problem = (error) => {
    trouble = error === "gone" ? t("gone") : t("mic", { error: error.message });
    commands.tell({ ok: false, text: trouble });
  };

  const listener = createListener({
    heard(sound) {
      queue.push({ sound, handsFree: true, over: saidOver(commands.quietFor(), sound.length / RATE) }).then(showSign);
      showSign();
    },
    tooLong(seconds) {
      if (!saidOver(commands.quietFor(), seconds)) miss("long"); // not the game reading aloud
    },
    changed({ on, speaking: now, problem: wrong }) {
      speaking = on && now;
      showSign();
      if (wrong) {
        problem(wrong);
        choose("off", { keep: true });
      } else if (on && !now && !commands.tools.dataset.told) {
        commands.tools.dataset.told = "yes";
        commands.tell({ ok: true, text: t(sentences ? "listeningSentences" : "listening") });
      }
    },
  });

  function show() {
    mic.hidden = !voice;
    mic.classList.toggle("is-off", mode === "off"); // crossed out, as the sound button
    micBadge.hidden = mode === "off" || !resting;
    const aloud = Boolean(commands.answers?.aloud());
    // with the microphone off there are no answers
    micAnswers.hidden = !aloud || mode === "off";
    const state = `${t("voice")}: ${trouble || t(mode === "off" ? "off" : resting ? "stateRest" : "alwaysName")}`;
    const label = micAnswers.hidden ? state : `${state} · ${t("answers")}`;
    mic.title = label;
    mic.setAttribute("aria-label", label);
    mic.setAttribute("aria-pressed", String(mode !== "off"));
    panel.setAttribute("aria-label", t("voice"));
    toggle.setAttribute("aria-checked", String(mode !== "off"));
    toggleName.textContent = t("voice");
    toggleHint.textContent = trouble || (mode !== "off" && resting ? t("restHint", { word: wakeWord() }) : t(mode === "off" ? "offHint" : "alwaysHint"));
    toggleHint.style.color = trouble ? "var(--err)" : "";
    answers.toggle.setAttribute("aria-checked", String(aloud));
    answers.name.textContent = t("answers");
    answers.hint.textContent = t(aloud ? "answersOn" : "answersOff");
    // the voice gallery's picture: the block gallery's book with a microphone on it
    const book = Object.assign(document.createElement("span"), { className: "voice-book", textContent: "📖" });
    book.setAttribute("aria-hidden", "true");
    book.append(Object.assign(document.createElement("span"), { className: "voice-book-mic", textContent: "🎤" }));
    guide.replaceChildren(book, ` ${t("guide")}`);
    guide.hidden = !commands.guide;
    debug.toggle.setAttribute("aria-checked", String(predicting));
    debug.name.textContent = t("debug");
    debug.hint.textContent = t("debugHint");
    debug.toggle.hidden = !sentences;
    // there from the start, empty: the first prediction moves nothing
    heard.hidden = !predicting || !sentences || mode === "off";
    if (!heard.textContent) heard.textContent = `${t("prediction")}: –`;
    showSign();
  }
  // the player's way of speaking, also while the microphone is on (it starts again with it)
  function useProfile() {
    listener.limits = limitsOf(profileOf(codezoo.player()), { sentences: Boolean(sentences) });
    if (listener.on) listener.start().catch(console.error);
  }
  const progress = (got, total) => commands.tell({ ok: true, text: t("loading", { got: Math.round(got / 1e6), total: Math.round(total / 1e6) }) });

  // the model, once: the sentences' when they are on the computer, else the words'
  async function load() {
    if (loaded()) return true;
    const mine = voice;
    try {
      if (sentences) {
        await sentences.load(progress);
        commands.tell({ ok: true, text: t("sentences") });
        return true;
      }
      await mine.open();
      if (!mine.known().length) {
        commands.tell({ ok: false, text: t("untaught") });
        return false;
      }
      await mine.load("auto", progress);
      return true;
    } catch (error) {
      if (mine === voice) commands.tell({ ok: false, text: /^404 /.test(error.message) ? t("missing") : t("failed", { error: error.message }) });
      return false;
    }
  }

  // off, or keep listening; kept for the player (keep: only for now)
  async function choose(next, { keep = false } = {}) {
    mode = next;
    resting = false;
    if (next === "off") queue.clear();
    if (!keep) trouble = ""; // the person tries again
    if (!keep) localStorage.setItem(modeKey(codezoo.player()), next);
    if (next !== "always" && listener.on) listener.stop();
    commands.show(Boolean(voice) && next !== "off");
    if (next === "off") heard.hidden = true;
    show();
    if (next === "off" || !(await load()) || mode !== next) return show();
    if (next === "always" && !listener.on) {
      delete commands.tools.dataset.told;
      useProfile();
      await listener.start();
    }
    show();
  }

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
      queue.clear();
      const whole = on ? createSentences({ language: list.language }) : null;
      sentences = whole && (await whole.available()) ? whole : null;
      await voice?.open();
      await choose(on ? modeOf(player) : "off", { keep: true });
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
