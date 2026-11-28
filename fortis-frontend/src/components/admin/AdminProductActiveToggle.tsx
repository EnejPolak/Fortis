"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminProductActiveToggle({
  variantId,
  slug,
  catalogueCents,
  initialActive,
  initialStock,
}: {
  variantId: string;
  slug: string;
  catalogueCents: number;
  initialActive: boolean;
  initialStock: number;
}) {
  const router = useRouter();
  const [active, setActive] = useState(initialActive);
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function toggle() {
    if (pending) return;
    setPending(true);
    setMsg(null);
    const next = !active;
    try {
      const res = await fetch("/api/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId,
          slug,
          stockQuantity: initialStock,
          isActive: next,
          catalogueCents,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(data.error ?? "Posodobitev ni uspela.");
        setPending(false);
        return;
      }
      setActive(next);
      router.refresh();
    } catch {
      setMsg("Omrežna napaka.");
    }
    setPending(false);
  }

  return (
    <div className="admin-product-toggle">
      <button
        type="button"
        className="shop-secondary"
        disabled={pending}
        onClick={toggle}
      >
        {pending ? "…" : active ? "Deaktiviraj" : "Aktiviraj"}
      </button>
      {msg ? <span className="admin-muted">{msg}</span> : null}
    </div>
  );
}
