"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
const css = fs.readFileSync(path.join(root, "catalogue-discovery-v2.css"), "utf8");

test("catalogue toolbar is grouped into search, category discovery, and refinement panels", () => {
    assert.match(script, /class="fc-search-shell"/);
    assert.match(script, /aria-labelledby="fc-category-title"/);
    assert.match(script, /aria-labelledby="fc-filter-title"/);
    assert.match(script, /class="fc-results-bar"/);
});

test("all existing product filtering controls and IDs remain wired", () => {
    for (const id of ["fc-search", "fc-sort", "fc-min-price", "fc-max-price", "fc-stock-filter", "fc-tag-filter", "fc-clear-filters", "fc-categories", "fc-result-count"]) {
        assert.match(script, new RegExp('id="' + id + '"'));
    }
    for (const selector of ["#fc-search", "#fc-sort", "#fc-min-price", "#fc-max-price", "#fc-stock-filter", "#fc-tag-filter", "#fc-clear-filters", "#fc-categories"]) {
        assert.ok(script.includes(selector), "existing event binding remains for " + selector);
    }
});

test("wishlist remains in the primary toolbar row and keeps its live count", () => {
    assert.match(script, /wishlistButton\.className = "fc-wishlist-action"/);
    assert.match(script, /fcV3UpdateWishlistCount/);
    assert.match(css, /\.fc-wishlist-action/);
});

test("tag labels are customer-friendly while their original values remain unchanged", () => {
    assert.match(script, /BESTSELLER: "Best seller"/);
    assert.match(script, /"FRESH PICK": "Fresh pick"/);
    assert.match(script, /<option value="' \+ tag\.replace/);
});

test("premium toolbar stylesheet is loaded after the existing visual system", () => {
    assert.match(html, /catalogue-discovery-v2\.css\?v=20261205-toolbar-v2/);
    assert.match(html, /script\.js\?v=20261205-task20-premium-toolbar-v2/);
});

test("toolbar layout adapts to phone widths and reduced-motion preferences", () => {
    assert.match(css, /@media \(max-width: 820px\)/);
    assert.match(css, /@media \(max-width: 560px\)/);
    assert.match(css, /@media \(max-width: 360px\)/);
    assert.match(css, /prefers-reduced-motion: reduce/);
});
