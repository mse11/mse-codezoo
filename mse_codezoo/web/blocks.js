// The blocks pane: Blockly blocks and the mapping between a Blockly workspace and the IR.
//
// Block ids and IR node ids are the same strings, so a run step, a code line and a block
// can all be matched. Values (numbers, text, variables, questions) are blocks that plug
// into sockets. Anything without a block becomes a grey "raw" block (a statement or a
// value) that keeps its IR, so nothing the learner typed is ever lost.

import { createEditor, selectBlock } from "./block-edit.js";
import { QUESTIONS, wordFor } from "./commands.js";
import { lang, t } from "./i18n.js";
import { BLOCK_ICONS } from "./block-icons.js";

const Blockly = window.Blockly;

const COLOURS = {
  motion: "#4C97FF",
  action: "#FFAB19",
  say: "#CF63CF",
  loop: "#59C059",
  logic: "#5CA6A6",
  variable: "#FF8C1A",
  math: "#40BF4A",
  text: "#C88330",
  sensor: "#5CB1D6",
  note: "#8E9A82",
  raw: "#7A7A7A",
  func: "#995BA5",
  error: "#D65C5C",
  // async def and await: things that take time, a group of their own
  async: "#5C6BC0",
  // modules (from … import): bringing in commands from another file, a group of its own
  module: "#8D6E63",
  // classes (custom types): a colour of their own, used by no other group
  class: "#C2185B",
  list: "#745BA5",
  dict: "#5B8AA5",
  set: "#A55B7F",
  tuple: "#5BA58A",
  trick: "#E6732E",
  // Zoo party: dancing and making music (dance, play, drum, rest); the animal does it, so
  // it wears the animal's colour too (this one only tells the family apart)
  party: "#D9539B",
  // the animal's own commands (moving, grabbing, saying, looking around, its tricks) all
  // wear this one colour: they are what the animal itself can do; the families above still
  // sort them into subgroups (animalColour); print, not the animal's, keeps its own
  animal: "#4C97FF",
  print: "#546E7A", // the console: a dark grey of its own (not the animal's say)
  // variables and the values they hold (numbers) wear one colour too
  data: "#FF8C1A",
  // sequences (text, lists, dictionaries, sets) hold values too: the same colour, a group
  // of their own (all shown under Types in the gallery)
  container: "#FF8C1A",
};
// families that share their group's colour, the gallery showing them as its subgroups
const SHARED_COLOURS = {
  animal: ["motion", "action", "say", "sensor", "trick", "party"],
  data: ["variable", "math"],
  container: ["text", "list", "tuple", "dict", "set", "index"],
};
// block type -> its family, for a block in a shared colour
// True / False: a type (bool); not, and / or and compare: the logical operators, beside the
// branching (if, match) under Questions and choices; all in the questions' colour
// class: custom types, a group of its own beside the custom blocks (def), in their colour;
// …[0] and how many (len): what every sequence can do, their own subgroup of the sequences
const FAMILY_OF_TYPE = {
  cz_bool: "bool", cz_not: "logicop", cz_logic: "logicop", cz_compare: "logicop", cz_class: "class", cz_index: "index", cz_len: "index",
  // + - * / and count += 1: the arithmetic operators, a subgroup of their own under Types
  cz_math: "arith", cz_change: "arith",
};
function animalColour(defs) {
  return defs.map((def) => {
    // print has say's purple but isn't the animal's: it writes under the stage
    if (def.type === "cz_print") return def;
    for (const [group, families] of Object.entries(SHARED_COLOURS)) {
      const family = families.find((f) => def.colour === COLOURS[f]);
      if (!family) continue;
      FAMILY_OF_TYPE[def.type] ??= family; // a family given above stays
      return { ...def, colour: COLOURS[group] };
    }
    return def;
  });
}

const MATH_OPS = ["+", "-", "*", "/", "//", "%", "**"];
const COMPARE_OPS = ["==", "!=", "<", "<=", ">", ">="];
const CHANGE_OPS = ["+=", "-=", "*="];
const SENSORS = ["is_blocked", "item_here", "item_ahead"];
const TEXT_METHODS = ["upper", "lower", "title", "capitalize", "strip"];
const TRICK_STATEMENTS = ["swing", "climb", "slide", "hide", "roar", "push", "smash", "sprint", "jump", "drink", "charge"]; // no inputs
// tricks with one number: the bee's fly(2), the octopus's stretch(3), the zebra's gallop(3)
// (await reach(3) is a value)
const TRICK_NUMBER = ["fly", "stretch", "gallop", "swim"];
const TRICK_VALUES = ["sniff", "inventory", "guard_ahead", "peek", "scout", "look_around"];
const BUILTINS = new Set([
  "print", "range", "len", "abs", "min", "max", "int", "float", "str", "bool", "round", "type",
  "list", "tuple", "dict", "set", "sorted", "sum", "enumerate", "zip", "reversed", "any", "all",
  "isinstance", "map", "filter", "iter", "next", "super", "input", "open", "issubclass", "callable",
]);
const LIST_SLOTS = ["A", "B", "C", "D"];
// a text block's quotes, all the same text in Python: "…", '…', """…""", '''…'''
const TEXT_QUOTES = ['"', "'", '"""', "'''"];
// an f-string block: text, a value, text, a value, text (f"{a} and {b}!")
const FSTRING_TEXTS = ["T1", "T2", "T3"];
const FSTRING_VALUES = ["V1", "V2"];
const DICT_SLOTS = [["K1", "V1"], ["K2", "V2"]]; // a dictionary block's key and value sockets

// palette entries that come with another one: a level that opens `comment` (`bool`,
// `logic`) opens `note` (`false`, `or`) with it; the gallery says so too
export const COMES_WITH = { comment: ["note"], bool: ["false"], logic: ["or"] };
// level.unlockedBlocks name -> toolbox entry (with default values as shadow blocks)
const num = (value) => ({ shadow: { type: "cz_number", fields: { NUM: value } } });
const txt = (value) => ({ shadow: { type: "cz_text", fields: { TEXT: value } } });
// True or False in a socket (a plus or a minus on its disc), so `and` shows + and +
const bool = (value) => ({ shadow: { type: "cz_bool", fields: { BOOL: value ? "True" : "False" } } });
const PALETTE = {
  step: { type: "cz_step", inputs: { N: num(1) } },
  turn_left: { type: "cz_turn_left" },
  turn_right: { type: "cz_turn_right" },
  grab: { type: "cz_grab" },
  say: { type: "cz_say", inputs: { TEXT: txt("Yum!") } },
  print: { type: "cz_print", inputs: { TEXT: txt("hello") } },
  for_range: { type: "cz_repeat", inputs: { COUNT: num(3) } },
  while: { type: "cz_while" },
  if: { type: "cz_if" },
  if_else: { type: "cz_if_else" },
  set: { type: "cz_set", inputs: { VALUE: num(0) } },
  change: { type: "cz_change", inputs: { VALUE: num(1) } },
  var: { type: "cz_var" },
  number: { type: "cz_number" },
  text: { type: "cz_text" },
  bool: { type: "cz_bool", fields: { BOOL: "True" } },
  false: { type: "cz_bool", fields: { BOOL: "False" } },
  math: { type: "cz_math", inputs: { A: num(1), B: num(1) } },
  compare: { type: "cz_compare", inputs: { B: num(0) } },
  logic: { type: "cz_logic", fields: { OP: "and" }, inputs: { A: bool(true), B: bool(true) } },
  or: { type: "cz_logic", fields: { OP: "or" }, inputs: { A: bool(true), B: bool(false) } },
  not: { type: "cz_not", inputs: { A: bool(true) } },
  is_blocked: { type: "cz_sensor", fields: { SENSOR: "is_blocked" } },
  item_here: { type: "cz_sensor", fields: { SENSOR: "item_here" } },
  item_ahead: { type: "cz_sensor", fields: { SENSOR: "item_ahead" } },
  str: { type: "cz_str", inputs: { VALUE: num(3) } },
  text_method: { type: "cz_text_method", inputs: { VALUE: txt("yum") } },
  fstring: {
    type: "cz_fstring",
    fields: { T1: "I have ", T2: " bananas", T3: "" },
    inputs: { V1: { block: { type: "cz_var", fields: { NAME: "count" } } } },
  },
  comment: { type: "cz_comment" },
  note: { type: "cz_note", fields: { TEXT: "A note\nover two lines" } },
  break: { type: "cz_break" },
  continue: { type: "cz_continue" },
  def: { type: "cz_def" },
  call: { type: "cz_call" },
  return: { type: "cz_return" },
  try: { type: "cz_try" },
  raise: { type: "cz_raise", inputs: { MSG: txt("oops") } },
  for_each: { type: "cz_for_each" },
  list: { type: "cz_list", inputs: { A: num(1), B: num(2) } },
  append: { type: "cz_append" },
  len: { type: "cz_len" },
  index: { type: "cz_index", inputs: { INDEX: num(0) } },
  get: { type: "cz_get", inputs: { KEY: txt("oak"), DEFAULT: num(0) } },
  items: { type: "cz_items" },
  dict: { type: "cz_dict_of", inputs: { K1: txt("oak"), V1: num(3), K2: txt("pine"), V2: num(5) } },
  set_of: { type: "cz_set_of", inputs: { A: txt("oak"), B: txt("pine") } },
  tuple_of: { type: "cz_tuple_of", inputs: { A: num(3), B: num(4) } },
  import: { type: "cz_import" },
  global: { type: "cz_global" },
  swing: { type: "cz_trick", fields: { TRICK: "swing" } },
  climb: { type: "cz_trick", fields: { TRICK: "climb" } },
  slide: { type: "cz_trick", fields: { TRICK: "slide" } },
  hide: { type: "cz_trick", fields: { TRICK: "hide" } },
  roar: { type: "cz_trick", fields: { TRICK: "roar" } },
  push: { type: "cz_trick", fields: { TRICK: "push" } },
  smash: { type: "cz_trick", fields: { TRICK: "smash" } },
  sprint: { type: "cz_trick", fields: { TRICK: "sprint" } },
  jump: { type: "cz_trick", fields: { TRICK: "jump" } },
  drink: { type: "cz_trick", fields: { TRICK: "drink" } },
  charge: { type: "cz_trick", fields: { TRICK: "charge" } },
  build: { type: "cz_build", inputs: { LOG: txt("oak") } },
  inventory: { type: "cz_trick_value", fields: { TRICK: "inventory" } },
  sniff: { type: "cz_trick_value", fields: { TRICK: "sniff" } },
  guard_ahead: { type: "cz_trick_value", fields: { TRICK: "guard_ahead" } },
  peek: { type: "cz_trick_value", fields: { TRICK: "peek" } },
  scout: { type: "cz_trick_value", fields: { TRICK: "scout" } },
  look_around: { type: "cz_trick_value", fields: { TRICK: "look_around" } },
  // Zoo party: every animal dances and makes music on the spot (world.py)
  dance: { type: "cz_dance", inputs: { MOVE: txt("hop") } },
  play: { type: "cz_play", inputs: { NOTE: txt("C"), BEATS: num(1) } },
  drum: { type: "cz_drum", inputs: { SOUND: txt("boom") } },
  rest: { type: "cz_rest", inputs: { BEATS: num(1) } },
  // phase 4
  yield: { type: "cz_yield", inputs: { VALUE: num(1) } },
  class: { type: "cz_class" },
  async_def: { type: "cz_async_def" },
  await: { type: "cz_await" },
  fly: { type: "cz_trick_number", fields: { TRICK: "fly" }, inputs: { N: num(2) } },
  stretch: { type: "cz_trick_number", fields: { TRICK: "stretch" }, inputs: { N: num(0) } },
  gallop: { type: "cz_trick_number", fields: { TRICK: "gallop" }, inputs: { N: num(3) } },
  swim: { type: "cz_trick_number", fields: { TRICK: "swim" }, inputs: { N: num(1) } },
  reach: { type: "cz_reach", inputs: { N: num(0) } },
  // phase 4 language: lambda, with, match (module 11 and the islands)
  lambda: { type: "cz_lambda", fields: { PARAMS: "x" }, inputs: { BODY: { block: { type: "cz_math", fields: { OP: "*" }, inputs: { A: { block: { type: "cz_var", fields: { NAME: "x" } } }, B: num(2) } } } } },
  with: { type: "cz_with", fields: { AS: "log" }, inputs: { CTX: { block: { type: "cz_call_value", fields: { NAME: "open" }, inputs: { A: txt("log.txt") } } } } },
  match: {
    type: "cz_match",
    inputs: {
      SUBJECT: { block: { type: "cz_var", fields: { NAME: "footprint" } } },
      CASES: { block: { type: "cz_case", inputs: { VALUE: txt("paw") }, next: { block: { type: "cz_case_else" } } } },
    },
  },
  // game mode (the game page): handlers and the game's own commands
  handler: { type: "cz_handler" },
  go: { type: "cz_go", inputs: { DIR: { block: { type: "cz_var", fields: { NAME: "key" } } } } },
  win: { type: "cz_win" },
  lose: { type: "cz_lose" },
  score_add: { type: "cz_score_add", inputs: { N: num(1) } },
};

// game handlers: what the "when…" block offers, and the inputs each one gets
export const GAME_HANDLERS = {
  on_key: ["key"],
  on_tick: [],
  on_item: ["item"],
  on_touch: ["critter"],
  on_switch: ["name"],
  on_power: [],
};
// the game page's palette (game.js)
export const GAME_PALETTE = [
  "handler", "go", "grab", "win", "lose", "score_add", "say", "if", "if_else", "compare", "logic", "not",
  "var", "text", "number", "set", "change", "math", "for_range", "while", "def", "call", "class", "comment",
];

