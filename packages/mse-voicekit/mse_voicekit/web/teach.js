// The page for teaching words and testing them. What it knows about voices is in voice.js.
import { TIMES } from "./compare.js";
import { createListener } from "./listen.js";
import { pushToTalk } from "./sound.js";
import { pageLang, t } from "./texts.js";
import { createVoice } from "./voice.js";

const $ = (id) => document.getElementById(id);
const PEOPLE = 3; // at one device
// an app's own player ("#person=…"): only their words, no choice of people
const PLAYER = /^#person=([\w-]{1,80})$/.exec(location.hash)?.[1] ?? null;
const ROUNDS = 2; // how often each word is asked in the test
const RESULT = { match: ["✓", "right"], wrong: ["✗", "wrong"], unsure: ["?", "not sure"], none: ["–", "not understood"] };

let lists = []; // words.json: [{language, commands}]
let voice = null;
const state = { testing: false, list: [], at: 0, rows: [], busy: false, loading: false };
const wanted = new Set(); // ready-made words a person chose to teach in their own voice

const note = (text, name = "") => {
  $("heard").textContent = text;
  $("heard").className = name;
};

// --- the test under way, kept in this browser so that a reload loses nothing ------------------------
// (which words were asked and how they were understood; no sounds)
const testKey = () => `mse-voicekit.test.${$("language").value}.${$("person").value}`;
const saveTest = () => {
  try {
    localStorage.setItem(testKey(), JSON.stringify({ testing: state.testing, list: state.list, at: state.at, rows: state.rows }));
  } catch {
    // storage blocked: the test lives as long as the page
  }
};
function openTest() {
  let kept = null;
  try {
    kept = JSON.parse(localStorage.getItem(testKey()));
  } catch {
    // none, or not readable
  }
  const fits = voice.taught() && kept?.list?.every((id) => voice.ids.includes(id));
  Object.assign(state, fits ? kept : { testing: false, list: [], at: 0, rows: [] });
}

async function open() {
  const { language, commands } = lists.find((list) => list.language === $("language").value);
  const old = voice;
  voice = createVoice({ language, commands, person: $("person").value });
  await voice.open();
  wanted.clear();
  openTest();
  closeEdit();
  $("only-row").hidden = new Set(voice.ids.map(voice.group)).size < 2;
  if (old?.device) {
    old.close();
    await load();
  }
  show();
}

// --- what to say next -------------------------------------------------------------------------------
// teaching goes round the words, not three times the same: people say a word differently later.
// A ready-made word only when the person chose to teach it, or has started to.
const toLearn = (id) => voice.times(id) < TIMES && (!voice.isReady(id) || wanted.has(id) || voice.times(id) > 0);
function toTeach() {
  return voice.ids.reduce((best, id) => (toLearn(id) && (best === null || voice.times(id) < voice.times(best)) ? id : best), null);
}
const next = () => (state.testing ? state.list[state.at] ?? null : toTeach());

function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function startTest() {
  Object.assign(state, { testing: true, list: Array.from({ length: ROUNDS }, () => shuffled(voice.ids)).flat(), at: 0, rows: [] });
  saveTest();
  note("");
  show();
}
// teaching again: the old results no longer say how well the words are understood
function stopTest() {
  Object.assign(state, { testing: false, list: [], at: 0, rows: [] });
  saveTest();
}

// --- one sound --------------------------------------------------------------------------------------
async function one(sound) {
  const id = next();
  if (id === null || state.busy || !voice.device) return;
  state.busy = true;
  buttons();
  const word = voice.words[id];
  const silent = [t("I heard nothing. Say it once more, a little louder."), "unsure"];
  let line;
  try {
    if (state.testing) {
      const only = $("only").checked ? voice.ids.filter((other) => voice.group(other) === voice.group(id)) : null;
      const got = await voice.understand(sound, { only });
      if (got.status === "silent") line = silent;
      else {
        const result = got.status === "later" || (got.status === "match" && got.id !== id) ? "wrong" : got.status;
        state.rows.push({ said: word, got: voice.words[got.id], next: voice.words[got.next] ?? "", result, far: got.far, clear: got.clear, ms: got.ms });
        state.at++;
        saveTest();
        line = [`${word}: ${RESULT[result][0]} ${t(RESULT[result][1])}`, result];
      }
    } else if (await voice.teach(id, sound)) {
      if (voice.times(id) >= TIMES) wanted.delete(id);
      line = [t("{word}: kept ({n} of {all})", { word, n: voice.times(id), all: TIMES }), "match"];
    } else line = silent;
  } catch (error) {
    console.error(error);
    line = [t("That didn't work, try it again: {error}", { error: error.message }), "wrong"];
  }
  state.busy = false;
  show();
  note(...line);
}

const problem = (error) => note(error === "gone" ? t("The microphone went away.") : t("The microphone can't be used: {error}", { error: error.message }), "wrong");

