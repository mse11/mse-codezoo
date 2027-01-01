// The looks an animal can have (its "breed"): the horse and the unicorn can be drawn in other
// colours, with another mane, wings or horn. Only the 3D picture changes: the animal keeps its
// name, tricks, sounds and levels. The models are in pony-models.js, under the same ids.
//
// The choice is kept in this browser, for each player and animal. "" is the animal's own look.

import { t } from "./i18n.js";

export const BREED_KEY = "codezoo.breeds"; // and ".<player id>"

export const BREEDS = {
  horse: [
    ["", "Brown"],
    ["cocoa", "Cocoa"],
    ["fjord", "Fjord"],
    ["patches", "Patches"],
    ["barnowl", "Barn owl"],
  ],
  unicorn: [
    ["", "Rainbow"],
    ["coral", "Coral"],
    ["frost", "Frost"],
  ],
};

let player = null;
let picks = read();

// a function, not a const: read() already needs it while this file loads
function key() {
  return player ? `${BREED_KEY}.${player}` : BREED_KEY;
}

function read() {
  try {
    return JSON.parse(localStorage.getItem(key()) || "{}") || {};
  } catch {
    return {};
  }
}

// the picked look of an animal, "" for its own (also when the saved one is gone)
export function breedOf(animal) {
  const pick = picks[animal] || "";
  return (BREEDS[animal] || []).some(([id]) => id === pick) ? pick : "";
}

export function setBreed(animal, id) {
  picks = { ...picks, [animal]: id };
  try {
    localStorage.setItem(key(), JSON.stringify(picks));
  } catch {
    // storage blocked: the look stays for this visit
  }
  window.dispatchEvent(new CustomEvent("codezoo-breed"));
}

// each player has their own looks (null: a guest)
export function setBreedPlayer(id) {
  player = id || null;
  picks = read();
  window.dispatchEvent(new CustomEvent("codezoo-breed"));
}

// The menu beside the animal picker; hidden for an animal with one look (and, in style.css,
// on the 2D stage, which draws the animal as an emoji). Returns a function that redraws it,
// for when a page sets the animal or the language itself.
export function setupBreedSelect(select, animals) {
  const show = () => {
    const breeds = BREEDS[animals.value] || [];
    select.hidden = breeds.length < 2;
    select.setAttribute("aria-label", t("Choose a look"));
    select.title = t("Choose a look");
    select.replaceChildren(
      ...breeds.map(([id, name]) => {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = t(name);
        return option;
      }),
    );
    select.value = breedOf(animals.value);
  };
  select.addEventListener("change", () => setBreed(animals.value, select.value));
  animals.addEventListener("change", show);
  window.addEventListener("codezoo-breed", show);
  show();
  return show;
}
