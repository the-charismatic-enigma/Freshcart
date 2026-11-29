"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root,file),"utf8");

test("mobile header places the menu after the action cluster and preserves the wordmark",()=>{
  const js=read("professional-navigation-v1.js");
  const css=read("task19-mobile-ux-v1.css");
  assert.match(js,/header\.insertBefore\(toggle, actions\.nextSibling\)/);
  assert.match(css,/body\.fc-app-shell \.navbar>\.logo/);
  assert.match(css,/body\.fc-app-shell \.navbar \.fc-auth-button \{display:none!important/);
  assert.match(css,/body\.fc-app-shell \.fc-mobile-menu-toggle \{display:inline-flex/);
});
test("mobile navigation has accessible open state and escape handling",()=>{
  const js=read("professional-navigation-v1.js");
  assert.match(js,/aria-expanded/);
  assert.match(js,/event\.key === "Escape"/);
  assert.match(js,/aria-label", open \? "Close navigation menu" : "Open navigation menu"/);
});
test("category cards receive responsive image-led treatment and reduced-motion support",()=>{
  const css=read("task19-mobile-ux-v1.css");
  assert.match(css,/\.category-card:hover img/);
  assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
});
test("search dialog is connected to the existing catalogue input rather than replacing catalogue logic",()=>{
  const js=read("freshcart-search-experience-v1.js");
  assert.match(js,/document\.querySelector\("#fc-search"\)/);
  assert.match(js,/catalogueInput\.dispatchEvent\(new Event\("input"/);
  assert.match(js,/dialog\.showModal\(\)/);
  assert.match(js,/data-query/);
});
test("index loads UX layers after existing storefront and app-shell layers",()=>{
  const html=read("index.html");
  assert.ok(html.indexOf("task19-mobile-ux-v1.css")>html.indexOf("task18-professional-branding-v2.css"));
  assert.ok(html.indexOf("freshcart-search-experience-v1.js")>html.indexOf("freshcart-app-shell-v1.js"));
});
