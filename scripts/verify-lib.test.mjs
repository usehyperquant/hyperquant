import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expectedRuntime, verifyDeployment, PARSE_CALL, PARSE_EXPECTED } from "./verify-lib.mjs";

const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const INDEX = A(0x1d3);
const TX1 = `0x${"ab".repeat(32)}`;
const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const P = ART.HyptReleaseRegistry;
const W = (n) => `0x${n.toString(16).padStart(64, "0")}`;

function chain(over = {}) {
  const codes = { [INDEX]: expectedRuntime(ART), ...over.codes };
  const txs = { [TX1]: { input: over.input ?? P.creation, to: over.to ?? null, created: over.created ?? INDEX, status: over.status ?? "0x1" } };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1863d";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_call") return params[0].data === PARSE_CALL ? (over.quote ?? PARSE_EXPECTED) : W(3);
    if (method === "eth_getTransactionByHash") return txs[params[0]] ? { input: txs[params[0]].input, to: txs[params[0]].to } : null;
    if (method === "eth_getTransactionReceipt") return txs[params[0]] ? { status: txs[params[0]].status, contractAddress: txs[params[0]].created } : null;
    throw new Error(method);
  };
}
const run = (over = {}, args = {}) => verifyDeployment({ index: INDEX, indexTx: TX1, rpc: chain(over), ART, ...args });

test("HyptReleaseRegistry has no immutables (runtime must match byte for byte)", () => {
  assert.equal(P.immutables.length, 0);
});

test("the parseVersion call in verify-lib is the one in the ABI", async () => {
  const { encodeFunctionData } = await import("viem");
  assert.equal(PARSE_CALL, encodeFunctionData({ abi: P.abi, functionName: "parseVersion", args: ["1.2.3"] }));
  assert.equal(encodeFunctionData({ abi: P.abi, functionName: "packageCount" }), "0xee0ebe0c");
});

test("a faithful deployment matches", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
  assert.equal(r.lines.filter((l) => l.startsWith("OK")).length, 4);
});

test("wrong chain, wrong code, wrong parse answer, wrong tx or no tx fail", async () => {
  assert.equal((await run({ chainId: "0x1237" })).ok, false);
  assert.equal((await run({ codes: { [INDEX]: "0x6000" } })).ok, false);
  assert.equal((await run({ quote: W(1) })).ok, false);
  assert.equal((await run({ input: P.creation + "00" })).ok, false);
  assert.equal((await run({ created: A(9) })).ok, false);
  assert.equal((await run({ status: "0x0" })).ok, false);
  assert.equal((await run({ to: A(5) })).ok, false);
  assert.equal((await run({}, { indexTx: undefined })).ok, false);
});

test("an unreachable RPC fails, never passes", async () => {
  const r = await verifyDeployment({ index: INDEX, indexTx: TX1, rpc: async () => { throw new Error("down"); }, ART });
  assert.equal(r.ok, false);
});
