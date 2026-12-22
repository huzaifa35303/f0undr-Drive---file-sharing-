import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "f0undr Drive",
    short_name: "Drive",
    description: "Secure cloud file storage, previews, and link sharing.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f7f6",
    theme_color: "#f7f7f6",
    icons: [
      { src: "/drive-192.png", sizes: "192x192", type: "image/png" },
      { src: "/drive-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
