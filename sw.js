const cacheName = "altteul-shell-v2";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((c) =>
        c.addAll([
          "/",
          "/manifest.webmanifest",
          "/icon-192.png",
          "/icon-512.png",
        ]),
      )
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    u.origin !== location.origin ||
    ![
      "/",
      "/cloud.js",
      "/supabase.js",
      "/icon-192.png",
      "/icon-512.png",
      "/manifest.webmanifest",
    ].includes(u.pathname)
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok) {
          let c = await caches.open(cacheName);
          await c.put(e.request, r.clone());
        }
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