const listener = createListener({
  heard: one, // a word said while the last one is still being looked at is let go
  changed({ on, speaking, problem: wrong }) {
    $("mic").hidden = !on;
    $("mic").classList.toggle("speaking", speaking);
    $("mic-text").textContent = speaking ? t("I hear you…") : t("The microphone is on. Just say the word.");
    buttons();
    if (wrong) problem(wrong);
  },
});

// --- the page ---------------------------------------------------------------------------------------
function buttons() {
  const ready = Boolean(voice?.device) && !state.busy && !state.loading;
  if (!$("talk").classList.contains("on")) $("talk").disabled = !ready || next() === null || listener.on;
  $("listen").disabled = !voice?.device && !listener.on;
  $("listen").textContent = listener.on ? t("Stop listening") : t("Keep listening (hands-free)");
  $("listen").setAttribute("aria-pressed", String(listener.on));
  $("back").disabled = state.busy || state.testing || !voice?.last();
  $("test").disabled = state.busy || !voice?.taught();
  $("test").textContent = state.testing ? t("Start the test again") : t("Test the words");
  for (const id of ["load", "language", "person", "device", "forget"]) $(id).disabled = state.busy || state.loading;
}
function understood(row) {
  if (row.result === "unsure") return t("{a} or {b}?", { a: row.got, b: row.next });
  if (row.result === "none") return t("none (nearest: {word})", { word: row.got });
  return row.got;
}
function cells(...values) {
  const row = document.createElement("tr");
  for (const [value, name] of values) {
    const cell = document.createElement("td");
    cell.textContent = value;
    if (name) cell.className = name;
    row.append(cell);
  }
  return row;
}
function totals() {
  if (!state.rows.length) return t("Nothing said yet.");
  const count = (result) => state.rows.filter((row) => row.result === result).length;
  const times = state.rows.map((row) => row.ms).sort((a, b) => a - b);
  return t("{right} of {all} right, {wrong} wrong, {unsure} not sure, {none} not understood. Usual time {time} s.", {
    right: count("match"), all: state.rows.length, wrong: count("wrong"), unsure: count("unsure"), none: count("none"),
    time: (times[times.length >> 1] / 1000).toFixed(2),
  });
}
function button(text, press) {
  const made = document.createElement("button");
  made.type = "button";
  made.append(text);
  made.addEventListener("click", press);
  return made;
}
function advice() {
  const { mixed, doubtful } = voice.advice();
  const lines = [];
  if (mixed.length) {
    const pairs = mixed.map(([a, b]) => `${voice.words[a]} / ${voice.words[b]}`).join(", ");
    const line = document.createElement("p");
    line.textContent = t("These sound much alike and may be mixed up: {pairs}. Another word for one of them may help.", { pairs });
    lines.push(line);
  }
  for (const { id, index } of doubtful) {
    const line = document.createElement("p");
    const again = button(t("Say it once more"), async () => {
      await voice.drop(id, index);
      stopTest();
      note("");
      show();
    });
    line.append(t("One recording of “{word}” is unlike the others. It may be cut off, or something else was heard.", { word: voice.words[id] }), " ", again);
    lines.push(line);
  }
  $("advice").replaceChildren(...lines);
}
function show() {
  const id = next();
  const left = voice.ids.reduce((sum, word) => sum + (toLearn(word) ? TIMES - voice.times(word) : 0), 0);
  const anyReady = voice.ids.some(voice.isReady);
  if (state.testing) {
    $("count").textContent = id === null ? "" : t("Test, say ({n} of {all}):", { n: state.at + 1, all: state.list.length });
    $("say").textContent = id === null ? t("All done. Thank you!") : voice.words[id];
  } else {
    $("count").textContent = id === null ? "" : t("Teach, say ({n} to go):", { n: left });
    $("say").textContent = id === null ? (anyReady ? t("Every word is ready. Test them!") : t("Every word is taught. Now test them!")) : voice.words[id];
  }
  $("words").replaceChildren(
    ...voice.ids.map((word) => {
      const n = Math.min(TIMES, voice.times(word));
      const ready = voice.isReady(word) && !n && !wanted.has(word);
      const dots = document.createElement("span");
      dots.className = ready ? "dots ready" : "dots";
      dots.textContent = ready ? "✓" : "●".repeat(n) + "○".repeat(TIMES - n);
      const made = button(voice.words[word], () => openEdit(word));
      made.append(dots);
      made.classList.toggle("now", word === id);
      const label = ready ? t("{word}, ready-made", { word: voice.words[word] }) : t("{word}, said {n} of {all} times", { word: voice.words[word], n, all: TIMES });
      made.setAttribute("aria-label", label);
      return made;
    }),
  );
  advice();
  $("rows").replaceChildren(
    ...state.rows.map((row) => {
      const next_ = Number.isFinite(row.clear) && row.next ? `${row.next} ×${row.clear.toFixed(2)}` : "";
      return cells([row.said], [understood(row)], [`${RESULT[row.result][0]} ${t(RESULT[row.result][1])}`, row.result], [row.far.toFixed(2), "num"], [next_, "num"], [`${(row.ms / 1000).toFixed(2)} s`, "num"]);
    }).reverse(),
  );
  $("totals").textContent = totals();
  buttons();
}

