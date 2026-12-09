# Hyperquant

Hyperquant ($HYPT) is a public registry of signed software releases on Elysium. A maintainer signs each release file with
SLH-DSA (the hash-based signature in NIST FIPS 205) and records the file's sha256 and the signature in a small contract;
anyone who downloads the file can check it against the chain before running it, in the browser or with the `hypt` CLI.
The signature is verified on the downloader's machine, not in the contract. "Quant" refers to post-quantum cryptography:
this is not a trading tool, and it has no link to any other project with a similar name.

Publish software releases signed with SLH-DSA on Elysium. Anyone can check a download against the chain before running it.

Source: https://github.com/usehyperquant/hyperquant · Site: https://usehyperquant.xyz · X: https://x.com/use_hyperquant

## Read this before anything else

This repository is the working code behind https://usehyperquant.xyz.

- **What runs today.** The site (verify page, package pages, maintainer console, evidence page), the `HyptReleaseRegistry`
  contract with its tests, and the `hypt` CLI. SLH-DSA-SHA2-128s keys are made in the browser or the CLI and encrypted
  with the maintainer's passphrase (PBKDF2-SHA256 600,000 rounds, AES-256-GCM); the site never receives a secret key.
- **The contract is live on Elysium.** `HyptReleaseRegistry` is at `0xe9c7c5599056805ed664fb841b82ef9b7724f527` (block
  20,980,947), with its source matched on Sourcify and on the Elysium explorer. No release is published yet, so the
  one-click check on `/verify` says "no release published yet" until the first real publish of the `hypt` CLI. No page
  shows sample data in the meantime.
- **What the contract does and does not do.** It records package name → controlling account → hash of the current
  signing key, strictly increasing versions with the file sha256 and the 7,856-byte signature (in the event log),
  permanent yanks with a reason, key rotation (optionally endorsed by the previous key) and a two-step handover. It does
  not verify SLH-DSA, and it has no owner, admin, fee, funds or upgrade path.
- **What is planned and not built.** Stage 2: a GitHub Action that publishes from CI, and a DNS TXT namespace that ties
  a package name to a domain. Stage 3: k-of-n maintainers and a paid CI webhook. Both are planned only.
- **What nothing here claims.** The registry proves which key and which account published a file, not that the file is
  harmless or that the maintainer is honest. SLH-DSA is designed to resist attacks from large quantum computers; no
  claim is made beyond what FIPS 205 specifies. $HYPT has no promised value.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages and API routes (Next.js App Router): `/verify`, `/packages`, `/package/[name]`, `/publish`, `/cli`, `/evidence`, `/docs`, `/roadmap`, `/token`, `/api/proof`, `/api/registry`, `/api/health`, `/llms.txt`. |
| `src/components/` | Interface components: verify panel, maintainer console, wallet dialog, home motion. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `deployment.json` (the registry address, also baked into the CLI) and `contracts.ts`. |
| `src/lib/hypt/` | Signed messages, SLH-DSA wrappers, key files, registry log reader, verdicts, NIST vectors and their tests. |
| `src/lib/` | Relay RPC with rate limits, transaction fees, chain reads. |
| `cli/` | `hypt.mjs` (the CLI, one file), its tests, and `build.mjs` (reproducible npm tarball). |
| `contracts/` | Solidity sources (`src/`) and Foundry tests (`test/`): unit, fuzz, invariant and an Elysium fork test. |
| `scripts/` | `verify-deployment` and the contract artifact builder. |
| `public/` | Static images, wallet logos and, once published, the CLI tarballs in `releases/`. |

## Run the tests

