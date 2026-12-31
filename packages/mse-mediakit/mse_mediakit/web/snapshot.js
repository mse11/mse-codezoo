// A still copy of this page, to show it to somebody else (viewer.js) without asking to share
// the screen: a browser asks every time, only on a safe address, and tablets can't share at
// all. The page's elements are copied as they are now: typed values (never passwords), picked
// options, open dialogs, scroll positions; each <canvas> becomes a picture of itself. Scripts
// are left out, and so is what isn't on screen (closed dialogs, hidden parts, the options of a
// closed menu), to keep it small.
// The copy's stylesheets and pictures are links as on this page, so whoever looks at it needs
// the same server. Sending the copy, and who may see it, is up to the app.

const DROP = new Set(["SCRIPT", "NOSCRIPT", "TEMPLATE", "IFRAME", "OBJECT", "EMBED", "AUDIO", "VIDEO"]);

// `frames`: canvas -> picture (a data URL) for canvases that can't be read at any moment
export function pageSnapshot(frames = new Map()) {
  const page = document.documentElement;
  const copy = page.cloneNode(true);
  const originals = [page, ...page.querySelectorAll("*")];
  const copies = [copy, ...copy.querySelectorAll("*")];
  const drop = [];
  for (let i = 0; i < originals.length; i += 1) {
    const from = originals[i];
    const to = copies[i];
    if (!to) break;
    if (DROP.has(from.tagName) || (from.tagName === "LINK" && from.rel !== "stylesheet")) {
      drop.push(to);
      continue;
    }
    if (from.hidden || (from.tagName === "DIALOG" && !from.open)) {
      drop.push(to);
      continue;
    }
    for (const attr of [...to.attributes]) {
      if (attr.name.startsWith("on")) to.removeAttribute(attr.name); // no scripts in the copy
    }
    if (from.scrollTop || from.scrollLeft) to.dataset.snapScroll = `${from.scrollTop},${from.scrollLeft}`;
    switch (from.tagName) {
      case "CANVAS":
        to.replaceWith(canvasPicture(from, frames.get(from)));
        break;
      case "INPUT":
        if (from.type === "checkbox" || from.type === "radio") to.toggleAttribute("checked", from.checked);
        else if (from.type !== "password" && from.type !== "file") to.setAttribute("value", from.value);
        break;
      case "TEXTAREA":
        to.textContent = from.value;
        break;
      case "SELECT":
        // a closed menu shows only what is picked
        for (const option of [...to.options]) {
          if (option.value !== from.value) option.remove();
          else option.setAttribute("selected", "");
        }
        break;
      case "DIALOG":
        to.setAttribute("open", "");
        // a dialog opened over the page sits in the middle of the screen, above everything
        if (from.matches(":modal")) to.dataset.snapModal = "";
        break;
    }
  }
  for (const node of drop) node.remove();
  const style = document.createElement("style");
  style.textContent =
    "[data-snap-modal]{position:fixed;inset:0;margin:auto;z-index:2147483647;" +
    "box-shadow:0 0 0 100vmax rgba(0,0,0,.45)}" +
    "*,*::before,*::after{animation:none!important;transition:none!important}";
  copy.querySelector("head")?.append(style);
  return {
    html: `<!DOCTYPE html>${copy.outerHTML}`,
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

function canvasPicture(canvas, frame) {
  const img = document.createElement("img");
  try {
    const picture = frame || canvas.toDataURL("image/webp", 0.75);
    if (picture.startsWith("data:image/")) img.src = picture;
  } catch {
    // a canvas that can't be read: an empty space of its size
  }
  img.className = canvas.className;
  const style = canvas.getAttribute("style");
  if (style) img.setAttribute("style", style);
  img.style.width = `${canvas.clientWidth}px`;
  img.style.height = `${canvas.clientHeight}px`;
  img.alt = "";
  return img;
}
