import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { Reveal } from "@/components/site/Reveal";
import { BRAND, CHAIN } from "@/config/brand";
import { registryLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/roadmap",
  title: `Roadmap | ${BRAND.name}`,
  description: `What ${BRAND.name} runs today on ${CHAIN.name}, and the two planned stages after it. Planned items are labelled planned.`,
});

const NOW = [
  "HyptReleaseRegistry: packages, strictly increasing versions, permanent yanks, key rotation with endorsement, two-step handover",
  "SLH-DSA-SHA2-128s (FIPS 205) keys made in the browser or the CLI, encrypted with your passphrase",
  "Verify page: file hashed and signature verified in your browser, reading the public RPC directly",
  "hypt CLI: keygen, sign, endorse, calldata for any wallet, verify with exit codes",
];

const STAGES = [
  {
    stage: "Stage 2",
    title: "Publish from CI, names tied to domains",
    items: [
      "A GitHub Action that signs a release in CI and prepares the publish call, so maintainers do not sign by hand.",
      "Domain namespace: a DNS TXT record proves that a package name belongs to a domain, so a verifier can tell example.com's package from a look-alike.",
    ],
  },
  {
    stage: "Stage 3",
    title: "Several maintainers, paid webhooks",
    items: [
      "k-of-n maintainers: a release counts as verified only when k of the package's n keys have signed it.",
      `A CI webhook that verifies each dependency download against the registry, paid in ${BRAND.symbol}.`,
    ],
  },
];

export default function RoadmapPage() {
  return (
    <>
      <PageHead kicker="Roadmap" title="What runs today, and what is planned.">
        <p className="lead">Planned means not built. Nothing below the first block exists yet, and none of it is promised by a date.</p>
      </PageHead>
      <div className="wrap sec-tight roadmap">
        <Reveal className="stage">
          <div>
            <span className={`tag ${registryLive() ? "ok" : "info"}`}>{registryLive() ? "built, on chain" : "built, not deployed yet"}</span>
            <h2 className="h3" style={{ marginTop: 10 }}>
              Stage 1
            </h2>
          </div>
          <ul className="steps">
            {NOW.map((n) => (
              <li key={n}>
                <span className="m good">✓</span>
                <span>{n}</span>
              </li>
            ))}
          </ul>
        </Reveal>
        {STAGES.map((s, i) => (
          <Reveal className="stage" key={s.stage} delay={80 * (i + 1)}>
            <div>
              <span className="tag warn">planned</span>
              <h2 className="h3" style={{ marginTop: 10 }}>
                {s.stage}
              </h2>
              <p className="small muted">{s.title}</p>
            </div>
            <ul className="steps">
              {s.items.map((n) => (
                <li key={n}>
                  <span className="m faint">○</span>
                  <span>{n}</span>
                </li>
              ))}
            </ul>
          </Reveal>
        ))}
        <p className="hint">
          The token&apos;s part in stages 2 and 3 is a Concept: see <Link href="/token">{BRAND.symbol}</Link>.
        </p>
      </div>
    </>
  );
}
