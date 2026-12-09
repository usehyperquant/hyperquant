"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import { CHAIN, shortAddress } from "@/config/brand";
import { CLI_PACKAGE, CONTRACTS, cliTarballPath, registryLive } from "@/config/contracts";
import { browserRpc, VERIFY_ENDPOINTS } from "@/lib/hypt/chainRpc";
import { buildIndex, getLogsSplit, nameHashOf, type ReleaseView } from "@/lib/hypt/registry";
import { releaseMessage, validName } from "@/lib/hypt/message";
import { toBytes, verify } from "@/lib/hypt/slh";
import { plainError } from "@/lib/hypt/plainError";
import { safeText } from "@/lib/hypt/text";
import { sha256Hex, verifyDigestOnChain, type Match, type VerifyResult } from "@/lib/hypt/verify";

/*
 * The verify page's working part. Everything runs in this browser: the file is hashed with WebCrypto, the registry's logs are
 * read straight from the Elysium RPC (no request to this site's server), and every SLH-DSA signature is verified here with
 * @noble/post-quantum. The word "verified" is used only when the visitor named the package (field, ?package= or a package
 * link); without it a match is reported as "match, package not pinned" with every package that holds the file.
 */

type CliState = { status: "loading" } | { status: "none" } | { status: "error"; error: string } | { status: "ready"; release: ReleaseView; count: number };
type Run =
  | { label: string; bytes: number; result: VerifyResult; flipped?: { offset: number; signatureHolds: boolean; original: ReleaseView } }
  | { label: string; bytes: number; digest: string; notDeployed: true }
  | { label: string; error: string };

async function keyFor(registry: Hex, release: ReleaseView): Promise<Hex | null> {
  const head = Number(BigInt((await browserRpc("eth_blockNumber", [])) as string));
  const logs = await getLogsSplit(browserRpc, { address: registry, topics: [null, nameHashOf(CLI_PACKAGE)] }, CONTRACTS.block, head);
  const p = buildIndex(registry, logs, CONTRACTS.block, head).packages.find((x) => x.name === CLI_PACKAGE);
  return p?.keys.find((k) => k.index === release.keyIndex)?.publicKey ?? null;
}

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);

