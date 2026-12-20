"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  getDeferredAdminInstall,
  isAdminIosSafari,
  isAdminStandaloneDisplay,
  setDeferredAdminInstall,
  subscribeAdminInstall,
  type BeforeInstallPromptEvent,
} from "@/lib/admin-pwa-install";

/**
 * Registers the admin-only service worker (scope /admin/).
 * Captures install prompt for settings; shows discreet update refresh.
 * Storefront never mounts this.
 */
export function AdminPwaRegister() {
  const [updateReady, setUpdateReady] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);

  useEffect(() => {
    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferredAdminInstall(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferredAdminInstall(null);
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;
    let reg: ServiceWorkerRegistration | undefined;

    const onUpdateFound = () => {
      if (!reg?.installing) return;
      const installing = reg.installing;
      installing.addEventListener("statechange", () => {
        if (
          installing.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          waitingWorkerRef.current = reg?.waiting ?? installing;
          if (!cancelled) setUpdateReady(true);
        }
      });
    };

    navigator.serviceWorker
      .register("/admin/sw.js", { scope: "/admin/" })
      .then((registration) => {
        if (cancelled) return;
        reg = registration;
        if (registration.waiting && navigator.serviceWorker.controller) {
          waitingWorkerRef.current = registration.waiting;
          setUpdateReady(true);
        }
        registration.addEventListener("updatefound", onUpdateFound);
        void registration.update();
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("Registracija PWA ni uspela (HTTPS ali localhost).");
        }
      });

    const onControllerChange = () => {
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange
    );

    return () => {
      cancelled = true;
      reg?.removeEventListener("updatefound", onUpdateFound);
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange
      );
    };
  }, []);

  function onApplyUpdate() {
    const worker = waitingWorkerRef.current;
    if (!worker) {
      window.location.reload();
      return;
    }
    worker.postMessage({ type: "FORTIS_ADMIN_SKIP_WAITING" });
  }

  if (!updateReady && !status) return null;

  return (
    <>
      {updateReady ? (
        <div className="admin-pwa-toast" role="status">
          <span>Na voljo je posodobitev aplikacije.</span>
          <button
            type="button"
            className="admin-btn admin-btn--primary admin-btn--sm"
            onClick={onApplyUpdate}
          >
            Osveži
          </button>
        </div>
      ) : null}
      {status ? (
        <p className="admin-muted" style={{ padding: "0.75rem 1rem" }} role="status">
          {status}
        </p>
      ) : null}
    </>
  );
}

/** Settings install block — uses shared beforeinstallprompt capture. */
function subscribeAdminInstallPanel(onStoreChange: () => void) {
  const unsubscribeInstall = subscribeAdminInstall(onStoreChange);
  if (typeof window === "undefined") return unsubscribeInstall;
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", onStoreChange);
  return () => {
    unsubscribeInstall();
    mq.removeEventListener("change", onStoreChange);
  };
}

function getAdminInstallPanelSnapshot() {
  const standalone = isAdminStandaloneDisplay();
  return [
    standalone ? "1" : "0",
    !standalone && isAdminIosSafari() ? "1" : "0",
    typeof navigator !== "undefined" && "serviceWorker" in navigator ? "1" : "0",
    getDeferredAdminInstall() ? "1" : "0",
  ].join("");
}

function getAdminInstallPanelServerSnapshot() {
  return "0010";
}

export function AdminInstallPanel() {
  const snapshot = useSyncExternalStore(
    subscribeAdminInstallPanel,
    getAdminInstallPanelSnapshot,
    getAdminInstallPanelServerSnapshot
  );
  const standalone = snapshot[0] === "1";
  const iosHint = snapshot[1] === "1";
  const supported = snapshot[2] === "1";
  const deferred = snapshot[3] === "1" ? getDeferredAdminInstall() : null;

  if (standalone) {
    return <p className="admin-helper">Aplikacija je nameščena (samostojni način).</p>;
  }

  if (!supported) {
    return <p className="admin-helper">Ta brskalnik ne podpira namestitve PWA.</p>;
  }

  return (
    <div>
      {deferred ? (
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          onClick={async () => {
            await deferred.prompt();
            await deferred.userChoice;
            setDeferredAdminInstall(null);
          }}
        >
          Namesti aplikacijo
        </button>
      ) : iosHint ? (
        <p className="admin-helper">
          Na iPhone/iPad odprite to stran (/admin/), tapnite Deli, nato »Dodaj
          na začetni zaslon«. Ne nameščajte z javne trgovine — dobili bi
          storefront, ne Fortis Admin.
        </p>
      ) : (
        <p className="admin-helper">
          Namestitev bo na voljo, ko brskalnik ponudi možnost. Samodejnih
          pojavnih oken ni.
        </p>
      )}
    </div>
  );
}
