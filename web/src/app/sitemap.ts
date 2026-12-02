import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://drive.f0undrteam.site";
  const lastModified = new Date("2026-12-02");
  return [
    { url: base, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/privacy`, lastModified, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/terms`, lastModified, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/refund`, lastModified, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/cookie-policy`, lastModified, changeFrequency: "monthly", priority: 0.4 },
  ];
}