// Every block shows a picture of what it does before its words, so blocks are easy to tell
// apart at a glance: the picture on a small white disc (like the white fields for numbers
// and text), readable on every block colour, in light and dark. Cub mode (phase 7): on the
// first blocks the picture alone, for children who can't read yet. Same block types either
// way, so the IR mapping and the code don't change.
let cubIcons = false;
// A message that starts with ICON_MARK, a picture and ICON_MARK again gets the picture as an
// image in front (withIcons, when the blocks are defined).
const ICON_MARK = "\uE000";
// `icon` and the words, in this language; a sign the words hold too goes into the disc only
// ("turn left ↺": ↺ on the disc, "turn left" in words)
const pic = (icon, words) => {
  const text = t(words);
  if (!icon) return text;
  return `${ICON_MARK}${icon}${ICON_MARK}${text.replace(icon, "").replace(/\s{2,}/g, " ").trim()}`;
};
// a first block: in Cub mode its picture alone (the cub form "👣 %1": picture, then the
// inputs), else its picture and words
const label = (words, cub) => {
  const icon = cub.split(" ")[0];
  return cubIcons ? `${ICON_MARK}${icon}${ICON_MARK}${cub.slice(icon.length).trim()}` : pic(icon, words);
};
// The picture on a block: a line drawing on a small pale disc of the icon's colour, with a
// dark ring, readable on every block colour and in light and dark (like the white fields for
// numbers and text). Lines are a dark shade of the colour and solid parts (fill="#000" in the
// drawing) the colour itself; colours the designer gave a shape stay. The drawings live in
// block-icons.js (a designer edits them: `codezoo icons export`/`import`); a key without a
// drawing is set as text.
const mixColour = (hex, other, amount) => {
  const parts = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [parts(hex), parts(other)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, "0")).join("")}`;
};
export const iconColours = (colour = "#000000") => ({
  colour,
  ink: mixColour(colour, "#000000", 0.5),
  pale: mixColour(colour, "#ffffff", 0.82),
});
// --- icon fit (start): block_icons.py copies this part into the designer's preview sheet
// Each drawing is measured, then centred on its disc and scaled to fill it (designers don't
// all leave the same air around a drawing), with the same line width on every icon (LINE
// units of the 44-unit disc). The disc is round, so the fit goes by the drawing's outline:
// its points (sampled along every shape) all stay inside the ring, with a little air.
const LINE = 2.9;
// a round drawing (a ring of its own, an octagon) stays smaller, so it doesn't read as a
// second ring
const FIT = { radius: 17.2, round: 14.6, most: 2.4 };
// the smallest circle around some points (Welzl, incrementally): {x, y, r}
function enclosingCircle(points) {
  const inside = (c, p) => Math.hypot(p.x - c.x, p.y - c.y) <= c.r + 1e-7;
  const two = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: Math.hypot(a.x - b.x, a.y - b.y) / 2 });
  const three = (a, b, c) => {
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (Math.abs(d) < 1e-12) return [two(a, b), two(a, c), two(b, c)].sort((m, n) => n.r - m.r)[0];
    const sq = (p) => p.x * p.x + p.y * p.y;
    const x = (sq(a) * (b.y - c.y) + sq(b) * (c.y - a.y) + sq(c) * (a.y - b.y)) / d;
    const y = (sq(a) * (c.x - b.x) + sq(b) * (a.x - c.x) + sq(c) * (b.x - a.x)) / d;
    return { x, y, r: Math.hypot(a.x - x, a.y - y) };
  };
  // a fixed shuffle, so an icon always comes out the same
  const pts = points.map((p, i) => [((i * 2654435761) >>> 0) % 4096, p]).sort((m, n) => m[0] - n[0]).map(([, p]) => p);
  let c = { x: pts[0].x, y: pts[0].y, r: 0 };
  for (let i = 1; i < pts.length; i++) {
    if (inside(c, pts[i])) continue;
    c = { x: pts[i].x, y: pts[i].y, r: 0 };
    for (let j = 0; j < i; j++) {
      if (inside(c, pts[j])) continue;
      c = two(pts[i], pts[j]);
      for (let k = 0; k < j; k++) if (!inside(c, pts[k])) c = three(pts[i], pts[j], pts[k]);
    }
  }
  return c;
}
// the scale and offset that centre a drawing on the disc: the smallest circle around its
// outline (points sampled along every shape) goes in the middle, as big as the ring allows.
export function fitOf(group) {
  const toGroup = group.getCTM().inverse();
  const points = [];
  for (const shape of group.querySelectorAll("path, circle, ellipse, rect, line, polyline, polygon")) {
    const matrix = toGroup.multiply(shape.getCTM());
    const length = shape.getTotalLength();
    const steps = Math.max(16, Math.min(120, Math.ceil(length * 3)));
    for (let i = 0; i <= steps; i++) {
      const point = shape.getPointAtLength((length * i) / steps);
      points.push(new DOMPoint(point.x, point.y).matrixTransform(matrix));
    }
  }
  if (!points.length) return null;
  const circle = enclosingCircle(points);
  if (!(circle.r > 0)) return null;
  const rim = points.filter((p) => Math.hypot(p.x - circle.x, p.y - circle.y) > circle.r * 0.88).length;
  const radius = rim > points.length * 0.3 ? FIT.round : FIT.radius;
  const scale = Math.min((radius - LINE / 2) / circle.r, FIT.most);
  return { scale, x: 22 - circle.x * scale, y: 22 - circle.y * scale };
}
// --- icon fit (end)
export function iconFit(draw) {
  let fit = null;
  try {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("style", "position:absolute;left:-9999px;top:0;width:24px;height:24px;visibility:hidden");
    const group = document.createElementNS(NS, "g");
    group.innerHTML = draw;
    svg.appendChild(group);
    document.body.appendChild(svg);
    fit = fitOf(group);
    svg.remove();
  } catch {
    fit = null; // no page to measure on: the drawing as it is on its grid
  }
  return fit ?? { scale: 1.5417, x: 3.5, y: 3.5 };
}
// a sign: a word set in bold, maybe with a small badge (a white disc with a code sign);
// placed as block_icons.py sign_layout places it
// word: the colour of the sign's word when the icon gives one (a type's own colour: bool
// mint, num brown, str green, the collections blue); else as below
// tone: a var or type sign's one colour (its word, if it has one), for its word, its ring and
// its badge's ring and sign; null for the others (ringed in ink)
const signTone = (data, colour) => (data.text ? data.word || (data.text === "var" ? colour : null) : null);
function signMarkup(text, badge, ink, colour, word, tone = null) {
  const size = text.length === 1 ? 30 : Math.min(23, 40 / (0.6 * text.length));
  // with a badge the words are in the icon's colour, the badge ringed in ink
  const font = `font-weight="700" text-anchor="middle" dominant-baseline="central" fill="${badge ? colour : ink}" font-family="system-ui,'Segoe UI',sans-serif"`;
  const r = (n) => Math.round(n * 100) / 100;
  if (!badge) return `<text x="22" y="23" font-size="${r(size)}" ${font}>${text}</text>`;
  const small = Math.min(12, 20 / (0.6 * badge.length));
  const disc = `<circle cx="30.5" cy="30.5" r="11.5" fill="#fff" stroke="${tone || ink}" stroke-width="1.5"/>`;
  // a drawn badge: art on a 100-unit grid, set in the badge's disc
  const scale = (11.5 * 1.48) / 100;
  const corner = 30.5 - 11.5 * 0.74;
  const mark = badge.startsWith("<")
    ? `<g transform="translate(${r(corner)} ${r(corner)}) scale(${scale})" fill="none" stroke="${ink}" ` +
      `stroke-width="${r(1.6 / scale)}" stroke-linecap="round" stroke-linejoin="round">` +
      `${badge.replaceAll('fill="#000"', `fill="${colour}"`)}</g>`
    : `<text x="30.5" y="31" font-size="${r(small)}" ${tone ? font.replace(/fill="[^"]*"/, `fill="${tone}"`) : font}>${badge}</text>`;
  const head = word ? font.replace(/fill="[^"]*"/, `fill="${word}"`) : font;
  return `<text x="22" y="18" font-size="${r(size)}" ${head}>${text}</text>${disc}${mark}`;
}
// the picture on its disc, as an SVG image (made once per picture)
const ICON_SIZE = 32;
const iconImages = new Map();
export function iconImage(icon) {
  if (!iconImages.has(icon)) {
    const data = BLOCK_ICONS[icon] ?? { text: icon };
    const { colour, ink, pale } = iconColours(data.colour ?? "#555555");
    let inner;
    if (data.draw) {
      const { scale, x, y } = iconFit(data.draw);
      const r = (n) => Math.round(n * 1000) / 1000;
      inner =
        `<g transform="translate(${r(x)} ${r(y)}) scale(${r(scale)})" fill="none" stroke="${ink}" ` +
        `stroke-width="${r(LINE / scale)}" stroke-linecap="round" stroke-linejoin="round">` +
        `${data.draw.replaceAll('fill="#000"', `fill="${colour}"`)}</g>`;
    } else {
      inner = signMarkup(data.text, data.badge || "", ink, colour, data.word, signTone(data, colour));
    }
    const ring = signTone(data, colour) || ink;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">` +
      `<circle cx="22" cy="22" r="21" fill="${pale}" stroke="${ring}" stroke-width="1.5"/>${inner}</svg>`;
    iconImages.set(icon, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  }
  return iconImages.get(icon);
}
// A block's picture, larger while the pointer rests on it (on a block, and in the catalog's
// chips): a copy floats over the page (in place it would hide under the block's words and
// the blocks below)
const ZOOMED = ".blocklyImageField image, img.chip-icon";
function installIconZoom() {
  const big = document.createElement("img");
  big.className = "cz-icon-zoom";
  big.alt = "";
  big.hidden = true;
  const hide = () => { big.hidden = true; };
  document.addEventListener("pointerover", (event) => {
    const image = event.target instanceof Element && event.target.closest(ZOOMED);
    if (!image || event.buttons) return hide();
    const src = image.getAttribute("src") || image.getAttribute("href") || image.getAttribute("xlink:href") || "";
    if (!src.startsWith("data:image/svg")) return hide();
    const box = image.getBoundingClientRect();
    const size = Math.max(96, box.width * 3);
    big.src = src;
    big.style.width = big.style.height = `${size}px`;
    big.style.left = `${Math.max(4, Math.min(innerWidth - size - 4, box.left + box.width / 2 - size / 2))}px`;
    big.style.top = `${Math.max(4, Math.min(innerHeight - size - 4, box.top + box.height / 2 - size / 2))}px`;
    // inside an open dialog (the catalog) it must be in the dialog: a dialog sits above the page
    const home = image.closest("dialog[open]") || document.body;
    if (big.parentElement !== home) home.appendChild(big);
    big.hidden = false;
  });
  // gone when the pointer leaves the picture, a drag starts or the view moves
  document.addEventListener("pointerout", (event) => {
    if (event.target instanceof Element && event.target.closest(ZOOMED)) hide();
  });
  for (const name of ["pointerdown", "wheel", "scroll", "keydown"]) {
    document.addEventListener(name, hide, { capture: true, passive: true });
  }
}
if (typeof document !== "undefined") installIconZoom();
const iconField = (icon, name) => ({
  type: "field_image", src: iconImage(icon), width: ICON_SIZE, height: ICON_SIZE, alt: icon, ...(name ? { name } : {}),
});
// the block definitions with their pictures: "⟨👣⟩step %1" -> "%1 step %2", the image first
function withIcons(defs) {
  return defs.map((def) => {
    const found = typeof def.message0 === "string" && def.message0.match(/^\uE000(.+?)\uE000(.*)$/su);
    if (!found) return def;
    const rest = found[2].replace(/%(\d+)/g, (_, n) => `%${Number(n) + 1}`);
    return { ...def, message0: `%1 ${rest}`.trim(), args0: [iconField(found[1]), ...(def.args0 || [])] };
  });
}
// the animals' tricks, the sensors and True / False, each with its picture: a menu block's
// disc follows the option picked (cz_menu_icon); "trick-swing", "sensor-is_blocked",
// "bool-True" (a plus), "bool-False" (a minus), "logic-and" and "logic-or" in BLOCK_ICONS
const MENU_PICTURES = {
  SENSOR: ["sensor", "sensor-is_blocked"],
  BOOL: ["bool", "bool-True"],
  OP: ["logic", "logic-and"], // and / or (cz_logic, the one block with an OP menu and a picture)
  TRICK: ["trick", "trick"],
};
const menuPicture = (menu, value) => {
  const [prefix, fallback] = MENU_PICTURES[menu];
  const key = `${prefix}-${value}`;
  return key in BLOCK_ICONS ? key : fallback;
};
const trickOptions = (names) => names.map((name) => [name, name]);
if (!Blockly.Extensions.isRegistered("cz_menu_icon")) {
  Blockly.Extensions.register("cz_menu_icon", function menuIcon() {
    const name = ["SENSOR", "BOOL", "OP"].find((field) => this.getField(field)) || "TRICK";
    const menu = this.getField(name);
    const image = this.getField("ICON");
    if (!menu || !image) return;
    const show = (value) => {
      const picture = menuPicture(name, value);
      image.setValue(iconImage(picture));
      image.setAlt?.(picture);
    };
    show(menu.getValue());
    menu.setValidator((value) => {
      show(value);
      return value;
    });
    // a cub's sensor already says it in pictures
    if (cubIcons && name === "SENSOR") image.setVisible(false);
  });
}
// the colour family of a block, for the colour-linked code pane (each also has a pattern)
const FAMILY = {
  cz_step: "motion", cz_turn_left: "motion", cz_turn_right: "motion", cz_grab: "action",
  cz_say: "say", cz_print: "print", cz_repeat: "loop", cz_while: "loop", cz_for_each: "loop",
  cz_if: "logic", cz_if_else: "logic",
};
if (!Blockly.Extensions.isRegistered("cz_shadow_no_icon")) {
  // a text block shows its picture, but not as the default value in a socket (the "Yum!" of
  // say): there every socket would carry one; dropped there as a real block it shows again
  Blockly.Extensions.register("cz_shadow_no_icon", function shadowNoIcon() {
    const image = this.getField("ICON");
    if (!image) return;
    const setShadow = this.setShadow;
    this.setShadow = function (shadow) {
      setShadow.call(this, shadow);
      image.setVisible(!shadow);
      if (this.rendered) this.queueRender?.();
    };
    image.setVisible(!this.isShadow());
  });
}
if (!Blockly.Extensions.isRegistered("cz_quote_marks")) {
  // the closing quote follows the opening one picked
  Blockly.Extensions.register("cz_quote_marks", function quoteMarks() {
    const open = this.getField("QUOTE");
    const close = this.getField("CLOSE");
    if (!open || !close) return;
    close.setValue(open.getValue());
    open.setValidator((quote) => {
      close.setValue(quote);
      return quote;
    });
  });
}
if (!Blockly.Extensions.isRegistered("cz_cub_var")) {
  // a cub's repeat block shows only the count: the loop variable stays, hidden
  Blockly.Extensions.register("cz_cub_var", function hideVar() {
    if (cubIcons) this.getField("VAR")?.setVisible(false);
  });
}

// A note over several lines ("""…"""): the text shows one row per line; ✎ opens a box to
// write it (Ctrl+Enter or a click outside keeps it, Esc leaves it as it was). Its text is a
// hidden field, so it saves and loads like any field; each change draws the rows again.
const NOTE_ROWS = 12; // more lines are cut on the block (the code keeps them all)
class FieldNoteText extends Blockly.FieldLabelSerializable {
  doValueUpdate_(value) {
    super.doValueUpdate_(value);
    this.getSourceBlock()?.showLines?.();
  }
}
function editNote(block) {
  if (!block || block.isInFlyout || !block.workspace || block.workspace.options.readOnly) return;
  const box = block.getSvgRoot().getBoundingClientRect();
  const area = document.createElement("textarea");
  area.className = "note-editor";
  area.value = block.getFieldValue("TEXT") || "";
  area.rows = Math.min(12, Math.max(3, area.value.split("\n").length + 1));
  area.setAttribute("aria-label", t("A note over several lines"));
  Object.assign(area.style, { left: `${box.left}px`, top: `${box.bottom + 4}px` });
  document.body.append(area);
  area.focus();
  let open = true;
  const close = (keep) => {
    if (!open) return;
    open = false;
    if (keep && area.value !== block.getFieldValue("TEXT")) block.setFieldValue(area.value.replace(/\r/g, ""), "TEXT");
    area.remove();
  };
  area.addEventListener("blur", () => close(true));
  area.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close(false);
    else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) close(true);
    event.stopPropagation(); // the workspace's own keys (Delete, arrows) stay out of it
  });
}
Blockly.Blocks.cz_note = {
  init() {
    this.appendDummyInput("HEAD")
      .appendField(new Blockly.FieldImage(iconImage("✎"), ICON_SIZE, ICON_SIZE, "✎", () => editNote(this)))
      .appendField(new Blockly.FieldLabel(t("note")), "LABEL")
      .appendField(new FieldNoteText(""), "TEXT");
    this.getField("TEXT").setVisible(false);
    this.setPreviousStatement(true);
    this.setNextStatement(true);
    this.setColour(COLOURS.note);
    this.setTooltip(`""" """ · ${t("A note over several lines, for people. The animal ignores it.")}`);
    this.showLines();
  },
  // one row for each line of the note (the head row holds its first line)
  showLines() {
    if (!this.getField?.("TEXT")) return;
    for (const input of [...this.inputList]) if (input.name.startsWith("LINE")) this.removeInput(input.name);
    const lines = String(this.getFieldValue("TEXT") ?? "").split("\n");
    const shown = lines.slice(0, NOTE_ROWS);
    if (lines.length > NOTE_ROWS) shown.push("…");
    this.getField("LABEL").setValue(shown[0] || t("note"));
    shown.slice(1).forEach((line, i) => this.appendDummyInput(`LINE${i}`).appendField(new Blockly.FieldLabel(line || " ")));
  },
};

const statement = { previousStatement: null, nextStatement: null };
const value = { output: null };
const dropdown = (name, options) => ({ type: "field_dropdown", name, options: options.map((o) => [o, o]) });

