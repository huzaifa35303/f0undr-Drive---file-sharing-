import type { Metadata } from "next";
import config from "./site.json";
const { site, name, description, tag, topics, faq, logo } = config;
import keywords from "./keywords.json";

const title = name + " | " + tag;
const images = [site + "/social.png"];

export const homeMetadata: Metadata = {
  title: { absolute: title }, description, keywords: Object.values(keywords).flat(),
  alternates: { canonical: site + "/" },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
    other: { 'msvalidate.01': process.env.BING_SITE_VERIFICATION || '0D6F7AB8DB98D1888F875243169DBDB4' },
  },
  openGraph: { title, description, images, url: site + "/", type: "website", siteName: name },
  twitter: { card: "summary_large_image", title, description, images },
};

export const graph = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite", name, url: site, description,
      potentialAction: {
        "@type": "SearchAction", target: site + "/?q={search_term_string}",
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "ItemList", name: name + " guides",
      itemListElement: topics.map(([slug, name, description], index) => ({
        "@type": "SiteNavigationElement", position: index + 1, name, description, url: site + "/guide/" + slug,
      })),
    },
    {
      "@type": "WebApplication", name, url: site, description, image: site + logo,
      operatingSystem: "Windows, macOS, Linux, Android, iOS", applicationCategory: "UtilitiesApplication",
      creator: { "@type": "Organization", name: "f0undr Team", url: "https://f0undrteam.site", logo: site + logo },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@type": "FAQPage",
      mainEntity: faq.map(([name, text]) => ({
        "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text },
      })),
    },
  ],
};