Node.js 20.19 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test --no-match-contract Fork
forge test --match-contract Fork --fork-url https://rpc.elysium.kinetiq.xyz
```

### What was checked for this snapshot

9 Dec 2026 (UTC), Node.js 25.8.2, forge 1.5.1:

- `npm run typecheck` exit 0; `npm test` 68 pass / 0 fail. These include the NIST ACVP known-answer vectors for
  SLH-DSA-SHA2-128s (10 keyGen, 14 sigVer of which 12 must be refused, 3 deterministic sigGen), one-byte tamper checks
  on file and signature, key-file round trips, the verdict rules (unendorsed key never "verified", the strictest outcome
  across packages wins), the CLI's control-character filter and exit codes, and the same signed bytes from the site
  library, the CLI and the contract.
- `next build`: 26 routes (the localhost-only deploy page was removed once the registry was live and verified).
- `forge test`: 29 unit and fuzz tests, 2 invariants, 1 fork test against Elysium. Measured execution gas on the fork:
  registerPackage 210,419; first publish 183,993; next publish 159,007; yank 9,803; endorsed rotation 154,979.
  Deployment: 1,691,651 gas, 7,615 bytes of creation code. The bytecode uses no PUSH0, MCOPY, TLOAD or TSTORE (Elysium
  runs Paris rules); a test walks the opcodes to check this.
- A local end-to-end run on anvil (chain id 99901, Paris): the real CLI registered, signed, published, rotated and yanked;
  the browser suite (21 checks) verified the published CLI tarball in one click (green), the same file with one byte
  changed (red), an unendorsed key (amber), an unpinned match (blue), created a key and published and yanked from the
  browser wallet, and ran the NIST vectors in the browser (27/27).
- The mainnet deployment (9 Dec 2026): `HyptReleaseRegistry` at `0xe9c7c5599056805ed664fb841b82ef9b7724f527`, tx
  `0x55a7af5cd141084c3f8ba19169765a96150602c234f8427605d90b4782a49df1`, block 20,980,947. The receipt says status 1,
  1,692,127 gas at 0.5014 gwei (0.000848 HYPE). `npm run verify-deployment` printed MATCH (runtime byte for byte, creation
  input exactly this build). Sourcify: match on runtime and creation
  (https://repo.sourcify.dev/99901/0xe9c7c5599056805ed664fb841b82ef9b7724f527); the Elysium explorer answered
  "Pass - Verified".
- `npm run cli:release` built `public/releases/hypt-cli-0.1.0.tgz` with that registry baked in: 23,878 bytes, sha256
  `867be16c357e3e89e594abb8e153f96c8e748359a619220d33efd9be22a2c374`, the same bytes on a second build.
- Not run yet: a publish on mainnet. No package is registered and no release is published at this snapshot.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:4940. With no configuration the site reads the public Elysium RPC; until a registry address is set
in `src/config/deployment.json`, registry pages say "not deployed yet". Optional variables: `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`
(32 hex characters; without it WalletConnect shows "Not configured on this site yet") and `ELYSIUM_RPC_URL` /
`NEXT_PUBLIC_ELYSIUM_RPC_URL` (an `https://` RPC endpoint).

## The hypt CLI

```
node cli/hypt.mjs help
npm run cli:build        # cli/dist/hypt-cli-<version>.tgz, one dependency-free file, same bytes on every build
```

`hypt verify <file> --package <name>` exit codes:

| Code | Meaning |
|---|---|
| 0 | Verified: the file is a release of the package you named, the signature holds, it is not yanked, and every key rotation up to its key was endorsed. |
| 1 | Not OK: not found, yanked, bad signature, or a key rotated without a valid endorsement. |
| 2 | Usage or input/output error. |
| 3 | Match, but no `--package` was given. Every matching package and its controller is printed. Never a pass. |

