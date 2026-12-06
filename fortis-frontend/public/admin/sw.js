/* FORTIS Admin PWA — scope must remain /admin/
 * Online-only administration: never cache private HTML/API/auth data.
 */
const CACHE_PREFIX = "fortis-admin-";
const STATIC_CACHE = "fortis-admin-static-v5";

/** Explicit allowlist of safe local static assets only. */
const PRECACHE_URLS = [
  "/admin/offline.html",
  "/admin/manifest.webmanifest",
  "/admin/icons/icon-192.png",
  "/admin/icons/icon-512.png",
  "/admin/icons/icon-maskable-512.png",
  "/admin/icons/apple-touch-icon.png",
];

function isAdminOwnedCache(name) {
  return typeof name === "string" && name.startsWith(CACHE_PREFIX);
}

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

function isAllowlistedStatic(pathname) {
  return PRECACHE_URLS.includes(pathname);
}

function isAdminNavigation(request, url) {
  if (request.mode === "navigate") return true;
  if (request.destination === "document") return true;
  const accept = request.headers.get("accept") || "";
  return (
    request.method === "GET" &&
    accept.includes("text/html") &&
    url.pathname.startsWith("/admin")
  );
}

function isPrivateOrMutablePath(pathname) {
  if (pathname.startsWith("/api/")) return true;
  if (pathname.startsWith("/auth/")) return true;
  // Admin app HTML and data routes — network only, never cache.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (isAllowlistedStatic(pathname)) return false;
    if (pathname === "/admin/sw.js") return false;
    return true;
  }
  return false;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => {
        // Do not skipWaiting here — waiting update avoids interrupting unsaved forms.
      })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => isAdminOwnedCache(k) && k !== STATIC_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "FORTIS_ADMIN_SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (!isSameOrigin(url)) return;

  // Only control admin scope + allowlisted static assets for this worker.
  const underAdmin =
    url.pathname === "/admin" || url.pathname.startsWith("/admin/");
  if (!underAdmin && !isAllowlistedStatic(url.pathname)) return;

  // Never intercept non-GET (mutations). No offline queue.
  if (request.method !== "GET" && request.method !== "HEAD") {
    return;
  }

  // Auth / API / admin HTML — network only. Never put in Cache Storage.
  if (isPrivateOrMutablePath(url.pathname) || isAdminNavigation(request, url)) {
    event.respondWith(networkOnlyAdmin(request, url));
    return;
  }

  // Allowlisted static assets — cache-first after precache.
  if (isAllowlistedStatic(url.pathname)) {
    event.respondWith(cacheFirstAllowlist(request));
    return;
  }
});

async function networkOnlyAdmin(request, url) {
  try {
    // Bypass HTTP cache for navigations so deployments are not sticky.
    const init =
      request.mode === "navigate" || request.destination === "document"
        ? { cache: "no-store" }
        : undefined;
    return await fetch(request, init);
  } catch {
    // Network failure only — never replace 401/403/5xx (those resolve).
    if (isAdminNavigation(request, url)) {
      const offline = await caches.match("/admin/offline.html");
      if (offline) return offline;
      return new Response(
        "Za upravljanje trgovine potrebujete internetno povezavo.",
        {
          status: 503,
          statusText: "Offline",
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }
      );
    }
    return new Response("Offline", { status: 503, statusText: "Offline" });
  }
}

async function cacheFirstAllowlist(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(STATIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const offline = await caches.match("/admin/offline.html");
    return offline || new Response("Offline", { status: 503 });
  }
}

function isSafeAdminPath(path) {
  if (typeof path !== "string") return false;
  if (!path.startsWith("/admin/")) return false;
  if (path.includes("://") || path.includes("\\") || path.includes("..")) {
    return false;
  }
  return /^\/admin\/[a-z0-9/_-]+$/i.test(path);
}

self.addEventListener("push", (event) => {
  // iOS / userVisibleOnly require a shown notification for every push.
  const show = async () => {
    let data = {
      title: "Novo plačano naročilo",
      body: "Odprite skrbništvo za podrobnosti.",
      url: "/admin/narocila",
      tag: "fortis-order",
      icon: "/admin/icons/icon-192.png",
      badge: "/admin/icons/icon-192.png",
    };
    try {
      if (event.data) {
        const parsed = event.data.json();
        data = { ...data, ...parsed };
      }
    } catch {
      try {
        if (event.data) {
          const text = await event.data.text();
          if (text) data.body = String(text).slice(0, 180);
        }
      } catch {
        // keep defaults — still show a notification
      }
    }

    const target = isSafeAdminPath(data.url) ? data.url : "/admin/narocila";
    await self.registration.showNotification(String(data.title || "Fortis Admin"), {
      body: String(data.body || "Novo obvestilo"),
      icon: data.icon || "/admin/icons/icon-192.png",
      badge: data.badge || "/admin/icons/icon-192.png",
      tag: String(data.tag || "fortis-order"),
      renotify: true,
      data: { url: target },
    });
  };

  event.waitUntil(show());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw =
    event.notification &&
    event.notification.data &&
    event.notification.data.url
      ? event.notification.data.url
      : "/admin/narocila";
  const path = isSafeAdminPath(raw) ? raw : "/admin/narocila";

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of allClients) {
        try {
          const clientUrl = new URL(client.url);
          if (
            clientUrl.origin === self.location.origin &&
            clientUrl.pathname.startsWith("/admin") &&
            "focus" in client
          ) {
            await client.focus();
            if ("navigate" in client) {
              await client.navigate(path);
            }
            return;
          }
        } catch {
          // continue
        }
      }
      if (self.clients.openWindow) {
        // Admin layout requires auth; unsigned users are sent to login with next=.
        await self.clients.openWindow(path);
      }
    })()
  );
});
