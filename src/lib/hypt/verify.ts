import type { Hex } from "viem";
import { releaseMessage, rotationMessage } from "./message";
import { buildIndex, findReleaseLogs, getLogsSplit, nameHashOf, type PackageView, type ReleaseView, type Rpc } from "./registry";
import { toBytes, verify } from "./slh";

/*
 * The check a downloader runs before using a file. Everything after reading the chain runs locally (browser or CLI):
 *   1. sha256 of the file;
 *   2. find releases with that sha256 in HyptReleaseRegistry's event log (public Elysium RPC);
 *   3. rebuild the signed message (chain, registry, package, version, sha256) and verify the SLH-DSA signature against the
 *      public key the package had when the release was published;
 *   4. check the key history (was each rotation endorsed by the previous key?) and whether the release was yanked.
 * The EVM never verifies SLH-DSA; the contract only records who published what, in which order, when, and yanks.
 */

export type KeyCheck = { index: number; keyHash: Hex; kind: "first" | "endorsed" | "unendorsed" | "endorsement-invalid" };
export type Verdict = "verified" | "unendorsed-key" | "yanked" | "bad-signature" | "unknown";
export type Match = {
  pkg: string;
  /** The account that controls the package now (who can publish under its name). */
  controller: Hex;
  /** Outcome of this one release. */
  verdict: Exclude<Verdict, "unknown">;
  release: ReleaseView;
  signatureValid: boolean;
  keyIndex: number;
  keyHash: Hex;
  keyIsCurrent: boolean;
  latestVersion: string;
  newerExists: boolean;
  keyChain: KeyCheck[];
  message: string;
};
export type VerifyResult = { digest: Hex; verdict: Verdict; matches: Match[]; registry: Hex; chainId: number; onlyPackage: string | null };

/**
 * Strictest first. A bad signature or a yank anywhere for this file is never hidden behind another package's good match, and a
 * release signed with a key whose rotation was not endorsed by the previous key is never shown as "verified".
 */
export const SEVERITY: Verdict[] = ["bad-signature", "yanked", "unendorsed-key", "verified", "unknown"];

export async function sha256Hex(data: Uint8Array): Promise<Hex> {
  const b = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const h = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", b));
  return `0x${Array.from(h, (x) => x.toString(16).padStart(2, "0")).join("")}` as Hex;
}

/** Key history of a package with each rotation's endorsement checked against the previous key. */
export function checkKeyChain(pkg: PackageView, chainId: number, registry: Hex): KeyCheck[] {
  return pkg.keys.map((k, i) => {
    if (i === 0) return { index: 0, keyHash: k.keyHash, kind: "first" };
    if (!k.endorsement) return { index: i, keyHash: k.keyHash, kind: "unendorsed" };
    const prev = pkg.keys[i - 1];
    const msg = rotationMessage({ chainId, registry, name: pkg.name, fromKeyIndex: prev.index, fromKeyHash: prev.keyHash, toKeyHash: k.keyHash });
    const ok = verify(toBytes(k.endorsement), msg, toBytes(prev.publicKey));
    return { index: i, keyHash: k.keyHash, kind: ok ? "endorsed" : "endorsement-invalid" };
  });
}

/** Checks one release of a package against a file digest (pure; used by the browser, the CLI and the tests). */
export function checkRelease(pkg: PackageView, release: ReleaseView, chainId: number, registry: Hex): Match {
  const key = pkg.keys.find((k) => k.index === release.keyIndex);
  const message = releaseMessage({ chainId, registry, name: pkg.name, version: release.version, sha256: release.digest });
  const signatureValid = Boolean(key) && verify(toBytes(release.signature), message, toBytes(key!.publicKey));
  const latest = pkg.releases[pkg.releases.length - 1];
  const keyChain = checkKeyChain(pkg, chainId, registry).slice(0, release.keyIndex + 1);
  const chainOk = keyChain.length === release.keyIndex + 1 && keyChain.every((k) => k.kind === "first" || k.kind === "endorsed");
  const verdict: Match["verdict"] = !signatureValid ? "bad-signature" : release.yanked ? "yanked" : !chainOk ? "unendorsed-key" : "verified";
  return {
    pkg: pkg.name,
    controller: pkg.controller,
    verdict,
    release,
    signatureValid,
    keyIndex: release.keyIndex,
    keyHash: (key?.keyHash ?? "0x") as Hex,
    keyIsCurrent: release.keyIndex === pkg.keys.length - 1,
    latestVersion: latest?.version ?? release.version,
    newerExists: Boolean(latest && latest.index > release.index),
    keyChain,
    message,
  };
}

/** The strictest outcome over every match (see SEVERITY); "unknown" when nothing matched. */
export function verdictOf(matches: Match[]): Verdict {
  if (matches.length === 0) return "unknown";
  return SEVERITY.find((v) => matches.some((m) => m.verdict === v)) ?? "unknown";
}

/**
 * Releases whose sha256 equals `digest`. With `onlyPackage` (the package the user expects) only that package counts; without
 * it every matching package is reported separately and the strictest outcome is the verdict.
 */
export function verifyDigestInPackages(packages: PackageView[], digest: Hex, chainId: number, registry: Hex, onlyPackage: string | null = null): VerifyResult {
  const d = digest.toLowerCase();
  const matches: Match[] = [];
  for (const p of packages) {
    if (onlyPackage !== null && p.name !== onlyPackage) continue;
    for (const r of p.releases) if (r.digest.toLowerCase() === d) matches.push(checkRelease(p, r, chainId, registry));
  }
  return { digest, verdict: verdictOf(matches), matches, registry, chainId, onlyPackage };
}

/**
 * Reads only what one digest needs from the chain: the ReleasePublished logs with that sha256 (topic filter), then every log of
 * each package found (topic 1 = nameHash), then verifies locally.
 */
export async function verifyDigestOnChain(rpc: Rpc, registry: Hex, fromBlock: number, chainId: number, digest: Hex, onlyPackage: string | null = null): Promise<VerifyResult> {
  const hits = await findReleaseLogs(rpc, registry, fromBlock, digest, onlyPackage === null ? null : nameHashOf(onlyPackage));
  const nameHashes = [...new Set(hits.map((l) => l.topics[1]))];
  const head = Number(BigInt((await rpc("eth_blockNumber", [])) as string));
  const packages: PackageView[] = [];
  for (const nh of nameHashes) {
    const logs = await getLogsSplit(rpc, { address: registry, topics: [null, nh] }, fromBlock, head);
    packages.push(...buildIndex(registry, logs, fromBlock, head).packages);
  }
  return verifyDigestInPackages(packages, digest, chainId, registry, onlyPackage);
}
