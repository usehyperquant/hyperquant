import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND, LAUNCHPAD, TOKEN, buyUrl, chartUrl, isAddress } from "../config/brand";

test("before the owner publishes a CA, the token reads as not live and nothing links out", () => {
  if (isAddress(BRAND.ca)) {
    assert.equal(TOKEN.isLive, true);
    assert.equal(TOKEN.explorerUrl, `https://elysium.kinetiq.xyz/token/${BRAND.ca}`);
    return;
  }
  assert.equal(BRAND.ca, "TBA");
  assert.equal(TOKEN.isLive, false);
  assert.equal(TOKEN.explorerUrl, null);
  assert.equal(chartUrl(BRAND.ca), null);
  assert.equal(buyUrl(), null);
});

test("no launchpad link is shown while the owner has not named one", () => {
  if (LAUNCHPAD.name) return;
  assert.equal(buyUrl(), null);
});

test("display name, X account and public repository match the owner's profiles", async () => {
  const { hasGithub } = await import("../config/brand");
  assert.equal(BRAND.name, "Hyperquant");
  assert.equal(BRAND.tokenName, "Hyperquant");
  assert.equal(BRAND.hasX, true);
  assert.equal(BRAND.x, "https://x.com/use_hyperquant");
  assert.equal(BRAND.xHandle, "@use_hyperquant");
  assert.equal(BRAND.github, "https://github.com/usehyperquant/hyperquant");
  assert.equal(hasGithub, true);
});
