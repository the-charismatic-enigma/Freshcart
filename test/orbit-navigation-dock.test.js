"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

test("ORBIT hides the app bottom navigation while its full-screen overlay is open", () => {
  const css = fs.readFileSync(path.join(root, "orbit-navigation-dock-v1.css"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(css, /body\.fc-app-experience-v2\.fc-orbit-lock \.fc-app-bottom-nav-v2/);
  assert.match(css, /display:\s*none\s*!important/);
  assert.match(html, /orbit-navigation-dock-v1\.css\?v=20261207-orbit-dock-hide1/);
});

