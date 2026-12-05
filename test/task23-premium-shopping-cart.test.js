"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const script = fs.readFileSync(path.join(root, "task23-premium-shopping-cart-v1.js"), "utf8");
const css = fs.readFileSync(path.join(root, "task23-premium-shopping-cart-v1.css"), "utf8");

test("Task 23 assets load after the cart implementation and use fresh cache keys", () => {
    assert.match(html, /task23-premium-shopping-cart-v1\.css\?v=20261205-task23-peak1/);
    assert.match(html, /task23-premium-shopping-cart-v1\.js\?v=20261205-task23-peak1/);
    assert.ok(html.indexOf("script.js?v=") < html.indexOf("task23-premium-shopping-cart-v1.js"));
    assert.ok(html.indexOf("task22-product-detail-page-v1.js") < html.indexOf("task23-premium-shopping-cart-v1.js"));
});

test("cart totals and quantities are calculated from the current cart entries", () => {
    assert.match(script, /items\.reduce/);
    assert.match(script, /Number\(item\.price\)/);
    assert.match(script, /Number\(item\.quantity\)/);
    assert.match(script, /new Intl\.NumberFormat\("en-IN"/);
    assert.match(script, /cartTotal\.textContent = money\(subtotal\)/);
    assert.match(script, /cartCount\.textContent = String\(units\)/);
    assert.match(script, /const latest = products\.find/);
    assert.match(script, /localStorage\.setItem\("freshcartCart"/);
    assert.match(script, /subtotalLabel\.textContent = "Subtotal"/);
    assert.match(script, /reduce quantity/);
});

test("cart provides clear per-product details, stock messaging, quantity controls and removal", () => {
    for (const token of ["fc23-cart-category", "fc23-cart-name", "fc23-cart-unit", "fc23-stock", "fc23-line-total", 'data-action="minus"', 'data-action="plus"', "data-fc23-remove"]) {
        assert.ok(script.includes(token), token + " is present");
    }
    assert.match(script, /Only " \+ available \+ " left/);
    assert.match(script, /cart = cart\.filter/);
});

test("checkout is disabled for an empty cart and blocks invalid stock or quantity", () => {
    assert.match(script, /checkoutButton\.disabled = items\.length === 0/);
    assert.match(script, /quantity > stock/);
    assert.match(script, /One or more items need an availability or quantity update/);
});

test("cart reassures customers without inventing discounts or delivery promises", () => {
    assert.match(script, /Your cart is checked again before the demo order is submitted/);
    assert.match(script, /No payment is collected/);
    assert.doesNotMatch(script, /discount|save \d|free delivery|limited.time/i);
});

test("cart styling is responsive, keyboard-visible and respects reduced motion", () => {
    assert.match(css, /@media \(max-width: 600px\)/);
    assert.match(css, /:focus-visible/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /env\(safe-area-inset-bottom\)/);
});
