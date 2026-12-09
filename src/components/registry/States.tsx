import Link from "next/link";
import { CHAIN } from "@/config/brand";
import { CONTRACT_NAME } from "@/config/contracts";
import { safeText } from "@/lib/hypt/text";

/** Shared empty and error states for every page that reads the registry. */
export function NotDeployed() {
  return (
    <div className="callout info" data-testid="not-deployed">
      <strong>{CONTRACT_NAME} is not deployed yet.</strong> Nothing has been registered or published on {CHAIN.name}, so there is nothing to list. This page fills from the
      chain once the contract is live. <Link href="/roadmap">What is built and what is next</Link>.
    </div>
  );
}

export function Unreachable({ error }: { error: string }) {
  return (
    <div className="callout warn" data-testid="unreachable">
      <strong>The chain could not be read just now.</strong> {safeText(error, 200)}. Nothing is shown rather than old or made-up data; reload in a moment.
    </div>
  );
}

export function ReadNote({ readAt, toBlock }: { readAt: number; toBlock: number }) {
  return (
    <p className="hint" style={{ marginTop: 14 }}>
      Read from {CHAIN.name} up to block {toBlock.toLocaleString("en-US")} at {new Date(readAt).toISOString().slice(11, 19)} UTC; refreshed every 20 seconds.
    </p>
  );
}
