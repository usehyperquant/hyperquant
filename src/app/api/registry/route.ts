import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { getIndex } from "@/lib/server/registry";
import { ok } from "@/lib/server/respond";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/registry: every package with its keys, releases (sha256, version, key index, signature, tx, yank) and handovers,
 * as read from HyptReleaseRegistry's event log (memoised 20 s, single flight). Verify signatures yourself: this endpoint is a
 * convenience copy of public chain data, not an authority.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "registry", 20, 600))) return tooMany();
  const state = await getIndex();
  if (state.status === "not-deployed") return ok({ status: "not deployed yet", packages: [] }, 30);
  if (state.status === "unreachable") return NextResponse.json({ status: "unreachable", error: state.error }, { status: 503, headers: { "cache-control": "no-store" } });
  return ok({ status: "ok", readAt: state.readAt, ...state.index }, 15);
}
