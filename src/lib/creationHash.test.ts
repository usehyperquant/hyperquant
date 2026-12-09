import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import ARTIFACTS from "./contracts/artifacts.json";
import { creationSha256 } from "./creationHash";

const registry = (ARTIFACTS as { contracts: { HyptReleaseRegistry: { creation: string; sha256: string } } }).contracts.HyptReleaseRegistry;

test("creationSha256 hashes the decoded bytes, not the hex text", () => {
  assert.equal(creationSha256("0x00ff"), createHash("sha256").update(Uint8Array.from([0x00, 0xff])).digest("hex"));
  assert.notEqual(creationSha256("0x00ff"), createHash("sha256").update("0x00ff").digest("hex"));
  assert.equal(creationSha256("0x"), createHash("sha256").update(Buffer.alloc(0)).digest("hex"));
  assert.throws(() => creationSha256("0xabc"));
  assert.throws(() => creationSha256("0xzz"));
});

test("the registry creation hash (artifacts.json and /api/proof) equals sha256 of the bytecode bytes", () => {
  const bytes = Buffer.from(registry.creation.slice(2), "hex");
  assert.equal(bytes.length, (registry.creation.length - 2) / 2);
  const expected = createHash("sha256").update(bytes).digest("hex");
  assert.equal(creationSha256(registry.creation), expected);
  assert.equal(registry.sha256, expected);
});
