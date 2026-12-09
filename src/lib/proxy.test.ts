import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { BRAND, DOMAIN_LIVE } from "../config/brand";

const req = (host: string, path = "/verify?package=hypt") => new NextRequest(`https://${host}${path}`, { headers: { host } });

test("with the domain live, the production vercel.app host and www redirect to the domain with path and query kept", () => {
  assert.equal(DOMAIN_LIVE, true);
  const prev = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "production";
  try {
    for (const host of ["hyperquant.vercel.app", `www.${BRAND.domain}`]) {
      const r = proxy(req(host));
      assert.equal(r.status, 308);
      assert.equal(r.headers.get("location"), `${BRAND.url}/verify?package=hypt`);
    }
    // A path that looks like another host stays a path on the brand domain.
    assert.equal(new URL(proxy(req("hyperquant.vercel.app", "//evil.example/x")).headers.get("location")!).host, BRAND.domain);
  } finally {
    process.env.VERCEL_ENV = prev;
  }
});

test("preview deployments stay reachable but are marked noindex; the domain itself passes through", () => {
  const prev = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "preview";
  try {
    const r = proxy(req("hyperquant-git-x.vercel.app"));
    assert.notEqual(r.status, 308);
    assert.equal(r.headers.get("x-robots-tag"), "noindex");
    const d = proxy(req(BRAND.domain));
    assert.equal(d.headers.get("location"), null);
    assert.equal(d.headers.get("x-robots-tag"), null);
  } finally {
    process.env.VERCEL_ENV = prev;
  }
});
