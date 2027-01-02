// The code pane: a textarea with line numbers, a line highlight and Python colours
// (syntax.js draws the coloured text just under the textarea's transparent letters).
// In Cub mode (phase 7) the lines are tinted in their block's colour, with a bar whose
// pattern names the family too (colour is never the only signal); new lines glow.
// The debugger adds a step arrow ▶ beside the line number of the marked line, which (as in
// an IDE's debugger) is the line that runs next; and
// "show values": the newest values of each line written after its code (debug.js).

import { Completer } from "./complete.js";
import { colourTextarea, setCommandNames } from "./syntax.js";

const CURLY_QUOTES = /[“”„‟″‘’‚‛′]/;
const straightQuotes = (text) => text.replace(/[“”„‟″]/g, '"').replace(/[‘’‚‛′]/g, "'");

export class CodeView {
  constructor({ textarea, gutter, mark, onInput, onLineTap, complete }) {
    this.textarea = textarea;
    this.gutter = gutter;
    this.mark = mark;
    this.markedLine = 0;
    this.tintList = [];
    this.tintLayer = document.createElement("div");
    this.tintLayer.className = "code-tints";
    this.tintLayer.setAttribute("aria-hidden", "true");
    mark.parentElement.insertBefore(this.tintLayer, mark);
    const arrow = (kind, symbol) => {
      const node = document.createElement("span");
      node.className = `step-arrow ${kind}`;
      node.textContent = symbol;
      node.hidden = true;
      node.setAttribute("aria-hidden", "true");
      gutter.parentElement.insertBefore(node, gutter);
      return node;
    };
    this.pointer = arrow("next", "▶");
    // breakpoints: a click on a line number puts a red dot there; Run pauses before that line
    this.breakpoints = new Set();
    this.dots = document.createElement("div");
    this.dots.className = "breakpoint-dots";
    this.dots.setAttribute("aria-hidden", "true");
    gutter.parentElement.insertBefore(this.dots, gutter);
    gutter.addEventListener("click", (event) => {
      const style = getComputedStyle(textarea);
      const y = event.clientY - gutter.getBoundingClientRect().top - parseFloat(style.paddingTop) + textarea.scrollTop;
      const line = Math.floor(y / parseFloat(style.lineHeight)) + 1;
      if (line < 1 || line > textarea.value.split("\n").length) return;
      if (this.breakpoints.has(line)) this.breakpoints.delete(line);
      else this.breakpoints.add(line);
      this.renderDots();
    });
    this.values = new Map();
    this.valuesNow = 0;
    this.valueLayer = document.createElement("div");
    this.valueLayer.className = "code-values";
    this.valueLayer.setAttribute("aria-hidden", "true");
    textarea.parentElement.insertBefore(this.valueLayer, textarea);
    this.colours = colourTextarea(textarea);
    // a tap (or the cursor) on a line: which line, for its block to wiggle
    const tapped = () => {
      const line = textarea.value.slice(0, textarea.selectionStart).split("\n").length;
      onLineTap?.(line);
    };
    textarea.addEventListener("click", tapped);
    textarea.addEventListener("input", () => {
      // curly quotes (“ ” „ ‘ ’ ‚: a keyboard's or a text editor's) aren't Python's: each
      // becomes its straight quote, one character for one, so the cursor stays where it was
      if (CURLY_QUOTES.test(textarea.value)) {
        const { selectionStart, selectionEnd } = textarea;
        textarea.value = straightQuotes(textarea.value);
        textarea.setSelectionRange(selectionStart, selectionEnd);
      }
      this.renderGutter();
      onInput(textarea.value);
    });
    textarea.addEventListener("scroll", () => {
      this.reposition();
      this.scrolled?.();
    });
    // the line whose block is picked among the blocks, or that the cursor is on (linked.js)
    this.pointed = 0;
    this.pointMark = document.createElement("div");
    this.pointMark.className = "line-mark linked";
    this.pointMark.hidden = true;
    mark.parentElement.insertBefore(this.pointMark, mark);
    let caret = 0;
    document.addEventListener("selectionchange", () => {
      if (document.activeElement !== textarea) return void (caret = 0);
      const line = textarea.value.slice(0, textarea.selectionStart).split("\n").length;
      if (line === caret) return;
      caret = line;
      this.caretMoved?.(line);
    });
    // bigger or smaller letters from Look and feel
    window.addEventListener("codezoo-look", () => this.resized());
    // suggestions while typing (complete.js); before Tab's own meaning, which it may take
    this.completer = complete ? new Completer(textarea, complete) : null;
    textarea.addEventListener("keydown", (event) => {
      if (event.key === "Tab" && !event.defaultPrevented && !textarea.readOnly && !event.shiftKey) {
        event.preventDefault();
        textarea.setRangeText("    ", textarea.selectionStart, textarea.selectionEnd, "end");
        textarea.dispatchEvent(new Event("input"));
      }
    });
  }

