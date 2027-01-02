// Thin client for the JSON API served by `codezoo serve` (see mse_codezoo/server.py).
// Every request carries the interface language, so titles, hints and messages match it.

import { rememberArt } from "./art.js";
import { lang, setConcepts, t } from "./i18n.js";

// The Python release programs are written for (null: the newest the engine can read).
let python = null;
export function setPython(version) {
  python = version || null;
}

// On a classroom hub (`codezoo class serve`) every request carries the class code, and on
// the teacher's computer also the teacher's key (so the level editor works there too).
// Both are kept only in this browser; a new hub start makes new ones.
const CLASS_KEY = "codezoo.class";
const TEACHER_KEY = "codezoo.teacher";

function stored(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function store(storage, key, value) {
  try {
    if (value) storage.setItem(key, value);
    else storage.removeItem(key);
  } catch {
    // storage blocked: asked again next time
  }
}

let classCode = stored(localStorage, CLASS_KEY);
let teacherKey = stored(localStorage, TEACHER_KEY); // the teacher's own computer only

export function setClassCode(code) {
  classCode = code || null;
  store(localStorage, CLASS_KEY, classCode);
  // pages that ask the hub with plain fetch (speech.js: the natural voices) ask again now
  window.dispatchEvent(new Event("codezoo-class"));
}
export const getClassCode = () => classCode;

// What lets a request through on a classroom hub: the class code, and on the teacher's
// computer the teacher's key. For call() below and for plain fetches (speech.js).
export function hubHeaders() {
  const headers = {};
  if (classCode) headers["X-Class-Code"] = classCode;
  if (teacherKey) headers["X-Teacher-Token"] = teacherKey;
  return headers;
}

export function setTeacherKey(key) {
  teacherKey = key || null;
  store(localStorage, TEACHER_KEY, teacherKey);
}

// The offline build (`codezoo build-web`) runs the engine in the browser, in a web worker,
// instead of asking `codezoo serve`.
const offline = window.CODEZOO_OFFLINE ? import("./offline.js") : null;

async function call(method, path, body) {
  if (python && body !== undefined) body = { ...body, python };
  if (offline) {
    const engine = await offline;
    const [route, search = ""] = path.split("?");
    const query = Object.fromEntries(new URLSearchParams(search));
    if (python) query.python = python;
    const { status, data } = await engine.request(method, route, query, body || {}, lang());
    if (status !== 200) {
      const error = new Error(data.error || `error ${status}`);
      error.status = status;
      throw error;
    }
    return data;
  }
  const options = { method, headers: hubHeaders() };
  const separator = path.includes("?") ? "&" : "?";
  let url = `${path}${separator}lang=${encodeURIComponent(lang())}`;
  if (python) url += `&python=${encodeURIComponent(python)}`;
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    serverDown(); // no answer at all (not an error from the server): it stopped or is restarting
    throw error;
  }
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || response.statusText);
    error.status = response.status;
    throw error;
  }
  return data;
}

// The server not answering: a dialog like the teacher's pause ("Eyes on the teacher!") says
// so, and the page asks again every few seconds; once it answers, the dialog goes away.
// Nothing is lost: the program stays in the page.
let downDialog = null;
let retry = null;
function serverDown() {
  if (!downDialog) {
    downDialog = document.createElement("dialog");
    downDialog.className = "dialog goodbye server-down";
    downDialog.setAttribute("aria-labelledby", "server-down-title");
    downDialog.innerHTML =
      '<div class="goodbye-animal" aria-hidden="true">🔌</div><h2 id="server-down-title"></h2><p></p>';
    downDialog.addEventListener("cancel", (event) => event.preventDefault()); // Esc doesn't hide it
    document.body.append(downDialog);
  }
  downDialog.querySelector("h2").textContent = t("The zoo's computer isn't answering");
  downDialog.querySelector("p").textContent = t(
    "It may be restarting, or `codezoo serve` was stopped. Your program is safe here: we'll carry on as soon as it answers.",
  );
  if (!downDialog.open) downDialog.showModal();
  retry ??= setInterval(async () => {
    try {
      const answer = await fetch("/api/status", { cache: "no-store" });
      if (!answer.ok) return;
    } catch {
      return; // still down
    }
    clearInterval(retry);
    retry = null;
    downDialog.close();
  }, 3000);
}

// Ask every few seconds whether the server is still there, so the dialog above shows soon
// after it stops, not only at the next click or play-time heartbeat (app.js, every 30 s).
// Only a request with no answer at all counts, as in call(); not in the offline build, not
// in a hidden tab, and not while the dialog is already asking (retry).
const CHECK_SECONDS = 5;
if (!offline) {
  setInterval(async () => {
    if (retry || document.visibilityState !== "visible") return;
    try {
      await fetch("/api/status", { cache: "no-store" });
    } catch {
      serverDown();
    }
  }, CHECK_SECONDS * 1000);
}

const gameRef = (game) => (typeof game === "string" ? { game } : game);

// The concept map (content/concepts.json), asked for once per page: its names go to i18n.js,
// whose concept(id) then names an idea in the current language. Pages that show ideas await
// this before drawing them; if it can't be had, the ideas show their ids and it is asked again.
let conceptsOnce = null;
export function loadConcepts() {
  conceptsOnce ??= call("GET", "/api/concepts").then(
    (map) => {
      setConcepts(map);
      return map;
    },
    () => {
      conceptsOnce = null;
      return null;
    },
  );
  return conceptsOnce;
}

