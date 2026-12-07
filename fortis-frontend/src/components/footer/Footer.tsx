import Link from "next/link";
import { Instagram } from "lucide-react";
import { SITE_NAME } from "@/lib/site-brand";
import { FooterCookiesButton } from "./FooterCookiesButton";

function TikTokIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M14.5 3.5c.6 2.6 2.3 4.2 4.8 4.6v3.1c-1.7.1-3.2-.4-4.5-1.4v5.7c0 3.5-2.8 6.2-6.3 6.2S2.2 18.9 2.2 15.5 5 9.3 8.5 9.3c.4 0 .8 0 1.2.1v3.3c-.4-.1-.7-.2-1.2-.2-1.7 0-3.1 1.4-3.1 3.1s1.4 3.1 3.1 3.1 3.1-1.4 3.1-3.1V3.5h2.9Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link href="/" className="footer-logo">
              FORTIS
            </Link>
          </div>

          <nav className="footer-group" aria-labelledby="footer-nakup-heading">
            <h2 id="footer-nakup-heading" className="footer-group-title">
              Nakup
            </h2>
            <ul className="footer-group-list">
              <li>
                <Link href="/pogoji-poslovanja" className="footer-link">
                  Pogoji poslovanja
                </Link>
              </li>
              <li>
                <Link href="/dostava-in-placila" className="footer-link">
                  Dostava in plačila
                </Link>
              </li>
              <li>
                <Link href="/vracila-in-reklamacije" className="footer-link">
                  Vračila
                </Link>
              </li>
              <li>
                <Link href="/odstop-od-pogodbe" className="footer-link">
                  Odstop od pogodbe
                </Link>
              </li>
            </ul>
          </nav>

          <nav
            className="footer-group"
            aria-labelledby="footer-zasebnost-heading"
          >
            <h2 id="footer-zasebnost-heading" className="footer-group-title">
              Zasebnost
            </h2>
            <ul className="footer-group-list">
              <li>
                <Link href="/politika-zasebnosti" className="footer-link">
                  Politika zasebnosti
                </Link>
              </li>
              <li>
                <Link href="/piskotki" className="footer-link">
                  Piškotki
                </Link>
              </li>
              <li>
                <FooterCookiesButton />
              </li>
            </ul>
          </nav>

          <nav
            className="footer-group footer-group--social"
            aria-labelledby="footer-social-heading"
          >
            <h2 id="footer-social-heading" className="footer-group-title">
              Spremljajte nas
            </h2>
            <ul className="footer-group-list footer-social-list">
              <li>
                <Link
                  href="https://www.instagram.com/fortisnicheatelier/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-social-link"
                >
                  <Instagram size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span>Instagram</span>
                </Link>
              </li>
              <li>
                <Link
                  href="https://www.tiktok.com/@fortis.niche.atelier"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-social-link"
                >
                  <TikTokIcon size={16} />
                  <span>TikTok</span>
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <p className="footer-copy">
          © {year} {SITE_NAME}
        </p>
      </div>
    </footer>
  );
}
