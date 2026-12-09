import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeAbiParameters, encodeEventTopics, getAbiItem, type Hex } from "viem";
import { REGISTRY_ABI } from "@/lib/abi";
import { parseVersion, releaseMessage, rotationMessage } from "./message";
import { buildIndex } from "./registry";
import { hexOf, keygen, sign } from "./slh";
import { sha256Hex, verifyDigestInPackages, verifyDigestOnChain } from "./verify";

const REG = "0x00000000000000000000000000000000000abc12" as Hex;
const CHAIN = 99901;

/** Encodes a registry event exactly as the EVM would log it. */
function log(eventName: string, args: Record<string, unknown>, block: number, i: number) {
  const item = getAbiItem({ abi: REGISTRY_ABI, name: eventName as never }) as { inputs: { name: string; type: string; indexed?: boolean }[] };
  const topics = encodeEventTopics({ abi: REGISTRY_ABI, eventName: eventName as never, args: args as never }) as Hex[];
  const nonIndexed = item.inputs.filter((x) => !x.indexed);
  const data = encodeAbiParameters(nonIndexed as never, nonIndexed.map((x) => args[x.name]) as never);
  return { address: REG, topics, data, blockNumber: `0x${block.toString(16)}` as Hex, transactionHash: `0x${block.toString(16).padStart(64, "0")}` as Hex, logIndex: `0x${i.toString(16)}` as Hex };
}

async function scenario() {
  const k0 = keygen(new Uint8Array(48).fill(1));
  const k1 = keygen(new Uint8Array(48).fill(2));
  const nameHash = (await import("./registry")).nameHashOf("hypt");
  const files = ["0.1.0", "0.1.1", "0.2.0"].map((v) => new TextEncoder().encode(`tarball ${v}`));
  const d = await Promise.all(files.map(sha256Hex));
  const rel = (v: string, dig: Hex, sk: Uint8Array) => hexOf(sign(releaseMessage({ chainId: CHAIN, registry: REG, name: "hypt", version: v, sha256: dig }), sk));
  const endorse = hexOf(sign(rotationMessage({ chainId: CHAIN, registry: REG, name: "hypt", fromKeyIndex: 0, fromKeyHash: k0.keyHash, toKeyHash: k1.keyHash }), k0.secretKey));
  const logs = [
    log("PackageRegistered", { nameHash, name: "hypt", controller: "0x000000000000000000000000000000000000a11c", keyHash: k0.keyHash, publicKey: hexOf(k0.publicKey) }, 10, 0),
    log("ReleasePublished", { nameHash, digest: d[0], version: parseVersion("0.1.0"), releaseIndex: 0, keyIndex: 0, versionText: "0.1.0", signature: rel("0.1.0", d[0], k0.secretKey) }, 11, 0),
    log("ReleasePublished", { nameHash, digest: d[1], version: parseVersion("0.1.1"), releaseIndex: 1, keyIndex: 0, versionText: "0.1.1", signature: rel("0.1.1", d[1], k0.secretKey) }, 12, 0),
    log("ReleaseYanked", { nameHash, version: parseVersion("0.1.1"), releaseIndex: 1, reason: "withdrawn on purpose" }, 13, 0),
    log("KeyRotated", { nameHash, keyIndex: 1, keyHash: k1.keyHash, publicKey: hexOf(k1.publicKey), endorsement: endorse }, 14, 0),
    // 0.2.0 is signed with the OLD key although key 1 is current: the signature check must fail
    log("ReleasePublished", { nameHash, digest: d[2], version: parseVersion("0.2.0"), releaseIndex: 2, keyIndex: 1, versionText: "0.2.0", signature: rel("0.2.0", d[2], k0.secretKey) }, 15, 0),
  ];
  return { logs, d, files };
}

test("index rebuilt from logs: keys, releases, yank", async () => {
  const { logs } = await scenario();
  const idx = buildIndex(REG, logs, 1, 20);
  const p = idx.packages[0];
  assert.equal(p.name, "hypt");
  assert.equal(p.keys.length, 2);
  assert.equal(p.releases.length, 3);
  assert.equal(p.releases[1].yanked?.reason, "withdrawn on purpose");
  assert.equal(idx.txs.map((t) => t.kind).join(","), "registerPackage,publish,publish,yank,rotateKey,publish");
});

test("verdicts: verified, yanked, bad signature, unknown; endorsed rotation checks", async () => {
  const { logs, d, files } = await scenario();
  const pkgs = buildIndex(REG, logs, 1, 20).packages;
  const ok = verifyDigestInPackages(pkgs, d[0], CHAIN, REG);
  assert.equal(ok.verdict, "verified");
  assert.equal(ok.matches[0].release.version, "0.1.0");
  assert.equal(ok.matches[0].newerExists, true);
  assert.equal(ok.matches[0].keyIsCurrent, false);
  assert.equal(verifyDigestInPackages(pkgs, d[1], CHAIN, REG).verdict, "yanked");
  const bad = verifyDigestInPackages(pkgs, d[2], CHAIN, REG);
  assert.equal(bad.verdict, "bad-signature");
  assert.deepEqual(bad.matches[0].keyChain.map((k) => k.kind), ["first", "endorsed"]);
  const flipped = files[0].slice();
  flipped[0] ^= 1;
  assert.equal(verifyDigestInPackages(pkgs, await sha256Hex(flipped), CHAIN, REG).verdict, "unknown");
  // the same logs read for another chain id or registry no longer verify (the message binds both)
  assert.equal(verifyDigestInPackages(pkgs, d[0], 1, REG).verdict, "bad-signature");
});

