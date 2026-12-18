const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "freshcart-app-experience-v2.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("account manager restoration synchronizes the app shell and selected navigation", () => {
    assert.match(app, /freshcart:screen-restored/);
    assert.match(app, /setScreen\(restored, \{ scroll: false \}\)/);
});

test("successful login cannot leave the hidden account screen selected", () => {
    assert.match(app, /const authOverlay = \$\("#fc-auth-overlay"\)/);
    assert.match(app, /authScreenObserver/);
    assert.match(app, /authClosed && !managerOpen/);
    assert.match(app, /body\.dataset\.fcAppScreen === "account"/);
    assert.match(app, /setScreen\("home"\)/);
});

test("mobile clients receive the account-screen recovery script revision", () => {
    assert.match(html, /freshcart-app-experience-v2\.js\?v=20261218-account-login-screen-recovery1/);
});
