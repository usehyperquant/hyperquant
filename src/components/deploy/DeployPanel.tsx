"use client";

import { useState } from "react";
import { CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { CONTRACTS, registryLive } from "@/config/contracts";
import artifacts from "@/lib/contracts/artifacts.json";
import { explain, waitForReceipt } from "@/lib/client";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

const ART = (artifacts as { contracts: Record<string, { creation: string; sha256: string }> }).contracts.HyptReleaseRegistry;

/*
 * Sends the creation transaction of HyptReleaseRegistry from the connected wallet (no constructor arguments, no owner). Gas and
 * EIP-1559 fees are estimated and the HYPE balance checked by the wallet provider before the prompt opens. After the receipt it
 * prints the three values to paste into src/config/contracts.ts and the verify command.
 */
export function DeployPanel() {
  const w = useWallet();
  const { open } = useWalletModal();
  const [state, setState] = useState<{ kind: "idle" | "signing" | "pending" | "done" | "error"; hash?: string; address?: string; block?: number; message?: string }>({ kind: "idle" });

  const deploy = async () => {
    if (!w.address) return open();
    setState({ kind: "signing" });
    try {
      const hash = await w.sendTransaction({ data: ART.creation });
      setState({ kind: "pending", hash });
      const r = await waitForReceipt(hash, 180_000);
      if (!r.ok || !r.contractAddress) throw new Error("The creation transaction reverted.");
      setState({ kind: "done", hash, address: r.contractAddress, block: r.blockNumber });
    } catch (e) {
      setState({ kind: "error", message: explain(e) });
    }
  };

  return (
    <div style={{ display: "grid", gap: 20 }} data-testid="deploy-panel">
      <section className="panel">
        <dl className="kv">
          <dt>Chain</dt>
          <dd>
            {CHAIN.name} ({CHAIN.id})
          </dd>
          <dt>Creation code</dt>
          <dd>{(ART.creation.length - 2) / 2} bytes</dd>
          <dt>sha256</dt>
          <dd className="mono" style={{ wordBreak: "break-all" }}>{ART.sha256}</dd>
          <dt>Constructor</dt>
          <dd>none (no owner, no admin)</dd>
          <dt>Configured now</dt>
          <dd>{registryLive() ? CONTRACTS.registry : "TBA"}</dd>
          <dt>Wallet</dt>
          <dd>{w.address ? `${w.address} · ${w.onChain ? CHAIN.name : "wrong network"}` : "not connected"}</dd>
        </dl>
        <button type="button" className="btn btn-solid" style={{ marginTop: 16 }} onClick={deploy} disabled={state.kind === "signing" || state.kind === "pending" || (!!w.address && !w.onChain)} data-testid="deploy-send">
          {w.address ? "Deploy HyptReleaseRegistry" : "Connect the deployer wallet"}
        </button>
        {w.address && !w.onChain ? <p className="hint warn">Switch the wallet to {CHAIN.name} first (menu in the header).</p> : null}
        {state.kind === "signing" ? <p className="hint">Confirm in the wallet…</p> : null}
        {state.kind === "pending" && state.hash ? (
          <p className="hint">
            Sent:{" "}
            <a href={explorerTx(state.hash)} target="_blank" rel="noreferrer">
              {state.hash}
            </a>
          </p>
        ) : null}
        {state.kind === "error" ? <p className="hint bad">{state.message}</p> : null}
      </section>
      {state.kind === "done" ? (
        <section className="panel" data-testid="deploy-done">
          <h2 className="h3">Deployed</h2>
          <p className="hint">
            <a href={explorerAddress(state.address!)} target="_blank" rel="noreferrer">
              {state.address}
            </a>{" "}
            at block {state.block}
          </p>
          <p className="hint">1. Put these values in src/config/deployment.json (then npm run cli:release builds the CLI with this address):</p>
          <pre className="code">{`"registry": "${state.address}",\n"block": ${state.block},\n"tx": "${state.hash}"`}</pre>
          <p className="hint">2. Check the bytecode against this build:</p>
          <pre className="code">{`npm run verify-deployment -- --index ${state.address} --index-tx ${state.hash}`}</pre>
          <p className="hint">3. Publish the source: {`node ../referensi/tools/sourcify-verify.mjs --address ${state.address} --tx ${state.hash}`}, then the explorer kit in referensi/explorer.</p>
        </section>
      ) : null}
    </div>
  );
}
