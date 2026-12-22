import type { MetadataRoute } from "next";
import config from "@/lib/site.json";
const { site, hidden } = config;

export default function robots(): MetadataRoute.Robots {
  return {
    rules: ["*", "Googlebot", "Bingbot", "Applebot", "DuckDuckBot"].map(userAgent => ({
      userAgent, allow: "/", disallow: ["/api/", ...hidden],
    })),
    sitemap: site + "/sitemap.xml",
  };
}
