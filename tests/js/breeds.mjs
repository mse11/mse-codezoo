// The saved looks (web/breeds.js), with a small stand-in for the browser. Prints JSON.
//   node breeds.mjs <path to breeds.js as a .mjs beside an i18n.js stand-in>
import { pathToFileURL } from "node:url";

const store = new Map([
  ["codezoo.breeds", JSON.stringify({ unicorn: "frost", horse: "gone" })],
  ["codezoo.breeds.p1", JSON.stringify({ horse: "cocoa" })],
]);
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
globalThis.window = new EventTarget();
globalThis.CustomEvent ??= class extends Event {};

const { breedOf, setBreed, setBreedPlayer } = await import(pathToFileURL(process.argv[2]).href);
const out = { atLoad: breedOf("unicorn"), unknown: breedOf("horse"), noLooks: breedOf("monkey") };
setBreedPlayer("p1");
out.player = [breedOf("horse"), breedOf("unicorn")];
setBreed("unicorn", "coral");
setBreedPlayer(null);
out.guest = breedOf("unicorn");
setBreedPlayer("p1");
out.kept = [breedOf("horse"), breedOf("unicorn")];
console.log(JSON.stringify(out));
