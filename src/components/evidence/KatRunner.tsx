"use client";

import { useState } from "react";

type Kat = {
  source: string;
  keyGen: { tcId: number; skSeed: string; skPrf: string; pkSeed: string; sk: string; pk: string }[];
  sigVer: { tcId: number; testPassed: boolean; reason: string; pk: string; message: string; context: string; signature: string }[];
  sigGenDeterministic: { tcId: number; sk: string; message: string; context: string; signature: string }[];
};
type Line = { group: string; tcId: number; ok: boolean; note: string };

/*
 * Runs the NIST ACVP known-answer vectors for SLH-DSA-SHA2-128s (the parameter set Hyperquant uses) with the same library
 * build the verify page uses, in this browser, on request. The vectors (about 420 KB) load only when the button is pressed.
 */
export function KatRunner() {
  const [lines, setLines] = useState<Line[]>([]);
  const [state, setState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [source, setSource] = useState("");

  async function run() {
    setState("running");
    setLines([]);
    try {
      const [{ default: kat }, { slh_dsa_sha2_128s }, { toBytes, hexOf }] = await Promise.all([
        import("@/lib/hypt/kat/slh-dsa-sha2-128s.json") as Promise<{ default: Kat }>,
        import("@noble/post-quantum/slh-dsa.js"),
        import("@/lib/hypt/slh"),
      ]);
      setSource(kat.source);
      const out: Line[] = [];
      const push = (l: Line) => {
        out.push(l);
        setLines([...out]);
      };
      const tick = () => new Promise((r) => setTimeout(r, 0));
      for (const t of kat.keyGen) {
        const k = slh_dsa_sha2_128s.keygen(new Uint8Array([...toBytes(t.skSeed), ...toBytes(t.skPrf), ...toBytes(t.pkSeed)]));
        push({ group: "keyGen", tcId: t.tcId, ok: hexOf(k.publicKey) === hexOf(toBytes(t.pk)) && hexOf(k.secretKey) === hexOf(toBytes(t.sk)), note: "public and secret key as expected" });
        await tick();
      }
      for (const t of kat.sigVer) {
        let got = false;
        try {
          got = slh_dsa_sha2_128s.verify(toBytes(t.signature), toBytes(t.message), toBytes(t.pk), { context: toBytes(t.context ?? "") });
        } catch {
          got = false;
        }
        push({ group: "sigVer", tcId: t.tcId, ok: got === t.testPassed, note: `${t.testPassed ? "valid, must verify" : "must be refused"}: ${t.reason}` });
        await tick();
      }
      for (const t of kat.sigGenDeterministic) {
        const s = slh_dsa_sha2_128s.sign(toBytes(t.message), toBytes(t.sk), { context: toBytes(t.context ?? ""), extraEntropy: false });
        push({ group: "sigGen", tcId: t.tcId, ok: hexOf(s) === hexOf(toBytes(t.signature)), note: "deterministic signature byte for byte" });
        await tick();
      }
      setState("done");
    } catch {
      setState("error");
    }
  }

  const passed = lines.filter((l) => l.ok).length;
  return (
    <div className="panel" style={{ whiteSpace: "normal" }}>
      <p className="panel-title">NIST known-answer vectors, run in this browser</p>
      <p className="small muted" style={{ marginTop: 6 }}>
        10 key generation, 14 signature verification (2 valid, 12 deliberately broken) and 3 deterministic signing vectors for SLH-DSA-SHA2-128s.
      </p>
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button type="button" className="btn btn-light" onClick={run} disabled={state === "running"} data-testid="kat-run">
          {state === "running" ? "Running…" : state === "done" ? "Run again" : "Run the vectors"}
        </button>
        {lines.length ? (
          <span className={`mono small ${state === "done" && passed === lines.length ? "good" : passed < lines.length ? "bad" : ""}`} data-testid="kat-score">
            {passed}/{lines.length} as expected
          </span>
        ) : null}
      </div>
      {state === "error" ? <p className="hint bad">The vectors could not be loaded.</p> : null}
      {lines.length ? (
        <ol className="steps" style={{ marginTop: 12, maxHeight: 260, overflow: "auto" }}>
          {lines.map((l) => (
            <li key={`${l.group}-${l.tcId}`}>
              <span className={`m ${l.ok ? "good" : "bad"}`}>{l.ok ? "✓" : "✗"}</span>
              <span className="small">
                <span className="mono">
                  {l.group} #{l.tcId}
                </span>{" "}
                {l.note}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {source ? <p className="hint">{source}</p> : null}
    </div>
  );
}
