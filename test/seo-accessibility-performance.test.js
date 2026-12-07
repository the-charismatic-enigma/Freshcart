const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("homepage exposes canonical SEO metadata and demo-safe structured data", () => {
    const html = read("index.html");
    assert.match(html, /<html lang="en">/);
    assert.match(html, /<title>FreshCart Demo \| Fresh Produce Storefront<\/title>/);
    assert.match(html, /name="description"/);
    assert.match(html, /rel="canonical"/);
    assert.match(html, /property="og:title"/);
    assert.match(html, /name="twitter:card"/);
    const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(jsonLd, "homepage should include JSON-LD");
    const structuredData = JSON.parse(jsonLd[1]);
    assert.equal(structuredData["@type"], "WebSite");
    assert.equal(structuredData.name, "FreshCart Demo");
    assert.equal(structuredData.url, "https://freshcart-gateway.vidhukrishna3615.workers.dev/");
});

test("homepage provides skip navigation and named content sections", () => {
    const html = read("index.html");
    assert.match(html, /class="skip-link" href="#main-content"/);
    assert.match(html, /<main id="main-content">/);
    assert.match(html, /aria-labelledby="categories-heading"/);
    assert.match(html, /aria-labelledby="products-heading"/);
    assert.match(html, /aria-labelledby="story-heading"/);
    assert.match(read("responsive-v13.css"), /\.skip-link:focus/);
});

test("static and generated storefront images use accessible alternatives and loading hints", () => {
    const html = read("index.html");
    assert.match(html, /fetchpriority="high"/);
    assert.match(html, /loading="lazy" decoding="async"/);
    const script = read("script.js");
    assert.match(script, /loading="lazy" decoding="async" width="500" height="500"/);
    assert.match(script, /aria-label", \(active \? "Remove " : "Save "\)/);
});

test("category filters and the shopping bag expose keyboard and state semantics", () => {
    const html = read("index.html");
    assert.match(html, /role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="cart-title"/);
    assert.match(html, /aria-expanded="false"/);
    const script = read("script.js");
    assert.match(script, /Filter products by category/);
    assert.match(script, /aria-pressed/);
    assert.match(script, /cartOverlay\.addEventListener\("keydown"/);
    assert.match(script, /event\.key === "Escape"/);
});

test("transactional and redirect pages are excluded from search indexing", () => {
    for (const file of ["checkout.html", "order-confirmation.html"]) {
        assert.match(read(file), /name="robots" content="noindex,nofollow"/);
    }
    assert.match(read("server.js"), /"X-Robots-Tag": "noindex, nofollow"/);
});

test("crawler files and static caching policy are present", () => {
    assert.match(read("robots.txt"), /Sitemap: https:\/\/freshcart-gateway\.vidhukrishna3615\.workers\.dev\/sitemap\.xml/);
    assert.match(read("sitemap.xml"), /<urlset/);
    const server = read("server.js");
    assert.match(server, /"public, max-age=31536000, immutable"/);
    assert.match(server, /"no-cache"/);
});
