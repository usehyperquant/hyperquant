import { PageHead } from "@/components/site/PageHead";
import { Publisher } from "@/components/publish/Publisher";
import { BRAND, CHAIN } from "@/config/brand";
import { validName } from "@/lib/hypt/message";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/publish",
  title: `Publish a release | ${BRAND.name}`,
  description: `Register a package, sign releases with an SLH-DSA key made in your browser, yank, rotate keys and hand a package over on ${CHAIN.name}.`,
});

export default async function PublishPage({ searchParams }: { searchParams: Promise<{ package?: string | string[] }> }) {
  const raw = (await searchParams).package;
  return (
    <>
      <PageHead kicker="Maintainers" title="Sign and publish a release.">
        <p className="lead">
          Your SLH-DSA key is made and kept in this browser, encrypted with your passphrase; your wallet only sends the transactions and pays {CHAIN.nativeSymbol} gas. The
          same steps work from a terminal with the hypt CLI.
        </p>
      </PageHead>
      <div className="wrap sec-tight">
        <Publisher initialPackage={typeof raw === "string" && validName(raw) ? raw : null} />
      </div>
    </>
  );
}
