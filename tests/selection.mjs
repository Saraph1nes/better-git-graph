// node --experimental-strip-types tests/selection.mjs
import assert from "node:assert/strict";
import { committedLines, selectedLines } from "../extension/selection.ts";

const range = (start, end = start) => ({ start, end });
const start = { line: 1, character: 2 };
assert.deepEqual(
  selectedLines({ start, end: { line: 2, character: 0 } }),
  range(2),
);
assert.deepEqual(
  selectedLines({ start, end: { line: 2, character: 1 } }),
  range(2, 3),
);
const base = "first\nsecond\nthird\n";
const inserted = "new\r\nfirst\r\nsecond\r\nthird\r\n";
assert.deepEqual(committedLines(base, inserted, range(3, 4)), range(2, 3));
assert.equal(committedLines(base, inserted, range(1)), undefined);
assert.deepEqual(committedLines(base, inserted, range(1, 2)), range(1));
assert.deepEqual(committedLines(base, "first\nthird\n", range(2)), range(3));
assert.deepEqual(
  committedLines(base, "first\nedit\nthird\n", range(2)),
  range(2),
);
assert.equal(committedLines("", "new\n", range(1)), undefined);
console.log("Editor selection checks passed");
