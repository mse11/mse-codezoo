// The second trial page: teach 25 words by saying each three times, then say them again and
// count how often the right one is understood (teach.js).
import { $, WORDS, cells, codezooVoice, copyButton, createEngine, decode, padded, pushToTalk, totalsText } from "./shared.js";
import { createListener } from "./listen.js";
import { OWN_WORDS, TIMES, makeBook, speech, understand } from "./teach.js";

const ROUNDS = 2; // how often each word is asked in the test

const state = { words: {}, examples: {}, order: [], testing: false, list: [], at: 0, rows: [], busy: false, book: null };
const engine = createEngine((text) => ($("status").textContent = text));
const note = (text, name = "") => {
  $("heard").textContent = text;
  $("heard").className = name;
};

// --- keeping the words: in this browser, per person and language --------------------------------
const keyNow = () => `${$("lang").value}:${$("who").value}`;
function storage(mode, work) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("codezoo-voice-trial", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("words");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const deal = open.result.transaction("words", mode);
      const job = work(deal.objectStore("words"));
      deal.oncomplete = () => { open.result.close(); resolve(job.result); };
      deal.onerror = deal.onabort = () => reject(deal.error);
    };
  });
}
const save = () => storage("readwrite", (store) => store.put({ words: state.words, examples: state.examples, order: state.order }, keyNow()));
// the test under way and its results, so a reload in the middle loses nothing
const testKey = () => `${keyNow()}:test`;
const saveTest = () => storage("readwrite", (store) => store.put({ testing: state.testing, list: state.list, at: state.at, rows: state.rows }, testKey()));
async function open() {
  const lang = $("lang").value;
  const kept = await storage("readonly", (store) => store.get(keyNow())).catch(() => null);
  state.words = { ...OWN_WORDS[lang], ...kept?.words };
  state.examples = kept?.examples || {};
  state.order = kept?.order || []; // word ids as they were recorded, for taking one back
  const test = await storage("readonly", (store) => store.get(testKey())).catch(() => null);
  state.testing = test?.testing || false;
  state.list = test?.list || [];
  state.at = test?.at || 0;
  state.rows = test?.rows || [];
  state.book = makeBook(state.examples);
  closeEdit();
  show();
}

// --- what to say next ---------------------------------------------------------------------------
// numbers come first in an object's keys; the words are asked in the list's own order
const ids = () => Object.keys(OWN_WORDS.en).sort((a, b) => Number(/^\d/.test(a)) - Number(/^\d/.test(b)));
const times = (id) => state.examples[id]?.length || 0;
// teaching goes round the words, not three times the same: people say a word differently later
const toTeach = () => ids().reduce((best, id) => (times(id) < TIMES && (best === null || times(id) < times(best)) ? id : best), null);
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
  state.testing = true;
  state.list = Array.from({ length: ROUNDS }, () => shuffled(ids())).flat();
  state.at = 0;
  state.rows = [];
  saveTest().catch(console.error);
  note("");
  show();
}

// --- hands-free: the microphone stays on until it is switched off --------------------------------
const listener = createListener({
  // a word said while the last one is still being looked at, or with nothing to say, is let go
  heard: (sound) => {
    if (!state.busy && engine.running && next() !== null) one(() => sound, "you, hands-free");
  },
  changed: ({ on, speaking, error }) => {
    $("mic").hidden = !on;
    $("mic").classList.toggle("speaking", speaking);
    $("mic-text").textContent = speaking ? "I hear you…" : "The microphone is on. Just say the word.";
    buttons();
    if (error) note(error, "wrong");
  },
});

// --- one sound ------------------------------------------------------------------------------------
// a recording, or sound that is 16 kHz already (hands-free)
const sound16k = (sound) => (sound instanceof Float32Array ? sound : decode(sound));
async function one(getSound, who) {
  const id = next();
  if (id === null) return false;
  state.busy = true;
  buttons();
  let line = ["", ""];
  let good = true;
  try {
    const said = speech(await sound16k(await getSound()));
    if (!said) {
      line = ["I heard nothing. Say it once more, a little louder.", "unsure"];
      good = false;
    } else {
      const { ms, frames, size, data } = await engine.ask({ type: "features", audio: padded(said, 0.2) });
      const features = { frames, size, data };
      if (state.testing) {
        const got = understand(state.book, features);
        const result = got.status === "match" ? (got.id === id ? "match" : "wrong") : got.status;
        state.rows.push({ id, said: state.words[id], got: state.words[got.id], next: state.words[got.next], result, far: got.far, clear: got.clear, ms, who });
        state.at++;
        saveTest().catch(console.error);
        line = [`${state.words[id]}: ${WORDS[result]}`, result];
      } else {
        (state.examples[id] ??= []).push(features);
        state.order.push(id);
        await save();
        line = [`${state.words[id]}: kept (${times(id)} of ${TIMES})`, "match"];
        if (toTeach() === null) state.book = makeBook(state.examples);
      }
    }
  } catch (error) {
    console.error(error);
    line = [`That didn't work, try it again: ${error.message}`, "wrong"];
    good = false;
  }
  state.busy = false;
  show();
  note(...line);
  return good;
}

