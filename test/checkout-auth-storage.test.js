"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

test("checkout reads and clears the authentication token from localStorage", () => {
    const source = fs.readFileSync(
        path.join(__dirname, "..", "checkout.js"),
        "utf8"
    );

    assert.match(
        source,
        /localStorage\.getItem\(["']freshcartAuthToken["']\)/
    );
    assert.match(
        source,
        /localStorage\.removeItem\(["']freshcartAuthToken["']\)/
    );
    assert.doesNotMatch(
        source,
        /sessionStorage\.removeItem\(["']freshcartAuthToken["']\)/
    );
});
