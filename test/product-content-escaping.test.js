const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

function makeHelpers() {
    const escapeFunction = source.match(/function fcEscapeHtml\(value\) \{[\s\S]*?\n\}/);
    const imageFunction = source.match(/function fcSafeImageUrl\(value\) \{[\s\S]*?\n\}/);
    assert.ok(escapeFunction, "HTML escaping helper exists");
    assert.ok(imageFunction, "safe image URL helper exists");
    const sandbox = {
        URL,
        window: { location: { origin: "https://freshcart.example" } }
    };
    vm.runInNewContext(escapeFunction[0] + "\n" + imageFunction[0], sandbox);
    return sandbox;
}

test("catalogue HTML escaping encodes every HTML-sensitive character", () => {
    const helpers = makeHelpers();
    assert.equal(
        helpers.fcEscapeHtml("<img src=x onerror=\"alert(1)\"> & 'quoted'"),
        "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;quoted&#39;"
    );
    assert.equal(helpers.fcEscapeHtml(null), "");
});

test("catalogue image URLs reject executable and insecure external schemes", () => {
    const helpers = makeHelpers();
    assert.equal(helpers.fcSafeImageUrl("javascript:alert(1)"), "");
    assert.equal(helpers.fcSafeImageUrl("data:image/svg+xml,<svg/>"), "");
    assert.equal(helpers.fcSafeImageUrl("http://untrusted.example/image.png"), "");
    assert.equal(
        helpers.fcSafeImageUrl("https://images.unsplash.com/example.jpg"),
        "https://images.unsplash.com/example.jpg"
    );
    assert.equal(
        helpers.fcSafeImageUrl("/assets/sample.png"),
        "https://freshcart.example/assets/sample.png"
    );
});

test("product cards escape catalogue text and use validated image URLs", () => {
    const renderer = source.match(/function displayProducts\(\) \{[\s\S]*?\n\}/);
    assert.ok(renderer, "product card renderer exists");
    for (const field of ["name", "category", "unit", "tag"]) {
        assert.ok(renderer[0].includes("fcEscapeHtml(product." + field) || (field === "tag" && renderer[0].includes("fcEscapeHtml(product.tag ||")), field + " is escaped");
    }
    assert.match(renderer[0], /fcSafeImageUrl\(product\.image\)/);
});

test("cart, product details and wishlist escape stored catalogue content", () => {
    const cart = source.match(/function updateCart\(\) \{[\s\S]*?\n\}/);
    const detail = source.match(/function fcV3OpenProduct\(id\) \{[\s\S]*?\n\}/);
    const wishlist = source.match(/function fcV3RenderWishlist\(\) \{[\s\S]*?\n\}/);
    assert.ok(cart && detail && wishlist, "all customer renderers exist");
    assert.match(cart[0], /fcEscapeHtml\(item\.name\)/);
    assert.match(cart[0], /fcEscapeHtml\(item\.unit\)/);
    assert.match(cart[0], /fcSafeImageUrl\(item\.image\)/);
    assert.match(detail[0], /fcEscapeHtml\(product\.name\)/);
    assert.match(detail[0], /fcEscapeHtml\(description\)/);
    assert.match(detail[0], /fcEscapeHtml\(categoryText\)/);
    assert.match(detail[0], /fcSafeImageUrl\(product\.image\)/);
    assert.match(wishlist[0], /fcEscapeHtml\(product\.name\)/);
    assert.match(wishlist[0], /fcSafeImageUrl\(product\.image\)/);
});
