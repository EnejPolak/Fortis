"use client";

import { FormEvent, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { invoiceSendStatusLabel } from "@/lib/commerce/invoice";
import type {
  AdminInvoiceSendView,
  AdminInvoiceVersionView,
} from "@/lib/commerce/invoice-admin";

function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("sl-SI", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminInvoicePanel({
  orderNumber,
  current,
  history,
  lastSend,
}: {
  orderNumber: string;
  current: AdminInvoiceVersionView | null;
  history: AdminInvoiceVersionView[];
  lastSend: AdminInvoiceSendView | null;
}) {
  const router = useRouter();
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadPending, setUploadPending] = useState(false);
  const [sendPending, setSendPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlightSendId = useRef<string | null>(null);

  async function onUpload(e: FormEvent) {
    e.preventDefault();
    if (uploadPending) return;
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("Izberite PDF datoteko.");
      return;
    }
    setUploadPending(true);
    setMsg(null);
    setError(null);
    try {
      const body = new FormData();
      body.set("orderNumber", orderNumber);
      body.set("file", file);
      const res = await fetch("/api/admin/orders/invoice/upload", {
        method: "POST",
        body,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Nalaganje ni uspelo.");
        setUploadPending(false);
        return;
      }
      setMsg(
        current
          ? "Nova različica računa je shranjena. E-pošta ni bila poslana."
          : "Račun je naložen. E-pošta ni bila poslana."
      );
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch {
      setError("Omrežna napaka.");
    }
    setUploadPending(false);
  }

  async function onSend() {
    if (sendPending || !current) return;
    if (inFlightSendId.current) return;

    const sendOperationId = crypto.randomUUID();
    inFlightSendId.current = sendOperationId;
    setSendPending(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/orders/invoice/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber, sendOperationId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Pošiljanje ni uspelo.");
        setSendPending(false);
        inFlightSendId.current = null;
        return;
      }
      setMsg(
        data.duplicate
          ? "Pošiljanje je že bilo zabeleženo (zaščita pred podvojitvijo)."
          : "Račun je v čakalni vrsti za pošiljanje kupcu."
      );
      router.refresh();
    } catch {
      setError("Omrežna napaka.");
    }
    setSendPending(false);
    inFlightSendId.current = null;
  }

  const fileUrl = current
    ? `/api/admin/orders/invoice/file?orderNumber=${encodeURIComponent(orderNumber)}&versionId=${encodeURIComponent(current.id)}`
    : null;

  const hasBeenSent =
    lastSend?.status === "provider_accepted" ||
    Boolean(lastSend?.providerAcceptedAt);

  return (
    <div style={{ display: "grid", gap: "0.95rem" }}>
      <p className="admin-helper" style={{ margin: 0 }}>
        Naložite zunaj pripravljen PDF. Sistem ne ustvarja računov in ne
        dodeljuje številk. Nalaganje samo ne pošlje e-pošte.
      </p>

      {current ? (
        <div
          style={{
            display: "grid",
            gap: "0.45rem",
            padding: "0.85rem 0.9rem",
            border: "1px solid var(--admin-border)",
            borderRadius: "2px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
            <strong style={{ wordBreak: "break-word" }}>
              {current.originalFilename}
            </strong>
            <span className="admin-muted">v{current.version}</span>
          </div>
          <p className="admin-muted" style={{ margin: 0 }}>
            Naloženo {formatWhen(current.uploadedAt)} ·{" "}
            {formatBytes(current.byteSize)}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
            <a
              className="admin-btn admin-btn--secondary admin-btn--sm"
              href={fileUrl ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
            >
              Predogled
            </a>
            <a
              className="admin-btn admin-btn--ghost admin-btn--sm"
              href={`${fileUrl}&disposition=attachment`}
            >
              Prenesi
            </a>
          </div>
        </div>
      ) : (
        <p className="admin-muted" style={{ margin: 0 }}>
          Še ni naloženega računa.
        </p>
      )}

      <form onSubmit={onUpload} style={{ display: "grid", gap: "0.65rem" }}>
        <label className="admin-field" htmlFor={inputId}>
          <span className="admin-label">
            {current ? "Zamenjaj PDF (nova različica)" : "PDF račun"}
          </span>
          <input
            id={inputId}
            ref={fileRef}
            className="admin-input"
            type="file"
            accept="application/pdf,.pdf"
            disabled={uploadPending}
          />
        </label>
        <button
          type="submit"
          className="admin-btn admin-btn--secondary"
          disabled={uploadPending}
        >
          {uploadPending ? "Nalagam…" : current ? "Naloži novo različico" : "Naloži PDF"}
        </button>
      </form>

      <div
        style={{
          display: "grid",
          gap: "0.55rem",
          paddingTop: "0.35rem",
          borderTop: "1px solid var(--admin-border)",
        }}
      >
        <p className="admin-muted" style={{ margin: 0 }}>
          Stanje e-pošte:{" "}
          <strong style={{ color: "var(--admin-text)" }}>
            {invoiceSendStatusLabel(lastSend?.status ?? "none")}
          </strong>
          {lastSend ? (
            <>
              {" "}
              · zahtevano {formatWhen(lastSend.createdAt)}
              {lastSend.providerAcceptedAt
                ? ` · sprejeto pri ponudniku ${formatWhen(lastSend.providerAcceptedAt)}`
                : null}
            </>
          ) : null}
        </p>
        <p className="admin-helper" style={{ margin: 0 }}>
          Stanje pomeni sprejem pri ponudniku e-pošte, ne dostave v nabiralnik.
        </p>
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          disabled={!current || sendPending}
          onClick={() => void onSend()}
        >
          {sendPending
            ? "Pošiljam…"
            : hasBeenSent
              ? "Ponovno pošlji račun"
              : "Pošlji račun kupcu"}
        </button>
      </div>

      {history.length > 1 ? (
        <details>
          <summary className="admin-muted" style={{ cursor: "pointer" }}>
            Zgodovina različic ({history.length})
          </summary>
          <ul style={{ margin: "0.65rem 0 0", paddingLeft: "1.1rem" }}>
            {history.map((v) => (
              <li key={v.id} style={{ marginBottom: "0.35rem" }}>
                <span className="admin-muted">v{v.version}</span>{" "}
                {v.originalFilename} · {formatWhen(v.uploadedAt)}
                {" · "}
                <a
                  className="admin-link"
                  href={`/api/admin/orders/invoice/file?orderNumber=${encodeURIComponent(orderNumber)}&versionId=${encodeURIComponent(v.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  odpri
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {error ? <p className="admin-banner admin-banner--error">{error}</p> : null}
      {msg ? <p className="admin-banner admin-banner--ok">{msg}</p> : null}
    </div>
  );
}
