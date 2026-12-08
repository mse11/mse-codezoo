// The block icons: black line drawings on a 24×24 grid (round 2px strokes), each shown on
// a small white disc on its block (blocks.js iconImage). The key is the picture a block
// names (pic("👣", …)); `draw` is the SVG inside <svg viewBox="0 0 24 24">, `text` a sign set
// in bold instead.
// GENERATED: a designer edits the SVG files (`codezoo icons export DIR`) and
// `codezoo icons import DIR` writes this file; don't edit it by hand.
export const BLOCK_ICONS = {
  "👣": {
    "name": "step",
    "about": "step(n): walk forward",
    "draw": "<path d=\"M12 20V5M6 11l6-6 6 6\"/>"
  },
  "↺": {
    "name": "turn-left",
    "about": "turn_left(): turn a quarter left",
    "draw": "<path d=\"M9 4L4 9l5 5\"/><path d=\"M4 9h10a6 6 0 0 1 0 12h-4\"/>"
  },
  "↻": {
    "name": "turn-right",
    "about": "turn_right(): turn a quarter right",
    "draw": "<path d=\"M15 4l5 5-5 5\"/><path d=\"M20 9H10a6 6 0 0 0 0 12h4\"/>"
  },
  "✋": {
    "name": "grab",
    "about": "grab(): pick up what is on the square",
    "draw": "<path d=\"M12 3v9M8 8l4 4 4-4\"/><path d=\"M4 13c0 4.5 3.6 8 8 8s8-3.5 8-8\"/>"
  },
  "➜": {
    "name": "go",
    "about": "go(direction): move one square (games)",
    "draw": "<path d=\"M4 12h15M13 6l6 6-6 6\"/>"
  },
  "💬": {
    "name": "say",
    "about": "say(text): a speech bubble",
    "draw": "<path d=\"M4 5h16v11H10l-5 4v-4H4z\"/><path d=\"M8 10h8\"/>"
  },
  "🖨️": {
    "name": "print",
    "about": "print(text): write a line under the stage",
    "draw": "<path d=\"M7 9V4h10v5\"/><path d=\"M7 17H4v-8h16v8h-3\"/><path d=\"M7 14h10v6H7z\"/>"
  },
  "⟳": {
    "name": "repeat",
    "about": "for … in range(): repeat a number of times",
    "draw": "<path d=\"M20 11a8 8 0 0 0-14.5-4.5L4 8\"/><path d=\"M4 3v5h5\"/><path d=\"M4 13a8 8 0 0 0 14.5 4.5L20 16\"/><path d=\"M20 21v-5h-5\"/>"
  },
  "∞": {
    "name": "repeat-while",
    "about": "while: repeat while something holds",
    "draw": "<path d=\"M12 12c-2-3-4-4.5-6-4.5a4.5 4.5 0 0 0 0 9c2 0 4-1.5 6-4.5s4-4.5 6-4.5a4.5 4.5 0 0 1 0 9c-2 0-4-1.5-6-4.5z\"/>"
  },
  "🛑": {
    "name": "stop-loop",
    "about": "break: leave the loop",
    "draw": "<path d=\"M7 7h10v10H7z\" fill=\"#000\"/>"
  },
  "⇥": {
    "name": "skip-turn",
    "about": "continue: skip to the loop's next turn",
    "draw": "<path d=\"M4 12h12M11 7l5 5-5 5M20 5v14\"/>"
  },
  "📋": {
    "name": "for-each",
    "about": "for each item in a list",
    "draw": "<circle cx=\"5\" cy=\"6\" r=\"1.4\" fill=\"#000\"/><circle cx=\"5\" cy=\"12\" r=\"1.4\" fill=\"#000\"/><circle cx=\"5\" cy=\"18\" r=\"1.4\" fill=\"#000\"/><path d=\"M10 6h10M10 12h10M10 18h10\"/>"
  },
  "❓": {
    "name": "if",
    "about": "if / if … else: a question and a choice",
    "draw": "<path d=\"M8.5 8.5a3.5 3.5 0 1 1 5.2 3c-1 .6-1.7 1.4-1.7 2.6v1\"/><circle cx=\"12\" cy=\"19.5\" r=\"1.3\" fill=\"#000\"/>"
  },
  "✗": {
    "name": "not",
    "about": "not: the opposite",
    "draw": "<path d=\"M6 6l12 12M18 6L6 18\"/>"
  },
  "⇄": {
    "name": "match",
    "about": "match: compare with each case",
    "draw": "<path d=\"M4 8h15l-4-4M20 16H5l4 4\"/>"
  },
  "▸": {
    "name": "case",
    "about": "case: one value of a match",
    "draw": "<path d=\"M8 5l9 7-9 7z\" fill=\"#000\"/>"
  },
  "▹": {
    "name": "case-else",
    "about": "case _: anything else",
    "draw": "<path d=\"M8 5l9 7-9 7z\"/>"
  },
  "🏷️": {
    "name": "set",
    "about": "set a variable to a value",
    "draw": "<path d=\"M3 12V3h9l9 9-9 9z\"/><circle cx=\"8\" cy=\"8\" r=\"1.6\" fill=\"#000\"/>"
  },
  "±": {
    "name": "change",
    "about": "change a variable (+=, -=)",
    "draw": "<path d=\"M12 4v10M7 9h10M7 19h10\"/>"
  },
  "Aa": {
    "name": "text-of",
    "about": "str(): the text of a value",
    "text": "Aa"
  },
  "📏": {
    "name": "how-many",
    "about": "len(): how many in a list or text",
    "draw": "<path d=\"M4 17L17 4l3 3L7 20z\"/><path d=\"M8 13l2 2M11 10l2 2M14 7l2 2\"/>"
  },
  "🔑": {
    "name": "get",
    "about": "dictionary get(key)",
    "draw": "<circle cx=\"8\" cy=\"15\" r=\"4\"/><path d=\"M11 12l9-9M16 7l3 3\"/>"
  },
  "👥": {
    "name": "pairs",
    "about": "dictionary items(): pairs",
    "draw": "<circle cx=\"8\" cy=\"12\" r=\"4.5\"/><circle cx=\"16\" cy=\"12\" r=\"4.5\"/>"
  },
  "📥": {
    "name": "append",
    "about": "add to a list (append)",
    "draw": "<path d=\"M12 4v10M8 10l4 4 4-4\"/><path d=\"M4 15v5h16v-5\"/>"
  },
  "🎓": {
    "name": "teach",
    "about": "def: teach a command of your own",
    "draw": "<path d=\"M2 9l10-5 10 5-10 5z\"/><path d=\"M6 11v5c3 2.5 9 2.5 12 0v-5\"/>"
  },
  "▶": {
    "name": "do",
    "about": "call a command of your own",
    "draw": "<path d=\"M8 5l11 7-11 7z\" fill=\"#000\"/>"
  },
  "💡": {
    "name": "answer-of",
    "about": "the answer (return value) of a command",
    "draw": "<path d=\"M9 17h6M10 21h4\"/><path d=\"M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z\"/>"
  },
  "⏎": {
    "name": "give-back",
    "about": "return: give back a value",
    "draw": "<path d=\"M9 10l-5 5 5 5\"/><path d=\"M4 15h11a5 5 0 0 0 5-5V4\"/>"
  },
  "λ": {
    "name": "lambda",
    "about": "lambda: a tiny command without a name",
    "text": "λ"
  },
  "🏛️": {
    "name": "class",
    "about": "class: a kind of object",
    "draw": "<path d=\"M2 9l10-6 10 6z\"/><path d=\"M5 9v9M10 9v9M14 9v9M19 9v9M3 21h18\"/>"
  },
  "⏱️": {
    "name": "teach-async",
    "about": "async def: a command that takes time",
    "draw": "<circle cx=\"12\" cy=\"13\" r=\"8\"/><path d=\"M12 9v4l3 2M10 2h4\"/>"
  },
  "⏳": {
    "name": "wait-for",
    "about": "await: wait for something that takes time",
    "draw": "<path d=\"M7 3h10M7 21h10\"/><path d=\"M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9\"/>"
  },
  "🎁": {
    "name": "hand-out",
    "about": "yield: hand out one value at a time",
    "draw": "<path d=\"M4 10h16v10H4zM3 7h18v3H3zM12 7v13\"/><path d=\"M12 7c-2-3.5-6-3-5 0M12 7c2-3.5 6-3 5 0\"/>"
  },
  "📚": {
    "name": "import",
    "about": "from … import: bring from a helper file",
    "draw": "<path d=\"M3 7l9-4 9 4v10l-9 4-9-4z\"/><path d=\"M3 7l9 4 9-4M12 11v10\"/>"
  },
  "↗": {
    "name": "global",
    "about": "global: change a variable outside",
    "draw": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18\"/>"
  },
  "📂": {
    "name": "with",
    "about": "with: use something and put it back",
    "draw": "<path d=\"M3 6h6l2 2h10v11H3z\"/>"
  },
  "🛡️": {
    "name": "try",
    "about": "try: catch an error",
    "draw": "<path d=\"M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z\"/>"
  },
  "🚨": {
    "name": "raise",
    "about": "raise: report an error",
    "draw": "<path d=\"M12 4v10\"/><circle cx=\"12\" cy=\"19\" r=\"1.4\" fill=\"#000\"/>"
  },
  "⚡": {
    "name": "when",
    "about": "when …: a game event handler",
    "draw": "<path d=\"M13 2L4 14h7l-1 8 9-12h-7z\"/>"
  },
  "💥": {
    "name": "lose",
    "about": "lose(): the game is lost",
    "draw": "<path d=\"M12 2l2 6 6-3-3 6 6 2-6 2 3 6-6-3-2 6-2-6-6 3 3-6-6-2 6-2-3-6 6 3z\"/>"
  },
  "⭐": {
    "name": "score",
    "about": "score + n: add points",
    "draw": "<path d=\"M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5l-5.5 2.9 1-6.3L3 9.7l6.2-.9z\"/>"
  },
  "🪵": {
    "name": "build",
    "about": "build(log): the beaver builds a dam",
    "draw": "<path d=\"M4 6h16v4H4zM4 14h16v4H4z\"/><path d=\"M8 6v4M14 14v4\"/>"
  },
  "🐙": {
    "name": "reach",
    "about": "await reach(arm): the octopus reaches",
    "draw": "<path d=\"M4 20c3-1 5-3 6-7s3-8 9-9\"/><circle cx=\"19\" cy=\"4\" r=\"2\" fill=\"#000\"/>"
  },
  "✎": {
    "name": "note",
    "about": "a note over several lines (\"\"\"…\"\"\")",
    "draw": "<path d=\"M4 20l1-4L16 5l3 3L8 19z\"/><path d=\"M14 7l3 3\"/>"
  },
  "sensor-is_blocked": {
    "name": "sensor-is-blocked",
    "about": "is_blocked(): is the way blocked?",
    "draw": "<path d=\"M3 5h18v14H3zM3 12h18M9 5v7M15 12v7\"/>"
  },
  "sensor-item_here": {
    "name": "sensor-item-here",
    "about": "item_here(): what is on this square",
    "draw": "<path d=\"M12 21s-7-7-7-12a7 7 0 0 1 14 0c0 5-7 12-7 12z\"/><circle cx=\"12\" cy=\"9\" r=\"2.5\"/>"
  },
  "sensor-item_ahead": {
    "name": "sensor-item-ahead",
    "about": "item_ahead(): what is just ahead",
    "draw": "<path d=\"M3 12h11M10 8l4 4-4 4\"/><circle cx=\"19\" cy=\"12\" r=\"2.2\" fill=\"#000\"/>"
  },
  "trick-swing": {
    "name": "trick-swing",
    "about": "swing(): an animal's trick",
    "draw": "<path d=\"M4 3q8 18 16 0\"/><circle cx=\"12\" cy=\"12\" r=\"2.2\" fill=\"#000\"/>"
  },
  "trick-climb": {
    "name": "trick-climb",
    "about": "climb(): an animal's trick",
    "draw": "<path d=\"M7 3v18M17 3v18M7 8h10M7 13h10M7 18h10\"/>"
  },
  "trick-slide": {
    "name": "trick-slide",
    "about": "slide(): an animal's trick",
    "draw": "<path d=\"M3 7l18 10M3 19h18\"/>"
  },
  "trick-hide": {
    "name": "trick-hide",
    "about": "hide(): an animal's trick",
    "draw": "<path d=\"M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z\"/><path d=\"M4 4l16 16\"/>"
  },
  "trick-roar": {
    "name": "trick-roar",
    "about": "roar(): an animal's trick",
    "draw": "<path d=\"M4 9v6h4l5 4V5L8 9z\"/><path d=\"M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12\"/>"
  },
  "trick-push": {
    "name": "trick-push",
    "about": "push(): an animal's trick",
    "draw": "<path d=\"M3 12h9M8 8l4 4-4 4\"/><path d=\"M14 6h7v12h-7z\"/>"
  },
  "trick-smash": {
    "name": "trick-smash",
    "about": "smash(): an animal's trick",
    "draw": "<path d=\"M14 3l6 6-3 3-6-6z\"/><path d=\"M11 9l-7 7 3 3 7-7\"/>"
  },
  "trick-sprint": {
    "name": "trick-sprint",
    "about": "sprint(): an animal's trick",
    "draw": "<path d=\"M3 8h7M2 12h9M3 16h7\"/><path d=\"M14 6l6 6-6 6\"/>"
  },
  "trick-jump": {
    "name": "trick-jump",
    "about": "jump(): an animal's trick",
    "draw": "<path d=\"M3 19c3-11 15-11 18 0\"/><path d=\"M17 15l4 4 1-5\"/>"
  },
  "trick-drink": {
    "name": "trick-drink",
    "about": "drink(): an animal's trick",
    "draw": "<path d=\"M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z\"/>"
  },
  "trick-charge": {
    "name": "trick-charge",
    "about": "charge(): an animal's trick",
    "draw": "<path d=\"M3 12h12\"/><path d=\"M13 6l8 6-8 6z\" fill=\"#000\"/>"
  },
  "trick-fly": {
    "name": "trick-fly",
    "about": "fly(): an animal's trick",
    "draw": "<path d=\"M3 15c4-8 10-11 18-11-2 8-7 13-15 13z\"/><path d=\"M3 15l9-5\"/>"
  },
  "trick-stretch": {
    "name": "trick-stretch",
    "about": "stretch(): an animal's trick",
    "draw": "<path d=\"M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4\"/>"
  },
  "trick-gallop": {
    "name": "trick-gallop",
    "about": "gallop(): an animal's trick",
    "draw": "<path d=\"M3 18l5-8 4 4 5-9 4 13\"/>"
  },
  "trick-swim": {
    "name": "trick-swim",
    "about": "swim(): an animal's trick",
    "draw": "<path d=\"M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0\"/>"
  },
  "trick-sniff": {
    "name": "trick-sniff",
    "about": "sniff(): an animal's trick",
    "draw": "<path d=\"M12 4v9a3 3 0 0 1-3 3M12 13a3 3 0 0 0 3 3\"/><path d=\"M6 20c1-1 2-1 3 0M15 20c1-1 2-1 3 0\"/>"
  },
  "trick-inventory": {
    "name": "trick-inventory",
    "about": "inventory(): an animal's trick",
    "draw": "<path d=\"M5 8h14l-1 12H6z\"/><path d=\"M9 8V6a3 3 0 0 1 6 0v2\"/>"
  },
  "trick-guard_ahead": {
    "name": "trick-guard-ahead",
    "about": "guard_ahead(): an animal's trick",
    "draw": "<path d=\"M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z\"/><circle cx=\"12\" cy=\"11\" r=\"2.2\" fill=\"#000\"/>"
  },
  "trick-peek": {
    "name": "trick-peek",
    "about": "peek(): an animal's trick",
    "draw": "<circle cx=\"7\" cy=\"15\" r=\"3.5\"/><circle cx=\"17\" cy=\"15\" r=\"3.5\"/><path d=\"M7 11.5V5h3v6.5M17 11.5V5h-3v6.5\"/>"
  },
  "trick-scout": {
    "name": "trick-scout",
    "about": "scout(): an animal's trick",
    "draw": "<circle cx=\"10\" cy=\"10\" r=\"6\"/><path d=\"M15 15l6 6\"/>"
  },
  "trick-look_around": {
    "name": "trick-look-around",
    "about": "look_around(): an animal's trick",
    "draw": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 3v3M12 18v3M3 12h3M18 12h3\"/><circle cx=\"12\" cy=\"12\" r=\"1.8\" fill=\"#000\"/>"
  },
  "trick": {
    "name": "trick",
    "about": "any animal trick without its own icon",
    "draw": "<path d=\"M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z\"/>"
  }
};
