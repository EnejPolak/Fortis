import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Inter, Libre_Baskerville } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import "./globals.css";
import { AddToCartFeedbackProvider } from "@/components/cart/AddToCartFeedback";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { CartProvider } from "@/components/cart/CartProvider";
import { CatalogProvider } from "@/components/catalog/CatalogProvider";
import { AuthRecoveryBridge } from "@/components/auth/AuthRecoveryBridge";
import { CookieConsent } from "@/components/cookie-consent/CookieConsent";
import { Navbar } from "@/components/navbar/Navbar";
import { SiteJsonLd } from "@/components/seo/SiteJsonLd";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site-brand";
import { getMetadataBase, isSearchIndexableDeployment } from "@/lib/site";

const FAVICON_IMAGE = "/fortis-favicon.png";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const libreBaskerville = Libre_Baskerville({
  variable: "--font-libre-baskerville",
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: getMetadataBase(),
  title: {
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  // Storefront is not a PWA — only /admin/ ships a web manifest + SW.
  appleWebApp: {
    capable: false,
  },
  keywords: [
    "Fortis",
    "nišna parfumerija",
    "niche perfume",
    "parfumi Ljubljana",
    "parfumerija",
    "svetovanje parfumi",
    "kolekcija parfumov",
  ],
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "perfume",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: FAVICON_IMAGE, sizes: "256x256", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    shortcut: FAVICON_IMAGE,
  },
  verification: {
    google: "wdfYRNTPeFt3kF60B7EzfC973OBpScNVlR9IDkDnaGU",
  },
  robots: isSearchIndexableDeployment()
    ? {
        index: true,
        follow: true,
        googleBot: {
          index: true,
          follow: true,
          "max-image-preview": "large",
          "max-snippet": -1,
          "max-video-preview": -1,
        },
      }
    : { index: false, follow: false },
  openGraph: {
    type: "website",
    locale: "sl_SI",
    url: "/",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/fortis.png",
        width: 1200,
        height: 630,
        alt: SITE_NAME,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    images: ["/fortis.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="sl">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${libreBaskerville.variable} antialiased`}
      >
        <SiteJsonLd />
        <AuthRecoveryBridge />
        <CatalogProvider>
          <CartProvider>
            <AddToCartFeedbackProvider>
              <Navbar />
              {children}
              <CartDrawer />
              <CookieConsent />
            </AddToCartFeedbackProvider>
          </CartProvider>
        </CatalogProvider>
        <Analytics />
      </body>
    </html>
  );
}
