const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("FreshCart homepage declares an installable standalone app shell", () => {
  const html = read("index.html");
  assert.ok(html.includes("freshcart-app-manifest.webmanifest"));
  assert.ok(html.includes("freshcart-app-experience-v2.css"));
  assert.ok(html.includes("freshcart-app-experience-v2.js"));
  assert.ok(html.includes("viewport-fit=cover"));
  assert.ok(html.includes("apple-mobile-web-app-capable"));
});

test("app navigation exposes Home, Shop, Bag, Orders, and Account screens", () => {
  const js = read("freshcart-app-experience-v2.js");
  for (const destination of ["home", "shop", "bag", "orders", "account"]) {
    assert.ok(js.includes('["' + destination + '"'), "navigation includes " + destination);
  }
  assert.ok(js.includes("fcAppScreen"));
  assert.ok(js.includes("aria-current"));
  assert.ok(js.includes("serviceWorker.register"));
});

test("app stylesheet switches between distinct app screens and keeps persistent navigation", () => {
  const css = read("freshcart-app-experience-v2.css");
  assert.ok(css.includes('data-fc-app-screen="home"'));
  assert.ok(css.includes('data-fc-app-screen="shop"'));
  assert.ok(css.includes('data-fc-app-screen="orders"'));
  assert.ok(css.includes("position: fixed !important"));
  assert.ok(css.includes("prefers-reduced-motion"));
});

