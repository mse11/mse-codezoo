// Plugins' part of the main page (plugins.py): each one's module is loaded once the page has
// started, and gets a few things it may do. A plugin that fails is told in the browser's
// console; the game goes on without it.
//
//   export function setup(codezoo) {}
//     codezoo.lang()         the page's language ("en", "sk"); "codezoo-lang" on window says
//                            that it changed
//     codezoo.addForGrownUps({title, text, label, href})
//                            a part in the Grown-ups area (behind the gate) with one link.
//                            Each text is {en: "…", sk: "…"}; href is relative to the plugin

import { lang } from "./i18n.js";

const $ = (id) => document.getElementById(id);

export async function loadPlugins() {
  let list = [];
  try {
    const response = await fetch("plugins/index.json");
    if (response.ok) list = await response.json();
  } catch {
    return; // offline before the list was kept: no plugins this time
  }
  for (const { name, module } of list) {
    try {
      const address = new URL(module, document.baseURI).href;
      const plugin = await import(address);
      await plugin.setup?.(toolsFor(name, address));
    } catch (error) {
      console.error(`The plugin ${name} was left out:`, error);
    }
  }
}

const pick = (text) => (typeof text === "string" ? text : text?.[lang()] ?? text?.en ?? "");

function toolsFor(name, base) {
  return {
    lang,
    addForGrownUps({ title, text, label, href }) {
      const section = document.createElement("section");
      section.dataset.plugin = name;
      const [heading, about, link] = ["h3", "p", "a"].map((tag) => document.createElement(tag));
      link.target = "_blank";
      link.rel = "noopener";
      const write = () => {
        heading.textContent = pick(title);
        about.textContent = pick(text);
        link.textContent = pick(label);
        const address = new URL(href, base);
        address.searchParams.set("lang", lang());
        link.href = address.href;
      };
      write();
      window.addEventListener("codezoo-lang", write);
      section.append(heading, about, link);
      $("grownup-panel").querySelector(".support").before(section);
    },
  };
}
