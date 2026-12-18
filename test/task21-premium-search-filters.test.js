"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
const css = fs.readFileSync(path.join(root, "task21-premium-search-filters-v1.css"), "utf8");

test("Task 21 premium search has an accessible, functional clear control", () => {
    assert.match(script, /id="fc-search-clear"/);
    assert.match(script, /fcSyncSearchClear/);
    assert.match(script, /searchInput|\$\("#fc-search"\)\.focus\(\)/);
    assert.match(script, /aria-label="Clear search"/);
});

test("Task 21 keeps all existing search and filter state wired", () => {
    for (const id of ["fc-search", "fc-filter-toggle", "fc-filter-panel", "fc-filter-count", "fc-sort", "fc-min-price", "fc-max-price", "fc-stock-filter", "fc-tag-filter", "fc-clear-filters", "fc-categories", "fc-result-count"]) {
        assert.match(script, new RegExp('id="' + id + '"'));
    }
    for (const selector of ["#fc-search", "#fc-search-clear", "#fc-filter-toggle", "#fc-sort", "#fc-min-price", "#fc-max-price", "#fc-stock-filter", "#fc-tag-filter", "#fc-clear-filters", "#fc-categories"]) {
        assert.ok(script.includes(selector), "event binding remains for " + selector);
    }
    assert.match(script, /Number\(activeCategory !== "All"\)/);
});

test("Task 21 loads the new premium discovery layer after the app shell", () => {
    assert.match(html, /task21-premium-search-filters-v1\.css\?v=20261205-task21-v1/);
    assert.match(html, /<script\b[^>]*src="script\.js\?v=[^"]+"[^>]*\bdefer(?:\s|>)/);
    assert.match(css, /linear-gradient\(115deg,#fffefa 0%,#fbfcf8 100%\)/);
    assert.match(css, /\.fc-filter-panel/);
});

test("Task 21 premium discovery remains responsive and respects reduced motion", () => {
    assert.ok(css.includes("@media (max-width:900px)"));
    assert.ok(css.includes("@media (max-width:600px)"));
    assert.ok(css.includes("@media (max-width:370px)"));
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /:focus-visible/);
});
