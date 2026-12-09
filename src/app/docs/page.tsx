import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, registryLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/docs",
  title: `How it works | ${BRAND.name}`,
  description: `How ${BRAND.name} signs releases with SLH-DSA (FIPS 205), what HyptReleaseRegistry on ${CHAIN.name} records, what it does not check, and what the verify result means.`,
});

const MSG = `HYPT-RELEASE-V1
chain:${CHAIN.id}
registry:<registry address, lower case>
package:<name>
version:<MAJOR.MINOR.PATCH>
sha256:<64 hex characters of the file's sha256>
`;

export default function DocsPage() {
  return (
    <>
      <PageHead kicker="Docs" title="How a release is signed and checked.">
        <p className="lead">{BRAND.oneLine}. &ldquo;Quant&rdquo; refers to post-quantum cryptography. It is not a trading product and has no link to any other project of a similar name.</p>
      </PageHead>
      <div className="wrap sec-tight prose" style={{ maxWidth: 820 }}>
        <h2>The parts</h2>
        <p>
          <strong>A signing key per package.</strong> SLH-DSA-SHA2-128s from NIST FIPS 205: a stateless hash-based signature, designed to resist attacks from large quantum
          computers because its security rests only on the hash function. Public key 32 bytes, signature 7,856 bytes. Keys are made in your browser or with the hypt CLI;
          the secret key never leaves your machine.
        </p>
        <p>
          <strong>HyptReleaseRegistry on {CHAIN.name}.</strong> {registryLive() ? <span className="mono break">{CONTRACTS.registry}</span> : "Not deployed yet."} It records, per
          package: the controlling account, the hash of each signing key in order, every release (version, file sha256, key index, time) and every yank. The 7,856-byte
          signature is stored in the release event. It has no owner, admin, fee, funds or upgrade path.
        </p>
        <p>
          <strong>Verification off chain.</strong> The contract does not verify SLH-DSA: that would cost far more gas than a release is worth. The signature is checked in your
          browser on the <Link href="/verify">verify page</Link> and by <span className="mono">hypt verify</span>, both with @noble/post-quantum. The contract enforces what it
          can: valid names, a 32-byte key, a 7,856-byte signature, versions that only go up, yanks that stay.
        </p>

        <h2>What is signed</h2>
        <p>The exact text below, UTF-8, with a newline after every line. Chain id and registry address are inside, so a signature cannot be replayed on another chain or registry.</p>
        <pre className="code">{MSG}</pre>

        <h2>What the verify result means</h2>
        <ol>
          <li>
            <strong>Verified</strong> (green): you named the package, a release of it has this sha256, the signature holds for that package&apos;s key, the release is not
            yanked, and every key rotation up to that key was endorsed by the previous key.
          </li>
          <li>
            <strong>Match, package not pinned</strong> (blue): a valid release exists, but you did not say which package you expected. Anyone can register a package, so name it.
            The CLI exits with code 3 here.
          </li>
          <li>
            <strong>Unendorsed key</strong> (amber): the signature holds, but the key was installed by the controlling account without a signature from the previous key.
          </li>
          <li>
            <strong>Yanked</strong> or <strong>bad signature</strong> (red): do not run it. If one package yanked the file, that shows even when another package lists it as fine.
          </li>
          <li>
            <strong>Not found</strong> (red): nobody published this exact file in the registry.
          </li>
        </ol>

        <h2>What it does not protect against</h2>
        <ol>
          <li>A maintainer who signs malware on purpose. The registry proves who published a file, not that the file is good.</li>
          <li>A stolen signing key used before the maintainer notices. A yank afterwards turns those releases red. See <Link href="/docs/key-leak">if a key leaks</Link>.</li>
          <li>
            A stolen wallet of the controlling account. The thief can rotate the key without an endorsement; verifiers then see amber, not green. Keep the controller in a
            hardware wallet.
          </li>
          <li>Picking the wrong package name. Check the controller and the package page before you trust a name.</li>
        </ol>

        <h2>Standards</h2>
        <p>
          SLH-DSA is specified in NIST FIPS 205 (August 2024). NIST is cited here as the source of the standard only. The NSA&apos;s CNSA 2.0 guidance names the stateful
          schemes LMS and XMSS for software and firmware signing; {BRAND.name} uses the stateless SLH-DSA instead, so a maintainer never has to track used one-time keys.
          Neither agency has reviewed or endorsed {BRAND.name}.
        </p>

        <h2>Proof and machine-readable</h2>
        <p>
          <a href="/api/proof">/api/proof</a> (deployment, counts, CLI releases, creation code hash), <a href="/api/health">/api/health</a>,{" "}
          <a href="/llms.txt">/llms.txt</a>, and <Link href="/evidence">Evidence</Link> for every transaction with its gas and fee.
        </p>
        {hasGithub ? (
          <>
            <h2>Source code</h2>
            <p data-testid="docs-source">
              The contract, its tests, the hypt CLI and this site are open source (MIT) at{" "}
              <a href={BRAND.github} target="_blank" rel="noreferrer">
                {BRAND.github.replace("https://", "")}
              </a>
              .
            </p>
          </>
        ) : null}
      </div>
    </>
  );
}
