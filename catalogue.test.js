"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const products = require("./products.json");

test("catalogue contains all 51 active products across seven categories", () => {
    assert.equal(products.length, 51);
    assert.equal(products.filter(product => Number(product.is_active) === 1).length, 51);
    assert.equal(new Set(products.map(product => product.category)).size, 7);
});

test("product IDs are unique and all required catalogue fields are valid", () => {
    const ids = products.map(product => product.id);
    assert.equal(new Set(ids).size, products.length);

    for (const product of products) {
        assert.ok(Number.isInteger(product.id) && product.id > 0, product.name);
        assert.ok(product.name && product.name.trim(), `Product ${product.id} needs a name`);
        assert.ok(product.category && product.category.trim(), product.name);
        assert.ok(Number.isInteger(product.price) && product.price > 0, product.name);
        assert.ok(product.unit && product.unit.trim(), product.name);
        assert.ok(product.tag && product.tag.trim(), product.name);
        assert.ok(Number.isInteger(product.stock) && product.stock >= 0, product.name);
        assert.match(product.image, /^https:\/\//, product.name);
        assert.ok(
            typeof product.description === "string" && product.description.trim().length >= 60,
            `Product ${product.name} needs a useful description`
        );
    }
});
