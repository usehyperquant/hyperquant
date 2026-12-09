import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/docs/key-leak",
  title: `If a signing key leaks | ${BRAND.name}`,
  description: "What a maintainer does when an SLH-DSA signing key leaks or is lost: rotate, yank, tell users. What verifiers see at each step.",
});

export default function KeyLeakPage() {
  return (
    <>
      <PageHead kicker="Docs · key leak" title="If a signing key leaks.">
        <p className="lead">Three steps, all from the controlling wallet on the <Link href="/publish">publish page</Link> or with the hypt CLI. Do them in this order.</p>
      </PageHead>
      <div className="wrap sec-tight prose" style={{ maxWidth: 820 }}>
        <h2>1. Rotate to a new key</h2>
        <p>
          Make a new key, then call <span className="mono">rotateKey</span>. If you still trust the old key not to be in someone else&apos;s hands, endorse the new key with it.
          If it leaked, rotate <strong>without</strong> an endorsement: a leaked key should not vouch for anything. From then on the registry only accepts releases signed with
          the new key, and the leaked key can never be installed again.
        </p>
        <p>
          What verifiers see: releases signed with the new key show as <strong>unendorsed key</strong> (amber), never as verified, because the chain of keys is broken. That is
          the honest state: the only thing vouching for the new key is your wallet.
        </p>
        <h2>2. Yank what the leaked key may have signed</h2>
        <p>
          Yank every version published while the key may have been exposed, with a short reason (up to 280 bytes). A yank is permanent and public: every verify of those files
          turns red with your reason, in the browser and in the CLI.
        </p>
        <h2>3. Tell your users</h2>
        <p>Say which versions you yanked and the new key&apos;s hash (shown on your package page). Ask them to run the verify again on anything they downloaded.</p>
        <h2>If the controlling wallet leaks</h2>
        <p>
          Hand the package to a fresh account with <span className="mono">transferPackage</span> and accept from that account, before the thief does. Whoever controls the
          wallet can rotate keys and publish; that is why the controller belongs in a hardware wallet.
        </p>
      </div>
    </>
  );
}
