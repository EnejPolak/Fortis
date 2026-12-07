"use client";

import { useEffect, useRef, useState } from "react";
import {
  createBrowserSupabase,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

type FieldErrors = Partial<
  Record<"fullName" | "email" | "products" | "form", string>
>;

type SubmitOk = {
  ok: true;
  submittedAt: string;
  noticeId: string;
  duplicate?: boolean;
};

export function WithdrawalForm() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [products, setProducts] = useState("");
  const [orderOrReceiptDate, setOrderOrReceiptDate] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [result, setResult] = useState<SubmitOk | null>(null);
  const touched = useRef({ fullName: false, email: false });

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let cancelled = false;
    (async () => {
      const supabase = createBrowserSupabase();
      if (!supabase) return;
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      if (!touched.current.email && user.email) {
        setEmail((prev) => prev || user.email || "");
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;
      const name =
        profile?.full_name?.trim() ||
        (typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name.trim()
          : "");
      if (!touched.current.fullName && name) {
        setFullName((prev) => prev || name);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setResult(null);

    const next: FieldErrors = {};
    if (fullName.trim().length < 2) {
      next.fullName = "Vnesite ime in priimek.";
    }
    if (!email.trim() || !email.includes("@")) {
      next.email = "Vnesite veljaven e-poštni naslov.";
    }
    if (!orderNumber.trim() && !products.trim()) {
      next.products =
        "Vnesite številko naročila ali opišite izdelke, od katerih odstopate.";
    }
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/withdrawal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          orderNumber: orderNumber.trim() || undefined,
          products: products.trim() || undefined,
          orderOrReceiptDate: orderOrReceiptDate.trim() || undefined,
          message: message.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        submittedAt?: string;
        noticeId?: string;
        duplicate?: boolean;
      };
      if (!res.ok || !data.ok || !data.submittedAt || !data.noticeId) {
        setErrors({
          form: data.error ?? "Oddaja trenutno ni uspela. Poskusite znova.",
        });
        return;
      }
      setResult({
        ok: true,
        submittedAt: data.submittedAt,
        noticeId: data.noticeId,
        duplicate: data.duplicate,
      });
    } catch {
      setErrors({ form: "Omrežna napaka. Poskusite znova." });
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="withdrawal-result" role="status">
        <p className="withdrawal-result-title">
          {result.duplicate
            ? "To obvestilo o odstopu smo že prejeli."
            : "Obvestilo o odstopu smo prejeli."}
        </p>
        <p>
          Potrdilo o prejemu pošljemo na vaš e-poštni naslov, z vsebino,
          datumom in uro oddaje.
        </p>
        <p className="withdrawal-result-note">
          To potrdilo ne pomeni odobritve vračila denarja. Oddaja ne prekliče
          naročila in ne sproži samodejnega vračila. Zadevo pregledamo ročno.
        </p>
      </div>
    );
  }

  return (
    <form className="withdrawal-form" onSubmit={onSubmit} noValidate>
      <label className="withdrawal-label">
        Ime in priimek
        <input
          className="withdrawal-input"
          type="text"
          name="fullName"
          autoComplete="name"
          value={fullName}
          onChange={(e) => {
            touched.current.fullName = true;
            setFullName(e.target.value);
          }}
          required
          maxLength={120}
        />
        {errors.fullName ? (
          <span className="withdrawal-error" role="alert">
            {errors.fullName}
          </span>
        ) : null}
      </label>

      <label className="withdrawal-label">
        E-pošta
        <input
          className="withdrawal-input"
          type="email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            touched.current.email = true;
            setEmail(e.target.value);
          }}
          required
          maxLength={200}
        />
        {errors.email ? (
          <span className="withdrawal-error" role="alert">
            {errors.email}
          </span>
        ) : null}
      </label>

      <label className="withdrawal-label">
        Številka naročila
        <input
          className="withdrawal-input"
          type="text"
          name="orderNumber"
          value={orderNumber}
          onChange={(e) => setOrderNumber(e.target.value)}
          maxLength={64}
          placeholder="npr. FT-…"
        />
      </label>

      <label className="withdrawal-label">
        Izdelki, za katere odstopate od nakupa
        <textarea
          className="withdrawal-input withdrawal-input--area"
          name="products"
          value={products}
          onChange={(e) => setProducts(e.target.value)}
          maxLength={2000}
          rows={3}
          placeholder="Celotno naročilo ali npr. znamka, ime, prostornina"
        />
        {errors.products ? (
          <span className="withdrawal-error" role="alert">
            {errors.products}
          </span>
        ) : null}
      </label>

      <label className="withdrawal-label">
        Datum prejema blaga{" "}
        <span className="withdrawal-optional">(neobvezno)</span>
        <input
          className="withdrawal-input"
          type="text"
          name="orderOrReceiptDate"
          value={orderOrReceiptDate}
          onChange={(e) => setOrderOrReceiptDate(e.target.value)}
          maxLength={80}
          placeholder="npr. 1. 12. 2026"
        />
      </label>

      <label className="withdrawal-label">
        Dodatno sporočilo (neobvezno)
        <textarea
          className="withdrawal-input withdrawal-input--area"
          name="message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={2000}
          rows={3}
        />
      </label>

      <p className="withdrawal-declaration">
        Z gumbom spodaj oddam nedvoumno obvestilo, da odstopam od pogodbe glede
        zgoraj navedenega naročila oziroma izdelkov. Razloga za odstop ni
        treba navesti.
      </p>

      {errors.form ? (
        <p className="withdrawal-error" role="alert">
          {errors.form}
        </p>
      ) : null}

      <button
        type="submit"
        className="withdrawal-submit btn-commerce-primary"
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Pošiljam …" : "Potrdi odstop od pogodbe"}
      </button>
    </form>
  );
}

export function WithdrawalPrintButton() {
  return (
    <button
      type="button"
      className="withdrawal-print-btn"
      onClick={() => window.print()}
    >
      Natisni obrazec
    </button>
  );
}