// --- one word: another word for it, or teach it again ----------------------------------------------
let editing = null;
function openEdit(id) {
  editing = id;
  $("edit-label").textContent = t("The word for “{word}”", { word: voice.start[id] });
  $("edit-word").value = voice.words[id];
  // back to the word it started with, understood without teaching
  $("edit-ready").hidden = !voice.hasReady(id) || (voice.isReady(id) && !wanted.has(id));
  $("edit").hidden = false;
  $("edit-word").focus();
}
function closeEdit() {
  editing = null;
  $("edit").hidden = true;
}
$("edit-close").addEventListener("click", closeEdit);
$("edit-ready").addEventListener("click", async () => {
  if (editing === null || state.busy) return;
  await voice.change(editing, "");
  wanted.delete(editing);
  stopTest();
  closeEdit();
  note("");
  show();
});
$("edit").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (editing === null || state.busy) return;
  await voice.change(editing, $("edit-word").value.trim());
  wanted.add(editing);
  stopTest();
  closeEdit();
  note("");
  show();
});

// --- the rest ----------------------------------------------------------------------------------------
async function load() {
  state.loading = true;
  buttons();
  try {
    const wanted = $("device").value;
    const got = await voice.load(wanted, (bytes, total) => {
      $("status").textContent = t("Loading the model: {got} of {total} MB", { got: Math.round(bytes / 1e6), total: Math.round(total / 1e6) });
    });
    if (got.problem) console.warn("The smaller model didn't work, the bigger one is used:", got.problem);
    $("status").textContent =
      got.device === "webgpu" ? t("Ready on the graphics card.")
      : wanted === "auto" ? t("Ready on the processor. This device has no graphics card the model can use, so it is slower.")
      : t("Ready on the processor.");
  } catch (error) {
    $("status").textContent = /^404 /.test(error.message)
      ? t("The model isn't on this computer yet. A grown-up gets it with the command mse-voicekit download.")
      : t("The model could not be loaded: {error}", { error: error.message });
  }
  state.loading = false;
  buttons();
}
$("load").addEventListener("click", load);
$("device").addEventListener("change", () => voice.device && load());
$("listen").addEventListener("click", () => (listener.on ? listener.stop() : listener.start()));
$("test").addEventListener("click", startTest);
$("back").addEventListener("click", async () => {
  const id = await voice.takeBack();
  show();
  note(t("{word}: taken back", { word: voice.words[id] }));
});
$("forget").addEventListener("click", async () => {
  if (!window.confirm(t("Forget all the taught words of this person in this language? This can't be undone."))) return;
  await voice.forget();
  stopTest();
  localStorage.removeItem(testKey());
  closeEdit();
  show();
  note(t("Forgotten."));
});
for (const id of ["language", "person"]) $(id).addEventListener("change", () => { note(""); open(); });
$("copy").addEventListener("click", async () => {
  const lines = state.rows.map((r) => [$("language").value, r.said, r.got, r.next, r.result, r.far.toFixed(2), Number(r.clear)?.toFixed(2), Math.round(r.ms)].join("\t"));
  await navigator.clipboard.writeText([totals(), "words\tsaid\tnearest\tnext\tresult\tdistance\tnext is farther\tms", ...lines].join("\n"));
  $("copy").textContent = t("Copied");
  setTimeout(() => ($("copy").textContent = t("Copy the results")), 1500);
});
pushToTalk($("talk"), {
  heard: one,
  changed(now) {
    if (now instanceof Error) return problem(now);
    if (now === "ready") return note(t("The microphone is on. Hold the button and speak."));
    $("talk").classList.toggle("on", now === "on");
    $("talk").textContent = now === "on" ? t("Listening… let go when done") : t("Hold and speak");
  },
});

document.documentElement.lang = pageLang;
document.title = t("Teach your words");
for (const node of document.querySelectorAll("[data-t]")) node.textContent = t(node.textContent);
lists = await (await fetch("words.json")).json();
const names = new Intl.DisplayNames([pageLang], { type: "language" });
$("language").append(...lists.map(({ language }) => new Option(names.of(language), language)));
if (lists.some(({ language }) => language === pageLang)) $("language").value = pageLang;
if (PLAYER) {
  $("person").append(new Option(PLAYER, PLAYER));
  $("person").closest("label").hidden = true;
} else $("person").append(...Array.from({ length: PEOPLE }, (_, i) => new Option(t("Person {n}", { n: i + 1 }), String(i + 1))));
await open();
