// A medal for every solved level, from its stars: bronze (1), silver (2) or gold (3). Nothing new is
// kept for it: the stars are the player's progress. The shelf in "My zoo" has a board for each
// module, with an empty place for each level still to be solved; app.js opens it.

import { t } from "./i18n.js";

const NAMES = { 1: () => t("bronze medal"), 2: () => t("silver medal"), 3: () => t("gold medal") };

// 0 (none) to 3, from what is kept about a level ({solved, stars})
export const medalOf = (progress) => (progress?.solved ? Math.min(3, Math.max(1, progress.stars || 1)) : 0);
export const medalName = (medal) => NAMES[medal]?.() ?? t("no medal yet");

function make(tag, className, text = "") {
  return Object.assign(document.createElement(tag), { className, textContent: text });
}

// the coin; its stars say which one it is also to who can't tell the colours apart
export function coin(medal, text = "") {
  const node = make("span", `medal medal-${medal}`);
  node.setAttribute("aria-hidden", "true");
  node.append(make("span", "medal-face", text), make("span", "medal-stars", "★".repeat(medal)));
  return node;
}

// what the level list calls it, short: "m02-l04" is 4; a level with a name of its own: its place
export const levelNumber = (id, place) => /-l0*(\d+[a-z]?)$/.exec(id)?.[1] ?? String(place);

// The shelf. levels: the ones in the player's list, in order; progress: {level id: {solved, stars}};
// chosen: the id of the picked level; onPick(level); onPlay(level)
export function drawShelf(place, { levels, progress, chosen, onPick, onPlay }) {
  const kept = place.querySelector(".shelf-boards")?.scrollTop ?? 0;
  const modules = new Map();
  for (const level of levels) {
    if (!modules.has(level.module)) modules.set(level.module, []);
    modules.get(level.module).push(level);
  }
  const all = levels.map((level) => medalOf(progress[level.id]));
  const count = (medal) => all.filter((one) => one === medal).length;

  const head = make("div", "shelf-head");
  head.append(make("h3", "", t("My medals")));
  for (const medal of [3, 2, 1]) {
    const sum = make("span", "shelf-sum");
    sum.append(coin(medal), make("strong", "", String(count(medal))));
    sum.title = `${medalName(medal)}: ${count(medal)}`;
    sum.setAttribute("aria-label", sum.title);
    sum.setAttribute("role", "img");
    head.append(sum);
  }
  head.append(make("span", "note", t("{n} of {total} levels", { n: all.filter(Boolean).length, total: levels.length })));

  const boards = make("div", "shelf-boards");
  for (const own of modules.values()) {
    const done = own.filter((level) => medalOf(progress[level.id])).length;
    const board = make("section", "shelf-board");
    const title = make("h4", "", `${own[0].moduleEmoji || "🏅"} ${own[0].moduleName || own[0].module}`);
    title.append(make("span", "note", ` ${done}/${own.length}${done === own.length ? " ✓" : ""}`));
    const row = make("div", "shelf-row");
    own.forEach((level, i) => {
      const medal = medalOf(progress[level.id]);
      const button = make("button", "shelf-place");
      button.type = "button";
      button.dataset.id = level.id;
      button.title = `${level.title}: ${medalName(medal)}`;
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(level.id === chosen));
      button.append(coin(medal, levelNumber(level.id, i + 1)));
      button.addEventListener("click", () => onPick(level));
      row.append(button);
    });
    board.append(title, row);
    boards.append(board);
  }

  const picked = levels.find((level) => level.id === chosen);
  const foot = make("div", "shelf-foot");
  if (picked) {
    const medal = medalOf(progress[picked.id]);
    const words = make("span", "shelf-words");
    words.append(make("strong", "", picked.title), make("span", "note", medal === 3 ? medalName(3) : `${medalName(medal)} · ${t("three stars make it gold")}`));
    const play = make("button", "primary", `▶ ${t("Play it now")}`);
    play.type = "button";
    play.addEventListener("click", () => onPlay(picked));
    foot.append(coin(medal), words, play);
  } else foot.append(make("span", "note", t("Pick a place on the shelf to see its level.")));

  place.replaceChildren(head, boards, foot);
  boards.scrollTop = kept;
}
