import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "@/components/legal/LegalDocument";
import {
  ATELIER_ADDRESS_FULL,
  ATELIER_MAPS_URL,
} from "@/lib/commerce/atelier";
import {
  CONSUMER_TERMS_VERSION,
  RETURNS_INFO_PATH,
} from "@/lib/commerce/legal-versions";
import { formatEurFromCents } from "@/lib/commerce/money";
import { POSTA_SI_DOMESTIC_FLAT_CENTS } from "@/lib/commerce/shipping";

export const metadata: Metadata = {
  title: "Dostava in plačila",
  description:
    "Dostava, osebni prevzem in plačilo naročil v spletni trgovini Fortis Niche Atelier.",
  alternates: { canonical: "/dostava-in-placila" },
  robots: { index: true, follow: true },
};

export default function DostavaInPlacilaPage() {
  const shippingLabel = formatEurFromCents(POSTA_SI_DOMESTIC_FLAT_CENTS);

  return (
    <LegalDocument
      title="Dostava in plačila"
      revisedAt={CONSUMER_TERMS_VERSION}
    >
      <p>
        Ta stran vsebuje informacije o dostavi, osebnem prevzemu in plačilu
        naročil v spletni trgovini Fortis Niche Atelier.
      </p>

      <h2>Dostava po Sloveniji</h2>
      <p>
        Naročila dostavljamo na naslove v Sloveniji prek Pošte Slovenije. Cena
        dostave znaša {shippingLabel} na naročilo in je prikazana pred
        zaključkom nakupa.
      </p>

      <h2>Osebni prevzem</h2>
      <p>
        Osebni prevzem je brezplačen na naslovu:
        <br />
        {ATELIER_ADDRESS_FULL} (
        <a href={ATELIER_MAPS_URL} target="_blank" rel="noopener noreferrer">
          zemljevid
        </a>
        ).
      </p>
      <p>
        Počakajte na naše obvestilo, da je naročilo pripravljeno. Naročilo lahko
        nato prevzamete v objavljenem{" "}
        <Link href="/delovni-cas">delovnem času</Link> oziroma po dogovoru.
      </p>

      <h2>Priprava in dostava naročila</h2>
      <p>
        Po potrjenem plačilu naročilo najprej pripravimo. Pri osebnem prevzemu
        vas obvestimo, ko je naročilo pripravljeno za prevzem. Pri dostavi
        naročilo po pripravi predamo Pošti Slovenije.
      </p>
      <p>
        Čas priprave naročila in čas prenosa pri Pošti Slovenije sta ločena.
      </p>

      <h2>Plačilo</h2>
      <p>
        Plačilo opravite varno prek ponudnika Stripe. Razpoložljivi načini
        plačila so prikazani na blagajni. Plačilo po povzetju ni na voljo.
      </p>

      <h2>Račun</h2>
      <p>
        Za vsak nakup izdamo račun. Potrditev naročila in račun sta ločena
        dokumenta.
      </p>

      <h2>Vračila in reklamacije</h2>
      <p>
        Informacije o odstopu od pogodbe, vračilih in uveljavljanju
        neskladnosti so na strani{" "}
        <Link href={RETURNS_INFO_PATH}>Vračila in reklamacije</Link>.
      </p>
    </LegalDocument>
  );
}
