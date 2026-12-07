import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { ATELIER_ADDRESS_FULL } from "@/lib/commerce/atelier";
import { COMPANY } from "@/lib/commerce/company";
import {
  CONSUMER_TERMS_VERSION,
  DELIVERY_INFO_PATH,
  RETURNS_INFO_PATH,
  WITHDRAWAL_PATH,
} from "@/lib/commerce/legal-versions";
import { POSTA_SI_DOMESTIC_FLAT_CENTS } from "@/lib/commerce/shipping";
import { formatEurFromCents } from "@/lib/commerce/money";

export const metadata: Metadata = {
  title: "Pogoji poslovanja",
  description:
    "Splošni pogoji poslovanja Fortis Niche Atelier za nakupe v spletni trgovini.",
  alternates: { canonical: "/pogoji-poslovanja" },
  robots: { index: true, follow: true },
};

export default function PogojiPoslovanjaPage() {
  const shippingLabel = formatEurFromCents(POSTA_SI_DOMESTIC_FLAT_CENTS);

  return (
    <LegalDocument
      title="Pogoji poslovanja"
      revisedAt={CONSUMER_TERMS_VERSION}
    >
      <p>
        Ti splošni pogoji urejajo nakupe potrošnikov v spletni trgovini Fortis
        Niche Atelier na{" "}
        <a href="https://www.fortisniche.com">www.fortisniche.com</a>.
      </p>

      <h2>1. Prodajalec</h2>
      <p>
        <strong>{COMPANY.legalName}</strong>
        <br />
        {ATELIER_ADDRESS_FULL}, Slovenija
        <br />
        ID za DDV: {COMPANY.vatId}
        <br />
        Matična številka: {COMPANY.registrationNumber}
        <br />
        E-pošta:{" "}
        <a href="mailto:fortisnicheatelier@gmail.com">
          fortisnicheatelier@gmail.com
        </a>
      </p>
      <p>
        Dodatne kontaktne poti so na strani{" "}
        <Link href="/contact">Kontakt</Link>.
      </p>

      <h2>2. Izdelki in cene</h2>
      <p>
        Predmet prodaje so parfumi in povezani izdelki iz naše kolekcije. Pri
        vsakem izdelku so navedeni znamka, ime, prostornina in cena. Izbrano
        različico in znesek lahko preverite tudi na blagajni pred oddajo
        naročila.
      </p>
      <p>
        Vse cene so izražene v evrih (EUR) in vključujejo DDV. Strošek dostave
        je prikazan posebej pred zaključkom nakupa. Osebni prevzem je
        brezplačen, dostava po Sloveniji pa znaša {shippingLabel} na naročilo.
        Za nakup prejmete račun.
      </p>
      <p>
        Podrobnosti o prevzemu in dostavi:{" "}
        <Link href={DELIVERY_INFO_PATH}>Dostava in plačila</Link>.
      </p>

      <h2>3. Nakup kot gost ali z računom</h2>
      <p>
        Nakup lahko opravite kot gost ali z ustvarjenim računom. Z računom
        imate vpogled v zgodovino naročil v razdelku »Moj račun«. Če kupujete
        kot gost, dostop do potrditve naročila prejmete prek povezave v
        potrditveni e-pošti.
      </p>

      <h2>4. Potek naročila</h2>
      <ol>
        <li>Izberete izdelke in jih dodate v košarico.</li>
        <li>Na blagajni pregledate košarico.</li>
        <li>
          Vnesete kontaktne podatke ter izberete osebni prevzem ali dostavo
          (pri dostavi tudi naslov v Sloveniji).
        </li>
        <li>Pregledate skupni znesek in sprejmete te pogoje.</li>
        <li>
          Oddate naročilo z gumbom »Naroči z obveznostjo plačila« in opravite
          plačilo.
        </li>
      </ol>
      <p>
        Podatke lahko popravite, dokler naročila še niste oddali. Po oddaji
        morebitne spremembe dogovorimo po e-pošti.
      </p>

      <h2>5. Oddaja naročila, plačilo in potrditve</h2>
      <p>
        Z gumbom »Naroči z obveznostjo plačila« oddate naročilo in prevzamete
        obveznost plačila.
      </p>
      <p>
        Po oddaji lahko plačilo poteka takoj ali še čaka na potrditev pri
        ponudniku plačil. Dokler plačilo ni potrjeno, naročilo ni plačano.
        Status, da je plačilo v obdelavi, ne pomeni, da je naročilo že uspešno
        plačano.
      </p>
      <p>
        Ko je plačilo potrjeno, prejmete e-poštno potrditev z vsebino naročila
        in informacijami o pravici do odstopa. To potrdilo ni davčni račun;
        račun prejmete ločeno. Priprava naročila za prevzem ali odpremo sledi
        po potrjenem plačilu.
      </p>
      <p>
        Ob oddaji naročila shranimo različico teh pogojev (
        {CONSUMER_TERMS_VERSION}), ki ste jo sprejeli, in čas sprejema. Ta
        različica ostane vezana na vaše naročilo tudi, če pogoje kasneje
        posodobimo.
      </p>

      <h2>6. Plačilna sredstva</h2>
      <p>
        Plačilo poteka prek ponudnika Stripe. Na blagajni je na voljo plačilo s
        kartico. Gotovine ob dostavi ne sprejemamo.
      </p>

      <h2>7. Zaloga</h2>
      <p>
        Ob oddaji naročila izbrane izdelke začasno rezerviramo. Rezervacija ni
        dokončen nakup. Po potrjenem plačilu rezervacijo zaključimo. Če plačilo
        ni uspešno ali plačilna seja poteče, rezervacijo sprostimo. Med
        aktivno plačilno sejo lahko rezervacija ostane, dokler se seja ne
        zaključi ali ne poteče.
      </p>

      <h2>8. Prevzem in dostava</h2>
      <p>
        Naročila dostavljamo na naslove v Sloveniji. Osebni prevzem na naslovu{" "}
        {ATELIER_ADDRESS_FULL} je brezplačen in možen po obvestilu, da je
        naročilo pripravljeno. Dostava s Pošto Slovenije stane {shippingLabel}{" "}
        na naročilo. Več v{" "}
        <Link href={DELIVERY_INFO_PATH}>Dostava in plačila</Link>.
      </p>

      <h2>9. Odstop, vračila in reklamacije</h2>
      <p>
        Pravica do odstopa, vračila in reklamacije so opisane v{" "}
        <Link href={RETURNS_INFO_PATH}>Vračila in reklamacije</Link>. Za
        spletni odstop uporabite:{" "}
        <Link href={WITHDRAWAL_PATH}>kliknite tukaj za odstop od pogodbe</Link>
        . Ti pogoji ne omejujejo obveznih potrošniških pravic.
      </p>

      <h2>10. Pritožbe</h2>
      <p>
        Pritožbe glede naročila pošljite na{" "}
        <a href="mailto:fortisnicheatelier@gmail.com">
          fortisnicheatelier@gmail.com
        </a>
        . Odgovorimo v razumnem roku.
      </p>

      <h2>11. Varstvo podatkov</h2>
      <p>
        Obdelava osebnih podatkov je urejena v{" "}
        <Link href="/politika-zasebnosti">Politiki zasebnosti</Link> in na
        strani <Link href="/piskotki">Piškotki</Link>.
      </p>

      <h2>12. Končne določbe</h2>
      <p>
        Za ta razmerja se uporablja pravo Republike Slovenije. Obvezne pravice
        potrošnikov po veljavni zakonodaji o varstvu potrošnikov ostanejo
        nespremenjene. Če bi bila katera določba teh pogojev neveljavna, to ne
        vpliva na veljavnost preostanka.
      </p>
    </LegalDocument>
  );
}
