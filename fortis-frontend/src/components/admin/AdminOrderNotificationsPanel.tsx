"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

type SampleChannelStatus =
  | "provider_accepted"
  | "queued"
  | "failed"
  | "skipped";

type SampleEmailResult = {
  attempted: boolean;
  status: SampleChannelStatus;
  intendedMerchantEmail: string | null;
  deliveredTo: string | null;
  testRedirectActive: boolean;
  subject: string | null;
  inboxDeliveryConfirmed: false;
  error: string | null;
};

type SamplePushResult = {
  attempted: boolean;
  status: SampleChannelStatus;
  providerAccepted: boolean;
  deviceDisplayConfirmed: false;
  needsEnable: boolean;
  error: string | null;
};

function sampleStatusLabel(status: SampleChannelStatus): string {
  switch (status) {
    case "provider_accepted":
      return "ponudnik sprejel";
    case "queued":
      return "v vrsti";
    case "failed":
      return "neuspešno";
    case "skipped":
      return "preskočeno";
  }
}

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

async function ensureAdminServiceWorker(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/admin/");
  const reg =
    existing ??
    (await navigator.serviceWorker.register("/admin/sw.js", {
      scope: "/admin/",
    }));
  await navigator.serviceWorker.ready;
  // Prefer the registration that owns /admin/ scope.
  return (await navigator.serviceWorker.getRegistration("/admin/")) ?? reg;
}

