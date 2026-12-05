"use client";

import { useEffect, useRef, useState } from "react";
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
    <div className="admin-pwa-chrome">
      {updateReady ? (
        <div className="admin-pwa-update" role="status">
          <span>Na voljo je posodobitev aplikacije.</span>
          <button type="button" className="shop-secondary" onClick={onApplyUpdate}>
            Osveži
          </button>
        </div>
      ) : null}
      {status ? (
        <p className="admin-pwa-hint" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

/** Settings install block — uses shared beforeinstallprompt capture. */
export function AdminInstallPanel() {
  const [, bump] = useState(0);
  const [standalone, setStandalone] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    setStandalone(isAdminStandaloneDisplay());
    setIosHint(!isAdminStandaloneDisplay() && isAdminIosSafari());
    setSupported("serviceWorker" in navigator);
    return subscribeAdminInstall(() => bump((n) => n + 1));
  }, []);

  const deferred = getDeferredAdminInstall();

  if (standalone) {
    return (
      <p className="shop-lead">Aplikacija je nameščena (samostojni način).</p>
    );
  }

  if (!supported) {
    return (
      <p className="shop-lead">Ta brskalnik ne podpira namestitve PWA.</p>
    );
  }

  return (
    <div className="admin-install-panel">
      {deferred ? (
        <button
          type="button"
          className="shop-primary admin-install-btn"
          onClick={async () => {
            await deferred.prompt();
            await deferred.userChoice;
            setDeferredAdminInstall(null);
          }}
        >
          Namesti aplikacijo
        </button>
      ) : iosHint ? (
        <p className="shop-lead">
          Na iPhone/iPad: tapnite Deli, nato »Dodaj na začetni zaslon«.
        </p>
      ) : (
        <p className="shop-lead">
          Namestitev bo na voljo, ko brskalnik ponudi možnost (Chrome/Edge na
          Androidu ali namizju). Samodejnih pojavnih oken ni.
        </p>
      )}
    </div>
  );
}
