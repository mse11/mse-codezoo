// What the code pane suggests (web/complete.js), for tests/test_complete.py.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mse_codezoo", "web");
const { DOTTED, ROWS, VALUES, filled, suggest } = await import(pathToFileURL(path.join(web, "complete.js")).href);

const words = {
  step: "krok", grab: "chyť", for_range: "opakuj krát", if: "ak", if_else: "ak inak", is_blocked: "zatarasené?",
  item_here: "niečo tu", logic: "a", or: "alebo", append: "pridaj", print: "vypíš", not: "nie",
};
const blocks = Object.entries(words).map(([key, said]) => ({ key, words: said }));
// "|" is the cursor
const codes = (text, empty = false) => {
  const at = text.indexOf("|");
  const found = suggest({ text: text.replace("|", ""), at, blocks, names: { grab: "catch" }, lang: "sk", empty });
  return found && found.items.map((one) => one.code);
};
const asked = [
  "st|", "kr|", "ca|", "gr|", "ju|", "e|", "step|(1)", "# st|", 'print("st|")', '"""a\nst|', "def st|",
  "fruits = []\nfr|", "fruits = []\nfruits.a|", "def hop(n):\n    step(n)\nho|", "fr|", "if z|:", "if za|:",
];
process.stdout.write(
  JSON.stringify({
    typed: Object.fromEntries(asked.map((text) => [text, codes(text)])),
    hole: { question: codes("if |:", true), joined: codes("if item_here() |:", true) },
    filled: filled("if ‹›:\n    ", "    "),
    rows: ROWS,
    values: VALUES,
    dotted: DOTTED,
  }),
);
