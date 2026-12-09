import { formatEther } from "viem";
import { PageHead } from "@/components/site/PageHead";
import { KatRunner } from "@/components/evidence/KatRunner";
import { NotDeployed, ReadNote, Unreachable } from "@/components/registry/States";
import { BRAND, CHAIN, shortAddress } from "@/config/brand";
import { CONTRACTS, CONTRACT_NAME, registryLive } from "@/config/contracts";
import { deployCost, getIndex, totals, txCosts } from "@/lib/server/registry";
import { safeText } from "@/lib/hypt/text";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/evidence",
  title: `Evidence | ${BRAND.name}`,
  description: `Every HyptReleaseRegistry transaction on ${CHAIN.name} with the gas and fee read from its receipt, plus NIST vectors you can run in your browser.`,
});

const hype = (wei: string | null) => (wei === null ? "—" : `${Number(formatEther(BigInt(wei))).toPrecision(3)} ${CHAIN.nativeSymbol}`);

export default async function EvidencePage() {
  const state = await getIndex();
  const [costs, deploy] = state.status === "ok" ? await Promise.all([txCosts(state.index), deployCost()]) : [[], null];
  const t = state.status === "ok" ? totals(state.index) : null;
  return (
    <>
      <PageHead kicker="Evidence" title="What happened on chain, and what it cost.">
        <p className="lead">Every number on this page is read from {CHAIN.name} receipts when the page loads. Nothing is estimated or typed in.</p>
      </PageHead>
      <div className="wrap sec-tight" style={{ display: "grid", gap: 28, gridTemplateColumns: "minmax(0, 1fr)" }}>
        {!registryLive() ? (
          <NotDeployed />
        ) : (
          <dl className="kv" data-testid="deploy-facts">
            <dt>{CONTRACT_NAME}</dt>
            <dd>
              <a href={`${CHAIN.explorer}/address/${CONTRACTS.registry}`} target="_blank" rel="noreferrer" className="mono">
                {CONTRACTS.registry}
              </a>
            </dd>
            <dt>Deployment</dt>
            <dd>
              {deploy ? (
                <>
                  {deploy.gasUsed.toLocaleString("en-US")} gas · {hype(deploy.feeWei)} ·{" "}
                  <a href={`${CHAIN.explorer}/tx/${CONTRACTS.tx}`} target="_blank" rel="noreferrer" className="mono">
                    {shortAddress(CONTRACTS.tx, 8, 6)}
                  </a>
                </>
              ) : (
                "receipt not readable right now"
              )}
            </dd>
          </dl>
        )}
        {state.status === "unreachable" ? <Unreachable error={state.error} /> : null}
        {t ? (
          <div className="stats" data-testid="totals">
            {[
              ["Packages", t.packages],
              ["Releases", t.releases],
              ["Yanked", t.yanked],
              ["Key rotations", t.keyRotations],
              ["Transactions", t.transactions],
            ].map(([k, v]) => (
              <div className="stat" key={k as string}>
                <span className="k">{k}</span>
                <span className="v num">{v}</span>
              </div>
            ))}
          </div>
        ) : null}
        {state.status === "ok" ? (
          costs.length === 0 ? (
            <div className="callout info" data-testid="no-tx">
              No registry transaction yet. The first ones will be registering <span className="mono">hypt</span> and publishing its first version.
            </div>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl" data-testid="tx-costs">
                <thead>
                  <tr>
                    <th>Call</th>
                    <th>Package</th>
                    <th className="r">Calldata</th>
                    <th className="r">Gas used</th>
                    <th className="r">Fee</th>
                    <th>Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {[...costs].reverse().map((c) => (
                    <tr key={`${c.hash}-${c.kind}`}>
                      <td className="mono">{c.kind}</td>
                      <td>{safeText(c.name, 40)}</td>
                      <td className="r num">{c.calldataBytes === null ? "—" : `${c.calldataBytes.toLocaleString("en-US")} B`}</td>
                      <td className="r num">{c.gasUsed === null ? "—" : c.gasUsed.toLocaleString("en-US")}</td>
                      <td className="r num">{hype(c.feeWei)}</td>
                      <td className="mono">
                        <a href={`${CHAIN.explorer}/tx/${c.hash}`} target="_blank" rel="noreferrer">
                          {shortAddress(c.hash, 8, 6)}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
        {state.status === "ok" ? <ReadNote readAt={state.readAt} toBlock={state.index.toBlock} /> : null}
        <KatRunner />
      </div>
    </>
  );
}
