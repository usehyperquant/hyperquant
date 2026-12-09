import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { CONTRACTS, CONTRACT_NAME, CLI_PACKAGE, registryLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { getIndex, totals } from "@/lib/server/registry";
import { rpc, rpcBatch } from "@/lib/feeds/rpc";
import { ok } from "@/lib/server/respond";
import ARTIFACTS from "@/lib/contracts/artifacts.json";
import { creationSha256 } from "@/lib/creationHash";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/proof: what anyone can check about this deployment in one request: chain id answered by the RPC, latest block,
 * the registry address with whether code is there, counts of packages / releases / yanks / key rotations from its event log,
 * the releases of the hypt CLI package, the sha256 of the build's creation code (compare with `npm run verify-deployment`),
 * the token address, the commit and the source. Memoised 15 s, single flight.
 */
const CREATION_SHA256 = creationSha256((ARTIFACTS as { contracts: { HyptReleaseRegistry: { creation: string } } }).contracts.HyptReleaseRegistry.creation);

let memo: { at: number; value: unknown } | null = null;
let inflight: Promise<unknown> | null = null;

async function build() {
  let chainId: number | null = null;
  let latest: number | null = null;
  let code: boolean | null = null;
  try {
    const r = await rpcBatch<string>([
      { method: "eth_chainId", params: [] },
      { method: "eth_blockNumber", params: [] },
      { method: "eth_getCode", params: [registryLive() ? CONTRACTS.registry : "0x0000000000000000000000000000000000000000", "latest"] },
    ]);
    chainId = typeof r[0] === "string" ? Number(BigInt(r[0])) : null;
    latest = typeof r[1] === "string" ? Number(BigInt(r[1])) : null;
    code = registryLive() ? typeof r[2] === "string" && r[2].length > 2 : null;
  } catch {
    // reported as null below
  }
  if (latest === null) {
    try {
      const b = await rpc<string>("eth_blockNumber", []);
      latest = typeof b === "string" ? Number(BigInt(b)) : null;
    } catch {
      // stays null
    }
  }
  const state = await getIndex();
  const index = state.status === "ok" ? state.index : null;
  const cli = index?.packages.find((p) => p.name === CLI_PACKAGE) ?? null;
  return {
    site: BRAND.url,
    product: BRAND.oneLine,
    chain: { name: CHAIN.name, expectedChainId: CHAIN.id, chainIdFromRpc: chainId, latestBlock: latest, explorer: CHAIN.explorer },
    contracts: {
      [CONTRACT_NAME]: registryLive()
        ? { address: CONTRACTS.registry, deployBlock: CONTRACTS.block, deployTx: CONTRACTS.tx || null, hasCode: code, events: `${CHAIN.explorer}/address/${CONTRACTS.registry}?tab=logs`, source: `https://repo.sourcify.dev/${CHAIN.id}/${CONTRACTS.registry}` }
        : { address: null, status: "not deployed yet" },
    },
    registry: index ? totals(index) : { status: state.status },
    cliReleases: cli ? cli.releases.map((r) => ({ version: r.version, sha256: r.digest, keyIndex: r.keyIndex, tx: r.tx, yanked: r.yanked ? { reason: r.yanked.reason, tx: r.yanked.tx } : null })) : [],
    verification: "SLH-DSA-SHA2-128s (FIPS 205) signatures are verified in the browser (/verify) and in the hypt CLI, not in the contract.",
    build: { creationSha256: CREATION_SHA256, compiler: "solc 0.8.28, via-ir, 200 runs, evm paris" },
    token: { symbol: BRAND.symbol, address: TOKEN.isLive ? BRAND.ca : null, status: TOKEN.isLive ? "live" : "not published" },
    source: { repository: hasGithub ? BRAND.github : null },
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_COMMIT ?? null,
    readAt: Date.now(),
  };
}

export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 600))) return tooMany();
  if (!memo || Date.now() - memo.at > 15_000) {
    inflight ??= build()
      .then((value) => {
        memo = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        inflight = null;
      });
    await inflight;
  }
  return ok(memo!.value, 10);
}
