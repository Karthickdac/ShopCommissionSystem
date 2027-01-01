/* SandhaiBook service worker — installability + fast repeat loads.
   v2: rescue installed apps stuck on a stale v1 shell (blank white screen).
   Navigations are network-first with no-store so index.html always points at
   the current hashed chunks; only a copy is kept as an offline fallback.
   Hashed static assets are cache-first; API is always network (money data). */
const CACHE = "sandhaibook-v2";
const OFFLINE_SHELL = "/__offline-shell";
const PRECACHE = ["/manifest.json", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const hadStaleShell = keys.includes("sandhaibook-v1");
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
    if (hadStaleShell) {
      // One-time rescue: apps blanked by the v1 cached shell reload onto the
      // fresh network shell instead of waiting for a manual reinstall.
      const clients = await self.clients.matchAll({ type: "window" });
      await Promise.all(clients.map((c) => c.navigate(c.url).catch(() => {})));
    }
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // live data only

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request, { cache: "no-store" })
        .then((res) => {
          if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(OFFLINE_SHELL, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(OFFLINE_SHELL)) || Response.error())
    );
    return;
  }

  const isHashedAsset = url.pathname.startsWith("/assets/") || url.pathname.startsWith("/fonts/");
  if (isHashedAsset) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const res = await fetch(request);
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        // A 404 here means a stale shell asked for a deleted chunk; the
        // page-level recovery handler reloads onto the fresh shell.
        return res;
      })
    );
    return;
  }

  // Icons/manifest/other static: network-first, cache fallback.
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return res;
      })
      .catch(() => caches.match(request))
  );
});
