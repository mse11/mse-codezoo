// The medals' rules (web/medals.js) for tests/test_medals.py. Run: node medals.mjs
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "mse_codezoo", "web");
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.document = { documentElement: { dataset: {}, lang: "en" } };
const { levelNumber, medalName, medalOf } = await import(pathToFileURL(path.join(web, "medals.js")).href);

const levels = [undefined, { solved: false, stars: 2 }, { solved: true, stars: 0 }, { solved: true, stars: 1 }, { solved: true, stars: 2 }, { solved: true, stars: 3 }];
console.log(JSON.stringify({
  medals: levels.map(medalOf),
  names: [0, 1, 2, 3].map(medalName),
  numbers: [levelNumber("m02-l04", 9), levelNumber("m01-l10", 1), levelNumber("fox-pounce", 7)],
}));
