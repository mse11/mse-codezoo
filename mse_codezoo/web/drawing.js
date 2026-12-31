// Drawing on clothes ("My zoo"): the wings and the cape are flat sheets to draw on, with a crayon,
// a brush, a pencil or a spray can.
// Every line is drawn on both halves, so anything becomes a pattern. A drawing is kept as its
// lines, not as a picture: [{c: "rrggbb" ("" rubs out), s: 1-3 (how thick), p: [x, y, x, y…],
// t: the tool, when it isn't the crayon}], with x and y from 0 to 255. wardrobe.js puts the finished sheet on the animal.

export const DRAWN = ["wings", "cape"];
export const MOST_LINES = 150; // as in profiles.py, with MOST_POINTS for all of them together
export const MOST_POINTS = 6000;
export const TOOLS = ["crayon", "brush", "pencil", "spray"]; // and the rubber, which has no colour
const WIDTH = { 1: 0.022, 2: 0.05, 3: 0.1 }; // of the sheet

// The right half of each sheet, from 0 to 1 (0.5 is the middle); the left one mirrors it.
// ["M", x, y], ["C", x1, y1, x2, y2, x, y]
export const SHEETS = {
  wings: {
    base: "#fff1cf",
    edge: "#5b4a8a",
    shapes: [
      [["M", 0.53, 0.52], ["C", 0.54, 0.24, 0.74, 0.01, 0.92, 0.07], ["C", 1.04, 0.12, 0.99, 0.42, 0.83, 0.5], ["C", 0.73, 0.55, 0.6, 0.55, 0.53, 0.52]],
      [["M", 0.53, 0.5], ["C", 0.64, 0.52, 0.86, 0.53, 0.88, 0.69], ["C", 0.9, 0.88, 0.72, 0.99, 0.63, 0.89], ["C", 0.56, 0.81, 0.53, 0.64, 0.53, 0.5]],
    ],
  },
  cape: {
    base: "#d6293f",
    edge: "#8f1527",
    shapes: [[["M", 0.5, 0.02], ["C", 0.66, 0.02, 0.8, 0.02, 0.98, 0.02], ["C", 0.98, 0.3, 0.98, 0.7, 0.98, 0.98], ["C", 0.8, 0.98, 0.66, 0.98, 0.5, 0.98]]],
  },
};

export const mirrored = (shape) => shape.map(([kind, ...at]) => [kind, ...at.map((value, i) => (i % 2 ? value : 1 - value))]);

function outline(sheet, size) {
  const path = new Path2D();
  for (const shape of sheet.shapes) {
    for (const half of [shape, mirrored(shape)]) {
      for (const [kind, ...at] of half) path[kind === "M" ? "moveTo" : "bezierCurveTo"](...at.map((value) => value * size));
    }
  }
  return path;
}

// The colour with small gaps in it, as wax or lead leaves on paper: a pattern to draw with
const papers = new Map();
function grainy(g, colour, gaps) {
  const key = `${colour} ${gaps}`;
  if (!papers.has(key)) {
    if (papers.size > 40) papers.clear();
    const tile = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
    const dots = tile.getContext("2d");
    dots.fillStyle = `#${colour}`;
    dots.fillRect(0, 0, 128, 128);
    dots.globalCompositeOperation = "destination-out";
    const next = dice(7);
    for (let i = 0; i < 2600; i++) {
      dots.fillStyle = `rgba(0, 0, 0, ${next() * gaps})`;
      dots.fillRect(next() * 128, next() * 128, 1.6, 1.6);
    }
    papers.set(key, tile);
  }
  return g.createPattern(papers.get(key), "repeat");
}

// chance that comes out the same each time: a drawing looks the same whenever it is drawn
export function dice(seed) {
  let now = (seed % 2147483646) + 1;
  return () => (now = (now * 16807) % 2147483647) / 2147483647;
}

function drawLine(g, size, { c, s, p, t = "crayon" }) {
  const width = WIDTH[s] * size;
  g.globalCompositeOperation = c ? "source-over" : "destination-out";
  if (c && t === "spray") return spray(g, size, c, width, p);
  // what the line is drawn with, one over the other: [colour, width, how strong]
  const coats = !c
    ? [["#000000", 1, 1]]
    : {
        crayon: [[grainy(g, c, 0.45), 1, 1]],
        pencil: [[grainy(g, c, 0.9), 0.3, 0.95]],
        brush: [[`#${c}`, 1.25, 0.35], [`#${c}`, 0.95, 1]], // wet paint, with a soft edge
      }[t];
  for (const [colour, wide, strong] of coats) {
    g.strokeStyle = colour;
    g.lineWidth = Math.max(1, width * wide);
    g.globalAlpha = strong;
    for (const flip of [false, true]) {
      g.beginPath();
      for (let i = 0; i < p.length; i += 2) {
        const x = ((flip ? 255 - p[i] : p[i]) / 255) * size;
        const y = (p[i + 1] / 255) * size;
        if (i === 0) g.moveTo(x, y);
        g.lineTo(x + 0.01, y); // a single dot too: a line of no length at all isn't drawn
      }
      g.stroke();
    }
  }
  g.globalAlpha = 1;
}