export function AdminOrderNotificationsPanel() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"ok" | "error" | "info">("info");
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [iosHint, setIosHint] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [localEndpoint, setLocalEndpoint] = useState<string | null>(null);
  const [swReady, setSwReady] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleEmail, setSampleEmail] = useState<SampleEmailResult | null>(null);
  const [samplePush, setSamplePush] = useState<SamplePushResult | null>(null);
  const inFlightRef = useRef(false);
  const sampleInFlightRef = useRef(false);

  const refreshLocalSubscription = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setLocalEndpoint(null);
      setSwReady(false);
      return;
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration("/admin/");
      setSwReady(Boolean(reg?.active || reg?.waiting || reg?.installing));
      const sub = await reg?.pushManager.getSubscription();
      setLocalEndpoint(sub?.endpoint ?? null);
    } catch {
      setLocalEndpoint(null);
      setSwReady(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/admin/push/subscribe", { cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as StatusPayload & {
      error?: string;
    };
    if (!res.ok) {
      setMessageTone("error");
      setMessage(json.error ?? "Stanja ni bilo mogoče naložiti.");
      return;
    }
    setStatus(json);
    await refreshLocalSubscription();
  }, [refreshLocalSubscription]);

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

  const deviceEnrolled = Boolean(localEndpoint);
  const serverHasSubs = Boolean(status?.subscriptions?.length);
  const staleServerOnly = serverHasSubs && !deviceEnrolled;

  function setStatusMessage(tone: "ok" | "error" | "info", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function enableNotifications() {
    if (busy || sampleBusy || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    setMessage(null);
    try {
      if (permission === "unsupported") {
        setStatusMessage("error", "Ta brskalnik ne podpira Web Push obvestil.");
        return;
      }
      if (!status?.configured || !status.publicKey) {
        setStatusMessage(
          "error",
          "Web Push na strežniku še ni konfiguriran (manjkajo VAPID spremenljivke)."
        );
        return;
      }
      if (iosHint && !standalone) {
        setStatusMessage(
          "error",
          "Na iPhone/iPad najprej namestite skrbniško aplikacijo (Deli → Dodaj na začetni zaslon), nato omogočite obvestila v nameščeni aplikaciji."
        );
        return;
      }

      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm === "denied") {
        setStatusMessage(
          "error",
          "Dovoljenje za obvestila je zavrnjeno. V nastavitvah iOS za Fortis Admin omogočite Obvestila, nato poskusite znova."
        );
        return;
      }
      if (perm !== "granted") {
        setStatusMessage(
          "error",
          "Dovoljenje za obvestila ni podano. Poskusite znova in potrdite dovoljenje."
        );
        return;
      }

      const reg = await ensureAdminServiceWorker();
      if (!reg) {
        setStatusMessage(
          "error",
          "Service worker za /admin/ ni pripravljen. Osvežite aplikacijo in poskusite znova."
        );
        return;
      }

      // Drop stale local subscription (e.g. after PWA reinstall / VAPID rotation).
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await existing.unsubscribe().catch(() => undefined);
      }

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
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatusMessage(
          "error",
          json.error ?? "Naročnine ni bilo mogoče shraniti na strežnik."
        );
        return;
      }
      setLocalEndpoint(subscription.endpoint);
      setSwReady(true);
      setStatusMessage("ok", "Obvestila so omogočena na tej napravi.");
      await refresh();
    } catch (error) {
      const detail =
        error instanceof Error && error.name === "NotAllowedError"
          ? "Dovoljenje ni bilo odobreno."
          : "Omogočanje obvestil ni uspelo. Preverite dovoljenja in da ste v nameščeni Admin PWA.";
      setStatusMessage("error", detail);
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function disableNotifications() {
    if (busy || sampleBusy || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    setMessage(null);
    try {
      let endpoint: string | null = localEndpoint;
      const reg = await navigator.serviceWorker.getRegistration("/admin/");
      const existing = await reg?.pushManager.getSubscription();
      endpoint = existing?.endpoint ?? endpoint;
      if (existing) {
        await existing.unsubscribe().catch(() => undefined);
      }
      const res = await fetch("/api/admin/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatusMessage("error", json.error ?? "Odjava ni uspela.");
        return;
      }
      setLocalEndpoint(null);
      setStatusMessage("ok", "Obvestila na tej napravi so onemogočena.");
      await refresh();
    } catch {
      setStatusMessage("error", "Odjava ni uspela.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function sendTest() {
    if (busy || sampleBusy || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    setMessage(null);
    try {
      if (permission !== "granted") {
        setStatusMessage(
          "error",
          permission === "denied"
            ? "Dovoljenje je zavrnjeno — obvestila ne morejo priti na napravo."
            : "Najprej omogočite dovoljenje za obvestila."
        );
        return;
      }

      const reg = await ensureAdminServiceWorker();
      const existing = await reg.pushManager.getSubscription();
      if (!existing?.endpoint) {
        setStatusMessage(
          "error",
          "Na tej napravi ni aktivne push naročnine. Tapnite »Omogoči obvestila«."
        );
        setLocalEndpoint(null);
        return;
      }
      setLocalEndpoint(existing.endpoint);

      const res = await fetch("/api/admin/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: existing.endpoint }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        needsResubscribe?: boolean;
        providerAccepted?: boolean;
        deviceDisplayConfirmed?: boolean;
        statusCode?: number | null;
      };

      if (!res.ok || !json.providerAccepted) {
        if (json.needsResubscribe) {
          setLocalEndpoint(null);
          await refresh();
        }
        setStatusMessage(
          "error",
          json.error ??
            "Testno obvestilo ni bilo sprejeto pri ponudniku. Poskusite znova omogočiti obvestila."
        );
        return;
      }

      setStatusMessage(
        "ok",
        "Ponudnik je sprejel testno obvestilo (takojšnje pošiljanje). Prihod na zaslon ni potrjen tukaj — če ga ni v nekaj sekundah, preverite iOS Obvestila / Focus."
      );
      await refresh();
    } catch {
      setStatusMessage("error", "Testno obvestilo ni uspelo (omrežna napaka).");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function sendSampleOrder() {
    if (busy || sampleBusy || sampleInFlightRef.current) return;
    sampleInFlightRef.current = true;
    setSampleBusy(true);
    setSampleEmail(null);
    setSamplePush(null);
    setMessage(null);
    try {
      let endpoint: string | null = localEndpoint;
      try {
        const reg = await navigator.serviceWorker.getRegistration("/admin/");
        const existing = await reg?.pushManager.getSubscription();
        endpoint = existing?.endpoint ?? endpoint;
        if (endpoint) setLocalEndpoint(endpoint);
      } catch {
        // Push is optional for the sample — email can still run.
      }

      const res = await fetch("/api/admin/notifications/sample-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        rateLimited?: boolean;
        email?: SampleEmailResult;
        push?: SamplePushResult;
      };

      if (json.email) setSampleEmail(json.email);
      if (json.push) setSamplePush(json.push);

      if (res.status === 429) {
        setStatusMessage(
          "error",
          json.error ?? "Preveč zahtevkov. Poskusite znova čez minuto."
        );
        return;
      }

      if (!res.ok && !json.email && !json.push) {
        setStatusMessage(
          "error",
          json.error ?? "Test naročila ni uspel."
        );
        return;
      }

      if (json.push?.needsEnable) {
        await refreshLocalSubscription();
      }
    } catch {
      setStatusMessage("error", "Test naročila ni uspel (omrežna napaka).");
    } finally {
      sampleInFlightRef.current = false;
      setSampleBusy(false);
    }
  }

  return (
    <div>
      <h2 className="admin-section-title">Obvestila o naročilih</h2>
      <p className="admin-helper" style={{ marginBottom: "0.85rem" }}>
        Prejmi obvestilo, ko je novo naročilo plačano.
      </p>
      <p className="admin-muted" style={{ marginBottom: "1rem" }}>
        Na iPhone deluje samo v nameščeni Admin PWA (začetni zaslon), z
        dovoljenjem Obvestila. To ni garancija za dostavo v realnem času.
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

      {staleServerOnly ? (
        <p className="admin-helper" style={{ marginBottom: "0.85rem" }}>
          Na strežniku obstaja stara naročnina, na tej napravi pa lokalne ni
          (pogosto po ponovni namestitvi PWA). Znova omogočite obvestila.
        </p>
      ) : null}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem" }}>
        {!deviceEnrolled ? (
          <button
            type="button"
            className="admin-btn admin-btn--primary"
            onClick={() => void enableNotifications()}
            disabled={busy || sampleBusy || permission === "unsupported"}
          >
            {staleServerOnly ? "Znova omogoči obvestila" : "Omogoči obvestila"}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={() => void disableNotifications()}
              disabled={busy || sampleBusy}
            >
              Onemogoči na tej napravi
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => void sendTest()}
              disabled={busy || sampleBusy}
            >
              {busy ? "Pošiljam…" : "Pošlji testno obvestilo"}
            </button>
          </>
        )}
      </div>

      {permission === "denied" ? (
        <p className="admin-helper" style={{ marginTop: "0.85rem" }}>
          Dovoljenje je zavrnjeno. V nastavitvah iOS/brskalnika za Fortis Admin
          znova omogočite Obvestila, nato osvežite aplikacijo.
        </p>
      ) : null}

      <p className="admin-muted" style={{ marginTop: "0.85rem" }}>
        Dovoljenje: {permission}
        {" · "}
        SW: {swReady ? "aktiven" : "ni pripravljen"}
        {" · "}
        Ta naprava: {deviceEnrolled ? "naročena" : "ni naročena"}
        {status?.subscriptions[0]?.endpointHost
          ? ` · strežnik: ${status.subscriptions[0].endpointHost}`
          : ""}
      </p>

      {message ? (
        <p
          className="admin-helper"
          style={{
            marginTop: "0.85rem",
            color:
              messageTone === "error"
                ? "var(--admin-danger, #e8a0a0)"
                : messageTone === "ok"
                  ? "var(--admin-ok, #a8c5a8)"
                  : undefined,
          }}
          role="status"
        >
          {message}
        </p>
      ) : null}

      <div style={{ marginTop: "1.5rem", paddingTop: "1.25rem", borderTop: "1px solid var(--admin-border, #34342F)" }}>
        <h3 className="admin-section-title" style={{ fontSize: "1.05rem" }}>
          Test naročila
        </h3>
        <p className="admin-helper" style={{ marginBottom: "0.85rem" }}>
          Pošlje vzorčno e-pošto in potisno obvestilo. Ne ustvari naročila in ne
          spremeni zaloge.
        </p>
        <button
          type="button"
          className="admin-btn admin-btn--secondary"
          onClick={() => void sendSampleOrder()}
          disabled={busy || sampleBusy}
        >
          {sampleBusy ? "Pošiljam…" : "Pošlji test naročila"}
        </button>

        {sampleEmail || samplePush ? (
          <div
            style={{ marginTop: "0.85rem", display: "grid", gap: "0.65rem" }}
            role="status"
          >
            {sampleEmail ? (
              <p className="admin-helper" style={{ margin: 0 }}>
                E-pošta: {sampleStatusLabel(sampleEmail.status)}
                {sampleEmail.testRedirectActive
                  ? ` · EMAIL_TEST_RECIPIENT aktiven → ${sampleEmail.deliveredTo ?? "—"} (namenjeno ${sampleEmail.intendedMerchantEmail ?? "—"})`
                  : sampleEmail.deliveredTo
                    ? ` · za ${sampleEmail.deliveredTo}`
                    : ""}
                {sampleEmail.subject ? ` · zadeva: ${sampleEmail.subject}` : ""}
                {sampleEmail.status === "provider_accepted"
                  ? " · sprejem v nabiralnik ni potrjen tukaj"
                  : ""}
                {sampleEmail.error ? ` · ${sampleEmail.error}` : ""}
              </p>
            ) : null}
            {samplePush ? (
              <p className="admin-helper" style={{ margin: 0 }}>
                Push: {sampleStatusLabel(samplePush.status)}
                {samplePush.status === "provider_accepted"
                  ? " · prikaz na napravi ni potrjen tukaj"
                  : ""}
                {samplePush.needsEnable
                  ? " · omogočite obvestila na tej napravi (gumb zgoraj), nato lahko ponovite test"
                  : ""}
                {samplePush.error ? ` · ${samplePush.error}` : ""}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