test("PWA manifest uses standalone display and a same-origin app scope", () => {
  const manifest = JSON.parse(read("freshcart-app-manifest.webmanifest"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.start_url, "/?source=app");
  assert.ok(manifest.icons.some(icon => icon.src === "/favicon.svg"));
});

test("manifest is served with the installable web-app MIME type", () => {
  const server = read("server.js");
  assert.ok(server.includes('".webmanifest": "application/manifest+json; charset=utf-8"'));
});

test("service worker excludes customer APIs and safely caches only app documents/assets", () => {
  const worker = read("service-worker.js");
  assert.ok(worker.includes('url.pathname.startsWith("/api/")'));
  assert.ok(worker.includes('request.method !== "GET"'));
  assert.ok(worker.includes('request.mode === "navigate"'));
  assert.ok(worker.includes("ignoreSearch: true"));
  assert.ok(worker.includes("APP_DOCUMENTS"));
});


test("Task 25 keeps the mobile hamburger menu visible when explicitly opened", () => {
  const css = read("freshcart-app-experience-v2.css");
  const navigation = read("professional-navigation-v1.js");
  assert.ok(navigation.includes('nav.classList.toggle("is-open", open)'));
  assert.match(css, /\.navbar \.nav-links\.is-open\s*\{[\s\S]*?display:\s*flex\s*!important/);
  assert.match(css, /fc-mobile-menu-toggle/);
});

test("Task 25 routes Profile & addresses through the real customer account manager", () => {
  const app = read("freshcart-app-experience-v2.js");
  const shell = read("freshcart-app-shell-v1.js");
  assert.match(app, /if \(action\.dataset\.action === "back"\) setScreen\("home"\)/);
  assert.doesNotMatch(app, /\["back",\s*"profile",\s*"orbit",\s*"plan"\]/);
  assert.match(shell, /const accountTrigger=\$\("\.fc-auth-button"\)/);
  assert.match(shell, /accountTrigger\.click\(\)/);
});

test("signed-in Account opens the profile manager after session restoration without double-toggling", () => {
  const auth = read("script.js");
  const shell = read("freshcart-app-shell-v1.js");
  const css = read("freshcart-app-shell-v1.css");
  assert.match(auth, /function openAccountManager\(\)/);
  assert.match(auth, /if \(customer\) \{\s*openAccountManagerAfterRestore = false;\s*openAccountManager\(\);/);
  assert.match(auth, /if \(openAccountManagerAfterRestore\)[\s\S]*?if \(customer\)[\s\S]*?openAccountManager\(\);/);
  const profileAction = shell.split('if(action==="profile"){')[1].split('if(action==="orbit")')[0];
  assert.match(profileAction, /accountTrigger\.click\(\)/);
  assert.doesNotMatch(profileAction, /manager\.click\(\)/);
  assert.match(css, /\.fc-app-account\{[^}]*z-index:40000;/);
});

test("Fresh Plan is fully retired while ORBIT keeps its own launch handler", () => {
  const shell = read("freshcart-app-shell-v1.js");
  const app = read("freshcart-app-experience-v2.js");
  assert.ok(shell.includes("window.FreshCartOrbit.open()"));
  assert.doesNotMatch(shell, /Fresh Plan|data-action="plan"|freshcart:open-plan|fc-p3-fab/);
  assert.doesNotMatch(app, /Fresh Plan|freshcart:open-plan|fc-p3-fab/);
});


test("navigation closes ORBIT without moving focus to its hidden launcher", () => {
  const app = read("freshcart-app-experience-v2.js");
  const shell = read("freshcart-app-shell-v1.js");
  const navigation = read("professional-navigation-v1.js");
  const orbit = read("orbit-v10.js");
  assert.match(app, /function closeOrbitForNavigation\(\)/);
  assert.match(app, /closeOrbitForNavigation\(\);\s*document\.body\.dataset\.fcAppScreen = screen/);
  assert.match(shell, /if\(action!=="orbit"\)closeOrbitForNavigation\(\)/);
  assert.ok(shell.includes("window.FreshCartOrbit.open()"));
  assert.match(navigation, /window\.FreshCartOrbit\.close\(\{ restoreFocus: false \}\)/);
  assert.match(orbit, /if \(!options \|\| options\.restoreFocus !== false\) ui\.fab\.focus\(\)/);
  assert.ok(orbit.includes("close: function (options) { if (ui.fab) closeOrbit(options || { restoreFocus: false }); }"));
  const profileAction = shell.split('if(action==="profile"){')[1].split('if(action==="orbit")')[0];
  assert.ok(profileAction, "profile action handler exists");
  assert.doesNotMatch(profileAction, /fc-orbit-fab|FreshCartOrbit\.open|openOrbit/);
});

test("all changed navigation scripts receive fresh cache keys", () => {
  const html = read("index.html");
  assert.match(html, /professional-navigation-v1\.js\?v=20261207-orbit-navigation-guard1/);
  assert.match(html, /orbit-v10\.js\?v=20261207-navigation-close-api1/);
  assert.match(html, /freshcart-app-shell-v1\.js\?v=20261218-account-screen-layer-fix1/);
  assert.match(html, /freshcart-app-experience-v2\.js\?v=20261218-account-login-screen-recovery1/);
});

test("closing auth modal cancels deferred account manager opening and notifies app shell", () => {
  const auth = read("script.js");
  const app = read("freshcart-app-experience-v2.js");
  assert.match(auth, /function closeModal\(\) \{\s*openAccountManagerAfterRestore = false;\s*overlay\.classList\.remove\("active"\);/);
  assert.match(auth, /dispatchEvent\(new CustomEvent\("freshcart:auth-closed"\)\)/);
  assert.match(app, /addEventListener\("freshcart:auth-closed"/);
});

test("closing the Account screen restores Home before the profile manager opens", () => {
  const shell = read("freshcart-app-shell-v1.js");
  const closeAccount = shell.match(/const closeAccount=\(\)=>\{[\s\S]*?\};/);
  assert.ok(closeAccount, "account close handler exists");
  assert.match(closeAccount[0], /document\.body\.dataset\.fcAppScreen==="account"/);
  assert.match(closeAccount[0], /document\.body\.dataset\.fcAppScreen="home"/);
  assert.match(closeAccount[0], /\.fc-app-bottom-nav-v2/);
  assert.match(closeAccount[0], /button\.dataset\.dest==="home"\?"page":"false"/);
});
