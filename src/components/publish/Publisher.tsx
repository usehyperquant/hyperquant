"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { encodeFunctionData, isAddress, type Hex } from "viem";
import { CHAIN, shortAddress } from "@/config/brand";
import { CONTRACTS, registryLive } from "@/config/contracts";
import { REGISTRY_ABI } from "@/lib/abi";
import { browserRpc } from "@/lib/hypt/chainRpc";
import { checkKeyFile, decryptKey, encryptKey, MIN_PASSPHRASE, type KeyFile } from "@/lib/hypt/keyfile";
import { deleteKey, listKeys, saveKey } from "@/lib/hypt/keystore";
import { parseVersion, releaseMessage, rotationMessage, validName } from "@/lib/hypt/message";
import { buildIndex, getLogsSplit, nameHashOf, type PackageView } from "@/lib/hypt/registry";
import { hexOf, keygen, sign } from "@/lib/hypt/slh";
import { safeText } from "@/lib/hypt/text";
import { sha256Hex } from "@/lib/hypt/verify";
import { CallPreview } from "@/components/tx/CallPreview";
import { TxStatus } from "@/components/tx/TxStatus";
import { useTx } from "@/components/tx/useTx";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

/*
 * The maintainer console. SLH-DSA keys are made and used in this browser: the secret key is encrypted with the maintainer's
 * passphrase (PBKDF2 600k + AES-256-GCM) and kept in IndexedDB; it is decrypted in memory only to sign, and never sent
 * anywhere. The CLI's key files import here and the backup file imports into the CLI. Every chain write is shown as the exact
 * call first and then sent from the connected wallet, which pays the HYPE gas.
 */

type Tab = "register" | "publish" | "yank" | "rotate" | "handover";
const TABS: { id: Tab; label: string }[] = [
  { id: "register", label: "Register" },
  { id: "publish", label: "Publish" },
  { id: "yank", label: "Yank" },
  { id: "rotate", label: "Rotate key" },
  { id: "handover", label: "Hand over" },
];

const enc = (functionName: string, args: readonly unknown[]) => encodeFunctionData({ abi: REGISTRY_ABI, functionName, args } as never) as Hex;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Lets the browser paint the "signing" state before the CPU-heavy SLH-DSA step. */
const nextFrame = () => new Promise((r) => setTimeout(r, 30));

