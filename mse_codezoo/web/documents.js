// The files a child edits: the program, and the helper files they add to it (moves.py). One is
// open at a time, in the Blocks and the Python pane. The others wait with everything of theirs:
// the blocks where they were left, the steps to undo, the breakpoints and the place in the code.
// A step to undo is the whole file as it was, its blocks and its code: a block moved and a line
// typed are taken back the same way, in the order they were made.

const newDocument = (name, text = "") => ({
  name, // null: the program
  text,
  sourceMap: {}, // statement id -> {line, ...} in the text
  diagnostics: [],
  points: new Set(), // breakpoints
  top: 0, // how far the code is scrolled
  kept: null, // the blocks put away (blocks.js keep)
  parsed: null, // the text read, when its blocks still have to be made from it
  trick: false, // kept in "My tricks" too (tricks.js)
  edits: 0, // an answer to an older edit is ignored
  reading: false, // an edit is being read by the engine
  now: null, // the newest step, and those before and (after an undo) behind it
  past: [],
  future: [],
});
const MOST_STEPS = 100;

// the blocks as text, to tell whether they changed; all of them moved aside together (to make
// room for the line numbers) is no change
function keyOf(blocks) {
  const tops = blocks.blocks?.blocks || [];
  const left = Math.min(...tops.map((block) => block.x || 0));
  return JSON.stringify(tops.map((block) => ({ ...block, x: Math.round((block.x || 0) - left), y: Math.round(block.y || 0) })));
}

// `from moves import hop`: the file's name in it
const importOf = (name) => new RegExp(`^(\\s*from[ \\t]+)${name}(?=[ \\t]+import\\b)`, "gm");

// the same in blocks put away; a saved block holds others in `inputs` and `next`
function renameInBlocks(node, from, to) {
  if (!node || typeof node !== "object") return;
  if (node.type === "cz_import" && node.fields?.MODULE === from) node.fields.MODULE = to;
  for (const value of Object.values(node)) renameInBlocks(value, from, to);
}

// blocks, code: the two panes' editors; names(): the animal's command names; settle(): an edit
// just made is read now, before another file opens; retype(text): the open file has this text now;
// changed(doc): a file that isn't open has another text
export function createDocuments({ blocks, code, names, settle, retype, changed }) {
  let program = newDocument(null);
  let own = new Map();
  let active = program;

  function snapshot() {
    const { state } = blocks.keep();
    return { text: active.text, sourceMap: active.sourceMap, diagnostics: active.diagnostics, blocks: state, key: keyOf(state) };
  }
  // the open file was changed: one more step. `moved`: also when its code is the same (a block
  // put elsewhere)
  function commit({ moved = false } = {}) {
    const step = snapshot();
    const { now } = active;
    if (now && (step.text !== now.text || (moved && step.key !== now.key))) {
      active.past.push(now);
      if (active.past.length > MOST_STEPS) active.past.shift();
      active.future = [];
    }
    active.now = step;
  }

  const all = () => [program, ...own.values()];
  const empty = { type: "Program", id: "program", body: [] };

  // another name in the `from … import` of these files
  function renameImports(docs, from, to) {
    for (const doc of docs) {
      const text = doc.text.replace(importOf(from), `$1${to}`);
      if (text === doc.text) continue;
      if (doc !== active) {
        doc.text = text;
        changed(doc);
        renameInBlocks(doc.kept, from, to);
        if (doc.parsed) for (const stmt of doc.parsed.program.body) if (stmt.type === "Import" && stmt.module === from) stmt.module = to;
      } else if (doc.diagnostics.some((d) => d.severity === "error") || !blocks.renameImport(from, to)) {
        retype(text); // its blocks are older than its code
      }
    }
  }

  return {
    commit,
    // the steps start here: what was before is another program
    begin() {
      Object.assign(active, { past: [], future: [], now: snapshot() });
    },
    canUndo: () => active.past.length > 0,
    canRedo: () => active.future.length > 0,
    // one step back (-1) or forward again (1); false when there is none
    step(by) {
      const [from, to] = by < 0 ? [active.past, active.future] : [active.future, active.past];
      if (!from.length) return false;
      to.push(active.now);
      const step = from.pop();
      const old = active.text;
      Object.assign(active, { now: step, text: step.text, sourceMap: step.sourceMap, diagnostics: step.diagnostics, reading: false });
      active.edits += 1;
      code.setText(step.text);
      code.caretAfterChange(old);
      blocks.restore({ state: step.blocks });
      return true;
    },

    get program() {
      return program;
    },
    get active() {
      return active;
    },
    names: () => [...own.keys()],
    has: (name) => own.has(name),
    alive: (doc) => all().includes(doc),
    get: (name) => own.get(name),
    // what a run sends: {name: Python}
    modules: () => Object.fromEntries([...own.values()].map((doc) => [doc.name, doc.text])),
    hasBreakpoint(name, line) {
      const doc = name ? own.get(name) : program;
      return Boolean(doc && (doc === active ? code.breakpoints : doc.points).has(line));
    },

    // another level: an empty program, without files
    reset() {
      program = active = newDocument(null);
      own = new Map();
    },

    open(name) {
      const doc = own.get(name) || program;
      if (doc === active) return;
      settle();
      active.kept = blocks.keep();
      active.points = code.breakpoints;
      active.top = code.textarea.scrollTop;
      active = doc;
      code.setBreakpoints([]);
      code.setText(doc.text);
      code.setBreakpoints(doc.points);
      code.textarea.scrollTop = doc.top;
      if (doc.parsed) blocks.load(doc.parsed.program, names(), doc.text, doc.parsed.positions);
      else if (doc.kept) blocks.restore(doc.kept);
      else blocks.load(empty, names(), "", {});
      doc.parsed = null;
      doc.kept = null;
      commit(); // its first step, or what the engine answered while it was away
    },

    // `parsed`: the engine's reading of the text, for a file that isn't empty
    add(name, text = "", parsed = null) {
      const doc = newDocument(name, text);
      if (parsed) {
        doc.diagnostics = parsed.diagnostics;
        doc.sourceMap = parsed.ok ? parsed.positions : {};
        doc.parsed = parsed.ok && parsed.program ? parsed : null;
      }
      own.set(name, doc);
      return doc;
    },

    // the file isn't open (filetabs.js shows the program first)
    remove: (name) => own.delete(name),

    // a new name, also in every `from … import` of the program and the other files
    rename(from, to) {
      own = new Map([...own].map(([name, doc]) => (name === from ? [to, Object.assign(doc, { name: to })] : [name, doc])));
      // the steps too: an undo must not bring the old name back
      for (const doc of all()) {
        for (const step of [doc.now, ...doc.past, ...doc.future].filter(Boolean)) {
          step.text = step.text.replace(importOf(from), `$1${to}`);
          renameInBlocks(step.blocks, from, to);
          step.key = keyOf(step.blocks);
        }
      }
      renameImports(all(), from, to);
    },

    // the program brings its commands from another file now (a copy of the level's)
    redirect: (from, to) => renameImports([program], from, to),
  };
}
