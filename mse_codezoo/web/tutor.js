// Tutorial videos (`codezoo tutorial`, tutorial.py). With ?tutor in the address the page
// takes no player (nothing is saved) and offers the recorder window.__tutor: where things
// are on the screen, when a run is over, and the narrator's voice as WAV sound. The
// recorder moves the real mouse, so blocks are dragged and dropped as a child would; a
// drawn cursor shows where it is, since a recorded browser draws none.

import { synthesize } from "./speech.js";

const ARROW = `<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
  <path d="M4 2 L4 22 L9.5 17 L13.5 26 L17 24.5 L13 15.8 L20.5 15.8 Z"
        fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

function makeCursor() {
  const style = document.createElement("style");
  style.textContent = `
    #cz-tutor-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none;
      transform: translate(-100px, -100px); filter: drop-shadow(1px 2px 2px rgba(0,0,0,.35)); }
    #cz-tutor-cursor.down svg { transform: scale(.88); transform-origin: 4px 2px; }
    .cz-tutor-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 36px; height: 36px;
      margin: -18px 0 0 -18px; border-radius: 50%; border: 3px solid #ffb703; animation: cz-tutor-ripple .55s ease-out forwards; }
    @keyframes cz-tutor-ripple { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.4); opacity: 0; } }
    body.cz-tutor, body.cz-tutor * { cursor: none !important; }`;
  document.head.append(style);
  const cursor = document.createElement("div");
  cursor.id = "cz-tutor-cursor";
  cursor.innerHTML = ARROW;
  document.body.append(cursor);
  document.body.classList.add("cz-tutor");
  // capture phase on window: seen before Blockly's own handlers can stop it
  const at = (event) => (cursor.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`);
  window.addEventListener("pointermove", at, true);
  window.addEventListener("pointerdown", (event) => {
    at(event);
    cursor.classList.add("down");
    const ripple = document.createElement("div");
    ripple.className = "cz-tutor-ripple";
    ripple.style.left = `${event.clientX}px`;
    ripple.style.top = `${event.clientY}px`;
    document.body.append(ripple);
    setTimeout(() => ripple.remove(), 600);
  }, true);
  window.addEventListener("pointerup", () => cursor.classList.remove("down"), true);
}

