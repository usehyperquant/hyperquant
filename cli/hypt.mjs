#!/usr/bin/env node
// hypt — HyperQuant release tool. Sign software releases with SLH-DSA-SHA2-128s (NIST FIPS 205) and check downloads against
// HyptReleaseRegistry on Elysium. One file; its only libraries are @noble/post-quantum and @noble/hashes (bundled into the
// published tarball by cli/build.mjs, so the tarball needs nothing else at run time).
//
// Where checks happen: SLH-DSA signatures are verified HERE, on your machine. The registry contract never verifies them; it
// records which account published which file hash, in which version order, when, and whether the release was yanked.
//
// Commands (run `hypt help` for details):
//   hypt keygen [--out hypt-key.json] [--label text] [--passphrase-file path]
//   hypt pubkey <keyfile>
//   hypt sign <file> --key <keyfile> --package <name> --version <x.y.z> [--out release.json]
//   hypt endorse --key <old-keyfile> --new-key <new-keyfile> --package <name> --from-index <n> [--out rotation.json]
//   hypt calldata register --package <name> --key <keyfile>
//   hypt calldata publish <release.json>
//   hypt calldata yank --package <name> --version <x.y.z> --reason <text>
//   hypt calldata rotate <rotation.json>
//   hypt verify <file> --package <name>      (exit 0 verified, 1 not ok, 2 usage error, 3 match but package not pinned)
//   hypt selftest
// Common options: --registry 0x… --from-block <n> --rpc <url> --chain <id>

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { createInterface } from "node:readline";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { keccak_256 } from "@noble/hashes/sha3.js";

export const VERSION = "0.1.0";
/** Filled in after the owner deploys HyptReleaseRegistry (see the project notes); until then pass --registry. */
export const DEFAULTS = { chainId: 99901, rpc: "https://rpc.elysium.kinetiq.xyz", registry: "", fromBlock: 0 };

const SIG_BYTES = 7856;
const PK_BYTES = 32;
const SK_BYTES = 64;
const PBKDF2_ITERATIONS = 600_000;
const enc = new TextEncoder();

// ------------------------------------------------------------------ bytes

/**
 * Every string that comes from the chain or from a user is printed through safe(): C0/C1 control characters (ESC, CR, BEL…)
 * become "?" so a yank reason or a version text cannot move the cursor, rewrite earlier lines or change the terminal title,
 * and long values are cut.
 */
export const safe = (v, max = 200) => {
  const s = String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, "?");
  return s.length > max ? s.slice(0, max) + "…" : s;
};

export const hex = (b) => "0x" + Buffer.from(b).toString("hex");
export const unhex = (h) => {
  const s = String(h).replace(/^0x/, "");
  if (s.length % 2 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error("bad hex");
  return new Uint8Array(Buffer.from(s, "hex"));
};
export const keccak = (b) => hex(keccak_256(typeof b === "string" ? enc.encode(b) : b));
const sha256 = async (b) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", b)));

// ------------------------------------------------------------------ messages (same bytes as the contract and the site)

export function releaseMessage({ chainId, registry, name, version, sha256: d }) {
  return `HYPT-RELEASE-V1\nchain:${chainId}\nregistry:${registry.toLowerCase()}\npackage:${name}\nversion:${version}\nsha256:${d.replace(/^0x/, "").toLowerCase()}\n`;
}
export function rotationMessage({ chainId, registry, name, fromKeyIndex, fromKeyHash, toKeyHash }) {
  const h = (x) => x.replace(/^0x/, "").toLowerCase();
  return `HYPT-ROTATE-V1\nchain:${chainId}\nregistry:${registry.toLowerCase()}\npackage:${name}\nfrom-key:${fromKeyIndex}:${h(fromKeyHash)}\nto-key:${h(toKeyHash)}\n`;
}
export const validName = (n) => /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){1,39}$/.test(n);
export function parseVersion(t) {
  const m = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.exec(t);
  if (!m || t.length > 32) return null;
  const p = m.slice(1).map(BigInt);
  if (p.some((x) => x > 0xffffffffn)) return null;
  return (p[0] << 64n) | (p[1] << 32n) | p[2];
}

