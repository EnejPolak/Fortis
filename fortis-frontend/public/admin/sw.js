/* FORTIS Admin PWA — scope must remain /admin/ */
const CACHE = "fortis-admin-v1";
const PRECACHE = [
  "/admin/",
  "/admin/narocila",
  "/admin/zaloga",
  "/admin/izdelki",
  "/admin/nastavitve",
  "/admin/manifest.webmanifest",
  "/fortis-favicon.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (!url.pathname.startsWith("/admin")) return;

  // Network-first for API and HTML; cache fallback for navigations offline
  if (event.request.method !== "GET") return;

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request).then((r) => r || caches.match("/admin/")))
  );
});
