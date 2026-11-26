"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { filterProducts } = require("../product-filters");
const products = [
    { id: 1, name: "Red Apples", category: "Apples", tag: "FRESH PICK", price: 120, stock: 8, description: "Crisp orchard fruit" },
    { id: 2, name: "Green Apples", category: "Apples", tag: "POPULAR", price: 90, stock: 0, description: "Tart green fruit" },
    { id: 3, name: "Sweet Oranges", category: "Citrus", tag: "FRESH PICK", price: 150, stock: 4, description: "Juicy citrus fruit" },
    { id: 4, name: "Spinach", category: "Healthy Greens", tag: "EVERYDAY", price: 40, stock: 12, description: "Fresh leafy greens" }
];
test("search supports multi-term names, categories, tags and descriptions", () => {
    assert.deepEqual(filterProducts(products, { searchTerm: "green tart" }).map(p => p.id), [2]);
    assert.deepEqual(filterProducts(products, { searchTerm: "citrus" }).map(p => p.id), [3]);
    assert.deepEqual(filterProducts(products, { searchTerm: "fresh pick" }).map(p => p.id), [1, 3]);
});
test("category groups and individual categories work", () => {
    assert.deepEqual(filterProducts(products, { activeCategory: "Fresh Fruits" }).map(p => p.id), [1, 2, 3]);
    assert.deepEqual(filterProducts(products, { activeCategory: "Apples" }).map(p => p.id), [1, 2]);
});
test("minimum and maximum prices are inclusive", () => {
    assert.deepEqual(filterProducts(products, { minPrice: "90", maxPrice: "120" }).map(p => p.id), [1, 2]);
});
test("in-stock and out-of-stock filters work", () => {
    assert.deepEqual(filterProducts(products, { stockFilter: "in" }).map(p => p.id), [1, 3, 4]);
    assert.deepEqual(filterProducts(products, { stockFilter: "out" }).map(p => p.id), [2]);
});
test("tag filtering is case-insensitive", () => {
    assert.deepEqual(filterProducts(products, { tagFilter: "fresh pick" }).map(p => p.id), [1, 3]);
});
test("multiple filters combine with AND logic", () => {
    assert.deepEqual(filterProducts(products, {
        activeCategory: "Fresh Fruits", searchTerm: "fruit", minPrice: "100",
        maxPrice: "160", stockFilter: "in", tagFilter: "FRESH PICK"
    }).map(p => p.id), [1, 3]);
});
test("invalid and inverted price ranges return no products", () => {
    assert.deepEqual(filterProducts(products, { minPrice: "-1" }), []);
    assert.deepEqual(filterProducts(products, { minPrice: "200", maxPrice: "100" }), []);
});
test("sorting and empty results work", () => {
    assert.deepEqual(filterProducts(products, { sortMode: "low" }).map(p => p.id), [4, 2, 1, 3]);
    assert.deepEqual(filterProducts(products, { sortMode: "name" }).map(p => p.name), ["Green Apples", "Red Apples", "Spinach", "Sweet Oranges"]);
    assert.deepEqual(filterProducts(products, { searchTerm: "not-a-product" }), []);
});