export function verifySig(sig, message, pk) {
  if (sig.length !== SIG_BYTES || pk.length !== PK_BYTES) return false;
  try {
    return slh_dsa_sha2_128s.verify(sig, enc.encode(message), pk);
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ key file (same format as the site's browser keys)

async function deriveKey(pass, salt, iterations) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const aad = (pub) => enc.encode(`hypt-key-v1:${pub.toLowerCase()}`);

export async function encryptKey({ publicKey, secretKey, passphrase, label = "", iterations = PBKDF2_ITERATIONS }) {
  if (passphrase.length < 10) throw new Error("Use a passphrase of at least 10 characters.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const pub = hex(publicKey);
  const k = await deriveKey(passphrase, salt, iterations);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(pub) }, k, secretKey));
  return {
    format: "hypt-key-v1",
    algorithm: "SLH-DSA-SHA2-128s",
    publicKey: pub,
    keyHash: keccak(publicKey),
    kdf: { name: "PBKDF2-SHA256", iterations, salt: hex(salt) },
    cipher: { name: "AES-256-GCM", iv: hex(iv) },
    secretKey: hex(ct),
    label: String(label).slice(0, 80),
    created: new Date().toISOString(),
  };
}

export async function decryptKey(f, passphrase) {
  if (f?.format !== "hypt-key-v1" || f.algorithm !== "SLH-DSA-SHA2-128s") throw new Error("Not a HyperQuant key file.");
  if (keccak(unhex(f.publicKey)) !== f.keyHash.toLowerCase()) throw new Error("keyHash does not match the public key.");
  const k = await deriveKey(passphrase, unhex(f.kdf.salt), f.kdf.iterations);
  let sk;
  try {
    sk = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unhex(f.cipher.iv), additionalData: aad(f.publicKey) }, k, unhex(f.secretKey)));
  } catch {
    throw new Error("Wrong passphrase or damaged file.");
  }
  if (sk.length !== SK_BYTES || hex(sk.slice(32)) !== f.publicKey.toLowerCase()) throw new Error("The secret key does not belong to this public key.");
  return { publicKey: unhex(f.publicKey), secretKey: sk };
}

// ------------------------------------------------------------------ ABI (the few shapes this tool needs)

const word = (n) => BigInt(n).toString(16).padStart(64, "0");
const pad32 = (b) => Buffer.from(b).toString("hex").padEnd(Math.ceil(b.length / 32) * 64, "0");
const selector = (sig) => keccak(sig).slice(0, 10);

/** Encodes arguments of types string | bytes | bytes32. */
export function encodeCall(signature, types, values) {
  let head = "";
  let tail = "";
  const headLen = 32 * types.length;
  types.forEach((t, i) => {
    if (t === "bytes32") {
      head += values[i].replace(/^0x/, "").toLowerCase().padStart(64, "0");
      return;
    }
    const b = t === "string" ? enc.encode(values[i]) : unhex(values[i]);
    head += word(headLen + tail.length / 2);
    tail += word(b.length) + pad32(b);
  });
  return selector(signature) + head + tail;
}

/** Decodes non-indexed event data with types uint | bytes32 | address | string | bytes. */
export function decodeData(types, data) {
  const d = data.replace(/^0x/, "");
  const at = (o) => d.slice(o * 2, o * 2 + 64);
  return types.map((t, i) => {
    const w = at(32 * i);
    if (t === "uint") return BigInt("0x" + w);
    if (t === "bytes32") return "0x" + w;
    if (t === "address") return "0x" + w.slice(24);
    const off = Number(BigInt("0x" + w));
    const len = Number(BigInt("0x" + at(off)));
    const raw = d.slice((off + 32) * 2, (off + 32 + len) * 2);
    return t === "string" ? Buffer.from(raw, "hex").toString("utf8") : "0x" + raw;
  });
}

