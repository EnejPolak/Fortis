import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "@/components/legal/LegalDocument";

const REVISED = "2026-12-07";

export const metadata: Metadata = {
  title: "Piškotki in lokalna shramba",
  description:
    "Kateri piškotki in lokalna shramba se uporabljajo v spletni trgovini Fortis Niche Atelier.",
  alternates: { canonical: "/piskotki" },
  robots: { index: true, follow: true },
};

export default function PiskotkiPage() {
  return (
    <LegalDocument title="Piškotki in lokalna shramba" revisedAt={REVISED}>
      <p>
        Ta stran popisuje piškotke in lokalno shrambo, ki ju trgovina
        uporablja za delovanje, varnost in (le s soglasjem) merjenje oglasov.
      </p>
      <p>
        Več o obdelavi osebnih podatkov:{" "}
        <Link href="/politika-zasebnosti">Politika zasebnosti</Link>.
      </p>

      <h2>1. Kako upravljate izbiro</h2>
      <p>
        Ob prvem obisku lahko sprejmete ali zavrnete nenujne trženjske
        tehnologije. Izbira se shrani lokalno v brskalniku. Nastavitve lahko
        kadar koli odprete prek povezave »Nastavitve piškotkov« v nogi strani.
      </p>
      <p>
        Nujne funkcije (košarica, prijava, blagajna, varnost) delujejo tudi
        brez trženjskega soglasja. Meta Pixel se ne naloži, dokler ga ne
        sprejmete. Če soglasje umaknete, Pixel ustavimo: skripte ne nalagamo
        več, odstranimo znane Meta piškotke v naši domeni in onemogočimo
        nadaljnje dogodke merjenja v tej seji.
      </p>

      <h2>2. Nujno (strogo potrebno)</h2>
      <p>
        Te tehnologije so potrebne za delovanje trgovine ali varnost. Ne
        zahtevajo soglasja za shranjevanje v smislu e-zasebnosti, a jih
        navajamo zaradi preglednosti.
      </p>
      <div className="legal-table-wrap">
        <table className="legal-table">
          <thead>
            <tr>
              <th>Ime / vzorec</th>
              <th>Ponudnik</th>
              <th>Namen</th>
              <th>Trajanje</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <code>sb-*-auth-token</code> (lahko razdeljen na kose)
              </td>
              <td>Fortis / Supabase Auth</td>
              <td>Seja prijavljenega uporabnika</td>
              <td>Po trajanju seje Supabase (obnovljiva)</td>
            </tr>
            <tr>
              <td>
                <code>fortis.cart.v1</code>
              </td>
              <td>Fortis (localStorage)</td>
              <td>Košarica gosta</td>
              <td>Do brisanja / uskladitve z računom</td>
            </tr>
            <tr>
              <td>
                <code>fortis.checkoutDraft.v1</code>
              </td>
              <td>Fortis (sessionStorage)</td>
              <td>Osnutek podatkov na blagajni</td>
              <td>Seja zavihka</td>
            </tr>
            <tr>
              <td>
                <code>fortis.checkoutIdempotency</code>
              </td>
              <td>Fortis (session + local)</td>
              <td>Preprečevanje podvojenih plačilnih sej</td>
              <td>Do zaključka / čiščenja po plačilu</td>
            </tr>
            <tr>
              <td>
                <code>fortis.checkoutAccess</code>
              </td>
              <td>Fortis (sessionStorage)</td>
              <td>Žeton za dostop do potrditve naročila (gost)</td>
              <td>Seja zavihka</td>
            </tr>
            <tr>
              <td>
                <code>fortis.orderCartSnapshots.v1</code>,{" "}
                <code>fortis.cartReconciled.v1</code>
              </td>
              <td>Fortis (localStorage)</td>
              <td>Uskladitev košarice po plačilu</td>
              <td>Dokler ni počisteno</td>
            </tr>
            <tr>
              <td>
                <code>fortis_marketing_consent</code>
              </td>
              <td>Fortis (localStorage)</td>
              <td>Shranjena izbira za trženjske piškotke</td>
              <td>Dokler ne spremenite / počistite</td>
            </tr>
            <tr>
              <td>Stripe.js / Payment Element</td>
              <td>Stripe</td>
              <td>Varen vnos plačilnih podatkov</td>
              <td>Po Stripe (nujno za plačilo)</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>3. Analitika brez piškotkov</h2>
      <p>
        <strong>Vercel Web Analytics</strong> meri oglede strani z
        anonimiziranim, dnevno rotirajočim zgoščenim identifikatorjem po
        dokumentaciji Vercel; <em>ne uporablja piškotkov</em> in ne sledi med
        dnevi. Ni predmet te izbire »Sprejmi / Zavrni«, a je opisan v{" "}
        <Link href="/politika-zasebnosti">politiki zasebnosti</Link> (zakoniti
        interes / preglednost).
      </p>

      <h2>4. Trženje (samo s soglasjem)</h2>
      <div className="legal-table-wrap">
        <table className="legal-table">
          <thead>
            <tr>
              <th>Ime / vzorec</th>
              <th>Ponudnik</th>
              <th>Namen</th>
              <th>Trajanje</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                Meta Pixel (<code>_fbp</code>, morebitni <code>_fbc</code> in
                povezani)
              </td>
              <td>Meta Platforms</td>
              <td>Merjenje učinkovitosti oglasov (PageView)</td>
              <td>
                Do približno 3 mesecev za <code>_fbp</code> (po praksi Meta);
                le po soglasju
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Skripta se vstavi šele po »Sprejmi vse« oziroma po vklopu kategorije
        Trženje v nastavitvah. Ob zavrnitvi ali umiku soglasja skripte ne
        nalagamo, odstranimo znane Meta piškotke v naši domeni in onemogočimo
        nadaljnje dogodke merjenja.
      </p>

      <h2>5. Kontakt</h2>
      <p>
        Vprašanja:{" "}
        <a href="mailto:fortisnicheatelier@gmail.com">
          fortisnicheatelier@gmail.com
        </a>
        .
      </p>
    </LegalDocument>
  );
}