// a cloud of fine drops along the line, thinner towards its edge
function spray(g, size, colour, width, p) {
  const next = dice(p[0] * 251 + p[1] * 13 + 1);
  const drop = Math.max(1, size / 240);
  g.fillStyle = `#${colour}`;
  const puff = (x, y) => {
    for (let k = 0; k < 42; k++) {
      const turn = next() * Math.PI * 2;
      const far = next() * width * 1.1;
      const [dx, dy] = [Math.cos(turn) * far, Math.sin(turn) * far];
      for (const at of [x + dx, size - x - dx]) g.fillRect(at, y + dy, drop, drop);
    }
  };
  for (let i = 0; i < p.length; i += 2) {
    const [x, y] = [(p[i] / 255) * size, (p[i + 1] / 255) * size];
    if (i === 0) {
      for (let k = 0; k < 4; k++) puff(x, y);
      continue;
    }
    const [ax, ay] = [(p[i - 2] / 255) * size, (p[i - 1] / 255) * size];
    const steps = Math.min(40, Math.ceil(Math.hypot(x - ax, y - ay) / (width * 0.25)));
    for (let k = 1; k <= steps; k++) puff(ax + ((x - ax) * k) / steps, ay + ((y - ay) * k) / steps);
  }
}

const layer = (size) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const g = canvas.getContext("2d");
  g.lineCap = g.lineJoin = "round";
  return { canvas, g };
};

// The finished lines, kept while the next one is being drawn over them
const finished = new WeakMap(); // the lines -> {size, canvas}
function linesOn(lines, size) {
  const kept = finished.get(lines);
  if (kept?.size === size) return kept.canvas;
  const { canvas, g } = layer(size);
  for (const line of lines) drawLine(g, size, line);
  finished.set(lines, { size, canvas });
  return canvas;
}

// Draws the sheet with its lines on a square canvas. now: the line being drawn, over the others.
// base: the sheet's own colour, when it was painted.
// whole: also outside its shape (a picture for the 3D model, which cuts it out itself)
export function drawSheet(canvas, item, lines = [], { whole = false, now = null, base = null } = {}) {
  const sheet = SHEETS[item];
  const size = canvas.width;
  let ink = linesOn(lines, size);
  if (now) {
    const { canvas: over, g } = layer(size);
    g.drawImage(ink, 0, 0);
    drawLine(g, size, now);
    ink = over;
  }
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, size, size);
  const shape = outline(sheet, size);
  g.save();
  if (!whole) g.clip(shape);
  g.fillStyle = base ? `#${base}` : sheet.base;
  g.fillRect(0, 0, size, size);
  g.drawImage(ink, 0, 0);
  g.restore();
  if (item === "cape" && whole) return;
  g.strokeStyle = sheet.edge;
  g.lineWidth = size * 0.018;
  g.stroke(shape);
}

// Is there room for one more line?
export const roomFor = (lines, line) => lines.length < MOST_LINES && lines.reduce((sum, { p }) => sum + p.length, line.p.length) <= MOST_POINTS * 2;

// A pattern in one colour, for who can't draw one (or wants a quick start): dots, stripes, waves
// or rings, on the right half (the left one follows)
export function pattern(kind, c, s, t = "crayon") {
  const lines = [];
  const line = (...points) => lines.push({ c, s, ...(t === "crayon" ? {} : { t }), p: points.map((value) => Math.max(0, Math.min(255, Math.round(value)))) });
  const all = [
    () => {
      for (let y = 24; y < 250; y += 38) for (let x = 146 + ((y / 38) % 2 < 1 ? 0 : 18); x < 250; x += 36) line(x, y);
    },
    () => {
      for (let y = 30; y < 250; y += 34) line(130, y + 14, 250, y - 14);
    },
    () => {
      for (let y = 36; y < 240; y += 44) line(...Array.from({ length: 16 }, (_, i) => [130 + i * 8, y + Math.sin(i * 0.9) * 11]).flat());
    },
    () => {
      for (const [x, y, r] of [[205, 66, 34], [205, 66, 14], [185, 185, 26], [185, 185, 9]]) line(...Array.from({ length: 21 }, (_, i) => [x + Math.cos((i / 20) * Math.PI * 2) * r, y + Math.sin((i / 20) * Math.PI * 2) * r]).flat());
    },
  ];
  all[kind % all.length]();
  return lines;
}
