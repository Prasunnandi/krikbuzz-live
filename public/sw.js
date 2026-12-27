const CACHE_NAME = "krikbuzz-live-v7";
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/sfx/hit.wav?v=real1",
  "/sfx/four.wav?v=real1",
  "/sfx/six.wav?v=real1",
  "/sfx/wicket.wav?v=real1",
];

async function preCacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(APP_SHELL).catch(() => {});
  try {
    const res = await fetch("/", { cache: "no-store" });
    if (res.ok) {
      await cache.put("/", res.clone());
      const html = await res.text();
      const assetUrls = new Set();
      const regex = /["'](\/assets\/[^"']+\.(?:js|css))["']/g;
      let match;
      while ((match = regex.exec(html)) !== null) {
        assetUrls.add(match[1]);
      }
      if (assetUrls.size > 0) {
        await cache.addAll(Array.from(assetUrls)).catch(() => {});
      }
    }
  } catch {
    // Ignore pre-cache fetch failures
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(preCacheAppShell());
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
        if (event.request.mode === "navigate") {
          const shell = await caches.match("/", { ignoreSearch: true });
          if (shell) return shell;
        }
        const rootCached = await caches.match("/", { ignoreSearch: true });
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
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: data.tag || `wicket-${data.seq || Date.now()}`,
        renotify: true,
        vibrate: [200, 100, 200],
        data: { url: data.url || "/?view=live" },
      })
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }
  const targetUrl = payload.url || "/?view=live";
  event.waitUntil(
    self.registration.showNotification(payload.title || "WICKET! Krikbuzz Live", {
      body: payload.body || "Live match update",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: payload.tag || (payload.seq ? `wicket-${payload.seq}` : "krikbuzz-push"),
      renotify: true,
      vibrate: [200, 100, 200],
      data: { url: targetUrl, matchId: payload.matchId || "demo" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/?view=live";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client && targetUrl && !client.url.endsWith(targetUrl)) {
            await client.navigate(targetUrl).catch(() => {});
          }
          return client;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
