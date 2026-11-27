const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const storefront = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

test("empty live catalogue response falls through to the bundled catalogue", () => {
    assert.match(storefront, /!Array\.isArray\(payload\.products\)[\s\S]*?payload\.products\.length === 0/);
});

test("if live and saved catalogues both fail, the built-in products are rendered", () => {
    const fallback = storefront.slice(
        storefront.indexOf('console.error("FreshCart bundled catalogue error:"'),
        storefront.indexOf("// END FRESHCART_V41_LIVE_CATALOGUE")
    );
    assert.match(fallback, /Array\.isArray\(products\) && products\.length > 0/);
    assert.match(fallback, /updateCart\(\);[\s\S]*?displayProducts\(\);/);
    assert.match(fallback, /setCatalogueStatus\("warning"/);
    assert.match(fallback, /"Retry"/);
});
