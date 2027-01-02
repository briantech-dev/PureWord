const CACHE_NAME = "pureword-v7";
const AUDIO_CACHE = "pureword-audio"; // downloaded sermons, never delete on update
const APP_SHELL = [
  "/",
  "/index.html",
  "/style.css",
  "/app.js",
  "/accounts.js",
  "/account.html",
  "/account.js",
  "/i18n.js",
  "/push.js",
  "/community.js",
  "/events.html",
  "/plans.html",
  "/hls.min.js",
  "/supabase.min.js",
  "/manifest.json",
  "/logo-header.png",
  "/icon-192.png",
  "/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    // One missing file no longer stops the whole install
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL.map((path) => cache.add(path)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== AUDIO_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Network first, so new releases show up. The cache is only for offline use.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.headers.has("range") || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(url.pathname);
        return cached || Response.error();
      })
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || "PureWord", {
      body: data.body || "",
      icon: "/icon-512.png",
      data: { url: data.url || "/" }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(self.clients.openWindow(target.href));
});
