// web/linked.js: the same lines in Blocks and Python. Prints what it works out, for test_linked_panes.py
import { follow, inOrder, lineAt, placeOf } from "../../mse_codezoo/web/linked.js";

const anchors = inOrder([{ line: 4, y: 300 }, { line: 1, y: 0 }, { line: 2, y: 100 }, { line: 3, y: 50 }, { line: 5, y: 400 }]);
const code = (top) => ({ top, height: 10, start: 1, end: 41 });
const blocks = { top: 0, height: 200, start: 0, end: 1600 };
const even = [{ line: 1, y: 0 }, { line: 41, y: 1600 }];
const go = (top) => follow(code(top), blocks, (line) => placeOf(even, line));
console.log(
  JSON.stringify({
    lines: anchors.map(({ line }) => line),
    places: [0, 1, 1.5, 3, 4, 99].map((line) => placeOf(anchors, line)),
    back: [-5, 50, 200, 999].map((y) => lineAt(anchors, y)),
    follows: [go(1), go(16), go(31)],
    short: follow(code(1), { top: 0, height: 900, start: 0, end: 300 }, (line) => line),
    empty: lineAt([], 5),
  }),
);
