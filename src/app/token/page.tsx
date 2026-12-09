import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { CaBox } from "@/components/site/CaCopy";
import { BRAND, CHAIN, LAUNCHPAD, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { TILE_SRC } from "@/config/brandAssets";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol} token | ${BRAND.name}`,
  description: `${BRAND.symbol}, the ${BRAND.name} token on ${CHAIN.name}. Publishing and verifying never need it; its token features are a Concept.`,
});

export default function TokenPage() {
  const chart = chartUrl(BRAND.ca);
  const launchpad = buyUrl();
  return (
    <>
      <PageHead kicker="Token" title={`${BRAND.symbol}, the ${BRAND.name} token.`}>
        <p className="lead">
          {BRAND.oneLine}. Registering a package, publishing, yanking and verifying all work without {BRAND.symbol}; gas is paid in {CHAIN.nativeSymbol}.
        </p>
      </PageHead>
      <div className="wrap sec-tight" style={{ display: "grid", gap: 28, gridTemplateColumns: "minmax(0, 1fr)" }}>
        <div className="split" style={{ alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={TILE_SRC} alt={`${BRAND.name} mark`} width={120} height={120} style={{ borderRadius: 26 }} />
          <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
            <CaBox testid="token-ca" />
            <p className="small muted">
              {TOKEN.isLive
                ? `This is the only address of ${BRAND.symbol} on ${CHAIN.name} (name in the contract: "${BRAND.onChainTokenName}"). Any other contract using the name is not ours. We never DM first.`
                : `The token has not launched: the address above says TBA until the owner publishes it here. Any ${BRAND.symbol} contract you see before that is not ours.`}
            </p>
            {BRAND.hasX ? (
              <p className="small muted" data-testid="token-x">
                Official X account:{" "}
                <a href={BRAND.x} target="_blank" rel="noreferrer">
                  {BRAND.xHandle}
                </a>
                . The address is only ever announced there and on this page.
              </p>
            ) : null}
            {TOKEN.isLive ? (
              <div className="btn-row">
                <a className="btn" href={TOKEN.explorerUrl ?? "#"} target="_blank" rel="noreferrer">
                  View on the explorer
                </a>
                {launchpad ? (
                  <a className="btn" href={launchpad} target="_blank" rel="noreferrer">
                    Open on {LAUNCHPAD.name}
                  </a>
                ) : null}
                {chart ? (
                  <a className="btn" href={chart} target="_blank" rel="noreferrer">
                    Chart on DEXTools
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <section className="panel" style={{ whiteSpace: "normal" }}>
          <p className="panel-title">
            Token features <span className="tag warn">Concept</span>
          </p>
          <p className="small muted" style={{ marginTop: 6 }}>
            Not built and not live. These are directions for the planned stages on the <Link href="/roadmap">roadmap</Link>, written down so nobody mistakes them for
            something that exists.
          </p>
          <ul className="steps" style={{ marginTop: 12 }}>
            <li>
              <span className="m faint">○</span>
              <span>Verified namespace: tying a package name to a domain through a DNS TXT record, with the registration fee paid in {BRAND.symbol}.</span>
            </li>
            <li>
              <span className="m faint">○</span>
              <span>CI webhook: a hosted check that verifies every dependency download in a build against the registry, paid in {BRAND.symbol}.</span>
            </li>
          </ul>
        </section>

        <p className="hint">
          {BRAND.symbol} is not an investment and carries no promise of value, return or future features. Not financial advice.
        </p>
      </div>
    </>
  );
}
