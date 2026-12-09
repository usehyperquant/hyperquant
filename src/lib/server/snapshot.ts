import "server-only";
import { CONTRACTS, registryLive } from "@/config/contracts";
import { rpcBatch } from "@/lib/feeds/rpc";

/*
 * Light live facts for every page, read from Elysium: head block and its time, gas price, and, once HyptReleaseRegistry is
 * deployed, whether it has code. Elysium has no Chainlink feed, so nothing here is priced in USD.
 */

export type ChainSnapshot = {
  block: number | null;
  time: number | null;
  gasPriceWei: string | null;
  registry: { address: string; hasCode: boolean } | null;
  readAt: number;
};

export async function readSnapshot(): Promise<ChainSnapshot> {
  const live = registryLive();
  const calls = [
    { method: "eth_getBlockByNumber", params: ["latest", false] },
    { method: "eth_gasPrice", params: [] },
    ...(live ? [{ method: "eth_getCode", params: [CONTRACTS.registry, "latest"] }] : []),
  ];
  const r = await rpcBatch<unknown>(calls).catch(() => calls.map(() => null));
  const blk = r[0] as { number?: string; timestamp?: string } | null;
  return {
    block: blk?.number ? Number(BigInt(blk.number)) : null,
    time: blk?.timestamp ? Number(BigInt(blk.timestamp)) : null,
    gasPriceWei: typeof r[1] === "string" ? BigInt(r[1]).toString() : null,
    registry: live ? { address: CONTRACTS.registry, hasCode: typeof r[2] === "string" && r[2].length > 2 } : null,
    readAt: Date.now(),
  };
}
