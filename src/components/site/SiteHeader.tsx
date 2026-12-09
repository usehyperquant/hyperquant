"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACTS, CONTRACT_NAME, registryLive } from "@/config/contracts";
import { NAV } from "@/config/nav";
import { CaBox } from "@/components/site/CaCopy";
import { CloseIcon, MenuIcon } from "@/components/site/Icons";
import { Mark } from "@/components/site/Mark";
import { NavWallet } from "@/components/wallet/WalletButton";

/** Shown only once HyptReleaseRegistry has an address in src/config/deployment.json; links to its page on the explorer. */
function RegistryChip({ className = "", testid }: { className?: string; testid: string }) {
  if (!registryLive()) return null;
  return (
    <a className={`reg-chip ${className}`} href={`${CHAIN.explorer}/address/${CONTRACTS.registry}`} target="_blank" rel="noreferrer" title={`${CONTRACT_NAME} ${CONTRACTS.registry}`} data-testid={testid}>
      <span className="dot" aria-hidden="true" />
      Registry live
    </a>
  );
}

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="hdr">
      <div className="wrap">
        <div className="hdr-bar">
          <Link href="/" className="brand" aria-label={`${BRAND.name} home`}>
            <Mark size={22} />
            <span className="wordmark">{BRAND.name}</span>
          </Link>
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href || path.startsWith(`${n.href}/`) || (n.href === "/packages" && path.startsWith("/package/")) ? "page" : undefined}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="hdr-tools">
            <RegistryChip className="hdr-reg" testid="registry-header" />
            <CaBox compact className="hdr-ca" testid="ca-header" />
            <NavWallet />
            <button type="button" className="menu-btn" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="menu-btn">
              {open ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
            </button>
          </div>
        </div>
        <div className={`drawer ${open ? "open" : ""}`} aria-hidden={!open}>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} tabIndex={open ? 0 : -1}>
              {n.label}
            </Link>
          ))}
          <div style={{ marginTop: 16, display: "grid", gap: 8, justifyItems: "start" }}>
            <RegistryChip testid="registry-drawer" />
            <CaBox testid="ca-drawer" />
          </div>
        </div>
      </div>
    </header>
  );
}
