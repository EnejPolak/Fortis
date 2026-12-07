"use client";

import { useEffect, useState } from "react";
import { GoogleGMark } from "@/components/auth/GoogleGMark";
import {
  PENDING_GOOGLE_OAUTH_NEXT_KEY,
  getAuthEmailRedirectOrigin,
  needsAuthHostNormalization,
  toCanonicalAuthHref,
} from "@/lib/auth/app-origin";
import { authCallbackPath, safeAuthNextPath } from "@/lib/auth/safe-next";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

type Props = {
  next?: string;
  variant?: "login" | "shop";
  onError?: (message: string) => void;
};

export function GoogleAuthButton({
  next = "/racun",
  variant = "login",
  onError,
}: Props) {
  const [pending, setPending] = useState(false);

  async function startGoogle(overrideNext?: string) {
    if (pending) return;
    setPending(true);
    try {
      const safeNext = safeAuthNextPath(overrideNext ?? next);

      // PKCE verifier cookies are host-scoped. If the user is on apex
      // (fortisniche.com) while redirectTo is www, bounce first so start
      // and callback share the same origin.
      if (typeof window !== "undefined" && needsAuthHostNormalization(window.location.origin)) {
        try {
          sessionStorage.setItem(PENDING_GOOGLE_OAUTH_NEXT_KEY, safeNext);
        } catch {
          /* ignore */
        }
        window.location.replace(toCanonicalAuthHref(window.location.href));
        return;
      }

      const supabase = createBrowserSupabase();
      const redirectTo = `${getAuthEmailRedirectOrigin(window.location.origin)}${authCallbackPath(safeNext)}`;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            access_type: "online",
          },
        },
      });
      if (error) {
        onError?.(
          "Prijava z Googlom ni uspela. Poskusite znova ali uporabite e-pošto."
        );
        setPending(false);
        return;
      }
      if (data.url) {
        window.location.assign(data.url);
        return;
      }
      onError?.("Prijava z Googlom ni uspela. Poskusite znova.");
      setPending(false);
    } catch {
      onError?.("Omrežna napaka pri prijavi z Googlom.");
      setPending(false);
    }
  }

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    if (typeof window === "undefined") return;
    if (needsAuthHostNormalization(window.location.origin)) return;

    let pendingNext: string | null = null;
    try {
      pendingNext = sessionStorage.getItem(PENDING_GOOGLE_OAUTH_NEXT_KEY);
      if (pendingNext) sessionStorage.removeItem(PENDING_GOOGLE_OAUTH_NEXT_KEY);
    } catch {
      return;
    }
    if (!pendingNext) return;
    void startGoogle(pendingNext);
    // Resume once after apex→canonical bounce.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional mount-only resume
  }, []);

  if (!isSupabaseConfigured()) return null;

  return (
    <button
      type="button"
      className={
        variant === "login" ? "login-google-btn" : "shop-google-btn"
      }
      onClick={() => void startGoogle()}
      disabled={pending}
      aria-busy={pending}
    >
      <GoogleGMark size={18} />
      <span>{pending ? "Povezujem z Googlom…" : "Nadaljuj z Googlom"}</span>
    </button>
  );
}

export function AuthDivider({ className }: { className?: string }) {
  return (
    <div className={className ?? "auth-divider"} role="separator" aria-label="ali">
      <span className="auth-divider-line" aria-hidden="true" />
      <span className="auth-divider-label">ali</span>
      <span className="auth-divider-line" aria-hidden="true" />
    </div>
  );
}
