import type { ReactNode } from "react";
import Link from "next/link";
import { Footer } from "@/components/footer/Footer";

type LegalDocumentProps = {
  title: string;
  revisedAt: string;
  children: ReactNode;
  /** When false, omit the secondary legal-link row (footer still shows). */
  showSecondaryNav?: boolean;
  /** When false, hide the “Zadnja posodobitev” line under the title. */
  showRevisedAt?: boolean;
};

/** Shared shell for public Slovenian legal/info pages. */
export function LegalDocument({
  title,
  revisedAt,
  children,
  showSecondaryNav = true,
  showRevisedAt = true,
}: LegalDocumentProps) {
  return (
    <>
      <main className="legal-page">
        <div className="legal-page-inner">
          <p className="legal-eyebrow">Fortis Niche Atelier</p>
          <h1 className="legal-title">{title}</h1>
          {showRevisedAt ? (
            <p className="legal-revised">
              Zadnja posodobitev:{" "}
              <time dateTime={revisedAt}>{formatSlDate(revisedAt)}</time>
            </p>
          ) : null}
          <div className="legal-body">{children}</div>
          {showSecondaryNav ? (
            <p className="legal-nav">
              <Link href="/pogoji-poslovanja">Pogoji poslovanja</Link>
              <span aria-hidden="true"> · </span>
              <Link href="/dostava-in-placila">Dostava in plačila</Link>
              <span aria-hidden="true"> · </span>
              <Link href="/vracila-in-reklamacije">Vračila in reklamacije</Link>
              <span aria-hidden="true"> · </span>
              <Link href="/odstop-od-pogodbe">Odstop od pogodbe</Link>
              <span aria-hidden="true"> · </span>
              <Link href="/politika-zasebnosti">Politika zasebnosti</Link>
              <span aria-hidden="true"> · </span>
              <Link href="/piskotki">Piškotki</Link>
              <span aria-hidden="true"> · </span>
              <Link href="/contact">Kontakt</Link>
            </p>
          ) : null}
        </div>
      </main>
      <Footer />
    </>
  );
}

function formatSlDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return `${String(d).padStart(2, "0")}. ${String(m).padStart(2, "0")}. ${y}`;
}
