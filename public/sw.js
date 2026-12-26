const CACHE_NAME = "krikbuzz-live-v2";
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws")) return;

  // Cache-first for hashed assets, network-first with cache fallback for navigation/app shell
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ||
          fetch(event.request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return res;
          })
      )
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        const rootCached = await caches.match("/");
        if (rootCached) return rootCached;
        return new Response("Offline — cached scorecard is available in the app.", {
          status: 503,
          headers: { "Content-Type": "text/plain" },
        });
      })
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data && data.type === "WICKET_ALERT" && self.registration) {
    event.waitUntil(
      self.registration.showNotification(data.title || "WICKET! Krikbuzz Live", {
        body: data.body || "A wicket just fell!",
        icon: "/icon.svg",
        badge: "/icon.svg",
        tag: `wicket-${data.seq || Date.now()}`,
        renotify: true,
      })
    );
  }
});

self.addEventListener("push", (event) => {
  const payload = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(payload.title || "WICKET! Krikbuzz Live", {
      body: payload.body || "Live match update",
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: payload.tag || "krikbuzz-push",
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("/");
    })
  );
});
