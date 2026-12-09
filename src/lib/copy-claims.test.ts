import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { BRAND } from "../config/brand";
import { HOME_DESCRIPTION, HOME_TITLE, OG_ALT } from "./seo";

const root = path.resolve(__dirname, "../..");

// No model runs anywhere in Hyperquant, and the copy never claims artificial intelligence.
// The two-letter abbreviation is built from parts so this file does not contain it either.
const ABBREV = new RegExp(`\\b${"A"}${"I"}\\b`);

test("title, slogan and descriptions make no artificial-intelligence claim", () => {
  assert.equal(HOME_TITLE, "Hyperquant | Publish software releases signed with SLH-DSA on Elysium");
  for (const s of [BRAND.slogan, BRAND.category, BRAND.description, HOME_DESCRIPTION, OG_ALT]) {
    assert.doesNotMatch(s, ABBREV, s);
  }
});

test("no source file under src/ or the README uses the abbreviation for artificial intelligence", () => {
  const files: string[] = [path.join(root, "README.md")];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|mjs|js|css|txt|md)$/.test(name) && !name.endsWith(".test.ts")) files.push(p);
    }
  };
  walk(path.join(root, "src"));
  for (const f of files) assert.doesNotMatch(readFileSync(f, "utf8"), ABBREV, path.relative(root, f));
});
