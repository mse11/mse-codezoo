// Numbers on the buttons: "ukáž čísla" puts a number on every button that can be seen in the
// part of the page the voice mode is for (roots), and saying a number presses that button. For
// voice (commands.js), so every button can be reached, also the ones with no sentence of their
// own. With a menu or a dialog open, only its buttons get numbers; what is marked data-no-voice
// (the grown-ups' area) never gets one. In the menu mode they are there by themselves, small
// (small()): a menu is quicker said by its number than by its name. A drop-down list has a number
// too: it opens as numbered choices (listpicker.js).

export const MOST = 60; // numbers said in sentences go up to this

// what can be pressed: buttons, links, check boxes and the like
const PRESSABLE = 'button, select, a[href], summary, input[type="checkbox"], input[type="radio"], [role="button"], [role="switch"], [role="radio"], [role="tab"]';

function visible(node) {
  if (node.disabled || node.closest("[hidden], [inert], [data-no-voice], .voice-numbers")) return false;
  const box = node.getBoundingClientRect();
  if (box.width < 4 || box.height < 4) return false;
  if (box.bottom < 0 || box.right < 0 || box.top > innerHeight || box.left > innerWidth) return false;
  // scrolled out of sight in its list: the middle of it has to be inside everything that cuts it off
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  for (let around = node.parentElement; around && around !== document.body; around = around.parentElement) {
    if (getComputedStyle(around).overflow === "visible") continue;
    const cut = around.getBoundingClientRect();
    if (x < cut.left || x > cut.right || y < cut.top || y > cut.bottom) return false;
  }
  const style = getComputedStyle(node);
  if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) return false;
  // not covered by something else (the middle of it is this button, or inside it)
  const top = document.elementFromPoint(x, y);
  return Boolean(top && (node === top || node.contains(top) || top.contains(node)));
}

// the open menu, else the open dialog, else null
function opened() {
  const menus = [...document.querySelectorAll("[popover]")].filter((menu) => menu.matches(":popover-open"));
  if (menus.length) return menus.at(-1);
  return [...document.querySelectorAll("dialog[open]")].at(-1) || null;
}

// Where the rows of a dialog begin (inside its padding)
const rowStart = (dialog) => dialog.getBoundingClientRect().left + dialog.clientLeft + parseFloat(getComputedStyle(dialog).paddingLeft);

// The number stands left of it, level with its middle, not on its corner. A check box is as small
// as the number: under it, nobody sees whether it is ticked. In a dialog, whatever begins a row
// has its number there too, so they make one column; a tall picture keeps it on the corner.
const TALL = 80;
function besideIt(node, box, start) {
  if (node.matches('input[type="checkbox"], input[type="radio"]')) return true;
  return start !== null && Math.abs(box.left - start) < 4 && box.height < TALL;
}

// A drop-down list opened with the mouse: the browser draws it, and puts it in its place again
// whenever the page changes, so it would tremble
const LIST_OPEN = globalThis.CSS?.supports?.("selector(:open)") ? "select:open" : null;
export const nativeListOpen = () => Boolean(LIST_OPEN && document.querySelector(LIST_OPEN));

