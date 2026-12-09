import { test } from "node:test";
import assert from "node:assert/strict";
import { plainError } from "./plainError";

test("plainError never shows a raw library message", () => {
  const raw = ["invalid address: empty hex string", "HTTP request failed. Status: 429", "Failed to fetch", "eth_getLogs answered without a list", "weird"];
  for (const r of raw) {
    const out = plainError(new Error(r));
    assert.ok(!out.includes(r), `raw message leaked: ${r}`);
    assert.match(out, /\.$/);
  }
  assert.match(plainError(new Error("invalid address: empty hex string")), /registry address/);
  assert.match(plainError(new Error("Too Many Requests")), /busy/);
  assert.match(plainError(new Error("Failed to fetch")), /could not be reached/);
  assert.match(plainError(null), /could not be read/);
});

test("plainError keeps the site's own sentences", () => {
  const own = "This site does not serve /releases/hypt-cli-0.1.0.tgz (HTTP 404).";
  assert.equal(plainError(new Error(own)), own);
});