// --- the page ---------------------------------------------------------------------------------------
function buttons() {
  const ready = Boolean(engine.running) && !state.busy;
  const taught = toTeach() === null;
  if (!$("talk").classList.contains("on")) $("talk").disabled = !ready || next() === null || listener.on;
  $("listen").disabled = !engine.running && !listener.on;
  $("listen").textContent = listener.on ? "Stop listening" : "Keep listening (hands-free)";
  $("listen").setAttribute("aria-pressed", String(listener.on));
  $("robot").disabled = !ready || $("who").value !== "codezoo" || listener.on;
  $("robot").title = $("who").value === "codezoo" ? "" : "Choose “CodeZoo's voice” under “Whose words” first";
  $("back").disabled = state.busy || state.testing || !state.order.length;
  $("test").disabled = state.busy || !taught;
  $("test").textContent = state.testing ? "Start the test again" : "Test the words";
  for (const id of ["load", "lang", "who", "device", "forget"]) $(id).disabled = state.busy;
}
function understood(row) {
  if (row.result === "unsure") return `${row.got} or ${row.next}?`;
  if (row.result === "none") return `none (nearest: ${row.got})`;
  return row.got;
}
function show() {
  const id = next();
  const left = ids().reduce((sum, word) => sum + Math.max(0, TIMES - times(word)), 0);
  if (state.testing) {
    $("count").textContent = id === null ? "" : `Test, say (${state.at + 1} of ${state.list.length}):`;
    $("say").textContent = id === null ? "All done. Thank you!" : state.words[id];
  } else {
    $("count").textContent = id === null ? "" : `Teach, say (${left} to go):`;
    $("say").textContent = id === null ? "Every word is taught. Now test them!" : state.words[id];
  }
  $("words").replaceChildren(
    ...ids().map((word) => {
      const button = document.createElement("button");
      button.type = "button";
      button.disabled = state.busy;
      button.classList.toggle("now", word === id);
      const dots = document.createElement("span");
      dots.className = "dots";
      dots.textContent = "●".repeat(Math.min(TIMES, times(word))) + "○".repeat(Math.max(0, TIMES - times(word)));
      button.setAttribute("aria-label", `${state.words[word]}, said ${times(word)} of ${TIMES} times`);
      button.append(state.words[word], dots);
      button.addEventListener("click", () => openEdit(word));
      return button;
    }),
  );
  const mixed = toTeach() === null ? state.book?.mixed || [] : [];
  $("mixed").textContent = mixed.length
    ? `These sound much alike and may be mixed up: ${mixed.map(([a, b]) => `${state.words[a]} / ${state.words[b]}`).join(", ")}. Another word for one of them may help.`
    : "";
  $("rows").replaceChildren(
    ...state.rows.map((row) =>
      cells([row.said], [understood(row)], [WORDS[row.result], row.result], [row.far.toFixed(2), "num"], [`${row.next} ×${row.clear.toFixed(2)}`, "num"], [`${(row.ms / 1000).toFixed(2)} s`, "num"]),
    ).reverse(),
  );
  $("totals").textContent = totalsText(state.rows);
  buttons();
}

// --- one word: another word for it, or teach it again --------------------------------------------
let editing = null;
function openEdit(id) {
  editing = id;
  $("edit-label").textContent = `The word for “${OWN_WORDS[$("lang").value][id]}”`;
  $("edit-word").value = state.words[id];
  $("edit").hidden = false;
  $("edit-word").focus();
}
function closeEdit() {
  editing = null;
  $("edit").hidden = true;
}
$("edit-close").addEventListener("click", closeEdit);
$("edit").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (editing === null || state.busy) return;
  state.words[editing] = $("edit-word").value.trim() || OWN_WORDS[$("lang").value][editing];
  delete state.examples[editing];
  state.order = state.order.filter((id) => id !== editing);
  state.testing = false;
  state.rows = [];
  closeEdit();
  await save();
  await saveTest();
  note("");
  show();
});

// --- CodeZoo's voice teaches and tests by itself, to check the page without a person ---------------
async function robot() {
  try {
    note("Loading CodeZoo's voice…");
    const voice = await codezooVoice($("lang").value);
    const speak = (pace) => one(() => voice(state.words[next()], pace, $("aloud").checked), "CodeZoo's voice");
    if (toTeach() !== null) {
      while (toTeach() !== null) if (!(await speak([1, 1.15, 1.3][times(toTeach())]))) return;
    }
    startTest();
    while (next() !== null) if (!(await speak(state.at < state.list.length / ROUNDS ? 0.95 : 1.4))) return;
  } catch (error) {
    note(error.message, "wrong");
  }
}

$("robot").addEventListener("click", robot);
$("listen").addEventListener("click", () => (listener.on ? listener.stop() : listener.start()));
$("test").addEventListener("click", startTest);
$("back").addEventListener("click", async () => {
  const id = state.order.pop();
  state.examples[id]?.pop();
  await save();
  show();
  note(`${state.words[id]}: taken back`);
});
$("forget").addEventListener("click", async () => {
  if (!window.confirm("Forget all the recorded words of this person in this language? This can't be undone.")) return;
  await storage("readwrite", (store) => {
    store.delete(testKey());
    return store.delete(keyNow());
  });
  await open();
  note("Forgotten.");
});
for (const id of ["lang", "who"]) $(id).addEventListener("change", () => { note(""); open(); });
$("device").addEventListener("change", () => {
  engine.stop();
  $("status").textContent = "Press “Load the model” to change where it runs.";
  buttons();
});
$("load").addEventListener("click", async () => {
  const loading = engine.load($("device").value);
  buttons();
  await loading;
  buttons();
});
copyButton($("copy"), () => {
  const lines = state.rows.map((r) => [$("lang").value, $("who").value, r.said, r.got, r.next, r.result, r.far.toFixed(2), r.clear.toFixed(2), Math.round(r.ms)].join("\t"));
  return [$("totals").textContent, "words\twho\tsaid\tnearest\tnext\tresult\tdistance\tnext is farther\tms", ...lines].join("\n");
});
pushToTalk($("talk"), { heard: (sound) => one(() => sound, "you"), note });
window.codezooTrial = state; // for the browser console
open();
