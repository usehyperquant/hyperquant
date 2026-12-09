import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { NotDeployed, Unreachable, ReadNote } from "@/components/registry/States";
import { BRAND, CHAIN, shortAddress } from "@/config/brand";
import { getIndex } from "@/lib/server/registry";
import { safeText } from "@/lib/hypt/text";
import { dateText } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/packages",
  title: `Packages | ${BRAND.name}`,
  description: `Every package registered in HyptReleaseRegistry on ${CHAIN.name}, read from its event log: controller, key, versions and yanks.`,
});

export default async function PackagesPage() {
  const state = await getIndex();
  return (
    <>
      <PageHead kicker="Registry" title="Packages on chain.">
        <p className="lead">Read from HyptReleaseRegistry&apos;s event log on {CHAIN.name}. Anyone can register a name; a package is only as trustworthy as the account that controls it.</p>
      </PageHead>
      <div className="wrap sec-tight">
        {state.status === "not-deployed" ? (
          <NotDeployed />
        ) : state.status === "unreachable" ? (
          <Unreachable error={state.error} />
        ) : state.index.packages.length === 0 ? (
          <div className="callout info" data-testid="no-packages">
            No package has been registered yet. The first one will be <span className="mono">hypt</span>, the CLI this site publishes.
          </div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl" data-testid="packages">
              <thead>
                <tr>
                  <th>Package</th>
                  <th>Latest</th>
                  <th className="r">Releases</th>
                  <th className="r">Yanked</th>
                  <th className="r">Keys</th>
                  <th>Controller</th>
                  <th>Registered</th>
                </tr>
              </thead>
              <tbody>
                {state.index.packages.map((p) => {
                  const latest = p.releases[p.releases.length - 1];
                  return (
                    <tr key={p.nameHash}>
                      <td>
                        <Link href={`/package/${p.name}`}>{safeText(p.name, 40)}</Link>
                      </td>
                      <td className="mono">
                        {latest ? safeText(latest.version, 32) : "—"} {latest?.yanked ? <span className="tag no">yanked</span> : null}
                      </td>
                      <td className="r num">{p.releases.length}</td>
                      <td className="r num">{p.releases.filter((r) => r.yanked).length}</td>
                      <td className="r num">{p.keys.length}</td>
                      <td className="mono">
                        <a href={`${CHAIN.explorer}/address/${p.controller}`} target="_blank" rel="noreferrer">
                          {shortAddress(p.controller, 6, 4)}
                        </a>
                      </td>
                      <td className="mono small">{dateText(p.registeredTime)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {state.status === "ok" ? <ReadNote readAt={state.readAt} toBlock={state.index.toBlock} /> : null}
      </div>
    </>
  );
}