const box = (node) => {
  const r = node.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

// a block's own shape, without the blocks inside it or below it (a loop's top bar)
function blockBox(block) {
  const path = block.getSvgRoot().querySelector(":scope > .blocklyPath");
  const whole = box(block.getSvgRoot());
  if (!path) return whole;
  const own = box(path);
  // a C-shaped block (a loop) covers what it holds: its top bar is the part to grab
  const bar = block.inputList.find((input) => input.connection?.type === 3 /* NEXT_STATEMENT */)
    ? Math.min(own.h, 48 * block.workspace.scale)
    : own.h;
  return { x: own.x, y: own.y, w: own.w, h: bar };
}

const isReal = (block) => !block.isInFlyout && !block.isInsertionMarker?.();

export function setupTutor({ state, blocks, goalSpeech }) {
  makeCursor();
  const workspace = blocks.workspace;
  // bigger blocks than on a desk: a video is watched smaller than the screen it shows
  // (?blocks=1.1 in the address; the page's own start is 0.8)
  const params = new URLSearchParams(location.search);
  const scale = Number(params.get("blocks"));
  if (scale > 0) workspace.setScale(scale);
  // how fast the animal moves: the Speed slider, as if moved by hand (?speed=1..5)
  const speed = document.getElementById("speed");
  if (params.get("speed") && speed) {
    speed.value = params.get("speed");
    speed.dispatchEvent(new Event("input"));
  }

  // the program scrolled so that this part of it is in view, with a little room around it
  function reveal(measure) {
    const area = box(workspace.getParentSvg());
    const left = area.x + (workspace.getFlyout()?.isVisible() ? workspace.getFlyout().getWidth() : 0);
    const part = measure();
    let dx = 0;
    let dy = 0;
    if (part.x + part.w > area.x + area.w - 24) dx = area.x + area.w - 24 - (part.x + part.w);
    if (part.x + dx < left + 24) dx = left + 24 - part.x;
    if (part.y + part.h > area.y + area.h - 24) dy = area.y + area.h - 24 - (part.y + part.h);
    if (part.y + dy < area.y + 24) dy = area.y + 24 - part.y;
    if (!dx && !dy) return part;
    workspace.scroll(workspace.scrollX + dx, workspace.scrollY + dy);
    return measure();
  }

  function findBlock(type, nth = 0) {
    const found = workspace.getAllBlocks(true).filter((b) => isReal(b) && b.type === type);
    if (!found.length) throw new Error(`no block of type ${type} in the program`);
    return found.at(nth);
  }

  // a block in the Blocks bar, scrolled into view first when it is below the bar's edge
  function paletteBox(type) {
    const flyout = workspace.getFlyout()?.getWorkspace();
    const found = flyout?.getTopBlocks(true).find((b) => b.type === type);
    if (!found) throw new Error(`no block of type ${type} in the palette`);
    const area = box(workspace.getParentSvg());
    const own = blockBox(found);
    if (own.y < area.y || own.y + own.h > area.y + area.h - 12) {
      const metrics = flyout.getMetricsManager().getContentMetrics();
      const y = found.getRelativeToSurfaceXY().y * flyout.scale - metrics.top - area.h / 3;
      flyout.scrollbar?.set(0, Math.max(0, y));
      return blockBox(found);
    }
    return own;
  }

  // a block's editable field: the one named, else the first; `input` looks inside the
  // block plugged into that input (a loop's count is a number block in COUNT)
  function fieldBox(block, { input, field }) {
    let owner = block;
    if (input) {
      owner = block.getInput(input)?.connection?.targetBlock();
      if (!owner) throw new Error(`nothing in input ${input} of ${block.type}`);
    }
    const fields = owner.inputList.flatMap((i) => i.fieldRow).filter((f) => f.EDITABLE && f.isVisible());
    const chosen = field ? fields.find((f) => f.name === field) : fields[0];
    if (!chosen) throw new Error(`no editable field ${field || ""} on ${owner.type}`);
    return box(chosen.getSvgRoot());
  }

  // Where a target is on the screen, as {x, y, w, h}. A target is one of:
  //   {"button": "run"}                      a button (its element id)
  //   {"element": "#stage"}                  any element, by CSS selector
  //   {"block": "cz_repeat", "nth": 0}       a block of the program (nth: -1 = the last)
  //     + "input": "COUNT" / "field": "NUM"  ... one of its editable fields
  //   {"palette": "cz_step"}                 a block in the Blocks bar
  //   {"workspace": true}                    an empty spot in the program (the first block)
  //   {"below": "cz_grab"}                   the spot just under a block, to drop one there
  function locate(target) {
    if (target.button) return box(document.getElementById(target.button));
    if (target.element) {
      const node = document.querySelector(target.element);
      if (!node) throw new Error(`nothing matches ${target.element}`);
      return box(node);
    }
    if (target.palette) return paletteBox(target.palette);
    if (target.workspace) {
      // an empty spot in the program, right of the Blocks bar: where the first block goes
      const area = box(workspace.getParentSvg());
      const flyout = workspace.getFlyout();
      const right = area.x + (flyout?.isVisible() ? flyout.getWidth() : 0); // the bar is on the left
      return { x: right + 70, y: area.y + 40, w: 0, h: 0 };
    }
    if (target.below) {
      const block = findBlock(target.below, target.nth ?? -1);
      let last = block;
      while (last.getNextBlock()) last = last.getNextBlock();
      // room for the block that will land under it
      const own = reveal(() => {
        const b = blockBox(last);
        return { ...b, h: b.h * 2 };
      });
      return { x: own.x, y: own.y + own.h / 2, w: own.w, h: 0 };
    }
    if (target.block) {
      const block = findBlock(target.block, target.nth ?? 0);
      if (target.input || target.field) return reveal(() => fieldBox(block, target));
      return reveal(() => blockBox(block));
    }
    throw new Error(`unknown target ${JSON.stringify(target)}`);
  }

  let audio = null;
  window.__tutor = {
    ready: () => Boolean(state.level) && Boolean(workspace.getFlyout()?.getWorkspace()?.getTopBlocks(false).length),
    level: () => state.level?.id || null,
    goal: () => goalSpeech(),
    locate,
    // the program is still running (or waiting for the engine) after ▶ Run
    running: () => state.playing || !state.run || state.stepIndex < (state.run.steps?.length ?? 0),
    solved: () => Boolean(state.run?.check?.solved),
    code: () => state.text,
    // the narrator: a WAV as base64 (null: no natural voice for this language)
    async voice(text) {
      const wav = await synthesize(text);
      if (!wav) return null;
      const bytes = new Uint8Array(await wav.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    },
    // play it too, for whoever watches the recording happen (a video records no sound)
    play(base64) {
      audio?.pause();
      audio = new Audio(`data:audio/wav;base64,${base64}`);
      audio.play().catch(() => {});
    },
  };
}
