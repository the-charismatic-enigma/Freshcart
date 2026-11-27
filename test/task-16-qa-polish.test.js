const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("homepage declares the custom SVG favicon", () => {
  const html = read("index.html");
  assert.match(html, /rel="icon" type="image\/svg\+xml" href="\/favicon\.svg"/);
  assert.match(read("favicon.svg"), /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
});

test("Task 16 contrast polish uses darker text colours for small muted storefront text", () => {
  const css = read("qa-polish-v16.css");
  assert.match(css, /\.logo-green\s*\{\s*color:\s*#526a48/);
  assert.match(css, /\.section-heading h2 span,[\s\S]*?color:\s*#526a48/);
  assert.match(css, /\.fc-result-count\s*\{\s*color:\s*#596a50/);
  assert.match(css, /\.products-section \.product-info p\s*\{\s*color:\s*#58685b/);
  assert.match(css, /\.product-caption\s*\{\s*color:\s*#596a50/);
});
