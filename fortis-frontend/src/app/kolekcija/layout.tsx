import type { Metadata } from "next";
import { KolekcijaJsonLd } from "@/components/seo/KolekcijaJsonLd";
import { SITE_NAME } from "@/lib/site-brand";

const DESCRIPTION =
  "Kolekcija nišnih parfumov v Fortis Niche Atelier v Ljubljani. Prebrskaj znamke, dišave in najdi svoj naslednji parfum.";

export const metadata: Metadata = {
  title: "Kolekcija",
  description: DESCRIPTION,
  alternates: { canonical: "/kolekcija" },
  openGraph: {
    title: `Kolekcija | ${SITE_NAME}`,
    description: DESCRIPTION,
    url: "/kolekcija",
    locale: "sl_SI",
  },
  twitter: {
    card: "summary_large_image",
    title: `Kolekcija | ${SITE_NAME}`,
    description: DESCRIPTION,
  },
};

export default function KolekcijaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <KolekcijaJsonLd />
      {children}
    </>
  );
}