export const TOPICS = {
  PackageRegistered: keccak("PackageRegistered(bytes32,string,address,bytes32,bytes)"),
  KeyRotated: keccak("KeyRotated(bytes32,uint32,bytes32,bytes,bytes)"),
  ReleasePublished: keccak("ReleasePublished(bytes32,bytes32,uint96,uint32,uint32,string,bytes)"),
  ReleaseYanked: keccak("ReleaseYanked(bytes32,uint96,uint32,string)"),
};

// ------------------------------------------------------------------ chain

export function makeRpc(url) {
  let id = 0;
  return async (method, params) => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
      if (res.status === 429 && attempt < 4) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }
      if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
      const body = await res.json();
      if (body.error) throw new Error(`${method}: ${body.error.message}`);
      return body.result;
    }
  };
}

async function getLogs(rpc, filter, from, to, depth = 0) {
  if (to < from) return [];
  try {
    return await rpc("eth_getLogs", [{ ...filter, fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16) }]);
  } catch (e) {
    if (depth > 18 || from === to) throw e;
    const mid = Math.floor((from + to) / 2);
    return [...(await getLogs(rpc, filter, from, mid, depth + 1)), ...(await getLogs(rpc, filter, mid + 1, to, depth + 1))];
  }
}

/** Rebuilds one package (keys, releases, yanks) from its logs. */
export function buildPackage(logs) {
  const sorted = [...logs].sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex) - BigInt(b.logIndex)));
  let pkg = null;
  for (const l of sorted) {
    const t0 = l.topics[0];
    if (t0 === TOPICS.PackageRegistered) {
      const [name, keyHash, publicKey] = decodeData(["string", "bytes32", "bytes"], l.data);
      pkg = { name, controller: "0x" + l.topics[2].slice(26), keys: [{ index: 0, keyHash, publicKey, endorsement: null, tx: l.transactionHash }], releases: [] };
    } else if (!pkg) continue;
    else if (t0 === TOPICS.KeyRotated) {
      const [keyHash, publicKey, endorsement] = decodeData(["bytes32", "bytes", "bytes"], l.data);
      pkg.keys.push({ index: Number(BigInt(l.topics[2])), keyHash, publicKey, endorsement: endorsement === "0x" ? null : endorsement, tx: l.transactionHash });
    } else if (t0 === TOPICS.ReleasePublished) {
      const [releaseIndex, keyIndex, version, signature] = decodeData(["uint", "uint", "string", "bytes"], l.data);
      pkg.releases.push({ index: Number(releaseIndex), keyIndex: Number(keyIndex), version, digest: l.topics[2], signature, tx: l.transactionHash, block: Number(BigInt(l.blockNumber)), yanked: null });
    } else if (t0 === TOPICS.ReleaseYanked) {
      const [releaseIndex, reason] = decodeData(["uint", "string"], l.data);
      const r = pkg.releases.find((x) => x.index === Number(releaseIndex));
      if (r) r.yanked = { reason, tx: l.transactionHash };
    }
  }
  return pkg;
}

export function checkRelease(pkg, rel, chainId, registry) {
  const key = pkg.keys.find((k) => k.index === rel.keyIndex);
  const message = releaseMessage({ chainId, registry, name: pkg.name, version: rel.version, sha256: rel.digest });
  const signatureValid = !!key && verifySig(unhex(rel.signature), message, unhex(key.publicKey));
  const keyChain = pkg.keys.slice(0, rel.keyIndex + 1).map((k, i) => {
    if (i === 0) return "first";
    if (!k.endorsement) return "unendorsed";
    const prev = pkg.keys[i - 1];
    const m = rotationMessage({ chainId, registry, name: pkg.name, fromKeyIndex: prev.index, fromKeyHash: prev.keyHash, toKeyHash: k.keyHash });
    return verifySig(unhex(k.endorsement), m, unhex(prev.publicKey)) ? "endorsed" : "endorsement-invalid";
  });
  const latest = pkg.releases[pkg.releases.length - 1];
  const chainOk = keyChain.length === rel.keyIndex + 1 && keyChain.every((k) => k === "first" || k === "endorsed");
  const verdict = !signatureValid ? "bad-signature" : rel.yanked ? "yanked" : !chainOk ? "unendorsed-key" : "verified";
  return { pkg: pkg.name, controller: pkg.controller, verdict, release: rel, key, signatureValid, keyChain, newer: latest && latest.index > rel.index ? latest.version : null };
}

