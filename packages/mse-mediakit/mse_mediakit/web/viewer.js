// Shows the page copies of snapshot.js, one after another, in frames that run no scripts.
// A new copy loads in the hidden frame and takes the shown one's place once it is drawn, so
// the picture doesn't flash. It is scaled down to fit the box, in the middle.
//
// `box`: an element with a size of its own; hidden until the first copy is there. show() gives
// a promise of true once this copy is the one shown, or false when a newer one or clear()
// came first.
export function createViewer(box) {
  Object.assign(box.style, { position: "relative", overflow: "hidden" });
  const frames = [0, 1].map(() => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-same-origin"); // no scripts; its scroll can be set from here
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    Object.assign(frame.style, {
      position: "absolute", top: "0", left: "0", border: "0", transformOrigin: "0 0",
      visibility: "hidden", pointerEvents: "none", background: "var(--bg, #fff)",
    });
    return frame;
  });
  box.replaceChildren(...frames);
  let [shown, spare] = frames;
  let size = null; // of the copy that is shown
  let turn = 0;
  let drop = () => {}; // tells the show() still waiting that it isn't wanted any more

  function fit(frame) {
    const w = size.width || 1024;
    const h = size.height || 768;
    frame.style.width = `${w}px`;
    frame.style.height = `${h}px`;
    const scale = Math.min(1, box.clientWidth / w, box.clientHeight / h);
    frame.style.transform = `translate(${Math.max(0, (box.clientWidth - w * scale) / 2)}px, 0) scale(${scale})`;
  }
  new ResizeObserver(() => {
    if (!box.hidden && size) fit(shown);
  }).observe(box);

  return {
    // copy: {html, width, height} of pageSnapshot()
    show(copy) {
      drop();
      turn += 1;
      const mine = turn;
      return new Promise((resolve) => {
        drop = () => resolve(false);
        spare.onload = () => {
          if (mine !== turn || spare.contentDocument?.URL !== "about:srcdoc") return;
          size = { width: copy.width, height: copy.height };
          box.hidden = false; // a hidden box has no size to fit
          restoreScroll(spare.contentDocument);
          fit(spare);
          spare.style.visibility = "visible";
          shown.style.visibility = "hidden";
          [shown, spare] = [spare, shown];
          resolve(true);
        };
        spare.srcdoc = copy.html;
      });
    },
    // nothing to show, and nothing of the last copy left
    clear() {
      drop();
      turn += 1;
      size = null;
      box.hidden = true;
      for (const frame of frames) {
        frame.onload = null;
        frame.style.visibility = "hidden";
        frame.removeAttribute("srcdoc");
      }
    },
  };
}

// parts that were scrolled (snapshot.js marks them)
function restoreScroll(doc) {
  for (const node of doc?.querySelectorAll("[data-snap-scroll]") || []) {
    const [top, left] = node.dataset.snapScroll.split(",").map(Number);
    node.scrollTop = top;
    node.scrollLeft = left;
  }
}
