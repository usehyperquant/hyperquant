"use client";

import { useEffect, useState } from "react";

/** The live snapshot from /api/chain (see src/lib/server/snapshot.ts), refreshed every 15 s while the tab is visible. */
export type Snapshot = {
  block: number | null;
  time: number | null;
  gasPriceWei: string | null;
  registry: { address: string; hasCode: boolean } | null;
  readAt: number;
};

export function useChain() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      fetch("/api/chain", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((v: Snapshot) => {
          if (!alive) return;
          setSnap(v);
          setError(false);
        })
        .catch(() => alive && setError(true));
    };
    load();
    const t = window.setInterval(load, 15_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return { snap, error };
}

export const gwei = (wei: string | null) => (wei === null ? "—" : (Number(BigInt(wei)) / 1e9).toLocaleString("en-US", { maximumFractionDigits: 3 }));
