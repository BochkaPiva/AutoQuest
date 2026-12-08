const cacheName = "madzone-room-offline-v1";
const fallback = "/offline-game-room.html";
const runtime = [fallback, "/offline-game-room.js", "/room-code-outbox.js"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(runtime)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("madzone-room-offline-") && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" && /^\/games\/[\da-f-]{36}\/room\/?$/i.test(url.pathname)) {
    event.respondWith(fetch(event.request, { signal: AbortSignal.any([event.request.signal, AbortSignal.timeout(5000)]) }).then(response => {
      if (response.status >= 500) throw new Error("Room unavailable");
      return response;
    }).catch(async () => await caches.match(fallback, { cacheName }) ?? Response.error()));
  } else if (runtime.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { cacheName }).then(response => response ?? fetch(event.request)));
  }
});
