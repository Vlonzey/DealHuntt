import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DEAL HUNT — Find the deal. Keep the savings.",
    short_name: "DEAL HUNT",
    description: "Compare prices across retailers, track price history and get alerted when the price is right.",
    start_url: "/",
    display: "standalone",
    background_color: "#070a08",
    theme_color: "#c8ff3d",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
