import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVersion, releaseMessage, rotationMessage, validName, versionText } from "./message";

// Same address, chain and inputs as contracts/test/HyptReleaseRegistry.t.sol test_releaseMessage_fixedAddress: the contract's
// own releaseMessage()/rotationMessage() return exactly these bytes.
const REG = "0x00000000000000000000000000000000000AbC12";

test("release and rotation messages equal the contract's bytes", () => {
  assert.equal(
    releaseMessage({ chainId: 99901, registry: REG, name: "hypt", version: "0.1.0", sha256: "0x" + "0".repeat(58) + "abcdef" }),
    "HYPT-RELEASE-V1\nchain:99901\nregistry:0x00000000000000000000000000000000000abc12\npackage:hypt\nversion:0.1.0\nsha256:0000000000000000000000000000000000000000000000000000000000abcdef\n",
  );
  assert.equal(
    rotationMessage({ chainId: 99901, registry: REG, name: "hypt", fromKeyIndex: 0, fromKeyHash: "0x" + "0".repeat(63) + "1", toKeyHash: "0x" + "0".repeat(63) + "2" }),
    "HYPT-ROTATE-V1\nchain:99901\nregistry:0x00000000000000000000000000000000000abc12\npackage:hypt\nfrom-key:0:0000000000000000000000000000000000000000000000000000000000000001\nto-key:0000000000000000000000000000000000000000000000000000000000000002\n",
  );
});

test("version rule matches the contract", () => {
  assert.equal(parseVersion("1.2.3"), (1n << 64n) | (2n << 32n) | 3n);
  assert.equal(parseVersion("0.0.1"), 1n);
  assert.equal(parseVersion("4294967295.4294967295.4294967295"), (0xffffffffn << 64n) | (0xffffffffn << 32n) | 0xffffffffn);
  for (const bad of ["1.2", "1.2.3.4", "01.2.3", "1.02.3", "1.2.03", "1..3", "v1.2.3", "1.2.3-rc1", "4294967296.0.0", " 1.2.3", "", "1.2.x"]) assert.equal(parseVersion(bad), null, bad);
  assert.equal(versionText((7n << 64n) | (0n << 32n) | 12n), "7.0.12");
});

test("package name rule matches the contract", () => {
  for (const ok of ["ab", "hypt", "hypt-cli-2", "0x", "a".repeat(40)]) assert.equal(validName(ok), true, ok);
  for (const bad of ["", "a", "Hypt", "-hypt", "hypt-", "hy--pt", "hy_pt", "hy pt", "hypt.cli", "a".repeat(41)]) assert.equal(validName(bad), false, bad);
});