test("verifyDigestOnChain asks the RPC with the digest and nameHash topic filters only", async () => {
  const { logs, d } = await scenario();
  const asked: unknown[] = [];
  const rpc = async (method: string, params: unknown[]) => {
    asked.push([method, params]);
    if (method === "eth_blockNumber") return "0x14";
    if (method === "eth_getLogs") {
      const f = params[0] as { topics?: (Hex | null)[] };
      return logs.filter((l) => (f.topics ?? []).every((t, i) => t === null || t === undefined || l.topics[i]?.toLowerCase() === t.toLowerCase()));
    }
    throw new Error(method);
  };
  const r = await verifyDigestOnChain(rpc, REG, 1, CHAIN, d[0]);
  assert.equal(r.verdict, "verified");
  assert.ok(asked.every((a) => (a as [string])[0] === "eth_blockNumber" || (a as [string])[0] === "eth_getLogs"));
});

test("a release signed by a key whose rotation was NOT endorsed is never 'verified'", async () => {
  const k0 = keygen(new Uint8Array(48).fill(3));
  const k1 = keygen(new Uint8Array(48).fill(4));
  const { nameHashOf } = await import("./registry");
  const nameHash = nameHashOf("tool");
  const d = await sha256Hex(new TextEncoder().encode("tool 1.0.0"));
  const sig = hexOf(sign(releaseMessage({ chainId: CHAIN, registry: REG, name: "tool", version: "1.0.0", sha256: d }), k1.secretKey));
  const badEndorse = hexOf(sign("not the rotation message", k0.secretKey));
  const base = [
    log("PackageRegistered", { nameHash, name: "tool", controller: "0x000000000000000000000000000000000000a11c", keyHash: k0.keyHash, publicKey: hexOf(k0.publicKey) }, 10, 0),
  ];
  const rel = log("ReleasePublished", { nameHash, digest: d, version: parseVersion("1.0.0"), releaseIndex: 0, keyIndex: 1, versionText: "1.0.0", signature: sig }, 12, 0);
  const unendorsed = buildIndex(REG, [...base, log("KeyRotated", { nameHash, keyIndex: 1, keyHash: k1.keyHash, publicKey: hexOf(k1.publicKey), endorsement: "0x" }, 11, 0), rel], 1, 20).packages;
  const r1 = verifyDigestInPackages(unendorsed, d, CHAIN, REG);
  assert.equal(r1.matches[0].signatureValid, true);
  assert.equal(r1.verdict, "unendorsed-key");
  const invalid = buildIndex(REG, [...base, log("KeyRotated", { nameHash, keyIndex: 1, keyHash: k1.keyHash, publicKey: hexOf(k1.publicKey), endorsement: badEndorse }, 11, 0), rel], 1, 20).packages;
  const r2 = verifyDigestInPackages(invalid, d, CHAIN, REG);
  assert.equal(r2.verdict, "unendorsed-key");
  assert.deepEqual(r2.matches[0].keyChain.map((k) => k.kind), ["first", "endorsement-invalid"]);
});

test("same file in two packages: a yank in one is never hidden by the other's good match; a package filter narrows it", async () => {
  const { logs, d } = await scenario();
  const k = keygen(new Uint8Array(48).fill(5));
  const { nameHashOf } = await import("./registry");
  const nh = nameHashOf("mirror");
  const sig = hexOf(sign(releaseMessage({ chainId: CHAIN, registry: REG, name: "mirror", version: "1.0.0", sha256: d[0] }), k.secretKey));
  const all = [
    ...logs,
    log("PackageRegistered", { nameHash: nh, name: "mirror", controller: "0x000000000000000000000000000000000000b0b0", keyHash: k.keyHash, publicKey: hexOf(k.publicKey) }, 16, 0),
    log("ReleasePublished", { nameHash: nh, digest: d[0], version: parseVersion("1.0.0"), releaseIndex: 0, keyIndex: 0, versionText: "1.0.0", signature: sig }, 17, 0),
    log("ReleaseYanked", { nameHash: nh, version: parseVersion("1.0.0"), releaseIndex: 0, reason: "mirror withdrawn" }, 18, 0),
  ];
  const pkgs = buildIndex(REG, all, 1, 20).packages;
  const any = verifyDigestInPackages(pkgs, d[0], CHAIN, REG);
  assert.equal(any.matches.length, 2);
  assert.deepEqual(any.matches.map((m) => `${m.pkg}:${m.verdict}`).sort(), ["hypt:verified", "mirror:yanked"]);
  assert.equal(any.verdict, "yanked");
  assert.equal(verifyDigestInPackages(pkgs, d[0], CHAIN, REG, "hypt").verdict, "verified");
  assert.equal(verifyDigestInPackages(pkgs, d[0], CHAIN, REG, "mirror").verdict, "yanked");
  const wrong = verifyDigestInPackages(pkgs, d[0], CHAIN, REG, "nothere");
  assert.equal(wrong.verdict, "unknown");
  assert.equal(wrong.matches.length, 0);
});
