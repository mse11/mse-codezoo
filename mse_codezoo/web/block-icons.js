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
    "draw": "<g transform=\"scale(0.24)\"><ellipse cx=\"36\" cy=\"64\" rx=\"10\" ry=\"16\" transform=\"rotate(-10 36 64)\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"28\" cy=\"43\" r=\"3\" fill=\"#000\"/><circle cx=\"33\" cy=\"41\" r=\"3.2\" fill=\"#000\"/><circle cx=\"38\" cy=\"41\" r=\"3\" fill=\"#000\"/><circle cx=\"43\" cy=\"43\" r=\"2.6\" fill=\"#000\"/><ellipse cx=\"64\" cy=\"42\" rx=\"10\" ry=\"16\" transform=\"rotate(10 64 42)\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"57\" cy=\"21\" r=\"2.6\" fill=\"#000\"/><circle cx=\"62\" cy=\"19\" r=\"3\" fill=\"#000\"/><circle cx=\"67\" cy=\"19\" r=\"3.2\" fill=\"#000\"/><circle cx=\"72\" cy=\"21\" r=\"3\" fill=\"#000\"/></g>"
  },
  "↺": {
    "name": "turn-left",
    "about": "turn_left(): turn a quarter left",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M68 74 C68 46 58 34 32 34\" fill=\"none\"/><path d=\"M42 18 L22 34 L42 50 Z\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"68\" cy=\"74\" r=\"6\" fill=\"#000\"/></g>"
  },
  "↻": {
    "name": "turn-right",
    "about": "turn_right(): turn a quarter right",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M32 74 C32 46 42 34 68 34\" fill=\"none\"/><path d=\"M58 18 L78 34 L58 50 Z\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"32\" cy=\"74\" r=\"6\" fill=\"#000\"/></g>"
  },
  "✋": {
    "name": "grab",
    "about": "grab(): pick up what is on the square",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"68\" r=\"15\" fill=\"#000\" stroke-width=\"3.5\"/><path d=\"M50 53 Q55 46 61 49 Q56 55 50 53 Z\" fill=\"#000\" stroke-width=\"2.5\"/><path d=\"M30 24 L33 44 C34 48 39 48 40 43 L42 32 L44 45 C45 49 50 49 51 44 L52 31 L54 45 C55 49 60 49 61 44 L63 33 L65 43 C66 47 70 46 70 41 L68 22 C65 17 35 17 30 24 Z\" fill=\"#000\" stroke-width=\"3.5\"/></g>"
  },
  "➜": {
    "name": "go",
    "about": "go(direction): move one square (games)",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"54\" y=\"28\" width=\"30\" height=\"44\" rx=\"7\" fill=\"#000\" stroke-width=\"3.5\"/><path d=\"M18 50 L54 50 M42 38 L56 50 L42 62\" fill=\"none\"/></g>"
  },
  "💬": {
    "name": "say",
    "about": "say(text): a speech bubble",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M22 22 H78 A10 10 0 0 1 88 32 V58 A10 10 0 0 1 78 68 H44 L28 82 V68 H22 A10 10 0 0 1 12 58 V32 A10 10 0 0 1 22 22 Z\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"38\" cy=\"42\" r=\"4\" fill=\"#000\"/><circle cx=\"62\" cy=\"42\" r=\"4\" fill=\"#000\"/><path d=\"M40 52 Q50 61 60 52\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "🖨️": {
    "name": "print",
    "about": "print(text): write a line under the stage",
    "colour": "#cf63cf",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"28\" y=\"16\" width=\"44\" height=\"20\" rx=\"4\" fill=\"#000\" stroke-width=\"3.5\"/><rect x=\"16\" y=\"32\" width=\"68\" height=\"32\" rx=\"8\" fill=\"#000\" stroke-width=\"3.5\"/><rect x=\"28\" y=\"52\" width=\"44\" height=\"32\" rx=\"4\" fill=\"#000\" stroke-width=\"3.5\"/><line x1=\"36\" y1=\"62\" x2=\"64\" y2=\"62\" stroke-width=\"3.5\"/><line x1=\"36\" y1=\"72\" x2=\"56\" y2=\"72\" stroke-width=\"3.5\"/><circle cx=\"72\" cy=\"42\" r=\"3.5\" fill=\"#000\"/></g>"
  },
  "⟳": {
    "name": "repeat",
    "about": "for … in range(): repeat a number of times",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M50 18 A32 32 0 1 1 22 66\" fill=\"none\"/><path d=\"M46 8 L64 18 L46 28 Z\" fill=\"#000\"/></g>"
  },
  "∞": {
    "name": "repeat-while",
    "about": "while: repeat while something holds",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M50 16 A34 34 0 1 1 20 66\" fill=\"none\"/><path d=\"M46 7 L63 16 L46 25 Z\" fill=\"#000\"/><circle cx=\"47\" cy=\"47\" r=\"13\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"56\" y1=\"56\" x2=\"67\" y2=\"67\"/></g>"
  },
  "🛑": {
    "name": "stop-loop",
    "about": "break: leave the loop",
    "colour": "#e53935",
    "draw": "<g transform=\"scale(0.24)\"><polygon points=\"35,14 65,14 86,35 86,65 65,86 35,86 14,65 14,35\" fill=\"#000\" stroke-width=\"4\"/><rect x=\"36\" y=\"36\" width=\"28\" height=\"28\" rx=\"5\" fill=\"#000\"/></g>"
  },
  "⇥": {
    "name": "skip-turn",
    "about": "continue: skip to the loop's next turn",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><ellipse cx=\"50\" cy=\"70\" rx=\"14\" ry=\"8\" fill=\"#000\" stroke-width=\"3\"/><path d=\"M22 58 Q50 18 74 52\" fill=\"none\"/><path d=\"M64 52 L78 56 L74 42 Z\" fill=\"#000\"/></g>"
  },
  "📋": {
    "name": "for-each",
    "about": "for each item in a list",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"34\" cy=\"36\" r=\"9\" fill=\"#000\" stroke-width=\"3\"/><circle cx=\"50\" cy=\"32\" r=\"9\" fill=\"#000\" stroke-width=\"3\"/><circle cx=\"66\" cy=\"36\" r=\"9\" fill=\"#000\" stroke-width=\"3\"/><path d=\"M20 44 H80 L72 78 H28 Z\" fill=\"#000\" stroke-width=\"4\"/></g>"
  },
  "❓": {
    "name": "if",
    "about": "if / if … else: a question and a choice",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M50 84 V56 L26 34 M50 56 L74 34\" fill=\"none\"/><path d=\"M22 44 L22 30 L36 30\" fill=\"none\"/><path d=\"M64 30 L78 30 L78 44\" fill=\"none\"/></g>"
  },
  "✗": {
    "name": "not",
    "about": "not: the opposite",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"50\" r=\"34\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M34 34 L66 66 M66 34 L34 66\"/></g>"
  },
  "⇄": {
    "name": "match",
    "about": "match: compare with each case",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"20\" y=\"32\" width=\"28\" height=\"36\" rx=\"5\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"48\" cy=\"50\" r=\"7\" fill=\"#000\" stroke-width=\"3.5\"/><rect x=\"52\" y=\"32\" width=\"28\" height=\"36\" rx=\"5\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"52\" cy=\"50\" r=\"6\" fill=\"#000\"/></g>"
  },
  "▸": {
    "name": "case",
    "about": "case: one value of a match",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M22 30 H60 L80 50 L60 70 H22 Z\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"36\" cy=\"50\" r=\"5\" fill=\"#000\"/></g>"
  },
  "▹": {
    "name": "case-else",
    "about": "case _: anything else",
    "colour": "#5ca6a6",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M22 30 H60 L80 50 L60 70 H22 Z\" fill=\"#000\" stroke-width=\"4\"/></g>"
  },
  "🏷️": {
    "name": "set",
    "about": "set a variable to a value",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"22\" y=\"38\" width=\"56\" height=\"42\" rx=\"7\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M40 20 H60 L66 32 H34 Z\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"50\" cy=\"59\" r=\"7\" fill=\"#000\"/></g>"
  },
  "±": {
    "name": "change",
    "about": "change a variable (+=, -=)",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M34 22 L48 40 H20 Z\" fill=\"#000\" stroke-width=\"3\"/><rect x=\"29\" y=\"40\" width=\"10\" height=\"34\" rx=\"3\" fill=\"#000\"/><path d=\"M66 78 L80 60 H52 Z\" fill=\"#000\" stroke-width=\"3\"/><rect x=\"61\" y=\"26\" width=\"10\" height=\"34\" rx=\"3\" fill=\"#000\"/></g>"
  },
  "Aa": {
    "name": "text-of",
    "about": "str(): the text of a value",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"18\" y=\"28\" width=\"32\" height=\"32\" rx=\"6\" fill=\"#000\" stroke-width=\"3.5\"/><rect x=\"50\" y=\"42\" width=\"32\" height=\"32\" rx=\"6\" fill=\"#000\" stroke-width=\"3.5\"/></g>"
  },
  "📏": {
    "name": "how-many",
    "about": "len(): how many in a list or text",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"18\" y=\"34\" width=\"64\" height=\"32\" rx=\"6\" fill=\"#000\" stroke-width=\"3.5\"/><line x1=\"34\" y1=\"34\" x2=\"34\" y2=\"48\" stroke-width=\"3.5\"/><line x1=\"50\" y1=\"34\" x2=\"50\" y2=\"54\" stroke-width=\"3.5\"/><line x1=\"66\" y1=\"34\" x2=\"66\" y2=\"48\" stroke-width=\"3.5\"/></g>"
  },
  "🔑": {
    "name": "get",
    "about": "dictionary get(key)",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"34\" cy=\"50\" r=\"14\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"34\" cy=\"50\" r=\"5\" fill=\"#000\"/><path d=\"M48 50 H80 M70 50 V63 M80 50 V63\"/></g>"
  },
  "👥": {
    "name": "pairs",
    "about": "dictionary items(): pairs",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"22\" y=\"28\" width=\"22\" height=\"36\" rx=\"10\" fill=\"#000\" stroke-width=\"3.5\"/><rect x=\"56\" y=\"28\" width=\"22\" height=\"36\" rx=\"10\" fill=\"#000\" stroke-width=\"3.5\"/><path d=\"M44 46 H56\"/></g>"
  },
  "📥": {
    "name": "append",
    "about": "add to a list (append)",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"24\" r=\"10\" fill=\"#000\" stroke-width=\"3\"/><path d=\"M50 36 V50 M43 44 L50 51 L57 44\" fill=\"none\" stroke-width=\"4\"/><path d=\"M26 54 H74 L68 82 H32 Z\" fill=\"#000\" stroke-width=\"4\"/></g>"
  },
  "🎓": {
    "name": "teach",
    "about": "def: teach a command of your own",
    "colour": "#995ba5",
    "draw": "<g transform=\"scale(0.24)\"><line x1=\"24\" y1=\"76\" x2=\"66\" y2=\"34\"/><line x1=\"56\" y1=\"44\" x2=\"66\" y2=\"34\"/><polygon points=\"72,14 75,23 84,26 75,29 72,38 69,29 60,26 69,23\" fill=\"#000\" stroke-width=\"2\"/><circle cx=\"44\" cy=\"24\" r=\"3.5\" fill=\"#000\"/></g>"
  },
  "▶": {
    "name": "do",
    "about": "call a command of your own",
    "colour": "#995ba5",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"50\" r=\"34\" fill=\"#000\" stroke-width=\"4\"/><polygon points=\"40,32 70,50 40,68\" fill=\"#000\" stroke-width=\"3.5\"/></g>"
  },
  "💡": {
    "name": "answer-of",
    "about": "the answer (return value) of a command",
    "colour": "#995ba5",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M36 56 C28 48 28 34 36 26 C44 18 56 18 64 26 C72 34 72 48 64 56 L60 66 H40 Z\" fill=\"#000\" stroke-width=\"4\"/><rect x=\"42\" y=\"68\" width=\"16\" height=\"10\" rx=\"3\" fill=\"#000\" stroke-width=\"3\"/></g>"
  },
  "⏎": {
    "name": "give-back",
    "about": "return: give back a value",
    "colour": "#995ba5",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M68 34 H38 C26 34 26 58 38 58 H66\" fill=\"none\"/><path d=\"M56 46 L72 58 L56 70 Z\" fill=\"#000\" stroke-width=\"3\"/></g>"
  },
  "λ": {
    "name": "lambda",
    "about": "lambda: a tiny command without a name",
    "colour": "#995ba5",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"50\" r=\"34\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M36 70 L52 44 M42 30 L64 70\"/></g>"
  },
  "🏛️": {
    "name": "class",
    "about": "class: a kind of object",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><polygon points=\"50,18 18,44 82,44\" fill=\"#000\" stroke-width=\"4\"/><rect x=\"26\" y=\"44\" width=\"48\" height=\"36\" rx=\"4\" fill=\"#000\" stroke-width=\"4\"/><rect x=\"43\" y=\"56\" width=\"14\" height=\"24\" rx=\"3\" fill=\"#000\"/></g>"
  },
  "⏱️": {
    "name": "teach-async",
    "about": "async def: a command that takes time",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"54\" r=\"28\" fill=\"#000\" stroke-width=\"4\"/><rect x=\"44\" y=\"18\" width=\"12\" height=\"8\" rx=\"2\" fill=\"#000\"/><path d=\"M50 54 V38 M50 54 L62 54\"/></g>"
  },
  "⏳": {
    "name": "wait-for",
    "about": "await: wait for something that takes time",
    "colour": "#59c059",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M30 20 H70 L50 50 L70 80 H30 L50 50 Z\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"26\" y1=\"20\" x2=\"74\" y2=\"20\"/><line x1=\"26\" y1=\"80\" x2=\"74\" y2=\"80\"/></g>"
  },
  "🎁": {
    "name": "hand-out",
    "about": "yield: hand out one value at a time",
    "colour": "#995ba5",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"24\" y=\"38\" width=\"52\" height=\"42\" rx=\"5\" fill=\"#000\" stroke-width=\"4\"/><rect x=\"20\" y=\"28\" width=\"60\" height=\"12\" rx=\"4\" fill=\"#000\" stroke-width=\"3.5\"/><line x1=\"50\" y1=\"28\" x2=\"50\" y2=\"80\"/></g>"
  },
  "📚": {
    "name": "import",
    "about": "from … import: bring from a helper file",
    "colour": "#995ba5",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"26\" y=\"24\" width=\"48\" height=\"54\" rx=\"8\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"36\" y1=\"24\" x2=\"36\" y2=\"78\" stroke-width=\"4\"/><rect x=\"46\" y=\"38\" width=\"18\" height=\"14\" rx=\"3\" fill=\"#000\" stroke-width=\"2.5\"/></g>"
  },
  "↗": {
    "name": "global",
    "about": "global: change a variable outside",
    "colour": "#ff8c1a",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"50\" r=\"32\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M32 34 Q44 38 40 52 Q34 62 26 56 Z\" fill=\"#000\"/><path d=\"M56 30 Q70 36 68 54 Q60 66 52 56 Z\" fill=\"#000\"/></g>"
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
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M50 18 L78 30 V50 C78 68 50 82 50 82 C50 82 22 68 22 50 V30 Z\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M38 50 L46 58 L64 40\" fill=\"none\"/></g>"
  },
  "🚨": {
    "name": "raise",
    "about": "raise: report an error",
    "colour": "#e53935",
    "draw": "<g transform=\"scale(0.24)\"><polygon points=\"50,18 84,78 16,78\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"50\" y1=\"38\" x2=\"50\" y2=\"56\"/><circle cx=\"50\" cy=\"67\" r=\"3.5\" fill=\"#000\"/></g>"
  },
  "⚡": {
    "name": "when",
    "about": "when …: a game event handler",
    "colour": "#995ba5",
    "draw": "<g transform=\"scale(0.24)\"><polygon points=\"54,14 26,54 48,54 42,86 74,44 52,44\" fill=\"#000\" stroke-width=\"4\"/></g>"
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
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"20\" y=\"54\" width=\"60\" height=\"16\" rx=\"8\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"72\" cy=\"62\" r=\"6\" fill=\"#000\" stroke-width=\"2.5\"/><rect x=\"28\" y=\"36\" width=\"44\" height=\"16\" rx=\"8\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"64\" cy=\"44\" r=\"6\" fill=\"#000\" stroke-width=\"2.5\"/></g>"
  },
  "🐙": {
    "name": "reach",
    "about": "await reach(arm): the octopus reaches",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M24 72 C24 44 44 26 70 26 C78 26 82 32 76 38 C70 44 62 38 66 32\" fill=\"none\"/><circle cx=\"38\" cy=\"54\" r=\"3\" fill=\"#000\"/><circle cx=\"48\" cy=\"42\" r=\"3\" fill=\"#000\"/><circle cx=\"60\" cy=\"34\" r=\"3\" fill=\"#000\"/></g>"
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
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"18\" y=\"28\" width=\"64\" height=\"44\" rx=\"5\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"18\" y1=\"43\" x2=\"82\" y2=\"43\" stroke-width=\"3.5\"/><line x1=\"18\" y1=\"58\" x2=\"82\" y2=\"58\" stroke-width=\"3.5\"/><line x1=\"50\" y1=\"28\" x2=\"50\" y2=\"43\" stroke-width=\"3.5\"/><line x1=\"36\" y1=\"43\" x2=\"36\" y2=\"58\" stroke-width=\"3.5\"/><line x1=\"64\" y1=\"43\" x2=\"64\" y2=\"58\" stroke-width=\"3.5\"/></g>"
  },
  "sensor-item_here": {
    "name": "sensor-item-here",
    "about": "item_here(): what is on this square",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><polygon points=\"44,34 54,44 44,54 34,44\" fill=\"#000\" stroke-width=\"3\"/><circle cx=\"44\" cy=\"44\" r=\"20\" fill=\"none\"/><line x1=\"59\" y1=\"59\" x2=\"76\" y2=\"76\"/></g>"
  },
  "sensor-item_ahead": {
    "name": "sensor-item-ahead",
    "about": "item_ahead(): what is just ahead",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"30\" cy=\"50\" r=\"13\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"32\" cy=\"50\" r=\"5\" fill=\"#000\"/><path d=\"M50 50 H66 M58 42 L67 50 L58 58\" fill=\"none\"/><circle cx=\"78\" cy=\"50\" r=\"8\" fill=\"#000\" stroke-width=\"3\"/></g>"
  },
  "trick-swing": {
    "name": "trick-swing",
    "about": "swing(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M30 16 Q50 56 76 34\" fill=\"none\"/><path d=\"M46 40 L40 50 M58 39 L64 49\" stroke-width=\"4\"/><circle cx=\"76\" cy=\"34\" r=\"7\" fill=\"#000\" stroke-width=\"3\"/></g>"
  },
  "trick-climb": {
    "name": "trick-climb",
    "about": "climb(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><line x1=\"34\" y1=\"16\" x2=\"34\" y2=\"84\"/><line x1=\"66\" y1=\"16\" x2=\"66\" y2=\"84\"/><line x1=\"34\" y1=\"30\" x2=\"66\" y2=\"30\"/><line x1=\"34\" y1=\"50\" x2=\"66\" y2=\"50\"/><line x1=\"34\" y1=\"70\" x2=\"66\" y2=\"70\"/></g>"
  },
  "trick-slide": {
    "name": "trick-slide",
    "about": "slide(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M22 24 H36 L68 72 H82\" fill=\"none\"/><line x1=\"28\" y1=\"24\" x2=\"28\" y2=\"76\"/></g>"
  },
  "trick-hide": {
    "name": "trick-hide",
    "about": "hide(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M20 68 C16 52 28 42 38 46 C44 34 62 34 66 48 C78 46 86 58 80 68 Z\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"43\" cy=\"56\" r=\"4\" fill=\"#000\"/><circle cx=\"43\" cy=\"56\" r=\"2\" fill=\"#000\"/><circle cx=\"57\" cy=\"56\" r=\"4\" fill=\"#000\"/><circle cx=\"57\" cy=\"56\" r=\"2\" fill=\"#000\"/></g>"
  },
  "trick-roar": {
    "name": "trick-roar",
    "about": "roar(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><polygon points=\"22,42 38,42 54,26 54,74 38,58 22,58\" fill=\"#000\" stroke-width=\"3.5\"/><path d=\"M64 38 Q74 50 64 62\" fill=\"none\"/><path d=\"M73 28 Q88 50 73 72\" fill=\"none\"/></g>"
  },
  "trick-push": {
    "name": "trick-push",
    "about": "push(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"48\" y=\"34\" width=\"32\" height=\"34\" rx=\"5\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"48\" y1=\"34\" x2=\"80\" y2=\"68\" stroke-width=\"3\"/><path d=\"M18 51 H42 M33 42 L43 51 L33 60\" fill=\"none\"/></g>"
  },
  "trick-smash": {
    "name": "trick-smash",
    "about": "smash(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"44\" y=\"20\" width=\"32\" height=\"18\" rx=\"4\" transform=\"rotate(-25 60 29)\" fill=\"#000\" stroke-width=\"3.5\"/><line x1=\"56\" y1=\"34\" x2=\"32\" y2=\"74\"/><polygon points=\"72,56 76,64 84,66 76,70 72,78 68,70 60,66 68,64\" fill=\"#000\"/></g>"
  },
  "trick-sprint": {
    "name": "trick-sprint",
    "about": "sprint(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><line x1=\"16\" y1=\"34\" x2=\"46\" y2=\"34\"/><line x1=\"12\" y1=\"50\" x2=\"54\" y2=\"50\"/><line x1=\"18\" y1=\"66\" x2=\"44\" y2=\"66\"/><path d=\"M52 34 L78 50 L52 66 Z\" fill=\"#000\" stroke-width=\"3.5\"/></g>"
  },
  "trick-jump": {
    "name": "trick-jump",
    "about": "jump(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M22 70 Q50 16 74 62\" fill=\"none\"/><path d=\"M62 60 L76 66 L78 50 Z\" fill=\"#000\"/><line x1=\"18\" y1=\"76\" x2=\"82\" y2=\"76\"/></g>"
  },
  "trick-drink": {
    "name": "trick-drink",
    "about": "drink(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M50 18 C50 18 24 48 24 64 A26 26 0 0 0 76 64 C76 48 50 18 50 18 Z\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M36 58 Q36 68 44 72\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "trick-charge": {
    "name": "trick-charge",
    "about": "charge(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M18 50 H64\"/><polygon points=\"56,28 84,50 56,72\" fill=\"#000\" stroke-width=\"4\"/></g>"
  },
  "trick-fly": {
    "name": "trick-fly",
    "about": "fly(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M22 58 C24 30 54 20 80 26 C72 44 58 50 48 50 C58 54 64 60 54 66 C42 70 24 68 22 58 Z\" fill=\"#000\" stroke-width=\"4\"/></g>"
  },
  "trick-stretch": {
    "name": "trick-stretch",
    "about": "stretch(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><line x1=\"50\" y1=\"24\" x2=\"50\" y2=\"76\"/><polygon points=\"36,32 50,16 64,32\" fill=\"#000\" stroke-width=\"3\"/><polygon points=\"36,68 50,84 64,68\" fill=\"#000\" stroke-width=\"3\"/></g>"
  },
  "trick-gallop": {
    "name": "trick-gallop",
    "about": "gallop(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M32 28 V54 C32 70 68 70 68 54 V28\" fill=\"none\"/><circle cx=\"32\" cy=\"28\" r=\"5\" fill=\"#000\"/><circle cx=\"68\" cy=\"28\" r=\"5\" fill=\"#000\"/></g>"
  },
  "trick-swim": {
    "name": "trick-swim",
    "about": "swim(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M16 42 Q32 30 48 42 T84 42\" fill=\"none\"/><path d=\"M16 62 Q32 50 48 62 T84 62\" fill=\"none\"/></g>"
  },
  "trick-sniff": {
    "name": "trick-sniff",
    "about": "sniff(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><ellipse cx=\"50\" cy=\"64\" rx=\"16\" ry=\"11\" fill=\"#000\" stroke-width=\"3\"/><ellipse cx=\"45\" cy=\"61\" rx=\"4\" ry=\"2.5\" fill=\"#000\"/><path d=\"M36 44 Q30 34 38 26 M50 42 Q56 32 48 22 M64 44 Q70 34 62 26\" fill=\"none\" stroke-width=\"4\"/></g>"
  },
  "trick-inventory": {
    "name": "trick-inventory",
    "about": "inventory(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"26\" y=\"30\" width=\"48\" height=\"48\" rx=\"12\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M38 30 V22 A12 12 0 0 1 62 22 V30\" fill=\"none\"/><rect x=\"36\" y=\"48\" width=\"28\" height=\"20\" rx=\"5\" fill=\"#000\" stroke-width=\"3\"/></g>"
  },
  "trick-guard_ahead": {
    "name": "trick-guard-ahead",
    "about": "guard_ahead(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M44 22 L68 32 V50 C68 65 44 78 44 78 C44 78 20 65 20 50 V32 Z\" fill=\"#000\" stroke-width=\"4\"/><path d=\"M72 50 H86 M80 43 L87 50 L80 57\" fill=\"none\"/></g>"
  },
  "trick-peek": {
    "name": "trick-peek",
    "about": "peek(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><rect x=\"18\" y=\"22\" width=\"26\" height=\"56\" rx=\"4\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"56\" cy=\"44\" r=\"9\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"59\" cy=\"44\" r=\"4\" fill=\"#000\"/><circle cx=\"74\" cy=\"44\" r=\"9\" fill=\"#000\" stroke-width=\"3.5\"/><circle cx=\"77\" cy=\"44\" r=\"4\" fill=\"#000\"/></g>"
  },
  "trick-scout": {
    "name": "trick-scout",
    "about": "scout(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><path d=\"M22 64 L74 30 L82 42 L28 72 Z\" fill=\"#000\" stroke-width=\"4\"/><line x1=\"46\" y1=\"48\" x2=\"52\" y2=\"59\" stroke-width=\"4\"/><line x1=\"62\" y1=\"38\" x2=\"68\" y2=\"49\" stroke-width=\"4\"/></g>"
  },
  "trick-look_around": {
    "name": "trick-look-around",
    "about": "look_around(): an animal's trick",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><circle cx=\"50\" cy=\"50\" r=\"32\" fill=\"#000\" stroke-width=\"4\"/><polygon points=\"50,24 58,50 50,46 42,50\" fill=\"#000\"/><polygon points=\"50,76 58,50 50,54 42,50\" fill=\"#000\"/><circle cx=\"50\" cy=\"50\" r=\"4\" fill=\"#000\"/></g>"
  },
  "trick": {
    "name": "trick",
    "about": "any animal trick without its own icon",
    "colour": "#4c97ff",
    "draw": "<g transform=\"scale(0.24)\"><polygon points=\"50,14 59,39 84,48 59,57 50,82 41,57 16,48 41,39\" fill=\"#000\" stroke-width=\"4\"/><circle cx=\"72\" cy=\"24\" r=\"4\" fill=\"#000\"/><circle cx=\"26\" cy=\"72\" r=\"4\" fill=\"#000\"/></g>"
  }
};
