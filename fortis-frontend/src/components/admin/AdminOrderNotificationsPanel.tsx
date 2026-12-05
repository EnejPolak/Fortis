"use client";

import { useCallback, useEffect, useState } from "react";
import {
  isAdminIosSafari,
  isAdminStandaloneDisplay,
} from "@/lib/admin-pwa-install";

type StatusPayload = {
  configured: boolean;
  publicKey: string | null;
  subscriptions: Array<{
    id: string;
    enabled: boolean;
    updatedAt: string;
    endpointHost: string;
  }>;
};

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function AdminOrderNotificationsPanel() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    "default"
  );
  const [iosHint, setIosHint] = useState(false);
  const [standalone, setStandalone] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/admin/push/subscribe", { cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as StatusPayload & {
      error?: string;
    };
    if (!res.ok) {
      setMessage(json.error ?? "Stanja ni bilo mogoče naložiti.");
      return;
    }
    setStatus(json);
  }, []);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;
    if (!supported) {
      setPermission("unsupported");
    } else {
      setPermission(Notification.permission);
    }
    setIosHint(isAdminIosSafari());
    setStandalone(isAdminStandaloneDisplay());
    void refresh();
  }, [refresh]);

  const enabledHere = Boolean(status?.subscriptions?.length);

  async function enableNotifications() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      if (permission === "unsupported") {
        setMessage("Ta brskalnik ne podpira Web Push obvestil.");
        return;
      }
      if (!status?.configured || !status.publicKey) {
        setMessage("Web Push na strežniku še ni konfiguriran.");
        return;
      }
      if (iosHint && !standalone) {
        setMessage(
          "Na iPhone/iPad najprej namestite skrbniško aplikacijo (Deli → Dodaj na začetni zaslon), nato omogočite obvestila v nameščeni aplikaciji."
        );
        return;
      }

      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setMessage(
          "Dovoljenje za obvestila je zavrnjeno. Omogočite jih v nastavitvah brskalnika za to stran."
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/admin/sw.js", {
        scope: "/admin/",
      });
      await navigator.serviceWorker.ready;

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          status.publicKey
        ) as BufferSource,
      });

      const res = await fetch("/api/admin/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(json.error ?? "Naročnine ni bilo mogoče shraniti.");
        return;
      }
      setMessage("Obvestila so omogočena na tej napravi.");
      await refresh();
    } catch {
      setMessage("Omogočanje obvestil ni uspelo.");
    } finally {
      setBusy(false);
    }
  }

  async function disableNotifications() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      let endpoint: string | null = null;
      const reg = await navigator.serviceWorker.getRegistration("/admin/");
      const existing = await reg?.pushManager.getSubscription();
      endpoint = existing?.endpoint ?? null;
      if (existing) {
        await existing.unsubscribe().catch(() => undefined);
      }
      const res = await fetch("/api/admin/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(json.error ?? "Odjava ni uspela.");
        return;
      }
      setMessage("Obvestila na tej napravi so onemogočena.");
      await refresh();
    } catch {
      setMessage("Odjava ni uspela.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/admin/");
      const existing = await reg?.pushManager.getSubscription();
      const res = await fetch("/api/admin/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: existing?.endpoint ?? null }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(json.error ?? "Testno obvestilo ni uspelo.");
        return;
      }
      setMessage("Testno obvestilo je v obdelavi za to napravo.");
    } catch {
      setMessage("Testno obvestilo ni uspelo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2 className="admin-section-title">Obvestila o naročilih</h2>
      <p className="admin-helper" style={{ marginBottom: "0.85rem" }}>
        Prejmi obvestilo, ko je novo naročilo plačano.
      </p>
      <p className="admin-muted" style={{ marginBottom: "1rem" }}>
        Dostava je odvisna od brskalnika, dovoljenj naprave in (na iOS) namestitve
        PWA na začetni zaslon. To ni garancija za dostavo v realnem času.
      </p>

      {permission === "unsupported" ? (
        <p className="admin-helper">Ta brskalnik ne podpira Web Push.</p>
      ) : null}

      {iosHint && !standalone ? (
        <p className="admin-helper" style={{ marginBottom: "0.85rem" }}>
          iPhone/iPad: najprej Deli → »Dodaj na začetni zaslon«, nato odprite
          nameščeno aplikacijo in omogočite obvestila.
        </p>
      ) : null}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem" }}>
        {!enabledHere ? (
          <button
            type="button"
            className="admin-btn admin-btn--primary"
            onClick={enableNotifications}
            disabled={busy || permission === "unsupported"}
          >
            Omogoči obvestila
          </button>
        ) : (
          <>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={disableNotifications}
              disabled={busy}
            >
              Onemogoči na tej napravi
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={sendTest}
              disabled={busy}
            >
              Pošlji testno obvestilo
            </button>
          </>
        )}
      </div>

      {permission === "denied" ? (
        <p className="admin-helper" style={{ marginTop: "0.85rem" }}>
          Dovoljenje je zavrnjeno. V nastavitvah brskalnika za to stran znova
          omogočite obvestila, nato osvežite stran.
        </p>
      ) : null}

      {enabledHere ? (
        <p className="admin-muted" style={{ marginTop: "0.85rem" }}>
          Aktivne naročnine: {status?.subscriptions.length ?? 0}
          {status?.subscriptions[0]?.endpointHost
            ? ` · ${status.subscriptions[0].endpointHost}`
            : ""}
        </p>
      ) : null}

      {message ? (
        <p className="admin-helper" style={{ marginTop: "0.85rem" }} role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
