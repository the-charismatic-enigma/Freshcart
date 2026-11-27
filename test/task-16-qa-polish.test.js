const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function luminance(hex) {
  const rgb = hex.replace("#", "").match(/.{2}/g).map(value => parseInt(value, 16) / 255);
  const linear = rgb.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function contrastRatio(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test("homepage declares the custom SVG favicon", () => {
  const html = read("index.html");
  assert.ok(html.includes('rel="icon" type="image/svg+xml" href="/favicon.svg"'));
  assert.ok(read("favicon.svg").includes('<svg xmlns="http://www.w3.org/2000/svg"'));
});

test("Task 16 fixes the specific Lighthouse contrast failures", () => {
  const css = read("qa-polish-v16.css");
  assert.ok(css.includes("--muted: #59665b"));
  assert.ok(css.includes(".categories-section .eyebrow"));
  assert.ok(css.includes(".story-content .eyebrow"));
  assert.ok(css.includes(".story-content p { color: #59665b"));
  assert.ok(!css.includes("\n.eyebrow { color: #526a48"), "hero eyebrow must retain its light-on-dark treatment");
  assert.ok(css.includes(".navbar .logo-green { color: #526a48"));
  assert.ok(css.includes(".footer .logo-green { color: #d6e6d2"));
  assert.ok(contrastRatio("#59665b", "#faf9f4") >= 4.5, "muted body copy must meet WCAG AA");
  assert.ok(contrastRatio("#526a48", "#faf9f4") >= 4.5, "light-section eyebrow labels must meet WCAG AA");
  assert.ok(contrastRatio("#59665b", "#fbf9f1") >= 4.5, "story copy must meet WCAG AA");
  assert.ok(contrastRatio("#d6e6d2", "#103624") >= 4.5, "footer wordmark must meet WCAG AA");
});
