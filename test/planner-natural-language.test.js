const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const products = [
  { id: 1, name: "Fresh Bananas", category: "Tropical", unit: "1 dozen", price: 60, stock: 100 },
  { id: 2, name: "Sweet Oranges", category: "Citrus", unit: "1 kg", price: 90, stock: 100 },
  { id: 3, name: "Fresh Strawberries", category: "Berries", unit: "250g", price: 180, stock: 100 },
  { id: 4, name: "Green Apples", category: "Apples", unit: "1 kg", price: 160, stock: 100 }
];

function makeContext() {
  const context = {
    products,
    window: {},
    document: { readyState: "loading", addEventListener() {} },
    console,
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, get length() { return 0; } }
  };
  vm.createContext(context);
  return context;
}

function loadOrbit() {
  const context = makeContext();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "orbit-v10.js"), "utf8"), context);
  return context.window.FreshCartOrbitEngine;
}

function loadFreshPlan() {
  const context = makeContext();
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "freshcart-v9-part3.js"), "utf8"), context);
  return context.window.FreshCartV9Part3;
}

test("ORBIT understands breakfast for 21 people and calculates pack quantities", () => {
  const E = loadOrbit();
  const parsed = E.parseCommand("breakfast for 21 people");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.templateId, "breakfast");
  assert.equal(parsed.people, 21);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.unmatched)), []);

  const mission = E.missionFromParse(parsed, 2);
  const quantities = Object.fromEntries(mission.lines.map(line => [line.pid, line.need]));
  assert.equal(quantities[1], 2, "two dozen banana packs serve about 24 people");
  assert.equal(quantities[2], 6, "six 1kg orange packs serve about 24 portions");
  assert.equal(quantities[3], 5, "five 250g strawberry packs serve about 25 portions");
  assert.match(mission.notice, /fruit-focused breakfast/i);
});

test("ORBIT understands written group sizes and budgets", () => {
  const E = loadOrbit();
  const parsed = E.parseCommand("breakfast for twenty one under 3000");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.people, 21);
  assert.equal(parsed.budget, 3000);
});

test("ORBIT preserves group sizes above the old 20-person limit", () => {
  const E = loadOrbit();
  const parsed = E.parseCommand("fruit salad for 25 people");
  const mission = E.missionFromParse(parsed, 2);
  assert.equal(mission.people, 25);
  assert.ok(mission.lines.every(line => line.need > 0));
  assert.equal(E.sanitizeMission(mission).people, 25);
});

test("ORBIT live interpretation describes the parsed request", () => {
  const E = loadOrbit();
  const parsed = E.parseCommand("breakfast for 21 people");
  assert.match(E.describeParse(parsed), /21 people/);
});

test("Fresh Plan understands typed group-size requests", () => {
  const F = loadFreshPlan();
  assert.deepEqual(JSON.parse(JSON.stringify(F.parsePlanPrompt("Plan for 21 people"))), { ok: true, people: 21 });
  assert.deepEqual(JSON.parse(JSON.stringify(F.parsePlanPrompt("family of twenty one"))), { ok: true, people: 21 });
  assert.equal(F.parsePlanPrompt("plan for 0 people").ok, false);
  assert.equal(F.parsePlanPrompt("plan for 1001 people").ok, false);
});

test("Fresh Plan converts catalogue pack sizes into approximate portions", () => {
  const F = loadFreshPlan();
  assert.equal(F.servingsPerPack(products[0]), 12);
  assert.equal(F.servingsPerPack(products[1]), 4);
  assert.equal(F.servingsPerPack(products[2]), 5);
  assert.equal(F.assess(12, 4, 21).s, "ok");
  assert.equal(F.assess(100, 1, 21).s, "risk");
});
