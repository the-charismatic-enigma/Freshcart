"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const helper = script.match(/function fcOpenFullCatalogue\(\) \{[\s\S]*?\n\}/);

assert.ok(helper, "full catalogue navigation helper must exist");

function runOpenCatalogue(reducedMotion = false) {
    let resetCalls = 0;
    let scrollOptions = null;
    let focusOptions = null;
    const grid = {
        scrollIntoView(options) {
            scrollOptions = options;
        }
    };
    const section = {
        focus(options) {
            focusOptions = options;
        }
    };
    const context = {
        resetProductFilters() {
            resetCalls += 1;
        },
        document: {
            getElementById(id) {
                if (id === "product-grid") return grid;
                if (id === "products") return section;
                return null;
            }
        },
        window: {
            matchMedia() {
                return { matches: reducedMotion };
            }
        }
    };

    vm.runInNewContext(helper[0] + "; fcOpenFullCatalogue();", context);
    return { resetCalls, scrollOptions, focusOptions };
}

test("View Everything clears all filters and scrolls directly to the product grid", () => {
    const result = runOpenCatalogue();
    assert.equal(result.resetCalls, 1);
    assert.equal(result.scrollOptions.block, "start");
    assert.equal(result.scrollOptions.behavior, "smooth");
    assert.deepEqual({ ...result.focusOptions }, { preventScroll: true });
});

test("View Everything respects the reduced-motion preference", () => {
    const result = runOpenCatalogue(true);
    assert.equal(result.scrollOptions.behavior, "auto");
});

test("View Everything link targets the product grid and invokes the full-catalogue action", () => {
    assert.match(html, /<a href="#product-grid" class="view-link">View everything ↗<\/a>/);
    assert.match(script, /document\.querySelector\("\.categories-section \.view-link"\)/);
    assert.match(script, /event\.preventDefault\(\);\s*fcOpenFullCatalogue\(\);/);
});

test("full-catalogue action uses the existing full filter reset", () => {
    assert.match(script, /function resetProductFilters\(\)\s*\{[\s\S]*?activeCategory = "All"/);
    assert.match(script, /minPrice = ""; maxPrice = ""; stockFilter = "all"; tagFilter = "all"/);
});
