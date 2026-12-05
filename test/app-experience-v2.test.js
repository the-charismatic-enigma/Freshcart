const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("FreshCart homepage declares an installable standalone app shell", () => {
  const html = read("index.html");
  assert.match(html, /freshcart-app-manifest\.webmanifest/);
  assert.match(html, /freshcart-app-experience-v2\.css/);
  assert.match(html, /freshcart-app-experience-v2\.js/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /apple-mobile-web-app-capable/);
});

test("app navigation exposes Home, Shop, Bag, Orders, and Account screens", () => {
  const js = read("freshcart-app-experience-v2.js");
  for (const destination of ["home", "shop", "bag", "orders", "account"]) {
    assert.ok(js.includes('["' + destination + '"'), "navigation includes " + destination);
  }
  assert.match(js, /fcAppScreen/);
  assert.match(js, /aria-current/);
  assert.match(js, /serviceWorker\.register/);
});

test("app stylesheet switches between distinct app screens and keeps persistent navigation", () => {
  const css = read("freshcart-app-experience-v2.css");
  assert.match(css, /data-fc-app-screen="home"/);
  assert.match(css, /data-fc-app-screen="shop"/);
  assert.match(css, /data-fc-app-screen="orders"/);
  assert.match(css, /position: fixed !important/);
  assert.match(css, /prefers-reduced-motion/);
});

test("PWA manifest uses standalone display and a same-origin app scope", () => {
  const manifest = JSON.parse(read("freshcart-app-manifest.webmanifest"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.start_url, "/?source=app");
  assert.ok(manifest.icons.some(icon => icon.src === "/favicon.svg"));
});

test("manifest is served with the installable web-app MIME type", () => {\n  const server = read("server.js");\n  assert.match(server, /"\\.webmanifest": "application\\/manifest\\+json; charset=utf-8"/);\n});\n\ntest("service worker does not cache customer API responses", () => {
  const worker = read("service-worker.js");
  assert.match(worker, /pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /request\.method !== "GET"/);
  assert.match(worker, /request\.mode === "navigate"/);
});
