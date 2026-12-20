"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import Script from "next/script";
import { usePathname } from "next/navigation";
import {
  MARKETING_CONSENT_CHANGED_EVENT,
  REOPEN_COOKIE_CONSENT_EVENT,
  clearMarketingConsent,
  clearMetaPixelCookies,
  readMarketingConsent,
  writeMarketingConsent,
} from "@/lib/cookie-consent";
import {
  HERO_REVEAL_COMPLETE_EVENT,
  hasHeroRevealPlayed,
} from "@/lib/hero-reveal-session";

const FACEBOOK_PIXEL_ID = "919444914037646";

type UiConsent = "pending" | "accepted" | "declined";

const getHeroRevealCompleteSnapshot = () => hasHeroRevealPlayed();
const getHeroRevealCompleteServerSnapshot = () => false;

function subscribeToMarketingConsent(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(MARKETING_CONSENT_CHANGED_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(MARKETING_CONSENT_CHANGED_EVENT, onStoreChange);
  };
}

const getMarketingConsentSnapshot = () => readMarketingConsent() ?? "pending";
const getMarketingConsentServerSnapshot = () => "pending" as const;

function subscribeToHeroRevealComplete(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};

  window.addEventListener(HERO_REVEAL_COMPLETE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener(HERO_REVEAL_COMPLETE_EVENT, onStoreChange);
  };
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

export function CookieConsent() {
  const pathname = usePathname();
  const storedConsent = useSyncExternalStore(
    subscribeToMarketingConsent,
    getMarketingConsentSnapshot,
    getMarketingConsentServerSnapshot
  );
  const [reopened, setReopened] = useState(false);
  const consent: UiConsent = reopened ? "pending" : storedConsent;
  const [showSettings, setShowSettings] = useState(false);
  const [marketingOn, setMarketingOn] = useState(false);
  const heroRevealComplete = useSyncExternalStore(
    subscribeToHeroRevealComplete,
    getHeroRevealCompleteSnapshot,
    getHeroRevealCompleteServerSnapshot
  );
  const skipNextPathPageView = useRef(true);
  const canShowConsent = pathname !== "/" || heroRevealComplete;

  const acceptAll = useCallback(() => {
    writeMarketingConsent("accepted");
    setMarketingOn(true);
    setReopened(false);
    setShowSettings(false);
    skipNextPathPageView.current = true;
  }, []);

  const rejectNonEssential = useCallback(() => {
    writeMarketingConsent("declined");
    setMarketingOn(false);
    setReopened(false);
    setShowSettings(false);
    clearMetaPixelCookies();
  }, []);

  const saveSettings = useCallback(() => {
    if (marketingOn) {
      writeMarketingConsent("accepted");
      skipNextPathPageView.current = true;
    } else {
      writeMarketingConsent("declined");
      clearMetaPixelCookies();
    }
    setReopened(false);
    setShowSettings(false);
  }, [marketingOn]);

  const reopen = useCallback(() => {
    const stored = readMarketingConsent();
    setMarketingOn(stored === "accepted");
    clearMarketingConsent();
    setReopened(true);
    setShowSettings(true);
    skipNextPathPageView.current = true;
    // Stop Pixel while the banner is open for a new choice.
    clearMetaPixelCookies();
  }, []);

  useEffect(() => {
    const onReopen = () => reopen();
    window.addEventListener(REOPEN_COOKIE_CONSENT_EVENT, onReopen);
    return () => window.removeEventListener(REOPEN_COOKIE_CONSENT_EVENT, onReopen);
  }, [reopen]);

  useEffect(() => {
    if (consent !== "accepted") return;
    if (skipNextPathPageView.current) {
      skipNextPathPageView.current = false;
      return;
    }
    if (typeof window !== "undefined" && window.fbq) {
      window.fbq("track", "PageView");
    }
  }, [pathname, consent]);

  const panelOpen = consent === "pending" && canShowConsent;

  return (
    <>
      {consent === "accepted" ? (
        <Script id="facebook-pixel" strategy="afterInteractive">
          {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '${FACEBOOK_PIXEL_ID}');
            fbq('track', 'PageView');
          `}
        </Script>
      ) : null}

      {panelOpen ? (
        <div
          className="cookie-consent-bar"
          role="dialog"
          aria-labelledby="cookie-consent-title"
          aria-describedby="cookie-consent-desc"
        >
          <div className="cookie-consent-inner">
            <h2 id="cookie-consent-title" className="cookie-consent-title">
              Piškotki in zasebnost
            </h2>
            <p id="cookie-consent-desc" className="cookie-consent-text">
              Nujni piškotki in lokalna shramba omogočajo košarico, prijavo in
              varno plačilo. Za merjenje oglasov uporabljamo Meta Pixel — le z
              vašim soglasjem. Več:{" "}
              <Link href="/piskotki" className="cookie-consent-link">
                piškotki
              </Link>
              {", "}
              <Link href="/politika-zasebnosti" className="cookie-consent-link">
                zasebnost
              </Link>
              .
            </p>

            {showSettings ? (
              <fieldset className="cookie-consent-settings">
                <legend className="cookie-consent-settings-legend">
                  Nastavitve
                </legend>
                <label className="cookie-consent-toggle">
                  <input type="checkbox" checked disabled readOnly />
                  <span>
                    <strong>Nujno</strong> — košarica, prijava, blagajna,
                    varnost (vedno vključeno)
                  </span>
                </label>
                <label className="cookie-consent-toggle">
                  <input
                    type="checkbox"
                    checked={marketingOn}
                    onChange={(e) => setMarketingOn(e.target.checked)}
                  />
                  <span>
                    <strong>Trženje</strong> — Meta Pixel za merjenje oglasov
                    (privzeto izključeno)
                  </span>
                </label>
              </fieldset>
            ) : null}

            <div className="cookie-consent-actions">
              {showSettings ? (
                <button
                  type="button"
                  className="cookie-consent-btn cookie-consent-btn-accept"
                  onClick={saveSettings}
                >
                  Shrani nastavitve
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="cookie-consent-btn cookie-consent-btn-accept"
                    onClick={acceptAll}
                  >
                    Sprejmi vse
                  </button>
                  <button
                    type="button"
                    className="cookie-consent-btn cookie-consent-btn-decline"
                    onClick={rejectNonEssential}
                  >
                    Zavrni nenujne
                  </button>
                  <button
                    type="button"
                    className="cookie-consent-btn"
                    onClick={() => setShowSettings(true)}
                  >
                    Nastavitve
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
