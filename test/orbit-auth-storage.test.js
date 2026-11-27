const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const orbit = fs.readFileSync(path.join(__dirname, "..", "orbit-v10.js"), "utf8");
const storefront = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8");

test("ORBIT reads the same persistent customer token as the FreshCart storefront", () => {
    assert.match(storefront, /localStorage\.getItem\(tokenKey\)/);
    assert.match(orbit, /var TOKEN_KEY = "freshcartAuthToken"/);
    assert.match(orbit, /function getAuthToken\(\)\s*\{\s*try\s*\{\s*return localStorage\.getItem\(TOKEN_KEY\)/);
    assert.match(orbit, /function hasToken\(\)\s*\{\s*return !!getAuthToken\(\)/);
    assert.match(orbit, /function fetchOrders\(done\)\s*\{\s*var token = getAuthToken\(\)/);
});

test("ORBIT never reads, copies, or modifies the customer token in session storage", () => {
    assert.doesNotMatch(orbit, /sessionStorage/);
    assert.doesNotMatch(orbit, /(?:setItem|removeItem)\(TOKEN_KEY/);
});
