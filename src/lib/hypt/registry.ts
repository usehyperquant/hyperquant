import { decodeEventLog, encodeEventTopics, keccak256, toHex, type Hex } from "viem";
import { REGISTRY_ABI } from "@/lib/abi";
import { versionText } from "./message";

/*
 * Reads HyptReleaseRegistry from its event log and rebuilds every package: keys (with the full public keys and rotation
 * endorsements), releases (with the full 7,856-byte signatures), yanks and handovers. Isomorphic: the caller passes the
 * JSON-RPC function, so the browser can read the public Elysium RPC directly (the verify page does, the site's server is not
 * in that path) and the server can read through its own client for the list pages.
 */

export type Rpc = (method: string, params: unknown[]) => Promise<unknown>;

export type KeyView = { index: number; keyHash: Hex; publicKey: Hex; endorsement: Hex | null; tx: Hex; block: number; time: number | null };
export type ReleaseView = {
  index: number;
  version: string;
  versionPacked: string;
  digest: Hex;
  keyIndex: number;
  signature: Hex;
  tx: Hex;
  block: number;
  time: number | null;
  yanked: { reason: string; tx: Hex; block: number; time: number | null } | null;
};
export type PackageView = {
  name: string;
  nameHash: Hex;
  controller: Hex;
  pendingController: Hex | null;
  registeredTx: Hex;
  registeredBlock: number;
  registeredTime: number | null;
  keys: KeyView[];
  releases: ReleaseView[];
  handovers: { from: Hex; to: Hex; tx: Hex; block: number; done: boolean }[];
};
export type RegistryIndex = {
  registry: Hex;
  fromBlock: number;
  toBlock: number;
  packages: PackageView[];
  txs: { hash: Hex; block: number; kind: string; name: string }[];
};

type RawLog = { address: string; topics: Hex[]; data: Hex; blockNumber: Hex; transactionHash: Hex; logIndex: Hex };

const hexBlock = (n: number) => `0x${n.toString(16)}`;

/** eth_getLogs over [from, to], halving the range when the node refuses it or the answer is too large. */
export async function getLogsSplit(rpc: Rpc, filter: { address: string; topics?: (Hex | null)[] }, from: number, to: number, depth = 0): Promise<RawLog[]> {
  if (to < from) return [];
  try {
    const r = (await rpc("eth_getLogs", [{ ...filter, fromBlock: hexBlock(from), toBlock: hexBlock(to) }])) as RawLog[];
    if (!Array.isArray(r)) throw new Error("eth_getLogs answered without a list");
    return r;
  } catch (e) {
    if (depth >= 18 || to === from) throw e;
    const mid = Math.floor((from + to) / 2);
    const a = await getLogsSplit(rpc, filter, from, mid, depth + 1);
    const b = await getLogsSplit(rpc, filter, mid + 1, to, depth + 1);
    return [...a, ...b];
  }
}

function decode(log: RawLog) {
  try {
    return decodeEventLog({ abi: REGISTRY_ABI, data: log.data, topics: log.topics as [Hex, ...Hex[]] });
  } catch {
    return null;
  }
}

