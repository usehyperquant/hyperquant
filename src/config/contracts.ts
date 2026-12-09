import { isAddress } from "@/config/brand";
import deployment from "@/config/deployment.json";

/*
 * Hyperquant's own contract on Elysium (chain 99901).
 *   registry  HyptReleaseRegistry (+ internal library HyptVersion, inlined): package → controller + SLH-DSA key hash, strictly
 *             increasing versions with file sha256 and the signature in the event log, permanent yanks, key rotation with an
 *             optional endorsement by the previous key, two-step handover. No owner, admin, fee, funds or upgrade path.
 * The address lives in src/config/deployment.json (also baked into the hypt CLI by cli/build.mjs). Empty = not deployed yet.
 * Check a deployment with: npm run verify-deployment -- --index <registry> --index-tx <tx>
 */
type Deployed = { registry: string; block: number; tx: string };

const DEPLOYED: Deployed = { registry: deployment.registry, block: deployment.block, tx: deployment.tx };

/**
 * Local tests only: NEXT_PUBLIC_HYPT_TEST_CONTRACTS='{"registry":"0x…","block":1}' at build time points a second build at a
 * contract on an anvil chain. Never set it on Vercel.
 */
function testOverride(): Deployed | null {
  const raw = process.env.NEXT_PUBLIC_HYPT_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<Deployed>) };
    return isAddress(v.registry) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const registryLive = () => isAddress(CONTRACTS.registry);
export const CONTRACT_NAME = "HyptReleaseRegistry" as const;

/** The first package in the registry is the CLI itself; its tarballs are served from /releases/. */
export const CLI_PACKAGE = "hypt" as const;
export const cliTarballPath = (version: string) => `/releases/hypt-cli-${version}.tgz`;
