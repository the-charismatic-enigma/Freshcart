"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "task21-search-filter-enhancements-v2.css"), "utf8");
const filters = require("../product-filters");

test("smart product search supports synonyms, accents and multi-term matching", () => {
    const items = [
        { id: 1, name: "Fresh Spinach", category: "Healthy Greens", price: 40, stock: 4 },
        { id: 2, name: "Sweet Oranges", category: "Citrus", price: 90, stock: 6 },
        { id: 3, name: "Green Apples", category: "Apples", price: 120, stock: 5 },
        { id: 4, name: "Carrots", category: "Vegetables", price: 55, stock: 9 },
        { id: 5, name: "Café Pears", category: "Exotic", price: 130, stock: 3 }
    ];
    assert.deepEqual(filters.filterProducts(items, { searchTerm: "leafy" }).map(item => item.id), [1]);
    assert.deepEqual(filters.filterProducts(items, { searchTerm: "veg" }).map(item => item.id), [4]);
    assert.deepEqual(filters.filterProducts(items, { searchTerm: "orange citrus" }).map(item => item.id), [2]);
    assert.deepEqual(filters.filterProducts(items, { searchTerm: "cafe" }).map(item => item.id), [5]);
    assert.deepEqual(filters.filterProducts(items, { sortMode: "name-desc" }).map(item => item.name), ["Sweet Oranges", "Green Apples", "Fresh Spinach", "Carrots", "Café Pears"]);
});

test("search suggestions support popular picks and keyboard selection", () => {
    assert.match(script, /fcGetSearchSuggestions/);
    assert.match(script, /fcRenderSearchSuggestions/);
    assert.match(script, /ArrowDown/);
    assert.match(script, /ArrowUp/);
    assert.match(script, /fcChooseSearchSuggestion/);
    assert.match(script, /aria-autocomplete="list"/);
    assert.match(script, /role="listbox"/);
});

test("applied filter chips can remove individual refinements", () => {
    assert.match(script, /fcRenderActiveFilterChips/);
    assert.match(script, /fcClearSingleFilter/);
    assert.match(script, /data-clear-filter/);
    assert.match(script, /fcApplyPricePreset/);
    assert.match(script, /fcValidatePriceRange/);
});

test("mobile filters use an accessible bottom sheet and backdrop", () => {
    assert.match(script, /fcSetFilterPanelOpen/);
    assert.match(script, /aria-modal/);
    assert.match(script, /fc-filter-backdrop/);
    assert.match(script, /fc-filter-done/);
    assert.match(css, /position:fixed/);
    assert.match(css, /safe-area-inset-bottom/);
    assert.match(css, /fcTask21SheetIn/);
});

test("enhancement stylesheet and versioned script are loaded", () => {
    assert.match(html, /task21-search-filter-enhancements-v2\.css\?v=20261205-task21-v2/);
    assert.match(html, /<script\b[^>]*src="script\.js\?v=[^"]+"[^>]*\bdefer(?:\s|>)/);
});
