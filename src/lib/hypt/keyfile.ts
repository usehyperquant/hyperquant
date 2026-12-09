import { ALGORITHM, PUBLIC_KEY_BYTES, SECRET_KEY_BYTES } from "./message";
import { keyHashOf, toBytes } from "./slh";

/*
 * Encrypted maintainer key file, the same format in the browser (kept in IndexedDB, exported as a backup) and in the CLI
 * (a file on the maintainer's machine). The secret key is encrypted with AES-256-GCM under a key derived from the passphrase
 * with PBKDF2-HMAC-SHA256 (600,000 iterations), both through WebCrypto (browsers and Node 20+). The public key and its hash
 * stay readable so a file can be matched to a package without the passphrase. The site never receives this file.
 */

export type KeyFile = {
  format: "hypt-key-v1";
  algorithm: typeof ALGORITHM;
  publicKey: string; // 0x + 64 hex
  keyHash: string; // keccak256(publicKey), the value the registry stores
  kdf: { name: "PBKDF2-SHA256"; iterations: number; salt: string };
  cipher: { name: "AES-256-GCM"; iv: string };
  secretKey: string; // 0x + ciphertext (64 bytes + 16-byte tag)
  label: string;
  created: string;
};

export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 10;

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("WebCrypto is not available here.");
  return s;
};
const hx = (b: Uint8Array) => `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
const buf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

async function derive(passphrase: string, salt: Uint8Array, iterations: number) {
  const base = await subtle().importKey("raw", buf(new TextEncoder().encode(passphrase)), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: buf(salt), iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Additional data bound into the ciphertext: swapping the public key in the file breaks decryption. */
const aad = (publicKey: string) => new TextEncoder().encode(`hypt-key-v1:${publicKey.toLowerCase()}`);

export async function encryptKey(p: { publicKey: Uint8Array; secretKey: Uint8Array; passphrase: string; label?: string; iterations?: number }): Promise<KeyFile> {
  if (p.passphrase.length < MIN_PASSPHRASE) throw new Error(`Use a passphrase of at least ${MIN_PASSPHRASE} characters.`);
  if (p.publicKey.length !== PUBLIC_KEY_BYTES || p.secretKey.length !== SECRET_KEY_BYTES) throw new Error("Not an SLH-DSA-SHA2-128s key pair.");
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const iterations = p.iterations ?? PBKDF2_ITERATIONS;
  const key = await derive(p.passphrase, salt, iterations);
  const pub = hx(p.publicKey);
  const ct = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: buf(iv), additionalData: buf(aad(pub)) }, key, buf(p.secretKey)));
  return {
    format: "hypt-key-v1",
    algorithm: ALGORITHM,
    publicKey: pub,
    keyHash: keyHashOf(p.publicKey),
    kdf: { name: "PBKDF2-SHA256", iterations, salt: hx(salt) },
    cipher: { name: "AES-256-GCM", iv: hx(iv) },
    secretKey: hx(ct),
    label: (p.label ?? "").slice(0, 80),
    created: new Date().toISOString(),
  };
}

/** Checks the shape of a parsed key file; returns the reason it is refused, or null. */
export function checkKeyFile(v: unknown): string | null {
  const f = v as Partial<KeyFile> | null;
  if (!f || typeof f !== "object") return "Not a key file.";
  if (f.format !== "hypt-key-v1" || f.algorithm !== ALGORITHM) return "Not a HyperQuant SLH-DSA-SHA2-128s key file.";
  if (typeof f.publicKey !== "string" || !/^0x[0-9a-f]{64}$/i.test(f.publicKey)) return "Public key is malformed.";
  if (typeof f.keyHash !== "string" || keyHashOf(toBytes(f.publicKey)).toLowerCase() !== f.keyHash.toLowerCase()) return "keyHash does not match the public key.";
  if (!f.kdf || f.kdf.name !== "PBKDF2-SHA256" || !Number.isInteger(f.kdf.iterations) || f.kdf.iterations < 100_000 || f.kdf.iterations > 10_000_000) return "Unsupported key derivation settings.";
  if (typeof f.kdf.salt !== "string" || !/^0x[0-9a-f]{32}$/i.test(f.kdf.salt)) return "Salt is malformed.";
  if (!f.cipher || f.cipher.name !== "AES-256-GCM" || typeof f.cipher.iv !== "string" || !/^0x[0-9a-f]{24}$/i.test(f.cipher.iv)) return "Cipher settings are malformed.";
  if (typeof f.secretKey !== "string" || !/^0x[0-9a-f]{160}$/i.test(f.secretKey)) return "Encrypted secret key is malformed.";
  return null;
}

/** Decrypts the secret key; throws "Wrong passphrase or damaged file." when AES-GCM refuses. */
export async function decryptKey(f: KeyFile, passphrase: string): Promise<{ publicKey: Uint8Array; secretKey: Uint8Array }> {
  const bad = checkKeyFile(f);
  if (bad) throw new Error(bad);
  const key = await derive(passphrase, toBytes(f.kdf.salt), f.kdf.iterations);
  let sk: Uint8Array;
  try {
    sk = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: buf(toBytes(f.cipher.iv)), additionalData: buf(aad(f.publicKey)) }, key, buf(toBytes(f.secretKey))));
  } catch {
    throw new Error("Wrong passphrase or damaged file.");
  }
  const pk = toBytes(f.publicKey);
  // An SLH-DSA secret key carries its public key in the last 32 bytes (FIPS 205: SK.seed || SK.prf || PK.seed || PK.root).
  if (sk.length !== SECRET_KEY_BYTES || hx(sk.slice(32)) !== hx(pk)) throw new Error("The secret key does not belong to this public key.");
  return { publicKey: pk, secretKey: sk };
}
