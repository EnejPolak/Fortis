import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "@/components/legal/LegalDocument";
import {
  WithdrawalForm,
  WithdrawalPrintButton,
} from "@/components/legal/WithdrawalForm";
import { ATELIER_ADDRESS_FULL } from "@/lib/commerce/atelier";
import { COMPANY } from "@/lib/commerce/company";
import {
  CONSUMER_TERMS_VERSION,
  RETURNS_INFO_PATH,
} from "@/lib/commerce/legal-versions";

export const metadata: Metadata = {
  title: "Odstop od pogodbe",
  description:
    "Oddaja obvestila o odstopu od spletnega nakupa pri Fortis Niche Atelier.",
  alternates: { canonical: "/odstop-od-pogodbe" },
  robots: { index: true, follow: true },
};

export default function OdstopOdPogodbePage() {
  return (
    <LegalDocument
      title="Odstop od pogodbe"
      revisedAt={CONSUMER_TERMS_VERSION}
      showSecondaryNav={false}
      showRevisedAt={false}
    >
      <p id="odstop-funkcija" className="withdrawal-lead">
        Želite odstopiti od spletnega nakupa? Izpolnite spodnji obrazec.
        Potrditev prejema obvestila vam pošljemo po e-pošti.
      </p>
      <p className="withdrawal-sublead">
        Prijava v uporabniški račun ni potrebna. Pogoje in roke najdete na
        strani{" "}
        <Link href={RETURNS_INFO_PATH}>Vračila in reklamacije</Link>.
      </p>

      <WithdrawalForm />

      <section className="withdrawal-print-section" aria-labelledby="print-heading">
        <h2 id="print-heading" className="withdrawal-print-heading">
          Želite obrazec natisniti?
        </h2>
        <p className="withdrawal-sublead">
          Uporaba tiskanega obrazca ni obvezna. Lahko ga izpolnite in pošljete
          po e-pošti ali pošti.
        </p>
        <WithdrawalPrintButton />

        <div className="withdrawal-print-sheet" id="withdrawal-print-sheet">
          <p>
            <strong>Naslovnik:</strong>
            <br />
            {COMPANY.legalName}
            <br />
            {ATELIER_ADDRESS_FULL}
            <br />
            E-pošta: fortisnicheatelier@gmail.com
          </p>
          <p>Obveščam, da odstopam od pogodbe o nakupu naslednjega blaga:</p>
          <p className="withdrawal-model-line">
            _______________________________________________
          </p>
          <p>
            Datum naročila / prejema: _______________________________
          </p>
          <p>Ime in priimek potrošnika: _______________________________</p>
          <p>Naslov potrošnika: _______________________________________</p>
          <p>Podpis potrošnika (samo če se obrazec pošlje na papirju):</p>
          <p className="withdrawal-model-line">
            _______________________________________________
          </p>
          <p>Datum: ____________________</p>
        </div>
      </section>
    </LegalDocument>
  );
}
