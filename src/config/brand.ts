// Single place to change project identity. Everything on the site reads from here.
// To publish the real contract address, replace the value of CA below. The header pill, the footer, the token page
// and every explorer link derive from it. Anything that is not a 0x + 40 hex address is treated as "not published yet".

/**
 * Contract address of $HYPT on Elysium, published by the owner on 10 Dec 2026. On chain: symbol HYPT, name "Hyper Quant"
 * (with a space; the brand stays "Hyperquant"), 18 decimals, 1,000,000,000 supply.
 */
const CA: string = "0x2972c285ba39709bda25f640300fe8d5c8451b2b";

/**
 * True once the domain points at this deployment. While false, the production *.vercel.app host is served as is (kept
 * out of search with noindex) instead of redirecting to a domain that does not serve the site.
 * 9 Dec 2026: usehyperquant.xyz serves this deployment (200 from Vercel; www redirects with 308), so the flag is on.
 */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const NAME = "Hyperquant";
const SHORT = "Hyperquant";
const SLUG = "hyperquant";
/** Shown upper case everywhere. The only place the ticker is written. */
const TICKER = "HYPT";
const DOMAIN = "usehyperquant.xyz";
/** X account of the project (https://x.com/use_hyperquant). Empty would hide every X link and meta tag. */
const X_HANDLE: string = "use_hyperquant";

export const BRAND = {
  name: NAME,
  short: SHORT,
  slug: SLUG,
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  tokenName: "Hyperquant",
  /** Name stored in the token contract itself, shown only where the on-chain name is quoted. */
  onChainTokenName: "Hyper Quant",
  slogan: "Publish software releases signed with SLH-DSA on Elysium.",
  tagline: "Anyone can check a download against the chain before running it.",
  /** Said early on every surface: what the product is, so the name is never read as a trading tool. */
  oneLine: `${NAME} ($${TICKER}): signed software releases on Elysium`,
  category: "Signed software releases",
  chainName: "Elysium",
  description: `${NAME} is a public registry of software releases on Elysium. Maintainers sign each release file with SLH-DSA (NIST FIPS 205, a hash-based signature) and record its sha256 in HyptReleaseRegistry; anyone can drop a download on the verify page or run "hypt verify" to check it against the chain. The signature is checked in your browser or the CLI, not in the contract. "Quant" refers to post-quantum cryptography.`,
  x: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
  hasX: X_HANDLE.length > 0,
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  // Public source repository (account id 334135195). The bare host would hide every link.
  github: "https://github.com/usehyperquant/hyperquant",
  ca: CA,
  /** Fallback address for private security reports. */
  securityEmail: `security@${DOMAIN}`,
} as const;

/** True once BRAND.github points at an actual repository, not the bare host. */
export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

// Public endpoint by default. An operator can point the site at a private RPC with ELYSIUM_RPC_URL (server) /
// NEXT_PUBLIC_ELYSIUM_RPC_URL (browser). Both are optional.
const PUBLIC_RPC = "https://rpc.elysium.kinetiq.xyz";

/*
 * Elysium facts checked from this machine on 9 Dec 2026: chain id 0x1863d (99901), gas token HYPE, head block ~20.9 M, the
 * public RPC answers CORS from any origin (the verify page reads it straight from the browser), eth_getLogs over wide ranges.
 * No Chainlink on Elysium, so nothing is priced in USD.
 */
export const CHAIN = {
  id: 99901,
  hex: "0x1863d",
  name: "Elysium",
  nativeSymbol: "HYPE",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || PUBLIC_RPC,
  /** Read fallback for the browser (the public host; a private endpoint, when set, is tried first). */
  fallbackRpc: PUBLIC_RPC,
  explorer: "https://elysium.kinetiq.xyz",
} as const;

/** wallet_addEthereumChain parameters: the gas token is named HYPE, never "Ether". */
export function addChainParams() {
  return {
    chainId: CHAIN.hex,
    chainName: CHAIN.name,
    rpcUrls: [CHAIN.publicRpc],
    blockExplorerUrls: [CHAIN.explorer],
    nativeCurrency: { name: CHAIN.nativeSymbol, symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
  };
}

/** RPC for server code: the private endpoint when set, else the public one. */
export function serverRpc() {
  return process.env.ELYSIUM_RPC_URL || process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || PUBLIC_RPC;
}

export const TOKEN = {
  get isLive() {
    return isAddress(BRAND.ca);
  },
  get explorerUrl() {
    return isAddress(BRAND.ca) ? explorerToken(BRAND.ca) : null;
  },
};

export function explorerAddress(address: string) {
  return `${CHAIN.explorer}/address/${address}`;
}
export function explorerToken(address: string) {
  return `${CHAIN.explorer}/token/${address}`;
}
export function explorerTx(hash: string) {
  return `${CHAIN.explorer}/tx/${hash}`;
}
export function shortAddress(address: string, head = 6, tail = 4) {
  if (address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/** Chart links: DEXTools (the owner's choice for charts), Elysium slug "elysium". */
export const DEXTOOLS_CHAIN = "elysium";
export function chartUrl(address: string): string | null {
  return isAddress(address) ? `https://www.dextools.io/app/en/${DEXTOOLS_CHAIN}/pair-explorer/${address.toLowerCase()}` : null;
}

/**
 * $HYPT was launched on Montra (montramarkets.xyz), checked on 10 Dec 2026: the creation tx 0xd3709fd5…5af1 calls the Montra
 * factory 0x38d3ef3a06d18fa3286fb5deafe611be725fcd15, the token is an EIP-1167 proxy of 0x10b0292f…f55f deployed by that
 * factory, and api.montramarkets.xyz/api/tokens/<CA> lists it (name "Hyper Quant", symbol HYPT, Uniswap v4 pool).
 * Hyperquant is not affiliated with Montra and never needs the token: registering, publishing, yanking and verifying all
 * work without it.
 */
export const LAUNCHPAD = {
  name: "Montra",
  tokenUrl: (address: string) => `https://montramarkets.xyz/token/${address.toLowerCase()}`,
} as const;

/** Launchpad link for the token, or null while the CA is not set. */
export function buyUrl(): string | null {
  return isAddress(BRAND.ca) && LAUNCHPAD.name ? LAUNCHPAD.tokenUrl(BRAND.ca) : null;
}