export const api = {
  info: () => call("GET", "/api/info"),
  levels: (animal) => call("GET", `/api/levels${animal ? `?animal=${encodeURIComponent(animal)}` : ""}`),
  level: (id, animal) =>
    call("GET", `/api/levels/${encodeURIComponent(id)}${animal ? `?animal=${encodeURIComponent(animal)}` : ""}`),
  // the stages learn which animals have a painting (art.js) from this list
  animals: () =>
    call("GET", "/api/animals").then((packs) => {
      rememberArt(packs);
      return packs;
    }),
  parse: (source) => call("POST", "/api/parse", { source }),
  // the console's >>> prompt: one line into this browser's pond (repl.py)
  pond: (session, line) => call("POST", "/api/pond", { session, line, python }),
  print: (program) => call("POST", "/api/print", { program }),
  run: (level, source, profile, variant = 0, extra = {}) =>
    call("POST", "/api/run", { level, source, profile, variant, save: true, ...extra }),
  runLevelData: (levelData, source, variant = 0, modules = {}) => call("POST", "/api/run", { levelData, source, variant, modules }),
  checkLevel: (level, solution) => call("POST", "/api/levels/check", { level, solution }),
  previewLevel: (level, animal) => call("POST", "/api/levels/preview", { level, animal }),
  story: (run) => call("POST", "/api/story", { run }),
  // Zoo party: the kept victory dance, run again on a square of its own (dance.py)
  dance: (source, animal) => call("POST", "/api/dance", { source, animal }),

  // game mode (phase 8): the running game stays in the engine between ticks
  games: () => call("GET", "/api/games"),
  game: (id, animal) =>
    call("GET", `/api/games/${encodeURIComponent(id)}${animal ? `?animal=${encodeURIComponent(animal)}` : ""}`),
  // `game` is a bundled game's id, or {gameData} for a game from the world editor or a link
  gameStart: (game, source, animal) => call("POST", "/api/game/start", { ...gameRef(game), source, animal }),
  gameTick: (session, keys) => call("POST", "/api/game/tick", { session, keys }),
  gameStop: (session) => call("POST", "/api/game/stop", { session }),
  gameTest: (game, source, animal, games) => call("POST", "/api/game/test", { ...gameRef(game), source, animal, games }),
  gamePreview: (gameData, animal) => call("POST", "/api/game/preview", { gameData, animal }),
  // playing together on a classroom hub (G3): every tick is pushed to an EventSource
  rooms: () => call("GET", "/api/rooms"),
  room: (action, body) => call("POST", `/api/room/${action}`, body),
  roomEvents: (room) => {
    const query = new URLSearchParams({ room, lang: lang() });
    if (classCode) query.set("code", classCode); // an EventSource can't send headers
    return new EventSource(`/api/room/events?${query}`);
  },

  profiles: () => call("GET", "/api/profiles"),
  addProfile: (name, picture, cub = false) => call("POST", "/api/profiles", { name, picture, cub }),
  setPicture: (id, picture) => call("POST", `/api/profiles/${id}/picture`, { picture }),
  progress: (id) => call("GET", `/api/profiles/${id}/progress`),
  addTime: (id, seconds) => call("POST", `/api/profiles/${id}/time`, { seconds }),
  parent: (action, body = {}) => call("POST", `/api/parent/${action}`, body),
  unlock: (id, code) => call("POST", `/api/profiles/${id}/unlock`, { code }),
  // "My tricks" (tricks.js): {name, text, animal, was?} keeps a file, {forget: name} takes it out
  tricks: (id) => call("GET", `/api/profiles/${id}/tricks`),
  changeTricks: (id, body) => call("POST", `/api/profiles/${id}/tricks`, body),
  reskin: (source, from, to) => call("POST", "/api/reskin", { source, from, to }),
  habitat: (id) => call("GET", `/api/profiles/${id}/habitat`),
  setHabitat: (id, body) => call("POST", `/api/profiles/${id}/habitat`, body),

  // pilots (phase 6)
  pilotEvent: (id, body) => call("POST", `/api/profiles/${id}/pilot`, body),
  checkQuestions: (module) => call("GET", `/api/checks/${encodeURIComponent(module)}`),
  answerCheck: (id, module, phase, answers) => call("POST", `/api/profiles/${id}/check`, { module, phase, answers }),

  // the classroom hub (phase 5)
  joinClass: (code) => call("POST", "/api/class/join", { code }),
  // with the player: their own stage views and language, if the teacher set any
  classState: (profile) => call("GET", `/api/class/state${profile ? `?profile=${encodeURIComponent(profile)}` : ""}`),
  classMe: (picture, name) => call("POST", "/api/class/me", { picture, name }),
  classImport: (data) => call("POST", "/api/class/import", { data }),
  classExport: (profile) => call("POST", "/api/class/export", { profile }),
  classShares: () => call("GET", "/api/class/shares"),
  share: (profile, kind, title, payload) => call("POST", "/api/class/share", { profile, kind, title, payload }),
  // "Watch" on the teacher's screen: the level this child has open, their program, last run
  classScreen: (profile, screen) => call("POST", "/api/class/screen", { profile, ...screen }),
  // the chat with the teacher: {quick: "stuck"} or {text}
  classFile: (profile, message) => call("POST", "/api/class/file", { profile, message }),
  classSnapshot: (profile, snapshot) => call("POST", "/api/class/snapshot", { profile, ...snapshot }),
  classMessage: (profile, content) => call("POST", "/api/class/message", { profile, ...content }),
  reportShare: (share) => call("POST", "/api/class/report", { share }),
  teacher: (route, body) =>
    body === undefined ? call("GET", `/api/teacher/${route}`) : call("POST", `/api/teacher/${route}`, body),
};
