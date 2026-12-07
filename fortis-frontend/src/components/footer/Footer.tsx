import Link from "next/link";
import { FooterCookiesButton } from "./FooterCookiesButton";

export function Footer() {
  return (
    <footer className="footer">
      <nav className="footer-content" aria-label="Noga strani">
        <Link href="/" className="footer-logo">
          FORTIS
        </Link>
        <Link href="/pogoji-poslovanja" className="footer-link">
          Pogoji poslovanja
        </Link>
        <Link href="/dostava-in-placila" className="footer-link">
          Dostava in plačila
        </Link>
        <Link href="/vracila-in-reklamacije" className="footer-link">
          Vračila
        </Link>
        <Link href="/odstop-od-pogodbe" className="footer-link">
          Odstop od pogodbe
        </Link>
        <Link href="/politika-zasebnosti" className="footer-link">
          Politika zasebnosti
        </Link>
        <Link href="/piskotki" className="footer-link">
          Piškotki
        </Link>
        <FooterCookiesButton />
        <Link
          href="https://www.instagram.com/fortisnicheatelier/"
          target="_blank"
          rel="noopener noreferrer"
          className="footer-link"
        >
          Instagram
        </Link>
        <Link
          href="https://www.tiktok.com/@fortis.niche.atelier"
          target="_blank"
          rel="noopener noreferrer"
          className="footer-link"
        >
          TikTok
        </Link>
      </nav>
    </footer>
  );
}
