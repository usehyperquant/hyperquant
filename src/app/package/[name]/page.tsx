import Link from "next/link";
import { notFound } from "next/navigation";
import type { Hex } from "viem";
import { PageHead } from "@/components/site/PageHead";
import { NotDeployed, ReadNote, Unreachable } from "@/components/registry/States";
import { CopyChip } from "@/components/site/CaCopy";
import { BRAND, CHAIN, shortAddress } from "@/config/brand";
import { CLI_PACKAGE, CONTRACTS } from "@/config/contracts";
import { validName } from "@/lib/hypt/message";
import { safeText } from "@/lib/hypt/text";
import { checkKeyChain, checkRelease } from "@/lib/hypt/verify";
import { getIndex } from "@/lib/server/registry";
import { dateText } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ name: string }> };

export async function generateMetadata({ params }: P) {
  const { name } = await params;
  if (!validName(name)) return {};
  return pageMeta({ path: `/package/${name}`, title: `${name} releases | ${BRAND.name}`, description: `Releases, keys and yanks of the ${name} package in HyptReleaseRegistry on ${CHAIN.name}.` });
}

const KIND: Record<string, string> = { first: "first key", endorsed: "endorsed by the previous key", unendorsed: "NOT endorsed", "endorsement-invalid": "endorsement does not verify" };

export default async function PackagePage({ params }: P) {
  const { name } = await params;
  if (!validName(name)) notFound();
  const state = await getIndex();
  const pkg = state.status === "ok" ? state.index.packages.find((p) => p.name === name) : undefined;
  const tx = (h: string) => `${CHAIN.explorer}/tx/${h}`;

  return (
    <>
      <PageHead kicker={`Package · ${name}`} title={name === CLI_PACKAGE ? "hypt, the CLI this site publishes." : `${name}`}>
        <div className="btn-row">
          <Link href={`/package/${name}/verify`} className="btn btn-light">
            Verify a {name} download
          </Link>
          <Link href={`/publish?package=${name}`} className="btn">
            Maintainer actions
          </Link>
        </div>
      </PageHead>
      <div className="wrap sec-tight" style={{ display: "grid", gap: 28, gridTemplateColumns: "minmax(0, 1fr)" }}>
        {state.status === "not-deployed" ? (
          <NotDeployed />
        ) : state.status === "unreachable" ? (
          <Unreachable error={state.error} />
        ) : !pkg ? (
          <div className="callout info" data-testid="no-package">
            No package named <span className="mono">{name}</span> is registered. Anyone could register it; check who controls a name before trusting it.
          </div>
        ) : (
          <>
            <dl className="kv" data-testid="package-facts">
              <dt>Controller</dt>
              <dd>
                <a href={`${CHAIN.explorer}/address/${pkg.controller}`} target="_blank" rel="noreferrer" className="mono">
                  {pkg.controller}
                </a>
              </dd>
              {pkg.pendingController ? (
                <>
                  <dt>Handover pending to</dt>
                  <dd className="mono">{pkg.pendingController}</dd>
                </>
              ) : null}
              <dt>Current key</dt>
              <dd>
                #{pkg.keys.length - 1} · <CopyChip value={pkg.keys[pkg.keys.length - 1].keyHash} head={10} tail={8} /> (keccak256 of the SLH-DSA public key)
              </dd>
              <dt>Registered</dt>
              <dd>
                {dateText(pkg.registeredTime)} ·{" "}
                <a href={tx(pkg.registeredTx)} target="_blank" rel="noreferrer" className="mono">
                  {shortAddress(pkg.registeredTx, 8, 6)}
                </a>
              </dd>
              <dt>Name hash</dt>
              <dd className="mono">{pkg.nameHash}</dd>
            </dl>

            <section>
              <h2 className="h3">Releases</h2>
              {pkg.releases.length === 0 ? (
                <p className="muted" style={{ marginTop: 10 }}>
                  Registered, but nothing published yet.
                </p>
              ) : (
                <div className="tbl-wrap" style={{ marginTop: 12 }}>
                  <table className="tbl" data-testid="releases">
                    <thead>
                      <tr>
                        <th>Version</th>
                        <th>Status</th>
                        <th>sha256</th>
                        <th>Key</th>
                        <th>Published</th>
                        <th>Transaction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...pkg.releases].reverse().map((r) => {
                        const m = checkRelease(pkg, r, CHAIN.id, CONTRACTS.registry as Hex);
                        return (
                          <tr key={r.index} className={r.yanked ? "yanked" : undefined} data-testid={`release-${r.version}`}>
                            <td className="mono">{safeText(r.version, 32)}</td>
                            <td>
                              {r.yanked ? (
                                <span className="tag no" title={safeText(r.yanked.reason, 280)}>
                                  yanked
                                </span>
                              ) : m.verdict === "verified" ? (
                                <span className="tag ok">signature valid</span>
                              ) : m.verdict === "unendorsed-key" ? (
                                <span className="tag warn">unendorsed key</span>
                              ) : (
                                <span className="tag no">bad signature</span>
                              )}
                              {r.yanked ? (
                                <div className="small muted" style={{ marginTop: 4 }}>
                                  &ldquo;{safeText(r.yanked.reason, 280)}&rdquo; ·{" "}
                                  <a href={tx(r.yanked.tx)} target="_blank" rel="noreferrer">
                                    yank tx
                                  </a>
                                </div>
                              ) : null}
                            </td>
                            <td>
                              <CopyChip value={r.digest} head={10} tail={6} />
                            </td>
                            <td className="mono">#{r.keyIndex}</td>
                            <td className="mono small">{dateText(r.time)}</td>
                            <td className="mono">
                              <a href={tx(r.tx)} target="_blank" rel="noreferrer">
                                {shortAddress(r.tx, 8, 6)}
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="hint" style={{ marginTop: 10 }}>
                &ldquo;Signature valid&rdquo; is checked on this site&apos;s server while rendering; to check a file you hold, use the verify button, which runs in your browser.
              </p>
            </section>

            <section>
              <h2 className="h3">Signing keys</h2>
              <ul className="steps" data-testid="keys">
                {checkKeyChain(pkg, CHAIN.id, CONTRACTS.registry as Hex).map((k) => (
                  <li key={k.index}>
                    <span className="m">#{k.index}</span>
                    <span>
                      <span className="mono">{shortAddress(k.keyHash, 10, 8)}</span> ·{" "}
                      <span className={k.kind === "first" || k.kind === "endorsed" ? "good" : "warn"}>{KIND[k.kind]}</span> ·{" "}
                      <a href={tx(pkg.keys[k.index].tx)} target="_blank" rel="noreferrer">
                        tx
                      </a>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
        {state.status === "ok" ? <ReadNote readAt={state.readAt} toBlock={state.index.toBlock} /> : null}
      </div>
    </>
  );
}
