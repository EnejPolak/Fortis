"use client";

import { FormEvent, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { passwordResetRedirectTo } from "@/lib/auth/app-origin";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

export function AccountSecurityForm({
  email,
  hasPasswordProvider,
}: {
  email: string;
  hasPasswordProvider: boolean;
}) {
  const router = useRouter();
  const passwordId = useId();
  const confirmId = useId();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resetPending, setResetPending] = useState(false);

  if (!isSupabaseConfigured()) {
    return (
      <div className="shop-banner shop-banner--error" role="alert">
        Prijava še ni konfigurirana.
      </div>
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setMessage(null);

    if (password.length < 8) {
      setError("Geslo mora imeti vsaj 8 znakov.");
      return;
    }
    if (password !== confirm) {
      setError("Gesli se ne ujemata.");
      return;
    }

    setPending(true);
    try {
      const supabase = createBrowserSupabase();
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError) {
        setError(
          "Gesla ni bilo mogoče posodobiti. Če seja ni več veljavna, pošlji povezavo za ponastavitev."
        );
        setPending(false);
        return;
      }
      setPassword("");
      setConfirm("");
      setMessage("Geslo je posodobljeno.");
      setPending(false);
      router.refresh();
    } catch {
      setError("Omrežna napaka.");
      setPending(false);
    }
  }

  async function sendResetLink() {
    if (!email || resetPending) return;
    setError(null);
    setMessage(null);
    setResetPending(true);
    try {
      const supabase = createBrowserSupabase();
      const { error: authError } = await supabase.auth.resetPasswordForEmail(
        email,
        {
          redirectTo: passwordResetRedirectTo(window.location.origin),
        }
      );
      if (authError) {
        setError("Povezave ni bilo mogoče poslati. Poskusi znova.");
        setResetPending(false);
        return;
      }
      setMessage(
        "Če račun obstaja, smo poslali povezavo za ponastavitev gesla na tvoj e-poštni naslov."
      );
      setResetPending(false);
    } catch {
      setError("Omrežna napaka.");
      setResetPending(false);
    }
  }

  return (
    <div className="account-form-wrap">
      {!hasPasswordProvider ? (
        <p className="account-note">
          Ta račun uporablja zunanjo prijavo. Geslo lahko nastaviš spodaj, če želiš
          dodatno možnost prijave z e-pošto, ali pošlješ povezavo za ponastavitev.
        </p>
      ) : (
        <p className="account-note">
          Posodobi geslo, medtem ko si prijavljen. Trenutnega gesla ne preverjamo
          tukaj — za dodatno potrditev uporabi povezavo po e-pošti.
        </p>
      )}

      <form className="shop-form account-form" onSubmit={onSubmit} noValidate>
        {error ? (
          <div className="shop-banner shop-banner--error" role="alert">
            {error}
          </div>
        ) : null}
        {message ? (
          <div className="shop-banner shop-banner--ok" role="status">
            {message}
          </div>
        ) : null}

        <div className="shop-field">
          <label className="shop-label" htmlFor={passwordId}>
            Novo geslo
          </label>
          <div className="password-field">
            <input
              id={passwordId}
              className="shop-input"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              aria-label={showPassword ? "Skrij geslo" : "Prikaži geslo"}
            >
              {showPassword ? "Skrij" : "Prikaži"}
            </button>
          </div>
        </div>

        <div className="shop-field">
          <label className="shop-label" htmlFor={confirmId}>
            Ponovi novo geslo
          </label>
          <div className="password-field">
            <input
              id={confirmId}
              className="shop-input"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowConfirm((v) => !v)}
              aria-pressed={showConfirm}
              aria-label={
                showConfirm ? "Skrij ponovitev gesla" : "Prikaži ponovitev gesla"
              }
            >
              {showConfirm ? "Skrij" : "Prikaži"}
            </button>
          </div>
        </div>

        <button type="submit" className="shop-primary" disabled={pending}>
          {pending ? "Posodabljam…" : "Posodobi geslo"}
        </button>
      </form>

      <div className="account-security-reset">
        <p className="account-note">
          Če želiš ponastaviti geslo prek e-pošte, pošljemo povezavo na{" "}
          <span className="account-mono">{email}</span>.
        </p>
        <button
          type="button"
          className="shop-secondary"
          onClick={sendResetLink}
          disabled={resetPending || !email}
        >
          {resetPending ? "Pošiljam…" : "Pošlji povezavo za ponastavitev"}
        </button>
      </div>
    </div>
  );
}
