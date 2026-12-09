import { PageHead } from "@/components/site/PageHead";
import { VerifyPanel } from "@/components/verify/VerifyPanel";
import { BRAND, CHAIN } from "@/config/brand";
import { validName } from "@/lib/hypt/message";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/verify",
  title: `Verify a file | ${BRAND.name}`,
  description: `Check a download against HyptReleaseRegistry on ${CHAIN.name} before running it. The file is hashed and its SLH-DSA signature verified in your browser; no wallet needed.`,
});

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ package?: string | string[] }> }) {
  const raw = (await searchParams).package;
  const pkg = typeof raw === "string" && validName(raw) ? raw : null;
  return (
    <>
      <PageHead kicker="Verify · no wallet" title="Check a file before you run it.">
        <p className="lead">
          Your browser hashes the file, reads its release from {CHAIN.name} and verifies the SLH-DSA (FIPS 205) signature itself. The contract stores the record; it does not
          check signatures. Name the package you expect: a file only counts as verified for the package you meant.
        </p>
      </PageHead>
      <div className="wrap sec-tight">
        <VerifyPanel pinned={pkg} />
      </div>
    </>
  );
}
