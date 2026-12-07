"use client";

import { FormEvent, useId, useState } from "react";
import { AccountPageHeader } from "@/components/account/AccountPageHeader";
import { createBrowserSupabase } from "@/lib/supabase/client";

type Address = {
  id: string;
  full_name: string;
  line1: string;
  line2: string | null;
  city: string;
  postal_code: string;
  country: string;
  phone: string | null;
  is_default: boolean;
};

const emptyForm = {
  fullName: "",
  line1: "",
  line2: "",
  city: "",
  postalCode: "",
  phone: "",
};

export function AddressesManager({ initial }: { initial: Address[] }) {
  const formTitleId = useId();
  const deleteTitleId = useId();
  const [addresses, setAddresses] = useState(initial);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setError(null);
    setMessage(null);
    setShowForm(true);
  }

  function openEdit(address: Address) {
    setEditingId(address.id);
    setForm({
      fullName: address.full_name,
      line1: address.line1,
      line2: address.line2 ?? "",
      city: address.city,
      postalCode: address.postal_code,
      phone: address.phone ?? "",
    });
    setError(null);
    setMessage(null);
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const supabase = createBrowserSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setError("Seja je potekla. Prijavi se znova.");
        setPending(false);
        return;
      }

      const payload = {
        full_name: form.fullName,
        line1: form.line1,
        line2: form.line2 || null,
        city: form.city,
        postal_code: form.postalCode,
        country: "SI",
        phone: form.phone || null,
      };

      if (editingId) {
        const { data, error: updateError } = await supabase
          .from("customer_addresses")
          .update(payload)
          .eq("id", editingId)
          .eq("user_id", user.id)
          .select("*")
          .single();
        if (updateError || !data) {
          setError("Naslova ni bilo mogoče posodobiti.");
          setPending(false);
          return;
        }
        setAddresses((prev) =>
          prev.map((a) => (a.id === editingId ? (data as Address) : a))
        );
        setMessage("Naslov je posodobljen.");
      } else {
        const { data, error: insertError } = await supabase
          .from("customer_addresses")
          .insert({
            user_id: user.id,
            ...payload,
            is_default: addresses.length === 0,
          })
          .select("*")
          .single();
        if (insertError || !data) {
          setError("Naslova ni bilo mogoče shraniti.");
          setPending(false);
          return;
        }
        setAddresses((prev) => [data as Address, ...prev]);
        setMessage("Naslov je shranjen.");
      }

      setPending(false);
      closeForm();
    } catch {
      setError("Omrežna napaka. Vneseni podatki so ohranjeni.");
      setPending(false);
    }
  }

  async function confirmDelete() {
    if (!deleteId || deletePending) return;
    setDeletePending(true);
    setError(null);
    try {
      const supabase = createBrowserSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setError("Seja je potekla.");
        setDeletePending(false);
        return;
      }
      const { error: delError } = await supabase
        .from("customer_addresses")
        .delete()
        .eq("id", deleteId)
        .eq("user_id", user.id);
      if (delError) {
        setError("Brisanje ni uspelo.");
        setDeletePending(false);
        return;
      }
      setAddresses((prev) => prev.filter((a) => a.id !== deleteId));
      setDeleteId(null);
      setDeletePending(false);
      setMessage("Naslov je odstranjen.");
    } catch {
      setError("Omrežna napaka.");
      setDeletePending(false);
    }
  }

  return (
    <div className="account-addresses">
      <AccountPageHeader
        title="Naslovi"
        description="Shrani naslov za prihodnje nakupe."
        action={
          !showForm ? (
            <button
              type="button"
              className="shop-secondary"
              onClick={openCreate}
            >
              Dodaj naslov
            </button>
          ) : null
        }
      />

      {error && !showForm ? (
        <p className="shop-banner shop-banner--error" role="alert">
          {error}
        </p>
      ) : null}
      {message && !showForm ? (
        <p className="purchase-feedback-msg" role="status" aria-live="polite">
          {message}
        </p>
      ) : null}

      {addresses.length === 0 && !showForm ? (
        <p className="account-body">Še nimaš shranjenih naslovov.</p>
      ) : (
        <ul className="account-address-list">
          {addresses.map((address) => (
            <li key={address.id} className="account-address-card">
              <div className="account-address-card-body">
                <p className="account-address-name">{address.full_name}</p>
                <p className="account-body">
                  {address.line1}
                  {address.line2 ? `, ${address.line2}` : ""}
                  <br />
                  {address.postal_code} {address.city}
                  <br />
                  {address.country === "SI" ? "Slovenija" : address.country}
                  {address.phone ? (
                    <>
                      <br />
                      {address.phone}
                    </>
                  ) : null}
                </p>
                {address.is_default ? (
                  <p className="account-default-badge">Privzeto</p>
                ) : null}
              </div>
              <div className="account-address-actions">
                <button
                  type="button"
                  className="shop-secondary"
                  onClick={() => openEdit(address)}
                >
                  Uredi
                </button>
                <button
                  type="button"
                  className="shop-secondary"
                  onClick={() => setDeleteId(address.id)}
                >
                  Odstrani
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {showForm ? (
        <form
          className="shop-form account-form account-address-editor"
          onSubmit={onSubmit}
          aria-labelledby={formTitleId}
          noValidate
        >
          <h2 id={formTitleId} className="account-section-title">
            {editingId ? "Uredi naslov" : "Nov naslov"}
          </h2>
          {error ? (
            <p className="shop-field-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="shop-field">
            <label className="shop-label" htmlFor="addr-name">
              Ime in priimek
            </label>
            <input
              id="addr-name"
              className="shop-input"
              required
              autoComplete="name"
              value={form.fullName}
              onChange={(e) =>
                setForm((f) => ({ ...f, fullName: e.target.value }))
              }
            />
          </div>
          <div className="shop-field">
            <label className="shop-label" htmlFor="addr-line1">
              Ulica in hišna številka
            </label>
            <input
              id="addr-line1"
              className="shop-input"
              required
              autoComplete="address-line1"
              value={form.line1}
              onChange={(e) =>
                setForm((f) => ({ ...f, line1: e.target.value }))
              }
            />
          </div>
          <div className="shop-field">
            <label className="shop-label" htmlFor="addr-line2">
              Dodatni podatki <span className="shop-optional">(neobvezno)</span>
            </label>
            <input
              id="addr-line2"
              className="shop-input"
              autoComplete="address-line2"
              value={form.line2}
              onChange={(e) =>
                setForm((f) => ({ ...f, line2: e.target.value }))
              }
            />
          </div>
          <div className="shop-field-row">
            <div className="shop-field">
              <label className="shop-label" htmlFor="addr-postal">
                Poštna številka
              </label>
              <input
                id="addr-postal"
                className="shop-input"
                required
                autoComplete="postal-code"
                value={form.postalCode}
                onChange={(e) =>
                  setForm((f) => ({ ...f, postalCode: e.target.value }))
                }
              />
            </div>
            <div className="shop-field">
              <label className="shop-label" htmlFor="addr-city">
                Kraj
              </label>
              <input
                id="addr-city"
                className="shop-input"
                required
                autoComplete="address-level2"
                value={form.city}
                onChange={(e) =>
                  setForm((f) => ({ ...f, city: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="shop-field">
            <label className="shop-label" htmlFor="addr-phone">
              Telefon <span className="shop-optional">(neobvezno)</span>
            </label>
            <input
              id="addr-phone"
              className="shop-input"
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(e) =>
                setForm((f) => ({ ...f, phone: e.target.value }))
              }
            />
          </div>
          <div className="account-form-actions">
            <button type="submit" className="shop-primary" disabled={pending}>
              {pending ? "Shranjujem…" : "Shrani naslov"}
            </button>
            <button
              type="button"
              className="shop-secondary"
              onClick={closeForm}
              disabled={pending}
            >
              Prekliči
            </button>
          </div>
        </form>
      ) : null}

      {deleteId ? (
        <div
          className="account-dialog-backdrop"
          role="presentation"
          onClick={() => !deletePending && setDeleteId(null)}
        >
          <div
            className="account-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={deleteTitleId}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={deleteTitleId} className="account-section-title">
              Odstrani naslov?
            </h2>
            <p className="account-body">
              Naslov bo trajno odstranjen iz tvojega računa.
            </p>
            <div className="account-form-actions">
              <button
                type="button"
                className="shop-primary"
                onClick={confirmDelete}
                disabled={deletePending}
              >
                {deletePending ? "Odstranjujem…" : "Odstrani"}
              </button>
              <button
                type="button"
                className="shop-secondary"
                onClick={() => setDeleteId(null)}
                disabled={deletePending}
              >
                Prekliči
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
