const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const root = path.join(__dirname, "..");
const auth = fs.readFileSync(path.join(root, "script.js"), "utf8");
const account = fs.readFileSync(path.join(root, "customer-account-v9.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "customer-account-v9.css"), "utf8");

test("account settings expose existing profile and saved-address management", () => {
    assert.match(account, /openButton\.textContent = "Account settings"/);
    assert.match(account, /Account settings/);
    assert.match(account, /\/api\/customer\/profile/);
    assert.match(account, /\/api\/customer\/addresses/);
    assert.match(account, /Saved addresses/);
});

test("closing the parent auth dialog also resets the nested address manager", () => {
    assert.match(account, /const authOverlay = document\.getElementById\("fc-auth-overlay"\)/);
    assert.match(account, /new MutationObserver\(\(\) => \{/);
    assert.match(account, /!authOverlay\.classList\.contains\("active"\) && !panel\.hidden/);
    assert.match(account, /authOverlayStateObserver\.observe\(authOverlay,\s*\{[\s\S]*?attributeFilter:\s*\["class"\]/);
    assert.match(account, /setManagerOpen\(false\)/);
    assert.match(account, /authCloseButton\.addEventListener\("click"/);
    assert.match(account, /setManagerOpen\(false, \{ closeAuthDialog: false \}\)/);
    assert.match(account, /\}, true\);/);
});

test("account settings provide sign-out without deleting saved cart data", () => {
    assert.match(account, /class="fc-v9-signout"/);
    assert.match(account, /settingsSignOut\.addEventListener/);
    const logout = auth.match(/document\.getElementById\("fc-auth-logout"\)\.addEventListener\("click", \(\) => \{[\s\S]*?\n    \}\);/);
    assert.ok(logout, "explicit sign-out handler exists");
    assert.match(logout[0], /localStorage\.removeItem\(tokenKey\)/);
    assert.doesNotMatch(logout[0], /freshcartCart|localStorage\.clear\(/);
    assert.match(auth, /FreshCartNative\.clearAuthToken/);
    assert.match(styles, /\.fc-v9-session/);
});
