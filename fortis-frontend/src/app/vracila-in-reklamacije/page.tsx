import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "@/components/legal/LegalDocument";
import {
  CONSUMER_TERMS_VERSION,
  CONSUMER_TERMS_PATH,
  DELIVERY_INFO_PATH,
  WITHDRAWAL_PATH,
} from "@/lib/commerce/legal-versions";

const SUPPORT_EMAIL = "fortisnicheatelier@gmail.com";

export const metadata: Metadata = {
  title: "Vračila in reklamacije",
  description:
    "Odstop od pogodbe, vračila in neskladnost blaga pri Fortis Niche Atelier.",
  alternates: { canonical: "/vracila-in-reklamacije" },
  robots: { index: true, follow: true },
};

export default function VracilaInReklamacijePage() {
  return (
    <LegalDocument
      title="Vračila in reklamacije"
      revisedAt={CONSUMER_TERMS_VERSION}
    >
      <p>
        Ta stran loči odstop od pogodbe brez navedbe razloga in uveljavljanje
        neskladnosti blaga. Dopolnjuje{" "}
        <Link href={CONSUMER_TERMS_PATH}>pogoje poslovanja</Link> in{" "}
        <Link href={DELIVERY_INFO_PATH}>dostavo in plačila</Link>. Obvezne
        potrošniške pravice s to stranjo niso omejene.
      </p>

      <h2>A. Odstop od pogodbe (brez razloga)</h2>
      <p>
        Pri nakupu na daljavo imate kot potrošnik pravico, da v{" "}
        <strong>14 dneh</strong> obvestite podjetje, da odstopate od pogodbe,
        ne da bi navedli razlog.
      </p>
      <p>
        <strong>Začetek roka:</strong> pri blagu rok praviloma začne teči z
        dnem, ko blago prevzamete vi ali oseba, ki ste jo določili (razen
        prevoznika). Če ste naročili več kosov, ki se dostavijo ločeno, z dnem
        prevzema zadnjega kosa. Če predpisane informacije o odstopu niso bile
        podane, lahko veljajo daljši zakonski roki.
      </p>
      <p>
        <strong>Kako obvestiti:</strong> z nedvoumno izjavo po e-pošti na{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>, s spletno
        funkcijo{" "}
        <Link href={WITHDRAWAL_PATH}>
          kliknite tukaj za odstop od pogodbe
        </Link>{" "}
        ali s standardnim obrazcem za odstop. Uporaba obrazca ni obvezna;
        obrazec je na strani{" "}
        <Link href={WITHDRAWAL_PATH}>Odstop od pogodbe</Link>.
      </p>
      <p>
        <strong>Vračilo blaga:</strong> blago pošljete ali izročite brez
        nepotrebnega odlašanja, najpozneje v 14 dneh od dneva, ko ste nas
        obvestili o odstopu. Rok ste upoštevali, če blago pošljete pred
        iztekom 14 dni. Naslov za vračilo blaga vam potrdimo ob prejemu
        odstopnega obvestila.
      </p>
      <p>
        <strong>Vračilo plačila:</strong> prejeta plačila vam povrnemo brez
        nepotrebnega odlašanja, najpozneje v 14 dneh od prejema odstopnega
        obvestila, na isto plačilno sredstvo (razen če izrecno soglašate z
        drugim in vam to ne povzroči stroškov). Pri blagu lahko vračilo
        zadržimo, dokler ne prejmemo blaga ali dokler ne predložite dokazila o
        pošiljanju — kar nastopi prej.
      </p>
      <p>
        Če odstopite od celotnega naročila, vam povrnemo tudi standardne
        stroške odhodne dostave, ki ste jih plačali (ne morebitnega dražjega
        načina, če ste ga izbrali namesto najcenejšega standardnega, ki smo ga
        ponujali). Če odstopite le od dela naročila, vračilo dostave uredimo
        sorazmerno — samodejnega vračila celotne dostave pri delnem odstopu ne
        obljubljamo.
      </p>
      <p>
        <strong>Zmanjšanje vrednosti:</strong> odgovarjate le za morebitno
        zmanjšanje vrednosti blaga zaradi ravnanja, ki ni nujno za ugotovitev
        narave, lastnosti in delovanja blaga. Pregled v obsegu, ki bi bil
        običajen tudi v trgovini, sam po sebi ne pomeni izgube pravice do
        odstopa. Obsežnejša uporaba (npr. večkratno nanasanje dišave) lahko
        pomeni zmanjšanje vrednosti.
      </p>

      <h2>B. Neskladnost blaga</h2>
      <p>
        Če blago ni v skladu s pogodbo (napačen artikel, poškodba ob dostavi
        ali druga neskladnost), uveljavljate pravice zaradi neskladnosti blaga.
        To ni isto kot odstop v 14 dneh.
      </p>
      <p>
        Obvestite nas na{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. V sporočilu
        navedite številko naročila in opišite težavo; fotografije so v
        pomoč, niso pa pogoj za uveljavljanje pravic. O neskladnosti nas
        obvestite v dveh mesecih od dneva, ko ste jo ugotovili.
      </p>
      <p>
        Prodajalec odgovarja za neskladnost, ki obstaja ob dobavi in se pokaže
        v dveh letih od dobave. Če se neskladnost pokaže v enem letu od
        dobave, se domneva, da je obstajala že ob dobavi, razen če dokažemo
        drugače ali če domneva ni združljiva z naravo blaga ali neskladnosti.
      </p>
      <p>
        Najprej lahko zahtevate brezplačno vzpostavitev skladnosti (popravilo
        ali zamenjavo) v razumnem roku, ki ni daljši od 30 dni od obvestila;
        rok se lahko podaljša za največ 15 dni, če vas pred potekom obvestimo o
        razlogih. Popravilo in zamenjava nista vedno enakovredno na voljo —
        upoštevata se zlasti narava blaga in neskladnosti.
      </p>
      <p>
        Sorazmerno znižanje cene ali odstop od pogodbe lahko zahtevate, če
        skladnosti ne vzpostavimo v skladu z zakonom, če neskladnost ostane
        tudi po poskusu, če je narava neskladnosti tako resna, da to upravičuje,
        ali če je očitno, da skladnosti ne bomo vzpostavili pravočasno oziroma
        brez znatnih nevšečnosti za vas. Če se neskladnost pojavi v manj kot
        30 dneh od dobave, lahko od pogodbe odstopite tudi takoj in zahtevate
        vračilo plačanega zneska. Odstop zaradi zgolj neznatne neskladnosti ni
        mogoč.
      </p>
      <p>
        Pri upravičeni neskladnosti nosimo potrebne stroške uveljavitve,
        vključno s potrebnimi stroški vračila blaga zaradi neskladnosti. Ti
        stroški so ločeni od morebitnih neposrednih stroškov vračila pri
        odstopu po točki A.
      </p>

      <h2>Pritožbe</h2>
      <p>
        Pritožbe glede naročila pošljite na{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Odgovorimo v
        razumnem roku. Glej tudi razdelek o pritožbah v{" "}
        <Link href={CONSUMER_TERMS_PATH}>pogojih poslovanja</Link>.
      </p>
    </LegalDocument>
  );
}
