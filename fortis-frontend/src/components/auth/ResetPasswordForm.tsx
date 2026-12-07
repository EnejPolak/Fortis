"use client";

import { FormEvent, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

type Gate = "loading" | "ready" | "expired" | "done";

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const passwordId = useId();
  const confirmId = useId();

  const [gate, setGate] = useState<Gate>("loading");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const authError = searchParams.get("authError");
    if (authError === "expired" || authError === "session" || authError === "oauth") {
      setGate("expired");
      setError(
        "Povezava za ponastavitev gesla je potekla ali ni veljavna. Zahtevajte novo e-pošto."
      );
      return;
    }

    if (!isSupabaseConfigured()) {
      setGate("expired");
      setError("Prijava še ni konfigurirana.");
      return;
    }

    let cancelled = false;
    const supabase = createBrowserSupabase();
    void supabase.auth.getUser().then(({ data, error: userError }) => {
      if (cancelled) return;
      if (userError || !data.user) {
        setGate("expired");
        setError(
          "Povezava za ponastavitev gesla je potekla ali ni veljavna. Zahtevajte novo e-pošto."
        );
        return;
      }
      setGate("ready");
    });

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending || gate !== "ready") return;
    setError(null);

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
          "Gesla ni bilo mogoče shraniti. Povezava je morda potekla — zahtevajte novo e-pošto."
        );
        setGate("expired");
        setPending(false);
        return;
      }
      setGate("done");
      setPending(false);
      router.refresh();
    } catch {
      setError("Omrežna napaka.");
      setPending(false);
    }
  }

  if (!isSupabaseConfigured()) {
    return (
      <div className="shop-banner shop-banner--error" role="alert">
        Prijava še ni konfigurirana (Supabase).
      </div>
    );
  }

  if (gate === "loading") {
    return <p className="shop-lead">Nalagam…</p>;
  }

  if (gate === "done") {
    return (
      <div className="auth-shell">
        <h1 className="shop-title">Geslo je shranjeno</h1>
        <div className="shop-banner shop-banner--ok" role="status">
          Novo geslo je nastavljeno. Zdaj se lahko prijavite.
        </div>
        <Link href="/prijava" className="shop-primary">
          Na prijavo
        </Link>
      </div>
    );
  }

  if (gate === "expired") {
    return (
      <div className="auth-shell">
        <h1 className="shop-title">Novo geslo</h1>
        {error ? (
          <div className="shop-banner shop-banner--error" role="alert">
            {error}
          </div>
        ) : null}
        <Link href="/pozabljeno-geslo" className="shop-primary">
          Zahtevaj novo e-pošto
        </Link>
        <Link href="/prijava" className="shop-secondary">
          Nazaj na prijavo
        </Link>
      </div>
    );
  }

  return (
    <div className="auth-shell">
      <h1 className="shop-title">Novo geslo</h1>
      <p className="shop-lead">Izberite novo geslo za svoj Fortis račun.</p>

      {error ? (
        <div className="shop-banner shop-banner--error" role="alert">
          {error}
        </div>
      ) : null}

      <form className="shop-form" onSubmit={onSubmit} noValidate>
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
              disabled={pending}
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
            Potrdi novo geslo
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
              disabled={pending}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowConfirm((v) => !v)}
              aria-pressed={showConfirm}
              aria-label={
                showConfirm ? "Skrij potrditev gesla" : "Prikaži potrditev gesla"
              }
            >
              {showConfirm ? "Skrij" : "Prikaži"}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className="shop-primary"
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Shranjujem…" : "Shrani novo geslo"}
        </button>
      </form>
    </div>
  );
}
