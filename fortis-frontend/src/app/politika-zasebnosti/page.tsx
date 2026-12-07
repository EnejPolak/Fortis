import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { COMPANY } from "@/lib/commerce/company";
import { ATELIER_ADDRESS_FULL } from "@/lib/commerce/atelier";

const REVISED = "2026-12-07";

export const metadata: Metadata = {
  title: "Politika zasebnosti",
  description:
    "Kako Fortis Niche Atelier obdeluje osebne podatke pri nakupih, računih, plačilih in obvestilih.",
  alternates: { canonical: "/politika-zasebnosti" },
  robots: { index: true, follow: true },
};

export default function PolitikaZasebnostiPage() {
  return (
    <LegalDocument title="Politika zasebnosti" revisedAt={REVISED}>
      <p>
        Ta politika pojasnjuje, kako {COMPANY.brandName} obdeluje osebne podatke
        obiskovalcev in strank spletne trgovine na{" "}
        <a href="https://www.fortisniche.com">www.fortisniche.com</a>.
      </p>
      <p>
        Ločeno od te politike veljajo{" "}
        <Link href="/pogoji-poslovanja">pogoji poslovanja</Link>,{" "}
        <Link href="/dostava-in-placila">dostava in plačila</Link>,{" "}
        <Link href="/vracila-in-reklamacije">vračila in reklamacije</Link> ter{" "}
        <Link href="/odstop-od-pogodbe">odstop od pogodbe</Link>.
      </p>

      <h2>1. Upravljavec</h2>
      <p>
        Upravljavec osebnih podatkov je:
        <br />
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
        Pooblaščene osebe za varstvo podatkov (DPO) nismo imenovali. Za
        vprašanja o zasebnosti pišite na zgornji naslov.
      </p>

      <h2>2. Kategorije podatkov in viri</h2>
      <ul>
        <li>
          <strong>Račun:</strong> e-pošta, geslo (v obliki, ki jo hrani
          ponudnik prijave), ime; pri Google prijavi tudi podatki profila, ki
          jih Google posreduje (npr. ime, e-pošta, morebitna slika profila).
        </li>
        <li>
          <strong>Profil in naslovi:</strong> ime, telefon, naslovi za dostavo,
          ki jih shranite v računu.
        </li>
        <li>
          <strong>Naročila (gost ali račun):</strong> kontaktni podatki,
          izbrani izdelki, zneski, način prevzema ali dostave, naslov dostave,
          status plačila in izpolnitve ter identifikatorji plačilne seje.
        </li>
        <li>
          <strong>Plačila:</strong> podatke o kartici vnašate neposredno v
          Stripe Payment Element. Fortis <em>ne shrani</em> polne številke
          kartice, CVC ali PIN.
        </li>
        <li>
          <strong>Obvestila o zalogi:</strong> e-pošta in izbrana različica
          izdelka.
        </li>
        <li>
          <strong>Tehnični podatki:</strong> IP in dnevniki strežnika oziroma
          gostovanja v obsegu, potrebnem za varnost in delovanje; za Vercel Web
          Analytics pa agregirani merilniki brez piškotkov (glejte razdelek 4).
        </li>
        <li>
          <strong>Trženjski merilniki (le s soglasjem):</strong> Meta Pixel
          lahko nastavi piškotke in obdela identifikatorje naprave ali
          brskalnika za merjenje oglasov.
        </li>
      </ul>

      <h2>3. Nameni in pravne podlage</h2>
      <p>Obdelavo izvajamo za naslednje namene:</p>
      <ul>
        <li>
          <strong>Izvedba naročila in plačila</strong> (pogodba, člen 6(1)(b)
          GDPR): košarica, blagajna, rezervacija zaloge, plačilo prek Stripe,
          potrditev naročila, dostava ali osebni prevzem, komunikacija o
          naročilu.
        </li>
        <li>
          <strong>Račun kupca</strong> (pogodba / ukrepi pred sklenitvijo):
          registracija, prijava, shranjeni naslovi, zgodovina plačanih naročil.
        </li>
        <li>
          <strong>Zakonite obveznosti</strong> (člen 6(1)(c)): npr. davčne in
          računovodske evidence. Račune izstavljamo ločeno; potrdilo o naročilu
          ni davčni račun.
        </li>
        <li>
          <strong>Zakoniti interesi</strong> (člen 6(1)(f)): varnost trgovine,
          preprečevanje zlorab, odpravljanje napak, osnovna meritev prometa
          (Vercel Web Analytics — brez piškotkov in brez trajnega identifikatorja
          med dnevi, po dokumentaciji ponudnika). Ugovor je možen, kjer to
          pravo dopušča.
        </li>
        <li>
          <strong>Soglasje</strong> (člen 6(1)(a)): Meta Pixel / merjenje
          oglasov; morebitne prihodnje neobvezne trženjske komunikacije, če bi
          jih izrecno uvedli. Soglasje lahko kadar koli umaknete (nastavitve
          piškotkov / e-pošta).
        </li>
        <li>
          <strong>Obvestilo o zalogi</strong> (pogodba / zahteva pred
          sklenitvijo oziroma upravičen interes za izpolnitev vaše zahteve):
          enkratno obvestilo, ko je izdelek spet na voljo. To <em>ni</em>{" "}
          prijava na e-novice.
        </li>
      </ul>
      <p>
        Obisk spletnega mesta sam po sebi ne pomeni soglasja za vso obdelavo.
        Obvezna polja na blagajni ali pri registraciji so potrebna za sklenitev
        oziroma izvedbo pogodbe; brez njih naročila ali računa ne moremo
        dokončati.
      </p>

      <h2>4. Prejemniki in vloge</h2>
      <ul>
        <li>
          <strong>Supabase</strong> — gostovanje baze, prijave (e-pošta/geslo in
          Google OAuth) ter shranjevanje kataloga. Vloga: obdelovalec (po
          dogovoru ponudnika). Primarna baza projekta je v regiji EU (Irska);
          podpora, telemetrija in CDN lahko potekajo tudi zunaj te regije.
        </li>
        <li>
          <strong>Stripe</strong> — obdelava plačil; za kartične podatke in
          preprečevanje goljufij Stripe nastopa tudi kot samostojni upravljavec
          (po informacijah Stripe). Kartice se ne shranjujejo na naših
          strežnikih. Podatki se lahko obdelujejo v ZDA in drugje, s prenosi po
          mehanizmih Stripe (npr. Data Privacy Framework / standardne pogodbene
          klavzule).
        </li>
        <li>
          <strong>Resend</strong> — pošiljanje transakcijskih e-pošt
          (potrditve naročil, obvestila o zalogi). Obdelovalec; shranjevanje
          podatkov po dokumentaciji Resend poteka v ZDA (standardne pogodbene
          klavzule / Data Privacy Framework).
        </li>
        <li>
          <strong>Pošta Slovenije</strong> — dostava naročil v Sloveniji;
          prejemnik podatkov, potrebnih za dostavo (ime, naslov, telefon).
        </li>
        <li>
          <strong>Vercel</strong> — gostovanje spletne aplikacije in Web
          Analytics (agregirana meritev, brez piškotkov po dokumentaciji
          Vercel). Obdelava lahko poteka tudi v ZDA (standardne pogodbene
          klavzule v dogovoru Vercel).
        </li>
        <li>
          <strong>Google</strong> — če izberete prijavo z Google; Google
          obdeluje prijavo po svojih pogojih. Tipografije so vključene v
          spletno mesto ob gradnji (brez klica na Google Fonts v vašem
          brskalniku).
        </li>
        <li>
          <strong>Meta Platforms</strong> — le če sprejmete trženjske piškotke
          (Pixel). Meta lahko nastopa kot skupni ali samostojni upravljavec za
          merjenje oglasov; podrobnosti ureja Meta.
        </li>
      </ul>

      <h2>5. Mednarodni prenosi</h2>
      <p>
        Ker uporabljamo Stripe, Resend, Vercel in (za podporo) tudi
        infrastrukturo zunaj EGP, lahko pride do prenosov v tretje države,
        zlasti ZDA. Po javni dokumentaciji ponudnikov se za prenose uporabljajo
        ustrezni zaščitni mehanizmi (npr. standardne pogodbene klavzule
        Evropske komisije in/ali EU–ZDA Data Privacy Framework, kjer velja). Če
        potrebujete kopijo veljavnih dogovorov, nas kontaktirajte.
      </p>

      <h2>6. Hranjenje</h2>
      <p>Enotnega roka za vse podatke nimamo. Okvirno:</p>
      <ul>
        <li>
          <strong>Račun in profil:</strong> dokler račun obstaja; izbris računa
          uredimo na zahtevo, razen kjer moramo podatke obdržati.
        </li>
        <li>
          <strong>Naročila in plačilni statusi:</strong> najmanj toliko, kolikor
          zahtevajo davčni in računovodski predpisi ter morebitni reklamacijski
          postopki.
        </li>
        <li>
          <strong>Košarica v brskalniku:</strong> lokalno, dokler je ne
          počistite ali se ne uskladi z računom.
        </li>
        <li>
          <strong>Obvestila o zalogi:</strong> do obvestila, odpovedi ali
          razveljavitve naročnine.
        </li>
        <li>
          <strong>Dnevniki gostovanja:</strong> po praksi ponudnika
          gostovanja.
        </li>
        <li>
          <strong>Meta Pixel:</strong> po politiki Meta in trajanju njenih
          piškotkov, le ob soglasju.
        </li>
      </ul>
      <p>
        Kjer pravo zahteva hrambo (npr. računovodstvo) ali kjer so varnostne
        kopije še v obtoku, popolnega izbrisa vseh sledi ne moremo
        zagotoviti.
      </p>

      <h2>7. Vaše pravice</h2>
      <p>
        V skladu z GDPR imate (kjer so pogoji izpolnjeni) pravico do dostopa,
        popravka, izbrisa, omejitve obdelave, prenosljivosti in ugovora, ter
        pravico do umika soglasja, če obdelava temelji na soglasju. Umik ne
        vpliva na zakonitost obdelave pred umikom.
      </p>
      <p>
        Zahtevo pošljite na{" "}
        <a href="mailto:fortisnicheatelier@gmail.com">
          fortisnicheatelier@gmail.com
        </a>
        . Odgovorimo brez nepotrebnega odlašanja, najkasneje v enem mesecu; rok
        se lahko izjemoma podaljša za največ dva dodatna meseca (člen 12 GDPR;
        Informacijski pooblaščenec RS).
      </p>
      <p>
        Avtomatiziranega portala za izbris računa trenutno ni; zahteve
        obravnavamo ročno. Naročil ne brišemo samodejno, ker so lahko potrebna
        za računovodstvo in dokazovanje plačil.
      </p>
      <p>
        Imate pravico vložiti pritožbo pri Informacijskem pooblaščencu
        Republike Slovenije (
        <a href="https://www.ip-rs.si" rel="noopener noreferrer" target="_blank">
          www.ip-rs.si
        </a>
        ).
      </p>

      <h2>8. Avtomatizirano odločanje</h2>
      <p>
        Fortis ne izvaja lastnega profiliranja z pravnimi ali podobno
        pomembnimi učinki. Stripe lahko za preprečevanje goljufij in varnost
        plačil uporablja avtomatizirane kontrole (po svojih pravilih). Odločitev
        o zavrnitvi plačila lahko sprejme Stripe.
      </p>

      <h2>9. Piškotki in lokalna shramba</h2>
      <p>
        Podrobnosti so v{" "}
        <Link href="/piskotki">Politiki piškotkov in lokalne shrambe</Link>.
        Nenujne trženjske tehnologije (Meta Pixel) se naložijo šele po
        soglasju.
      </p>

      <h2>10. Spremembe</h2>
      <p>
        Politiko lahko posodobimo ob spremembi obdelave ali prava. Datum
        zadnje posodobitve je naveden zgoraj. Bistvene spremembe bomo označili
        na tej strani.
      </p>

      <h2>11. Kontakt</h2>
      <p>
        {COMPANY.legalName}
        <br />
        {ATELIER_ADDRESS_FULL}
        <br />
        <a href="mailto:fortisnicheatelier@gmail.com">
          fortisnicheatelier@gmail.com
        </a>
      </p>
    </LegalDocument>
  );
}
