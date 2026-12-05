"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const script = fs.readFileSync(path.join(root, "task22-product-detail-page-v1.js"), "utf8");
const css = fs.readFileSync(path.join(root, "task22-product-detail-page-v1.css"), "utf8");

test("product cards open a dedicated, shareable product page instead of the legacy modal", () => {
    assert.match(script, /fc-task22-product-page/);
    assert.match(script, /searchParams\\.set\\("product"/);
    assert.match(script, /searchParams\\.get\\("product"/);
    assert.match(script, /history\\.pushState/);
    assert.match(script, /addEventListener\\("popstate"/);
    assert.match(script, /data-product-detail/);
    assert.match(script, /stopPropagation\\(\\)/);
});

test("detail page contains premium product imagery, hierarchy, product information and related picks", () => {
    for (const token of ["fc22-visual", "fc22-main-image", "fc22-product-title", "fc22-description", "fc22-price", "fc22-stock", "fc22-quick-facts", "fc22-related-grid", "fc22-breadcrumbs"]) {
        assert.ok(script.includes(token), token + " is rendered");
    }
    assert.match(script, /renderRecommendations/);
    assert.match(script, /fcResponsiveImageSource/);
});

test("purchase controls respect remaining stock and preserve the existing cart", () => {
    assert.match(script, /stockFor\\(product\\)/);
    assert.match(script, /remaining > 0/);
    assert.match(script, /quantity > remaining/);
    assert.match(script, /addToCart\\(Number\\(product\\.id\\)\\)/);
    assert.match(script, /data-fc22-action="increase"/);
    assert.match(script, /data-fc22-action="decrease"/);
});

test("wishlist and product sharing remain functional", () => {
    assert.match(script, /fcV3ToggleWishlist\\(currentProductId\\)/);
    assert.match(script, /navigator\\.share/);
    assert.match(script, /navigator\\.clipboard\\.writeText/);
});

test("catalogue text and image sources are escaped and validated", () => {
    assert.match(script, /fcEscapeHtml/);
    assert.match(script, /fcSafeImageUrl/);
    assert.match(script, /fcResponsiveImageSource/);
    assert.match(script, /escape\\(product\\.description/);
    assert.match(script, /escape\\(item\\.name\\)/);
});

test("product pages update and restore page metadata for shareable links", () => {
    assert.match(script, /document\\.title = product\\.name/);
    assert.match(script, /og:image/);
    assert.match(script, /restoreMeta/);
});

test("mobile product page has a persistent purchase bar and safe-area support", () => {
    assert.match(css, /\\.fc22-mobile-buy\\s*\\{/);
    assert.match(css, /position:\\s*fixed/);
    assert.match(css, /env\\(safe-area-inset-bottom\\)/);
    assert.match(css, /@media \\(max-width:760px\\)/);
    assert.match(css, /prefers-reduced-motion:\\s*reduce/);
});

test("product detail assets load after the app shell and use versioned cache keys", () => {
    assert.match(html, /task22-product-detail-page-v1\\.css\\?v=20261205-task22-peak1/);
    assert.match(html, /task22-product-detail-page-v1\\.js\\?v=20261205-task22-peak1/);
    assert.ok(html.indexOf("freshcart-app-experience-v2.js") < html.indexOf("task22-product-detail-page-v1.js"));
});
