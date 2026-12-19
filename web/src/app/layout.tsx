import type { Metadata, Viewport } from "next";
import "./globals.css";
import { CookieBanner } from "@/components/CookieBanner";

const SITE_URL = "https://drive.f0undrteam.site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "f0undr Drive — Cloud Storage & File Sharing by f0undr Team",
    template: "%s | f0undr Drive",
  },
  description:
    "Self-hosted cloud file storage, nested folders, inline previews, and secure link sharing at drive.f0undrteam.site by f0undr Team.",
  authors: [{ name: "Muhammad Huzaifa Zahid (f0undr)", url: "https://f0undrteam.site" }],
  creator: "f0undr Team",
  publisher: "f0undr",
  applicationName: "f0undr Drive",
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "f0undr Drive",
    title: "f0undr Drive — Cloud Storage & File Sharing",
    description: "Store, organize, and share files securely at drive.f0undrteam.site by f0undr Team.",
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: ["/icon.svg"],
    apple: [{ url: "/icon.svg" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f6" },
    { media: "(prefers-color-scheme: dark)", color: "#131314" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{__html:'try{document.documentElement.dataset.theme=localStorage.getItem("drive-theme")||"system"}catch{}'}}/></head>
      <body className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
        {children}
        <CookieBanner />
      </body>
    </html>
  );
}
