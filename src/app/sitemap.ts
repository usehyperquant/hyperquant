import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";

const ROUTES = ["/", "/verify", "/packages", "/publish", "/cli", "/evidence", "/docs", "/docs/key-leak", "/roadmap", "/token"];

export default function sitemap(): MetadataRoute.Sitemap {
  return ROUTES.map((p) => ({ url: `${BRAND.url}${p === "/" ? "" : p}` }));
}
