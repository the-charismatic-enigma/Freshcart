"use strict";
const CACHE_NAME = "freshcart-app-shell-v3";
const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/checkout.html",
  "/order-confirmation.html",
  "/freshcart-app-experience-v2.css",
  "/freshcart-app-experience-v2.js",
  "/freshcart-app-shell-v1.css",
  "/freshcart-app-shell-v1.js",
  "/freshcart-app-manifest.webmanifest",
  "/favicon.svg"
];
const APP_DOCUMENTS = new Set(["/", "/index.html", "/checkout.html", "/order-confirmation.html"]);

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("freshcart-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (request.mode === "navigate" || request.destination === "document") {
    event.respondWith(
      fetch(request, { cache: "no-store" }).then(response => {
        if (response && response.ok && APP_DOCUMENTS.has(url.pathname)) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        if (APP_DOCUMENTS.has(url.pathname)) return caches.match("/index.html");
        return Response.error();
      })
    );
    return;
  }

  if (/\.(?:css|js|svg|webmanifest|png|webp|woff2?)$/i.test(url.pathname)) {
    // Always prefer the network for app code and styles. Cache-first combined
    // with ignoreSearch could keep returning an older query-string variant,
    // so repeated cache-busting URLs did not reliably update older WebViews.
    // The cache is now an offline fallback only.
    event.respondWith(
      fetch(request, { cache: "no-store" }).then(async response => {
        if (response && response.ok) {
          const copy = response.clone();
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, copy);
        }
        return response;
      }).catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        return Response.error();
      })
    );
  }
});
