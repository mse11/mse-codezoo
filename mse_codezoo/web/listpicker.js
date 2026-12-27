// A drop-down list opened by voice: the browser's own list can't be numbered or pressed by a
// page, so the same choices open as buttons in a dialog, where they get numbers (numbers.js).
// The <select> stays the source of truth: a choice sets its value and fires "change", as
// picking there would. A long list (the levels) shows one chapter at a time.
import { t } from "./i18n.js";

const LONG = 50; // choices; more don't fit under numbers said in sentences

// "m01-l07b" -> "m01": the levels of one chapter; a value without one is its own
export const chapterOf = (value) => /^(.+)-[^-]+$/.exec(value)?.[1] ?? value;

// [{key, options}] in the order of the list, each option once (a level can be in the list
// twice: in "Today" and with the others)
export function chaptersOf(options) {
  const chapters = new Map();
  const seen = new Set();
  for (const option of options) {
    if (!option.value || seen.has(option.value)) continue;
    seen.add(option.value);
    const key = chapterOf(option.value);
    if (!chapters.has(key)) chapters.set(key, []);
    chapters.get(key).push(option);
  }
  return [...chapters].map(([key, inside]) => ({ key, options: inside }));
}

let dialog = null;

// the choices are open now
export const listOpen = () => Boolean(dialog?.open);

function button(text, onClick, attrs = {}) {
  const one = document.createElement("button");
  one.type = "button";
  one.textContent = text;
  one.addEventListener("click", onClick);
  for (const [name, value] of Object.entries(attrs)) one.setAttribute(name, value);
  return one;
}

// opens the list's choices; onToggle(): it opened or closed
export function openList(select, { onToggle = () => {} } = {}) {
  if (select.disabled || !select.options.length) return false;
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "list-picker";
    dialog.className = "dialog list-picker";
    dialog.setAttribute("aria-labelledby", "list-picker-title");
    document.body.append(dialog);
  }
  const top = document.createElement("div");
  top.className = "dialog-top";
  const title = document.createElement("h2");
  title.id = "list-picker-title";
  title.textContent = select.getAttribute("aria-label") || select.title || "";
  top.append(title, button(`✕ ${t("Close")}`, () => dialog.close()));
  const body = document.createElement("div");
  body.className = "list-picker-body";

  const pick = (option) => {
    dialog.close();
    if (option.value === select.value) return;
    select.value = option.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const choice = (option) => {
    const one = button(option.textContent.trim(), () => pick(option), { "aria-pressed": String(option.value === select.value) });
    one.disabled = option.disabled;
    // said when it is picked: "m01-l03 · Okolo skaly" by its name only
    one.dataset.said = one.textContent.split(" · ").at(-1);
    return one;
  };
  const show = (...parts) => {
    body.replaceChildren(...parts);
    dialog.scrollTop = 0;
    body.scrollTop = 0;
  };
  const chapters = select.options.length > LONG ? chaptersOf([...select.options]) : [];
  const showChapters = () =>
    show(
      ...chapters.map((chapter) =>
        button(`${chapter.options[0].textContent.trim()} … (${chapter.options.length})`, () => showChapter(chapter), {
          "aria-pressed": String(chapter.options.some((option) => option.value === select.value)),
        }),
      ),
    );
  const showChapter = (chapter) => show(button(`↑ ${t("All chapters")}`, showChapters, { class: "list-picker-up" }), ...chapter.options.map(choice));

  if (chapters.length > 1) {
    const here = chapters.find((chapter) => chapter.options.some((option) => option.value === select.value));
    if (here) showChapter(here);
    else showChapters();
  } else {
    show(
      ...[...select.children].flatMap((child) => {
        if (child.tagName !== "OPTGROUP") return [choice(child)];
        const head = document.createElement("h3");
        head.textContent = child.label;
        return [head, ...[...child.children].map(choice)];
      }),
    );
  }
  dialog.replaceChildren(top, body);
  dialog.onclose = onToggle;
  dialog.showModal();
  onToggle();
  return true;
}
