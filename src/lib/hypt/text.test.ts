import { test } from "node:test";
import assert from "node:assert/strict";
import { safeText } from "./text";

test("safeText replaces control characters and caps length", () => {
  assert.equal(safeText("a\u001b[31mb\r\n\u0085c"), "a?[31mb???c");
  assert.equal(safeText("y".repeat(300), 280).length, 281);
});