/** Strictest first: a bad signature or a yank anywhere for this file is never hidden behind another package's good match. */
export const SEVERITY = ["bad-signature", "yanked", "unendorsed-key", "verified"];
export const verdictOf = (matches) => (matches.length ? SEVERITY.find((v) => matches.some((m) => m.verdict === v)) : "unknown");

export async function verifyDigest({ rpc, registry, fromBlock, chainId, digest, onlyPackage }) {
  const head = Number(BigInt(await rpc("eth_blockNumber", [])));
  const hits = await getLogs(rpc, { address: registry, topics: [TOPICS.ReleasePublished, onlyPackage ? keccak(onlyPackage) : null, digest] }, fromBlock, head);
  const nameHashes = [...new Set(hits.map((l) => l.topics[1]))];
  const matches = [];
  for (const nh of nameHashes) {
    const pkg = buildPackage(await getLogs(rpc, { address: registry, topics: [null, nh] }, fromBlock, head));
    if (!pkg || (onlyPackage && pkg.name !== onlyPackage)) continue;
    for (const r of pkg.releases) if (r.digest.toLowerCase() === digest.toLowerCase()) matches.push(checkRelease(pkg, r, chainId, registry));
  }
  return { verdict: verdictOf(matches), matches, head };
}

/**
 * Exit codes of `hypt verify`:
 *   0  VERIFIED: the file is a published, unyanked release of the package named with --package, its SLH-DSA signature checks,
 *      and every key rotation up to its key was endorsed by the previous key.
 *   1  NOT OK: not found, yanked, signature does not verify, or the key was rotated without a valid endorsement.
 *   2  usage or I/O error.
 *   3  MATCH (package not pinned): every match checks out, but no --package was given, so the file could belong to any
 *      registered package. Read the package and controller printed above, then run again with --package <name>.
 */
export function exitCodeOf(verdict, pinned) {
  if (verdict !== "verified") return 1;
  return pinned ? 0 : 3;
}
const RESULT_WORDS = {
  verified: "RESULT  VERIFIED — published on chain by this package and signed by its registered key.",
  "match-unpinned": "RESULT  MATCH (package not pinned) — the file is a correctly signed, unyanked release of the package(s) above. Run again with --package <name> to confirm it is the package you expect.",
  "unendorsed-key": "RESULT  KEY NOT ENDORSED — the signature is valid, but the signing key replaced an earlier key without that key's endorsement (or with one that does not verify). Ask the maintainer through another channel before running it.",
  yanked: "RESULT  YANKED — the maintainer withdrew this release. Do not run it.",
  "bad-signature": "RESULT  SIGNATURE DOES NOT VERIFY — do not run this file.",
  unknown: "RESULT  NOT FOUND — no release in the registry has this sha256. Do not run this file.",
};

// ------------------------------------------------------------------ CLI plumbing

function opts(argv) {
  const pos = [];
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) o[k] = true;
      else {
        o[k] = v;
        i++;
      }
    } else pos.push(a);
  }
  return { pos, o };
}

function chainOpts(o) {
  const registry = String(o.registry || process.env.HYPT_REGISTRY || DEFAULTS.registry);
  if (!/^0x[0-9a-fA-F]{40}$/.test(registry)) throw new Error("No registry address: pass --registry 0x… (HyptReleaseRegistry on Elysium).");
  return {
    registry: registry.toLowerCase(),
    chainId: Number(o.chain || process.env.HYPT_CHAIN_ID || DEFAULTS.chainId),
    rpcUrl: String(o.rpc || process.env.HYPT_RPC_URL || DEFAULTS.rpc),
    fromBlock: Number(o["from-block"] ?? process.env.HYPT_FROM_BLOCK ?? DEFAULTS.fromBlock),
  };
}

