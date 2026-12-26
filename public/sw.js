const CACHE_NAME = "travel-saathi-shell-v2";
const APP_SHELL_PATH = "/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const response = await fetch(APP_SHELL_PATH, { cache: "reload" });
      if (!response.ok) {
        throw new Error(`Could not cache app shell (${response.status}).`);
      }

      const html = await response.clone().text();
      const bundledAssets = [
        ...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g),
      ].map((match) => match[1]);
      await cache.put(APP_SHELL_PATH, response);
      await cache.addAll([
        "/manifest.webmanifest",
        "/pwa-icon-192.png",
        "/pwa-icon-512.png",
        "/apple-touch-icon.png",
        ...bundledAssets,
      ]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith("travel-saathi-shell-") && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedShell = await caches.match(APP_SHELL_PATH);
        if (!cachedShell) throw new Error("The offline app shell is not cached yet.");
        return cachedShell;
      }),
    );
    return;
  }

  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname.startsWith("/pwa-icon")
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
          return response;
        });
      }),
    );
  }
});