// roots(): the parts of the page that get numbers (default: all of it)
// openList(select): opens a drop-down list's choices as buttons
// closeWord(): what to say to close an open menu, shown on its corner
export function createNumbers({ roots = () => [document.body], openList = () => {}, closeWord = () => "" } = {}) {
  let on = false; // asked for: "ukáž čísla"
  let small = false; // there by themselves, in the menu mode
  let targets = [];
  let timer = 0;
  let drawn = ""; // where the numbers are: the same ones aren't drawn again
  const layer = document.createElement("div");
  layer.className = "voice-numbers";
  layer.setAttribute("aria-hidden", "true");

  function draw() {
    const place = opened();
    // a menu or dialog sits in the top layer: the numbers go into it, or they would be under it
    const host = place || document.body;
    if (layer.parentNode !== host) {
      host.append(layer);
      drawn = "";
    }
    const found = (place ? [place] : roots()).flatMap((root) => [...root.querySelectorAll(PRESSABLE)]);
    targets = [...new Set(found)].filter(visible).slice(0, MOST);
    const boxes = targets.map((node) => node.getBoundingClientRect());
    const places = boxes.map((box) => `${Math.round(box.left)},${Math.round(box.top)}`).join(" ");
    // a menu has no ✕ to press, so what closes it stands on its corner
    const word = place?.matches("[popover]") ? closeWord() : "";
    const edge = word ? place.getBoundingClientRect() : null;
    const now = edge ? `${places} ${word} ${Math.round(edge.right)},${Math.round(edge.top)}` : places;
    if (now === drawn) return;
    drawn = now;
    const start = place?.tagName === "DIALOG" ? rowStart(place) : null;
    layer.replaceChildren(
      ...boxes.map((box, i) => {
        const tag = document.createElement("span");
        tag.className = "voice-number";
        tag.textContent = String(i + 1);
        if (besideIt(targets[i], box, start)) {
          tag.classList.add("beside");
          tag.style.left = `${box.left - 3}px`;
          tag.style.top = `${box.top + box.height / 2}px`;
        } else {
          tag.style.left = `${Math.max(0, box.left - 6)}px`;
          tag.style.top = `${Math.max(0, box.top - 6)}px`;
        }
        return tag;
      }),
    );
    // a wide number (10 and up) beside the first thing in a dialog stays inside the dialog
    if (start !== null) {
      const from = place.getBoundingClientRect().left + place.clientLeft + 2;
      const wide = [...layer.children].map((tag) => tag.offsetWidth);
      [...layer.children].forEach((tag, i) => {
        if (tag.classList.contains("beside")) tag.style.left = `${Math.max(from + wide[i], parseFloat(tag.style.left))}px`;
      });
    }
    if (!edge) return;
    const close = document.createElement("span");
    close.className = "voice-number voice-close";
    close.textContent = `✕ ${word}`;
    close.style.left = `${edge.right - 12}px`;
    close.style.top = `${Math.max(12, edge.top)}px`;
    layer.append(close);
  }

  // on the page while they are asked for or the mode has them; follows menus and panes
  function update() {
    layer.classList.toggle("small", !on);
    clearInterval(timer);
    if (on || small) {
      draw();
      timer = setInterval(() => nativeListOpen() || draw(), 700);
    } else {
      layer.remove();
      targets = [];
    }
  }

  const numbers = {
    // asked for by voice, not the small ones
    shown: () => on,
    small(show) {
      if (small === show) return;
      small = show;
      update();
    },
    // how many there are now (redrawn first: the page may have changed)
    count() {
      if (on || small) draw();
      return targets.length;
    },
    show() {
      on = true;
      update();
      return true;
    },
    hide() {
      if (!on) return false;
      on = false;
      update();
      return true;
    },
    place: opened, // the open menu or dialog, or null
    // a menu or a dialog is open: "zavri" closes it
    canClose: () => Boolean(opened()),
    close() {
      const place = opened();
      if (!place) return false;
      if (place.matches("[popover]")) place.hidePopover();
      else {
        // as Esc does: a dialog that has to stay (the teacher's pause, nobody picked yet) says no
        if (!place.dispatchEvent(new Event("cancel", { cancelable: true }))) return false;
        place.close();
      }
      if (on || small) setTimeout(draw, 100);
      return true;
    },
    // presses the button with this number; gives its name, or null
    press(n) {
      const node = targets[n - 1];
      if (!node || !node.isConnected) return null;
      // its name, without what a label adds after a colon ("Sounds and voices: Sounds on")
      const name = (node.dataset.said || node.getAttribute("aria-label") || node.title || node.textContent || "").split(":")[0].trim().replace(/\s+/g, " ").slice(0, 40);
      node.focus?.();
      if (node.tagName === "SELECT") openList(node);
      else node.click();
      setTimeout(() => (on || small) && draw(), 250); // what it opened gets numbers now
      return name || String(n);
    },
  };
  return numbers;
}
