import type { Metadata } from "next";
import { Suspense } from "react";
import { HeroReveal } from "@/components/hero/HeroReveal";
import { HomepageBestsellers } from "@/components/home/HomepageBestsellers";
import { NewsletterSignup } from "@/components/newsletter/NewsletterSignup";
import { OurPartners } from "@/components/partners/OurPartners";
import { Introduction } from "@/components/introduction/Introduction";
import { HomepageBrandShowcases } from "@/components/home/HomepageBrandShowcases";
import { Footer } from "@/components/footer/Footer";

export const metadata: Metadata = {
  title: {
    absolute: "Fortis Niche Atelier | Nišna parfumerija Ljubljana",
  },
  description:
    "Fortis Niche Atelier — nišna parfumerija v Ljubljani. Izbrane znamke, osebno svetovanje, osebni prevzem in dostava po Sloveniji.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Fortis Niche Atelier | Nišna parfumerija Ljubljana",
    description:
      "Fortis Niche Atelier — nišna parfumerija v Ljubljani. Izbrane znamke, osebno svetovanje in dostava po Sloveniji.",
    url: "/",
    locale: "sl_SI",
  },
};

export default function Home() {
  return (
    <>
      <div className="site-content">
        <Suspense fallback={<div style={{ minHeight: "100svh" }} />}>
          <HeroReveal />
        </Suspense>
        <Suspense fallback={null}>
          <HomepageBestsellers />
        </Suspense>
        <Introduction />
        <Suspense fallback={null}>
          <HomepageBrandShowcases />
        </Suspense>
        <OurPartners />
        <NewsletterSignup />
      </div>
      <Footer />
    </>
  );
}
