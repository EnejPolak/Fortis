"use client";

import { useState } from "react";

export function AdminCopyAddressButton({ text }: { text: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className="admin-shipping-copy">
      <button
        type="button"
        className="admin-btn admin-btn--secondary"
        onClick={onCopy}
      >
        Kopiraj naslov
      </button>
      {status === "copied" ? (
        <p className="admin-helper" role="status">
          Naslov je kopiran.
        </p>
      ) : null}
      {status === "error" ? (
        <p className="admin-banner admin-banner--error" role="alert">
          Kopiranje naslova ni uspelo.
        </p>
      ) : null}
    </div>
  );
}
