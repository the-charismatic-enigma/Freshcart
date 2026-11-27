"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "ce-technologies-brand-mark-v1.css"), "utf8");

test("customer website footer carries the permanent CE Technologies project mark", () => {
    assert.match(html, /class="footer-brand-mark"[^>]*aria-label="A CE Technologies project"/);
    assert.match(html, /A CE TECHNOLOGIES PROJECT/);
    assert.match(html, /© 2026 CE Technologies\. All rights reserved\./);
    assert.match(html, /FreshCart is a demonstration project\./);
});

test("brand mark stylesheet is loaded and remains responsive on mobile", () => {
    assert.match(html, /ce-technologies-brand-mark-v1\.css\?v=20261127-phase1/);
    assert.match(css, /\.footer-brand-mark\s*\{/);
    assert.match(css, /@media\s*\(max-width:\s*700px\)/);
    assert.match(css, /\.footer-copyright\s*\{/);
});
