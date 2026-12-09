import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { VerifyPanel } from "@/components/verify/VerifyPanel";
import { BRAND } from "@/config/brand";
import { validName } from "@/lib/hypt/message";
import { pageMeta } from "@/lib/seo";

type P = { params: Promise<{ name: string }> };

export async function generateMetadata({ params }: P) {
  const { name } = await params;
  if (!validName(name)) return {};
  return pageMeta({ path: `/package/${name}/verify`, title: `Verify a ${name} download | ${BRAND.name}`, description: `Check a file against the releases of the ${name} package, in your browser.` });
}

export default async function PackageVerifyPage({ params }: P) {
  const { name } = await params;
  // validName allows only [a-z0-9-], so the name is safe in titles, links and text.
  if (!validName(name)) notFound();
  return (
    <>
      <PageHead kicker={`Verify · package ${name}`} title={`Is this file a release of ${name}?`}>
        <p className="lead">
          The check is pinned to <span className="mono">{name}</span>: only its releases count. <Link href={`/package/${name}`}>See every release of {name}</Link>.
        </p>
      </PageHead>
      <div className="wrap sec-tight">
        <VerifyPanel pinned={name} lockPackage />
      </div>
    </>
  );
}
