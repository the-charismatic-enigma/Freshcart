"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
const css = fs.readFileSync(path.join(root, "catalogue-discovery-v2.css"), "utf8");

test("catalogue toolbar keeps search prominent and hides refinements behind an accessible toggle", () => {
    assert.match(script, /class="fc-search-shell"/);
    assert.match(script, /id="fc-filter-toggle" aria-expanded="false" aria-controls="fc-filter-panel"/);
    assert.match(script, /id="fc-filter-panel" aria-labelledby="fc-filter-title" role="region" hidden/);
    assert.match(script, /class="fc-toolbar-actions"/);
    assert.match(script, /class="fc-results-bar"/);
});

test("all existing product filtering controls and IDs remain wired", () => {
    for (const id of ["fc-search", "fc-filter-toggle", "fc-filter-panel", "fc-filter-count", "fc-sort", "fc-min-price", "fc-max-price", "fc-stock-filter", "fc-tag-filter", "fc-clear-filters", "fc-categories", "fc-result-count"]) {
        assert.match(script, new RegExp('id="' + id + '"'));
    }
    for (const selector of ["#fc-search", "#fc-filter-toggle", "#fc-sort", "#fc-min-price", "#fc-max-price", "#fc-stock-filter", "#fc-tag-filter", "#fc-clear-filters", "#fc-categories"]) {
        assert.ok(script.includes(selector), "existing event binding remains for " + selector);
    }
});

test("wishlist remains in the primary toolbar row and keeps its live count", () => {
    assert.match(script, /wishlistButton\.className = "fc-wishlist-action"/);
    assert.match(script, /fcV3UpdateWishlistCount/);
    assert.match(css, /\.fc-wishlist-action/);
});

test("tag labels are customer-friendly while their original values remain unchanged", () => {
    assert.match(script, /panel\.hidden = expanded/);
    assert.match(script, /fcUpdateFilterToggle\(\)/);
    assert.match(script, /BESTSELLER: "Best seller"/);
    assert.match(script, /"FRESH PICK": "Fresh pick"/);
    assert.match(script, /<option value="' \+ tag\.replace/);
});

test("premium toolbar stylesheet is loaded after the existing visual system", () => {
    assert.match(html, /catalogue-discovery-v2\.css\?v=20261205-toolbar-v3/);
    assert.match(html, /script\.js\?v=20261205-task21-search-filters-v2/);
});

test("toolbar layout adapts to phone widths and reduced-motion preferences", () => {
    assert.ok(css.includes("@media (max-width:900px)"));
    assert.ok(css.includes("@media (max-width:600px)"));
    assert.ok(css.includes("@media (max-width:370px)"));
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
