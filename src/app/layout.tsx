import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Martian_Mono } from "next/font/google";
import { SiteFooter } from "@/components/site-footer";
import { Masthead } from "@/components/masthead";
import site from "@/lib/site.json";
import "./globals.css";

// Direction "Extrusion" (docs/DECISIONS.md D-005). Both OFL-1.1, self-hosted at build time by next/font.
// The width axis carries the voice: condensed for display, normal for text and data.
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
  variable: "--font-bricolage",
  display: "block",
  // Our own fallbacks, sized to these fonts' condensed and data widths, are in globals.css (D-018).
  adjustFontFallback: false,
});
const martian = Martian_Mono({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-martian",
  display: "block",
  adjustFontFallback: false,
});

// Absolute URLs for the link-preview image: production, each Vercel preview, and locally.
const host =
  process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_URL;
const origin = host ? `https://${host}` : `http://localhost:${process.env.PORT ?? 3000}`;

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  title: `${site.name} · ${site.thesis}`,
  description: site.thesis,
  openGraph: { title: site.name, description: site.thesis, type: "website" },
  twitter: { card: "summary_large_image", title: site.name, description: site.thesis },
};

export const viewport: Viewport = { themeColor: site.themeColor };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${martian.variable}`}>
      <body className="antialiased">
        <Masthead />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
