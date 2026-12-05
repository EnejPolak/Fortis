import type { Metadata } from "next";
import { Suspense } from "react";
import { HeroReveal } from "@/components/hero/HeroReveal";
import { HomepageBestsellers } from "@/components/home/HomepageBestsellers";
import { NewsletterSignup } from "@/components/newsletter/NewsletterSignup";
import { OurPartners } from "@/components/partners/OurPartners";
import { Introduction } from "@/components/introduction/Introduction";
import { PerfumesBrands } from "@/components/perfumesbrands/PerfumesBrands";
import { Footer } from "@/components/footer/Footer";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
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
        <PerfumesBrands />
        <OurPartners />
        <NewsletterSignup />
      </div>
      <Footer />
    </>
  );
}
