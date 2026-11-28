"use client";

import { useEffect, useState } from "react";

/**
 * Registers the admin-only service worker (scope /admin/).
 * Does not register on the public storefront.
 */
export function AdminPwaRegister() {
  const [installHint, setInstallHint] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) {
      setInstallHint("Ta brskalnik ne podpira namestitve PWA.");
      return;
    }

    let cancelled = false;
    navigator.serviceWorker
      .register("/admin/sw.js", { scope: "/admin/" })
      .then((reg) => {
        if (cancelled) return;
        if (reg.scope.includes("/admin")) {
          setInstallHint(
            "PWA je pripravljena. Na telefonu: deli → »Dodaj na začetni zaslon« (samo /admin)."
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setInstallHint("Registracija PWA ni uspela (HTTPS ali localhost).");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!installHint) return null;
  return (
    <p className="admin-pwa-hint" role="status">
      {installHint}
    </p>
  );
}