  get text() {
    return this.textarea.value;
  }

  setText(text) {
    if (this.textarea.value !== text) {
      this.textarea.value = text;
      this.colours.render(); // setting the value sends no input event
    }
    this.renderGutter();
  }

  // the cursor after what is different from the `old` text, in view (undo and redo)
  caretAfterChange(old) {
    const text = this.textarea.value;
    let same = 0; // characters at the end
    while (same < Math.min(text.length, old.length) && text.at(-1 - same) === old.at(-1 - same)) same += 1;
    const at = text.length - same;
    this.textarea.setSelectionRange(at, at);
    this.showLine(this.caretLine);
  }

  // the level's animal names its commands ({"grab": "catch"} for the penguin)
  setCommands(actions) {
    setCommandNames(actions);
    this.colours.render();
  }

  setEditable(editable) {
    this.textarea.readOnly = !editable;
    this.completer?.close();
  }

  renderGutter() {
    const count = Math.max(1, this.textarea.value.split("\n").length - (this.textarea.value.endsWith("\n") ? 1 : 0));
    this.gutter.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\n");
  }

  metrics() {
    const style = getComputedStyle(this.textarea);
    return { lineHeight: parseFloat(style.lineHeight), padding: parseFloat(style.paddingTop) };
  }

  // the line to mark with a fill and ▶: the one that runs next (kind "error": the one that broke)
  // `show`: false leaves the code where it is scrolled to
  highlight(line, kind = "run", { show = true } = {}) {
    this.markedLine = line || 0;
    this.pointer.hidden = !line;
    if (!line) {
      this.mark.hidden = true;
      return;
    }
    this.mark.className = `line-mark ${kind}`;
    this.mark.hidden = false;
    this.pointer.className = `step-arrow next ${kind}`;
    if (show) this.showMarked();
    this.positionMark();
  }

  // somebody is typing here
  get typing() {
    return document.activeElement === this.textarea && !this.textarea.readOnly;
  }

  // the line of the cursor
  get caretLine() {
    return this.textarea.value.slice(0, this.textarea.selectionStart).split("\n").length;
  }

  // --- beside the blocks (linked.js) ---
  onCaret(callback) {
    this.caretMoved = callback;
  }

  onScroll(callback) {
    this.scrolled = callback;
  }

  // the line of the picked block, in view; 0: none
  point(line) {
    this.pointed = line;
    this.pointMark.hidden = !line;
    if (!line) return;
    this.showLine(line);
    this.positionPoint();
  }

  positionPoint() {
    if (!this.pointed) return;
    const { lineHeight, padding } = this.metrics();
    this.pointMark.style.top = `${padding + (this.pointed - 1) * lineHeight - this.textarea.scrollTop}px`;
    this.pointMark.style.height = `${lineHeight}px`;
  }

  // what is seen and all there is, in lines: line 1 starts at 1
  view() {
    const { lineHeight, padding } = this.metrics();
    const { scrollTop, clientHeight, scrollHeight } = this.textarea;
    return { top: 1 + scrollTop / lineHeight, height: clientHeight / lineHeight, start: 1, end: 1 + Math.max(clientHeight, scrollHeight - padding) / lineHeight };
  }

  showFrom(line) {
    this.textarea.scrollTop = (line - 1) * this.metrics().lineHeight;
  }

  // the marked line in view
  showMarked() {
    if (this.markedLine) this.showLine(this.markedLine);
  }

