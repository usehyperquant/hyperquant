import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { keccak256, toHex } from "viem";
import { PUBLIC_KEY_BYTES, SIGNATURE_BYTES } from "./message";

/*
 * SLH-DSA-SHA2-128s (NIST FIPS 205) from @noble/post-quantum, pure interface, empty context. Signing is randomized by the
 * library (hedged); verification is deterministic. Everything here runs on the caller's machine: in the browser or in the CLI.
 */

const enc = new TextEncoder();

export const toBytes = (h: string): Uint8Array => {
  const s = h.replace(/^0x/, "");
  if (s.length % 2 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error("bad hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
};

export const keyHashOf = (publicKey: Uint8Array): `0x${string}` => keccak256(publicKey);

export function keygen(seed?: Uint8Array) {
  const k = slh_dsa_sha2_128s.keygen(seed);
  return { publicKey: k.publicKey, secretKey: k.secretKey, keyHash: keyHashOf(k.publicKey) };
}

export function sign(message: string | Uint8Array, secretKey: Uint8Array): Uint8Array {
  const m = typeof message === "string" ? enc.encode(message) : message;
  return slh_dsa_sha2_128s.sign(m, secretKey);
}

/** False for any malformed input as well as for a signature that does not verify (never throws). */
export function verify(signature: Uint8Array, message: string | Uint8Array, publicKey: Uint8Array): boolean {
  if (signature.length !== SIGNATURE_BYTES || publicKey.length !== PUBLIC_KEY_BYTES) return false;
  const m = typeof message === "string" ? enc.encode(message) : message;
  try {
    return slh_dsa_sha2_128s.verify(signature, m, publicKey);
  } catch {
    return false;
  }
}

export const hexOf = (b: Uint8Array) => toHex(b);
