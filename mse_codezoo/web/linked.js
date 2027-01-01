// 🔗 Blocks and Python side by side: the same place of the program in both. A click on a block
// marks its line of Python, the cursor on a line marks its block, and when one of them scrolls
// the other shows the same lines. The program itself is always one (app.js blocksChanged,
// codeChanged): the button switches off only this following, so that two places of a long
// program can be looked at together.
//
// Only the pane the child uses leads. What the other one does because of it never comes back.

const KEY = "codezoo.linked";

// anchors: [{line, y}], where each line with a block starts among the blocks, top to bottom; the
// last one is the end of the program. Lines between two of them (comments, empty lines) are
// shared out evenly.
function between(anchors, from, to, value) {
  if (!anchors.length) return null;
  const last = anchors.length - 1;
  if (value <= anchors[0][from]) return anchors[0][to];
  if (value >= anchors[last][from]) return anchors[last][to];
  const i = anchors.findIndex((one) => one[from] > value);
  const [a, b] = [anchors[i - 1], anchors[i]];
  return a[to] + ((value - a[from]) / (b[from] - a[from])) * (b[to] - a[to]);
}
export const lineAt = (anchors, y) => between(anchors, "y", "line", y);
export const placeOf = (anchors, line) => between(anchors, "line", "y", line);

// in the order of the lines; a block that lies higher than the lines before it (a program in
// two columns) has no place of its own
export function inOrder(places) {
  const out = [];
  for (const one of [...places].sort((a, b) => a.line - b.line || a.y - b.y)) {
    const before = out.at(-1);
    if (!before || (one.line > before.line && one.y > before.y)) out.push(one);
  }
  return out;
}

// Where the follower goes so that both show the same part. leader and follower: {top, height,
// start, end} (what is seen, and all there is, each in its own measure); across(place): the
// leader's measure to the follower's. At its start the leader's first line counts, at its end its
// last one, so both reach their ends together. Gives the follower's top, or null: nothing to scroll.
export function follow(leader, follower, across) {
  const spare = follower.end - follower.start - follower.height;
  if (spare <= 0) return null;
  const way = leader.end - leader.start - leader.height;
  const part = way > 0 ? Math.max(0, Math.min(1, (leader.top - leader.start) / way)) : 0;
  const same = across(leader.top + part * leader.height);
  if (same === null) return null;
  return Math.max(follower.start, Math.min(follower.start + spare, same - part * follower.height));
}

// blocks, code: blocks.js createWorkspace, code.js CodeView; places: {blocks, code}, their panes;
// busy(): a program plays, ▶ leads both; off(): not for now (Cub mode)
export function linkPanes({ button, blocks, code, places, busy, off }) {
  let on = true;
  try {
    on = localStorage.getItem(KEY) !== "off";
  } catch {
    // storage blocked: on
  }
  let picked = null; // the block picked now
  let leader = null; // "blocks" or "code": the pane used last; null: something else on the page
  const both = () => Boolean(places.blocks.offsetParent && places.code.offsetParent);
  const linked = () => on && both() && !off();

  for (const type of ["pointerdown", "wheel", "keydown"]) {
    document.addEventListener(
      type,
      (event) => {
        leader = Object.keys(places).find((name) => places[name].contains(event.target)) ?? null;
      },
      { capture: true, passive: true },
    );
  }

  function clear() {
    picked = null;
    code.point(0);
    blocks.point(null);
  }

  // a block picked among the blocks (null: none)
  const showPicked = (id) => {
    picked = id;
    if (leader === "code" || !linked()) return;
    const line = id ? blocks.lineOf(id) : 0;
    blocks.point(null); // it is picked: that shows it
    code.point(line || 0);
  };
  blocks.onSelect(showPicked);

  // the cursor on another line of the Python
  const showCaret = (line) => {
    if (leader !== "code" || !linked()) return;
    const id = blocks.blockAt(line);
    code.point(id ? line : 0);
    blocks.point(id);
    if (id && !busy()) blocks.reveal(id);
  };
  code.onCaret(showCaret);

  const measures = {
    blocks: () => blocks.view(),
    code: () => code.view(),
  };
  const scrolled = (name) => {
    if (leader !== name || busy() || !linked()) return;
    const anchors = inOrder(blocks.anchors());
    if (anchors.length < 2) return;
    const other = name === "blocks" ? "code" : "blocks";
    const across = name === "blocks" ? (y) => lineAt(anchors, y) : (line) => placeOf(anchors, line);
    const top = follow(measures[name](), measures[other](), across);
    if (top !== null) (other === "code" ? code : blocks).showFrom(top);
  };
  blocks.onScroll(() => scrolled("blocks"));
  code.onScroll(() => scrolled("code"));

  const show = () => {
    button.hidden = !both() || off();
    button.setAttribute("aria-pressed", String(on));
  };
  button.addEventListener("click", () => {
    on = !on;
    try {
      localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      // storage blocked: until the page is closed
    }
    if (!on) clear();
    show();
  });
  const seen = new ResizeObserver(show); // a pane shown or hidden
  for (const place of Object.values(places)) seen.observe(place);
  show();
  return {
    clear,
    show,
    // typed in the code: the cursor's block again
    typed: () => showCaret(code.caretLine),
    // the blocks changed, and the lines with them
    picked: () => showPicked(picked),
    // scrolled by voice ("posuň dole"): this pane leads
    lead(name) {
      leader = name;
    },
  };
}