async function ask(question, hidden = true) {
  if (!process.stdin.isTTY) throw new Error("No terminal for the passphrase: use --passphrase-file <path>.");
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = (s) => rl.output.write(s.includes(question) ? s : "");
  const answer = await new Promise((r) => rl.question(question, r));
  rl.close();
  process.stdout.write("\n");
  return answer;
}
async function passphrase(o, confirm = false) {
  if (o["passphrase-file"]) return readFileSync(String(o["passphrase-file"]), "utf8").replace(/\r?\n$/, "");
  const p = await ask("Passphrase: ");
  if (confirm && (await ask("Repeat passphrase: ")) !== p) throw new Error("The passphrases differ.");
  return p;
}
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
function writeNew(path, text, mode) {
  if (existsSync(path)) throw new Error(`${path} exists; refusing to overwrite it.`);
  writeFileSync(path, text, { mode });
}
const out = (s = "") => process.stdout.write(s + "\n");

const HELP = `hypt ${VERSION} — sign software releases with SLH-DSA-SHA2-128s (FIPS 205) and check downloads against HyptReleaseRegistry on Elysium.

Maintainer
  hypt keygen [--out hypt-key.json] [--label text]        new key pair, secret key encrypted with your passphrase (file mode 600)
  hypt pubkey <keyfile>                                   public key and the keyHash the registry stores
  hypt sign <file> --key <keyfile> --package <name> --version <x.y.z> [--out release.json]
  hypt endorse --key <old-keyfile> --new-key <new-keyfile> --package <name> --from-index <n> [--out rotation.json]
  hypt calldata register --package <name> --key <keyfile>  transaction data for any wallet (to + data); hypt never holds an EVM key
  hypt calldata publish <release.json>
  hypt calldata yank --package <name> --version <x.y.z> --reason <text>
  hypt calldata rotate <rotation.json>

Anyone
  hypt verify <file> --package <name>                     check a download against the package you expect
        exit 0 VERIFIED (that package, signature valid, not yanked, key chain endorsed)
        exit 1 not found / yanked / signature invalid / key rotated without endorsement
        exit 3 MATCH but no --package given (the file could belong to any package; the matches are listed)
        exit 2 usage or I/O error
  hypt selftest                                           sign + verify + one-byte tamper check on this machine

Options: --registry 0x… --from-block <n> --rpc <url> --chain <id> --passphrase-file <path>
The SLH-DSA signature is verified on this machine; the contract on Elysium does not verify signatures.`;

