import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";

export default function NotFound() {
  return (
    <>
      <PageHead kicker="404" title="Nothing was published at this address." />
      <div className="wrap sec-tight">
        <div className="btn-row">
          <Link href="/verify" className="btn btn-light">
            Verify a file
          </Link>
          <Link href="/packages" className="btn">
            Packages on chain
          </Link>
        </div>
      </div>
    </>
  );
}
