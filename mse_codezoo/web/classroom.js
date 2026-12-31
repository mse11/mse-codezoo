// The child's side of a classroom hub (`codezoo class serve`, phase 5): join with the class
// code and a picture, the teacher's "eyes on me" pause, the levels the teacher picked, and
// programs and levels classmates shared (shown once the teacher approves them).
// Everything stays on the teacher's computer, on the local network.

import { api, getClassCode, setClassCode } from "./api.js";
import { displayName, FACES, showPictureTiles } from "./players.js";
import { t } from "./i18n.js";
import { encodeShare } from "./share.js";

const $ = (id) => document.getElementById(id);
const POLL_MS = 4000;
// One tap answers a child can always send the teacher (the hub knows the same keys)
export const QUICK_REPLIES = {
  stuck: "😟 I don't know what to do next",
  done: "🎉 Done!",
  look: "👀 Look at my program",
  ok: "👍 OK",
  thanks: "🙏 Thank you",
};
// a chat message's text in the reader's language
export const messageText = (message) => (message.quick ? t(QUICK_REPLIES[message.quick] || message.quick) : message.text);
const SCREEN_MS = 1500;
const SNAPSHOT_MS = 2500; // while the teacher looks: a new copy of the page this often
const MAX_SNAPSHOT = 1_900_000; // the hub's limit (hub.py MAX_SNAPSHOT) // "Watch": the program goes to the teacher this long after a change

// A dialog moved by dragging its handle (mouse, finger or pen), so it can be put aside when it
// covers something; it stays inside the window and opens again where it was left.
function makeDraggable(dialog, handle) {
  let start = null;
  const place = (left, top) => {
    const box = dialog.getBoundingClientRect();
    left = Math.min(Math.max(0, left), Math.max(0, window.innerWidth - box.width));
    top = Math.min(Math.max(0, top), Math.max(0, window.innerHeight - box.height));
    Object.assign(dialog.style, { margin: "0", left: `${left}px`, top: `${top}px` });
  };
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const box = dialog.getBoundingClientRect();
    start = { x: event.clientX - box.left, y: event.clientY - box.top };
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("dragging");
    event.preventDefault();
  });
  handle.addEventListener("pointermove", (event) => {
    if (start) place(event.clientX - start.x, event.clientY - start.y);
  });
  const stop = () => {
    start = null;
    handle.classList.remove("dragging");
  };
  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);
  // a smaller window: a moved dialog comes back inside it
  window.addEventListener("resize", () => {
    if (dialog.open && dialog.style.left) place(parseFloat(dialog.style.left), parseFloat(dialog.style.top));
  });
}

// A chat message's body: its text, or the picture or sound the teacher sent. A file comes
// from the hub once (`getFile(messageId)` -> a data: URL) and is kept for this page's life.
const chatFiles = new Map();
export function messageBody(message, getFile) {
  const file = message.attachment;
  if (!file) return el("span", { class: "chat-text" }, messageText(message));
  const box = el("span", { class: "chat-file" }, file.name ? el("span", { class: "chat-file-name" }, file.name) : null);
  if (!chatFiles.has(message.id)) {
    const loading = getFile(message.id);
    chatFiles.set(message.id, loading);
    loading.catch(() => chatFiles.delete(message.id)); // asked again next time
  }
  chatFiles
    .get(message.id)
    .then((url) => {
      const shown =
        file.kind === "image"
          ? el("img", { class: "chat-picture", src: url, alt: file.name || t("A picture") })
          : el("audio", { class: "chat-sound", src: url, controls: "", preload: "metadata" });
      // a picture makes the list taller once drawn: the newest message stays in sight
      shown.addEventListener(file.kind === "image" ? "load" : "loadedmetadata", () => {
        const list = box.closest(".chat-list");
        if (list) scrollToNewest(list);
      });
      box.prepend(shown);
    })
    .catch((error) => box.append(el("span", { class: "note" }, error.message)));
  return box;
}

