// 🧰 "My tricks": helper files a player keeps, to use in every level that takes files of their
// own. An open file that is kept is saved as it changes. They are stored with the player
// (profiles.py); a guest's are gone when the page closes, as everything of a guest.
// Each remembers the animal it was written for: another animal gets its own commands in it.

import { api } from "./api.js";

const SAVE_AFTER = 400; // ms without a change

// onChange(): the list, or whether it could be saved, is another one
export function createTricks({ onChange }) {
  let player = null; // null: a guest
  let kept = {}; // name -> {text, animal}
  const unsaved = new Set(); // files whose newest text didn't get through; sent again with the next one
  const waiting = new Map(); // name -> {timer, save}
  let queue = Promise.resolve(); // one request after another: the newest text is the last one

  function send(body) {
    const whose = player;
    if (!whose) return Promise.resolve();
    const sent = queue.then(() => api.changeTricks(whose, body));
    queue = sent.then(
      () => {
        if (whose !== player) return;
        const late = [...unsaved].filter((name) => name !== body.name && kept[name]);
        if (unsaved.size) {
          unsaved.clear();
          onChange();
        }
        for (const name of late) save(name);
      },
      () => {
        if (whose !== player || !kept[body.name] || unsaved.has(body.name)) return;
        unsaved.add(body.name);
        onChange();
      },
    );
    return sent;
  }
  const save = (name) => send({ name, ...kept[name] }).catch(() => {}); // the tab shows it (isUnsaved)
  function saveNow(name) {
    const change = waiting.get(name);
    if (!change) return;
    clearTimeout(change.timer);
    waiting.delete(name);
    change.save();
  }

  return {
    isUnsaved: (name) => unsaved.has(name),
    names: () => Object.keys(kept),
    has: (name) => Object.hasOwn(kept, name),

    // another player (null: a guest); what the one before still had to save is saved first
    async load(id) {
      for (const name of [...waiting.keys()]) saveNow(name);
      player = id || null;
      kept = {};
      unsaved.clear();
      onChange();
      if (!player) return;
      const whose = player;
      await queue;
      const saved = await api.tricks(whose).catch(() => null);
      if (whose !== player) return;
      kept = { ...saved, ...kept };
      onChange();
    },

    // the text of a kept file with the commands of `animal`
    async text(name, animal) {
      const { text, animal: from } = kept[name];
      return from === animal || !text ? text : (await api.reskin(text, from, animal)).source;
    },

    // keep a file; an error (the drawer is full) is the caller's to show
    async keep(name, text, animal) {
      await send({ name, text, animal });
      kept[name] = { text, animal };
      onChange();
    },

    // a kept file that is open was changed
    changed(name, text, animal) {
      if (!kept[name] || kept[name].text === text) return;
      kept[name] = { text, animal };
      clearTimeout(waiting.get(name)?.timer);
      waiting.set(name, { save: () => save(name), timer: setTimeout(() => saveNow(name), SAVE_AFTER) });
    },

    rename(from, to) {
      saveNow(from);
      kept = Object.fromEntries(Object.entries(kept).map(([name, trick]) => [name === from ? to : name, trick]));
      send({ name: to, was: from, ...kept[to] }).catch(() => {});
      onChange();
    },

    forget(name) {
      saveNow(name);
      delete kept[name];
      send({ forget: name }).catch(() => {});
      onChange();
    },
  };
}
