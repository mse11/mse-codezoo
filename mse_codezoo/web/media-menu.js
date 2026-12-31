// The voice and recording menu: one button in the top bar, beside the sounds button, for what
// plugins do with sound and picture (voice commands, screen recording). Each plugin has a part of
// its own in it, so they share the menu without knowing about each other (plugins.js,
// addToMediaMenu). Without a part to show, there is no button.

let menu = null; // made for the first part

function create() {
  const button = document.createElement("button");
  Object.assign(button, { type: "button", id: "media-menu", className: "look-button sound-button", hidden: true });
  const panel = document.createElement("div");
  panel.className = "voice-panel sound-panel";
  panel.setAttribute("popover", "auto");
  panel.setAttribute("role", "dialog");
  document.getElementById("sounds").after(button);
  document.body.append(panel);
  button.popoverTargetElement = panel;
  const parts = []; // in their order: {order, rows, badges, opening, state}

  // the button has every part's picture, crossed out while that part is off
  function draw() {
    const visible = parts.filter(({ state }) => state.visible);
    button.hidden = !visible.length;
    if (button.hidden && panel.matches(":popover-open")) panel.hidePopover();
    for (const part of parts) {
      part.rows.hidden = !part.state.visible;
      part.badges.hidden = !part.state.visible;
      part.badges.classList.toggle("is-off", !part.state.on);
    }
    const label = visible.map(({ state }) => state.label).join(" · ");
    button.title = label;
    button.setAttribute("aria-label", label);
    panel.setAttribute("aria-label", label);
  }

  panel.addEventListener("toggle", (event) => button.classList.toggle("menu-open", event.newState === "open"));
  panel.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") return;
    for (const part of parts) part.opening?.();
    const box = button.getBoundingClientRect();
    panel.style.top = `${box.bottom + 6}px`;
    panel.style.left = `${box.left}px`;
    // keep it inside the window once its width is known
    requestAnimationFrame(() => {
      panel.style.left = `${Math.max(8, Math.min(box.left, innerWidth - panel.offsetWidth - 8))}px`;
    });
  });

  return {
    add({ order, icons, opening }) {
      const rows = document.createElement("div");
      rows.className = "snd-part";
      const badges = document.createElement("span");
      badges.className = "media-part";
      badges.append(...icons);
      const part = { order, rows, badges, opening, state: { visible: false, on: false, label: "" } };
      parts.push(part);
      parts.sort((a, b) => a.order - b.order);
      // in their order, whichever plugin was loaded first
      button.replaceChildren(...parts.map((one) => one.badges));
      panel.replaceChildren(...parts.map((one) => one.rows));
      draw();
      return {
        rows,
        badges,
        button,
        close: () => panel.hidePopover(),
        set(state) {
          Object.assign(part.state, state);
          draw();
        },
      };
    },
  };
}

// order: where it stands (voice commands 1, recording 2); icons: its pictures for the button;
// opening(): the menu is about to open. Gives {rows, badges, button, close(), set({visible, on, label})}.
export function addToMediaMenu(part) {
  menu ??= create();
  return menu.add(part);
}

// a switch as the sound menu has: {row, set(checked, name, hint)}
export function mediaSwitch(picture, onPress) {
  const make = (tag, className) => Object.assign(document.createElement(tag), { className });
  const row = make("button", "snd-toggle");
  row.type = "button";
  row.setAttribute("role", "switch");
  const [icon, text, name, hint] = ["snd-toggle-icon", "snd-toggle-text", "snd-toggle-name", "snd-toggle-hint"].map((one) => make("span", one));
  icon.append(picture);
  text.append(name, hint);
  row.append(icon, text, make("span", "snd-toggle-knob"));
  row.addEventListener("click", onPress);
  return {
    row,
    set(checked, words, explained) {
      row.setAttribute("aria-checked", String(checked));
      name.textContent = words;
      hint.textContent = explained;
    },
  };
}