export function VerifyPanel({ pinned: pinnedFromUrl = null, lockPackage = false }: { pinned?: string | null; lockPackage?: boolean }) {
  const live = registryLive();
  const registry = CONTRACTS.registry as Hex;
  const [pkg, setPkg] = useState(pinnedFromUrl ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [over, setOver] = useState(false);
  const [cli, setCli] = useState<CliState>({ status: live ? "loading" : "none" });
  const lastFile = useRef<{ name: string; data: Uint8Array } | null>(null);
  const pinned = validName(pkg.trim()) ? pkg.trim() : null;

  // The newest hypt CLI release that is not yanked, read from the chain (logs of the "hypt" package only).
  useEffect(() => {
    if (!live) return;
    let alive = true;
    (async () => {
      try {
        const head = Number(BigInt((await browserRpc("eth_blockNumber", [])) as string));
        const logs = await getLogsSplit(browserRpc, { address: registry, topics: [null, nameHashOf(CLI_PACKAGE)] }, CONTRACTS.block, head);
        const p = buildIndex(registry, logs, CONTRACTS.block, head).packages.find((x) => x.name === CLI_PACKAGE);
        const usable = p?.releases.filter((r) => !r.yanked) ?? [];
        if (!alive) return;
        setCli(usable.length ? { status: "ready", release: usable[usable.length - 1], count: p!.releases.length } : { status: "none" });
      } catch (e) {
        if (alive) setCli({ status: "error", error: plainError(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [live, registry]);

  const check = useCallback(
    async (label: string, data: Uint8Array, only: string | null, flipped?: { offset: number; original: ReleaseView }) => {
      // No registry address, no lookup: show the file's sha256 and say there is nothing on chain yet (never call the chain
      // with an empty address).
      if (!registryLive()) {
        setRun({ label, bytes: data.length, digest: await sha256Hex(data), notDeployed: true });
        return;
      }
      setBusy(label);
      try {
        const digest = await sha256Hex(data);
        const result = await verifyDigestOnChain(browserRpc, registry, CONTRACTS.block, CHAIN.id, digest, only);
        let flip: { offset: number; signatureHolds: boolean; original: ReleaseView } | undefined;
        if (flipped) {
          // Ask the published signature directly: does it hold for the changed bytes' hash? (It must not.)
          const key = await keyFor(registry, flipped.original);
          const msg = releaseMessage({ chainId: CHAIN.id, registry, name: CLI_PACKAGE, version: flipped.original.version, sha256: digest });
          flip = { ...flipped, signatureHolds: key ? verify(toBytes(flipped.original.signature), msg, toBytes(key)) : false };
        }
        setRun({ label, bytes: data.length, result, flipped: flip });
      } catch (e) {
        setRun({ label, error: safeText(plainError(e), 220) });
      } finally {
        setBusy(null);
      }
    },
    [registry],
  );

  async function fetchCli(release: ReleaseView) {
    const res = await fetch(cliTarballPath(release.version), { cache: "no-store" });
    if (!res.ok) throw new Error(`This site does not serve ${cliTarballPath(release.version)} (HTTP ${res.status}).`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async function tryReal() {
    if (cli.status !== "ready") return;
    if (!lockPackage) setPkg(CLI_PACKAGE);
    try {
      const data = await fetchCli(cli.release);
      await check(`hypt-cli-${cli.release.version}.tgz, downloaded from this site`, data, CLI_PACKAGE);
    } catch (e) {
      setRun({ label: `hypt-cli-${cli.release.version}.tgz`, error: safeText(plainError(e), 220) });
    }
  }

  async function tryFlipped() {
    if (cli.status !== "ready") return;
    if (!lockPackage) setPkg(CLI_PACKAGE);
    try {
      const data = await fetchCli(cli.release);
      const changed = data.slice();
      // One byte in the middle of the file, XOR 0x01: the smallest possible change.
      const offset = Math.floor(changed.length / 2);
      changed[offset] ^= 0x01;
      await check(`hypt-cli-${cli.release.version}.tgz with byte ${offset.toLocaleString("en-US")} changed`, changed, CLI_PACKAGE, { offset, original: cli.release });
    } catch (e) {
      setRun({ label: "changed copy", error: safeText(plainError(e), 220) });
    }
  }

  async function onFile(f: File | null | undefined) {
    if (!f) return;
    const data = new Uint8Array(await f.arrayBuffer());
    lastFile.current = { name: f.name, data };
    await check(safeText(f.name, 80), data, pinned);
  }

  const recheckAs = async (name: string) => {
    setPkg(name);
    if (lastFile.current) await check(safeText(lastFile.current.name, 80), lastFile.current.data, name);
  };

  const cliReady = cli.status === "ready";
  const cliNote = !live
    ? "HyptReleaseRegistry is not deployed yet, so there is no release to check."
    : cli.status === "loading"
      ? "Reading the hypt package from the chain…"
      : cli.status === "error"
        ? cli.error
        : cli.status === "none"
          ? "No release published yet: the hypt CLI has not been published on chain, so there is nothing real to check against."
          : `Uses hypt ${safeText(cli.release.version, 32)}: sha256 ${shortAddress(cli.release.digest, 10, 8)}, published in block ${cli.release.block.toLocaleString("en-US")}.`;

  return (
    <div className="grid2" style={{ alignItems: "start" }}>
      <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
        <div className="panel" style={{ whiteSpace: "normal" }}>
          <p className="panel-title">One click, with the real release</p>
          <p className="small muted" style={{ marginTop: 6 }}>
            Downloads the published hypt CLI tarball from this site, hashes it in your browser, reads its release from {CHAIN.name} and verifies the SLH-DSA
            signature here. Then try the same file with one byte changed.
          </p>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-coral" onClick={tryReal} disabled={!cliReady || busy !== null} data-testid="try-real">
              {cliReady ? (busy?.includes("downloaded") ? "Checking…" : "Try with the real release") : "No release published yet"}
            </button>
            <button type="button" className="btn" onClick={tryFlipped} disabled={!cliReady || busy !== null} data-testid="try-flip">
              {cliReady ? "Flip one byte" : "No release published yet"}
            </button>
          </div>
          <p className="hint" style={{ marginTop: 10 }} data-testid="cli-note">
            {cliNote}
          </p>
        </div>

        <div className="panel" style={{ whiteSpace: "normal" }}>
          <p className="panel-title">Your own file</p>
          <label className="field" style={{ marginTop: 10 }}>
            <span>Package you expect (needed for a verified result)</span>
            <input
              className="input mono"
              value={pkg}
              onChange={(e) => setPkg(e.target.value.toLowerCase())}
              placeholder="e.g. hypt"
              readOnly={lockPackage}
              aria-invalid={pkg !== "" && !pinned}
              spellCheck={false}
              autoComplete="off"
              data-testid="pkg-input"
            />
          </label>
          <label
            className={`drop ${over ? "over" : ""}`}
            style={{ marginTop: 12 }}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void onFile(e.dataTransfer.files?.[0]);
            }}
          >
            <input type="file" hidden onChange={(e) => void onFile(e.target.files?.[0])} disabled={!live || busy !== null} data-testid="file-input" />
            <strong style={{ color: "var(--text)" }}>{live ? "Drop a file here, or click to choose" : "Not deployed yet"}</strong>
            <span>The file never leaves your browser; only its sha256 is looked up on chain.</span>
          </label>
        </div>
        <p className="hint">
          Reads go from your browser to {VERIFY_ENDPOINTS.join(" then ")}. Nothing about the file is sent to this site.
        </p>
      </div>

      <div style={{ minWidth: 0 }} aria-live="polite">
        {busy ? (
          <div className="verdict blue" data-testid="verdict-busy">
            <span className="ic">…</span>
            <div>
              <h3>Checking</h3>
              <p>{busy}</p>
            </div>
          </div>
        ) : run ? (
          <Result run={run} onRecheck={recheckAs} />
        ) : (
          <div className="verdict blue">
            <span className="ic">?</span>
            <div>
              <h3>Nothing checked yet</h3>
              <p>Pick a file or use the real release on the left. The result shows here, with every value it was based on.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Result({ run, onRecheck }: { run: Run; onRecheck: (pkg: string) => void }) {
  if ("error" in run)
    return (
      <div className="verdict red" data-testid="verdict" data-verdict="error">
        <span className="ic">!</span>
        <div>
          <h3>Could not finish the check</h3>
          <p>{run.error}</p>
        </div>
      </div>
    );
  if ("notDeployed" in run)
    return (
      <div style={{ display: "grid", gap: 14 }}>
        <div className="verdict blue" data-testid="verdict" data-verdict="not-deployed">
          <span className="ic">?</span>
          <div>
            <h3>Nothing on chain to compare with yet</h3>
            <p>HyptReleaseRegistry is not deployed yet, so there is nothing on chain to compare this file with. Its sha256 is below.</p>
          </div>
        </div>
        <dl className="meta panel" style={{ whiteSpace: "normal" }}>
          <dt>File</dt>
          <dd>
            {run.label} · {kb(run.bytes)}
          </dd>
          <dt>sha256</dt>
          <dd data-testid="digest">{run.digest}</dd>
        </dl>
      </div>
    );
  const { result } = run;
  const pinned = result.onlyPackage;
  const first = result.matches.find((m) => m.verdict === result.verdict) ?? result.matches[0];
  const pkgs = [...new Set(result.matches.map((m) => m.pkg))];
  let tone = "red";
  let title = "";
  let body = "";
  let verdictKey: string = result.verdict;
  if (result.verdict === "unknown") {
    title = pinned ? `Not a published release of ${safeText(pinned, 40)}` : "Not a published release";
    body = pinned
      ? `No release of the package "${safeText(pinned, 40)}" on chain has this file's sha256. Do not treat this file as that package's release.`
      : "No release on chain has this file's sha256. Nobody published this exact file in the registry.";
  } else if (result.verdict === "bad-signature") {
    title = "Signature does not verify";
    body = `The registry lists this sha256, but the SLH-DSA signature published with it does not verify against the package's key. Do not run it.`;
  } else if (result.verdict === "yanked") {
    title = "Yanked";
    body = `The maintainer of ${safeText(first.pkg, 40)} withdrew version ${safeText(first.release.version, 32)}: "${safeText(first.release.yanked?.reason ?? "", 280)}".`;
  } else if (result.verdict === "unendorsed-key") {
    tone = "amber";
    title = "Signed, but by a key that was not endorsed";
    body = `The signature is valid for key #${first.keyIndex}, but a key rotation before it was not signed by the previous key. The controlling account switched keys on its own; trust it only if you trust that account.`;
  } else if (!pinned) {
    tone = "blue";
    verdictKey = "match-unpinned";
    title = "Match, package not pinned";
    body = `A valid release with this sha256 exists in ${pkgs.length === 1 ? "one package" : `${pkgs.length} packages`}. Name the package you expected to get "verified": anyone can register a package, so a match alone does not tell you whose file it is.`;
  } else {
    tone = "green";
    title = `Verified: ${safeText(first.pkg, 40)} ${safeText(first.release.version, 32)}`;
    body = `This file is release ${safeText(first.release.version, 32)} of ${safeText(first.pkg, 40)}, signed with the package's key #${first.keyIndex} and the signature checked in this browser.${first.newerExists ? ` A newer version (${safeText(first.latestVersion, 32)}) exists.` : ""}`;
  }
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className={`verdict ${tone}`} data-testid="verdict" data-verdict={verdictKey}>
        <span className="ic">{tone === "green" ? "✓" : tone === "blue" ? "=" : "!"}</span>
        <div>
          <h3>{title}</h3>
          <p>{body}</p>
        </div>
      </div>
      {run.flipped ? (
        <div className="callout bad" data-testid="flip-detail">
          Byte {run.flipped.offset.toLocaleString("en-US")} was changed, so the sha256 changed. The signature published for {safeText(run.flipped.original.version, 32)}{" "}
          {run.flipped.signatureHolds ? "still holds (this should never happen)" : "does not verify for the new hash"}.
        </div>
      ) : null}
      <dl className="meta panel" style={{ whiteSpace: "normal" }}>
        <dt>File</dt>
        <dd>
          {run.label} · {kb(run.bytes)}
        </dd>
        <dt>sha256</dt>
        <dd data-testid="digest">{result.digest}</dd>
        <dt>Package</dt>
        <dd>{pinned ? safeText(pinned, 40) : "not pinned"}</dd>
        <dt>Registry</dt>
        <dd>
          {result.registry} · chain {result.chainId}
        </dd>
      </dl>
      {result.matches.length ? (
        <div className="tbl-wrap">
          <table className="tbl" data-testid="matches">
            <thead>
              <tr>
                <th>Package</th>
                <th>Version</th>
                <th>Controller</th>
                <th>Key</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {result.matches.map((m: Match) => (
                <tr key={`${m.pkg}-${m.release.index}`} className={m.release.yanked ? "yanked" : undefined}>
                  <td>
                    <Link href={`/package/${encodeURIComponent(m.pkg)}`}>{safeText(m.pkg, 40)}</Link>
                  </td>
                  <td className="mono">{safeText(m.release.version, 32)}</td>
                  <td className="mono">
                    <a href={`${CHAIN.explorer}/address/${m.controller}`} target="_blank" rel="noreferrer">
                      {shortAddress(m.controller, 6, 4)}
                    </a>
                  </td>
                  <td className="mono">#{m.keyIndex}</td>
                  <td>
                    <span className={`tag ${m.verdict === "verified" ? (pinned ? "ok" : "info") : m.verdict === "unendorsed-key" ? "warn" : "no"}`}>
                      {m.verdict === "verified" ? (pinned ? "verified" : "signature valid") : m.verdict}
                    </span>
                    {!pinned ? (
                      <button type="button" className="btn btn-sm" style={{ marginLeft: 8 }} onClick={() => onRecheck(m.pkg)}>
                        Check as {safeText(m.pkg, 24)}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {first ? (
        <details className="panel" style={{ whiteSpace: "normal" }}>
          <summary className="small">The exact message the signature covers</summary>
          <pre className="code" style={{ marginTop: 10 }}>
            {safeTextBlock(first.message)}
          </pre>
          <p className="hint">Key history: {first.keyChain.map((k) => `#${k.index} ${k.kind}`).join(", ")}</p>
        </details>
      ) : null}
    </div>
  );
}

/** The canonical message is multi-line by design; keep its newlines, strip every other control character. */
const safeTextBlock = (s: string) =>
  s
    .split("\n")
    .map((l) => safeText(l, 200))
    .join("\n");
