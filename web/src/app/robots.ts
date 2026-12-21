import type { MetadataRoute } from "next";
import { site, hidden } from "@/lib/site.json";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: ["*", "Googlebot", "Bingbot", "Applebot", "DuckDuckBot"].map(userAgent => ({
      userAgent, allow: "/", disallow: ["/api/", ...hidden],
    })),
    sitemap: site + "/sitemap.xml",
  };
}