Every string read from the chain (package names, versions, yank reasons) is printed with control characters replaced, so
it cannot move the cursor or change the terminal's colours. The CLI never holds an EVM key: `hypt calldata …` prints the
`to` and `data` for any wallet to send.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| HyptReleaseRegistry | `0xe9c7c5599056805ed664fb841b82ef9b7724f527` | [elysium.kinetiq.xyz](https://elysium.kinetiq.xyz/address/0xe9c7c5599056805ed664fb841b82ef9b7724f527) · [Sourcify](https://repo.sourcify.dev/99901/0xe9c7c5599056805ed664fb841b82ef9b7724f527) |

`HyptReleaseRegistry` (with the internal library `HyptVersion`) stores, per package: controller, key hashes in order,
releases (version, sha256, key index, time, yank time) and a pending controller. Names are 2–40 characters of `a–z`,
`0–9` and single hyphens; public keys are exactly 32 bytes; signatures exactly 7,856 bytes; versions are
`MAJOR.MINOR.PATCH` and must strictly increase; a retired key can never be installed again. It has no owner, no admin,
no fee, no upgrade path and holds no funds. Compiler: solc 0.8.28, via-IR, 200 runs, EVM version paris, no metadata hash.

## Verify a deployment

```
npm run verify-deployment -- --index <registry address> --index-tx <deployment tx hash>
```

The script compares the creation code and runtime on Elysium with the build in this repository, calls
`parseVersion("1.2.3")` and `packageCount()`, and prints MATCH or the first difference. Set `VERIFY_RPC_URL` to use
another RPC.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Elysium |
| Chain ID | 99901 |
| Currency | HYPE |
| RPC | https://rpc.elysium.kinetiq.xyz |
| Explorer | https://elysium.kinetiq.xyz |

The site offers to add it when you connect.

## Data sources and limits

- **Elysium RPC only.** The verify page reads the registry's logs straight from the browser to the RPC (the public RPC
  allows any origin), so the site's server is not in the trust path of a verdict. List pages, `/evidence` and
  `/api/proof` read through the server, cached for 20 seconds; a failed read is never cached and shows as an error,
  not as old data.
- **Gas and fees** on `/evidence` come from transaction receipts (gas used × effective gas price). Elysium has no price
  feed here, so nothing is shown in USD.
- **The relay** (`/api/rpc`) forwards only reads and gas estimates for known contracts, with a per-visitor budget, and
  never sends a transaction.

## Token

$HYPT is the Hyperquant token on Elysium. Contract address: `0x2972c285ba39709bda25f640300fe8d5c8451b2b`
(name in the contract "Hyper Quant", 18 decimals, launched on Montra), the same address shown on
https://usehyperquant.xyz/token and by [@use_hyperquant](https://x.com/use_hyperquant); any other address is not ours.
It has no promised value, and nothing on the site needs it. Token features (a verified domain namespace and a paid CI
webhook, both paid in $HYPT) are a Concept until they ship.

## Deploy your own

1. Import the repository into a Next.js host (preset Next.js, root `./`). Optional environment variables:

   | Variable | What it is for | Format |
   |---|---|---|
   | `ELYSIUM_RPC_URL` | Server reads | `https://…` |
   | `NEXT_PUBLIC_ELYSIUM_RPC_URL` | Browser reads (verify page) | `https://…`, must allow your origin |
   | `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
   | `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared rate-limit counters | REST URL and token of a Redis-compatible store |
   | `STORE_KEY_PREFIX` | Key prefix in that store | short text ending in `:` |

2. Deploy the contract from your own wallet: send a contract-creation transaction whose data is the `creation` field of
   `contracts.HyptReleaseRegistry` in `src/lib/contracts/artifacts.json` (no constructor arguments), or run
   `forge create src/HyptReleaseRegistry.sol:HyptReleaseRegistry` in `contracts/` with the same compiler settings.
3. Put the address, block and transaction hash into `src/config/deployment.json`, run `npm run verify-deployment`, then
   `npm run cli:release` (builds the CLI with that address and copies the tarball to `public/releases/`).
4. Register the package `hypt` and publish the tarball's version from `/publish` (or with the CLI), commit the tarball,
   deploy, and check `/` 200, `/api/health` (`ok: true`), `/api/proof`, and the one-click check on `/verify`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and
`bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected
and actual behavior and minimal steps. Keep private keys, seed phrases, key files, passphrases and environment values out
of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the
**Security** tab of this repository and choose **Report a vulnerability**. The contract, the CLI, the verify logic, the API
routes and transaction building are in scope; wallets, RPC providers and explorers are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Self-hosted fonts: Inter and Geist Mono,
under the SIL Open Font License (`src/fonts/OFL-*.txt`). Wallet logos in `public/wallets/` belong to their projects and are
used only to identify the wallet. The NIST ACVP test vectors in `src/lib/hypt/kat/` are public test data from NIST.
SLH-DSA comes from the `@noble/post-quantum` npm package (MIT). NIST is named only as the publisher of FIPS 205; it has
not reviewed or endorsed this project. The Hyperquant name, logo and artwork belong to the project and are not licensed
for reuse as a brand.