// "Quiet" block colours (Stage view panel, look.js): each block carries its colour as
// --blk on its own SVG group, and style.css then draws a calm tint inside a coloured edge
// (html[data-blocks="quiet"]); "Bright" ignores it. A shadow block (a value in a socket)
// carries its own too: a filled one (a text pill, "Yum!") is calmed like a block, a white
// one (a number oval) stays white.
const BlockSvg = Blockly.BlockSvg?.prototype;
if (BlockSvg && !BlockSvg.czQuiet) {
  const applyColour = BlockSvg.applyColour;
  BlockSvg.applyColour = function czApplyColour(...args) {
    const result = applyColour.apply(this, args);
    this.getSvgRoot()?.style.setProperty("--blk", this.getColour());
    return result;
  };
  BlockSvg.czQuiet = true;
}
export function defineBlocks() {
  Blockly.common.defineBlocksWithJsonArray(withIcons(animalColour([
    {
      type: "cz_handler",
      message0: pic("⚡", "when %1"),
      args0: [
        {
          type: "field_dropdown",
          name: "HANDLER",
          options: [
            [t("a key is pressed (key)"), "on_key"],
            [t("every tick"), "on_tick"],
            [t("I grab an item (item)"), "on_item"],
            [t("a critter touches me (critter)"), "on_touch"],
            [t("a switch flips (name)"), "on_switch"],
            [t("I get a power-up"), "on_power"],
          ],
        },
      ],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.func,
      tooltip: `def on_… · ${t("The game runs these blocks when it happens.")}`,
      ...statement,
    },
    {
      type: "cz_lambda",
      message0: pic("λ", "function of %1 → %2"),
      args0: [{ type: "field_input", name: "PARAMS", text: "x" }, { type: "input_value", name: "BODY" }],
      inputsInline: true,
      colour: COLOURS.func,
      tooltip: `lambda · ${t("A tiny command without a name: its inputs, then what it gives back.")}`,
      ...value,
    },
    {
      type: "cz_with",
      message0: pic("📂", "with %1 as %2"),
      args0: [{ type: "input_value", name: "CTX" }, { type: "field_input", name: "AS", text: "" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.error,
      tooltip: `with · ${t("Use something, and put it back afterwards (a file is closed, a lock let go).")}`,
      ...statement,
    },
    {
      type: "cz_match",
      message0: pic("⇄", "match %1"),
      args0: [{ type: "input_value", name: "SUBJECT" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "CASES", check: "case" }],
      colour: COLOURS.logic,
      tooltip: `match · ${t("Compare one value with each case, top to bottom; the first that fits runs.")}`,
      ...statement,
    },
    {
      type: "cz_case",
      message0: pic("▸", "case %1"),
      args0: [{ type: "input_value", name: "VALUE" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.logic,
      tooltip: `case · ${t("When the value is this one. A variable here catches any value into it.")}`,
      previousStatement: "case",
      nextStatement: "case",
    },
    {
      type: "cz_case_else",
      message0: pic("▹", "case anything else (_)"),
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.logic,
      tooltip: `case _ · ${t("When no case above fits.")}`,
      previousStatement: "case",
      nextStatement: "case",
    },
    {
      // a case with a pattern blocks can't show (a list shape, `|`, `if`): kept exactly
      type: "cz_case_raw",
      message0: "case %1",
      args0: [{ type: "field_label_serializable", name: "TEXT", text: "…" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.raw,
      tooltip: t("The first line is kept exactly as typed; the inside is blocks."),
      previousStatement: "case",
      nextStatement: "case",
    },
    {
      type: "cz_go",
      message0: pic("➜", "go %1"),
      args0: [{ type: "input_value", name: "DIR" }],
      inputsInline: true,
      colour: COLOURS.motion,
      tooltip: `go() · ${t("Move one square: \"up\", \"down\", \"left\" or \"right\" (or the key pressed).")}`,
      ...statement,
    },
    { type: "cz_win", message0: t("win 🏁"), colour: COLOURS.logic, tooltip: `win() · ${t("The game ends: you won!")}`, ...statement },
    { type: "cz_lose", message0: pic("💥", "lose"), colour: COLOURS.logic, tooltip: `lose() · ${t("The game ends: you lost.")}`, ...statement },
    {
      type: "cz_score_add",
      message0: pic("⭐", "score + %1"),
      args0: [{ type: "input_value", name: "N" }],
      inputsInline: true,
      colour: COLOURS.math,
      tooltip: `score.add() · ${t("Add points to the score (or take some away with a minus).")}`,
      ...statement,
    },
    {
      type: "cz_step",
      message0: label("step %1", "👣 %1"),
      args0: [{ type: "input_value", name: "N" }],
      inputsInline: true,
      colour: COLOURS.motion,
      tooltip: `step() · ${t("Walk forward this many squares.")}`,
      ...statement,
    },
    { type: "cz_turn_left", message0: label("turn left ↺", "↺"), colour: COLOURS.motion, tooltip: `turn_left() · ${t("Turn a quarter to the left.")}`, ...statement },
    { type: "cz_turn_right", message0: label("turn right ↻", "↻"), colour: COLOURS.motion, tooltip: `turn_right() · ${t("Turn a quarter to the right.")}`, ...statement },
    { type: "cz_grab", message0: label("grab", "✋"), colour: COLOURS.action, tooltip: `grab() · ${t("Pick up what is on this square.")}`, ...statement },
    {
      type: "cz_say",
      message0: label("say %1", "💬 %1"),
      args0: [{ type: "input_value", name: "TEXT" }],
      inputsInline: true,
      colour: COLOURS.say,
      tooltip: `say() · ${t("Show a speech bubble.")}`,
      ...statement,
    },
    // Zoo party (world.py): on the spot, with the same names for every animal
    {
      type: "cz_dance",
      message0: pic("💃", "dance %1"),
      args0: [{ type: "input_value", name: "MOVE" }],
      inputsInline: true,
      colour: COLOURS.party,
      tooltip: `dance() · ${t("A dance move on the spot: \"hop\", \"spin\", \"wiggle\" or \"bow\".")}`,
      ...statement,
    },
    {
      type: "cz_play",
      message0: pic("🎵", "play note %1 for %2 beats"),
      args0: [{ type: "input_value", name: "NOTE" }, { type: "input_value", name: "BEATS" }],
      inputsInline: true,
      colour: COLOURS.party,
      tooltip: `play() · ${t("Play a note from \"C\" to \"B\" (lower: \"C3\", higher: \"C5\") on the animal's own instrument.")}`,
      ...statement,
    },
    {
      type: "cz_drum",
      message0: pic("🥁", "drum %1"),
      args0: [{ type: "input_value", name: "SOUND" }],
      inputsInline: true,
      colour: COLOURS.party,
      tooltip: `drum() · ${t("A drum beat: \"boom\", \"tick\", \"clap\" or \"shaker\".")}`,
      ...statement,
    },
    {
      type: "cz_rest",
      message0: pic("💤", "rest %1 beats"),
      args0: [{ type: "input_value", name: "BEATS" }],
      inputsInline: true,
      colour: COLOURS.party,
      tooltip: `rest() · ${t("A quiet pause in the music.")}`,
      ...statement,
    },
    {
      type: "cz_print",
      message0: pic("🖨️", "print %1"),
      args0: [{ type: "input_value", name: "TEXT" }],
      inputsInline: true,
      colour: COLOURS.print,
      tooltip: `print() · ${t("Write a line under the stage.")}`,
      ...statement,
    },
    {
      type: "cz_repeat",
      message0: label("repeat %1 times (count with %2)", "⟳ %1 × %2"),
      args0: [
        { type: "input_value", name: "COUNT" },
        { type: "field_input", name: "VAR", text: "i" },
      ],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      inputsInline: true,
      colour: COLOURS.loop,
      tooltip: `for … in range() · ${t("Do the blocks inside again and again.")}`,
      extensions: ["cz_cub_var"],
      ...statement,
    },
    {
      type: "cz_while",
      message0: pic("∞", "repeat while %1"),
      args0: [{ type: "input_value", name: "COND" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.loop,
      tooltip: `while · ${t("Repeat the blocks inside as long as the question is true.")}`,
      ...statement,
    },
    {
      type: "cz_if",
      message0: label("if %1", "❓ %1"),
      args0: [{ type: "input_value", name: "COND" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.logic,
      tooltip: `if · ${t("Do the blocks inside only when the question is true.")}`,
      ...statement,
    },
    {
      type: "cz_if_else",
      // its own picture: a plus and a minus, a way for True and one for False
      message0: label("if %1", "❓± %1"),
      args0: [{ type: "input_value", name: "COND" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      message2: t("else"),
      message3: "%1",
      args3: [{ type: "input_statement", name: "ELSE" }],
      colour: COLOURS.logic,
      tooltip: `if … else · ${t("One way when the question is true, the other way when it is not.")}`,
      ...statement,
    },
    {
      type: "cz_set",
      message0: pic("🏷️", "set %1 to %2"),
      args0: [
        { type: "field_input", name: "VAR", text: "count" },
        { type: "input_value", name: "VALUE" },
      ],
      inputsInline: true,
      colour: COLOURS.variable,
      tooltip: `x = … · ${t("Put a value in a box with a name (a variable).")}`,
      ...statement,
    },
    {
      type: "cz_change",
      message0: pic("±", "change %1 %2 %3"),
      args0: [
        { type: "field_input", name: "VAR", text: "count" },
        dropdown("OP", CHANGE_OPS),
        { type: "input_value", name: "VALUE" },
      ],
      inputsInline: true,
      colour: COLOURS.variable,
      tooltip: `x += … · ${t("Change the value in a variable.")}`,
      ...statement,
    },
    {
      type: "cz_comment",
      message0: "# %1",
      args0: [{ type: "field_input", name: "TEXT", text: t("a note") }],
      colour: COLOURS.note,
      tooltip: t("A note for people. The animal ignores it."),
      ...statement,
    },
    {
      type: "cz_raw",
      message0: "%1",
      args0: [{ type: "field_label_serializable", name: "TEXT", text: "code" }],
      colour: COLOURS.raw,
      tooltip: t("Code that has no block yet. It is kept exactly as typed."),
      ...statement,
    },
    // --- phase 4: generators, classes, async, outlines ---
    {
      type: "cz_yield",
      message0: pic("🎁", "hand out %1"),
      args0: [{ type: "input_value", name: "VALUE" }],
      inputsInline: true,
      colour: COLOURS.func,
      tooltip: `yield · ${t("Hand out one value and pause until the next one is asked for.")}`,
      ...statement,
    },
    {
      type: "cz_await",
      message0: pic("⏳", "wait for %1"),
      args0: [{ type: "input_value", name: "VALUE" }],
      inputsInline: true,
      colour: COLOURS.async,
      tooltip: `await · ${t("Wait here; other tasks go on meanwhile.")}`,
      ...statement,
    },
    {
      type: "cz_reach",
      message0: pic("🐙", "await reach with arm %1"),
      args0: [{ type: "input_value", name: "N" }],
      inputsInline: true,
      output: null,
      colour: COLOURS.trick,
      tooltip: `await reach() · ${t("Stretch an arm (0-7) and bring back what is there.")}`,
    },
    {
      type: "cz_trick_number",
      message0: "%1 %2 %3",
      args0: [iconField("trick", "ICON"), { type: "field_dropdown", name: "TRICK", options: trickOptions(TRICK_NUMBER) }, { type: "input_value", name: "N" }],
      inputsInline: true,
      colour: COLOURS.trick,
      tooltip: t("The animal's own trick."),
      ...statement,
    },
    {
      type: "cz_class",
      message0: pic("🏛️", "class %1 built on %2"),
      args0: [
        { type: "field_input", name: "NAME", text: "Bee" },
        { type: "field_input", name: "BASES", text: "" },
      ],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.class,
      tooltip: `class · ${t("A new kind of object. Its methods go inside.")}`,
      ...statement,
    },
    {
      type: "cz_async_def",
      message0: pic("⏱️", "create async %1 with inputs %2"),
      args0: [
        { type: "field_input", name: "NAME", text: "arm" },
        { type: "field_input", name: "PARAMS", text: "" },
      ],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.async,
      tooltip: `async def · ${t("A command that can wait with await while others go on.")}`,
      ...statement,
    },
    {
      // code-first modules: the first line as code (decorators, `with`, type hints...),
      // the body as blocks
      type: "cz_outline",
      message0: "%1",
      args0: [{ type: "field_label_serializable", name: "TEXT", text: "code" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.func,
      tooltip: t("The first line is kept exactly as typed; the inside is blocks."),
      ...statement,
    },
    // --- phase 3: loops II, functions, errors, collections, tricks ---
    { type: "cz_break", message0: pic("🛑", "stop the loop"), colour: COLOURS.loop, tooltip: `break · ${t("Leave the loop right now.")}`, previousStatement: null },
    { type: "cz_continue", message0: pic("⇥", "skip to the next turn"), colour: COLOURS.loop, tooltip: `continue · ${t("Jump to the next turn of the loop.")}`, previousStatement: null },
    {
      type: "cz_def",
      message0: pic("🎓", "create %1 with inputs %2"),
      args0: [
        { type: "field_input", name: "NAME", text: "my_trick" },
        { type: "field_input", name: "PARAMS", text: "" },
      ],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: COLOURS.func,
      tooltip: `def · ${t("Create a new command. Its inputs are names, split by commas.")}`,
      ...statement,
    },
    {
      type: "cz_call",
      // the name in a row of its own (the dummy input): hiding an unused slot (fitCalls) hides
      // its row, and the picture, the words and the name must stay in sight
      message0: pic("▶", "run %1 %2 %3 %4"),
      args0: [{ type: "field_input", name: "NAME", text: "my_trick" }, { type: "input_dummy" }, { type: "input_value", name: "A" }, { type: "input_value", name: "B" }],
      inputsInline: true,
      colour: COLOURS.func,
      tooltip: t("Use a command you created with `def`."),
      ...statement,
    },
    {
      type: "cz_call_value",
      message0: pic("💡", "answer of %1 %2 %3 %4"),
      args0: [{ type: "field_input", name: "NAME", text: "my_trick" }, { type: "input_dummy" }, { type: "input_value", name: "A" }, { type: "input_value", name: "B" }],
      inputsInline: true,
      colour: COLOURS.func,
      tooltip: t("What a command you created gives back."),
      ...value,
    },
    {
      type: "cz_return",
      message0: pic("⏎", "give back %1"),
      args0: [{ type: "input_value", name: "VALUE" }],
      inputsInline: true,
      colour: COLOURS.func,
      tooltip: `return · ${t("End the command and give back a value.")}`,
      previousStatement: null,
    },
    {
      type: "cz_try",
      message0: pic("🛡️", "try"),
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      message2: t("if %1 happens (call it %2)"),
      args2: [{ type: "field_input", name: "KIND", text: "CrackError" }, { type: "field_input", name: "AS", text: "" }],
      message3: "%1",
      args3: [{ type: "input_statement", name: "EXCEPT" }],
      colour: COLOURS.error,
      tooltip: `try / except · ${t("Try something; if that error happens, do the other blocks instead.")}`,
      ...statement,
    },
    {
      type: "cz_raise",
      message0: pic("🚨", "raise %1 %2"),
      args0: [{ type: "field_input", name: "KIND", text: "ValueError" }, { type: "input_value", name: "MSG" }],
      inputsInline: true,
      colour: COLOURS.error,
      tooltip: `raise · ${t("Stop with an error of your own.")}`,
      previousStatement: null,
    },
    {
      type: "cz_for_each",
      message0: pic("📋", "for each %1 in %2"),
      args0: [{ type: "field_input", name: "VAR", text: "item" }, { type: "input_value", name: "LIST" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      inputsInline: true,
      colour: COLOURS.loop,
      tooltip: `for … in · ${t("Do the blocks inside once for every item.")}`,
      ...statement,
    },
    {
      type: "cz_append",
      message0: pic("📥", "add %1 to the list %2"),
      args0: [{ type: "input_value", name: "VALUE" }, { type: "field_input", name: "VAR", text: "found" }],
      inputsInline: true,
      colour: COLOURS.list,
      tooltip: `.append() · ${t("Put one more item at the end of a list.")}`,
      ...statement,
    },
    {
      type: "cz_import",
      message0: pic("📚", "from %1 bring %2"),
      args0: [{ type: "field_input", name: "MODULE", text: "tricks" }, { type: "field_input", name: "NAMES", text: "hop" }],
      colour: COLOURS.module,
      tooltip: `from … import · ${t("Bring commands from a helper file.")}`,
      ...statement,
    },
    {
      type: "cz_global",
      message0: pic("↗", "change the outside %1"),
      args0: [{ type: "field_input", name: "NAMES", text: "score" }],
      colour: COLOURS.variable,
      tooltip: `global · ${t("Let this command change a variable from outside it.")}`,
      ...statement,
    },
    {
      type: "cz_trick",
      message0: "%1 %2",
      args0: [iconField("trick", "ICON"), { type: "field_dropdown", name: "TRICK", options: trickOptions(TRICK_STATEMENTS) }],
      colour: COLOURS.trick,
      tooltip: t("The animal's own trick."),
      extensions: ["cz_menu_icon"],
      ...statement,
    },
    {
      type: "cz_build",
      message0: pic("🪵", "build %1"),
      args0: [{ type: "input_value", name: "LOG" }],
      inputsInline: true,
      colour: COLOURS.trick,
      tooltip: `build() · ${t("Lay a log into the water ahead.")}`,
      ...statement,
    },
    {
      type: "cz_trick_value",
      message0: "%1 %2",
      args0: [iconField("trick", "ICON"), { type: "field_dropdown", name: "TRICK", options: trickOptions(TRICK_VALUES) }],
      colour: COLOURS.trick,
      tooltip: t("The animal's own trick."),
      extensions: ["cz_menu_icon"],
      ...value,
    },
    {
      type: "cz_list",
      message0: pic("list-of", "[ %1 %2 %3 %4 ]"),
      args0: LIST_SLOTS.map((name) => ({ type: "input_value", name })),
      inputsInline: true,
      colour: COLOURS.list,
      tooltip: t("A list of things. Empty sockets are left out."),
      ...value,
    },
    {
      // a dictionary: { "oak": 3, "pine": 5 }, each key with its value; a pair with an empty
      // key socket is left out
      type: "cz_dict_of",
      message0: pic("dict-of", "{ %1 : %2 , %3 : %4 }"),
      args0: DICT_SLOTS.flat().map((name) => ({ type: "input_value", name })),
      inputsInline: true,
      colour: COLOURS.dict,
      tooltip: t("A dictionary: each key with its value. A pair with an empty key is left out."),
      ...value,
    },
    {
      // a tuple: ( 3, 4 ), in order like a list but it can't be changed (immutable)
      type: "cz_tuple_of",
      message0: pic("tuple-of", "( %1 %2 %3 %4 )"),
      args0: LIST_SLOTS.map((name) => ({ type: "input_value", name })),
      inputsInline: true,
      colour: COLOURS.tuple,
      tooltip: t("A tuple: things in order, like a list, but it can't be changed (immutable): no adding, no swapping. Empty sockets are left out."),
      ...value,
    },
    {
      // a set literal: { "oak", "pine" }; with every socket empty it is set() ({} is a dict)
      type: "cz_set_of",
      message0: pic("set-of", "{ %1 %2 %3 %4 }"),
      args0: LIST_SLOTS.map((name) => ({ type: "input_value", name })),
      inputsInline: true,
      colour: COLOURS.set,
      tooltip: t("A set: each thing only once, in no order. Empty sockets are left out."),
      ...value,
    },
    {
      type: "cz_len",
      message0: pic("📏", "how many in %1"),
      args0: [{ type: "input_value", name: "VALUE" }],
      inputsInline: true,
      colour: COLOURS.list,
      tooltip: `len() · ${t("How many items, or letters in a text.")}`,
      ...value,
    },
    {
      type: "cz_index",
      message0: pic("index-of", "%1 [ %2 ]"),
      args0: [{ type: "input_value", name: "VALUE" }, { type: "input_value", name: "INDEX" }],
      inputsInline: true,
      colour: COLOURS.list,
      tooltip: t("One item: by its position (from 0) in a text, list or tuple, or by its key in a dictionary."),
      ...value,
    },
    {
      type: "cz_get",
      message0: pic("🔑", "%1 get %2 or %3"),
      args0: [{ type: "input_value", name: "VALUE" }, { type: "input_value", name: "KEY" }, { type: "input_value", name: "DEFAULT" }],
      inputsInline: true,
      colour: COLOURS.dict,
      tooltip: `.get() · ${t("The value for a key, or the other value when the key is missing.")}`,
      ...value,
    },
    {
      type: "cz_items",
      message0: pic("👥", "pairs in %1"),
      args0: [{ type: "input_value", name: "VALUE" }],
      inputsInline: true,
      colour: COLOURS.dict,
      tooltip: `.items() · ${t("Every key with its value.")}`,
      ...value,
    },
    // --- values ---
    {
      // its picture as a block of its own, not as a socket's default value (like a text)
      type: "cz_number",
      message0: "%1 %2",
      args0: [iconField("num", "ICON"), { type: "field_number", name: "NUM", value: 0 }],
      colour: COLOURS.math,
      extensions: ["cz_shadow_no_icon"],
      tooltip: t("A number."),
      ...value,
    },
    {
      // its quotes as Python writes them: a tap on the opening one picks " ' """ or '''
      type: "cz_text",
      message0: "%1 %2 %3 %4",
      args0: [
        iconField("Aa", "ICON"),
        { type: "field_dropdown", name: "QUOTE", options: TEXT_QUOTES.map((q) => [q, q]) },
        { type: "field_input", name: "TEXT", text: "" },
        { type: "field_label", name: "CLOSE", text: '"' },
      ],
      colour: COLOURS.text,
      extensions: ["cz_shadow_no_icon", "cz_quote_marks"],
      tooltip: t("Text, between quotes. Tap the first quote to pick \" ' \"\"\" or ''' (all make the same text). It can't be changed (immutable): its commands make new text."),
      ...value,
    },
    {
      type: "cz_bool",
      message0: "%1 %2",
      // True a plus, False a minus: the picture follows the option picked
      args0: [iconField("bool-True", "ICON"), dropdown("BOOL", ["True", "False"])],
      colour: COLOURS.data, // a value, in the values' orange (like numbers and text)
      tooltip: t("Yes or no."),
      extensions: ["cz_menu_icon"],
      ...value,
    },
    {
      type: "cz_var",
      message0: pic("variable", "%1"),
      args0: [{ type: "field_input", name: "NAME", text: "count" }],
      colour: COLOURS.variable,
      tooltip: t("The value inside a variable."),
      ...value,
    },
    {
      type: "cz_math",
      message0: pic("num-math", "%1 %2 %3"),
      args0: [{ type: "input_value", name: "A" }, dropdown("OP", MATH_OPS), { type: "input_value", name: "B" }],
      inputsInline: true,
      colour: COLOURS.math,
      tooltip: t("Count with two values."),
      ...value,
    },
    {
      type: "cz_compare",
      message0: pic("⋚", "%1 %2 %3"),
      args0: [{ type: "input_value", name: "A" }, dropdown("OP", COMPARE_OPS), { type: "input_value", name: "B" }],
      inputsInline: true,
      colour: COLOURS.logic,
      tooltip: t("Compare two values: the answer is True or False."),
      ...value,
    },
    {
      type: "cz_logic",
      message0: "%1 %2 %3 %4",
      args0: [
        // and: the rings' overlap, or: both rings; the picture follows the option picked
        iconField("logic-and", "ICON"),
        { type: "input_value", name: "A" },
        // Python's own words in every language, as compare shows == and <
        { type: "field_dropdown", name: "OP", options: [["and", "and"], ["or", "or"]] },
        { type: "input_value", name: "B" },
      ],
      inputsInline: true,
      colour: COLOURS.logic,
      tooltip: `and / or · ${t("Both must be true (and), or one is enough (or).")}`,
      extensions: ["cz_menu_icon"],
      ...value,
    },
    {
      type: "cz_not",
      // Python's own word in every language, like and / or (no translation)
      message0: pic("✗", "not %1"),
      args0: [{ type: "input_value", name: "A" }],
      inputsInline: true,
      colour: COLOURS.logic,
      tooltip: `not · ${t("The opposite: True becomes False.")}`,
      ...value,
    },
    {
      type: "cz_sensor",
      message0: "%1 %2",
      args0: [
        iconField("sensor-is_blocked", "ICON"),
        {
          type: "field_dropdown",
          name: "SENSOR",
          // a cub sees pictures, everyone else the words (the disc in front shows the picture)
          options: [
            [cubIcons ? "🧱?" : t("is blocked?"), "is_blocked"],
            [cubIcons ? "👀⬇" : t("item here"), "item_here"],
            [cubIcons ? "👀➡" : t("item ahead"), "item_ahead"],
          ],
        },
      ],
      colour: COLOURS.sensor,
      tooltip: `is_blocked() · item_here() · item_ahead() · ${t("Ask the world a question.")}`,
      extensions: ["cz_menu_icon"],
      ...value,
    },
    {
      type: "cz_str",
      message0: pic("Aa", "text of %1"),
      args0: [{ type: "input_value", name: "VALUE" }],
      inputsInline: true,
      colour: COLOURS.text,
      tooltip: `str() · ${t("Turn a value into text.")}`,
      ...value,
    },
    {
      // an f-string: f"I have {count} bananas", text with values filled in; an empty value
      // socket is left out (its { } too)
      type: "cz_fstring",
      message0: pic("fstring", "f“ %1 { %2 } %3 { %4 } %5 ”"),
      args0: [
        { type: "field_input", name: "T1", text: "" },
        { type: "input_value", name: "V1" },
        { type: "field_input", name: "T2", text: "" },
        { type: "input_value", name: "V2" },
        { type: "field_input", name: "T3", text: "" },
      ],
      inputsInline: true,
      colour: COLOURS.text,
      tooltip: t("An f-string: text with values filled in where the { } are. An empty { } is left out."),
      ...value,
    },
    {
      type: "cz_text_method",
      message0: pic("Aa", "%1 . %2 ()"),
      args0: [{ type: "input_value", name: "VALUE" }, dropdown("METHOD", TEXT_METHODS)],
      inputsInline: true,
      colour: COLOURS.text,
      tooltip: t("A text command: big letters, small letters... It makes new text: the old text stays as it was (text is immutable)."),
      ...value,
    },
    {
      type: "cz_raw_value",
      message0: "%1",
      args0: [{ type: "field_label_serializable", name: "TEXT", text: "value" }],
      colour: COLOURS.raw,
      tooltip: t("Code that has no block yet. It is kept exactly as typed."),
      ...value,
    },
  ])));
}

const DARK = Blockly.Theme.defineTheme("codezoo-dark", {
  base: Blockly.Themes.Classic,
  componentStyles: {
    workspaceBackgroundColour: "#1b1e19",
    toolboxBackgroundColour: "#20231e",
    toolboxForegroundColour: "#e6e8e1",
    flyoutBackgroundColour: "#262a23",
    flyoutForegroundColour: "#e6e8e1",
    flyoutOpacity: 1,
    scrollbarColour: "#5b6152",
    scrollbarOpacity: 0.6,
    insertionMarkerColour: "#ffffff",
    insertionMarkerOpacity: 0.3,
    cursorColour: "#d0d0d0",
  },
});
const LIGHT = Blockly.Theme.defineTheme("codezoo-light", {
  base: Blockly.Themes.Classic,
  componentStyles: { workspaceBackgroundColour: "#ffffff", flyoutBackgroundColour: "#f0efe9" },
});

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const currentTheme = () => {
  const forced = document.documentElement.dataset.theme;
  if (forced) return forced === "dark" ? DARK : LIGHT;
  return darkQuery.matches ? DARK : LIGHT;
};

// "Big targets" in Look and feel (look.js): bigger blocks, and a tap on a palette block adds
// it to the end of the program, for children who find precise dragging hard.
const big = () => document.documentElement.dataset.targets === "true";

// the palette entry a block was made from (by type, and the field that picks a sensor or trick)
function paletteKeyOf(block) {
  for (const [key, entry] of Object.entries(PALETTE)) {
    if (entry.type !== block.type) continue;
    const fields = entry.fields || {};
    if (Object.entries(fields).every(([name, value]) => block.getFieldValue(name) === value)) return key;
  }
  return null;
}

function lastInStack(block) {
  let last = block;
  while (last.getNextBlock()) last = last.getNextBlock();
  return last;
}

function bigTargets(workspace) {
  const scale = () => workspace.setScale(big() ? 1.25 : 0.8);
  window.addEventListener("codezoo-look", scale);
  window.addEventListener("codezoo-cub", scale);
  if (big()) scale();
  const flyout = workspace.getFlyout()?.getWorkspace();
  flyout?.addChangeListener((event) => {
    if (!big() || event.type !== Blockly.Events.CLICK || !event.blockId) return;
    const source = flyout.getBlockById(event.blockId)?.getRootBlock();
    if (!source) return;
    const state = Blockly.serialization.blocks.save(source, { addCoordinates: false });
    const top = lastStack(workspace);
    const block = Blockly.serialization.blocks.append(state, workspace);
    workspace.cubTapped?.(block); // read the new block aloud
    const last = top && top !== block ? lastInStack(top) : null;
    if (last?.nextConnection && block.previousConnection) {
      last.nextConnection.connect(block.previousConnection);
    } else {
      block.moveBy(24, 24 + workspace.getTopBlocks().length * 8);
    }
  });
}

// Step marks in a gutter like the code pane's: one column at the workspace's left edge with
// each block's code line number at the height of the block's first row, and ▶ (with the
// number framed) on the block that runs next. An HTML layer over the workspace (the block
// itself keeps its colour), drawn again when the workspace scrolls, zooms, changes or is
// resized (window or splitter), and hidden while a block is dragged.
const SVG_NS = "http://www.w3.org/2000/svg";
// highlight(END_OF_PROGRAM): the program has ended, ▶ goes just under its last block
export const END_OF_PROGRAM = "end-of-program";
// one colour for each taught command's rail (stepMarks callArrows)
const RAIL_COLOURS = ["#995BA5", "#4C97FF", "#59C059", "#FF8C1A", "#FF6680", "#5CB1D6"];
function stepMarks(workspace, container) {
  const layer = document.createElement("div");
  layer.className = "block-marks";
  layer.setAttribute("aria-hidden", "true");
  container.append(layer);
  let lines = new Map(); // block id -> code line
  let next = null; // the block that runs next (or, after an error, the one that broke)
  let kind = "run";
  let queued = false;

  function draw() {
    queued = false;
    const ids = new Set([...lines.keys(), next].filter(Boolean));
    const box = container.getBoundingClientRect();
    // the workspace starts right of the palette: marks never cover the palette
    const left = workspace.getMetricsManager?.().getAbsoluteMetrics?.().left || 0;
    layer.style.left = `${left}px`;
    // the files' tabs over the workspace start where it does (filetabs.js)
    if (workspace.getFlyout?.()) (container.closest(".pane") || container.parentElement).style.setProperty("--palette-w", `${left}px`);
    const tags = [];
    for (const id of ids) {
      const block = workspace.getBlockById(id);
      const svg = block?.getSvgRoot?.();
      // only statement blocks: a value block (a number, `a + 1`) shares its statement's line
      if (!svg || block.isInFlyout || block.outputConnection) continue;
      const rect = svg.getBoundingClientRect();
      if (!rect.width) continue;
      // the block's own first row (its group also holds the blocks under and inside it)
      const row = Math.min(rect.height, 48 * workspace.scale);
      const tag = document.createElement("span");
      tag.className = `block-tag${id === next ? ` next ${kind}` : ""}`;
      const arrow = document.createElement("span");
      arrow.className = "block-arrow";
      arrow.textContent = id === next ? "▶" : "";
      const number = document.createElement("span");
      number.className = "block-line";
      number.textContent = lines.get(id) ?? "";
      tag.append(arrow, number);
      tag.style.top = `${rect.top - box.top + row / 2}px`;
      tags.push(tag);
    }
    if (next === END_OF_PROGRAM) {
      const end = endTag(box);
      if (end) tags.push(end);
    }
    // an empty program is line 1, as in the code beside it (only for debugging: a voice command
    // names blocks by their numbers, and here is none)
    if (!workspace.getTopBlocks(false).length && document.documentElement.dataset.debugBlocks === "true") {
      const tag = document.createElement("span");
      tag.className = "block-tag";
      const number = document.createElement("span");
      number.className = "block-line";
      number.textContent = "1";
      tag.append(number);
      tag.style.top = `${20 + 24 * workspace.scale}px`; // where the first block will be (zoom.js START)
      tags.push(tag);
    }
    layer.replaceChildren(callArrows(box, left), ...tags);
    layer.classList.toggle("numbered", tags.some((tag) => tag.lastChild.textContent));
    clearGutter(box, left);
    const columnNow = layer.hidden ? column : columnWidth();
    if (columnNow === column) return;
    column = columnNow;
    if (!workspace.scrollbar) return;
    workspace.scrollbar.oldHostMetrics = null; // or it takes this for the same size and stays
    workspace.scrollbar.resize();
  }

  // how wide the column of line numbers is; 0 while it doesn't show
  function columnWidth() {
    const style = getComputedStyle(layer, "::before");
    return style.content === "none" || style.display === "none" ? 0 : Math.round(parseFloat(style.width)) || 0;
  }
  // The blocks are seen right of that column only, so the scrollbar under them begins there too
  let column = 0;
  const across = workspace.scrollbar?.hScroll;
  for (const name of across ? ["resize", "resizeViewHorizontal", "resizeContentHorizontal"] : []) {
    const own = across[name].bind(across);
    across[name] = (metrics) => {
      const all = metrics || workspace.getMetrics();
      if (!all || all.pastColumn || !column) return own(all);
      const { absoluteLeft, viewWidth, viewLeft, scrollLeft, scrollWidth } = all;
      return own({
        ...all,
        pastColumn: true, // these call each other: moved once
        absoluteLeft: absoluteLeft + column,
        viewLeft: viewLeft + column,
        viewWidth: viewWidth - column,
        scrollLeft: scrollLeft + column,
        scrollWidth: scrollWidth - column,
      });
    };
  }

  // The column of line numbers is drawn over the workspace's left edge: a block under it
  // would be half hidden. Blocks placed there move right of it, all together so the program
  // keeps its shape. Only when they are placed (loaded, dropped, or the column or the zoom is new):
  // scrolled sideways they go under the column, like long lines of code. Not while a block is
  // dragged, and without telling the program it changed (only places move).
  let cleared = ""; // where the blocks were found well placed, or were put
  let moved = { from: "", by: 0 }; // the last move: the same program read again gets the same one
  function clearGutter(box, left) {
    if (layer.hidden || !columnWidth()) return void (cleared = "");
    const tops = workspace.getTopBlocks(false).filter((b) => !b.isInFlyout && !b.isInsertionMarker?.());
    const places = tops.map((top) => top.getSvgRoot()?.getBoundingClientRect()).filter((rect) => rect?.width);
    if (!places.length) return;
    const where = () => [Math.round(Math.min(...tops.map((top) => top.getRelativeToSurfaceXY().x))), workspace.scale, columnWidth()].join(" ");
    const now = where();
    if (now === cleared) return;
    const edge = box.left + left + columnWidth() + 8; // the column's right edge, and a little air
    const leftmost = Math.min(...places.map((rect) => rect.left));
    const by = now === moved.from ? moved.by : Math.max(0, (edge - leftmost) / workspace.scale);
    if (by) {
      moved = { from: now, by };
      Blockly.Events.disable();
      try {
        for (const top of tops) top.moveBy(by, 0);
      } finally {
        Blockly.Events.enable();
      }
      schedule();
    }
    cleared = where();
  }

  // ▶ (and the line number under the program's last line) half a row under the main
  // program's last block: the program has ended. The main program is the lowest stack that
  // is not a "teach" (def) block.
  function endStack() {
    let lowest = null;
    let bottom = -Infinity;
    for (const top of workspace.getTopBlocks(false)) {
      if (top.isInFlyout || top.outputConnection || top.type === "cz_def" || top.type === "cz_async_def") continue;
      const rect = top.getSvgRoot()?.getBoundingClientRect();
      if (rect?.width && rect.bottom > bottom) [lowest, bottom] = [top, rect.bottom];
    }
    return lowest;
  }
  function endTag(box) {
    const stack = endStack();
    if (!stack) return null;
    const { bottom } = stack.getSvgRoot().getBoundingClientRect();
    const last = Math.max(0, ...[...lines.values()].map(Number).filter(Number.isFinite));
    const tag = document.createElement("span");
    tag.className = `block-tag next ${kind}`;
    const arrow = document.createElement("span");
    arrow.className = "block-arrow";
    arrow.textContent = "▶";
    const number = document.createElement("span");
    number.className = "block-line";
    number.textContent = last ? String(last + 1) : "";
    tag.append(arrow, number);
    tag.style.top = `${bottom - box.top + 12 * workspace.scale}px`;
    return tag;
  }

  // Rails like gitk's branch lines, from each "do countdown" to the "teach countdown" it
  // uses: right of all the blocks, one vertical rail per taught command in a colour and
  // column of its own; each call joins it with a short line and a dot, and the rail ends
  // in an arrow pointing at the "teach" block. A call inside its own function (recursion)
  // gets none: it would point at the block it sits in. The rail of the call that runs
  // next is drawn stronger.
  function callArrows(box, left) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "call-arrows");
    const all = workspace.getAllBlocks(false).filter((b) => !b.isInFlyout && !b.isInsertionMarker?.());
    const defs = new Map();
    for (const b of all) if (b.type === "cz_def" || b.type === "cz_async_def") defs.set(b.getFieldValue("NAME"), b);
    const calls = new Map(); // def -> its calls
    for (const call of all) {
      if (call.type !== "cz_call" && call.type !== "cz_call_value") continue;
      const def = defs.get(call.getFieldValue("NAME"));
      if (!def || call.getRootBlock() === def) continue;
      if (!calls.has(def)) calls.set(def, []);
      calls.get(def).push(call);
    }
    if (!calls.size) return svg;
    // the block's own shape: its group's box also holds the blocks under it
    const own = (b) => (b.pathObject?.svgPath || b.getSvgRoot()).getBoundingClientRect();
    const x = (px) => px - box.left - left;
    const rowY = (rect) => rect.top - box.top + Math.min(rect.height, 48 * workspace.scale) / 2;
    // the rails start right of every block on the workspace
    let base = 0;
    for (const top of workspace.getTopBlocks(false)) base = Math.max(base, x(top.getSvgRoot().getBoundingClientRect().right));
    const add = (name, attrs) => {
      const node = document.createElementNS(SVG_NS, name);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      svg.append(node);
      return node;
    };
    const r = 6; // the rounded corners
    // one colour and rail per taught command, all its calls on it; given out in the order
    // of the "teach" blocks top to bottom, so moving a call never changes the colour
    const order = [...defs.values()].sort((a, b) => a.getRelativeToSurfaceXY().y - b.getRelativeToSurfaceXY().y);
    const entries = [...calls.entries()].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
    entries.forEach(([def, users], lane) => {
      const colour = RAIL_COLOURS[order.indexOf(def) % RAIL_COLOURS.length];
      const rail = base + 16 + lane * 14;
      const active = users.some((call) => call.id === next) ? " next" : "";
      const target = own(def);
      if (!target.width) return;
      const ends = [{ y: rowY(target), from: x(target.right) + 10, def: true }];
      for (const call of users) {
        const rect = own(call);
        if (rect.width) ends.push({ y: rowY(rect), from: x(rect.right) + 3, next: call.id === next });
      }
      if (ends.length < 2) return;
      const top = Math.min(...ends.map((e) => e.y));
      const bottom = Math.max(...ends.map((e) => e.y));
      const style = `stroke:${colour}`;
      add("path", { d: `M ${rail} ${top + r} V ${bottom - r}`, class: `call-arrow${active}`, style });
      for (const end of ends) {
        // a branch: along its row to the rail, round the corner at the rail's two ends
        const corner = end.y === top ? `Q ${rail} ${top} ${rail} ${top + r}`
          : end.y === bottom ? `Q ${rail} ${bottom} ${rail} ${bottom - r}` : `H ${rail}`;
        const into = end.y === top || end.y === bottom ? rail - r : rail;
        add("path", { d: `M ${end.from} ${end.y} H ${into} ${corner}`, class: `call-arrow${end.def || end.next ? active : ""}`, style });
        if (end.def) add("path", { d: `M ${end.from - 9} ${end.y} l 9 -5 v 10 z`, class: `call-arrow-head${active}`, style: `fill:${colour}` });
        else add("circle", { cx: end.from, cy: end.y, r: 3.5, class: `call-dot${end.next ? " next" : ""}`, style: `fill:${colour}` });
      }
    });
    return svg;
  }

  // how much of the blocks shows, in pixels: in a low pane their area is taller (its min-height
  // in style.css) and the pane cuts off its end
  function seenHeight() {
    const box = container.getBoundingClientRect();
    const pane = container.closest(".pane")?.getBoundingClientRect() || box;
    return Math.min(box.bottom, pane.bottom) - box.top;
  }

  // The block that runs next comes into view, like its line in the code (code.js highlight): a
  // third of the way down, so the ones after it show too. Only when it is out of view, and
  // only when ▶ moves on, so the child can look around in between.
  function follow(next) {
    const view = workspace.getMetricsManager().getViewMetrics(true); // all in workspace units
    const pixel = 1 / workspace.scale;
    view.height = Math.min(view.height, seenHeight() * pixel);
    let x, y;
    if (next === END_OF_PROGRAM) {
      const last = endStack()?.getBoundingRectangle();
      if (!last) return;
      [x, y] = [last.left, last.bottom];
    } else {
      const block = next && workspace.getBlockById(next);
      if (!block) return;
      ({ x, y } = block.getRelativeToSurfaceXY());
    }
    const row = next === END_OF_PROGRAM ? 30 : 58; // the block's own first row
    const seenDown = y >= view.top && y + row <= view.top + view.height - 14 * pixel; // the scrollbar
    const seenAcross = x >= view.left && x + 80 <= view.left + view.width;
    if (seenDown && seenAcross) return;
    // not above the program's start: line 1 at the top left, as after a zoom (zoom.js START)
    const start = workspace.getBlocksBoundingBox();
    const top = seenDown ? view.top : Math.max(start.top - 20 * pixel, y - view.height / 3);
    const fromStart = start.left - 64 * pixel;
    const left = seenAcross ? view.left : x + 80 <= fromStart + view.width ? fromStart : x - 64 * pixel;
    workspace.scroll(-left * workspace.scale, -top * workspace.scale);
    schedule();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  }

  workspace.addChangeListener((event) => {
    if (event.type === Blockly.Events.BLOCK_DRAG) layer.hidden = Boolean(event.isStart);
    schedule();
  });
  window.addEventListener("resize", schedule);
  // the numbers come and go with debugging and voice commands
  new MutationObserver(schedule).observe(document.documentElement, { attributeFilter: ["data-debug-blocks", "data-commands"] });
  // a splitter changes the workspace's size without a window resize; ▶ stays in view then too
  let height = 0;
  let width = 0; // without a palette; with one, roomForProgram looks after it
  const resized = new ResizeObserver(() => {
    schedule();
    const wide = workspace.getFlyout?.() ? 0 : container.clientWidth;
    if (seenHeight() === height && wide === width) return;
    [height, width] = [seenHeight(), wide];
    Blockly.svgResize(workspace);
    follow(next);
  });
  resized.observe(container);
  if (container.closest(".pane")) resized.observe(container.closest(".pane"));
  return {
    schedule,
    // the id of the block a code line belongs to, as the numbers show it; null: none
    at(line) {
      for (const [id, its] of lines) {
        const block = Number(its) === Number(line) ? workspace.getBlockById(id) : null;
        if (block && !block.isInFlyout && !block.outputConnection) return id;
      }
      return null;
    },
    setLines(map) {
      lines = new Map(Object.entries(map));
      schedule();
    },
    step(id, how = "run") {
      const moved = id && id !== next;
      next = id;
      kind = how;
      schedule();
      if (moved) follow(next);
    },
    reveal: follow,
    seenHeight,
    lineOf: (id) => Number(lines.get(id)) || 0,
    // where each line's block starts, in workspace units: [{line, y}]
    places() {
      const out = [];
      for (const [id, line] of lines) {
        const block = workspace.getBlockById(id);
        if (block && !block.isInFlyout && !block.outputConnection) out.push({ line: Number(line), y: block.getRelativeToSurfaceXY().y });
      }
      return out;
    },
  };
}

// The palette grows with the program's zoom (Blockly), but takes at most PALETTE_SHARE of the pane:
// then its blocks get smaller, as long as they are easy to read, and the end of a longer one is cut
// off (a wider pane shows more of it). ⤢ shows the whole program, a short one no bigger than FIT_MOST.
const PALETTE_SHARE = 0.4;
const PALETTE_LEAST = 0.7;
const FIT_MOST = 1;
function roomForProgram(workspace, container) {
  workspace.zoomToFit = () => {
    // twice: with another zoom the palette may leave another room
    for (let round = 0; round < 2; round++) {
      const { viewWidth, viewHeight } = workspace.getMetrics();
      const blocks = workspace.getBlocksBoundingBox();
      const wide = blocks.right - blocks.left;
      if (!wide || !viewWidth || !viewHeight) return;
      // 64 and 20: where it starts (zoom.js START), with the line numbers left of it
      workspace.setScale(Math.min(FIT_MOST, (viewWidth - 64 - 20) / wide, (viewHeight - 40) / (blocks.bottom - blocks.top)));
    }
    workspace.scrollCenter();
  };
  const flyout = workspace.getFlyout?.();
  if (!flyout) return; // a file to read only: no palette
  const SCROLLBAR = Blockly.Scrollbar.scrollbarThickness;
  const widest = () => Math.max(0, ...flyout.getContents().map((item) => item.getElement().getBoundingRectangle().getWidth()));
  const mostWide = () => container.clientWidth * PALETTE_SHARE;
  flyout.getFlyoutScale = () => {
    const { scale } = workspace;
    const most = mostWide() - SCROLLBAR;
    if (most <= 0 || !widest()) return scale;
    return Math.min(scale, Math.max(PALETTE_LEAST, most / (widest() + flyout.MARGIN * 1.5 + flyout.tabWidth_)));
  };
  // Blockly's own (v12 VerticalFlyout), which makes it as wide as its widest block, with the limit;
  // set at once: wide for a moment, it would push the program aside
  flyout.reflowInternal_ = () => {
    flyout.workspace_.scale = flyout.getFlyoutScale();
    const all = (widest() + flyout.MARGIN * 1.5 + flyout.tabWidth_) * flyout.workspace_.scale + SCROLLBAR;
    const width = container.clientWidth ? Math.min(all, mostWide()) : all;
    if (flyout.getWidth() === width) return;
    flyout.width_ = width;
    flyout.position();
    workspace.resizeContents();
    workspace.recordDragTargets();
  };
  // a splitter or the window: another share
  let width = 0;
  new ResizeObserver(() => {
    if (container.clientWidth === width) return;
    width = container.clientWidth;
    flyout.reflow();
    Blockly.svgResize(workspace);
  }).observe(container);
}

// "📖 Show in the gallery" on a block's menu (right click, or a long press on a touch screen):
// opens the gallery at that block (app.js listens for "codezoo-gallery")
function registerGalleryMenu() {
  const registry = Blockly.ContextMenuRegistry?.registry;
  if (!registry || registry.getItem?.("cz_gallery")) return;
  registry.register({
    id: "cz_gallery",
    scopeType: Blockly.ContextMenuRegistry.ScopeType.BLOCK,
    displayText: () => `📖 ${t("Show in the gallery")}`,
    preconditionFn: (scope) => (scope.block && paletteKeyOf(scope.block) ? "enabled" : "hidden"),
    callback: (scope) => window.dispatchEvent(new CustomEvent("codezoo-gallery", { detail: paletteKeyOf(scope.block) })),
    weight: -10,
  });
}

// `game`: the game page's workspace (handler blocks for `def on_key(key):` and the like)
// A value block lying loose in the workspace (plugged into nothing) is not in the program
// (workspaceToProgram leaves it out): it shows faded, its tooltip says why
function markLoose(workspace) {
  for (const block of workspace.getAllBlocks(false)) {
    if (!block.outputConnection || block.isInFlyout || block.isInsertionMarker?.()) continue;
    const loose = !block.getParent(); // a value block on top (the blocks in it fade with it)
    const root = block.getSvgRoot?.();
    if (!root) continue;
    root.classList.toggle("cz-loose", loose);
    if (loose && block.czTooltip === undefined) {
      block.czTooltip = block.tooltip;
      block.setTooltip(t("Not in the program: plug it into a block (like say or set … to)."));
    } else if (!loose && block.czTooltip !== undefined) {
      block.setTooltip(block.czTooltip);
      block.czTooltip = undefined;
    }
  }
}

// `readOnly`: a program to read only, without a palette (filetabs.js)
export function createWorkspace(container, onChange, { game = false, readOnly = false } = {}) {
  defineBlocks();
  registerGalleryMenu();
  const workspace = Blockly.inject(container, {
    ...(readOnly ? { readOnly: true } : { toolbox: { kind: "flyoutToolbox", contents: [] } }),
    media: "vendor/blockly/media/", // local copy; the default loads icons from static.blockly.com
    theme: currentTheme(),
    renderer: "zelos",
    trashcan: game, // on the main page a deleted block comes back with ↩️ (app.js)
    sounds: false,
    move: { scrollbars: true, drag: true, wheel: true },
    // zoom buttons sit in the pane's title bar, with Ctrl + wheel (zoom.js)
    zoom: { controls: false, startScale: 0.8, maxScale: 4, minScale: 0.3 },
  });
  let loading = false;
  let unlocked = [];
  let folded = new Set(); // groups and subgroups showing their name only (toolboxContents)
  let shownFamilies = []; // the families in the palette now (each with blocks)
  let onFold = () => {};
  // One block at a time has the yellow outline. Blockly takes it off the block that loses the
  // keyboard focus, but a block picked by code (block-edit.js selectBlock: a voice command, a tap
  // in the gallery) may never have had it: every block added by voice kept its outline.
  workspace.addChangeListener((event) => {
    if (event.type !== Blockly.Events.SELECTED) return;
    // "nothing" also comes for a deleted block, after the focus went to the one above it
    const keep = event.newElementId || Blockly.getSelected()?.id;
    for (const block of workspace.getAllBlocks(false)) if (block.id !== keep) block.removeSelect?.();
  });
  workspace.addChangeListener((event) => {
    if (event.isUiEvent) return;
    markLoose(workspace);
    if (loading) return;
    fitCalls(workspace, { fill: true });
    onChange();
  });
  // a tap on a block in the program: read it aloud (Cub mode, or Read aloud in Look and feel)
  workspace.addChangeListener((event) => {
    if (event.type !== Blockly.Events.CLICK || !event.blockId || event.targetType !== "block") return;
    const block = workspace.getBlockById(event.blockId);
    if (block) workspace.cubTapped?.(block);
    // a call loaded from code without its inputs (`countdown()`): a tap gives it the boxes
    if (block && (block.type === "cz_call" || block.type === "cz_call_value") && !loading && !workspace.isReadOnly()) fitCalls(workspace, { fill: true });
  });
  // Blockly gives the blocks of a read-only workspace no clicks (a file of the level, ✏️ off):
  // one clicked there is picked here, for its line in the code (linked.js)
  container.addEventListener("click", (event) => {
    if (!workspace.isReadOnly() || event.target.closest?.(".file-layer") !== container.closest(".file-layer")) return;
    const block = workspace.getBlockById(event.target.closest?.("[data-id]")?.getAttribute("data-id"));
    if (block && !block.isInFlyout) selectBlock(block);
    else if (Blockly.getSelected()?.workspace === workspace) Blockly.getSelected().unselect();
  });
  window.addEventListener("resize", () => Blockly.svgResize(workspace));
  darkQuery.addEventListener("change", () => workspace.setTheme(currentTheme()));
  // "Colours" in Look and feel, the ☀️/🌙 button, or the teacher's choice for the class
  window.addEventListener("codezoo-look", () => {
    if (workspace.getTheme() !== currentTheme()) workspace.setTheme(currentTheme());
  });
  bigTargets(workspace);
  roomForProgram(workspace, container);
  const marks = stepMarks(workspace, container);
  let onLoad = () => {};
  const api = {
    workspace,
    // building with commands (commands.js): the changes they make
    editor: readOnly ? null : createEditor({
      workspace,
      container,
      stateOf: (key) => (unlocked.includes(key) && PALETTE[key] ? structuredClone(PALETTE[key]) : null),
      at: marks.at,
      describe: nameBlock,
      history: () => api.history,
    }),
    // {undo(), redo()}: the page's own history, of the blocks and their code together
    // (documents.js); without one, Blockly's
    history: null,
    // called when a program was loaded: the blocks from before are gone
    onLoad(callback) {
      onLoad = callback;
    },
    setPalette(names) {
      unlocked = names;
      // a level that opens the # comment opens the note over several lines with it, and
      // one that opens True opens False with it (COMES_WITH)
      const keys = names.flatMap((name) => [name, ...(COMES_WITH[name] || [])]).filter((name) => PALETTE[name]);
      shownFamilies = [...new Set(keys.map((key) => paletteFamily(key).family))];
      // a fold keeps the palette where it was scrolled to
      const flyoutSpace = workspace.getFlyout?.()?.getWorkspace?.();
      const top = flyoutSpace?.scrollY ?? 0;
      workspace.updateToolbox({ kind: "flyoutToolbox", contents: toolboxContents(keys, { folded }) });
      if (top) workspace.getFlyout?.()?.getWorkspace?.()?.scrollbar?.set?.(0, -top);
      const flyout = flyoutSpace?.getParentSvg?.() || container;
      decorateLabels(flyout);
      // a tap on a group's or subgroup's name folds it, or opens it again
      for (const node of flyout.querySelectorAll(".blocklyFlyoutLabel.cz-fold:not([data-cz-fold])")) {
        const key = [...node.classList].find((c) => c.startsWith("cz-fold-"))?.slice("cz-fold-".length);
        if (!key) continue;
        node.setAttribute("data-cz-fold", "");
        node.addEventListener("click", () => {
          if (!folded.delete(key)) folded.add(key);
          api.setPalette(unlocked);
        });
      }
      onFold();
      // a fold or another palette changes the palette's width: the gutter follows its edge
      marks.schedule();
    },
    load(program, names, sourceText, positions) {
      loading = true;
      Blockly.Events.disable();
      try {
        workspace.clear();
        const context = { names, sourceText, positions, game, own: ownNames(program) };
        // a function or a class stands on its own, like in the code: the program's own
        // statements between them are a stack of their own. Top to bottom in code order,
        // which is the order toProgram() reads them back in (getTopBlocks(true))
        let y = 24;
        for (const group of topGroups(program.body)) {
          const first = chainState(group, context);
          if (!first) continue;
          // x: room on the left for the line numbers and step arrows (stepMarks)
          const block = Blockly.serialization.blocks.append({ ...first, x: 64, y }, workspace);
          Blockly.renderManagement?.triggerQueuedRenders?.();
          y += block.getHeightWidth().height + 32;
        }
      } finally {
        Blockly.Events.enable();
        loading = false;
      }
      workspace.clearUndo(); // the steps before this were about other blocks
      onLoad();
      fitCalls(workspace, { fill: false }); // the code is the truth here: no inputs added
      marks.schedule();
    },
    // the program put away while another file is open (documents.js), and brought back: the
    // blocks with their ids and places. Also a step back: then the view stays (no `scroll`)
    keep() {
      return {
        state: Blockly.serialization.workspaces.save(workspace),
        scroll: [workspace.scrollX, workspace.scrollY],
      };
    },
    restore({ state, scroll }) {
      const view = scroll || [workspace.scrollX, workspace.scrollY];
      loading = true;
      Blockly.Events.disable();
      try {
        Blockly.serialization.workspaces.load(state, workspace);
        fitCalls(workspace, { fill: false });
      } finally {
        Blockly.Events.enable();
        loading = false;
      }
      workspace.clearUndo();
      markLoose(workspace);
      onLoad();
      workspace.scroll(...view);
      marks.schedule();
    },
    // ✏️ off: the blocks can be looked at, not changed
    setLocked(on) {
      if (workspace.isReadOnly() === on) return;
      Blockly.hideChaff();
      workspace.setIsReadOnly(on);
    },
    // a helper file has another name: its `from … bring` blocks too; false when there is none
    renameImport(from, to) {
      const found = workspace.getBlocksByType("cz_import").filter((block) => block.getFieldValue("MODULE") === from);
      for (const block of found) block.setFieldValue(to, "MODULE");
      return found.length > 0;
    },
    // the Blocks bar's ▼/▶: every group and subgroup to its name only (its parent groups
    // stay open, so the subgroups' names show), or all open again (the default)
    setCollapsed(on) {
      folded = on ? new Set(shownFamilies) : new Set();
      api.setPalette(unlocked);
    },
    // every group in the palette folded to its name (the ▼/▶ shows ▶)
    isCollapsed() {
      return shownFamilies.length > 0 && shownFamilies.every((family) => folded.has(family) || folded.has(GALLERY_PARENT[family]));
    },
    // called whenever the palette is drawn again (a fold, a tap on a name, another level)
    onFold(callback) {
      onFold = callback;
    },
    // Rebuild the block definitions in the current language; load() the program again after.
    redefine() {
      defineBlocks();
      api.setPalette(unlocked);
    },
    // Cub mode: picture labels and big blocks; load() the program again after.
    setCub(on) {
      if (cubIcons === Boolean(on)) return false;
      cubIcons = Boolean(on);
      api.redefine();
      window.dispatchEvent(new CustomEvent("codezoo-cub"));
      return true;
    },
    // "posuň dole": most of what is seen at a time, never past the last block (dragging can go
    // into the empty room around them). x, y: -1, 0 or 1; false when no block is hidden that way
    scroll(x, y) {
      const metrics = workspace.getMetricsManager();
      const view = metrics.getViewMetrics();
      const blocks = metrics.getContentMetrics();
      if (!view.height || !blocks.height) return false;
      const EDGE = 24; // px beside the last block
      const along = (by, at, size, start, length) => {
        const end = start + length + EDGE - size;
        if (by > 0) return Math.max(at, Math.min(at + size * 0.7, end));
        if (by < 0) return Math.min(at, Math.max(at - size * 0.7, start - EDGE));
        return at;
      };
      const left = along(x, view.left, view.width, blocks.left, blocks.width);
      const top = along(y, view.top, view.height, blocks.top, blocks.height);
      // a few pixels are the edge only, not a hidden block
      if (Math.abs(left - view.left) + Math.abs(top - view.top) <= EDGE) return false;
      workspace.scroll(-left, -top);
      return true;
    },
    // called with a block the child tapped (or added with a tap)
    onTap(callback) {
      workspace.cubTapped = callback;
    },
    // the colour family of the block for an IR statement id (null: no block, or no family)
    familyOf(id) {
      const block = workspace.getBlockById(id);
      return block ? FAMILY[block.type] || null : null;
    },
    // a code line was tapped: make its block wiggle so the child sees which one it is
    wiggle(id) {
      const block = workspace.getBlockById(id);
      const svg = block?.getSvgRoot?.();
      if (!svg) return;
      selectBlock(block);
      svg.classList.remove("cz-wiggle");
      void svg.getBoundingClientRect();
      svg.classList.add("cz-wiggle");
      setTimeout(() => svg.classList.remove("cz-wiggle"), 700);
    },
    toProgram(names) {
      return workspaceToProgram(workspace, names);
    },
    // the gallery's "Use it": a palette entry added at the end of the program (as a tap on a
    // palette block does with big targets); false for a value block, which can't stand alone
    addEntry(key) {
      if (!PALETTE[key]) return false;
      const top = lastStack(workspace);
      const block = Blockly.serialization.blocks.append(galleryState(key), workspace);
      if (block.outputConnection) {
        block.dispose();
        return false;
      }
      const last = top && top !== block ? lastInStack(top) : null;
      if (last?.nextConnection && block.previousConnection) last.nextConnection.connect(block.previousConnection);
      else block.moveBy(56, 24 + workspace.getTopBlocks().length * 8);
      selectBlock(block);
      return true;
    },
    // the entry of the selected block, for opening the gallery at it
    selectedEntry() {
      let block = Blockly.getSelected?.();
      if (!block || block.workspace !== workspace) return null;
      return paletteKeyOf(block);
    },
    // ▶ on the block that runs next (kind "error": in red, on the block that broke)
    highlight(blockId, kind = "run") {
      // a value block (a number, `a + 1`) stands for the statement block it sits in
      const known = (id) => {
        let block = id ? workspace.getBlockById(id) : null;
        while (block?.outputConnection && block.getParent()) block = block.getParent();
        return block && !block.outputConnection ? block.id : null;
      };
      marks.step(blockId === END_OF_PROGRAM ? END_OF_PROGRAM : known(blockId), kind);
    },
    // --- beside the Python (linked.js) ---
    // called with the statement block picked now, null: none
    onSelect(callback) {
      workspace.addChangeListener((event) => {
        if (event.type !== Blockly.Events.SELECTED || loading) return;
        let block = event.newElementId ? workspace.getBlockById(event.newElementId) : null;
        while (block?.outputConnection && block.getParent()) block = block.getParent();
        callback(block && !block.outputConnection ? block.id : null);
      });
    },
    onScroll(callback) {
      workspace.addChangeListener((event) => event.type === Blockly.Events.VIEWPORT_CHANGE && callback());
    },
    lineOf: (id) => marks.lineOf(id),
    blockAt: (line) => marks.at(line),
    // glows, as the line of it in the code is marked; null: none
    point(id) {
      for (const block of workspace.getAllBlocks(false)) block.getSvgRoot()?.classList.toggle("cz-linked", block.id === id);
    },
    reveal: (id) => marks.reveal(id),
    // the lines' places, and under the last block the end of the program
    anchors() {
      const places = marks.places();
      if (!places.length) return [];
      return [...places, { line: Math.max(...places.map(({ line }) => line)) + 1, y: workspace.getBlocksBoundingBox().bottom }];
    },
    // what is seen and all there is, in workspace units
    view() {
      const { top, height } = workspace.getMetricsManager().getViewMetrics(true);
      const all = workspace.getBlocksBoundingBox();
      const pixel = 1 / workspace.scale;
      return { top, height: Math.min(height, marks.seenHeight() * pixel), start: all.top - 20 * pixel, end: all.bottom + 24 * pixel };
    },
    showFrom(y) {
      const { left } = workspace.getMetricsManager().getViewMetrics(true);
      workspace.scroll(-left * workspace.scale, -y * workspace.scale);
    },
    // line 1 at the top left, with room for the line numbers (zoom.js START)
    toStart() {
      Blockly.svgResize(workspace);
      const { left, top } = workspace.getBlocksBoundingBox();
      workspace.scroll(64 - left * workspace.scale, 20 - top * workspace.scale);
    },
    // {block id: code line}: the line number shown beside each block
    setLines(map) {
      marks.setLines(map);
    },
    resize() {
      Blockly.svgResize(workspace);
    },
  };
  return api;
}

// --- the block and command gallery (gallery.js) -------------------------------------

const FAMILY_OF_COLOUR = Object.fromEntries(Object.entries(COLOURS).map(([family, colour]) => [colour.toLowerCase(), family]));
// the order of the gallery's groups, as the palette grows through the modules
// The gallery shows a block that has room for other blocks (a loop, an `if`) with a small
// example inside, so its code shows what it is for (an empty `if … else` prints as
// `if False: pass`, without its `else`). Everything else is shown as the palette has it.
const sensor = (name) => ({ block: { type: "cz_sensor", fields: { SENSOR: name } } });
const stepOne = { block: { type: "cz_step", inputs: { N: num(1) } } };
const GALLERY_EXAMPLES = {
  for_range: { type: "cz_repeat", inputs: { COUNT: num(3), DO: stepOne } },
  while: { type: "cz_while", inputs: { COND: { block: { type: "cz_not", inputs: { A: sensor("is_blocked") } } }, DO: stepOne } },
  if: { type: "cz_if", inputs: { COND: sensor("item_here"), DO: { block: { type: "cz_grab" } } } },
  if_else: { type: "cz_if_else", inputs: { COND: sensor("is_blocked"), DO: { block: { type: "cz_turn_left" } }, ELSE: stepOne } },
  for_each: {
    type: "cz_for_each",
    fields: { VAR: "fruit" },
    inputs: {
      LIST: { block: { type: "cz_list", inputs: { A: txt("apple"), B: txt("pear") } } },
      DO: { block: { type: "cz_say", inputs: { TEXT: { block: { type: "cz_var", fields: { NAME: "fruit" } } } } } },
    },
  },
  def: {
    type: "cz_def",
    fields: { NAME: "hop", PARAMS: "" },
    inputs: { DO: { block: { type: "cz_step", inputs: { N: num(1) }, next: { block: { type: "cz_grab" } } } } },
  },
  try: {
    type: "cz_try",
    inputs: { DO: stepOne, EXCEPT: { block: { type: "cz_say", inputs: { TEXT: txt("Oops!") } } } },
  },
  class: {
    type: "cz_class",
    fields: { NAME: "Dog", BASES: "" },
    inputs: {
      DO: {
        block: {
          type: "cz_def",
          fields: { NAME: "bark", PARAMS: "self" },
          inputs: { DO: { block: { type: "cz_say", inputs: { TEXT: txt("Woof!") } } } },
        },
      },
    },
  },
};
const galleryState = (key) => structuredClone(GALLERY_EXAMPLES[key] || PALETTE[key]);

// the gallery's groups, in order; the animal's own commands, and variables with their
// values, are each one group with subgroups
// The toolbox in the gallery's order: by group and subgroup (GALLERY_GROUPS, GALLERY_PARENT),
// each with its name as a label, the blocks in a subgroup in the order the level opens them.
// Only the blocks the level opens (its own, and any a grown-up added) are there. In Cub mode
// no labels: the pictures speak for themselves.
const familyOfKey = new Map();
// a palette entry's family and its block's colour (built once, off screen)
function paletteFamily(key) {
  if (!familyOfKey.has(key)) {
    const workspace = new Blockly.Workspace();
    try {
      const block = Blockly.serialization.blocks.append(structuredClone(PALETTE[key]), workspace, { recordUndo: false });
      const colour = String(block.getColour()).toLowerCase();
      familyOfKey.set(key, { family: FAMILY_OF_TYPE[block.type] || FAMILY_OF_COLOUR[colour] || "note", colour });
    } catch {
      familyOfKey.set(key, { family: "note", colour: COLOURS.note.toLowerCase() });
    } finally {
      workspace.dispose();
    }
  }
  return familyOfKey.get(key);
}
// a label's colour travels in its class (cz-colour-rrggbb): decorateLabels draws it
const colourClass = (colour) => `cz-colour-${String(colour).replace("#", "")}`;
// The toolbox's labels as the gallery draws its headings: a group with a bar of its colour
// before its name, a subgroup with a small square (SVG has no ::before, so they're drawn in)
function decorateLabels(root) {
  const NS = "http://www.w3.org/2000/svg";
  for (const label of root.querySelectorAll(".blocklyFlyoutLabel:not([data-cz-mark])")) {
    const text = label.querySelector(".blocklyFlyoutLabelText");
    const colour = [...label.classList].find((c) => c.startsWith("cz-colour-"));
    if (!text || !colour) continue;
    label.setAttribute("data-cz-mark", "");
    const group = label.classList.contains("cz-toolbox-group");
    const box = text.getBBox();
    const mark = document.createElementNS(NS, "rect");
    const size = group ? { width: 4, height: box.height } : { width: 9, height: 9 };
    mark.setAttribute("x", box.x);
    mark.setAttribute("y", group ? box.y : box.y + (box.height - 9) / 2);
    mark.setAttribute("width", size.width);
    mark.setAttribute("height", size.height);
    mark.setAttribute("rx", group ? 1.5 : 2);
    mark.setAttribute("fill", `#${colour.slice("cz-colour-".length)}`);
    label.insertBefore(mark, text);
    text.setAttribute("x", Number(text.getAttribute("x") || 0) + size.width + (group ? 8 : 6));
  }
}

// ▼ an open group or subgroup, ▶ a folded one (the Blocks bar and the gallery)
export const FOLD_OPEN = "▼︎";
export const FOLD_SHUT = "▶︎";
// folded: the groups and subgroups whose blocks are hidden (a tap on a name, or the Blocks
// bar's ▼/▶ for all at once); a folded group hides its subgroups too. In Cub mode there
// are no names, so the blocks always show
function toolboxContents(keys, { folded = new Set() } = {}) {
  const blocks = (list) => list.map((key) => ({ kind: "block", ...structuredClone(PALETTE[key]) }));
  if (cubIcons) return blocks(keys);
  const byFamily = new Map();
  const colourOf = new Map(); // a family's colour: its first block's, as in the gallery
  for (const key of keys) {
    const { family, colour } = paletteFamily(key);
    if (!byFamily.has(family)) byFamily.set(family, []);
    byFamily.get(family).push(key);
    if (!colourOf.has(family)) colourOf.set(family, colour);
  }
  const order = [...GALLERY_GROUPS, ...[...byFamily.keys()].filter((f) => !GALLERY_GROUPS.includes(f))];
  const contents = [];
  let parent = null;
  for (const family of order) {
    const list = byFamily.get(family);
    if (!list) continue;
    const group = GALLERY_PARENT[family] || null;
    const colour = colourClass(colourOf.get(family));
    // the label's class names its group (cz-fold-motion): a tap on it folds that group
    const label = (key, kind) => ({
      kind: "label",
      text: `${folded.has(key) ? FOLD_SHUT : FOLD_OPEN} ${t(GROUP_NAMES[key] || key)}`,
      "web-class": `${kind} ${colour} cz-fold cz-fold-${key}`,
    });
    if (group && group !== parent) contents.push(label(group, "cz-toolbox-group"));
    parent = group;
    if (group && folded.has(group)) continue;
    contents.push(label(family, group ? "cz-toolbox-subgroup" : "cz-toolbox-group"));
    if (!folded.has(family)) contents.push(...blocks(list));
  }
  return contents;
}

// each group's and subgroup's name (translated with t()), in the gallery and the toolbox
export const GROUP_NAMES = {
  animal: "The animal's commands",
  types: "Types",
  motion: "Moving",
  action: "Actions",
  trick: "Tricks",
  party: "Dancing and music",
  say: "Saying",
  print: "Console",
  loop: "Loops",
  choices: "Questions and choices",
  logicop: "Logical operators",
  logic: "Branching (if, match)",
  bool: "True / False (bool)",
  sensor: "Looking around",
  variable: "Variables",
  math: "Numbers (int, float)",
  arith: "Arithmetic operators (+ - * /, +=)",
  text: "Text (str, can't be changed)",
  list: "Lists (list)",
  tuple: "Tuples (tuple, can't be changed)",
  dict: "Dictionaries (dict)",
  set: "Sets (set)",
  index: "Items and length (str, list, tuple, dict)",
  func: "Functions (sync): custom blocks",
  class: "Classes: custom types",
  module: "Modules",
  async: "Functions (async): custom blocks",
  error: "Errors",
  note: "Notes and more",
};
export const GALLERY_GROUPS = [
  "motion", "action", "say", "sensor", "trick", "party", "print", "loop", "logicop", "logic", "variable",
  "bool", "math", "arith", "text", "list", "tuple", "dict", "set", "index", "func", "async", "class",
  "module", "error", "note",
];
// Types: the kinds of values (a variable is only a name; its value has the type), each with
// what it can do: True / False; numbers with their maths; text;
// the collections; functions, async functions (things that take time) and classes. They keep their own colours; the gallery shows
// them as one group. The animal's commands are one group by colour (SHARED_COLOURS).
const TYPE_FAMILIES = ["bool", "math", "arith", "text", "list", "tuple", "dict", "set", "index", "func", "async", "class"];
// Questions and choices: the logical operators (==, and, or, not) and branching (if, match)
export const GALLERY_PARENT = {
  ...Object.fromEntries(SHARED_COLOURS.animal.map((family) => [family, "animal"])),
  logicop: "choices",
  logic: "choices",
  ...Object.fromEntries(TYPE_FAMILIES.map((family) => [family, "types"])),
};

// Every palette entry as the gallery shows it: built in an invisible workspace from the very
// toolbox entry the palette uses, so its words, colour and tooltip are the palette's, and its
// IR (for the code side, printed by the engine) is what the block becomes in a program.
// `names`: the animal's command names ({"grab": "catch"}). A value block (a number, `a + 1`)
// becomes an expression statement, so it prints as the expression alone.
// game blocks: only in the game page's gallery and palette
const GAME_ONLY = new Set(["handler", "go", "win", "lose", "score_add"]);

// a block's own picture: the image at its very start ("" for a block without one)
function ownPicture(block) {
  const first = block.inputList[0]?.fieldRow[0];
  return first instanceof Blockly.FieldImage ? first.getText() : "";
}
// the block's own words only, without the blocks in its slots: "repeat -times (count with
// i )" for a loop, "set count to" (the level list's command names, app.js)
function ownWords(block) {
  return block.inputList
    .flatMap((input) => input.fieldRow)
    .filter((field) => !(field instanceof Blockly.FieldImage) && field.isVisible())
    .map((field) => String(field.getText() ?? "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
// the block's words, its own picture and those of the blocks in it left out
function wordsOnly(block) {
  const pictures = block
    .getDescendants(false)
    .flatMap((b) => b.inputList.flatMap((input) => input.fieldRow))
    .filter((field) => field instanceof Blockly.FieldImage)
    .map((field) => field.getText())
    .filter(Boolean);
  let words = block.toString(undefined, "…");
  for (const picture of new Set(pictures)) words = words.split(picture).join(" ");
  return words.replace(/\s+/g, " ").trim();
}

export function galleryEntries(names = {}, { game = false } = {}) {
  defineBlocks();
  const workspace = new Blockly.Workspace();
  const entries = [];
  entries.skipped = {}; // key -> why it couldn't be built (for tests/test_gallery.py)
  try {
    for (const [key] of Object.entries(PALETTE)) {
      if (GAME_ONLY.has(key) && !game) continue;
      let block;
      try {
        block = Blockly.serialization.blocks.append({ ...galleryState(key), id: `g_${key}` }, workspace, { recordUndo: false });
      } catch (error) {
        entries.skipped[key] = String(error?.message || error); // a block this build doesn't define
        continue;
      }
      const statement = !block.outputConnection;
      const stmts = statement
        ? [blockToStmt(block, names)].filter(Boolean)
        : [{ type: "ExprStmt", id: `g_${key}.expr`, value: exprOf(block, names) }];
      const tooltip = String(typeof block.getTooltip === "function" ? block.getTooltip() : block.tooltip || "");
      const [python, meaning] = tooltip.includes(" · ") ? [tooltip.slice(0, tooltip.lastIndexOf(" · ")), tooltip.slice(tooltip.lastIndexOf(" · ") + 3)] : ["", tooltip];
      entries.push({
        key,
        type: block.type,
        statement,
        colour: block.getColour(),
        family: FAMILY_OF_TYPE[block.type] || FAMILY_OF_COLOUR[String(block.getColour()).toLowerCase()] || "note",
        icon: ownPicture(block),
        // "…": an empty socket; a note shows its own words (its text is in a hidden field too)
        words: block.type === "cz_note" ? t("A note over several lines") : wordsOnly(block),
        name: block.type === "cz_note" ? t("A note over several lines") : ownWords(block) || wordsOnly(block),
        python,
        meaning,
        stmts,
      });
    }
  } finally {
    workspace.dispose();
  }
  return entries;
}

// One real block, drawn read-only, for the gallery's card.
export function createPreview(container) {
  defineBlocks();
  const workspace = Blockly.inject(container, {
    readOnly: true,
    theme: currentTheme(),
    renderer: "zelos",
    media: "vendor/blockly/media/",
    sounds: false,
    move: { scrollbars: false, drag: false, wheel: false },
    zoom: { controls: false, startScale: 0.9 },
  });
  return {
    show(key) {
      workspace.setTheme(currentTheme());
      workspace.clear();
      if (!PALETTE[key]) return;
      Blockly.Events.disable();
      try {
        Blockly.serialization.blocks.append({ ...galleryState(key), x: 10, y: 10 }, workspace);
      } finally {
        Blockly.Events.enable();
      }
      // the box as tall as the block (a loop with its example is taller than `step`)
      const block = workspace.getTopBlocks()[0];
      const height = block ? block.getHeightWidth().height * workspace.scale : 60;
      container.style.height = container.style.minHeight = `${Math.min(Math.max(height + 22, 64), 280)}px`;
      Blockly.svgResize(workspace);
    },
    resize() {
      Blockly.svgResize(workspace);
    },
  };
}

// What a block says when it is read aloud: "Step 3", "Repeat 4 times".
export function describeBlock(block) {
  const number = (name) => {
    const target = block.getInputTargetBlock(name);
    return target?.type === "cz_number" ? target.getFieldValue("NUM") : "";
  };
  switch (block.type) {
    case "cz_step":
      return t("Step {n}", { n: number("N") || 1 });
    case "cz_turn_left":
      return t("Turn left");
    case "cz_turn_right":
      return t("Turn right");
    case "cz_grab":
      return t("Grab");
    case "cz_repeat": {
      const inside = [];
      for (let child = block.getInputTargetBlock("DO"); child; child = child.getNextBlock()) {
        inside.push(describeBlock(child));
      }
      const times = t("Repeat {n} times", { n: number("COUNT") || "" });
      return inside.length ? `${times}: ${inside.join(", ")}` : times;
    }
    default: {
      const tip = block.getTooltip?.();
      const text = typeof tip === "string" ? tip : "";
      return text.split(" · ").pop() || "";
    }
  }
}

// A block's name in the answers to commands: "if not here", "fly 2". Shorter than what is read
// aloud for a tap, which explains the block.
function nameBlock(block) {
  const word = (id) => wordFor(id, lang());
  const question = (b) => {
    if (b?.type === "cz_not") return `${word("not")} ${question(b.getInputTargetBlock("A"))}`;
    const key = b?.getFieldValue("SENSOR") || b?.getFieldValue("TRICK");
    const id = Object.keys(QUESTIONS).find((one) => QUESTIONS[one] === key);
    return id ? word(id) : b ? "…" : "?";
  };
  switch (block.type) {
    case "cz_if":
    case "cz_if_else":
      return `${word("if")} ${question(block.getInputTargetBlock("COND"))}`;
    case "cz_while":
      return `${word("while")} ${question(block.getInputTargetBlock("COND"))}`;
    case "cz_say": {
      const text = block.getInputTargetBlock("TEXT");
      return `${word("say")} ${text?.type === "cz_text" ? `“${text.getFieldValue("TEXT")}”` : "…"}`;
    }
    case "cz_trick":
      return word(block.getFieldValue("TRICK"));
    case "cz_trick_number": {
      const number = block.getInputTargetBlock("N");
      return `${word(block.getFieldValue("TRICK"))} ${number?.type === "cz_number" ? number.getFieldValue("NUM") : "…"}`;
    }
    default:
      return describeBlock(block);
  }
}

// --- IR -> blocks ------------------------------------------------------------

// A "do countdown" block fits its "teach countdown": one slot for each of its inputs, with a
// number in it to type over (a new call, or one renamed, would otherwise have only empty
// slots, and the run stops with "`countdown` needs input `n`"); slots it doesn't take are
// hidden. A call of a name with no "teach" block keeps both slots. `fill: false` (loading
// code) only hides slots, so the blocks never show an input the code doesn't have.
function fitCalls(workspace, { fill }) {
  const params = new Map();
  for (const b of workspace.getAllBlocks(false)) {
    if (b.type !== "cz_def" && b.type !== "cz_async_def") continue;
    params.set(b.getFieldValue("NAME"), String(b.getFieldValue("PARAMS") || "").split(",").map((p) => p.trim()).filter(Boolean));
  }
  for (const call of workspace.getAllBlocks(false)) {
    if (call.type !== "cz_call" && call.type !== "cz_call_value") continue;
    const takes = params.get(call.getFieldValue("NAME"));
    let changed = false;
    ["A", "B"].forEach((slot, i) => {
      const input = call.getInput(slot);
      const target = input?.connection?.targetBlock();
      if (!input) return;
      const used = !takes || i < takes.length;
      if (!used && target?.isShadow()) {
        input.connection.setShadowState(null);
      } else if (used && takes && !target && fill && !call.isInFlyout) {
        input.connection.setShadowState({ type: "cz_number", fields: { NUM: 0 } });
      }
      // a block the child put in an unused slot stays in sight
      const visible = used || Boolean(input.connection.targetBlock());
      if (input.isVisible() !== visible) {
        input.setVisible(visible);
        changed = true;
      }
    });
    if (changed && call.rendered) call.queueRender ? call.queueRender() : call.render();
  }
}

// top-level statements split into stacks: each def or class alone, the rest grouped
const standsAlone = (stmt) => stmt.type === "FunctionDef" || stmt.type === "ClassDef";
function topGroups(stmts) {
  const groups = [];
  for (const stmt of stmts) {
    const last = groups.at(-1);
    if (last && !standsAlone(stmt) && !standsAlone(last[0])) last.push(stmt);
    else groups.push([stmt]);
  }
  return groups;
}

// the stack new blocks go under: the last one (the program's own code comes after its functions)
const lastStack = (workspace) =>
  workspace.getTopBlocks(true).filter((b) => b.previousConnection || b.nextConnection).at(-1);

function chainState(stmts, context) {
  const states = stmts.map((stmt) => blockState(stmt, context));
  for (let i = states.length - 2; i >= 0; i--) states[i].next = { block: states[i + 1] };
  return states[0] || null;
}

const isConst = (node, kind) => node && node.type === "Const" && typeof node.value === kind;
const noKeywords = (call) => !call.keywords || call.keywords.length === 0;

// A plain number or text goes in as a shadow block: drop a variable on it and it hides,
// take the variable away and it comes back.
function input(expr, context) {
  const state = exprState(expr, context);
  return state.type === "cz_number" || state.type === "cz_text" ? { shadow: state } : { block: state };
}

function exprState(expr, context) {
  const base = { id: expr.id };
  const reach = context.names.reach;
  if (
    expr.type === "Await" && reach && expr.value.type === "Call" && expr.value.func === reach
    && expr.value.args.length === 1 && !expr.value.keywords.length
  ) {
    return { ...base, type: "cz_reach", inputs: { N: input(expr.value.args[0], context) } };
  }
  switch (expr.type) {
    case "Lambda":
      if (expr.params.every((p) => p.default == null && (p.kind || "plain") === "plain")) {
        return { ...base, type: "cz_lambda", fields: { PARAMS: expr.params.map((p) => p.name).join(", ") }, inputs: { BODY: input(expr.body, context) } };
      }
      break;
    case "Const":
      if (typeof expr.value === "number") return { ...base, type: "cz_number", fields: { NUM: expr.value } };
      if (typeof expr.value === "string") {
        const quote = TEXT_QUOTES.includes(expr.quote) ? expr.quote : '"';
        return { ...base, type: "cz_text", fields: { QUOTE: quote, TEXT: expr.value } };
      }
      if (typeof expr.value === "boolean") return { ...base, type: "cz_bool", fields: { BOOL: expr.value ? "True" : "False" } };
      break;
    case "Name":
      return { ...base, type: "cz_var", fields: { NAME: expr.name } };
    case "UnaryOp":
      if (expr.op === "not") return { ...base, type: "cz_not", inputs: { A: input(expr.operand, context) } };
      if (expr.op === "-" && isConst(expr.operand, "number")) {
        return { ...base, type: "cz_number", fields: { NUM: -expr.operand.value } };
      }
      break;
    case "BinOp":
      if (MATH_OPS.includes(expr.op)) {
        return {
          ...base,
          type: "cz_math",
          fields: { OP: expr.op },
          inputs: { A: input(expr.left, context), B: input(expr.right, context) },
        };
      }
      break;
    case "Compare":
      if (expr.ops.length === 1 && COMPARE_OPS.includes(expr.ops[0])) {
        return {
          ...base,
          type: "cz_compare",
          fields: { OP: expr.ops[0] },
          inputs: { A: input(expr.left, context), B: input(expr.comparators[0], context) },
        };
      }
      break;
    case "BoolOp": {
      // a and b and c -> ((a and b) and c), flattened again on the way back
      let state = exprState(expr.values[0], context);
      for (let i = 1; i < expr.values.length; i++) {
        state = {
          id: i === expr.values.length - 1 ? expr.id : `${expr.id}.${i}`,
          type: "cz_logic",
          fields: { OP: expr.op },
          inputs: { A: { block: state }, B: input(expr.values[i], context) },
        };
      }
      return state;
    }
    case "Call": {
      const sensor = SENSORS.find((name) => context.names[name] === expr.func);
      if (sensor && expr.args.length === 0 && noKeywords(expr)) {
        return { ...base, type: "cz_sensor", fields: { SENSOR: sensor } };
      }
      if (expr.func === "str" && expr.args.length === 1 && noKeywords(expr)) {
        return { ...base, type: "cz_str", inputs: { VALUE: input(expr.args[0], context) } };
      }
      if (expr.func === "len" && expr.args.length === 1 && noKeywords(expr)) {
        return { ...base, type: "cz_len", inputs: { VALUE: input(expr.args[0], context) } };
      }
      const trick = TRICK_VALUES.find((name) => context.names[name] === expr.func);
      if (trick && expr.args.length === 0 && noKeywords(expr)) {
        return { ...base, type: "cz_trick_value", fields: { TRICK: trick } };
      }
      if (isUserCall(expr, context)) {
        return withArgs({ ...base, type: "cz_call_value", fields: { NAME: expr.func } }, expr.args, context);
      }
      break;
    }
    case "List":
      if (expr.elts.length <= LIST_SLOTS.length && expr.elts.every((e) => e.type !== "Starred")) {
        const inputs = Object.fromEntries(expr.elts.map((e, i) => [LIST_SLOTS[i], input(e, context)]));
        return { ...base, type: "cz_list", inputs };
      }
      break;
    case "Dict":
      if (expr.keys.length <= DICT_SLOTS.length && expr.keys.every((k) => k !== null)) {
        const inputs = {};
        expr.keys.forEach((key, i) => {
          inputs[DICT_SLOTS[i][0]] = input(key, context);
          inputs[DICT_SLOTS[i][1]] = input(expr.values[i], context);
        });
        return { ...base, type: "cz_dict_of", inputs };
      }
      break;
    case "FString": {
      // text, value, text, value, text: up to two plain {value}s (no !r, no :>5)
      const texts = [""];
      const values = [];
      let fits = true;
      for (const part of expr.parts) {
        if (part.type === "Const" && typeof part.value === "string") texts[texts.length - 1] += part.value;
        else if (part.type === "FormattedValue" && !part.conversion && !part.spec) {
          values.push(part.value);
          texts.push("");
        } else fits = false;
      }
      // f"…", f'…', f"""…""" and f'''…''' are all the same f-string; one over several lines
      // stays code as written (a block's text boxes hold one line)
      if (!fits || values.length > FSTRING_VALUES.length || texts.some((text) => text.includes("\n"))) break;
      const fields = Object.fromEntries(FSTRING_TEXTS.map((name, i) => [name, texts[i] || ""]));
      const inputs = Object.fromEntries(values.map((v, i) => [FSTRING_VALUES[i], input(v, context)]));
      return { ...base, type: "cz_fstring", fields, inputs };
    }
    case "Tuple":
      if (expr.elts.length <= LIST_SLOTS.length && expr.elts.every((e) => e.type !== "Starred")) {
        const inputs = Object.fromEntries(expr.elts.map((e, i) => [LIST_SLOTS[i], input(e, context)]));
        return { ...base, type: "cz_tuple_of", inputs };
      }
      break;
    case "Set":
      if (expr.elts.length <= LIST_SLOTS.length && expr.elts.every((e) => e.type !== "Starred")) {
        const inputs = Object.fromEntries(expr.elts.map((e, i) => [LIST_SLOTS[i], input(e, context)]));
        return { ...base, type: "cz_set_of", inputs };
      }
      break;
    case "Subscript":
      if (expr.index.type !== "Slice") {
        return { ...base, type: "cz_index", inputs: { VALUE: input(expr.value, context), INDEX: input(expr.index, context) } };
      }
      break;
    case "MethodCall":
      if (expr.method === "get" && expr.args.length === 2 && noKeywords(expr)) {
        return {
          ...base,
          type: "cz_get",
          inputs: { VALUE: input(expr.obj, context), KEY: input(expr.args[0], context), DEFAULT: input(expr.args[1], context) },
        };
      }
      if (expr.method === "items" && expr.args.length === 0 && noKeywords(expr)) {
        return { ...base, type: "cz_items", inputs: { VALUE: input(expr.obj, context) } };
      }
      if (TEXT_METHODS.includes(expr.method) && expr.args.length === 0 && noKeywords(expr)) {
        return {
          ...base,
          type: "cz_text_method",
          fields: { METHOD: expr.method },
          inputs: { VALUE: input(expr.obj, context) },
        };
      }
      break;
  }
  return {
    id: expr.id,
    type: "cz_raw_value",
    fields: { TEXT: rawLabel(expr, context, true) },
    data: JSON.stringify({ raw: expr }),
  };
}

// One `case` of a match: a value or `_` as plain case blocks, any other pattern (or a guard)
// kept exactly, showing its line as typed
function caseState(one, context) {
  const body = chainState(one.body, context);
  const inner = body ? { DO: { block: body } } : {};
  const pattern = one.pattern;
  if (!one.guard && pattern.type === "PatternCapture" && pattern.name == null) {
    return { id: one.id, type: "cz_case_else", ...(body ? { inputs: inner } : {}) };
  }
  if (!one.guard && pattern.type === "PatternCapture") {
    return { id: one.id, type: "cz_case", inputs: { VALUE: { block: { type: "cz_var", fields: { NAME: pattern.name } } }, ...inner } };
  }
  if (!one.guard && pattern.type === "PatternValue" && pattern.value.type === "Const") {
    return { id: one.id, type: "cz_case", inputs: { VALUE: input(pattern.value, context), ...inner } };
  }
  const span = context.positions?.[one.id];
  const line = span && context.sourceText ? context.sourceText.split("\n")[span.line - 1] || "" : "";
  const text = line.trim().replace(/^case\s+/, "").replace(/:\s*(#.*)?$/, "") || "…";
  return {
    id: one.id,
    type: "cz_case_raw",
    fields: { TEXT: text },
    data: JSON.stringify({ pattern, guard: one.guard }),
    ...(body ? { inputs: inner } : {}),
  };
}

// A call to a command the learner taught (not an animal action, not a Python builtin).
function isUserCall(call, context) {
  const actions = new Set(Object.values(context.names));
  return !actions.has(call.func) && !BUILTINS.has(call.func) && call.args.length <= 2 && noKeywords(call)
    && call.args.every((a) => a.type !== "Starred");
}

function withArgs(state, args, context) {
  if (!args.length) return state;
  return { ...state, inputs: Object.fromEntries(args.map((a, i) => [["A", "B"][i], input(a, context)])) };
}

// Zoo party: dance("hop"), play("C", 2), drum("boom"), rest(2) as their blocks; a left-out
// input gets the command's own default (one beat, "hop", "boom"), as Python would
function partyState(base, func, args, context) {
  const at = (i, fallback) => (args.length > i ? input(args[i], context) : fallback);
  switch (func) {
    case "dance":
      return args.length <= 1 ? { ...base, type: "cz_dance", inputs: { MOVE: at(0, txt("hop")) } } : null;
    case "play":
      return args.length === 1 || args.length === 2
        ? { ...base, type: "cz_play", inputs: { NOTE: at(0, txt("C")), BEATS: at(1, num(1)) } }
        : null;
    case "drum":
      return args.length <= 1 ? { ...base, type: "cz_drum", inputs: { SOUND: at(0, txt("boom")) } } : null;
    case "rest":
      return args.length <= 1 ? { ...base, type: "cz_rest", inputs: { BEATS: at(0, num(1)) } } : null;
    default:
      return null;
  }
}

// The names a program teaches itself (def, class, import): its own `def dance(...)` is its
// own command, not the Zoo party's (a call to it stays a "run dance" block)
function ownNames(program) {
  const found = new Set();
  const walk = (node) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object") return;
    if ((node.type === "FunctionDef" || node.type === "ClassDef") && node.name) found.add(node.name);
    if (node.type === "Import") for (const item of node.names || []) found.add(typeof item === "string" ? item : item.asname || item.name);
    for (const value of Object.values(node)) if (value && typeof value === "object") walk(value);
  };
  walk(program?.body);
  return found;
}

const simpleName = (node) => node && node.type === "Name";

function blockState(stmt, context) {
  const { names } = context;
  const base = { id: stmt.id };
  if (stmt.comment != null) base.data = JSON.stringify({ comment: stmt.comment });
  const body = (stmts) => {
    const first = chainState(stmts, context);
    return first ? { block: first } : undefined;
  };
  const withInputs = (state, inputs) => {
    const clean = Object.fromEntries(Object.entries(inputs).filter(([, v]) => v));
    return Object.keys(clean).length ? { ...state, inputs: clean } : state;
  };

  if (
    stmt.type === "With" && !stmt.is_async && stmt.items.length === 1
    && (!stmt.items[0].target || stmt.items[0].target.type === "Name")
  ) {
    const [item] = stmt.items;
    return withInputs(
      { ...base, type: "cz_with", fields: { AS: item.target?.name || "" } },
      { CTX: input(item.context, context), DO: body(stmt.body) },
    );
  }
  if (stmt.type === "Match") {
    const states = stmt.cases.map((one) => caseState(one, context));
    for (let i = states.length - 2; i >= 0; i--) states[i].next = { block: states[i + 1] };
    return withInputs({ ...base, type: "cz_match" }, { SUBJECT: input(stmt.subject, context), CASES: states[0] ? { block: states[0] } : undefined });
  }
  // the game page: handlers and the game's own commands get their own blocks
  if (context.game) {
    const handler = stmt.type === "FunctionDef" && GAME_HANDLERS[stmt.name];
    if (
      handler && !stmt.decorators?.length && !stmt.is_async
      && stmt.params.map((p) => p.name).join() === handler.join() && stmt.params.every((p) => p.default == null)
    ) {
      return withInputs({ ...base, type: "cz_handler", fields: { HANDLER: stmt.name } }, { DO: body(stmt.body) });
    }
    const value = stmt.type === "ExprStmt" ? stmt.value : null;
    if (value?.type === "Call" && noKeywords(value)) {
      if (value.func === "go" && value.args.length === 1) return { ...base, type: "cz_go", inputs: { DIR: input(value.args[0], context) } };
      if (value.func === "win" && !value.args.length) return { ...base, type: "cz_win" };
      if (value.func === "lose" && !value.args.length) return { ...base, type: "cz_lose" };
    }
    if (
      value?.type === "MethodCall" && value.method === "add" && value.obj?.type === "Name" && value.obj.name === "score"
      && value.args.length === 1 && noKeywords(value)
    ) {
      return { ...base, type: "cz_score_add", inputs: { N: input(value.args[0], context) } };
    }
  }
  if (stmt.type === "ExprStmt" && stmt.value.type === "Call" && noKeywords(stmt.value)) {
    const { func, args } = stmt.value;
    if (func === names.step && args.length <= 1) {
      const n = args.length ? input(args[0], context) : { shadow: { type: "cz_number", fields: { NUM: 1 } } };
      return { ...base, type: "cz_step", inputs: { N: n } };
    }
    if (args.length === 0 && func === names.turn_left) return { ...base, type: "cz_turn_left" };
    if (args.length === 0 && func === names.turn_right) return { ...base, type: "cz_turn_right" };
    if (args.length === 0 && func === names.grab) return { ...base, type: "cz_grab" };
    if (func === names.say && args.length === 1) return { ...base, type: "cz_say", inputs: { TEXT: input(args[0], context) } };
    if (func === "print" && args.length === 1) return { ...base, type: "cz_print", inputs: { TEXT: input(args[0], context) } };
    const trick = TRICK_STATEMENTS.find((t) => names[t] === func);
    if (trick && args.length === 0) return { ...base, type: "cz_trick", fields: { TRICK: trick } };
    if (func === names.build && args.length === 1) return { ...base, type: "cz_build", inputs: { LOG: input(args[0], context) } };
    const party = !context.own?.has(func) && partyState(base, func, args, context);
    if (party) return party;
    if (isUserCall(stmt.value, context)) return withArgs({ ...base, type: "cz_call", fields: { NAME: func } }, args, context);
  }
  if (
    stmt.type === "ExprStmt" && stmt.value.type === "MethodCall" && stmt.value.method === "append"
    && simpleName(stmt.value.obj) && stmt.value.args.length === 1 && noKeywords(stmt.value)
  ) {
    return { ...base, type: "cz_append", fields: { VAR: stmt.value.obj.name }, inputs: { VALUE: input(stmt.value.args[0], context) } };
  }
  if (stmt.type === "Break") return { ...base, type: "cz_break" };
  if (stmt.type === "Continue") return { ...base, type: "cz_continue" };
  if (stmt.type === "Return") {
    return withInputs({ ...base, type: "cz_return" }, { VALUE: stmt.value ? input(stmt.value, context) : undefined });
  }
  const plainDef = stmt.type === "FunctionDef" && !stmt.decorators?.length && !stmt.returns
    && !stmt.type_params?.length
    && stmt.params.every((p) => p.default == null && (p.kind || "plain") === "plain" && !p.annotation);
  if (plainDef) {
    return withInputs(
      {
        ...base,
        type: stmt.is_async ? "cz_async_def" : "cz_def",
        fields: { NAME: stmt.name, PARAMS: stmt.params.map((p) => p.name).join(", ") },
      },
      { DO: body(stmt.body) },
    );
  }
  if (
    stmt.type === "ClassDef" && !stmt.decorators?.length && !stmt.keywords?.length
    && !stmt.type_params?.length && stmt.bases.every(simpleName)
  ) {
    return withInputs(
      { ...base, type: "cz_class", fields: { NAME: stmt.name, BASES: stmt.bases.map((b) => b.name).join(", ") } },
      { DO: body(stmt.body) },
    );
  }
  if (["FunctionDef", "ClassDef", "With"].includes(stmt.type)) {
    const { body: inner, ...head } = stmt;
    return withInputs(
      {
        ...base,
        type: "cz_outline",
        fields: { TEXT: outlineLabel(stmt, context) },
        data: JSON.stringify({ head, ...(stmt.comment != null ? { comment: stmt.comment } : {}) }),
      },
      { DO: body(inner) },
    );
  }
  if (stmt.type === "ExprStmt" && stmt.value.type === "Yield" && stmt.value.value) {
    return { ...base, type: "cz_yield", inputs: { VALUE: input(stmt.value.value, context) } };
  }
  if (stmt.type === "ExprStmt" && stmt.value.type === "Await") {
    return { ...base, type: "cz_await", inputs: { VALUE: input(stmt.value.value, context) } };
  }
  if (
    stmt.type === "ExprStmt" && stmt.value.type === "Call" && noKeywords(stmt.value)
    && stmt.value.args.length === 1
  ) {
    const trick = TRICK_NUMBER.find((name) => names[name] === stmt.value.func);
    if (trick) return { ...base, type: "cz_trick_number", fields: { TRICK: trick }, inputs: { N: input(stmt.value.args[0], context) } };
  }
  if (
    stmt.type === "Try" && stmt.handlers.length === 1 && !stmt.orelse.length && !stmt.finalbody.length
    && (stmt.handlers[0].kind == null || simpleName(stmt.handlers[0].kind))
  ) {
    const handler = stmt.handlers[0];
    return withInputs(
      { ...base, type: "cz_try", fields: { KIND: handler.kind ? handler.kind.name : "", AS: handler.name || "" } },
      { DO: body(stmt.body), EXCEPT: body(handler.body) },
    );
  }
  if (
    stmt.type === "Raise" && stmt.exc && stmt.exc.type === "Call" && stmt.exc.args.length <= 1
    && noKeywords(stmt.exc)
  ) {
    return withInputs(
      { ...base, type: "cz_raise", fields: { KIND: stmt.exc.func } },
      { MSG: stmt.exc.args.length ? input(stmt.exc.args[0], context) : undefined },
    );
  }
  if (stmt.type === "Import" && stmt.names.length) {
    return { ...base, type: "cz_import", fields: { MODULE: stmt.module, NAMES: stmt.names.join(", ") } };
  }
  if (stmt.type === "Global") return { ...base, type: "cz_global", fields: { NAMES: stmt.names.join(", ") } };
  if (stmt.type === "For" && !stmt.is_async && simpleName(stmt.target) && !(stmt.iter.type === "Call" && stmt.iter.func === "range")) {
    return withInputs(
      { ...base, type: "cz_for_each", fields: { VAR: stmt.target.name } },
      { LIST: input(stmt.iter, context), DO: body(stmt.body) },
    );
  }
  if (
    stmt.type === "For" && !stmt.is_async &&
    simpleName(stmt.target) &&
    stmt.iter.type === "Call" &&
    stmt.iter.func === "range" &&
    stmt.iter.args.length === 1 &&
    noKeywords(stmt.iter)
  ) {
    return withInputs(
      { ...base, type: "cz_repeat", fields: { VAR: stmt.target.name } },
      { COUNT: input(stmt.iter.args[0], context), DO: body(stmt.body) },
    );
  }
  if (stmt.type === "While") {
    return withInputs({ ...base, type: "cz_while" }, { COND: input(stmt.test, context), DO: body(stmt.body) });
  }
  if (stmt.type === "If") {
    const type = stmt.orelse.length ? "cz_if_else" : "cz_if";
    return withInputs(
      { ...base, type },
      { COND: input(stmt.test, context), DO: body(stmt.body), ELSE: stmt.orelse.length ? body(stmt.orelse) : undefined },
    );
  }
  if (stmt.type === "Assign" && simpleName(stmt.target)) {
    return { ...base, type: "cz_set", fields: { VAR: stmt.target.name }, inputs: { VALUE: input(stmt.value, context) } };
  }
  if (stmt.type === "AugAssign" && simpleName(stmt.target) && CHANGE_OPS.includes(`${stmt.op}=`)) {
    return {
      ...base,
      type: "cz_change",
      fields: { VAR: stmt.target.name, OP: `${stmt.op}=` },
      inputs: { VALUE: input(stmt.value, context) },
    };
  }
  if (stmt.type === "Comment") return { ...base, type: "cz_comment", fields: { TEXT: stmt.text } };
  // a text standing alone on its lines ("""…"""): a note for people; a plain "text" alone
  // on its line is no note, it stays code as it was written
  if (stmt.type === "ExprStmt" && stmt.value?.type === "Const" && typeof stmt.value.value === "string" && isNote(stmt, context)) {
    return { ...base, type: "cz_note", fields: { TEXT: stmt.value.value } };
  }

  return {
    id: stmt.id,
    type: "cz_raw",
    fields: { TEXT: rawLabel(stmt, context, false) },
    data: JSON.stringify({ raw: stmt }),
  };
}

// "@sneaky · def sneak():": the decorators and the header line of a statement with a body
function outlineLabel(stmt, { sourceText, positions }) {
  const span = positions && positions[stmt.id];
  if (!span || !sourceText) return stmt.type === "With" ? "with …:" : `${stmt.name}`;
  const lines = sourceText.split("\n").slice(span.line - 1, span.end_line);
  const decorators = [];
  let head = "";
  for (const line of lines) {
    const text = line.trim();
    if (text.startsWith("@")) decorators.push(text);
    else {
      head = text;
      break;
    }
  }
  const label = [...decorators, head].join(" · ");
  return label.length > 60 ? `${label.slice(0, 59)}…` : label;
}

// is this text alone on its line written as a note ("""…""" or '''…''')? Without the source
// to look at, a text over several lines is one
function isNote(stmt, { sourceText, positions } = {}) {
  const span = positions && (positions[stmt.value.id] || positions[stmt.id]);
  if (!span || !sourceText) return stmt.value.value.includes("\n");
  const line = sourceText.split("\n")[span.line - 1] || "";
  return /^[rRuU]?("""|''')/.test(line.slice(span.col).trimStart());
}

function rawLabel(node, { sourceText, positions }, isValue) {
  let text = node.type === "RawCode" ? node.text : "";
  const span = positions && positions[node.id];
  if (!text && span && sourceText) {
    const lines = sourceText.split("\n");
    text = span.line === span.end_line && isValue
      ? (lines[span.line - 1] || "").slice(span.col, span.end_col)
      : lines[span.line - 1] || "";
  }
  const first = (text || node.type).split("\n")[0].trim();
  return first.length > 40 ? `${first.slice(0, 39)}…` : first;
}

// --- blocks -> IR ------------------------------------------------------------

function workspaceToProgram(workspace, names) {
  const body = [];
  for (const top of workspace.getTopBlocks(true)) {
    if (top.outputConnection) continue; // a loose value block does nothing on its own
    body.push(...chainToStmts(top, names));
  }
  return { type: "Program", id: "program", body };
}

function chainToStmts(first, names) {
  const out = [];
  for (let block = first; block; block = block.getNextBlock()) {
    if (block.isInsertionMarker()) continue;
    const stmt = blockToStmt(block, names);
    if (stmt) out.push(stmt);
  }
  return out;
}

function readData(block) {
  try {
    return block.data ? JSON.parse(block.data) : {};
  } catch {
    return {};
  }
}

function call(id, func, args = []) {
  return { type: "ExprStmt", id, value: { type: "Call", id: `${id}.call`, func, args, keywords: [] } };
}

function constant(id, value) {
  return { type: "Const", id, value };
}

function name(id, text) {
  return { type: "Name", id, name: safeName(text) };
}

// The value plugged into `inputName`, or a default when the socket is empty.
function exprAt(block, inputName, fallback, names) {
  const child = block.getInputTargetBlock(inputName);
  return child ? exprOf(child, names) : constant(`${block.id}.${inputName.toLowerCase()}`, fallback);
}

// the BEATS socket of play / rest: [] for the default one beat (an empty socket, or its
// own number left at 1), else [the beats]
function beatsAt(block, names) {
  const child = block.getInputTargetBlock("BEATS");
  const one = !child || (child.isShadow() && child.type === "cz_number" && Number(child.getFieldValue("NUM")) === 1);
  return one ? [] : [exprOf(child, names)];
}

function exprOf(block, names) {
  const id = block.id;
  switch (block.type) {
    case "cz_number":
      return constant(id, Number(block.getFieldValue("NUM")));
    case "cz_text": {
      const quote = block.getFieldValue("QUOTE");
      const text = constant(id, block.getFieldValue("TEXT"));
      return quote && quote !== '"' ? { ...text, quote } : text;
    }
    case "cz_bool":
      return constant(id, block.getFieldValue("BOOL") === "True");
    case "cz_var":
      return name(id, block.getFieldValue("NAME"));
    case "cz_math":
      return {
        type: "BinOp",
        id,
        op: block.getFieldValue("OP"),
        left: exprAt(block, "A", 0, names),
        right: exprAt(block, "B", 0, names),
      };
    case "cz_compare":
      return {
        type: "Compare",
        id,
        left: exprAt(block, "A", 0, names),
        ops: [block.getFieldValue("OP")],
        comparators: [exprAt(block, "B", 0, names)],
      };
    case "cz_logic": {
      const op = block.getFieldValue("OP");
      const left = exprAt(block, "A", false, names);
      const right = exprAt(block, "B", false, names);
      const values = left.type === "BoolOp" && left.op === op ? [...left.values, right] : [left, right];
      return { type: "BoolOp", id, op, values };
    }
    case "cz_not":
      return { type: "UnaryOp", id, op: "not", operand: exprAt(block, "A", false, names) };
    case "cz_sensor": {
      const sensor = block.getFieldValue("SENSOR");
      return { type: "Call", id, func: names[sensor] || sensor, args: [], keywords: [] };
    }
    case "cz_str":
      return { type: "Call", id, func: "str", args: [exprAt(block, "VALUE", "", names)], keywords: [] };
    case "cz_text_method":
      return {
        type: "MethodCall",
        id,
        obj: exprAt(block, "VALUE", "", names),
        method: block.getFieldValue("METHOD"),
        args: [],
        keywords: [],
      };
    case "cz_len":
      return { type: "Call", id, func: "len", args: [exprAt(block, "VALUE", "", names)], keywords: [] };
    case "cz_trick_value": {
      const trick = block.getFieldValue("TRICK");
      return { type: "Call", id, func: names[trick] || trick, args: [], keywords: [] };
    }
    case "cz_call_value":
      return { type: "Call", id, func: safeName(block.getFieldValue("NAME")), args: callArgs(block, names), keywords: [] };
    case "cz_reach":
      return {
        type: "Await",
        id,
        value: { type: "Call", id: `${id}.call`, func: names.reach || "reach", args: [exprAt(block, "N", 0, names)], keywords: [] },
      };
    case "cz_list":
      return {
        type: "List",
        id,
        elts: LIST_SLOTS.map((slot) => block.getInputTargetBlock(slot)).filter(Boolean).map((child) => exprOf(child, names)),
      };
    case "cz_dict_of": {
      const pairs = DICT_SLOTS.filter(([key]) => block.getInputTargetBlock(key));
      return {
        type: "Dict",
        id,
        keys: pairs.map(([key]) => exprOf(block.getInputTargetBlock(key), names)),
        values: pairs.map(([, val]) => exprAt(block, val, null, names)),
      };
    }
    case "cz_fstring": {
      const parts = [];
      const text = (value, n) => {
        if (value) parts.push(constant(`${id}.t${n}`, value));
      };
      FSTRING_TEXTS.forEach((name, i) => {
        text(String(block.getFieldValue(name) ?? ""), i + 1);
        const slot = FSTRING_VALUES[i];
        const child = slot && block.getInputTargetBlock(slot);
        if (child) parts.push({ type: "FormattedValue", id: `${id}.v${i + 1}`, value: exprOf(child, names), conversion: null, spec: null });
      });
      return { type: "FString", id, parts };
    }
    case "cz_tuple_of":
      return {
        type: "Tuple",
        id,
        elts: LIST_SLOTS.map((slot) => block.getInputTargetBlock(slot)).filter(Boolean).map((child) => exprOf(child, names)),
      };
    case "cz_set_of": {
      const elts = LIST_SLOTS.map((slot) => block.getInputTargetBlock(slot)).filter(Boolean).map((child) => exprOf(child, names));
      // an empty set is set(): {} would be a dictionary
      return elts.length ? { type: "Set", id, elts } : { type: "Call", id, func: "set", args: [], keywords: [] };
    }
    case "cz_index":
      return { type: "Subscript", id, value: exprAt(block, "VALUE", "", names), index: exprAt(block, "INDEX", 0, names) };
    case "cz_get":
      return {
        type: "MethodCall",
        id,
        obj: exprAt(block, "VALUE", null, names),
        method: "get",
        args: [exprAt(block, "KEY", "", names), exprAt(block, "DEFAULT", 0, names)],
        keywords: [],
      };
    case "cz_items":
      return { type: "MethodCall", id, obj: exprAt(block, "VALUE", null, names), method: "items", args: [], keywords: [] };
    case "cz_lambda":
      return {
        type: "Lambda",
        id,
        params: nameList(block.getFieldValue("PARAMS")).map((param, i) => ({ type: "Param", id: `${id}.p${i}`, name: param, default: null })),
        body: exprAt(block, "BODY", null, names),
      };
    case "cz_raw_value": {
      const data = readData(block);
      if (data.raw) return reId(data.raw, id);
      break;
    }
  }
  return constant(id, null);
}

function blockToStmt(block, names) {
  const id = block.id;
  const data = readData(block);
  const body = (inputName) => chainToStmts(block.getInputTargetBlock(inputName), names);
  let stmt;
  switch (block.type) {
    case "cz_step":
      stmt = call(id, names.step, [exprAt(block, "N", 1, names)]);
      break;
    case "cz_turn_left":
      stmt = call(id, names.turn_left);
      break;
    case "cz_turn_right":
      stmt = call(id, names.turn_right);
      break;
    case "cz_grab":
      stmt = call(id, names.grab);
      break;
    case "cz_say":
      stmt = call(id, names.say, [exprAt(block, "TEXT", "", names)]);
      break;
    // Zoo party: one beat is play()'s and rest()'s own default, so the code leaves it out
    // (`play("C")`) unless a beat count or a block is put in its socket
    case "cz_dance":
      stmt = call(id, "dance", [exprAt(block, "MOVE", "hop", names)]);
      break;
    case "cz_play":
      stmt = call(id, "play", [exprAt(block, "NOTE", "C", names), ...beatsAt(block, names)]);
      break;
    case "cz_drum":
      stmt = call(id, "drum", [exprAt(block, "SOUND", "boom", names)]);
      break;
    case "cz_rest":
      stmt = call(id, "rest", beatsAt(block, names));
      break;
    case "cz_print":
      stmt = call(id, "print", [exprAt(block, "TEXT", "", names)]);
      break;
    case "cz_repeat":
      stmt = {
        type: "For",
        id,
        target: name(`${id}.var`, block.getFieldValue("VAR")),
        iter: { type: "Call", id: `${id}.range`, func: "range", args: [exprAt(block, "COUNT", 3, names)], keywords: [] },
        body: body("DO"),
      };
      break;
    case "cz_while":
      stmt = { type: "While", id, test: exprAt(block, "COND", false, names), body: body("DO") };
      break;
    case "cz_if":
    case "cz_if_else":
      stmt = {
        type: "If",
        id,
        test: exprAt(block, "COND", false, names),
        body: body("DO"),
        orelse: block.type === "cz_if_else" ? body("ELSE") : [],
      };
      break;
    case "cz_set":
      stmt = { type: "Assign", id, target: name(`${id}.var`, block.getFieldValue("VAR")), value: exprAt(block, "VALUE", 0, names) };
      break;
    case "cz_change":
      stmt = {
        type: "AugAssign",
        id,
        target: name(`${id}.var`, block.getFieldValue("VAR")),
        op: block.getFieldValue("OP").slice(0, -1),
        value: exprAt(block, "VALUE", 1, names),
      };
      break;
    case "cz_comment":
      stmt = { type: "Comment", id, text: block.getFieldValue("TEXT") };
      break;
    case "cz_note":
      stmt = { type: "ExprStmt", id, value: constant(`${id}.text`, String(block.getFieldValue("TEXT") ?? "")) };
      break;
    case "cz_break":
      stmt = { type: "Break", id };
      break;
    case "cz_continue":
      stmt = { type: "Continue", id };
      break;
    case "cz_with": {
      const as = String(block.getFieldValue("AS") || "").trim();
      stmt = {
        type: "With",
        id,
        items: [{ type: "WithItem", id: `${id}.item`, context: exprAt(block, "CTX", null, names), target: as ? name(`${id}.as`, as) : null }],
        body: body("DO"),
        is_async: false,
      };
      break;
    }
    case "cz_match": {
      const cases = [];
      for (let child = block.getInputTargetBlock("CASES"); child; child = child.getNextBlock()) {
        const caseBody = chainToStmts(child.getInputTargetBlock("DO"), names);
        const data = readData(child);
        let pattern;
        if (child.type === "cz_case_else") pattern = { type: "PatternCapture", id: `${child.id}.p`, name: null };
        else if (child.type === "cz_case_raw" && data.pattern) pattern = reId(data.pattern, `${child.id}.p`);
        else {
          const target = child.getInputTargetBlock("VALUE");
          // a variable in a case catches the value (Python's rule); anything else is compared
          pattern = target?.type === "cz_var"
            ? { type: "PatternCapture", id: `${child.id}.p`, name: safeName(target.getFieldValue("NAME")) }
            : { type: "PatternValue", id: `${child.id}.p`, value: exprAt(child, "VALUE", 0, names) };
        }
        const guard = child.type === "cz_case_raw" && data.guard ? reId(data.guard, `${child.id}.g`) : null;
        cases.push({ type: "MatchCase", id: child.id, pattern, guard, body: caseBody });
      }
      stmt = { type: "Match", id, subject: exprAt(block, "SUBJECT", null, names), cases };
      break;
    }
    case "cz_handler": {
      const handler = block.getFieldValue("HANDLER");
      stmt = {
        type: "FunctionDef",
        id,
        name: handler,
        params: (GAME_HANDLERS[handler] || []).map((param, i) => ({ type: "Param", id: `${id}.p${i}`, name: param, default: null })),
        body: body("DO"),
      };
      break;
    }
    case "cz_go":
      stmt = call(id, "go", [exprAt(block, "DIR", "up", names)]);
      break;
    case "cz_win":
      stmt = call(id, "win");
      break;
    case "cz_lose":
      stmt = call(id, "lose");
      break;
    case "cz_score_add":
      stmt = {
        type: "ExprStmt",
        id,
        value: { type: "MethodCall", id: `${id}.call`, obj: name(`${id}.score`, "score"), method: "add", args: [exprAt(block, "N", 1, names)], keywords: [] },
      };
      break;
    case "cz_def":
      stmt = {
        type: "FunctionDef",
        id,
        name: safeName(block.getFieldValue("NAME")),
        params: nameList(block.getFieldValue("PARAMS")).map((param, i) => ({ type: "Param", id: `${id}.p${i}`, name: param, default: null })),
        body: body("DO"),
      };
      break;
    case "cz_call":
      stmt = {
        type: "ExprStmt",
        id,
        value: { type: "Call", id: `${id}.call`, func: safeName(block.getFieldValue("NAME")), args: callArgs(block, names), keywords: [] },
      };
      break;
    case "cz_return": {
      const child = block.getInputTargetBlock("VALUE");
      stmt = { type: "Return", id, value: child ? exprOf(child, names) : null };
      break;
    }
    case "cz_try": {
      const kind = block.getFieldValue("KIND").trim();
      const as = block.getFieldValue("AS").trim();
      stmt = {
        type: "Try",
        id,
        body: body("DO"),
        handlers: [
          {
            type: "ExceptHandler",
            id: `${id}.except`,
            kind: kind ? name(`${id}.kind`, kind) : null,
            name: as ? safeName(as) : null,
            body: body("EXCEPT"),
          },
        ],
        orelse: [],
        finalbody: [],
      };
      break;
    }
    case "cz_raise": {
      const child = block.getInputTargetBlock("MSG");
      stmt = {
        type: "Raise",
        id,
        exc: { type: "Call", id: `${id}.exc`, func: safeName(block.getFieldValue("KIND")), args: child ? [exprOf(child, names)] : [], keywords: [] },
      };
      break;
    }
    case "cz_for_each":
      stmt = { type: "For", id, target: name(`${id}.var`, block.getFieldValue("VAR")), iter: exprAt(block, "LIST", null, names), body: body("DO") };
      break;
    case "cz_append":
      stmt = {
        type: "ExprStmt",
        id,
        value: {
          type: "MethodCall",
          id: `${id}.call`,
          obj: name(`${id}.var`, block.getFieldValue("VAR")),
          method: "append",
          args: [exprAt(block, "VALUE", null, names)],
          keywords: [],
        },
      };
      break;
    case "cz_import":
      stmt = { type: "Import", id, module: safeName(block.getFieldValue("MODULE")), names: nameList(block.getFieldValue("NAMES")) };
      break;
    case "cz_global":
      stmt = { type: "Global", id, names: nameList(block.getFieldValue("NAMES")) };
      break;
    case "cz_trick": {
      const trick = block.getFieldValue("TRICK");
      stmt = call(id, names[trick] || trick);
      break;
    }
    case "cz_build":
      stmt = call(id, names.build || "build", [exprAt(block, "LOG", "oak", names)]);
      break;
    case "cz_raw":
      return data.raw ? reId(data.raw, id) : null;
    case "cz_outline":
      if (!data.head) return null;
      stmt = { ...reId(data.head, id), body: body("DO") };
      break;
    case "cz_yield":
      stmt = {
        type: "ExprStmt",
        id,
        value: { type: "Yield", id: `${id}.yield`, value: exprAt(block, "VALUE", 1, names) },
      };
      break;
    case "cz_await":
      stmt = {
        type: "ExprStmt",
        id,
        value: { type: "Await", id: `${id}.await`, value: exprAt(block, "VALUE", 1, names) },
      };
      break;
    case "cz_trick_number": {
      const trick = block.getFieldValue("TRICK");
      stmt = call(id, names[trick] || trick, [exprAt(block, "N", 1, names)]);
      break;
    }
    case "cz_class":
      stmt = {
        type: "ClassDef",
        id,
        name: safeName(block.getFieldValue("NAME")),
        bases: nameList(block.getFieldValue("BASES")).map((base, i) => name(`${id}.b${i}`, base)),
        keywords: [],
        body: body("DO"),
        decorators: [],
        type_params: [],
      };
      break;
    case "cz_async_def":
      stmt = {
        type: "FunctionDef",
        id,
        name: safeName(block.getFieldValue("NAME")),
        params: nameList(block.getFieldValue("PARAMS")).map((param, i) => ({ type: "Param", id: `${id}.p${i}`, name: param, default: null })),
        body: body("DO"),
        is_async: true,
      };
      break;
    default:
      return null;
  }
  if (data.comment != null) stmt.comment = data.comment;
  return stmt;
}

const KEYWORDS = new Set([
  "False", "None", "True", "and", "as", "assert", "async", "await", "break", "class", "continue",
  "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in",
  "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
]);

// "a, b" -> ["a", "b"]: the names typed into a field, each made safe
function nameList(text) {
  return String(text).split(",").map((part) => part.trim()).filter(Boolean).map(safeName);
}

function callArgs(block, names) {
  return ["A", "B"].map((slot) => block.getInputTargetBlock(slot)).filter(Boolean).map((child) => exprOf(child, names));
}

function safeName(text) {
  const value = String(text).trim();
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) && !KEYWORDS.has(value) ? value : "x";
}

// A copied raw block must not reuse the ids of the original.
function reId(node, rootId) {
  let counter = 0;
  const visit = (item, isRoot) => {
    if (Array.isArray(item)) return item.map((child) => visit(child, false));
    if (item && typeof item === "object") {
      const copy = {};
      for (const [key, child] of Object.entries(item)) copy[key] = visit(child, false);
      if ("type" in copy && "id" in copy) copy.id = isRoot ? rootId : `${rootId}.${counter++}`;
      return copy;
    }
    return item;
  };
  return visit(node, true);
}
