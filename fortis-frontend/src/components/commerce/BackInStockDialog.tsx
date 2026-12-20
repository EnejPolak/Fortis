"use client";

import {
  FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useScrollLock } from "@/hooks/useScrollLock";
import {
  isCoarsePointerMobile,
  useVisualViewportInset,
} from "@/hooks/useVisualViewportInset";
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
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [mobileSheet, setMobileSheet] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(open);
  if (open !== dialogOpen) {
    setDialogOpen(open);
    if (open) {
      setMobileSheet(isCoarsePointerMobile());
      setError(null);
      setSuccess(null);
      setPending(false);
    }
  }

  useScrollLock(open);
  const viewport = useVisualViewportInset(open && mobileSheet);

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement | null;

    let cancelled = false;
    void createBrowserSupabase()
      .auth.getUser()
      .then(({ data }) => {
        if (cancelled) return;
        const userEmail = data.user?.email?.trim() ?? "";
        setEmail(userEmail);
      });

    const isMobile = isCoarsePointerMobile();
    const t = window.setTimeout(() => {
      if (isMobile) {
        titleRef.current?.focus();
      } else {
        inputRef.current?.focus();
      }
    }, 30);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      previouslyFocused.current?.focus?.();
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

  const sheetStyle =
    mobileSheet && viewport.height > 0
      ? {
          maxHeight: `min(${Math.max(240, viewport.height - 16)}px, 92dvh)`,
          marginBottom: viewport.bottomInset
            ? `${viewport.bottomInset}px`
            : undefined,
        }
      : undefined;

  return (
    <div
      className={`bis-root${mobileSheet ? " bis-root--sheet" : ""}`}
      role="presentation"
    >
      <button
        type="button"
        className="bis-backdrop"
        aria-label="Zapri"
        onClick={() => !pending && onClose()}
      />
      <div
        ref={dialogRef}
        className={`bis-dialog${mobileSheet ? " bis-dialog--sheet" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        style={sheetStyle}
      >
        <div className="bis-header">
          <h2
            id={titleId}
            ref={titleRef}
            className="bis-title"
            tabIndex={-1}
          >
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

        <div className="bis-scroll">
          <p id={descId} className="bis-lead">
            {mobileSheet
              ? "Obvestimo te, ko bo parfum spet na zalogi."
              : "Pustite e-pošto in obvestili vas bomo, ko bo parfum spet na zalogi."}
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
                inputMode="email"
                enterKeyHint="send"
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
              <p className="bis-note privacy-notice">
                E-pošto uporabimo le za obvestilo o zalogi tega izdelka — ne za
                e-novice.{" "}
                <a href="/politika-zasebnosti">Politika zasebnosti</a>.
              </p>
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
    </div>
  );
}
