import { CHAIN } from "@/config/brand";
import type { Rpc } from "@/lib/hypt/registry";

/*
 * Direct JSON-RPC from the browser to Elysium, used by the verify page. The public RPC answers CORS from any origin, so the
 * verdict depends only on the chain and on code running in the visitor's browser: this site's server is not asked. When a
 * private endpoint is configured it is tried first, then the public one. A local test chain gets no mainnet fallback.
 */
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(CHAIN.rpc);
export const VERIFY_ENDPOINTS = (LOCAL ? [CHAIN.rpc] : [CHAIN.rpc, CHAIN.publicRpc]).filter((u, i, all) => all.indexOf(u) === i);

let id = 0;
export const browserRpc: Rpc = async (method, params) => {
  let last: unknown = null;
  for (const url of VERIFY_ENDPOINTS) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }), cache: "no-store" });
      const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
      if (body.error) throw new Error(body.error.message ?? "RPC error");
      return body.result;
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("The chain could not be reached.");
};
