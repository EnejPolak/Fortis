"use client";

import { useState } from "react";
import { GoogleGMark } from "@/components/auth/GoogleGMark";
import { getAuthEmailRedirectOrigin } from "@/lib/auth/app-origin";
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

  if (!isSupabaseConfigured()) return null;

  async function startGoogle() {
    if (pending) return;
    setPending(true);
    try {
      const supabase = createBrowserSupabase();
      const safeNext = safeAuthNextPath(next);
      const redirectTo = `${getAuthEmailRedirectOrigin(window.location.origin)}${authCallbackPath(safeNext)}`;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          // Email + profile scopes are default for Google via Supabase.
          queryParams: {
            // Avoid forcing re-consent every visit; Google still shows account picker when needed.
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
