import type { MetadataRoute } from "next";
import config from "@/lib/site.json";
const { site, topics, extra } = config;

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: site + "/", changeFrequency: "daily", priority: 1 },
    ...topics.map(([slug], i) => ({
      url: site + "/guide/" + slug, changeFrequency: "weekly" as const,
      priority: [0.95, 0.9, 0.9, 0.85, 0.85, 0.8][i],
    })),
    ...extra.map(path => ({ url: site + "/" + path, changeFrequency: "monthly" as const, priority: 0.5 })),
  ];
}
