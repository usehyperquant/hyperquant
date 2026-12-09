import Link from "next/link";
import { Bands } from "@/components/home/Bands";
import { Keycaps } from "@/components/home/Keycaps";
import { Launcher, type LauncherRow } from "@/components/home/Launcher";
import { Reveal } from "@/components/site/Reveal";
import { CountUp } from "@/components/site/CountUp";
import { JsonLd } from "@/components/JsonLd";
import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACT_NAME, registryLive } from "@/config/contracts";
import { getIndex, totals } from "@/lib/server/registry";
import { safeText } from "@/lib/hypt/text";
import { ago } from "@/lib/format";
import { HOME_DESCRIPTION, HOME_TITLE, appLd, faqLd, pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const FAQ = [
  {
    q: "Does the contract verify the signatures?",
    a: `No. Verifying SLH-DSA on chain would cost far more gas than a release is worth. ${CONTRACT_NAME} stores the record (name, key hash, version order, file sha256, signature, yanks) and your browser or the hypt CLI verifies the signature.`,
  },
  {
    q: "Why SLH-DSA?",
    a: "It is the hash-based signature standardised by NIST in FIPS 205. Its security rests only on the hash function, and it is designed to resist attacks from large quantum computers. The cost is size: 7,856-byte signatures.",
  },
  {
    q: 'What does "quant" mean here?',
    a: `Post-quantum cryptography. ${BRAND.name} is a release registry, not a trading tool, and has no link to any other project with a similar name.`,
  },
  {
    q: "What if a maintainer's key leaks?",
    a: "The maintainer rotates to a new key and yanks what the old one may have signed. A rotation that the old key did not endorse shows as amber, never as verified, and a retired key can never come back.",
  },
  {
    q: "Do I need the token?",
    a: `No. Publishing and verifying only need ${CHAIN.nativeSymbol} for gas, and verifying needs nothing at all. ${BRAND.symbol} token features are a Concept.`,
  },
];

const DOES = [
  { t: "Records who may publish", d: "A package name, its controlling account and the hash of its current SLH-DSA key.", fig: "FIG 1" },
  { t: "Keeps versions in order", d: "Versions only go up. A version number cannot be reused, even after a yank.", fig: "FIG 2" },
  { t: "Makes yanks permanent", d: "A withdrawn release stays withdrawn, with its reason, for every verifier.", fig: "FIG 3" },
];
const DOESNT = [
  { t: "Verify signatures on chain", d: "Your browser or the CLI does that, with the public key from the chain." },
  { t: "Judge whether code is good", d: "It proves who published a file, not that the file is harmless." },
  { t: "Hold funds or charge fees", d: "No owner, no admin, no fee, no upgrade path. Gas is all it costs." },
];

const CARDS = [
  { tile: "01", tint: "255 99 99", h: "Keys made where you are", p: "Create an SLH-DSA key in this browser or with hypt keygen. It is encrypted with your passphrase (PBKDF2 + AES-GCM) and never sent anywhere.", href: "/publish" },
  { tile: "02", tint: "89 212 153", h: "Verify without a wallet", p: "Drop a file on the verify page. It is hashed in your browser and checked against the chain through the public RPC; this site's server is not asked.", href: "/verify" },
  { tile: "03", tint: "86 194 255", h: "Pinned to a package", p: "A file counts as verified only for the package you named. A match without a name is reported as such, with every package that holds it.", href: "/docs" },
  { tile: "04", tint: "255 197 49", h: "Rotate and yank", p: "Keys rotate with an endorsement from the old key. A leaked key never comes back, and yanked versions turn red everywhere.", href: "/docs/key-leak" },
  { tile: "05", tint: "255 99 99", h: "A CLI for terminals and CI", p: "hypt signs, prepares calls for any wallet and verifies, with exit codes a script can trust. One file, no runtime dependencies.", href: "/cli" },
];

const STATEMENT =
  "Software is downloaded from mirrors, caches and package managers that the author does not control. A signature only helps if anyone can find the right key and check it. Hyperquant puts the key, the version and the file hash on a public chain, and leaves the checking to you.";

const TERM = [
  { c: "p", t: "$ hypt verify ./hypt-cli-0.1.0.tgz --package hypt" },
  { c: "", t: "sha256   reads the file and hashes it on this machine" },
  { c: "", t: "chain    finds the release with that sha256 on Elysium" },
  { c: "", t: "slh-dsa  verifies the 7,856-byte signature against the package key" },
  { c: "ok", t: "exit 0 only when the file is a release of the package you named" },
];

export default async function Home() {
  const state = await getIndex();
  const index = state.status === "ok" ? state.index : null;
  const rows: LauncherRow[] = index
    ? index.packages
        .flatMap((p) =>
          p.releases.map((r) => ({
            pkg: safeText(p.name, 40),
            version: safeText(r.version, 32),
            digest: r.digest,
            keyIndex: r.keyIndex,
            block: r.block,
            tx: r.tx,
            yanked: r.yanked ? safeText(r.yanked.reason, 120) : null,
            when: r.time ? ago(r.time) : `block ${r.block}`,
          })),
        )
        .sort((a, b) => b.block - a.block)
        .slice(0, 12)
    : [];
  const t = index ? totals(index) : null;

  return (
    <>
      <JsonLd data={[appLd, faqLd(FAQ)]} />
      <section className="hero">
        <Bands />
        <div className="hero-copy">
          <p className="tagline-pill hero-rise">
            <b>FIPS 205</b> {BRAND.oneLine}
          </p>
          <h1 className="display hero-rise">{BRAND.slogan}</h1>
          <p className="hero-sub muted hero-rise" style={{ "--delay": "150ms" } as React.CSSProperties}>
            {BRAND.tagline} The signature is checked in your browser or the hypt CLI, not in the contract.
          </p>
          <div className="hero-cta hero-rise" style={{ "--delay": "300ms" } as React.CSSProperties}>
            <Link href="/verify" className="btn btn-light">
              Verify a file
            </Link>
            <Link href="/publish" className="btn">
              Publish a release
            </Link>
          </div>
          <p className="hero-note hero-rise" style={{ "--delay": "300ms" } as React.CSSProperties}>
            {registryLive() ? `${CONTRACT_NAME} on ${CHAIN.name} · chain ${CHAIN.id}` : `${CONTRACT_NAME}: not deployed yet · ${CHAIN.name} chain ${CHAIN.id}`}
          </p>
        </div>
      </section>

      <section className="wrap" style={{ marginTop: -40 }}>
        <Launcher rows={rows} status={state.status} explorer={CHAIN.explorer} />
        {t ? (
          <div className="stats" style={{ marginTop: 20 }} data-testid="home-totals">
            <div className="stat">
              <span className="k">Packages</span>
              <span className="v num">
                <CountUp value={t.packages} />
              </span>
            </div>
            <div className="stat">
              <span className="k">Releases</span>
              <span className="v num">
                <CountUp value={t.releases} />
              </span>
            </div>
            <div className="stat">
              <span className="k">Yanked</span>
              <span className="v num">
                <CountUp value={t.yanked} />
              </span>
            </div>
            <div className="stat">
              <span className="k">Key rotations</span>
              <span className="v num">
                <CountUp value={t.keyRotations} />
              </span>
            </div>
          </div>
        ) : null}
      </section>

      <section className="sec wrap">
        <Reveal className="sec-head">
          <p className="eyebrow">Four keys</p>
          <h2 className="h2">Sign, publish, verify, yank.</h2>
        </Reveal>
        <Keycaps />
      </section>

      <section className="wrap">
        <Reveal>
          <p className="statement">
            {STATEMENT.split(" ").map((w, i) => (
              <span key={i}>
                <span className="w">{w}</span>{" "}
              </span>
            ))}
          </p>
        </Reveal>
      </section>

      <section className="sec wrap">
        <div className="rail-head">
          <div>
            <p className="eyebrow">What you get</p>
            <h2 className="h2">Built for the people who ship, and the people who download.</h2>
          </div>
        </div>
        <div className="rail">
          {CARDS.map((c, i) => (
            <Link key={c.tile} href={c.href} className="rcard" data-reveal="" style={{ "--tint": c.tint, "--delay": `${i * 80}ms` } as React.CSSProperties}>
              <span className="top">
                <span className="tile">{c.tile}</span>
                <h3>{c.h}</h3>
              </span>
              <p>{c.p}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="sec wrap">
        <Reveal className="sec-head">
          <p className="eyebrow">The contract</p>
          <h2 className="h2">What {CONTRACT_NAME} does, and what it does not.</h2>
        </Reveal>
        <div className="bp">
          {DOES.map((d, i) => (
            <Reveal key={d.t} className="bp-cell yes" delay={i * 80}>
              <span className="fig mono">{d.fig}</span>
              <svg viewBox="0 0 120 60" aria-hidden="true">
                <path className="draw" d="M10 50 L40 20 L70 35 L110 10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <h3>{d.t}</h3>
              <p>{d.d}</p>
            </Reveal>
          ))}
          {DOESNT.map((d, i) => (
            <Reveal key={d.t} className="bp-cell no" delay={240 + i * 80}>
              <span className="fig mono">NOT</span>
              <svg viewBox="0 0 120 60" aria-hidden="true">
                <path className="draw" d="M40 12 L80 48 M80 12 L40 48" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <h3>{d.t}</h3>
              <p>{d.d}</p>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="sec wrap split">
        <Reveal>
          <p className="eyebrow">From a terminal</p>
          <h2 className="h2s">hypt verify exits 0 only for the package you named.</h2>
          <p className="body muted" style={{ marginTop: 14 }}>
            Without <span className="mono">--package</span> a match exits 3 and lists every package and controller that holds the file. Strings from the chain are printed with
            control characters removed.
          </p>
          <Link href="/cli" className="btn" style={{ marginTop: 20 }}>
            The CLI
          </Link>
        </Reveal>
        <pre className="term" data-reveal="">
          {TERM.map((l, i) => (
            <span key={i} className={`ln ${l.c}`} style={{ "--i": i } as React.CSSProperties}>
              {l.t}
              {"\n"}
            </span>
          ))}
        </pre>
      </section>

      <section className="sec wrap grid2">
        <Reveal>
          <p className="eyebrow">Why &ldquo;quant&rdquo;</p>
          <h2 className="h2s">Post-quantum signatures, not trading.</h2>
          <p className="body muted" style={{ marginTop: 14 }}>
            {BRAND.name} uses SLH-DSA, the stateless hash-based signature in NIST FIPS 205. It is designed to resist attacks from large quantum computers, which is what the
            &ldquo;quant&rdquo; in the name refers to. There is no market, price feed or strategy anywhere in it.
          </p>
        </Reveal>
        <Reveal className="callout info" delay={120}>
          <strong>Read before trusting a release.</strong> The registry proves which key and which account published a file. It cannot tell you that the maintainer is honest or
          that the code is free of bugs. A match is only meaningful for the package you meant: check the package page and its controller.
        </Reveal>
      </section>

      <section className="sec wrap">
        <Reveal className="sec-head">
          <p className="eyebrow">Questions</p>
          <h2 className="h2">Short answers.</h2>
        </Reveal>
        <div className="grid2">
          {FAQ.map((f, i) => (
            <Reveal key={f.q} className="card" delay={i * 60}>
              <h3>{f.q}</h3>
              <p>{f.a}</p>
            </Reveal>
          ))}
        </div>
      </section>
    </>
  );
}
