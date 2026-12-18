const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

function makeHelpers() {
    const escapeFunction = source.match(/function fcEscapeHtml\(value\) \{[\s\S]*?\n\}/);
    const imageFunction = source.match(/function fcSafeImageUrl\(value\) \{[\s\S]*?\n\}/);
    const responsiveFunction = source.match(/function fcResponsiveImageSource\(value,[\s\S]*?\n\}/);
    assert.ok(escapeFunction, "HTML escaping helper exists");
    assert.ok(imageFunction, "safe image URL helper exists");
    assert.ok(responsiveFunction, "responsive image source helper exists");
    const sandbox = {
        URL,
        window: { location: { origin: "https://freshcart.example" } }
    };
    vm.runInNewContext(escapeFunction[0] + "\n" + imageFunction[0] + "\n" + responsiveFunction[0], sandbox);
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
    assert.match(renderer[0], /fcResponsiveImageSource\(\s*product\.image/);
    assert.match(source, /function fcResponsiveImageSource[\s\S]*?fcSafeImageUrl\(value\)/);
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


test("Unsplash catalogue images receive responsive modern-format variants", () => {
    const helpers = makeHelpers();
    const result = helpers.fcResponsiveImageSource(
        "https://images.unsplash.com/photo-example?w=600&q=85",
        [320, 480, 640],
        "(max-width: 700px) 44vw, 22vw"
    );
    assert.match(result.src, /auto=format/);
    assert.match(result.src, /w=480/);
    assert.match(result.srcset, /w=320[^,]* 320w/);
    assert.match(result.srcset, /w=640[^,]* 640w/);
    assert.equal(result.sizes, "(max-width: 700px) 44vw, 22vw");
});

test("non-Unsplash approved images retain their safe source without generated variants", () => {
    const helpers = makeHelpers();
    const result = helpers.fcResponsiveImageSource("https://cdn.example/image.jpg");
    assert.equal(result.src, "https://cdn.example/image.jpg");
    assert.equal(result.srcset, "");
});

const indexSource = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("customer scripts defer execution while preserving dependency order", () => {
    const expected = [
        "product-filters.js",
        "script.js",
        "professional-navigation-v1.js",
        "customer-account-v9.js?v=20261207-task29-account-modal-close-v3",
        "customer-orders-v8.js?v=20261127-1",
        "freshcart-v9.js",
        "freshcart-v9-part3.js?v=20261207-freshness-only-v1",
        "orbit-v10.js?v=20261207-navigation-close-api1"
    ];
    const tags = [...indexSource.matchAll(/<script\b[^>]*src="([^"]+)"[^>]*>/g)];
    const ordered = tags.map(match => match[1].split("?")[0]);
    const expectedPaths = expected.map(src => src.split("?")[0]);
    let previous = -1;
    for (const src of expectedPaths) {
        const index = ordered.indexOf(src);
        assert.ok(index > previous, src + " keeps its dependency order");
        assert.match(tags[index][0], /\sdefer(?:\s|>)/, src + " is deferred");
        previous = index;
    }
});

test("initial catalogue is not rendered twice before the live or fallback loader", () => {
    const initial = source.match(/installV2Styles\(\);\s*installToolbar\(\);([\s\S]*?)console\.log\("FreshCart V2 initialized successfully\."\)/);
    assert.ok(initial, "initial storefront setup exists");
    assert.doesNotMatch(initial[1], /displayProducts\(\)/);
    assert.match(source, /async function fcV41LoadProducts\(\)[\s\S]*?displayProducts\(\)/);
    assert.match(source, /fcV41LoadProducts\(\);/);
});

test("mobile category image sizes match the two-column category grid", () => {
    const cards = [...indexSource.matchAll(/<a href="#products" class="category-card"[\s\S]*?<img[^>]+>/g)];
    assert.equal(cards.length, 3, "all three category images are covered");
    for (const card of cards) {
        assert.match(card[0], /sizes="\(max-width: 700px\) calc\(\(90vw - 12px\) \/ 2\), \(max-width: 950px\) 45vw, 30vw"/);
    }
});
