const cacheName = "drive-offline-v1";
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache=>cache.add("/offline.html")));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.mode !== "navigate" || url.origin !== self.location.origin || url.pathname !== "/" || url.search) return;
  event.respondWith(fetch(event.request).catch(async()=> {
    const fallback = await caches.match("/offline.html",{cacheName});
    return fallback || Response.error();
  }));
});