export function Publisher({ initialPackage }: { initialPackage: string | null }) {
  const live = registryLive();
  const registry = CONTRACTS.registry as Hex;
  const w = useWallet();
  const modal = useWalletModal();
  const [keys, setKeys] = useState<KeyFile[]>([]);
  const [keysError, setKeysError] = useState<string | null>(null);
  const [name, setName] = useState(initialPackage ?? "");
  const [pkg, setPkg] = useState<{ status: "idle" | "loading" | "none" | "error"; error?: string } | { status: "ok"; view: PackageView }>({ status: "idle" });
  const [tab, setTab] = useState<Tab>("register");
  const validPkg = validName(name);

  const reloadKeys = useCallback(() => {
    listKeys()
      .then((k) => {
        setKeys(k.sort((a, b) => a.created.localeCompare(b.created)));
        setKeysError(null);
      })
      .catch((e) => setKeysError(e instanceof Error ? e.message : "IndexedDB is not available."));
  }, []);
  useEffect(reloadKeys, [reloadKeys]);

  const loadPackage = useCallback(async () => {
    if (!live || !validName(name)) {
      setPkg({ status: "idle" });
      return;
    }
    setPkg({ status: "loading" });
    try {
      const head = Number(BigInt((await browserRpc("eth_blockNumber", [])) as string));
      const logs = await getLogsSplit(browserRpc, { address: registry, topics: [null, nameHashOf(name)] }, CONTRACTS.block, head);
      const view = buildIndex(registry, logs, CONTRACTS.block, head).packages.find((p) => p.name === name);
      setPkg(view ? { status: "ok", view } : { status: "none" });
      setTab((t) => (!view ? "register" : t === "register" ? "publish" : t));
    } catch (e) {
      setPkg({ status: "error", error: e instanceof Error ? safeText(e.message) : "read failed" });
    }
  }, [live, name, registry]);
  useEffect(() => {
    const t = setTimeout(loadPackage, 350);
    return () => clearTimeout(t);
  }, [loadPackage]);

  const view = pkg.status === "ok" ? pkg.view : null;
  const isController = Boolean(view && w.address && view.controller.toLowerCase() === w.address.toLowerCase());
  const currentKey = view ? view.keys[view.keys.length - 1] : null;
  const currentKeyFile = currentKey ? keys.find((k) => k.keyHash.toLowerCase() === currentKey.keyHash.toLowerCase()) ?? null : null;


  return (
    <div style={{ display: "grid", gap: 28, gridTemplateColumns: "minmax(0, 1fr)" }}>
      {!live ? (
        <div className="callout info" data-testid="publish-not-deployed">
          <strong>HyptReleaseRegistry is not deployed yet.</strong> You can already create and back up an SLH-DSA key here and see the exact calls; sending them waits
          for the contract.
        </div>
      ) : null}

      <KeysPanel keys={keys} error={keysError} reload={reloadKeys} />

      <section className="panel" style={{ whiteSpace: "normal" }}>
        <p className="panel-title">Package</p>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Name (2–40 characters: a–z, 0–9, single hyphens)</span>
          <input className="input mono" value={name} onChange={(e) => setName(e.target.value.toLowerCase().trim())} aria-invalid={name !== "" && !validPkg} spellCheck={false} autoComplete="off" data-testid="pub-name" />
        </label>
        <p className="hint" style={{ marginTop: 8 }} data-testid="pub-pkg-state">
          {!live
            ? "Not deployed yet."
            : !validPkg
              ? "Type a valid package name."
              : pkg.status === "loading"
                ? "Reading the package from the chain…"
                : pkg.status === "none"
                  ? "Not registered yet: you can register it."
                  : pkg.status === "error"
                    ? `The chain could not be read: ${pkg.error}`
                    : view
                      ? `Registered. Controller ${shortAddress(view.controller, 6, 4)}${isController ? " (your connected wallet)" : ""}, key #${view.keys.length - 1}, ${view.releases.length} release${view.releases.length === 1 ? "" : "s"}, latest ${view.releases.length ? safeText(view.releases[view.releases.length - 1].version, 32) : "none"}.`
                      : ""}{" "}
          {view ? <Link href={`/package/${name}`}>Open package page</Link> : null}
        </p>

        <div className="seg" role="group" aria-label="Action" style={{ marginTop: 16 }}>
          {TABS.map((t) => (
            <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)} data-testid={`tab-${t.id}`}>
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ marginTop: 18 }}>
          {tab === "register" ? <Register name={name} valid={validPkg} taken={pkg.status === "ok"} keys={keys} onDone={loadPackage} openWallet={modal.open} /> : null}
          {tab === "publish" ? <Publish name={name} view={view} keyFile={currentKeyFile} isController={isController} onDone={loadPackage} openWallet={modal.open} /> : null}
          {tab === "yank" ? <Yank name={name} view={view} isController={isController} onDone={loadPackage} openWallet={modal.open} /> : null}
          {tab === "rotate" ? <Rotate name={name} view={view} keys={keys} isController={isController} onDone={loadPackage} openWallet={modal.open} /> : null}
          {tab === "handover" ? <Handover name={name} view={view} isController={isController} onDone={loadPackage} openWallet={modal.open} /> : null}
        </div>
      </section>
    </div>
  );
}

/* ---------------- keys ---------------- */

