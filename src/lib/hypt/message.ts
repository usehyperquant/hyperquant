/*
 * The exact bytes a HyperQuant maintainer signs. Mirrors HyptReleaseRegistry.releaseMessage / rotationMessage and the CLI
 * (cli/hypt.mjs builds the same strings; message.test.ts pins them against the contract's own output for a fixed address).
 * UTF-8, newline separated, lower-case hex, no 0x on hashes, 0x on the registry address.
 */

export const SIGNATURE_BYTES = 7856;
export const PUBLIC_KEY_BYTES = 32;
export const SECRET_KEY_BYTES = 64;
export const ALGORITHM = "SLH-DSA-SHA2-128s" as const;

const hex = (h: string) => h.replace(/^0x/, "").toLowerCase();

export function releaseMessage(p: { chainId: number; registry: string; name: string; version: string; sha256: string }): string {
  return `HYPT-RELEASE-V1\nchain:${p.chainId}\nregistry:${p.registry.toLowerCase()}\npackage:${p.name}\nversion:${p.version}\nsha256:${hex(p.sha256)}\n`;
}

export function rotationMessage(p: { chainId: number; registry: string; name: string; fromKeyIndex: number; fromKeyHash: string; toKeyHash: string }): string {
  return `HYPT-ROTATE-V1\nchain:${p.chainId}\nregistry:${p.registry.toLowerCase()}\npackage:${p.name}\nfrom-key:${p.fromKeyIndex}:${hex(p.fromKeyHash)}\nto-key:${hex(p.toKeyHash)}\n`;
}

/** Same rule as HyptReleaseRegistry.validName. */
export function validName(name: string): boolean {
  return /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){1,39}$/.test(name);
}

/** Same rule as HyptVersion.parse: returns the packed value, or null when the contract would revert. */
export function parseVersion(text: string): bigint | null {
  if (text.length < 5 || text.length > 32) return null;
  const m = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.exec(text);
  if (!m) return null;
  const parts = m.slice(1).map((x) => BigInt(x));
  if (parts.some((x) => x > 0xffffffffn)) return null;
  return (parts[0] << 64n) | (parts[1] << 32n) | parts[2];
}

export function versionText(packed: bigint): string {
  return `${packed >> 64n}.${(packed >> 32n) & 0xffffffffn}.${packed & 0xffffffffn}`;
}
