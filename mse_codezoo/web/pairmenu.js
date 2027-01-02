// A button between Blocks and Python for something each of them can have on or off (◫ two files
// at once, ✏️ editing), made like the one for debugging (debug.js): its picture shows 🧩 and 🐍,
// crossed out where it is off, and its menu has a switch for both and one for each. With only one
// of the two panes shown, that pane's title has a button of its own.

const PARTS = ["blocks", "code"];

// menu: the button (its panel holds `master` and the switches); `buttons`: everything with
// data-pair-part, the switches and the titles' buttons; get(): {blocks, code} as it is now;
// set({blocks, code}); instead(button): something else to do on a click now (true: done)
export function setupPair({ menu, master, buttons, get, set, instead = () => false }) {
  let last = [...PARTS]; // which were on, for the switch for both to bring back
  const panel = menu.popoverTargetElement;

  function show() {
    const on = get();
    const any = PARTS.some((part) => on[part]);
    if (any) last = PARTS.filter((part) => on[part]);
    menu.setAttribute("aria-pressed", String(any));
    master.setAttribute("aria-checked", String(any));
    for (const part of menu.querySelectorAll("[data-part]")) {
      part.classList.toggle("is-off", !(part.dataset.part === "all" ? any : on[part.dataset.part]));
    }
    for (const button of buttons) {
      const state = button.getAttribute("role") === "switch" ? "aria-checked" : "aria-pressed";
      button.setAttribute(state, String(on[button.dataset.pairPart]));
    }
  }

  menu.addEventListener("click", (event) => instead(menu) && event.preventDefault()); // no menu then
  master.addEventListener("click", () => {
    const on = get();
    const any = PARTS.some((part) => on[part]);
    set(Object.fromEntries(PARTS.map((part) => [part, !any && last.includes(part)])));
  });
  for (const button of buttons) {
    button.addEventListener("click", () => {
      if (button.getAttribute("role") !== "switch" && instead(button)) return;
      const on = get();
      const part = button.dataset.pairPart;
      set({ ...on, [part]: !on[part] });
    });
  }
  // the menu opens beside its button, inside the window
  panel.addEventListener("toggle", (event) => {
    if (event.newState !== "open") return;
    const at = menu.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(at.right + 6, innerWidth - panel.offsetWidth - 8))}px`;
    panel.style.top = `${Math.max(8, Math.min(at.top, innerHeight - panel.offsetHeight - 8))}px`;
  });
  return { show };
}
