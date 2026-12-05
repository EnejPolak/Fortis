"use client";

import {
  FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";

type Props = {
  open: boolean;
  onClose: () => void;
  variantId: string;
  productName: string;
  brand: string;
  volumeLabel: string;
};

export function BackInStockDialog({
  open,
  onClose,
  variantId,
  productName,
  brand,
  volumeLabel,
}: Props) {
  const titleId = useId();
  const descId = useId();
  const emailId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSuccess(null);
    setPending(false);
    let cancelled = false;
    void createBrowserSupabase()
      .auth.getUser()
      .then(({ data }) => {
        if (cancelled) return;
        const userEmail = data.user?.email?.trim() ?? "";
        setEmail(userEmail);
      });
    const t = window.setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, pending]);

  if (!open) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/stock-alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId, email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Naročnina ni uspela.");
        setPending(false);
        return;
      }
      setSuccess("Obvestili vas bomo, ko bo parfum spet na zalogi.");
    } catch {
      setError("Omrežna napaka. Poskusite znova.");
    }
    setPending(false);
  }

  return (
    <div className="bis-root" role="presentation">
      <button
        type="button"
        className="bis-backdrop"
        aria-label="Zapri"
        onClick={() => !pending && onClose()}
      />
      <div
        className="bis-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="bis-header">
          <h2 id={titleId} className="bis-title">
            Obvesti me
          </h2>
          <button
            type="button"
            className="bis-close"
            aria-label="Zapri"
            onClick={() => !pending && onClose()}
          >
            ×
          </button>
        </div>
        <p id={descId} className="bis-lead">
          Pustite e-pošto in obvestili vas bomo, ko bo parfum spet na zalogi.
        </p>
        <p className="bis-product">
          <strong>
            {brand} — {productName}
          </strong>
          <span>{volumeLabel}</span>
        </p>

        {success ? (
          <div className="bis-success" role="status">
            <p>{success}</p>
            <p className="bis-note">Obvestilo ne rezervira izdelka.</p>
            <button
              type="button"
              className="bis-btn bis-btn--primary"
              onClick={onClose}
            >
              Zapri
            </button>
          </div>
        ) : (
          <form className="bis-form" onSubmit={onSubmit}>
            <label className="bis-label" htmlFor={emailId}>
              E-pošta
            </label>
            <input
              ref={inputRef}
              id={emailId}
              className="bis-input"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={pending}
            />
            {error ? (
              <p className="bis-error" role="alert">
                {error}
              </p>
            ) : null}
            <p className="bis-note">Obvestilo ne rezervira izdelka.</p>
            <button
              type="submit"
              className="bis-btn bis-btn--primary"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? "Pošiljam…" : "Obvesti me"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
