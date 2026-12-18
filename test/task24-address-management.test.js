"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("Task 24 address management assets are integrated into customer and checkout experiences", () => {
    const homepage = read("index.html");
    const checkout = read("checkout.html");
    assert.match(homepage, /customer-account-v9\.css/);
    assert.match(homepage, /customer-account-v9\.js/);
    assert.doesNotMatch(homepage, /customer-account-v8\.(?:css|js)/);
    assert.match(checkout, /checkout-addresses-v9\.css/);
    assert.match(checkout, /checkout-addresses-v9\.js/);
    assert.match(checkout, /fc-saved-address-select-v9/);
    assert.doesNotMatch(checkout, /checkout-addresses-v8\.(?:css|js)/);
});

test("customer address book keeps all operations on the authenticated customer API", () => {
    const source = read("customer-account-v9.js");
    for (const contract of [
        'localStorage.getItem(tokenKey)',
        'request("/api/customer/addresses")',
        'method: "POST"',
        'method: "PATCH"',
        'method: "DELETE"',
        '"/default"',
        'window.confirm("Delete this saved address?")',
        'addressForm.reportValidity()'
    ]) assert.ok(source.includes(contract), "Missing address management contract: " + contract);
    assert.match(source, /fc-v9-empty/);
    assert.match(source, /aria-busy/);
    assert.match(source, /prefers-reduced-motion/);
});

test("checkout loads the customer's default saved address using the real localStorage session", () => {
    const source = read("checkout-addresses-v9.js");
    assert.match(source, /localStorage\.getItem\(tokenKey\)/);
    assert.doesNotMatch(source, /sessionStorage\.getItem/);
    assert.match(source, /\/api\/customer\/addresses/);
    assert.match(source, /cache:\s*"no-store"/);
    assert.match(source, /is_default/);
    assert.match(source, /Enter a new address manually/);
    assert.match(source, /Manual entry selected/);
});

test("address management styles adapt to narrow screens and reduced-motion preferences", () => {
    const accountCss = read("customer-account-v9.css");
    const checkoutCss = read("checkout-addresses-v9.css");
    assert.match(accountCss, /@media\s*\(max-width:\s*420px\)/);
    assert.match(accountCss, /prefers-reduced-motion/);
    assert.match(checkoutCss, /fc-saved-addresses-v9/);
});

test("app Account → Profile & addresses delegates session restoration to the authentication controller without double-toggling", () => {
    const shell = read("freshcart-app-shell-v1.js");
    const auth = read("script.js");
    const homepage = read("index.html");
    const profileAction = shell.split('if(action==="profile"){')[1].split('if(action==="orbit")')[0];
    assert.match(profileAction, /const accountTrigger=\$\("\.fc-auth-button"\)/);
    assert.match(profileAction, /accountTrigger\.click\(\)/);
    assert.doesNotMatch(profileAction, /manager\.click\(\)/);
    assert.match(auth, /openAccountManagerAfterRestore/);
    assert.match(homepage, /freshcart-app-shell-v1\.js\?v=20261218-account-screen-layer-fix1/);
});


test("Task 27 hides the app bottom navigation while the profile and address manager is open and restores it on close", () => {
    const source = read("customer-account-v9.js");
    assert.match(source, /function setManagerOpen\(isOpen/);
    assert.match(source, /querySelectorAll\("\.fc-app-bottom-nav"\)/);
    assert.match(source, /classList\.toggle\("fc-address-manager-open", isOpen\)/);
    assert.match(source, /nav\.inert = isOpen/);
    assert.doesNotMatch(source, /style\.setProperty\("display", "none", "important"\)/);
    assert.doesNotMatch(source, /style\.removeProperty\("display"\)/);
    assert.match(source, /setManagerOpen\(false\)/);
});


test("account manager stays visible outside the signed-in panel during session restoration", () => {
    const account = read("customer-account-v9.js");
    const auth = read("script.js");
    const homepage = read("index.html");
    assert.match(account, /const managerHost = document\.querySelector\("\.fc-auth-card"\) \|\| signedPanel;/);
    assert.match(account, /managerHost\.appendChild\(panel\)/);
    assert.doesNotMatch(account, /signedPanel\.appendChild\(panel\)/);
    assert.match(auth, /\.fc-auth-overlay\s*\{[\s\S]*?z-index:\s*32000;/);
    assert.match(homepage, /script\.js\?v=20261217-auth-overlay-stack-fix1/);
    assert.match(homepage, /customer-account-v9\.js\?v=20261217-account-manager-layer-fix1/);
});