// a chat list shows its newest message (at the bottom)
export function scrollToNewest(list) {
  list.scrollTop = list.scrollHeight;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

function download(name, text) {
  const link = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

export class Classroom {
  constructor({ players, snapshotFrames, onLevelsChanged, onPause, onPlayProgram, onPlayLevel, onViews, onSounds, onThemes, onPanes, onBlockFilters, onLang }) {
    this.players = players;
    // canvas -> picture for canvases that can't be read at any moment (the 3D stage, app.js)
    this.snapshotFrames = snapshotFrames;
    this.snapshotting = false;
    this.onLang = onLang; // the language the teacher set for the class or this child changed
    this.onThemes = onThemes; // colours the teacher allows: ["light", "dark"], or just one
    this.onPanes = onPanes; // the panes the teacher allows: ["blocks", "code", "console"] or fewer
    this.onBlockFilters = onBlockFilters; // the Blocks bar's filters the teacher offers (app.js)
    this.onSounds = onSounds; // sounds the teacher allows: ["on", "off"], or just one
    this.onViews = onViews; // the stage views the teacher allows: ["2d", "3d"], or just one
    this.onLevelsChanged = onLevelsChanged;
    this.onPause = onPause;
    this.onPlayProgram = onPlayProgram;
    this.onPlayLevel = onPlayLevel;
    this.state = null;
    this.joined = null; // the answer to /api/class/join
    this.screenTimer = null;
    this.screenRead = null;
    this.screenSent = ""; // what went to the teacher last, so the same screen isn't sent again
    this.messages = []; // the chat with the teacher, from the last poll
    this.picture = null;
    this.seenShares = 0;
    this.ready = new Promise((resolve) => (this.markReady = resolve)); // the code was right

    $("join-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.join($("join-code").value);
    });
    $("join-new").addEventListener("submit", (event) => {
      event.preventDefault();
      this.createPlayer();
    });
    $("join-import").addEventListener("change", (event) => {
      if (event.target.files[0]) this.importPlayer(event.target.files[0]);
      event.target.value = "";
    });
    $("join-dialog").addEventListener("cancel", (event) => {
      if (!this.players.current) event.preventDefault(); // a player has to be picked first
    });
    $("pause-dialog").addEventListener("cancel", (event) => event.preventDefault());
    $("ended-dialog").addEventListener("cancel", (event) => event.preventDefault());
    $("class-button").addEventListener("click", () => this.openClass());
    $("class-close").addEventListener("click", () => $("class-dialog").close());
    $("class-switch").addEventListener("click", () => {
      $("class-dialog").close();
      this.choose();
    });
    $("class-export").addEventListener("click", () => this.exportMine());
    $("chat-button").addEventListener("click", () => this.openChat());
    $("chat-close").addEventListener("click", () => $("chat-dialog").close());
    makeDraggable($("chat-dialog"), $("chat-title"));
    $("chat-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.sendMessage({ text: $("chat-text").value });
    });
  }

  // --- joining ---------------------------------------------------------------------

  async start(info) {
    $("class-button").hidden = false;
    $("chat-button").hidden = false;
    $("class-name").textContent = info.hub.name;
    $("class-name").hidden = false;
    const params = new URLSearchParams(location.search);
    const fromLink = params.get("class");
    if (fromLink) {
      // scanned from the teacher's screen: keep the code, but not in the address bar
      params.delete("class");
      const rest = params.toString();
      history.replaceState(null, "", `${location.pathname}${rest ? `?${rest}` : ""}${location.hash}`);
    }
    const code = fromLink || getClassCode();
    if (!(code && (await this.join(code, { quiet: true, auto: true })))) this.showJoin();
    await this.ready; // the levels and players need the class code
    setInterval(() => this.poll(), POLL_MS);
  }

  showJoin(message = "") {
    $("join-form").hidden = false;
    $("join-pick").hidden = true;
    $("join-error").textContent = message;
    $("join-code").value = "";
    if (!$("join-dialog").open) $("join-dialog").showModal();
    $("join-code").focus();
  }

  async join(code, { quiet = false, auto = false } = {}) {
    try {
      this.joined = await api.joinClass(code);
    } catch (error) {
      if (quiet) return false;
      $("join-error").textContent = error.message;
      return false;
    }
    setClassCode(this.joined.code);
    this.markReady();
    const remembered = this.players.rememberedId();
    const known = this.joined.players.find((p) => p.id === remembered);
    if (auto && known) {
      if ($("join-dialog").open) $("join-dialog").close();
      this.players.select(known);
    } else {
      this.renderPick();
    }
    return true;
  }

  async choose() {
    try {
      this.joined = await api.joinClass(getClassCode());
      this.renderPick();
    } catch {
      this.showJoin();
    }
  }

  renderPick() {
    const data = this.joined;
    $("join-form").hidden = true;
    $("join-pick").hidden = false;
    $("join-error").textContent = "";
    $("join-class-name").textContent = data.class.name;
    $("join-players").replaceChildren(
      ...data.players.map((p) =>
        el(
          "button",
          { type: "button", class: "picture-tile", onclick: () => this.pick(p) },
          el("span", { class: "face", "aria-hidden": "true" }, FACES[p.picture] || "🐾"),
          el("span", { class: "name" }, displayName(p)),
        ),
      ),
    );
    $("join-players-note").hidden = !data.players.length;
    const open = !data.class.roster;
    $("join-new").hidden = !open;
    $("join-roster-note").hidden = open;
    $("join-name-row").hidden = !data.class.names;
    $("join-name").value = "";
    // every picture can be picked, even one a classmate has (the name tells them apart);
    // the first one nobody has yet is picked to start with
    const used = new Set(data.players.map((p) => p.picture));
    this.picture = data.pictures.find((picture) => !used.has(picture)) || data.pictures[0];
    const buttons = data.pictures.map((picture) => {
      const button = el(
        "button",
        { type: "button", class: "picture-tile", role: "radio", "aria-label": displayName({ name: picture, picture }),
          "aria-checked": String(picture === this.picture) },
        el("span", { class: "face", "aria-hidden": "true" }, FACES[picture] || "🐾"),
      );
      button.addEventListener("click", () => {
        this.picture = picture;
        for (const other of buttons) other.setAttribute("aria-checked", String(other === button));
      });
      return button;
    });
    showPictureTiles($("join-pictures"), data.pictures, buttons); // in habitat groups
    if (!$("join-dialog").open) $("join-dialog").showModal();
  }

  pick(profile) {
    $("join-dialog").close();
    this.players.select(profile);
  }

  async createPlayer() {
    if (!this.picture) {
      $("join-error").textContent = t("Pick a picture first.");
      return;
    }
    try {
      const profile = await api.classMe(this.picture, $("join-name").value);
      this.pick(profile);
    } catch (error) {
      $("join-error").textContent = error.message;
      // e.g. a classmate already typed that name: the message says so, the form stays
    }
  }

  async importPlayer(file) {
    try {
      const data = JSON.parse(await file.text());
      this.pick(await api.classImport(data));
    } catch (error) {
      $("join-error").textContent = error instanceof SyntaxError ? t("This is not a CodeZoo profile file.") : error.message;
    }
  }

  // --- the teacher's controls ------------------------------------------------------------

  async poll() {
    let state;
    const asked = this.players.current?.id;
    try {
      state = await api.classState(asked);
    } catch (error) {
      if (error.status === 410) this.showEnded();
      else if (error.status === 403 && !$("join-dialog").open) this.showJoin(t("The class has a new code. Look at the teacher's screen."));
      return;
    }
    const before = this.state;
    this.state = state;
    // the teacher removed this child's player: back to the picture list
    if (state.removed && asked && this.players.current?.id === asked) {
      this.onPause();
      this.players.forget();
      await this.choose();
      $("join-error").textContent = t("The teacher removed your player. Pick your picture again.");
    }
    // the teacher renamed this child: show the new name
    const current = this.players.current;
    if (state.name && asked && current?.id === asked && state.name !== current.name) {
      this.players.current = { ...current, name: state.name };
      this.players.relabel();
    }
    if (state.paused !== Boolean(before?.paused)) {
      if (state.paused) {
        this.onPause();
        // before the first start the teacher is still setting up the lesson
        const ready = state.started === false;
        $("pause-dialog").querySelector(".goodbye-animal").textContent = ready ? "⏳" : "👀";
        $("pause-title").textContent = ready ? t("Getting ready…") : t("Eyes on the teacher!");
        $("pause-text").textContent = ready
          ? t("The teacher is getting the lesson ready. It starts in a moment.")
          : t("The teacher paused the class for a moment. Your program is safe.");
        if (!$("pause-dialog").open) $("pause-dialog").showModal();
      } else if ($("pause-dialog").open) {
        $("pause-dialog").close();
      }
    }
    if (state.views && state.views.join() !== before?.views?.join()) this.onViews?.(state.views);
    if (state.sounds && state.sounds.join() !== before?.sounds?.join()) this.onSounds?.(state.sounds);
    if (state.themes && state.themes.join() !== before?.themes?.join()) this.onThemes?.(state.themes);
    if (state.panes && state.panes.join() !== before?.panes?.join()) this.onPanes?.(state.panes);
    if (state.blockFilters && state.blockFilters.join() !== before?.blockFilters?.join()) {
      this.onBlockFilters?.(state.blockFilters);
    }
    // when the player is picked, or the teacher changes it; a child who switched language
    // in between keeps their choice
    if ("lang" in state) {
      const key = `${this.players.current?.id}:${state.lang}`;
      if (key !== this.langKey) {
        this.langKey = key;
        this.onLang?.(state.lang);
      }
    }
    const levelsChanged =
      before && (before.locked !== state.locked || before.assigned.join() !== state.assigned.join());
    if (levelsChanged) this.onLevelsChanged();
    if (asked && this.players.current?.id === asked) {
      this.showMessages(state.messages || []);
      if (this.screenRead) this.sendScreen(this.screenRead()); // sent only if it changed
      if (state.snapshot) this.sendSnapshots(); // the teacher is looking at this child
    }
    const fresh = state.shares - this.seenShares;
    $("class-badge").textContent = fresh > 0 ? String(fresh) : "";
    $("class-badge").hidden = fresh <= 0;
  }

  showEnded() {
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    setClassCode(null);
    if (!$("ended-dialog").open) $("ended-dialog").showModal();
  }

  // --- "Watch" on the teacher's screen --------------------------------------------------

  // The child's level, program or run changed: in a moment, what they have open goes to the
  // hub, where the teacher can look at it ("Watch"). `read()` gives it then:
  // {level, title, animal, text, run}. Only in a class, with a player picked.
  screenChanged(read) {
    this.screenRead = read; // also asked on every poll: a player picked after the level opened
    clearTimeout(this.screenTimer);
    this.screenTimer = setTimeout(() => this.sendScreen(read()), SCREEN_MS);
  }

  async sendScreen(screen) {
    const player = this.players.current;
    if (!this.joined || !player || !screen?.level) return;
    const key = JSON.stringify([player.id, screen]);
    if (key === this.screenSent) return;
    try {
      await api.classScreen(player.id, screen);
      this.screenSent = key;
    } catch {
      // not important enough to bother the child: the next change tries again
    }
  }

  // While the teacher's "Look" is open for this child (the hub says so with each poll): a
  // still copy of the whole page every few seconds (mse-mediakit's snapshot.js), so the teacher sees what
  // the child sees. Nothing is sent when nobody looks.
  async sendSnapshots() {
    if (this.snapshotting) return;
    this.snapshotting = true;
    try {
      // from the hub, only when a teacher looks: the offline site has no hub and no media/
      const { pageSnapshot } = await import(new URL("media/snapshot.js", document.baseURI).href);
      while (this.state?.snapshot && this.players.current) {
        const player = this.players.current;
        const frames = (await this.snapshotFrames?.()) || new Map();
        const snapshot = pageSnapshot(frames);
        if (snapshot.html.length <= MAX_SNAPSHOT) await api.classSnapshot(player.id, snapshot);
        await new Promise((resolve) => setTimeout(resolve, SNAPSHOT_MS));
      }
    } catch {
      // the next poll tries again
    } finally {
      this.snapshotting = false;
    }
  }

  // --- the chat with the teacher ---------------------------------------------------------
  // The hub keeps it; every poll brings it. The badge counts the teacher's messages this
  // child hasn't seen (the last one seen is kept per player in this browser).

  seenKey() {
    return `codezoo.chatSeen.${this.players.current?.id}`;
  }

  seen() {
    try {
      return Number(localStorage.getItem(this.seenKey()) || 0);
    } catch {
      return 0;
    }
  }

  markSeen() {
    const last = this.messages.at(-1)?.id || 0;
    try {
      localStorage.setItem(this.seenKey(), String(last));
    } catch {
      // storage blocked: the badge comes back after a reload
    }
  }

  showMessages(messages) {
    const changed = JSON.stringify(messages.map((m) => m.id)) !== JSON.stringify(this.messages.map((m) => m.id));
    this.messages = messages;
    if ($("chat-dialog").open) {
      if (changed) this.renderChat();
      this.markSeen();
    }
    const seen = this.seen();
    const fresh = messages.filter((m) => m.from === "teacher" && m.id > seen).length;
    $("chat-badge").textContent = fresh > 0 ? String(fresh) : "";
    $("chat-badge").hidden = fresh <= 0;
    $("chat-button").classList.toggle("chat-new", fresh > 0); // its border blinks (style.css)
  }

  openChat() {
    if (!this.players.current) return this.choose();
    $("chat-error").textContent = "";
    $("chat-quick").replaceChildren(
      ...Object.entries(QUICK_REPLIES).map(([key, label]) =>
        el("button", { type: "button", class: "small", onclick: () => this.sendMessage({ quick: key }) }, t(label)),
      ),
    );
    // typing only where the teacher lets children type their name
    $("chat-form").hidden = !this.joined?.class?.names;
    this.renderChat();
    this.markSeen();
    $("chat-badge").hidden = true;
    $("chat-button").classList.remove("chat-new");
    $("chat-dialog").showModal();
    scrollToNewest($("chat-list")); // only now: a closed dialog's list has no height
  }

  renderChat() {
    const list = $("chat-list");
    list.replaceChildren(
      ...(this.messages.length
        ? this.messages.map((m) =>
            el(
              "li",
              { class: `chat-message from-${m.from}` },
              el("span", { class: "chat-who" }, m.from === "teacher" ? `🧑‍🏫 ${t("Teacher")}` : t("Me")),
              messageBody(m, (id) => api.classFile(this.players.current.id, id).then((r) => r.data)),
            ),
          )
        : [el("li", { class: "note" }, t("Tap an answer below to send it to the teacher."))]),
    );
    scrollToNewest(list);
  }

  async sendMessage(content) {
    const player = this.players.current;
    if (!player) return;
    try {
      const message = await api.classMessage(player.id, content);
      $("chat-text").value = "";
      $("chat-error").textContent = "";
      this.messages = [...this.messages, message];
      this.renderChat();
    } catch (error) {
      $("chat-error").textContent = error.message;
    }
  }

  // --- sharing ------------------------------------------------------------------------

  async shareProgram(level, source, animal) {
    const player = this.players.current;
    if (!player) return t("Pick your picture first, then share.");
    try {
      await api.share(player.id, "program", level.title, { level: level.id, source, animal });
      return t("Sent! Your program shows up for the class once the teacher says yes.");
    } catch (error) {
      return error.message;
    }
  }

  async openClass() {
    let shares = [];
    try {
      ({ shares } = await api.classShares());
    } catch (error) {
      $("gallery").replaceChildren(el("p", { class: "error" }, error.message));
    }
    this.seenShares = shares.length;
    $("class-badge").hidden = true;
    $("gallery").replaceChildren(
      ...(shares.length
        ? shares.map((share) => this.galleryCard(share))
        : [el("p", { class: "note" }, t("Nothing shared yet. After a run, press “Share with the class”."))]),
    );
    $("class-export").disabled = !this.players.current;
    $("class-error").textContent = "";
    $("class-dialog").showModal();
  }

  galleryCard(share) {
    const play = el("button", { type: "button", class: "small primary" }, t("▶ Try it"));
    play.addEventListener("click", () => {
      $("class-dialog").close();
      if (share.kind === "program") this.onPlayProgram(share.payload);
      else if (share.kind === "game") location.href = `game.html#play=${encodeShare(share.payload)}`;
      else this.onPlayLevel(share.payload.level);
    });
    const report = el("button", { type: "button", class: "small" }, t("🚩 Tell the teacher"));
    report.addEventListener("click", async () => {
      if (!window.confirm(t("Hide this for everyone until the teacher looks at it?"))) return;
      try {
        await api.reportShare(share.id);
        card.remove();
      } catch (error) {
        $("class-error").textContent = error.message;
      }
    });
    const card = el(
      "div",
      { class: "share-card" },
      el("span", { class: "face", "aria-hidden": "true" }, FACES[share.picture] || "🐾"),
      el(
        "div",
        { class: "share-text" },
        el("strong", {}, share.title),
        el("span", { class: "note" }, `${displayName(share)} · ${t({ level: "a level", game: "a game" }[share.kind] || "a program")}`),
      ),
      el("div", { class: "share-actions" }, play, report),
    );
    return card;
  }

  async exportMine() {
    const player = this.players.current;
    if (!player) return;
    try {
      const data = await api.classExport(player.id);
      download(`codezoo-${displayName(player)}.json`, JSON.stringify(data, null, 2));
    } catch (error) {
      $("class-error").textContent = error.message;
    }
  }
}
