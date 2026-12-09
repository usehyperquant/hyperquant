"use client";

import Link from "next/link";
import { useState } from "react";

export type LauncherRow = { pkg: string; version: string; digest: string; keyIndex: number; block: number; tx: string; yanked: string | null; when: string };

/*
 * The hero window (M3): real releases read from the registry on the server, newest first. Picking a row sweeps the scan bar
 * over the detail pane. Before anything is published it says so and links to the verify page; no placeholder rows are shown.
 */
export function Launcher({ rows, status, explorer }: { rows: LauncherRow[]; status: "not-deployed" | "unreachable" | "ok"; explorer: string }) {
  const [sel, setSel] = useState(0);
  const [scan, setScan] = useState(0);
  const [q, setQ] = useState("");
  const shown = rows.filter((r) => !q || r.pkg.includes(q.toLowerCase()) || r.version.includes(q));
  const cur = shown[Math.min(sel, shown.length - 1)];

  const empty =
    status === "not-deployed"
      ? "HyptReleaseRegistry is not deployed yet. No release published yet."
      : status === "unreachable"
        ? "The chain could not be read just now."
        : rows.length === 0
          ? "No release published yet."
          : "No release matches.";

  return (
    <div className="pal" data-reveal="" data-testid="launcher">
      <div className="pal-search">
        <span aria-hidden="true">⌕</span>
        <input value={q} onChange={(e) => (setQ(e.target.value), setSel(0), setScan((n) => n + 1))} placeholder="Search releases on Elysium…" aria-label="Search releases" />
        <span className="caret" aria-hidden="true" />
      </div>
      <div className="pal-body">
        <div className="pal-list">
          <div className="pal-group">Latest releases on chain</div>
          {shown.length === 0 ? (
            <p className="small muted" style={{ padding: "6px 10px" }} data-testid="launcher-empty">
              {empty}
            </p>
          ) : (
            shown.slice(0, 7).map((r, i) => (
              <button key={`${r.pkg}-${r.version}`} type="button" className={`pal-row ${i === sel ? "on" : ""}`} style={{ "--i": i } as React.CSSProperties} onClick={() => (setSel(i), setScan((n) => n + 1))}>
                <span className="pal-ico" aria-hidden="true">
                  {r.yanked ? "×" : "✓"}
                </span>
                <span className="t">
                  {r.pkg} <span className="mono">{r.version}</span>
                </span>
                <span className={`s ${r.yanked ? "bad" : ""}`}>{r.yanked ? "yanked" : r.when}</span>
              </button>
            ))
          )}
        </div>
        <div className="pal-detail">
          <span key={scan} className={`scan ${cur ? "run" : ""}`} aria-hidden="true" />
          {cur ? (
            <dl className="meta">
              <dt>Package</dt>
              <dd>{cur.pkg}</dd>
              <dt>Version</dt>
              <dd>{cur.version}</dd>
              <dt>sha256</dt>
              <dd>{cur.digest}</dd>
              <dt>Signed with</dt>
              <dd>key #{cur.keyIndex} · SLH-DSA-SHA2-128s</dd>
              <dt>Status</dt>
              <dd className={cur.yanked ? "bad" : "good"}>{cur.yanked ? `yanked: ${cur.yanked}` : "published"}</dd>
              <dt>Block</dt>
              <dd>
                <a href={`${explorer}/tx/${cur.tx}`} target="_blank" rel="noreferrer">
                  {cur.block.toLocaleString("en-US")}
                </a>
              </dd>
            </dl>
          ) : (
            <div className="small muted" style={{ display: "grid", gap: 10 }}>
              <p>Releases appear here the moment a maintainer publishes one. Every row will be a real transaction on Elysium.</p>
              <p>
                <Link href="/verify">Open the verify page</Link> or <Link href="/publish">publish the first release</Link>.
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="pal-bar">
        <span className="mono">HyptReleaseRegistry</span>
        <span className="sp" />
        {cur ? (
          <Link href={`/package/${cur.pkg}/verify`} className="btn btn-sm">
            Verify a {cur.pkg} file <span className="kbd">↵</span>
          </Link>
        ) : (
          <Link href="/verify" className="btn btn-sm">
            Verify a file <span className="kbd">↵</span>
          </Link>
        )}
      </div>
    </div>
  );
}
