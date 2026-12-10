// The block icons: line drawings on a 24×24 grid (round 2px strokes), each shown on a pale
// disc of its `colour` with its lines in a dark shade of that colour, where the drawing gives no
// colour of its own (blocks.js iconImage). The key is the picture a block
// names (pic("👣", …)); `draw` is the SVG inside <svg viewBox="0 0 24 24">, `text` a sign set
// in bold instead.
// GENERATED: a designer edits the SVG files (`codezoo icons export DIR`) and
// `codezoo icons import DIR` writes this file; don't edit it by hand.
export const BLOCK_ICONS = {
  "👣": {
    "name": "step",
    "about": "step(n): walk forward",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><ellipse cx=\"34\" cy=\"68\" rx=\"12\" ry=\"19\" transform=\"rotate(-10 34 68)\" fill=\"#000\"/><circle cx=\"24\" cy=\"42\" r=\"3.6\" fill=\"#000\"/><circle cx=\"30.5\" cy=\"39\" r=\"3.8\" fill=\"#000\"/><circle cx=\"37\" cy=\"39\" r=\"3.6\" fill=\"#000\"/><circle cx=\"43\" cy=\"41.5\" r=\"3.2\" fill=\"#000\"/><ellipse cx=\"66\" cy=\"40\" rx=\"12\" ry=\"19\" transform=\"rotate(10 66 40)\" fill=\"#000\"/><circle cx=\"57\" cy=\"14.5\" r=\"3.2\" fill=\"#000\"/><circle cx=\"63\" cy=\"12\" r=\"3.6\" fill=\"#000\"/><circle cx=\"69.5\" cy=\"12\" r=\"3.8\" fill=\"#000\"/><circle cx=\"76\" cy=\"14.5\" r=\"3.6\" fill=\"#000\"/></g>"
  },
  "↺": {
    "name": "turn-left",
    "about": "turn_left(): turn a quarter left",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><ellipse cx=\"22.44\" cy=\"44.88\" rx=\"7.92\" ry=\"12.54\" transform=\"rotate(-10 22.44 44.88)\" fill=\"#000\"/><circle cx=\"15.84\" cy=\"27.72\" r=\"2.38\" fill=\"#000\"/><circle cx=\"20.13\" cy=\"25.74\" r=\"2.51\" fill=\"#000\"/><circle cx=\"24.42\" cy=\"25.74\" r=\"2.38\" fill=\"#000\"/><circle cx=\"28.38\" cy=\"27.39\" r=\"2.11\" fill=\"#000\"/><ellipse cx=\"43.56\" cy=\"26.4\" rx=\"7.92\" ry=\"12.54\" transform=\"rotate(10 43.56 26.4)\" fill=\"#000\"/><circle cx=\"37.62\" cy=\"9.57\" r=\"2.11\" fill=\"#000\"/><circle cx=\"41.58\" cy=\"7.92\" r=\"2.38\" fill=\"#000\"/><circle cx=\"45.87\" cy=\"7.92\" r=\"2.51\" fill=\"#000\"/><circle cx=\"50.16\" cy=\"9.57\" r=\"2.38\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M77.1 85.98 V70.89 Q77.1 62.01 68.22 62.01 H61.12\" fill=\"none\"/><path d=\"M63.78 54.02 L54.02 62.01 L63.78 70 Z\" fill=\"#000\"/></g>"
  },
  "↻": {
    "name": "turn-right",
    "about": "turn_right(): turn a quarter right",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><ellipse cx=\"22.44\" cy=\"44.88\" rx=\"7.92\" ry=\"12.54\" transform=\"rotate(-10 22.44 44.88)\" fill=\"#000\"/><circle cx=\"15.84\" cy=\"27.72\" r=\"2.38\" fill=\"#000\"/><circle cx=\"20.13\" cy=\"25.74\" r=\"2.51\" fill=\"#000\"/><circle cx=\"24.42\" cy=\"25.74\" r=\"2.38\" fill=\"#000\"/><circle cx=\"28.38\" cy=\"27.39\" r=\"2.11\" fill=\"#000\"/><ellipse cx=\"43.56\" cy=\"26.4\" rx=\"7.92\" ry=\"12.54\" transform=\"rotate(10 43.56 26.4)\" fill=\"#000\"/><circle cx=\"37.62\" cy=\"9.57\" r=\"2.11\" fill=\"#000\"/><circle cx=\"41.58\" cy=\"7.92\" r=\"2.38\" fill=\"#000\"/><circle cx=\"45.87\" cy=\"7.92\" r=\"2.51\" fill=\"#000\"/><circle cx=\"50.16\" cy=\"9.57\" r=\"2.38\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M62.9 85.98 V70.89 Q62.9 62.01 71.78 62.01 H78.88\" fill=\"none\"/><path d=\"M76.22 54.02 L85.98 62.01 L76.22 70 Z\" fill=\"#000\"/></g>"
  },
  "✋": {
    "name": "grab",
    "about": "grab(): pick up what is on the square",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M23.76 62.04 Q15.84 59.4 13.2 50.16 L6.6 35.64 Q3.96 29.04 9.24 27.72 Q13.2 26.4 16.5 31.68 L19.8 38.28 L19.8 14.52 Q19.8 9.24 24.42 9.24 Q29.04 9.24 29.04 14.52 L29.04 31.68 L29.7 9.24 Q29.7 3.96 34.32 3.96 Q38.94 3.96 38.94 9.24 L38.94 31.68 L39.6 11.88 Q39.6 6.6 44.22 6.6 Q48.84 6.6 48.84 11.88 L48.84 33 L49.5 19.8 Q49.5 15.18 53.79 15.18 Q58.08 15.18 58.08 19.8 L58.08 44.88 Q58.08 62.04 40.92 62.04 Z\" fill=\"#000\"/><path d=\"M27.72 46.2 Q34.32 50.16 42.24 46.2\" fill=\"none\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><circle cx=\"70\" cy=\"73.55\" r=\"13.32\" fill=\"#000\"/><path d=\"M70 60.23 Q73.55 53.13 80.66 54.9 Q76.22 61.12 70 60.23 Z\" fill=\"#000\"/></g>"
  },
  "➜": {
    "name": "go",
    "about": "go(direction): move one square (games)",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><ellipse cx=\"22.44\" cy=\"44.88\" rx=\"7.92\" ry=\"12.54\" transform=\"rotate(-10 22.44 44.88)\" fill=\"#000\"/><circle cx=\"15.84\" cy=\"27.72\" r=\"2.38\" fill=\"#000\"/><circle cx=\"20.13\" cy=\"25.74\" r=\"2.51\" fill=\"#000\"/><circle cx=\"24.42\" cy=\"25.74\" r=\"2.38\" fill=\"#000\"/><circle cx=\"28.38\" cy=\"27.39\" r=\"2.11\" fill=\"#000\"/><ellipse cx=\"43.56\" cy=\"26.4\" rx=\"7.92\" ry=\"12.54\" transform=\"rotate(10 43.56 26.4)\" fill=\"#000\"/><circle cx=\"37.62\" cy=\"9.57\" r=\"2.11\" fill=\"#000\"/><circle cx=\"41.58\" cy=\"7.92\" r=\"2.38\" fill=\"#000\"/><circle cx=\"45.87\" cy=\"7.92\" r=\"2.51\" fill=\"#000\"/><circle cx=\"50.16\" cy=\"9.57\" r=\"2.38\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M54.02 70 H75.33\" fill=\"none\"/><path d=\"M72.66 59.34 L86.87 70 L72.66 80.66 Z\" fill=\"#000\"/></g>"
  },
  "💬": {
    "name": "say",
    "about": "say(text): a speech bubble",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M22 22 H78 A10 10 0 0 1 88 32 V58 A10 10 0 0 1 78 68 H44 L28 82 V68 H22 A10 10 0 0 1 12 58 V32 A10 10 0 0 1 22 22 Z\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"38\" cy=\"42\" r=\"4\" fill=\"#000\"/><circle cx=\"62\" cy=\"42\" r=\"4\" fill=\"#000\"/><path d=\"M40 52 Q50 61 60 52\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "💃": {
    "name": "dance",
    "about": "dance(move): a dance move on the spot",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"17\" r=\"11\" fill=\"#000\"/><path d=\"M50 31 L30 74 L70 74 Z\" fill=\"#000\"/><path d=\"M45 40 L24 22\" fill=\"none\" stroke-width=\"4\"/><path d=\"M55 40 L78 50\" fill=\"none\" stroke-width=\"4\"/><path d=\"M42 74 L38 93\" fill=\"none\" stroke-width=\"4\"/><path d=\"M58 74 L70 91\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "🎵": {
    "name": "play-note",
    "about": "play(note, beats): a note on the animal's own instrument",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><ellipse cx=\"30\" cy=\"76\" rx=\"13\" ry=\"10\" transform=\"rotate(-20 30 76)\" fill=\"#000\"/><ellipse cx=\"72\" cy=\"66\" rx=\"13\" ry=\"10\" transform=\"rotate(-20 72 66)\" fill=\"#000\"/><path d=\"M42 72 V22\" fill=\"none\" stroke-width=\"4\"/><path d=\"M84 62 V12\" fill=\"none\" stroke-width=\"4\"/><path d=\"M42 20 L84 10 L84 24 L42 34 Z\" fill=\"#000\"/></g>"
  },
  "🥁": {
    "name": "drum",
    "about": "drum(sound): a drum beat",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M14 46 V74 A36 12 0 0 0 86 74 V46\" fill=\"#000\"/><ellipse cx=\"50\" cy=\"46\" rx=\"36\" ry=\"12\" fill=\"#fff\"/><path d=\"M14 60 L32 84 L50 62 L68 84 L86 60\" fill=\"none\" stroke-width=\"4\"/><path d=\"M34 32 L16 8\" fill=\"none\" stroke-width=\"4\"/><path d=\"M66 32 L84 8\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "💤": {
    "name": "rest",
    "about": "rest(beats): a quiet pause in the music",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M16 22 H52 L16 62 H52\" fill=\"none\" stroke-width=\"4\"/><path d=\"M60 48 H86 L60 78 H86\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "🖨️": {
    "name": "print",
    "about": "print(text): write a line under the stage",
    "colour": "#546e7a",
    "text": "abc"
  },
  "⟳": {
    "name": "repeat",
    "about": "for … in range(): repeat a number of times",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M50 12 A38 38 0 1 1 15 65\" fill=\"none\"/><path d=\"M44 0 L66 12 L44 24 Z\" fill=\"#000\"/></g>"
  },
  "∞": {
    "name": "repeat-while",
    "about": "while: repeat while something holds",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M33 7.92 A25.08 25.08 0 1 1 9.9 42.9\" fill=\"none\"/><path d=\"M29.04 0 L43.56 7.92 L29.04 15.84 Z\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M61.12 62.9 Q61.12 53.13 70 53.13 Q79.77 53.13 79.77 62.01 Q79.77 68.22 70 70.89 V76.22\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"70\" cy=\"85.1\" r=\"3.11\" fill=\"#000\"/></g>"
  },
  "🛑": {
    "name": "stop-loop",
    "about": "break: leave the loop",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M33 7.92 A25.08 25.08 0 1 1 9.9 42.9\" fill=\"none\"/><path d=\"M29.04 0 L43.56 7.92 L29.04 15.84 Z\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><polygon points=\"62.01,51.35 77.99,51.35 88.65,62.01 88.65,77.99 77.99,88.65 62.01,88.65 51.35,77.99 51.35,62.01\" fill=\"#e2412f\"/><path d=\"M60.23 70 H79.77\" stroke=\"#fff\" stroke-width=\"4\"/></g>"
  },
  "⇥": {
    "name": "skip-turn",
    "about": "continue: skip to the loop's next turn",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M33 7.92 A25.08 25.08 0 1 1 9.9 42.9\" fill=\"none\"/><path d=\"M29.04 0 L43.56 7.92 L29.04 15.84 Z\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M58.46 52.24 L86.87 70 L58.46 87.76 Z\" fill=\"#000\"/></g>"
  },
  "📋": {
    "name": "for-each",
    "about": "for each item in a list",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M33 7.92 A25.08 25.08 0 1 1 9.9 42.9\" fill=\"none\"/><path d=\"M29.04 0 L43.56 7.92 L29.04 15.84 Z\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><circle cx=\"57.57\" cy=\"60.23\" r=\"4\" fill=\"#000\"/><path d=\"M65.56 60.23 H85.98\" fill=\"none\"/><circle cx=\"57.57\" cy=\"79.77\" r=\"4\" fill=\"#000\"/><path d=\"M65.56 79.77 H85.98\" fill=\"none\"/><path d=\"M57.57 67.34 V72.66\" fill=\"none\"/></g>"
  },
  "❓": {
    "name": "if",
    "about": "if: do it only when the answer is True",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M70 91.31 V77.1 L58.46 66.45 M70 77.1 L81.54 66.45\" fill=\"none\"/><circle cx=\"70\" cy=\"77.1\" r=\"2.66\" fill=\"#000\"/><path d=\"M48.69 54.02 H54.02 V48.69 H61.12 V54.02 H66.45 V61.12 H61.12 V66.45 H54.02 V61.12 H48.69 Z\" fill=\"#2e9d4a\" stroke=\"none\"/></g>"
  },
  "❓±": {
    "name": "if-else",
    "about": "if … else: one way for True, another for False",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M70 91.31 V77.1 L58.46 66.45 M70 77.1 L81.54 66.45\" fill=\"none\"/><circle cx=\"70\" cy=\"77.1\" r=\"2.66\" fill=\"#000\"/><path d=\"M48.69 54.02 H54.02 V48.69 H61.12 V54.02 H66.45 V61.12 H61.12 V66.45 H54.02 V61.12 H48.69 Z\" fill=\"#2e9d4a\" stroke=\"none\"/><rect x=\"73.55\" y=\"54.02\" width=\"17.76\" height=\"7.1\" rx=\"1.33\" fill=\"#d9433a\" stroke=\"none\"/></g>"
  },
  "✗": {
    "name": "not",
    "about": "not: the opposite",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><circle cx=\"70\" cy=\"70\" r=\"15.98\" fill=\"#fff\"/><path d=\"M59.34 80.66 L80.66 59.34\" fill=\"none\"/></g>"
  },
  "⋚": {
    "name": "compare",
    "about": "== != < <= > >=: compare two values",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M61.12 59.34 L51.35 70 L61.12 80.66 M78.88 59.34 L88.65 70 L78.88 80.66 M64.67 65.56 H75.33 M64.67 74.44 H75.33\" fill=\"none\"/></g>"
  },
  "logic-and": {
    "name": "logic-and",
    "about": "and: both must be true",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M49.58 66.89 H56.24 V60.23 H62.45 V66.89 H69.11 V73.11 H62.45 V79.77 H56.24 V73.11 H49.58 Z\" fill=\"#2e9d4a\" stroke=\"none\"/><path d=\"M70.89 66.89 H77.55 V60.23 H83.76 V66.89 H90.42 V73.11 H83.76 V79.77 H77.55 V73.11 H70.89 Z\" fill=\"#2e9d4a\" stroke=\"none\"/></g>"
  },
  "logic-or": {
    "name": "logic-or",
    "about": "or: one is enough",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M49.58 66.89 H56.24 V60.23 H62.45 V66.89 H69.11 V73.11 H62.45 V79.77 H56.24 V73.11 H49.58 Z\" fill=\"#2e9d4a\" stroke=\"none\"/><rect x=\"70.89\" y=\"66.89\" width=\"19.54\" height=\"6.22\" rx=\"1.33\" fill=\"#d9433a\" stroke=\"none\"/></g>"
  },
  "bool-True": {
    "name": "bool-true",
    "about": "True: yes (a plus)",
    "colour": "#ff8c1a",
    "text": "bool",
    "badge": "<path d=\"M38 14 H62 V38 H86 V62 H62 V86 H38 V62 H14 V38 H38 Z\" fill=\"#2e9d4a\" stroke=\"none\"/>",
    "word": "#1f8a70"
  },
  "bool-False": {
    "name": "bool-false",
    "about": "False: no (a minus)",
    "colour": "#ff8c1a",
    "text": "bool",
    "badge": "<rect x=\"14\" y=\"38\" width=\"72\" height=\"24\" rx=\"4\" fill=\"#d9433a\" stroke=\"none\"/>",
    "word": "#1f8a70"
  },
  "⇄": {
    "name": "match",
    "about": "match: compare with each case",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M70 88.65 V65.56 M70 65.56 L54.9 53.13 M70 65.56 L85.1 53.13 M70 65.56 V51.35\" fill=\"none\"/><circle cx=\"70\" cy=\"65.56\" r=\"3.55\" fill=\"#000\"/></g>"
  },
  "▸": {
    "name": "case",
    "about": "case: one value of a match",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M52.24 59.34 H75.33 L87.76 70 L75.33 80.66 H52.24 Z\" fill=\"#000\"/><circle cx=\"60.23\" cy=\"70\" r=\"3.11\" fill=\"#fff\"/></g>"
  },
  "▹": {
    "name": "case-else",
    "about": "case _: anything else",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M15.84 19.8 Q15.84 3.96 33 3.96 Q51.48 3.96 51.48 19.8 Q51.48 31.68 33 36.96 V46.2\" fill=\"none\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"58.08\" r=\"5.28\" fill=\"#000\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M70 52.24 V87.76 M54.46 61.12 L85.54 78.88 M54.46 78.88 L85.54 61.12\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "🏷️": {
    "name": "set",
    "about": "set a variable to a value",
    "colour": "#ff8c1a",
    "text": "var",
    "badge": "="
  },
  "variable": {
    "name": "variable",
    "about": "a variable: the value kept under its name",
    "colour": "#ff8c1a",
    "text": "var",
    "badge": "="
  },
  "list-of": {
    "name": "list-of",
    "about": "a list: things in order, counted from 0",
    "colour": "#ff8c1a",
    "text": "list",
    "badge": "[0,1..n]",
    "word": "#1565c0"
  },
  "tuple-of": {
    "name": "tuple-of",
    "about": "a tuple: things in order that can't be changed",
    "colour": "#ff8c1a",
    "text": "tuple",
    "badge": "(0,1..n)",
    "word": "#1565c0"
  },
  "dict-of": {
    "name": "dict-of",
    "about": "a dictionary: each key with its value",
    "colour": "#ff8c1a",
    "text": "dict",
    "badge": "{k:v}",
    "word": "#1565c0"
  },
  "set-of": {
    "name": "set-of",
    "about": "a set: each thing only once",
    "colour": "#ff8c1a",
    "text": "set",
    "badge": "{k}",
    "word": "#1565c0"
  },
  "index-of": {
    "name": "index-of",
    "about": "one item by its position or key: x[0], d[key]",
    "colour": "#ff8c1a",
    "text": "x[i]"
  },
  "±": {
    "name": "change",
    "about": "change a variable (+=, -=)",
    "colour": "#ff8c1a",
    "text": "var",
    "badge": "="
  },
  "num": {
    "name": "num",
    "about": "a number: int or float",
    "colour": "#ff8c1a",
    "text": "num",
    "badge": "123",
    "word": "#8b4513"
  },
  "num-math": {
    "name": "num-math",
    "about": "maths with numbers: + - * / // % **",
    "colour": "#ff8c1a",
    "text": "num",
    "badge": "+-",
    "word": "#8b4513"
  },
  "Aa": {
    "name": "text-of",
    "about": "text: letters in quotes",
    "colour": "#ff8c1a",
    "text": "str",
    "badge": "\"abc\"",
    "word": "#1e7d34"
  },
  "fstring": {
    "name": "fstring",
    "about": "f-string: text with values filled in",
    "colour": "#ff8c1a",
    "text": "str",
    "badge": "f\"{}\"",
    "word": "#1e7d34"
  },
  "📏": {
    "name": "how-many",
    "about": "len(): how many in a list or text",
    "colour": "#ff8c1a",
    "text": "len()"
  },
  "🔑": {
    "name": "get",
    "about": "dictionary get(key)",
    "colour": "#ff8c1a",
    "text": "dict",
    "badge": "{k:v}",
    "word": "#1565c0"
  },
  "👥": {
    "name": "pairs",
    "about": "dictionary items(): pairs",
    "colour": "#ff8c1a",
    "text": "dict",
    "badge": "{k:v}",
    "word": "#1565c0"
  },
  "📥": {
    "name": "append",
    "about": "add to a list (append)",
    "colour": "#ff8c1a",
    "text": "list",
    "badge": "[0,1..n]",
    "word": "#1565c0"
  },
  "🎓": {
    "name": "teach",
    "about": "def: teach a command of your own",
    "colour": "#995ba5",
    "text": "func",
    "badge": "<path d=\"M22 92 L8 92 L8 78 L68 18 L82 32 Z\" fill=\"#000\"/><path d=\"M58 28 L72 42\" fill=\"none\"/>"
  },
  "▶": {
    "name": "do",
    "about": "call a command of your own",
    "colour": "#995ba5",
    "text": "func",
    "badge": "<path d=\"M24 10 L88 50 L24 90 Z\" fill=\"#000\"/>"
  },
  "💡": {
    "name": "answer-of",
    "about": "the answer (return value) of a command",
    "colour": "#995ba5",
    "text": "func",
    "badge": "<path d=\"M50 6 A30 30 0 0 1 68 60 V72 H32 V60 A30 30 0 0 1 50 6 Z\" fill=\"#000\"/><path d=\"M36 84 H64 M42 94 H58\" fill=\"none\"/>"
  },
  "⏎": {
    "name": "give-back",
    "about": "return: give back a value",
    "colour": "#995ba5",
    "text": "func",
    "badge": "<path d=\"M86 14 V48 Q86 62 72 62 H22\" fill=\"none\"/><path d=\"M34 40 L8 62 L34 84 Z\" fill=\"#000\"/>"
  },
  "λ": {
    "name": "lambda",
    "about": "lambda: a tiny command without a name",
    "colour": "#995ba5",
    "text": "func",
    "badge": "<path d=\"M18 12 Q38 10 48 34 L78 92 M50 40 L22 92\" fill=\"none\" stroke-width=\"4\"/>"
  },
  "🏛️": {
    "name": "class",
    "about": "class: a kind of object",
    "colour": "#c2185b",
    "text": "class",
    "badge": "<path d=\"M8 46 L50 8 L92 46 V92 H8 Z\" fill=\"#000\"/><rect x=\"38\" y=\"58\" width=\"24\" height=\"34\" rx=\"3\" fill=\"#fff\"/>"
  },
  "⏱️": {
    "name": "teach-async",
    "about": "async def: a command that takes time",
    "colour": "#5c6bc0",
    "text": "func",
    "badge": "<path d=\"M22 92 L8 92 L8 78 L68 18 L82 32 Z\" fill=\"#000\"/><path d=\"M58 28 L72 42\" fill=\"none\"/>"
  },
  "⏳": {
    "name": "wait-for",
    "about": "await: wait for something that takes time",
    "colour": "#5c6bc0",
    "text": "func",
    "badge": "<path d=\"M18 6 H82 L50 50 L82 94 H18 L50 50 Z\" fill=\"#fff\"/><path d=\"M32 84 L50 62 L68 84 Z\" fill=\"#000\"/>"
  },
  "🎁": {
    "name": "hand-out",
    "about": "yield: hand out one value at a time",
    "colour": "#995ba5",
    "text": "func",
    "badge": "<path d=\"M86 14 V48 Q86 62 72 62 H22\" fill=\"none\"/><path d=\"M34 40 L8 62 L34 84 Z\" fill=\"#000\"/><circle cx=\"22\" cy=\"20\" r=\"9\" fill=\"#000\"/><circle cx=\"52\" cy=\"20\" r=\"9\" fill=\"#000\"/>"
  },
  "📚": {
    "name": "import",
    "about": "from … import: bring from a helper file",
    "colour": "#8d6e63",
    "text": "mod",
    "badge": "<path d=\"M50 20 Q30 8 8 14 V86 Q30 80 50 92 Q70 80 92 86 V14 Q70 8 50 20 Z\" fill=\"#000\"/><path d=\"M50 20 V92\" stroke=\"#fff\"/>"
  },
  "↗": {
    "name": "global",
    "about": "global: change a variable outside",
    "colour": "#ff8c1a",
    "text": "var",
    "badge": "="
  },
  "📂": {
    "name": "with",
    "about": "with: use something and put it back",
    "colour": "#d65c5c",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M18 34 H42 L48 40 H82 V74 H18 Z\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"50\" cy=\"56\" r=\"8\" fill=\"#000\"/></g>"
  },
  "🛡️": {
    "name": "try",
    "about": "try: catch an error",
    "colour": "#d65c5c",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M33 5.28 L62.04 56.76 H3.96 Z\" fill=\"#000\"/><path d=\"M33 23.76 V38.28\" stroke=\"#fff\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"47.52\" r=\"2.64\" fill=\"#fff\" stroke=\"none\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M70 50.46 L86.87 56.68 V70 Q86.87 83.32 70 89.54 Q53.13 83.32 53.13 70 V56.68 Z\" fill=\"#000\"/><path d=\"M62.01 70 L68.22 76.22 L78.88 63.78\" stroke=\"#fff\" fill=\"none\"/></g>"
  },
  "🚨": {
    "name": "raise",
    "about": "raise: report an error",
    "colour": "#d65c5c",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M33 5.28 L62.04 56.76 H3.96 Z\" fill=\"#000\"/><path d=\"M33 23.76 V38.28\" stroke=\"#fff\" stroke-width=\"4\"/><circle cx=\"33\" cy=\"47.52\" r=\"2.64\" fill=\"#fff\" stroke=\"none\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M70 88.65 V65.56\" fill=\"none\"/><path d=\"M57.57 68.22 L70 50.46 L82.43 68.22 Z\" fill=\"#000\"/></g>"
  },
  "⚡": {
    "name": "when",
    "about": "when …: a game event handler",
    "colour": "#995ba5",
    "text": "func",
    "badge": "<path d=\"M60 4 L18 56 H46 L36 96 L82 40 H54 Z\" fill=\"#000\"/>"
  },
  "💥": {
    "name": "lose",
    "about": "lose(): the game is lost",
    "colour": "#e53935",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M50 78 C24 60 16 42 26 28 C34 18 46 24 50 32 C54 24 66 18 74 28 C84 42 76 60 50 78 Z\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M50 32 L45 46 L55 56 L48 72\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "⭐": {
    "name": "score",
    "about": "score + n: add points",
    "colour": "#f5b301",
    "draw": "<g transform=\"scale(0.24)\"><polygon points=\"50,14 60,36 84,39 66,55 71,79 50,67 29,79 34,55 16,39 40,36\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"43\" cy=\"47\" r=\"3\" fill=\"#000\"/><circle cx=\"57\" cy=\"47\" r=\"3\" fill=\"#000\"/><path d=\"M44 55 Q50 61 56 55\" fill=\"none\" stroke-width=\"3\"/></g>"
  },
  "🪵": {
    "name": "build",
    "about": "build(log): the beaver builds a dam",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M23.76 62.04 Q15.84 59.4 13.2 50.16 L6.6 35.64 Q3.96 29.04 9.24 27.72 Q13.2 26.4 16.5 31.68 L19.8 38.28 L19.8 14.52 Q19.8 9.24 24.42 9.24 Q29.04 9.24 29.04 14.52 L29.04 31.68 L29.7 9.24 Q29.7 3.96 34.32 3.96 Q38.94 3.96 38.94 9.24 L38.94 31.68 L39.6 11.88 Q39.6 6.6 44.22 6.6 Q48.84 6.6 48.84 11.88 L48.84 33 L49.5 19.8 Q49.5 15.18 53.79 15.18 Q58.08 15.18 58.08 19.8 L58.08 44.88 Q58.08 62.04 40.92 62.04 Z\" fill=\"#000\"/><path d=\"M27.72 46.2 Q34.32 50.16 42.24 46.2\" fill=\"none\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><rect x=\"52.24\" y=\"62.01\" width=\"35.52\" height=\"15.98\" rx=\"7.99\" fill=\"#000\"/><circle cx=\"79.77\" cy=\"70\" r=\"5.33\" fill=\"#fff\"/><circle cx=\"79.77\" cy=\"70\" r=\"1.78\" fill=\"#000\"/></g>"
  },
  "🐙": {
    "name": "reach",
    "about": "await reach(arm): the octopus reaches",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M23.76 62.04 Q15.84 59.4 13.2 50.16 L6.6 35.64 Q3.96 29.04 9.24 27.72 Q13.2 26.4 16.5 31.68 L19.8 38.28 L19.8 14.52 Q19.8 9.24 24.42 9.24 Q29.04 9.24 29.04 14.52 L29.04 31.68 L29.7 9.24 Q29.7 3.96 34.32 3.96 Q38.94 3.96 38.94 9.24 L38.94 31.68 L39.6 11.88 Q39.6 6.6 44.22 6.6 Q48.84 6.6 48.84 11.88 L48.84 33 L49.5 19.8 Q49.5 15.18 53.79 15.18 Q58.08 15.18 58.08 19.8 L58.08 44.88 Q58.08 62.04 40.92 62.04 Z\" fill=\"#000\"/><path d=\"M27.72 46.2 Q34.32 50.16 42.24 46.2\" fill=\"none\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M54.02 86.87 Q56.68 61.12 74.44 57.57 Q86.87 56.68 85.1 68.22 Q83.32 76.22 75.33 72.66 Q70 69.11 75.33 65.56\" fill=\"none\"/><circle cx=\"62.9\" cy=\"75.33\" r=\"2.22\" fill=\"#000\"/><circle cx=\"69.11\" cy=\"65.56\" r=\"2.22\" fill=\"#000\"/></g>"
  },
  "✎": {
    "name": "note",
    "about": "a note over several lines (\"\"\"…\"\"\")",
    "colour": "#8e9a82",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"22\" y=\"22\" width=\"48\" height=\"56\" rx=\"6\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"32\" y1=\"38\" x2=\"58\" y2=\"38\" stroke-width=\"3.5\"/><line x1=\"32\" y1=\"50\" x2=\"54\" y2=\"50\" stroke-width=\"3.5\"/><path d=\"M56 68 L76 48 L84 56 L64 76 L54 78 Z\" fill=\"#000\" stroke-width=\"3\"/></g>"
  },
  "sensor-is_blocked": {
    "name": "sensor-is-blocked",
    "about": "is_blocked(): is the way blocked?",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M5.28 33 Q33 5.28 60.72 33 Q33 60.72 5.28 33 Z\" fill=\"#fff\"/><circle cx=\"33\" cy=\"33\" r=\"11.22\" fill=\"#000\"/><circle cx=\"33\" cy=\"33\" r=\"3.96\" fill=\"#fff\" stroke=\"none\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><rect x=\"52.24\" y=\"55.79\" width=\"35.52\" height=\"28.42\" rx=\"1.78\" fill=\"#000\"/><path d=\"M52.24 65.56 H87.76 M52.24 74.44 H87.76 M65.56 55.79 V65.56 M77.1 65.56 V74.44 M63.78 74.44 V84.21\" stroke=\"#fff\" fill=\"none\"/></g>"
  },
  "sensor-item_here": {
    "name": "sensor-item-here",
    "about": "item_here(): what is on this square",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M5.28 33 Q33 5.28 60.72 33 Q33 60.72 5.28 33 Z\" fill=\"#fff\"/><circle cx=\"33\" cy=\"33\" r=\"11.22\" fill=\"#000\"/><circle cx=\"33\" cy=\"33\" r=\"3.96\" fill=\"#fff\" stroke=\"none\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><rect x=\"54.02\" y=\"54.02\" width=\"31.97\" height=\"31.97\" rx=\"3.55\" fill=\"#fff\"/><circle cx=\"70\" cy=\"70\" r=\"7.1\" fill=\"#000\"/></g>"
  },
  "sensor-item_ahead": {
    "name": "sensor-item-ahead",
    "about": "item_ahead(): what is just ahead",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M5.28 33 Q33 5.28 60.72 33 Q33 60.72 5.28 33 Z\" fill=\"#fff\"/><circle cx=\"33\" cy=\"33\" r=\"11.22\" fill=\"#000\"/><circle cx=\"33\" cy=\"33\" r=\"3.96\" fill=\"#fff\" stroke=\"none\"/><circle cx=\"70\" cy=\"70\" r=\"30\" fill=\"#fff\"/><path d=\"M51.35 70 H70.89\" fill=\"none\"/><path d=\"M65.56 62.9 L73.55 70 L65.56 77.1\" fill=\"none\"/><circle cx=\"82.43\" cy=\"70\" r=\"6.22\" fill=\"#000\"/></g>"
  },
  "trick-swing": {
    "name": "trick-swing",
    "about": "swing(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M30 16 Q50 56 76 34\" fill=\"none\"/><path d=\"M46 40 L40 50 M58 39 L64 49\" stroke-width=\"4\"/><circle cx=\"76\" cy=\"34\" r=\"7\" fill=\"#000\" stroke-width=\"3\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-climb": {
    "name": "trick-climb",
    "about": "climb(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><line x1=\"34\" y1=\"16\" x2=\"34\" y2=\"84\"/><line x1=\"66\" y1=\"16\" x2=\"66\" y2=\"84\"/><line x1=\"34\" y1=\"30\" x2=\"66\" y2=\"30\"/><line x1=\"34\" y1=\"50\" x2=\"66\" y2=\"50\"/><line x1=\"34\" y1=\"70\" x2=\"66\" y2=\"70\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-slide": {
    "name": "trick-slide",
    "about": "slide(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M22 24 H36 L68 72 H82\" fill=\"none\"/><line x1=\"28\" y1=\"24\" x2=\"28\" y2=\"76\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-hide": {
    "name": "trick-hide",
    "about": "hide(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M20 68 C16 52 28 42 38 46 C44 34 62 34 66 48 C78 46 86 58 80 68 Z\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"43\" cy=\"56\" r=\"4\" fill=\"#000\"/><circle cx=\"43\" cy=\"56\" r=\"2\" fill=\"#000\"/><circle cx=\"57\" cy=\"56\" r=\"4\" fill=\"#000\"/><circle cx=\"57\" cy=\"56\" r=\"2\" fill=\"#000\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-roar": {
    "name": "trick-roar",
    "about": "roar(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><polygon points=\"22,42 38,42 54,26 54,74 38,58 22,58\" fill=\"#000\" stroke-width=\"3.5\"/><path d=\"M64 38 Q74 50 64 62\" fill=\"none\"/><path d=\"M73 28 Q88 50 73 72\" fill=\"none\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-push": {
    "name": "trick-push",
    "about": "push(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><rect x=\"48\" y=\"34\" width=\"32\" height=\"34\" rx=\"5\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"48\" y1=\"34\" x2=\"80\" y2=\"68\" stroke-width=\"3\"/><path d=\"M18 51 H42 M33 42 L43 51 L33 60\" fill=\"none\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-smash": {
    "name": "trick-smash",
    "about": "smash(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><rect x=\"44\" y=\"20\" width=\"32\" height=\"18\" rx=\"4\" transform=\"rotate(-25 60 29)\" fill=\"#000\" stroke-width=\"3.5\"/><line x1=\"56\" y1=\"34\" x2=\"32\" y2=\"74\"/><polygon points=\"72,56 76,64 84,66 76,70 72,78 68,70 60,66 68,64\" fill=\"#000\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-sprint": {
    "name": "trick-sprint",
    "about": "sprint(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><line x1=\"16\" y1=\"34\" x2=\"46\" y2=\"34\"/><line x1=\"12\" y1=\"50\" x2=\"54\" y2=\"50\"/><line x1=\"18\" y1=\"66\" x2=\"44\" y2=\"66\"/><path d=\"M52 34 L78 50 L52 66 Z\" fill=\"#000\" stroke-width=\"3.5\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-jump": {
    "name": "trick-jump",
    "about": "jump(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M22 70 Q50 16 74 62\" fill=\"none\"/><path d=\"M62 60 L76 66 L78 50 Z\" fill=\"#000\"/><line x1=\"18\" y1=\"76\" x2=\"82\" y2=\"76\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-drink": {
    "name": "trick-drink",
    "about": "drink(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M50 18 C50 18 24 48 24 64 A26 26 0 0 0 76 64 C76 48 50 18 50 18 Z\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M36 58 Q36 68 44 72\" fill=\"none\" stroke-width=\"4\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-charge": {
    "name": "trick-charge",
    "about": "charge(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M18 50 H64\"/><polygon points=\"56,28 84,50 56,72\" fill=\"#000\" stroke-width=\"4\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-fly": {
    "name": "trick-fly",
    "about": "fly(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M22 58 C24 30 54 20 80 26 C72 44 58 50 48 50 C58 54 64 60 54 66 C42 70 24 68 22 58 Z\" fill=\"#000\" stroke-width=\"4\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-stretch": {
    "name": "trick-stretch",
    "about": "stretch(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><line x1=\"50\" y1=\"24\" x2=\"50\" y2=\"76\"/><polygon points=\"36,32 50,16 64,32\" fill=\"#000\" stroke-width=\"3\"/><polygon points=\"36,68 50,84 64,68\" fill=\"#000\" stroke-width=\"3\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-gallop": {
    "name": "trick-gallop",
    "about": "gallop(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M32 28 V54 C32 70 68 70 68 54 V28\" fill=\"none\"/><circle cx=\"32\" cy=\"28\" r=\"5\" fill=\"#000\"/><circle cx=\"68\" cy=\"28\" r=\"5\" fill=\"#000\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-swim": {
    "name": "trick-swim",
    "about": "swim(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M16 42 Q32 30 48 42 T84 42\" fill=\"none\"/><path d=\"M16 62 Q32 50 48 62 T84 62\" fill=\"none\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-sniff": {
    "name": "trick-sniff",
    "about": "sniff(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><ellipse cx=\"50\" cy=\"64\" rx=\"16\" ry=\"11\" fill=\"#000\" stroke-width=\"3\"/><ellipse cx=\"45\" cy=\"61\" rx=\"4\" ry=\"2.5\" fill=\"#000\"/><path d=\"M36 44 Q30 34 38 26 M50 42 Q56 32 48 22 M64 44 Q70 34 62 26\" fill=\"none\" stroke-width=\"4\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-inventory": {
    "name": "trick-inventory",
    "about": "inventory(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><rect x=\"26\" y=\"30\" width=\"48\" height=\"48\" rx=\"12\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M38 30 V22 A12 12 0 0 1 62 22 V30\" fill=\"none\"/><rect x=\"36\" y=\"48\" width=\"28\" height=\"20\" rx=\"5\" fill=\"#000\" stroke-width=\"3\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-guard_ahead": {
    "name": "trick-guard-ahead",
    "about": "guard_ahead(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M44 22 L68 32 V50 C68 65 44 78 44 78 C44 78 20 65 20 50 V32 Z\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M72 50 H86 M80 43 L87 50 L80 57\" fill=\"none\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-peek": {
    "name": "trick-peek",
    "about": "peek(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><rect x=\"18\" y=\"22\" width=\"26\" height=\"56\" rx=\"4\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"56\" cy=\"44\" r=\"9\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"59\" cy=\"44\" r=\"4\" fill=\"#000\"/><circle cx=\"74\" cy=\"44\" r=\"9\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"77\" cy=\"44\" r=\"4\" fill=\"#000\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-scout": {
    "name": "trick-scout",
    "about": "scout(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><path d=\"M22 64 L74 30 L82 42 L28 72 Z\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"46\" y1=\"48\" x2=\"52\" y2=\"59\" stroke-width=\"4\"/><line x1=\"62\" y1=\"38\" x2=\"68\" y2=\"49\" stroke-width=\"4\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick-look_around": {
    "name": "trick-look-around",
    "about": "look_around(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><g transform=\"translate(0 12) scale(0.82)\"><circle cx=\"50\" cy=\"50\" r=\"32\" fill=\"#000\" stroke-width=\"4\"/><polygon points=\"50,24 58,50 50,46 42,50\" fill=\"#000\"/><polygon points=\"50,76 58,50 50,54 42,50\" fill=\"#000\"/><circle cx=\"50\" cy=\"50\" r=\"4\" fill=\"#000\"/></g><circle cx=\"83\" cy=\"17\" r=\"17\" fill=\"#fff\"/><path d=\"M83 2.72 Q84.7 15.3 97.28 17 Q84.7 18.7 83 31.28 Q81.3 18.7 68.72 17 Q81.3 15.3 83 2.72 Z\" fill=\"#000\"/></g>"
  },
  "trick": {
    "name": "trick",
    "about": "any animal trick without its own icon",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M50 8 Q55 45 92 50 Q55 55 50 92 Q45 55 8 50 Q45 45 50 8 Z\" fill=\"#000\"/></g>"
  }
};
