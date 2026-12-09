import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { NotDeployed, Unreachable } from "@/components/registry/States";
import { CopyChip } from "@/components/site/CaCopy";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CLI_PACKAGE, cliTarballPath } from "@/config/contracts";
import { getIndex } from "@/lib/server/registry";
import { safeText } from "@/lib/hypt/text";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/cli",
  title: `hypt CLI | ${BRAND.name}`,
  description: `hypt: make SLH-DSA keys, sign releases, prepare registry calls and verify downloads against ${CHAIN.name} from a terminal. One file, no runtime dependencies.`,
});

const HELP = `hypt keygen [--out hypt-key.json] [--label text]        new key pair, secret key encrypted with your passphrase
hypt pubkey <keyfile>                                   public key and the keyHash the registry stores
hypt sign <file> --key <keyfile> --package <name> --version <x.y.z> [--out release.json]
hypt endorse --key <old-keyfile> --new-key <new-keyfile> --package <name> --from-index <n>
hypt calldata register --package <name> --key <keyfile>  to + data for any wallet; hypt never holds an EVM key
hypt calldata publish <release.json>
hypt calldata yank --package <name> --version <x.y.z> --reason <text>
hypt calldata rotate <rotation.json>
hypt verify <file> --package <name>                     check a download against the package you expect
hypt selftest                                           sign + verify + one-byte tamper check on this machine`;

export default async function CliPage() {
  const state = await getIndex();
  const pkg = state.status === "ok" ? state.index.packages.find((p) => p.name === CLI_PACKAGE) : undefined;
  const releases = pkg?.releases.filter((r) => !r.yanked) ?? [];
  const latest = releases[releases.length - 1];
  return (
    <>
      <PageHead kicker="CLI" title="hypt, from a terminal.">
        <p className="lead">
          One JavaScript file for Node 20+, with SLH-DSA from @noble/post-quantum bundled in. It never holds a wallet key: it signs with your SLH-DSA key and prints the call
          for your wallet to send. Its own releases are published in the registry as the package <span className="mono">{CLI_PACKAGE}</span>.
        </p>
      </PageHead>
      <div className="wrap sec-tight" style={{ display: "grid", gap: 28, gridTemplateColumns: "minmax(0, 1fr)" }}>
        {state.status === "not-deployed" ? (
          <NotDeployed />
        ) : state.status === "unreachable" ? (
          <Unreachable error={state.error} />
        ) : latest ? (
          <div className="panel" style={{ whiteSpace: "normal" }} data-testid="cli-download">
            <p className="panel-title">Download hypt {safeText(latest.version, 32)}</p>
            <dl className="kv" style={{ marginTop: 10 }}>
              <dt>File</dt>
              <dd>
                <a href={cliTarballPath(latest.version)} download>
                  hypt-cli-{safeText(latest.version, 32)}.tgz
                </a>
              </dd>
              <dt>sha256 on chain</dt>
              <dd>
                <CopyChip value={latest.digest} head={14} tail={10} />
              </dd>
              <dt>Published</dt>
              <dd>
                <a href={`${CHAIN.explorer}/tx/${latest.tx}`} target="_blank" rel="noreferrer">
                  block {latest.block.toLocaleString("en-US")}
                </a>
              </dd>
            </dl>
            <p className="hint" style={{ marginTop: 10 }}>
              Check it before installing: <Link href={`/package/${CLI_PACKAGE}/verify`}>verify in the browser</Link>, or compare <span className="mono">shasum -a 256</span> with the
              value above.
            </p>
          </div>
        ) : (
          <div className="callout info" data-testid="cli-none">
            <strong>No release published yet.</strong> The hypt CLI has not been published on chain, so there is no download here: a file that the registry cannot vouch for is
            exactly what this site tells you not to run.
          </div>
        )}
        <section>
          <h2 className="h3">Install and run</h2>
          <pre className="term" style={{ marginTop: 12 }}>
            {`npm install -g ./hypt-cli-<version>.tgz
hypt selftest
hypt verify ./download.tgz --package ${CLI_PACKAGE}`}
          </pre>
        </section>
        {hasGithub ? (
          <section data-testid="cli-source">
            <h2 className="h3">Source</h2>
            <p className="small muted" style={{ marginTop: 8 }}>
              The CLI is the single file <span className="mono">cli/hypt.mjs</span> in the public repository{" "}
              <a href={BRAND.github} target="_blank" rel="noreferrer">
                {BRAND.github.replace("https://", "")}
              </a>
              , next to the contract, the site and the tests. Read it before you run it.
            </p>
          </section>
        ) : null}
        <section>
          <h2 className="h3">Commands</h2>
          <pre className="term" style={{ marginTop: 12 }}>
            {HELP}
          </pre>
        </section>
        <section>
          <h2 className="h3">Exit codes of hypt verify</h2>
          <div className="tbl-wrap" style={{ marginTop: 12 }}>
            <table className="tbl">
              <tbody>
                <tr>
                  <td className="mono">0</td>
                  <td>Verified: the file is a release of the package you named with --package, the signature holds and the key chain is endorsed.</td>
                </tr>
                <tr>
                  <td className="mono">1</td>
                  <td>Not OK: not found, yanked, bad signature or an unendorsed key.</td>
                </tr>
                <tr>
                  <td className="mono">2</td>
                  <td>Usage or input/output error.</td>
                </tr>
                <tr>
                  <td className="mono">3</td>
                  <td>Match, but no --package was given: the matching packages and their controllers are printed. Never treated as a pass.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="hint" style={{ marginTop: 10 }}>
            Every string read from the chain is printed with control characters replaced, so a package name or yank reason cannot move your terminal&apos;s cursor or colours.
          </p>
        </section>
      </div>
    </>
  );
}
