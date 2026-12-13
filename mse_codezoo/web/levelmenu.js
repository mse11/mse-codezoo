// The level list with a mark for each level: ✔ done, ◔ started (run, not solved yet), ○ not
// started, and a legend under the list. A browser's own <select> list can't draw pictures,
// so a click (or Enter, Space, Alt+↓) opens this list in its place. The <select> stays the
// source of truth: picking here sets its value and fires "change", as picking there would.
// Each <option> says its state in data-status (app.js renderLevelOptions).
import { t } from "./i18n.js";

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">${body}</svg>`;
export const STATUS_ICONS = {
  done: svg(
    '<circle cx="8" cy="8" r="8" fill="#22c55e"/>' +
      '<path d="M4.4 8.3l2.4 2.4 4.8-5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
  started: svg(
    '<circle cx="8" cy="8" r="6.6" fill="none" stroke="#f59e0b" stroke-width="1.6"/>' +
      '<path d="M8 8V1.4A6.6 6.6 0 0 1 14.6 8z" fill="#f59e0b"/>',
  ),
  new: svg('<circle cx="8" cy="8" r="6.6" fill="none" stroke="#9ca3af" stroke-width="1.6"/>'),
};
export const STATUS_WORDS = { done: "Done", started: "In progress", new: "Not started" };
// the picture as a CSS url(), for the closed <select> (style.css #level-select)
export const statusUrl = (status) => `url("data:image/svg+xml,${encodeURIComponent(STATUS_ICONS[status] || STATUS_ICONS.new)}")`;

function iconEl(status) {
  const span = document.createElement("span");
  span.className = "level-status";
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = STATUS_ICONS[status] || STATUS_ICONS.new;
  return span;
}

export function setupLevelMenu(select) {
  const menu = document.createElement("div");
  menu.className = "level-menu";
  menu.hidden = true;
  const list = document.createElement("div");
  list.className = "level-menu-list";
  list.id = "level-menu-list";
  list.setAttribute("role", "listbox");
  const legend = document.createElement("div");
  legend.className = "level-menu-legend";
  legend.setAttribute("aria-hidden", "true"); // each option says its state itself
  menu.append(list, legend);
  document.body.append(menu);
  let items = []; // [{option, row}]
  let active = -1;

  // the closed <select> shows the open level's mark too
  const showPicked = () => {
    const status = select.selectedOptions[0]?.dataset.status;
    select.style.setProperty("--status", status ? statusUrl(status) : "none");
    select.classList.toggle("has-status", Boolean(status));
  };

  const setActive = (index) => {
    items[active]?.row.classList.remove("active");
    active = Math.max(0, Math.min(items.length - 1, index));
    const row = items[active]?.row;
    if (!row) return;
    row.classList.add("active");
    row.scrollIntoView({ block: "nearest" });
    select.setAttribute("aria-activedescendant", row.id);
  };

  const build = () => {
    items = [];
    const rows = [];
    for (const child of select.children) {
      const group = child.tagName === "OPTGROUP" ? child : null;
      if (group) {
        const head = document.createElement("div");
        head.className = "level-menu-group";
        head.textContent = group.label;
        rows.push(head);
      }
      for (const option of group ? group.children : [child]) {
        const row = document.createElement("div");
        row.className = "level-menu-item";
        row.id = `level-menu-${items.length}`;
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", String(option.selected));
        if (option.title) row.title = option.title;
        const status = option.dataset.status;
        const text = document.createElement("span");
        text.textContent = option.textContent;
        row.append(iconEl(status), text);
        if (status) row.setAttribute("aria-label", `${option.textContent}, ${t(STATUS_WORDS[status])}`);
        const index = items.length;
        row.addEventListener("pointerenter", () => setActive(index));
        row.addEventListener("click", () => pick(index));
        items.push({ option, row });
        rows.push(row);
      }
    }
    list.replaceChildren(...rows);
    legend.replaceChildren(
      ...Object.entries(STATUS_WORDS).map(([status, words]) => {
        const part = document.createElement("span");
        const label = document.createElement("span");
        label.textContent = t(words);
        part.append(iconEl(status), label);
        return part;
      }),
    );
  };

  const place = () => {
    const box = select.getBoundingClientRect();
    const width = Math.max(box.width, Math.min(26 * 16, window.innerWidth - 16));
    const left = Math.min(box.left, window.innerWidth - width - 8);
    const below = window.innerHeight - box.bottom - 12;
    const above = box.top - 12;
    const down = below >= 240 || below >= above;
    Object.assign(menu.style, {
      left: `${Math.max(8, left)}px`,
      width: `${width}px`,
      top: down ? `${box.bottom + 4}px` : "",
      bottom: down ? "" : `${window.innerHeight - box.top + 4}px`,
      maxHeight: `${Math.max(160, down ? below : above)}px`,
    });
  };

  const open = () => {
    if (!menu.hidden || select.disabled || !select.options.length) return;
    build();
    menu.hidden = false;
    place();
    select.setAttribute("aria-expanded", "true");
    select.setAttribute("aria-controls", list.id);
    setActive(Math.max(0, items.findIndex((item) => item.option.selected)));
  };

  const close = () => {
    if (menu.hidden) return;
    menu.hidden = true;
    select.setAttribute("aria-expanded", "false");
    select.removeAttribute("aria-activedescendant");
  };

  const pick = (index) => {
    const option = items[index]?.option;
    close();
    select.focus();
    if (!option || option.value === select.value) return;
    select.value = option.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };

  // the browser's own list never opens: this one does instead
  select.addEventListener("mousedown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    select.focus();
    if (menu.hidden) open();
    else close();
  });
  select.addEventListener("keydown", (event) => {
    const opening = event.key === "Enter" || event.key === " " || event.key === "F4" || (event.altKey && event.key === "ArrowDown");
    if (menu.hidden) {
      if (opening) {
        event.preventDefault();
        open();
      }
      return; // ↑ ↓ on the closed list change the level, as before
    }
    const moves = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: items.length - 1, PageDown: active + 10, PageUp: active - 10 };
    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Escape" || (event.altKey && event.key === "ArrowUp")) {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") close();
  });
  select.addEventListener("blur", () => setTimeout(() => {
    if (!menu.contains(document.activeElement)) close();
  }, 150));
  // a tap anywhere else, or the page moving, closes it
  document.addEventListener("pointerdown", (event) => {
    if (!menu.hidden && event.target !== select && !menu.contains(event.target)) close();
  });
  window.addEventListener("resize", close);
  document.addEventListener("scroll", (event) => {
    if (!menu.contains(event.target)) close();
  }, true);
  menu.addEventListener("mousedown", (event) => event.preventDefault()); // keep the focus on the select
  select.addEventListener("change", showPicked);
  select.setAttribute("aria-haspopup", "listbox");
  select.setAttribute("aria-expanded", "false");
  return { refresh: showPicked, close };
}
