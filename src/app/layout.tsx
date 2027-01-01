import type { Metadata, Viewport } from "next";
import { Manrope, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { getCurrentUser } from "@/lib/auth";
import { ToastProvider } from "@/components/providers/toast";
import { ACCENTS } from "@/lib/constants";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space",
  display: "swap",
});

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "DEAL HUNT — Find the deal. Keep the savings.",
    template: "%s · DEAL HUNT",
  },
  description:
    "DEAL HUNT compares verified offers across connected retailers, shows price history built from recorded price points and alerts you when the price is right.",
  applicationName: "DEAL HUNT",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "DEAL HUNT — Find the deal. Keep the savings.",
    description:
      "Compare verified offers, track price history and set target-price alerts across 19 shopping departments.",
    siteName: "DEAL HUNT",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "DEAL HUNT — Find the deal. Keep the savings.",
    description: "Verified price comparison, price history and target-price alerts.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#070a08" },
    { media: "(prefers-color-scheme: light)", color: "#f2f5f2" },
  ],
};

const VALID_THEMES = new Set(["dark", "light", "system"]);
const VALID_DENSITIES = new Set(["comfortable", "compact"]);
const VALID_ACCENTS = new Set(ACCENTS.map((a) => a.id as string));

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const prefs = user?.preferences;
  const theme = prefs && VALID_THEMES.has(prefs.theme) ? prefs.theme : "dark";
  const accent = prefs && VALID_ACCENTS.has(prefs.accent) ? prefs.accent : "green";
  const density = prefs && VALID_DENSITIES.has(prefs.density) ? prefs.density : "comfortable";
  const reducedMotion = prefs?.reducedMotion ? "true" : "false";

  return (
    <html
      lang="en"
      data-theme={theme}
      data-accent={accent}
      data-density={density}
      data-reduced-motion={reducedMotion}
      className={`${manrope.variable} ${spaceGrotesk.variable}`}
      suppressHydrationWarning
    >
      <body>
        <a
          href="#main-content"
          className="sr-only z-[100] rounded-lg bg-accent px-4 py-2 font-bold text-on-accent focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to main content
        </a>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
