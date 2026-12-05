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
