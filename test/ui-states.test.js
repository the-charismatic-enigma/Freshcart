const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const storefront = read("script.js");
const orders = read("customer-orders-v8.js");
const checkout = read("checkout.js");
const orbit = read("orbit-v10.js");
const styles = read("ui-states-v15.css");
const storefrontStyles = read("style.css");

test("catalogue has an explicit loading state, empty state, fallback warning and retryable failure", () => {
    assert.match(storefront, /setCatalogueStatus\("loading", "Loading the latest FreshCart catalogue/);
    assert.match(storefront, /products\.length \? "success" : "empty"/);
    assert.match(storefront, /"The live catalogue is temporarily unavailable/);
    assert.match(storefront, /"We couldn’t load the live or saved catalogue[\s\S]*?"Retry"/);
    assert.match(storefront, /fc-catalogue-status/);
});

test("cart persistence failures do not crash rendering and the empty cart offers a shop action", () => {
    assert.match(storefront, /try\s*\{\s*localStorage\.setItem\("freshcartCart"/);
    assert.match(storefront, /fc-empty-cart-shop/);
    assert.match(storefront, /Explore products/);
});

test("My Orders distinguishes loading, empty, signed-out and recoverable error states", () => {
    assert.match(orders, /Loading your demo orders/);
    assert.match(orders, /Your next favourite thing is waiting/);
    assert.match(orders, /Please sign in on FreshCart to view your demo order history/);
    assert.match(orders, /We couldn’t load your orders[\s\S]*?Check your connection and try again/);
    assert.match(orders, /fc-orders-retry/);
    assert.match(orders, /if\(r\.status===401\|\|r\.status===403\)\s*\{\s*localStorage\.removeItem/);
    assert.match(orders, /aria-busy/);
});

test("checkout handles malformed saved cart data and exposes loading, empty and failure recovery states", () => {
    assert.match(checkout, /try\s*\{\s*const saved = JSON\.parse\(sessionStorage\.getItem/);
    assert.match(checkout, /fc-checkout-catalogue-status/);
    assert.match(checkout, /Refreshing product details/);
    assert.match(checkout, /demo server will recheck current stock/);
    assert.match(checkout, /Return to FreshCart and explore products/);
    assert.match(checkout, /We couldn’t reach the FreshCart demo server/);
    assert.match(checkout, /aria-busy/);
});

test("ORBIT retains loading skeleton, empty states and retry action for order-history errors", () => {
    assert.match(orbit, /S\.orders = \{ state: "loading" \}/);
    assert.match(orbit, /el\("div", "ob-skeleton"\)/);
    assert.match(orbit, /No orders yet/);
    assert.match(orbit, /Could not load your orders/);
    assert.match(orbit, /label: "Try again", fn: loadOrders/);
});

test("Task 14 state styling includes accessible retry, warning, error and narrow-screen layouts", () => {
    assert.match(styles, /\.fc-catalogue-status\[data-state="error"\]/);
    assert.match(styles, /#fc-orders-message\[data-state="error"\]/);
    assert.match(styles, /\.fc-checkout-catalogue-status\[data-state="warning"\]/);
    assert.match(styles, /@media\(max-width:520px\)/);
});


test("Fresh Plan and ORBIT launchers stay hidden while the shopping bag is open", () => {
    assert.ok(storefront.includes('document.body.classList.add("fc-cart-open")'));
    assert.ok(storefront.includes('document.body.classList.remove("fc-cart-open")'));
    assert.match(storefrontStyles, /body\.fc-cart-open\s+#fc-p3-fab|body\.fc-cart-open\s+#fc-orbit-fab/);
    assert.match(storefrontStyles, /display:\s*none\s*!important/);
});


test("Search results hide floating planners, wishlist hearts, availability badges and product tags", () => {
    assert.ok(storefront.includes('document.body.classList.toggle("fc-product-search-active", Boolean(searchTerm))'));
    assert.ok(storefront.includes('document.body.classList.remove("fc-product-search-active")'));
    for (const selector of [
        "body.fc-product-search-active #fc-p3-fab",
        "body.fc-product-search-active #fc-orbit-fab",
        "body.fc-product-search-active .fc-wishlist-heart",
        "body.fc-product-search-active .fc-stock-badge",
        "body.fc-product-search-active .product-tag"
    ]) assert.ok(storefrontStyles.includes(selector), "Missing search visibility rule: " + selector);
});
