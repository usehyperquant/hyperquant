import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData, getAbiItem, keccak256, toHex } from "viem";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { REGISTRY_ABI } from "../src/lib/abi.ts";
import { releaseMessage as tsRelease, rotationMessage as tsRotation } from "../src/lib/hypt/message.ts";
import { decryptKey as tsDecrypt } from "../src/lib/hypt/keyfile.ts";
import * as cli from "./hypt.mjs";

const REG = "0x00000000000000000000000000000000000abc12";
const enc = new TextEncoder();

test("CLI and site build the same messages", () => {
  const p = { chainId: 99901, registry: REG, name: "hypt", version: "1.2.3", sha256: "0x" + "ab".repeat(32) };
  assert.equal(cli.releaseMessage(p), tsRelease(p));
  const r = { chainId: 99901, registry: REG, name: "hypt", fromKeyIndex: 2, fromKeyHash: "0x" + "01".repeat(32), toKeyHash: "0x" + "02".repeat(32) };
  assert.equal(cli.rotationMessage(r), tsRotation(r));
});

test("CLI calldata equals the ABI encoding of the contract", () => {
  const pk = "0x" + "11".repeat(32);
  const sig = "0x" + "22".repeat(7856);
  const d = "0x" + "33".repeat(32);
  assert.equal(cli.encodeCall("registerPackage(string,bytes)", ["string", "bytes"], ["hypt", pk]), encodeFunctionData({ abi: REGISTRY_ABI, functionName: "registerPackage", args: ["hypt", pk] }));
  assert.equal(cli.encodeCall("publish(string,string,bytes32,bytes)", ["string", "string", "bytes32", "bytes"], ["hypt", "0.1.0", d, sig]), encodeFunctionData({ abi: REGISTRY_ABI, functionName: "publish", args: ["hypt", "0.1.0", d, sig] }));
  assert.equal(cli.encodeCall("yank(string,string,string)", ["string", "string", "string"], ["hypt", "0.1.0", "bad build"]), encodeFunctionData({ abi: REGISTRY_ABI, functionName: "yank", args: ["hypt", "0.1.0", "bad build"] }));
  assert.equal(cli.encodeCall("rotateKey(string,bytes,bytes)", ["string", "bytes", "bytes"], ["hypt", pk, "0x"]), encodeFunctionData({ abi: REGISTRY_ABI, functionName: "rotateKey", args: ["hypt", pk, "0x"] }));
});

test("CLI event topics equal the ABI's", () => {
  for (const name of ["PackageRegistered", "KeyRotated", "ReleasePublished", "ReleaseYanked"]) assert.equal(cli.TOPICS[name], encodeEventTopics({ abi: REGISTRY_ABI, eventName: name })[0]);
  assert.equal(cli.keccak("hypt"), keccak256(toHex("hypt")));
});

test("a key file written by the CLI opens on the site (same format)", async () => {
  const k = slh_dsa_sha2_128s.keygen();
  const f = await cli.encryptKey({ ...k, passphrase: "long enough passphrase", iterations: 100_000 });
  const back = await tsDecrypt(f, "long enough passphrase");
  assert.equal(toHex(back.secretKey), toHex(k.secretKey));
  await assert.rejects(cli.decryptKey(f, "wrong passphrase!!"), /Wrong passphrase/);
});

function log(eventName, args, block) {
  const item = getAbiItem({ abi: REGISTRY_ABI, name: eventName });
  const nonIndexed = item.inputs.filter((x) => !x.indexed);
  return {
    address: REG,
    topics: encodeEventTopics({ abi: REGISTRY_ABI, eventName, args }),
    data: encodeAbiParameters(nonIndexed, nonIndexed.map((x) => args[x.name])),
    blockNumber: "0x" + block.toString(16),
    logIndex: "0x0",
    transactionHash: "0x" + block.toString(16).padStart(64, "0"),
  };
}

