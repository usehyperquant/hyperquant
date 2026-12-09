// Builds the publishable hypt CLI tarball:
//   node cli/build.mjs            -> cli/dist/hypt-cli-<version>.tgz (+ prints its sha256)
// 1. esbuild bundles cli/hypt.mjs with @noble/post-quantum and @noble/hashes into ONE file (no runtime dependencies), with the
//    registry address and start block from src/config/deployment.json baked in as defaults.
// 2. `npm pack` packs that file, a package.json and the MIT LICENSE. npm pack fixes file times, so the same sources give
//    the same tarball bytes; the sha256 printed here is what the maintainer signs and publishes on chain.
//   node cli/build.mjs --release  -> also copies it to public/releases/ (refused before the registry is deployed, and refused
//                                   when that version's file already exists with other bytes), so /verify can fetch the exact
//                                   bytes the maintainer signed. Commit the file together with the publish.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const P = (u) => fileURLToPath(u);
const dist = new URL("dist/", import.meta.url);
const src = readFileSync(new URL("hypt.mjs", import.meta.url), "utf8");
const version = /export const VERSION = "([0-9]+\.[0-9]+\.[0-9]+)"/.exec(src)?.[1];
if (!version) throw new Error("VERSION not found in cli/hypt.mjs");
const dep = JSON.parse(readFileSync(new URL("src/config/deployment.json", root), "utf8"));
const registry = /^0x[0-9a-fA-F]{40}$/.test(dep.registry) ? dep.registry.toLowerCase() : "";

rmSync(dist, { recursive: true, force: true });
mkdirSync(new URL("pkg/", dist), { recursive: true });
const patched = src.replace(/registry: "", fromBlock: 0 \}/, `registry: "${registry}", fromBlock: ${registry ? Number(dep.block) : 0} }`);
const tmp = new URL("pkg/.entry.mjs", dist);
writeFileSync(tmp, patched);
await build({
  entryPoints: [P(tmp)],
  absWorkingDir: P(root),
  outfile: P(new URL("pkg/hypt.mjs", dist)),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  legalComments: "eof",
  nodePaths: [P(new URL("node_modules/", root))],
  logLevel: "warning",
});
rmSync(tmp);
let out = readFileSync(new URL("pkg/hypt.mjs", dist), "utf8").replace(/^#!.*\n/gm, "");
writeFileSync(new URL("pkg/hypt.mjs", dist), "#!/usr/bin/env node\n" + out, { mode: 0o755 });
writeFileSync(
  new URL("pkg/package.json", dist),
  JSON.stringify(
    {
      name: "hypt-cli",
      version,
      description: "Sign software releases with SLH-DSA (FIPS 205) and check downloads against HyptReleaseRegistry on Elysium.",
      license: "MIT",
      type: "module",
      bin: { hypt: "hypt.mjs" },
      files: ["hypt.mjs", "LICENSE"],
      engines: { node: ">=20.19" },
    },
    null,
    2,
  ) + "\n",
);
copyFileSync(new URL("LICENSE", root), new URL("pkg/LICENSE", dist));
execFileSync("npm", ["pack", "--silent", "--pack-destination", P(dist)], { cwd: P(new URL("pkg/", dist)), stdio: ["ignore", "ignore", "inherit"] });
const tgz = readdirSync(dist).find((f) => f.endsWith(".tgz"));
const bytes = readFileSync(new URL(tgz, dist));
console.log(JSON.stringify({ file: `cli/dist/${tgz}`, version, bytes: bytes.length, sha256: "0x" + createHash("sha256").update(bytes).digest("hex"), registry: registry || null }));
if (process.argv.includes("--release")) {
  if (!registry) {
    console.error("refused: src/config/deployment.json has no registry yet, so this tarball would point at nothing.");
    process.exit(2);
  }
  const rel = new URL("public/releases/", root);
  mkdirSync(rel, { recursive: true });
  const target = new URL(tgz, rel);
  let existing = null;
  try {
    existing = readFileSync(target);
  } catch {
    // first copy
  }
  if (existing && !existing.equals(bytes)) {
    console.error(`refused: public/releases/${tgz} already exists with different bytes. Bump VERSION in cli/hypt.mjs instead.`);
    process.exit(2);
  }
  copyFileSync(new URL(tgz, dist), target);
  console.log(`copied to public/releases/${tgz}`);
}
