// The files being edited and their steps to undo (web/documents.js), with stand-ins for the two
// panes. Prints its answers as JSON for tests/test_own_files.py.
import { createDocuments } from "../../mse_codezoo/web/documents.js";

let state = { blocks: { blocks: [] } };
const block = (type, x, y, fields) => ({ type, x, y, fields });
const blocks = {
  keep: () => ({ state: structuredClone(state), scroll: [0, 0] }),
  restore: (kept) => (state = structuredClone(kept.state)),
  load: () => (state = { blocks: { blocks: [] } }),
  renameImport: () => false,
};
const code = { text: "", breakpoints: new Set(), textarea: { scrollTop: 0 }, setText: (text) => (code.text = text), setBreakpoints: (lines) => (code.breakpoints = new Set(lines)), caretAfterChange() {} };
const docs = createDocuments({ blocks, code, names: () => ({}), settle() {}, retype: (text) => (docs.active.text = text), changed() {} });
const put = (text, tops, how) => {
  docs.active.text = text;
  if (tops) state = { blocks: { blocks: tops } };
  docs.commit(how);
};
const now = () => [docs.active.text, state.blocks.blocks.length];
const step = (by) => [docs.step(by), ...now()];

docs.begin();
const out = { start: [docs.canUndo(), docs.canRedo()] };
put("step(1)\n", [block("cz_step", 64, 24)]); // typed
put("step(1)\ngrab()\n", [block("cz_step", 64, 24), block("cz_grab", 64, 90)], { moved: true }); // blocks
put("step(1)\ngrab()\n", [block("cz_step", 80, 24), block("cz_grab", 80, 90)], { moved: true }); // all aside
out.back = [step(-1), step(-1), step(-1)];
out.again = [step(1), step(1), step(1)];
step(-1);
put("step(1)\nhop()\n", [block("cz_step", 64, 24), block("cz_call", 64, 90)], { moved: true });
out.newChange = [docs.canRedo(), step(-1)[1]];

// each file has its own steps, and a new name of a file is also in the steps before
put("from moves import go\n", [block("cz_import", 64, 24, { MODULE: "moves" })]);
put("from moves import go\ngo()\n", [block("cz_import", 64, 24, { MODULE: "moves" }), block("cz_call", 64, 90)]);
docs.add("moves");
docs.open("moves");
out.ownStart = [docs.canUndo(), docs.active.text];
put("def go():\n    grab()\n", [block("cz_def", 64, 24)]);
out.own = step(-1);
docs.rename("moves", "jumps");
docs.open(null);
out.renamed = [now()[0], step(-1)[1], state.blocks.blocks[0].fields.MODULE, docs.names()];
for (let i = 0; i < 150; i++) put(`step(${i})\n`);
let steps = 0;
while (docs.step(-1)) steps += 1;
out.most = steps;
console.log(JSON.stringify(out));