  showLine(line) {
    const { lineHeight } = this.metrics();
    const top = (line - 1) * lineHeight;
    const view = this.textarea;
    if (top < view.scrollTop || top + lineHeight > view.scrollTop + view.clientHeight) {
      view.scrollTop = Math.max(0, top - view.clientHeight / 2);
    }
  }

  // everything drawn beside the letters back to its line: the numbers, the mark and ▶, the tints,
  // the values and the breakpoints
  reposition() {
    this.gutter.scrollTop = this.textarea.scrollTop;
    this.positionMark();
    this.positionPoint();
    this.positionTints();
    this.renderValues();
    this.renderDots();
  }

  // the letters have another size now (the pane's zoom, Look and feel)
  resized() {
    this.completer?.close();
    this.showMarked();
    this.reposition();
  }

  // [{line, endLine, family, fresh}] for the lines of each block; [] turns tints off
  setTints(list) {
    this.tintList = list;
    this.tintLayer.replaceChildren(
      ...list.map((tint) => {
        const node = document.createElement("div");
        node.className = `code-tint family-${tint.family}${tint.fresh ? " fresh" : ""}`;
        return node;
      }),
    );
    this.positionTints();
  }

  positionTints() {
    if (!this.tintList.length) return;
    const { lineHeight, padding } = this.metrics();
    this.tintList.forEach((tint, i) => {
      const node = this.tintLayer.children[i];
      node.style.top = `${padding + (tint.line - 1) * lineHeight - this.textarea.scrollTop}px`;
      node.style.height = `${(tint.endLine - tint.line + 1) * lineHeight}px`;
      node.style.left = `${(tint.depth || 0) * 8}px`;
    });
  }

  positionMark() {
    if (!this.markedLine) return;
    const { lineHeight, padding } = this.metrics();
    this.mark.style.top = `${padding + (this.markedLine - 1) * lineHeight - this.textarea.scrollTop}px`;
    this.mark.style.height = `${lineHeight}px`;
    this.pointer.style.top = this.mark.style.top;
    this.pointer.style.height = this.pointer.style.lineHeight = `${lineHeight}px`;
  }

  setBreakpoints(lines) {
    this.breakpoints = new Set(lines);
    this.renderDots();
  }

  renderDots() {
    const count = this.textarea.value.split("\n").length;
    for (const line of [...this.breakpoints]) if (line > count) this.breakpoints.delete(line);
    const { lineHeight, padding } = this.metrics();
    this.dots.replaceChildren(
      ...[...this.breakpoints].map((line) => {
        const dot = document.createElement("span");
        dot.className = "breakpoint-dot";
        dot.textContent = "●";
        dot.style.top = `${padding + (line - 1) * lineHeight - this.textarea.scrollTop}px`;
        dot.style.height = dot.style.lineHeight = `${lineHeight}px`;
        return dot;
      }),
    );
  }

  // "show values": Map(line -> text), written after each line's code; `now` is the line
  // that just ran (drawn stronger). An empty map clears them.
  setValues(values, now = 0) {
    this.values = values;
    this.valuesNow = now;
    this.renderValues();
  }

  renderValues() {
    if (!this.values.size) {
      if (this.valueLayer.childElementCount) this.valueLayer.replaceChildren();
      return;
    }
    const style = getComputedStyle(this.textarea);
    const lineHeight = parseFloat(style.lineHeight);
    const top = parseFloat(style.paddingTop);
    const left = parseFloat(style.paddingLeft);
    this.measure ||= document.createElement("canvas").getContext("2d");
    this.measure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const charWidth = this.measure.measureText("0000000000").width / 10;
    const lines = this.textarea.value.split("\n");
    const nodes = [];
    for (const [line, text] of this.values) {
      const source = lines[line - 1];
      if (source === undefined) continue;
      const width = source.replace(/\t/g, "    ").trimEnd().length;
      const node = document.createElement("span");
      node.className = `code-value${line === this.valuesNow ? " now" : ""}`;
      node.textContent = text;
      node.style.top = `${top + (line - 1) * lineHeight - this.textarea.scrollTop}px`;
      node.style.left = `${left + (width + 2) * charWidth - this.textarea.scrollLeft}px`;
      node.style.height = `${lineHeight}px`;
      node.style.lineHeight = `${lineHeight}px`;
      nodes.push(node);
    }
    this.valueLayer.replaceChildren(...nodes);
  }
}
