import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { CONTRACTS, registryLive } from "@/config/contracts";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.oneLine}. ${BRAND.slogan} ${BRAND.tagline} A maintainer registers a package name with the hash of an SLH-DSA-SHA2-128s public key (NIST FIPS 205, a hash-based signature), signs each release file, and publishes the file's sha256 and the 7,856-byte signature to HyptReleaseRegistry on ${CHAIN.name}. Versions must strictly increase; a release can be yanked (permanent, with a public reason); the signing key can be rotated, optionally endorsed by the previous key; a package can be handed to another account in two steps. The contract never verifies SLH-DSA: the signature is checked in the browser (/verify) and in the hypt CLI. The registry has no owner, admin, fee, funds or upgrade path. "Quant" refers to post-quantum cryptography; ${BRAND.name} is not a trading tool. The token is not needed for any of this; ${BRAND.symbol} token features are a Concept.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), gas HYPE`,
    `Verify a file (no wallet): ${BRAND.url}/verify  (one-click proof with the published hypt CLI tarball)`,
    `Packages: ${BRAND.url}/packages and ${BRAND.url}/package/<name>`,
    `Publish (maintainers, wallet): ${BRAND.url}/publish`,
    `CLI: ${BRAND.url}/cli  (hypt verify <file> --package <name>; exit 0 verified, 1 not ok, 3 match without --package)`,
    `Evidence (transactions and gas read from receipts): ${BRAND.url}/evidence`,
    `Key leak procedure: ${BRAND.url}/docs/key-leak`,
    `Roadmap (planned items are labelled planned): ${BRAND.url}/roadmap`,
    `Proof of deployment: ${BRAND.url}/api/proof`,
    `Health: ${BRAND.url}/api/health`,
    ...(registryLive()
      ? [
          `HyptReleaseRegistry: ${CONTRACTS.registry} on ${CHAIN.name} (chain ${CHAIN.id}), deployed in block ${CONTRACTS.block} by tx ${CONTRACTS.tx}`,
          `HyptReleaseRegistry source (Sourcify): https://repo.sourcify.dev/${CHAIN.id}/${CONTRACTS.registry}`,
        ]
      : ["HyptReleaseRegistry: not deployed yet"]),
    `${BRAND.symbol} token: ${TOKEN.isLive ? `${BRAND.ca} (${TOKEN.explorerUrl}), the only address of the token` : "address not published yet"}`,
    ...(hasGithub ? [`Source: ${BRAND.github}`] : []),
    ...(BRAND.hasX ? [`X: ${BRAND.x}`] : []),
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
