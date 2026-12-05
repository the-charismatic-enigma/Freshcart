const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("FreshCart homepage declares an installable standalone app shell", () => {
  const html = read("index.html");
  assert.ok(html.includes("freshcart-app-manifest.webmanifest"));
  assert.ok(html.includes("freshcart-app-experience-v2.css"));
  assert.ok(html.includes("freshcart-app-experience-v2.js"));
  assert.ok(html.includes("viewport-fit=cover"));
  assert.ok(html.includes("apple-mobile-web-app-capable"));
});

test("app navigation exposes Home, Shop, Bag, Orders, and Account screens", () => {
  const js = read("freshcart-app-experience-v2.js");
  for (const destination of ["home", "shop", "bag", "orders", "account"]) {
    assert.ok(js.includes('["' + destination + '"'), "navigation includes " + destination);
  }
  assert.ok(js.includes("fcAppScreen"));
  assert.ok(js.includes("aria-current"));
  assert.ok(js.includes("serviceWorker.register"));
});

test("app stylesheet switches between distinct app screens and keeps persistent navigation", () => {
  const css = read("freshcart-app-experience-v2.css");
  assert.ok(css.includes('data-fc-app-screen="home"'));
  assert.ok(css.includes('data-fc-app-screen="shop"'));
  assert.ok(css.includes('data-fc-app-screen="orders"'));
  assert.ok(css.includes("position: fixed !important"));
  assert.ok(css.includes("prefers-reduced-motion"));
});

test("PWA manifest uses standalone display and a same-origin app scope", () => {
  const manifest = JSON.parse(read("freshcart-app-manifest.webmanifest"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.start_url, "/?source=app");
  assert.ok(manifest.icons.some(icon => icon.src === "/favicon.svg"));
});

test("manifest is served with the installable web-app MIME type", () => {
  const server = read("server.js");
  assert.ok(server.includes('".webmanifest": "application/manifest+json; charset=utf-8"'));
});

test("service worker excludes customer APIs and safely caches only app documents/assets", () => {
  const worker = read("service-worker.js");
  assert.ok(worker.includes('url.pathname.startsWith("/api/")'));
  assert.ok(worker.includes('request.method !== "GET"'));
  assert.ok(worker.includes('request.mode === "navigate"'));
  assert.ok(worker.includes("ignoreSearch: true"));
  assert.ok(worker.includes("APP_DOCUMENTS"));
  assert.ok(worker.includes("if (/\\.(?:css|js|svg|webmanifest"));
});
