"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { setupCardAnimations } from "./cardAnimations";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import TrailContainer from "./TrailContainer";
import type { HomepageBrandShowcase } from "@/data/homepage-brand-showcases";

export type PerfumesBrandCard = HomepageBrandShowcase & {
  /** Filtered collection href when brand exists and is active; otherwise null */
  collectionHref: string | null;
};

export function PerfumesBrands({ cards }: { cards: PerfumesBrandCard[] }) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const lenis = setupCardAnimations();
      lenisRef.current = lenis;
    }, 100);

    return () => {
      clearTimeout(timer);
      ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      if (typeof window !== "undefined") {
        (window as unknown as { __fortisLenis?: Lenis | null }).__fortisLenis =
          null;
      }
    };
  }, []);

  return (
    <>
      <section className="intro">
        <h1>Znamke, s katerimi sodelujemo</h1>
        <TrailContainer />
      </section>

      <section className="cards">
        {cards.map((card) => (
          <div className="card" key={card.brandSlug}>
            {card.showMarquee ? (
              <div className="card-marquee" aria-hidden="true">
                <div className="marquee">
                  <h1>Elegance</h1>
                  <h1>Sophistication</h1>
                  <h1>Timeless</h1>
                  <h1>Authentic</h1>
                </div>
              </div>
            ) : null}
            <div className="card-wrapper">
              <div className="card-content">
                <div className="card-title">
                  <h1>
                    {card.title}
                    {card.titleLine2 ? (
                      <>
                        {" "}
                        <span className="block sm:inline">{card.titleLine2}</span>
                      </>
                    ) : null}
                  </h1>
                </div>
                <div className="card-description">
                  <p>{card.description}</p>
                  {card.collectionHref ? (
                    <Link
                      href={card.collectionHref}
                      className="brand-card-cta"
                      aria-label={`Razišči kolekcijo ${card.titleText}`}
                    >
                      Razišči kolekcijo →
                    </Link>
                  ) : (
                    <span className="brand-card-cta brand-card-cta--unavailable">
                      Kolekcija trenutno ni na voljo
                    </span>
                  )}
                </div>
              </div>
              <div className="card-img">
                <Image
                  src={card.imageSrc}
                  alt={card.imageAlt}
                  width={1920}
                  height={1080}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        ))}
      </section>

      <section className="outro">
        <h1>Preglej vse naše brende</h1>
        <Link href="/kolekcija" className="kolekcija-label">
          <div className="kolekcija-line"></div>
          <div className="kolekcija-text">
            <span>K</span>
            <span>o</span>
            <span>l</span>
            <span>e</span>
            <span>k</span>
            <span>c</span>
            <span>i</span>
            <span>j</span>
            <span>a</span>
          </div>
        </Link>
      </section>
    </>
  );
}