function KeysPanel({ keys, error, reload }: { keys: KeyFile[]; error: string | null; reload: () => void }) {
  const [label, setLabel] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function create() {
    if (p1.length < MIN_PASSPHRASE) return setMsg({ ok: false, text: `Use a passphrase of at least ${MIN_PASSPHRASE} characters.` });
    if (p1 !== p2) return setMsg({ ok: false, text: "The two passphrases differ." });
    setBusy(true);
    setMsg({ ok: true, text: "Making the key and encrypting it (PBKDF2 600,000 rounds)…" });
    await nextFrame();
    try {
      const k = keygen();
      const file = await encryptKey({ publicKey: k.publicKey, secretKey: k.secretKey, passphrase: p1, label: label.trim().slice(0, 60) || "maintainer key" });
      k.secretKey.fill(0);
      await saveKey(file);
      download(`hypt-key-${file.keyHash.slice(2, 10)}.json`, JSON.stringify(file, null, 2));
      setP1("");
      setP2("");
      setMsg({ ok: true, text: `Key ${file.keyHash.slice(0, 12)}… saved in this browser. A backup file was downloaded: keep it, the browser copy is lost when site data is cleared.` });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not create the key." });
    } finally {
      setBusy(false);
    }
  }

  async function importFile(f: File | undefined) {
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text()) as unknown;
      const bad = checkKeyFile(parsed);
      if (bad) return setMsg({ ok: false, text: bad });
      await saveKey(parsed as KeyFile);
      setMsg({ ok: true, text: "Key file imported. It stays encrypted; you need its passphrase to sign." });
      reload();
    } catch {
      setMsg({ ok: false, text: "That file is not JSON." });
    }
  }

  return (
    <section className="panel" style={{ whiteSpace: "normal" }} data-testid="keys-panel">
      <p className="panel-title">Your SLH-DSA signing keys (this browser)</p>
      <p className="small muted" style={{ marginTop: 6 }}>
        SLH-DSA-SHA2-128s: 32-byte public key, 7,856-byte signatures. The secret key is encrypted with your passphrase and stored in this browser only. Lose both the
        browser copy and the backup and you can no longer sign for your package; rotate to a new key with your wallet.
      </p>
      {error ? <p className="hint bad">{error}</p> : null}
      {keys.length ? (
        <ul className="steps" style={{ marginTop: 12 }} data-testid="key-list">
          {keys.map((k) => (
            <li key={k.keyHash}>
              <span className="m">·</span>
              <span style={{ minWidth: 0 }}>
                <span className="mono">{k.keyHash.slice(0, 14)}…</span> {safeText(k.label, 60)} <span className="faint">({k.created.slice(0, 10)})</span>{" "}
                <button type="button" className="btn btn-sm" onClick={() => download(`hypt-key-${k.keyHash.slice(2, 10)}.json`, JSON.stringify(k, null, 2))}>
                  Back up
                </button>{" "}
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={async () => {
                    if (!window.confirm("Remove this key from this browser? Without a backup file it cannot be recovered.")) return;
                    await deleteKey(k.keyHash);
                    reload();
                  }}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint" style={{ marginTop: 10 }}>
          No key in this browser yet.
        </p>
      )}
      <div className="grid3" style={{ marginTop: 16 }}>
        <label className="field">
          <span>Label</span>
          <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="laptop key" data-testid="key-label" />
        </label>
        <label className="field">
          <span>Passphrase (min {MIN_PASSPHRASE})</span>
          <input className="input" type="password" value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" data-testid="key-pass" />
        </label>
        <label className="field">
          <span>Repeat</span>
          <input className="input" type="password" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" data-testid="key-pass2" />
        </label>
      </div>
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button type="button" className="btn btn-light" onClick={create} disabled={busy} data-testid="key-create">
          {busy ? "Working…" : "Create a key"}
        </button>
        <label className="btn">
          Import a key file
          <input type="file" accept="application/json,.json" hidden onChange={(e) => void importFile(e.target.files?.[0])} data-testid="key-import" />
        </label>
      </div>
      {msg ? (
        <p className={`hint ${msg.ok ? "" : "bad"}`} style={{ marginTop: 10 }} role="status" data-testid="key-msg">
          {msg.text}
        </p>
      ) : null}
    </section>
  );
}

/* ---------------- shared send row ---------------- */

function SendRow({ to, fn, args, data, label, disabledReason, onDone, openWallet, note }: { to: string; fn: string; args: Record<string, unknown>; data: Hex | null; label: string; disabledReason: string | null; onDone: () => void; openWallet: () => void; note?: string }) {
  const w = useWallet();
  const tx = useTx();
  const live = registryLive();
  const reason = !live ? "Not deployed yet" : disabledReason;
  return (
    <div style={{ marginTop: 14 }}>
      <div className="btn-row">
        {!w.address && live ? (
          <button type="button" className="btn btn-light" onClick={openWallet}>
            Connect a wallet to send
          </button>
        ) : !w.onChain && live ? (
          <button type="button" className="btn btn-light" onClick={() => void w.switchNetwork()}>
            Switch to {CHAIN.name}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-coral"
            disabled={Boolean(reason) || !data || tx.busy}
            onClick={async () => {
              if (!data) return;
              const r = await tx.send({ to, data });
              if (r?.ok) onDone();
            }}
            data-testid={`send-${fn}`}
          >
            {reason ?? label}
          </button>
        )}
      </div>
      <TxStatus state={tx.state} />
      <CallPreview to={live ? to : "HyptReleaseRegistry (not deployed yet)"} fn={fn} args={args} data={data} note={note} />
    </div>
  );
}

type ActionProps = { name: string; view: PackageView | null; isController: boolean; onDone: () => void; openWallet: () => void };

/* ---------------- register ---------------- */

function Register({ name, valid, taken, keys, onDone, openWallet }: { name: string; valid: boolean; taken: boolean; keys: KeyFile[]; onDone: () => void; openWallet: () => void }) {
  const [keyHash, setKeyHash] = useState("");
  const key = keys.find((k) => k.keyHash === keyHash) ?? keys[keys.length - 1] ?? null;
  const data = valid && key ? enc("registerPackage", [name, key.publicKey]) : null;
  return (
    <div>
      <p className="small muted">Binds the name to your connected wallet (the controller) and to the hash of one SLH-DSA public key. The public key is published in the event.</p>
      <KeyPicker keys={keys} value={key?.keyHash ?? ""} onChange={setKeyHash} label="Signing key" />
      <SendRow
        to={CONTRACTS.registry}
        fn="registerPackage"
        args={{ name, publicKey: key?.publicKey ?? "(create or import a key first)" }}
        data={data}
        label={`Register ${name || "package"}`}
        disabledReason={!valid ? "Enter a valid name" : taken ? "Already registered" : !key ? "Create a key first" : null}
        onDone={onDone}
        openWallet={openWallet}
      />
    </div>
  );
}

function KeyPicker({ keys, value, onChange, label }: { keys: KeyFile[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="field" style={{ marginTop: 12 }}>
      <span>{label}</span>
      <select className="input mono" value={value} onChange={(e) => onChange(e.target.value)} data-testid="key-pick">
        {keys.length === 0 ? <option value="">no key in this browser</option> : null}
        {keys.map((k) => (
          <option key={k.keyHash} value={k.keyHash}>
            {k.keyHash.slice(0, 14)}… {safeText(k.label, 40)}
          </option>
        ))}
      </select>
    </label>
  );
}

/* ---------------- publish ---------------- */

function Publish({ name, view, keyFile, isController, onDone, openWallet }: ActionProps & { keyFile: KeyFile | null }) {
  const [file, setFile] = useState<{ name: string; size: number; digest: Hex } | null>(null);
  const [version, setVersion] = useState("");
  const [pass, setPass] = useState("");
  const [sig, setSig] = useState<{ hex: Hex; for: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const registry = CONTRACTS.registry;
  const latest = view?.releases[view.releases.length - 1];
  const packed = parseVersion(version);
  const versionError = version === "" ? null : packed === null ? "Use MAJOR.MINOR.PATCH, numbers only, no leading zeros." : latest && packed <= BigInt(latest.versionPacked) ? `Must be higher than ${latest.version}.` : null;
  const message = useMemo(
    () => (file && packed !== null && view ? releaseMessage({ chainId: CHAIN.id, registry, name, version, sha256: file.digest }) : null),
    [file, packed, view, registry, name, version],
  );
  const sigValid = sig && message && sig.for === message ? sig.hex : null;
  const data = sigValid && file ? enc("publish", [name, version, file.digest, sigValid]) : null;

  async function pick(f: File | undefined) {
    if (!f) return;
    const digest = await sha256Hex(new Uint8Array(await f.arrayBuffer()));
    setFile({ name: safeText(f.name, 80), size: f.size, digest });
    setSig(null);
  }

  async function doSign() {
    if (!keyFile || !message) return;
    setBusy(true);
    setMsg("Decrypting the key and signing with SLH-DSA (a few seconds)…");
    await nextFrame();
    try {
      const k = await decryptKey(keyFile, pass);
      const s = sign(message, k.secretKey);
      k.secretKey.fill(0);
      setSig({ hex: hexOf(s), for: message });
      setPass("");
      setMsg(`Signed: ${s.length.toLocaleString("en-US")} bytes. Nothing has been sent yet.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Signing failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="small muted">
        Pick the exact file you ship. Its sha256 is computed here; you sign the release message with the package&apos;s current key, then your wallet sends the sha256 and
        the signature.
      </p>
      <label className="drop" style={{ marginTop: 12, minHeight: 96 }}>
        <input type="file" hidden onChange={(e) => void pick(e.target.files?.[0])} data-testid="pub-file" />
        <strong style={{ color: "var(--text)" }}>{file ? file.name : "Choose the release file"}</strong>
        <span className="mono small">{file ? `${file.size.toLocaleString("en-US")} bytes · sha256 ${file.digest}` : "hashed in this browser, never uploaded"}</span>
      </label>
      <div className="grid2" style={{ marginTop: 12 }}>
        <label className="field">
          <span>Version {latest ? `(latest ${safeText(latest.version, 32)})` : ""}</span>
          <input className="input mono" value={version} onChange={(e) => (setVersion(e.target.value.trim()), setSig(null))} placeholder="1.0.0" aria-invalid={Boolean(versionError)} data-testid="pub-version" />
          {versionError ? <span className="hint bad">{versionError}</span> : null}
        </label>
        <label className="field">
          <span>Passphrase of key {keyFile ? keyFile.keyHash.slice(0, 12) + "…" : ""}</span>
          <input className="input" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" data-testid="pub-pass" />
        </label>
      </div>
      {!view ? <p className="hint">Register the package first.</p> : !keyFile ? <p className="hint warn">The package&apos;s current key (#{view.keys.length - 1}) is not in this browser. Import its key file above.</p> : null}
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button type="button" className="btn btn-light" onClick={doSign} disabled={!keyFile || !message || Boolean(versionError) || busy || pass.length === 0} data-testid="pub-sign">
          {busy ? "Signing…" : sigValid ? "Signed" : "Sign this release"}
        </button>
      </div>
      {msg ? (
        <p className="hint" role="status" data-testid="pub-msg">
          {msg}
        </p>
      ) : null}
      {message ? (
        <details style={{ marginTop: 10 }}>
          <summary className="small">The message you sign</summary>
          <pre className="code">{message}</pre>
        </details>
      ) : null}
      <SendRow
        to={CONTRACTS.registry}
        fn="publish"
        args={{ name, versionText: version, digest: file?.digest ?? "(choose a file)", signature: sigValid ? `${sigValid.slice(0, 18)}… (7,856 bytes)` : "(sign first)" }}
        data={data}
        label={`Publish ${name} ${version}`}
        disabledReason={!view ? "Register first" : !isController ? "Only the controller can publish" : !sigValid ? "Sign first" : null}
        onDone={() => {
          setSig(null);
          setFile(null);
          setVersion("");
          onDone();
        }}
        openWallet={openWallet}
        note="publish() checks the name, the version order and the signature length; it cannot check SLH-DSA itself. A wrong signature would be published and then shown as a bad signature to everyone."
      />
    </div>
  );
}

/* ---------------- yank ---------------- */

function Yank({ name, view, isController, onDone, openWallet }: ActionProps) {
  const open = view?.releases.filter((r) => !r.yanked) ?? [];
  const [version, setVersion] = useState("");
  const [reason, setReason] = useState("");
  const v = open.find((r) => r.version === version) ?? open[open.length - 1] ?? null;
  const bytes = new TextEncoder().encode(reason).length;
  const data = v && reason.trim() && bytes <= 280 ? enc("yank", [name, v.version, reason.trim()]) : null;
  return (
    <div>
      <p className="small muted">A yank is permanent and public: every verify of that file turns red with your reason. Use it for a broken or compromised release.</p>
      <div className="grid2" style={{ marginTop: 12 }}>
        <label className="field">
          <span>Version</span>
          <select className="input mono" value={v?.version ?? ""} onChange={(e) => setVersion(e.target.value)} data-testid="yank-version">
            {open.length === 0 ? <option value="">no release to yank</option> : null}
            {open.map((r) => (
              <option key={r.index} value={r.version}>
                {safeText(r.version, 32)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Reason ({bytes}/280 bytes)</span>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={bytes > 280} placeholder="build included a debug flag" data-testid="yank-reason" />
        </label>
      </div>
      <SendRow
        to={CONTRACTS.registry}
        fn="yank"
        args={{ name, versionText: v?.version ?? "", reason: reason.trim() }}
        data={data}
        label={`Yank ${name} ${v?.version ?? ""}`}
        disabledReason={!view ? "Register first" : !isController ? "Only the controller can yank" : !v ? "Nothing to yank" : !reason.trim() ? "Give a reason" : bytes > 280 ? "Reason too long" : null}
        onDone={onDone}
        openWallet={openWallet}
      />
    </div>
  );
}

/* ---------------- rotate ---------------- */

function Rotate({ name, view, keys, isController, onDone, openWallet }: ActionProps & { keys: KeyFile[] }) {
  const current = view ? view.keys[view.keys.length - 1] : null;
  const used = new Set(view?.keys.map((k) => k.keyHash.toLowerCase()) ?? []);
  const candidates = keys.filter((k) => !used.has(k.keyHash.toLowerCase()));
  const [toHash, setToHash] = useState("");
  const to = candidates.find((k) => k.keyHash === toHash) ?? candidates[candidates.length - 1] ?? null;
  const oldFile = current ? keys.find((k) => k.keyHash.toLowerCase() === current.keyHash.toLowerCase()) ?? null : null;
  const [pass, setPass] = useState("");
  const [endorsement, setEndorsement] = useState<{ hex: Hex; for: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const message = current && to ? rotationMessage({ chainId: CHAIN.id, registry: CONTRACTS.registry, name, fromKeyIndex: current.index, fromKeyHash: current.keyHash, toKeyHash: to.keyHash }) : null;
  const e = endorsement && message && endorsement.for === message ? endorsement.hex : null;
  const data = to ? enc("rotateKey", [name, to.publicKey, e ?? "0x"]) : null;

  async function endorse() {
    if (!oldFile || !message) return;
    setBusy(true);
    setMsg("Signing the rotation with the current key…");
    await nextFrame();
    try {
      const k = await decryptKey(oldFile, pass);
      const s = sign(message, k.secretKey);
      k.secretKey.fill(0);
      setEndorsement({ hex: hexOf(s), for: message });
      setPass("");
      setMsg("Endorsed by the current key.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Signing failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="small muted">
        Moves the package to a new key. If the current key still works, endorse the new one with it: verifiers then see an unbroken chain of keys. If the current key leaked
        or is lost, rotate without an endorsement; every release signed after that shows as &ldquo;unendorsed key&rdquo; (amber), never as verified. A retired key can never
        come back. <Link href="/docs/key-leak">Key leak procedure</Link>.
      </p>
      <KeyPicker keys={candidates} value={to?.keyHash ?? ""} onChange={setToHash} label="New key (create one above first)" />
      <div className="grid2" style={{ marginTop: 12 }}>
        <label className="field">
          <span>Passphrase of the current key {current ? `#${current.index}` : ""} (for the endorsement)</span>
          <input className="input" type="password" value={pass} onChange={(ev) => setPass(ev.target.value)} disabled={!oldFile} data-testid="rot-pass" />
        </label>
        <div style={{ alignSelf: "end" }}>
          <button type="button" className="btn btn-light" onClick={endorse} disabled={!oldFile || !message || busy || !pass} data-testid="rot-endorse">
            {busy ? "Signing…" : e ? "Endorsed" : "Endorse with the current key"}
          </button>
        </div>
      </div>
      {!oldFile && current ? <p className="hint warn">The current key is not in this browser, so this rotation can only go out unendorsed.</p> : null}
      {msg ? <p className="hint">{msg}</p> : null}
      <SendRow
        to={CONTRACTS.registry}
        fn="rotateKey"
        args={{ name, publicKey: to?.publicKey ?? "(create a new key)", endorsement: e ? `${e.slice(0, 18)}… (7,856 bytes)` : "0x (none)" }}
        data={data}
        label={e ? "Rotate (endorsed)" : "Rotate without endorsement"}
        disabledReason={!view ? "Register first" : !isController ? "Only the controller can rotate" : !to ? "Create a new key first" : null}
        onDone={() => {
          setEndorsement(null);
          onDone();
        }}
        openWallet={openWallet}
      />
    </div>
  );
}

/* ---------------- handover ---------------- */

function Handover({ name, view, isController, onDone, openWallet }: ActionProps) {
  const w = useWallet();
  const [to, setTo] = useState("");
  const okTo = isAddress(to);
  const pending = view?.pendingController ?? null;
  const isPending = Boolean(pending && w.address && pending.toLowerCase() === w.address.toLowerCase());
  return (
    <div>
      <p className="small muted">Two steps: the controller names the next account, then that account accepts. Naming the zero address cancels. The signing key does not change.</p>
      <label className="field" style={{ marginTop: 12 }}>
        <span>New controller address</span>
        <input className="input mono" value={to} onChange={(e) => setTo(e.target.value.trim())} aria-invalid={to !== "" && !okTo} placeholder="0x…" data-testid="handover-to" />
      </label>
      <SendRow
        to={CONTRACTS.registry}
        fn="transferPackage"
        args={{ name, to }}
        data={okTo ? enc("transferPackage", [name, to]) : null}
        label="Start the handover"
        disabledReason={!view ? "Register first" : !isController ? "Only the controller can hand over" : !okTo ? "Enter an address" : null}
        onDone={onDone}
        openWallet={openWallet}
      />
      <div style={{ marginTop: 20 }}>
        <p className="small muted">{pending ? `Pending: ${shortAddress(pending, 6, 4)} can accept.` : "No handover pending."}</p>
        <SendRow
          to={CONTRACTS.registry}
          fn="acceptPackage"
          args={{ name }}
          data={view ? enc("acceptPackage", [name]) : null}
          label={`Accept ${name}`}
          disabledReason={!view ? "Register first" : !pending ? "Nothing to accept" : !isPending ? "Only the named account can accept" : null}
          onDone={onDone}
          openWallet={openWallet}
        />
      </div>
    </div>
  );
}