async function main(argv) {
  const [cmd, ...rest] = argv;
  const { pos, o } = opts(rest);
  switch (cmd) {
    case undefined:
    case "help":
    case "--help":
    case "-h":
      out(HELP);
      return 0;
    case "--version":
    case "version":
      out(VERSION);
      return 0;
    case "keygen": {
      const path = String(o.out || "hypt-key.json");
      const k = slh_dsa_sha2_128s.keygen();
      const f = await encryptKey({ publicKey: k.publicKey, secretKey: k.secretKey, passphrase: await passphrase(o, true), label: o.label || "" });
      writeNew(path, JSON.stringify(f, null, 2) + "\n", 0o600);
      out(`Wrote ${safe(path)} (secret key encrypted, AES-256-GCM, PBKDF2-SHA256 ${f.kdf.iterations} rounds).`);
      out(`publicKey ${f.publicKey}`);
      out(`keyHash   ${f.keyHash}`);
      out("Keep a backup of this file and the passphrase. Nobody can recover them for you.");
      return 0;
    }
    case "pubkey": {
      const f = readJson(pos[0]);
      out(`publicKey ${safe(f.publicKey, 66)}`);
      out(`keyHash   ${safe(f.keyHash, 66)}`);
      return 0;
    }
    case "sign": {
      const c = chainOpts(o);
      const name = String(o.package || "");
      const version = String(o.version || "");
      if (!validName(name)) throw new Error("--package: 2–40 lower-case letters, digits and single hyphens.");
      if (parseVersion(version) === null) throw new Error("--version: MAJOR.MINOR.PATCH, numbers only, no leading zeros.");
      const file = readFileSync(pos[0]);
      const digest = await sha256(file);
      const key = await decryptKey(readJson(String(o.key)), await passphrase(o));
      const message = releaseMessage({ chainId: c.chainId, registry: c.registry, name, version, sha256: digest });
      const sig = slh_dsa_sha2_128s.sign(enc.encode(message), key.secretKey);
      if (!verifySig(sig, message, key.publicKey)) throw new Error("The new signature does not verify; nothing written.");
      const release = { format: "hypt-release-v1", package: name, version, file: basename(pos[0]), sha256: digest, signature: hex(sig), publicKey: hex(key.publicKey), keyHash: keccak(key.publicKey), chainId: c.chainId, registry: c.registry, message };
      const path = String(o.out || `${name}-${version}.release.json`);
      writeNew(path, JSON.stringify(release, null, 2) + "\n", 0o644);
      out(`sha256 ${digest}`);
      out(`Signed ${safe(name)} ${safe(version)} (${sig.length}-byte SLH-DSA signature, checked). Wrote ${safe(path)}.`);
      out(`Next: hypt calldata publish ${safe(path)}  (or publish it from the site's /publish page with your wallet)`);
      return 0;
    }
    case "endorse": {
      const c = chainOpts(o);
      const oldKey = await decryptKey(readJson(String(o.key)), await passphrase(o));
      const neu = readJson(String(o["new-key"]));
      const message = rotationMessage({ chainId: c.chainId, registry: c.registry, name: String(o.package), fromKeyIndex: Number(o["from-index"]), fromKeyHash: keccak(oldKey.publicKey), toKeyHash: neu.keyHash });
      const sig = slh_dsa_sha2_128s.sign(enc.encode(message), oldKey.secretKey);
      const path = String(o.out || `${o.package}-rotation.json`);
      writeNew(path, JSON.stringify({ format: "hypt-rotation-v1", package: String(o.package), publicKey: neu.publicKey, keyHash: neu.keyHash, endorsement: hex(sig), registry: c.registry, chainId: c.chainId, message }, null, 2) + "\n", 0o644);
      out(`Endorsement of the new key by key ${safe(o["from-index"])} written to ${safe(path)}.`);
      return 0;
    }
    case "calldata": {
      const c = chainOpts(o);
      const what = pos[0];
      let data;
      if (what === "register") {
        const f = readJson(String(o.key));
        if (!validName(String(o.package))) throw new Error("bad --package");
        data = encodeCall("registerPackage(string,bytes)", ["string", "bytes"], [String(o.package), f.publicKey]);
      } else if (what === "publish") {
        const r = readJson(pos[1]);
        if (r.registry.toLowerCase() !== c.registry || Number(r.chainId) !== c.chainId) throw new Error("This release was signed for another registry or chain.");
        if (!verifySig(unhex(r.signature), releaseMessage({ chainId: c.chainId, registry: c.registry, name: r.package, version: r.version, sha256: r.sha256 }), unhex(r.publicKey))) throw new Error("The release file's signature does not verify.");
        data = encodeCall("publish(string,string,bytes32,bytes)", ["string", "string", "bytes32", "bytes"], [r.package, r.version, r.sha256, r.signature]);
      } else if (what === "yank") {
        data = encodeCall("yank(string,string,string)", ["string", "string", "string"], [String(o.package), String(o.version), String(o.reason || "")]);
      } else if (what === "rotate") {
        const r = readJson(pos[1]);
        data = encodeCall("rotateKey(string,bytes,bytes)", ["string", "bytes", "bytes"], [r.package, r.publicKey, r.endorsement || "0x"]);
      } else throw new Error("calldata: register | publish | yank | rotate");
      out(JSON.stringify({ chainId: c.chainId, to: c.registry, value: "0x0", data }));
      return 0;
    }
    case "verify": {
      const c = chainOpts(o);
      const pinned = typeof o.package === "string" ? o.package : null;
      if (pinned !== null && !validName(pinned)) throw new Error("--package: 2–40 lower-case letters, digits and single hyphens.");
      const file = readFileSync(pos[0]);
      const digest = await sha256(file);
      out(`file    ${safe(basename(pos[0]))} (${file.length} bytes)`);
      out(`sha256  ${digest}`);
      const r = await verifyDigest({ rpc: makeRpc(c.rpcUrl), registry: c.registry, fromBlock: c.fromBlock, chainId: c.chainId, digest, onlyPackage: pinned });
      out(`chain   ${c.chainId}, registry ${c.registry}, read up to block ${r.head}`);
      out(`package ${pinned ? `${pinned} (pinned with --package)` : "NOT PINNED — any registered package could have published this file"}`);
      for (const m of r.matches) {
        out("");
        out(`>> PACKAGE ${safe(m.pkg, 40)}  controller ${safe(m.controller, 42)}`);
        out(`release ${safe(m.pkg, 40)} ${safe(m.release.version, 32)} → ${m.verdict} (tx ${safe(m.release.tx, 66)})`);
        out(`sig     ${m.signatureValid ? "valid" : "INVALID"} — SLH-DSA-SHA2-128s checked on this machine against key #${m.release.keyIndex} ${safe(m.key?.keyHash ?? "(missing)", 66)}`);
        out(`keys    ${m.keyChain.map((k, i) => `#${i} ${k}`).join(", ")}`);
        if (m.release.yanked) out(`YANKED  ${safe(m.release.yanked.reason, 280)} (tx ${safe(m.release.yanked.tx, 66)})`);
        if (m.newer) out(`newer   ${safe(m.newer, 32)} is published`);
      }
      out("");
      const code = exitCodeOf(r.verdict, pinned !== null);
      out(RESULT_WORDS[code === 3 ? "match-unpinned" : r.verdict]);
      out("note    The contract does not verify SLH-DSA; this tool did, locally.");
      return code;
    }
    case "selftest": {
      const k = slh_dsa_sha2_128s.keygen();
      const data = enc.encode(`hypt selftest ${Date.now()}`);
      const d = await sha256(data);
      const m = releaseMessage({ chainId: 99901, registry: "0x0000000000000000000000000000000000000001", name: "selftest", version: "1.0.0", sha256: d });
      const sig = slh_dsa_sha2_128s.sign(enc.encode(m), k.secretKey);
      const flipped = data.slice();
      flipped[0] ^= 1;
      const m2 = releaseMessage({ chainId: 99901, registry: "0x0000000000000000000000000000000000000001", name: "selftest", version: "1.0.0", sha256: await sha256(flipped) });
      const badSig = sig.slice();
      badSig[100] ^= 1;
      const results = [verifySig(sig, m, k.publicKey) === true, verifySig(sig, m2, k.publicKey) === false, verifySig(badSig, m, k.publicKey) === false];
      out(`sign+verify ${results[0] ? "ok" : "FAILED"}; flipped file byte refused ${results[1] ? "ok" : "FAILED"}; flipped signature byte refused ${results[2] ? "ok" : "FAILED"}`);
      return results.every(Boolean) ? 0 : 1;
    }
    default:
      out(HELP);
      return 2;
  }
}

const isMain = process.argv[1] && (import.meta.url === `file://${process.argv[1]}` || basename(process.argv[1]) === "hypt" || basename(process.argv[1]) === "hypt.mjs");
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      process.stderr.write(`hypt: ${safe(e.message, 400)}\n`);
      process.exit(2);
    },
  );
}
export { main };