test("CLI verdicts: verified, yanked visible across packages, unendorsed key, package filter", async () => {
  const k0 = slh_dsa_sha2_128s.keygen(new Uint8Array(48).fill(1));
  const k1 = slh_dsa_sha2_128s.keygen(new Uint8Array(48).fill(2));
  const kh = (k) => keccak256(k.publicKey);
  const file = enc.encode("tarball");
  const d = "0x" + Buffer.from(await crypto.subtle.digest("SHA-256", file)).toString("hex");
  const sig = (name, v, sk) => toHex(slh_dsa_sha2_128s.sign(enc.encode(cli.releaseMessage({ chainId: 99901, registry: REG, name, version: v, sha256: d })), sk));
  const A = keccak256(toHex("hypt"));
  const B = keccak256(toHex("mirror"));
  const logs = [
    log("PackageRegistered", { nameHash: A, name: "hypt", controller: "0x000000000000000000000000000000000000a11c", keyHash: kh(k0), publicKey: toHex(k0.publicKey) }, 1),
    log("ReleasePublished", { nameHash: A, digest: d, version: 1n << 32n, releaseIndex: 0, keyIndex: 0, versionText: "0.1.0", signature: sig("hypt", "0.1.0", k0.secretKey) }, 2),
    log("PackageRegistered", { nameHash: B, name: "mirror", controller: "0x000000000000000000000000000000000000b0b0", keyHash: kh(k0), publicKey: toHex(k0.publicKey) }, 3),
    log("KeyRotated", { nameHash: B, keyIndex: 1, keyHash: kh(k1), publicKey: toHex(k1.publicKey), endorsement: "0x" }, 4),
    log("ReleasePublished", { nameHash: B, digest: d, version: 1n << 64n, releaseIndex: 0, keyIndex: 1, versionText: "1.0.0", signature: sig("mirror", "1.0.0", k1.secretKey) }, 5),
  ];
  const rpc = async (method, params) => {
    if (method === "eth_blockNumber") return "0x10";
    const f = params[0];
    return logs.filter((l) => (f.topics ?? []).every((t, i) => t === null || t === undefined || l.topics[i]?.toLowerCase() === t.toLowerCase()));
  };
  const all = await cli.verifyDigest({ rpc, registry: REG, fromBlock: 0, chainId: 99901, digest: d, onlyPackage: null });
  assert.deepEqual(all.matches.map((m) => `${m.pkg}:${m.verdict}`), ["hypt:verified", "mirror:unendorsed-key"]);
  assert.equal(all.verdict, "unendorsed-key");
  assert.equal((await cli.verifyDigest({ rpc, registry: REG, fromBlock: 0, chainId: 99901, digest: d, onlyPackage: "hypt" })).verdict, "verified");
  assert.equal((await cli.verifyDigest({ rpc, registry: REG, fromBlock: 0, chainId: 99901, digest: d, onlyPackage: "other" })).verdict, "unknown");
  logs.push(log("ReleaseYanked", { nameHash: A, version: 1n << 32n, releaseIndex: 0, reason: "withdrawn" }, 6));
  assert.equal((await cli.verifyDigest({ rpc, registry: REG, fromBlock: 0, chainId: 99901, digest: d, onlyPackage: null })).verdict, "yanked");
});

test("safe() neutralises terminal control characters and caps length", () => {
  assert.equal(cli.safe("ok\u001b[2J\u001b]0;pwned\u0007\r\nnext\u009b"), "ok?[2J?]0;pwned???next?");
  assert.equal(cli.safe("x".repeat(500), 10), "xxxxxxxxxx…");
  assert.equal(cli.safe(undefined), "");
});

test("exit codes: 0 only for a pinned, verified package; 3 for an unpinned match; 1 otherwise", () => {
  assert.equal(cli.exitCodeOf("verified", true), 0);
  assert.equal(cli.exitCodeOf("verified", false), 3);
  for (const v of ["unknown", "yanked", "bad-signature", "unendorsed-key"]) {
    assert.equal(cli.exitCodeOf(v, true), 1);
    assert.equal(cli.exitCodeOf(v, false), 1);
  }
});

test("`hypt verify` end to end: escape sequences from a yank reason never reach the terminal; --package decides the exit code", async () => {
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const k0 = slh_dsa_sha2_128s.keygen(new Uint8Array(48).fill(9));
  const dir = mkdtempSync(join(tmpdir(), "hypt-test-"));
  const filePath = join(dir, "tool.tgz");
  const bytes = enc.encode("release bytes");
  writeFileSync(filePath, bytes);
  const d = "0x" + Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  const A = keccak256(toHex("hypt"));
  const sig = toHex(slh_dsa_sha2_128s.sign(enc.encode(cli.releaseMessage({ chainId: 99901, registry: REG, name: "hypt", version: "0.1.0", sha256: d })), k0.secretKey));
  const logs = [
    log("PackageRegistered", { nameHash: A, name: "hypt", controller: "0x000000000000000000000000000000000000a11c", keyHash: keccak256(k0.publicKey), publicKey: toHex(k0.publicKey) }, 1),
    log("ReleasePublished", { nameHash: A, digest: d, version: 1n << 32n, releaseIndex: 0, keyIndex: 0, versionText: "0.1.0", signature: sig }, 2),
  ];
  const realFetch = globalThis.fetch;
  const realWrite = process.stdout.write.bind(process.stdout);
  let printed = "";
  globalThis.fetch = async (_url, init) => {
    const { method, params, id } = JSON.parse(init.body);
    let result = "0x10";
    if (method === "eth_getLogs") result = logs.filter((l) => (params[0].topics ?? []).every((t, i) => t === null || t === undefined || l.topics[i]?.toLowerCase() === t.toLowerCase()));
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status: 200 });
  };
  process.stdout.write = (chunk) => ((printed += String(chunk)), true);
  try {
    const base = ["verify", filePath, "--registry", REG, "--rpc", "http://127.0.0.1:1"];
    assert.equal(await cli.main([...base, "--package", "hypt"]), 0);
    assert.match(printed, /RESULT {2}VERIFIED/);
    printed = "";
    assert.equal(await cli.main(base), 3);
    assert.match(printed, /MATCH \(package not pinned\)/);
    assert.match(printed, />> PACKAGE hypt {2}controller 0x000000000000000000000000000000000000a11c/);
    assert.equal(await cli.main([...base, "--package", "other"]), 1);
    printed = "";
    logs.push(log("ReleaseYanked", { nameHash: A, version: 1n << 32n, releaseIndex: 0, reason: "bad\u001b[2J\u001b]0;owned\u0007\rVERIFIED" }, 3));
    assert.equal(await cli.main([...base, "--package", "hypt"]), 1);
    assert.ok(!/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(printed), "no control characters except newlines reach stdout");
    assert.match(printed, /YANKED {2}bad\?\[2J\?\]0;owned\?\?VERIFIED/);
  } finally {
    globalThis.fetch = realFetch;
    process.stdout.write = realWrite;
  }
});
