import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { toBytes, hexOf, keygen, sign, verify } from "./slh";
import { releaseMessage } from "./message";
import { sha256Hex } from "./verify";

/*
 * Known-answer tests for the exact parameter set Hyperquant uses (SLH-DSA-SHA2-128s, pure, FIPS 205) from the NIST ACVP
 * vectors the library itself is tested with (kat/slh-dsa-sha2-128s.json names the source), plus the tamper checks the site
 * shows: one changed byte in the file or in the signature must fail.
 */
type Kat = {
  keyGen: { tcId: number; skSeed: string; skPrf: string; pkSeed: string; sk: string; pk: string }[];
  sigVer: { tcId: number; testPassed: boolean; reason: string; pk: string; message: string; context: string; signature: string }[];
  sigGenDeterministic: { tcId: number; sk: string; message: string; context: string; signature: string }[];
};
const KAT = JSON.parse(readFileSync(new URL("./kat/slh-dsa-sha2-128s.json", import.meta.url), "utf8")) as Kat;
const H = (s: string) => toBytes(s);
const same = (a: Uint8Array, b: Uint8Array) => assert.equal(hexOf(a), hexOf(b));

test("ACVP keyGen: every SHA2-128s vector gives the expected public and secret key", () => {
  assert.equal(KAT.keyGen.length, 10);
  for (const t of KAT.keyGen) {
    const k = slh_dsa_sha2_128s.keygen(new Uint8Array([...H(t.skSeed), ...H(t.skPrf), ...H(t.pkSeed)]));
    same(k.publicKey, H(t.pk));
    same(k.secretKey, H(t.sk));
  }
});

test("ACVP sigVer: valid vectors verify, every modified signature or message is refused", () => {
  assert.equal(KAT.sigVer.length, 14);
  let pass = 0;
  for (const t of KAT.sigVer) {
    let ok = false;
    try {
      ok = slh_dsa_sha2_128s.verify(H(t.signature), H(t.message), H(t.pk), { context: H(t.context ?? "") });
    } catch {
      ok = false; // wrong-length signatures throw: same outcome as a refusal
    }
    assert.equal(ok, t.testPassed, `tcId ${t.tcId}: ${t.reason}`);
    if (ok) pass++;
  }
  assert.equal(pass, 2);
});

test("ACVP sigGen (deterministic): the library reproduces the expected signatures", () => {
  for (const t of KAT.sigGenDeterministic) {
    const s = slh_dsa_sha2_128s.sign(H(t.message), H(t.sk), { context: H(t.context ?? ""), extraEntropy: false });
    same(s, H(t.signature));
  }
});

test("a release signature verifies, and one flipped byte in the file or in the signature fails", async () => {
  const k = keygen(new Uint8Array(48).fill(7));
  const file = new TextEncoder().encode("hypt release tarball bytes ".repeat(200));
  const digest = await sha256Hex(file);
  const msg = releaseMessage({ chainId: 99901, registry: "0x00000000000000000000000000000000000AbC12", name: "hypt", version: "0.1.0", sha256: digest });
  const sig = sign(msg, k.secretKey);
  assert.equal(sig.length, 7856);
  assert.equal(verify(sig, msg, k.publicKey), true);

  const flipped = file.slice();
  flipped[123] ^= 0x01;
  const d2 = await sha256Hex(flipped);
  assert.notEqual(d2, digest);
  const msg2 = releaseMessage({ chainId: 99901, registry: "0x00000000000000000000000000000000000AbC12", name: "hypt", version: "0.1.0", sha256: d2 });
  assert.equal(verify(sig, msg2, k.publicKey), false);

  for (const at of [0, 16, 3900, 7855]) {
    const bad = sig.slice();
    bad[at] ^= 0x80;
    assert.equal(verify(bad, msg, k.publicKey), false, `byte ${at}`);
  }
  // the wrong key, a wrong-length signature, and another package name all fail without throwing
  assert.equal(verify(sig, msg, keygen(new Uint8Array(48).fill(8)).publicKey), false);
  assert.equal(verify(sig.slice(1), msg, k.publicKey), false);
  assert.equal(verify(sig, msg.replace("package:hypt", "package:hypt2"), k.publicKey), false);
});