/** Builds the index from logs (already in chain order). Exposed for tests. */
export function buildIndex(registry: Hex, logs: RawLog[], fromBlock: number, toBlock: number, times: Map<number, number> = new Map()): RegistryIndex {
  const byHash = new Map<string, PackageView>();
  const txs: RegistryIndex["txs"] = [];
  const t = (b: number) => times.get(b) ?? null;
  const sorted = [...logs].sort((x, y) => Number(BigInt(x.blockNumber) - BigInt(y.blockNumber)) || Number(BigInt(x.logIndex) - BigInt(y.logIndex)));
  for (const log of sorted) {
    if (log.address.toLowerCase() !== registry.toLowerCase()) continue;
    const ev = decode(log);
    if (!ev) continue;
    const block = Number(BigInt(log.blockNumber));
    const a = ev.args as Record<string, unknown>;
    const nh = String(a.nameHash).toLowerCase();
    const p = byHash.get(nh);
    switch (ev.eventName) {
      case "PackageRegistered": {
        const name = String(a.name);
        const pk = a.publicKey as Hex;
        byHash.set(nh, {
          name,
          nameHash: a.nameHash as Hex,
          controller: a.controller as Hex,
          pendingController: null,
          registeredTx: log.transactionHash,
          registeredBlock: block,
          registeredTime: t(block),
          keys: [{ index: 0, keyHash: a.keyHash as Hex, publicKey: pk, endorsement: null, tx: log.transactionHash, block, time: t(block) }],
          releases: [],
          handovers: [],
        });
        txs.push({ hash: log.transactionHash, block, kind: "registerPackage", name });
        break;
      }
      case "KeyRotated":
        if (!p) break;
        p.keys.push({
          index: Number(a.keyIndex),
          keyHash: a.keyHash as Hex,
          publicKey: a.publicKey as Hex,
          endorsement: (a.endorsement as Hex) === "0x" ? null : (a.endorsement as Hex),
          tx: log.transactionHash,
          block,
          time: t(block),
        });
        txs.push({ hash: log.transactionHash, block, kind: "rotateKey", name: p.name });
        break;
      case "ReleasePublished":
        if (!p) break;
        p.releases.push({
          index: Number(a.releaseIndex),
          version: String(a.versionText),
          versionPacked: String(a.version),
          digest: a.digest as Hex,
          keyIndex: Number(a.keyIndex),
          signature: a.signature as Hex,
          tx: log.transactionHash,
          block,
          time: t(block),
          yanked: null,
        });
        txs.push({ hash: log.transactionHash, block, kind: "publish", name: p.name });
        break;
      case "ReleaseYanked": {
        if (!p) break;
        const r = p.releases.find((x) => x.index === Number(a.releaseIndex));
        if (r) r.yanked = { reason: String(a.reason), tx: log.transactionHash, block, time: t(block) };
        txs.push({ hash: log.transactionHash, block, kind: "yank", name: p.name });
        break;
      }
      case "ControlTransferStarted":
        if (!p) break;
        p.pendingController = (a.to as Hex) === "0x0000000000000000000000000000000000000000" ? null : (a.to as Hex);
        p.handovers.push({ from: a.from as Hex, to: a.to as Hex, tx: log.transactionHash, block, done: false });
        txs.push({ hash: log.transactionHash, block, kind: "transferPackage", name: p.name });
        break;
      case "ControlTransferred":
        if (!p) break;
        p.controller = a.to as Hex;
        p.pendingController = null;
        p.handovers.push({ from: a.from as Hex, to: a.to as Hex, tx: log.transactionHash, block, done: true });
        txs.push({ hash: log.transactionHash, block, kind: "acceptPackage", name: p.name });
        break;
    }
  }
  return { registry, fromBlock, toBlock, packages: [...byHash.values()], txs };
}

/** Reads the whole registry: logs from the deployment block to the head, then the time of every block that holds one. */
export async function readRegistry(rpc: Rpc, registry: Hex, fromBlock: number): Promise<RegistryIndex> {
  const head = Number(BigInt((await rpc("eth_blockNumber", [])) as string));
  const logs = await getLogsSplit(rpc, { address: registry }, fromBlock, head);
  const blocks = [...new Set(logs.map((l) => Number(BigInt(l.blockNumber))))].slice(-400);
  const times = new Map<number, number>();
  for (let i = 0; i < blocks.length; i += 20) {
    const part = blocks.slice(i, i + 20);
    const got = await Promise.all(part.map((b) => rpc("eth_getBlockByNumber", [hexBlock(b), false]).catch(() => null)));
    got.forEach((g, k) => {
      const ts = (g as { timestamp?: string } | null)?.timestamp;
      if (ts) times.set(part[k], Number(BigInt(ts)));
    });
  }
  return buildIndex(registry, logs, fromBlock, head, times);
}

/** Releases whose sha256 equals `digest` (topic 2 of ReleasePublished), optionally only in one package (topic 1 = nameHash). */
export async function findReleaseLogs(rpc: Rpc, registry: Hex, fromBlock: number, digest: Hex, nameHash: Hex | null = null): Promise<RawLog[]> {
  const topics = encodeEventTopics({ abi: REGISTRY_ABI, eventName: "ReleasePublished", args: nameHash ? { nameHash, digest } : { digest } }) as (Hex | null)[];
  const head = Number(BigInt((await rpc("eth_blockNumber", [])) as string));
  return getLogsSplit(rpc, { address: registry, topics }, fromBlock, head);
}

export const nameHashOf = (name: string) => keccak256(toHex(name));
export { versionText };
