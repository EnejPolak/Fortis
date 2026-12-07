"use client";

import { FormEvent, useMemo, useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";

export function ProfileForm({
  email,
  fullName: initialName,
  phone: initialPhone,
}: {
  email: string;
  fullName: string;
  phone: string;
}) {
  const [fullName, setFullName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [savedName, setSavedName] = useState(initialName);
  const [savedPhone, setSavedPhone] = useState(initialPhone);
  const [status, setStatus] = useState<"idle" | "saving" | "ok" | "error">(
    "idle"
  );
  const [message, setMessage] = useState<string | null>(null);

  const dirty = useMemo(
    () => fullName !== savedName || phone !== savedPhone,
    [fullName, phone, savedName, savedPhone]
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!dirty || status === "saving") return;
    setStatus("saving");
    setMessage(null);
    try {
      const supabase = createBrowserSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setStatus("error");
        setMessage("Seja je potekla. Prijavi se znova.");
        return;
      }
      // Never send is_admin — server trigger also freezes it for authenticated clients.
      const { error } = await supabase.from("profiles").upsert({
        id: user.id,
        full_name: fullName,
        phone: phone || null,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        setStatus("error");
        setMessage("Shranjevanje ni uspelo. Preveri podatke in poskusi znova.");
        return;
      }
      setSavedName(fullName);
      setSavedPhone(phone);
      setStatus("ok");
      setMessage("Spremembe so shranjene.");
    } catch {
      setStatus("error");
      setMessage("Omrežna napaka. Vneseni podatki so ohranjeni.");
    }
  }

  return (
    <form className="shop-form account-form" onSubmit={onSubmit} noValidate>
      <div className="shop-field">
        <label className="shop-label" htmlFor="profile-name">
          Ime in priimek
        </label>
        <input
          id="profile-name"
          className="shop-input"
          autoComplete="name"
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            if (status === "ok") setStatus("idle");
          }}
        />
      </div>

      <div className="shop-field">
        <label className="shop-label" htmlFor="profile-phone">
          Telefon <span className="shop-optional">(neobvezno)</span>
        </label>
        <input
          id="profile-phone"
          className="shop-input"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            if (status === "ok") setStatus("idle");
          }}
        />
      </div>

      <div className="shop-field">
        <label className="shop-label" htmlFor="profile-email">
          E-pošta
        </label>
        <input
          id="profile-email"
          className="shop-input shop-input--readonly"
          value={email}
          disabled
          readOnly
          autoComplete="email"
        />
        <p className="account-field-hint">
          E-pošta je vezana na prijavo in je tukaj samo za ogled. Za spremembo
          uporabi varnostne nastavitve ponudnika prijave.
        </p>
      </div>

      {message ? (
        <p
          className={
            status === "error" ? "shop-field-error" : "purchase-feedback-msg"
          }
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      ) : null}

      <button
        type="submit"
        className="shop-primary"
        disabled={status === "saving" || !dirty}
      >
        {status === "saving" ? "Shranjujem…" : "Shrani spremembe"}
      </button>
    </form>
  );
}
