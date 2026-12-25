const CACHE_NAME = "pureword-v1";
const APP_SHELL = [
  "/",
  "/index.html",
  "/style.css",
  "/app.js",
  "/hls.min.js",
  "/supabase.min.js",
  "/manifest.json"
];

// Install: Cache core app shell files
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

// Activate: Clean up old caches when you update CACHE_NAME
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Fetch: Network-first for Supabase/streams, Cache-first for app shell
self.addEventListener("fetch", (event) => {
  const url = event.request.url;

  // Never cache Supabase API calls or HLS video streams
  if (url.includes("supabase.co") || url.includes(".m3u8") || url.includes(".ts")) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      return cachedResponse || fetch(event.request);
    })
  );
});
