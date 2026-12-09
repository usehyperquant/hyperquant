import "server-only";
import type { Hex } from "viem";
import { CONTRACTS, registryLive } from "@/config/contracts";
import { rpc, rpcBatch } from "@/lib/feeds/rpc";
import { readRegistry, type RegistryIndex } from "@/lib/hypt/registry";

/*
 * The registry index for the list pages, /evidence and /api/proof, read from HyptReleaseRegistry's logs through the server's
 * RPC client. Memoised for 20 s with one scan in flight; a failed scan is never cached (the last good index is served and
 * the page says when it was read). The verify page does not use this: it reads the public RPC from the browser.
 */
export type IndexState = { status: "not-deployed" } | { status: "ok"; index: RegistryIndex; readAt: number } | { status: "unreachable"; error: string };

const TTL = 20_000;
let memo: { at: number; index: RegistryIndex } | null = null;
let inflight: Promise<RegistryIndex> | null = null;

export async function getIndex(): Promise<IndexState> {
  if (!registryLive()) return { status: "not-deployed" };
  if (!memo || Date.now() - memo.at > TTL) {
    inflight ??= readRegistry((m, p) => rpc(m, p), CONTRACTS.registry as Hex, CONTRACTS.block)
      .then((index) => {
        memo = { at: Date.now(), index };
        return index;
      })
      .finally(() => {
        inflight = null;
      });
    try {
      await inflight;
    } catch (e) {
      if (!memo) return { status: "unreachable", error: e instanceof Error ? e.message.slice(0, 200) : "read failed" };
    }
  }
  return { status: "ok", index: memo!.index, readAt: memo!.at };
}

/** Totals for /api/proof and the home page, straight from the index (every number is a count of chain events). */
export function totals(index: RegistryIndex) {
  const releases = index.packages.flatMap((p) => p.releases);
  return {
    packages: index.packages.length,
    releases: releases.length,
    yanked: releases.filter((r) => r.yanked).length,
    keyRotations: index.packages.reduce((n, p) => n + p.keys.length - 1, 0),
    handovers: index.packages.reduce((n, p) => n + p.handovers.filter((h) => h.done).length, 0),
    transactions: index.txs.length,
    scannedTo: index.toBlock,
  };
}

export type TxCost = { hash: string; kind: string; name: string; block: number; gasUsed: number | null; feeWei: string | null; ok: boolean | null; calldataBytes: number | null };

let costMemo: { key: string; at: number; value: TxCost[] } | null = null;

/**
 * Gas used and fee paid for every registry transaction, from the receipts (gasUsed × effectiveGasPrice) and the transaction
 * input size. Nothing here is estimated: a receipt that cannot be read shows as unknown. Memoised 60 s per set of hashes.
 */
export async function txCosts(index: RegistryIndex): Promise<TxCost[]> {
  const list = index.txs.slice(-200);
  const key = list.map((t) => t.hash).join(",");
  if (costMemo && costMemo.key === key && Date.now() - costMemo.at < 60_000) return costMemo.value;
  const out: TxCost[] = [];
  for (let i = 0; i < list.length; i += 20) {
    const chunk = list.slice(i, i + 20);
    const rc = await rpcBatch<{ gasUsed?: string; effectiveGasPrice?: string; status?: string }>(chunk.map((t) => ({ method: "eth_getTransactionReceipt", params: [t.hash] }))).catch(() => chunk.map(() => null));
    const tx = await rpcBatch<{ input?: string }>(chunk.map((t) => ({ method: "eth_getTransactionByHash", params: [t.hash] }))).catch(() => chunk.map(() => null));
    chunk.forEach((t, k) => {
      const r = rc[k];
      const gas = r?.gasUsed ? BigInt(r.gasUsed) : null;
      const price = r?.effectiveGasPrice ? BigInt(r.effectiveGasPrice) : null;
      const input = tx[k]?.input;
      out.push({
        hash: t.hash,
        kind: t.kind,
        name: t.name,
        block: t.block,
        gasUsed: gas === null ? null : Number(gas),
        feeWei: gas !== null && price !== null ? (gas * price).toString() : null,
        ok: r?.status ? r.status === "0x1" : null,
        calldataBytes: typeof input === "string" ? (input.length - 2) / 2 : null,
      });
    });
  }
  costMemo = { key, at: Date.now(), value: out };
  return out;
}

/** The deployment transaction's receipt, when the deployment is configured. */
export async function deployCost(): Promise<{ gasUsed: number; feeWei: string; block: number } | null> {
  if (!registryLive() || !/^0x[0-9a-fA-F]{64}$/.test(CONTRACTS.tx)) return null;
  try {
    const r = await rpc<{ gasUsed: string; effectiveGasPrice: string; blockNumber: string } | null>("eth_getTransactionReceipt", [CONTRACTS.tx]);
    if (!r) return null;
    return { gasUsed: Number(BigInt(r.gasUsed)), feeWei: (BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice)).toString(), block: Number(BigInt(r.blockNumber)) };
  } catch {
    return null;
  }
}
