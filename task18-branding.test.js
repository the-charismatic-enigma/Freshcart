"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = __dirname;
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("Task 18 v2 stylesheet is loaded after the approved mobile header", () => {
  const html = read("index.html");
  const mobileHeader = html.indexOf('freshcart-mobile-header-v1.css?v=20261129-header2');
  const branding = html.indexOf('task18-professional-branding-v2.css?v=20261129-peak1');
  assert.ok(mobileHeader >= 0, "approved mobile header stylesheet remains present");
  assert.ok(branding > mobileHeader, "branding overrides load after the mobile header");
});

test("FreshCart identity and demo disclosure remain explicit", () => {
  const html = read("index.html");
  assert.match(html, /Fresh choices\. Beautifully simple\./);
  assert.match(html, /FreshCart is a demonstration project\./);
  assert.match(html, /A CE TECHNOLOGIES PROJECT/);
  assert.match(html, /FreshCart by CE Technologies home/);
});

test("professional visual tokens and responsive/reduced-motion rules exist", () => {
  const css = read("task18-professional-branding-v2.css");
  for (const token of ["#123b2b", "#0b2b1f", "#dfe8d9", "#faf8f0", "#fffefa", "#e7ad57"]) {
    assert.ok(css.toLowerCase().includes(token), "missing brand token " + token);
  }
  assert.match(css, /@media\s*\(max-width:\s*760px\)/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /:focus-visible/);
});

test("signature interactions are presentation-only and keep reduced-motion support", () => {
  const html = read("index.html");
  const js = read("freshcart-signature-interactions-v1.js");
  assert.match(html, /freshcart-signature-interactions-v1\.js/);
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /MutationObserver/);
  assert.match(js, /prefers-reduced-motion/);
  assert.doesNotMatch(js, /fetch\s*\(|localStorage|sessionStorage/);
});
