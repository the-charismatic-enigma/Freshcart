"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

async function waitForServer(url, child, logs) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error("FreshCart exited before startup.\n" + logs());
    try {
      const response = await fetch(url + "/api/health");
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error("FreshCart did not become ready.\n" + logs());
}

async function main() {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "freshcart-nav-qa-"));
  let output = "";
  const server = spawn(process.execPath, ["server.js"], {
    cwd: path.resolve(__dirname, ".."),
    env: {
      ...process.env,
      DATABASE_URL: "",
      FRESHCART_DATA_DIR: dataDir,
      FRESHCART_TOKEN_SECRET: "freshcart-navigation-qa-token",
      FRESHCART_ADMIN_KEY: "freshcart-navigation-qa-admin",
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: String(port)
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  server.stdout.on("data", chunk => { output += chunk.toString(); });
  server.stderr.on("data", chunk => { output += chunk.toString(); });

  let browser;
  let page;
  const pageErrors = [];
  const consoleErrors = [];
  const failedAppRequests = [];
  const checks = [];
  try {
    const baseUrl = "http://127.0.0.1:" + port;
    await waitForServer(baseUrl, server, () => output);
    browser = await chromium.launch({ headless: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.on("pageerror", error => pageErrors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("requestfailed", request => {
      if (request.url().startsWith(baseUrl) && !request.url().includes("/favicon")) {
        failedAppRequests.push(request.url() + " :: " + (request.failure()?.errorText || "failed"));
      }
    });

    await page.route("**/api/products", route => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ success: true, products: [
                { id: 1, name: "Apple", category: "Apples", unit: "1 kg", price: 120, stock: 8, tag: "FRESH PICK", image: "/favicon.svg", description: "QA apple product" },
        { id: 2, name: "Banana", category: "Tropical", unit: "1 dozen", price: 60, stock: 8, tag: "FRESH PICK", image: "/favicon.svg", description: "QA banana product" },
        { id: 3, name: "Strawberry", category: "Berries", unit: "250 g", price: 180, stock: 8, tag: "FRESH PICK", image: "/favicon.svg", description: "QA strawberry product" },
        { id: 4, name: "Dragonfruit", category: "Exotic", unit: "1 piece", price: 150, stock: 8, tag: "FRESH PICK", image: "/favicon.svg", description: "QA dragonfruit product" }
      ] })
    }));
    await page.route("**/api/auth/me", route => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ success: true, customer: { id: 1, name: "QA Customer", email: "qa@example.test" } })
    }));
    await page.route("**/api/customer/addresses", route => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ success: true, addresses: [] })
    }));
    await page.route("**/api/orders", route => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ success: true, orders: [{
        order_number: "QA-ORDER-001",
        status: "placed",
        created_at: "2026-12-07T12:00:00.000Z",
        total: 240,
        items: [{ product_name: "Apple", quantity: 2, unit_price: 120 }]
      }] })
    }));
    // Simulate older Android WebView builds (e.g. Chrome 83) that lack
    // Element.replaceChildren(), while keeping the rest of the browser modern.
    await page.addInitScript(() => {
      try {
        Object.defineProperty(Element.prototype, "replaceChildren", {
          configurable: true,
          value: undefined
        });
      } catch {}
    });
    await page.addInitScript(() => localStorage.setItem("freshcartAuthToken", "qa-only-token"));

    await page.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() =>
      window.FreshCartV9Part3 &&
      document.querySelectorAll("#product-grid .product-card .fc-p3-chip").length >= 4
    );
    const freshnessRules = await page.evaluate(() => {
      const get = name => {
        const result = window.FreshCartV9Part3.lifeFor(name);
        return { days: result.d, known: result.known };
      };
      return {
        apple: get("Apple"),
        banana: get("Banana"),
        strawberry: get("Strawberry"),
        fallback: get("Dragonfruit")
      };
    });
    assert.deepEqual(freshnessRules, {
      apple: { days: 14, known: true },
      banana: { days: 4, known: true },
      strawberry: { days: 3, known: true },
      fallback: { days: 3, known: false }
    }, "Freshness Clock should return the expected product guidance");
    const freshnessCards = await page.locator("#product-grid .product-card").evaluateAll(cards =>
      cards.map(card => ({
        id: Number(card.getAttribute("data-product-detail")),
        chip: card.querySelector(".fc-p3-chip")?.textContent.trim() || ""
      }))
    );
    const freshnessById = Object.fromEntries(freshnessCards.map(card => [card.id, card.chip]));
    assert.equal(freshnessById[1], "Best within 14 days");
    assert.equal(freshnessById[2], "Best within 4 days");
    assert.equal(freshnessById[3], "Best within 3 days");
    assert.equal(freshnessById[4], "Eat soon for best freshness");
    checks.push("Freshness Clock rules and product-card labels work for known and fallback produce");

    await page.locator("#fc-mobile-menu-toggle").waitFor({ state: "visible" });
    const nav = page.locator("#primary-navigation");
    const menu = page.locator("#fc-mobile-menu-toggle");

    await menu.click();
    checks.push("Hamburger opens and is visibly rendered");
    assert.equal(await menu.getAttribute("aria-expanded"), "true", "hamburger must enter expanded state");
    assert.equal(await nav.evaluate(element => getComputedStyle(element).display), "flex",
      "mobile nav must remain visible despite later app-shell stylesheet rules");
    await nav.locator('a[href="#home"]').click();
    await page.waitForFunction(() => location.hash === "#home");
    checks.push("Home navigation works and closes the menu");
    assert.equal(await menu.getAttribute("aria-expanded"), "false", "menu must close after Home navigation");

    await menu.click();
    assert.equal(await nav.evaluate(element => getComputedStyle(element).display), "flex");
    await page.evaluate(() => {
      window.__fcScreenChanges = [];
      window.__fcNavTrace = [];
      new MutationObserver(records => {
        for (const record of records) {
          window.__fcScreenChanges.push({
            previous: record.oldValue,
            current: document.body.getAttribute("data-fc-app-screen")
          });
        }
      }).observe(document.body, {
        attributes: true,
        attributeFilter: ["data-fc-app-screen"],
        attributeOldValue: true
      });
      document.querySelector("#primary-navigation").addEventListener("click", event => {
        const link = event.target.closest('a[href^="#"]');
        if (link) window.__fcNavTrace.push({
          href: link.getAttribute("href"),
          screenAfterNavigationHandler: document.body.dataset.fcAppScreen || null
        });
      });
    });
    await nav.locator('a[href="#about"]').click();
    await page.waitForFunction(() => location.hash === "#about");
    checks.push("Our Story navigation works and closes the menu");
    assert.equal(await menu.getAttribute("aria-expanded"), "false", "menu must close after Our Story navigation");
    assert.equal(await page.locator("#about").count(), 1, "Our Story target must exist");
    const storyScreenChanges = await page.evaluate(() => window.__fcScreenChanges);
    const storyNavTrace = await page.evaluate(() => window.__fcNavTrace);
    console.log("Task 29 screen transitions during Our Story navigation:", JSON.stringify(storyScreenChanges));
    console.log("Task 29 hamburger click trace:", JSON.stringify(storyNavTrace));
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "story",
      "Our Story must switch the app screen out of the hidden storefront sections; transitions: " + JSON.stringify(storyScreenChanges) + "; nav trace: " + JSON.stringify(storyNavTrace));
    assert.notEqual(await page.locator("#about").evaluate(element => getComputedStyle(element).display), "none",
      "Our Story must be visible when selected");
    await page.evaluate(() => window.dispatchEvent(new PopStateEvent("popstate")));
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "story",
      "Unrelated browser history events must not force the app back to Shop");
    checks.push("Unrelated history events preserve the selected Story screen");

    await menu.click();
    await nav.locator('a[href="#categories"]').click();
    await page.waitForFunction(() => location.hash === "#categories");
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "home",
      "Categories must restore the Home screen before scrolling");
    assert.notEqual(await page.locator("#categories").evaluate(element => getComputedStyle(element).display), "none",
      "Categories must be visible when selected");
    checks.push("Categories navigation restores the visible Home screen");

    await page.locator(".fc-app-bottom-nav-v2 [data-dest='shop']").click();
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "shop");
    await menu.click();
    await nav.locator('a[href="#home"]').click();
    await page.waitForFunction(() => location.hash === "#home");
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "home",
      "Home must switch back from Shop rather than scroll to a hidden section");
    checks.push("Home navigation restores Home after visiting Shop");

    const bottomNav = page.locator(".fc-app-bottom-nav");
    await page.locator(".fc-app-bottom-nav-v2 [data-dest='account']").click();
    await page.locator("#fc-app-account").waitFor({ state: "attached" });
    await page.locator("#fc-app-account [data-action='profile']").click();
    await page.locator("#fc-auth-overlay.active").waitFor({ state: "visible" });
    await page.locator("#fc-auth-signed").waitFor({ state: "visible" });
    await page.locator("#fc-account-v9:not([hidden])").waitFor({ state: "visible" });
    await page.waitForFunction(() => document.body.classList.contains("fc-address-manager-open"));
    await page.waitForFunction(() => {
      const overlay = document.querySelector("#fc-orbit-overlay");
      return overlay && !overlay.classList.contains("is-open") && !document.body.classList.contains("fc-orbit-lock");
    });
    checks.push("Real app Profile & Addresses flow opens the nested account manager without launching ORBIT");
    assert.equal(await bottomNav.evaluate(element => getComputedStyle(element).display), "none",
      "app bottom navigation should be hidden while account manager is open");

    await page.locator("#fc-account-v9 .fc-v9-close").click();
    await page.waitForFunction(() => !document.body.classList.contains("fc-address-manager-open"));
    await page.waitForFunction(() => !document.querySelector("#fc-auth-overlay")?.classList.contains("active"));
    assert.equal(await bottomNav.evaluate(element => getComputedStyle(element).display), "grid",
      "app bottom navigation must be restored after closing account manager and parent auth modal");
    checks.push("X closes both nested account manager and parent customer-auth modal");
    assert.equal(await bottomNav.getAttribute("aria-hidden"), "false",
      "restored navigation must be exposed to accessibility services");
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "home",
      "closing the address manager must restore a visible storefront screen");
    assert.notEqual(await page.locator("#home").evaluate(element => getComputedStyle(element).display), "none",
      "the Home screen must not remain blank after account manager closes");
    await menu.click();
    await nav.locator('a[href="#home"]').click();
    await page.waitForFunction(() => location.hash === "#home");
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "home",
      "hamburger Home after Profile must remain on the Home screen");
    assert.equal(await page.locator("#fc-orbit-overlay").evaluate(element => element.classList.contains("is-open")), false,
      "hamburger Home after Profile must not open ORBIT");
    assert.equal(await page.locator("body").evaluate(element => element.classList.contains("fc-orbit-lock")), false,
      "hamburger Home after Profile must not leave the ORBIT page lock active");
    checks.push("Hamburger Home after Profile stays on Home and does not open ORBIT");
    await menu.click();
    await nav.locator('a[href="#about"]').click();
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "story",
      "Our Story must still be selectable after closing Account settings");
    assert.equal(await page.locator("#about").evaluate(element => getComputedStyle(element).display), "grid",
      "Our Story must be rendered as a visible grid after Account settings closes");
    assert.equal(await bottomNav.evaluate(element => getComputedStyle(element).display), "grid",
      "bottom navigation must remain visible after navigating to Our Story");
    checks.push("Our Story remains visible and bottom navigation remains usable after real account close");

    // Regression: dismiss the parent auth dialog with its top-right × while
    // the nested address manager is open. This must reset the manager state
    // just like its own close button does.
    await page.locator(".fc-app-bottom-nav-v2 [data-dest='account']").click();
    await page.locator("#fc-app-account [data-action='profile']").click();
    await page.locator("#fc-account-v9:not([hidden])").waitFor({ state: "visible" });
    await page.waitForFunction(() => document.body.classList.contains("fc-address-manager-open"));
    await page.locator("#fc-auth-close").click();
    await page.waitForFunction(() => !document.body.classList.contains("fc-address-manager-open"));
    assert.equal(await page.locator("body").evaluate(element => element.classList.contains("fc-account-open")), false,
      "top auth close must clear the account screen state");
    assert.equal(await page.locator("body").evaluate(element => element.classList.contains("fc-cart-open")), false,
      "top auth close must not leave the cart screen state active");
    assert.equal(await bottomNav.evaluate(element => element.inert), false,
      "top auth close must make the bottom navigation interactive again");
    await page.waitForFunction(() => !document.querySelector("#fc-auth-overlay")?.classList.contains("active"));
    assert.equal(await bottomNav.evaluate(element => getComputedStyle(element).display), "grid",
      "top auth close must restore the app bottom navigation");
    assert.equal(await bottomNav.getAttribute("aria-hidden"), "false",
      "top auth close must restore navigation accessibility");
    assert.equal(await page.locator("body").getAttribute("data-fc-app-screen"), "home",
      "top auth close must restore the saved storefront screen");
    assert.notEqual(await page.locator("#home").evaluate(element => getComputedStyle(element).display), "none",
      "top auth close must not leave the storefront blank");
    checks.push("Top auth-dialog × closes the nested account manager and restores the storefront");

    // Regression: the signed-out Profile & Addresses prompt has no nested
    // account manager. Closing its auth dialog must still restore Home.
    const signedOutPage = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true
    });
    signedOutPage.on("pageerror", error => pageErrors.push("signed-out: " + error.message));
    signedOutPage.on("console", message => {
      if (message.type() === "error") consoleErrors.push("signed-out: " + message.text());
    });
    await signedOutPage.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await signedOutPage.waitForFunction(() => window.FreshCartV9Part3);
    await signedOutPage.locator(".fc-app-bottom-nav-v2 [data-dest='account']").click();
    await signedOutPage.locator("#fc-app-account").waitFor({ state: "visible" });
    await signedOutPage.locator("#fc-app-account [data-action='profile']").click();
    await signedOutPage.locator("#fc-auth-overlay.active").waitFor({ state: "visible" });
    await signedOutPage.locator("#fc-auth-close").click();
    await signedOutPage.waitForFunction(() => document.body.dataset.fcAppScreen === "home");
    assert.notEqual(await signedOutPage.locator("#home").evaluate(element => getComputedStyle(element).display), "none",
      "closing the signed-out auth prompt must restore visible Home content");
    assert.ok((await signedOutPage.locator("#home").innerText()).trim().length > 0,
      "Home must contain visible content after the signed-out auth prompt closes");
    assert.equal(await signedOutPage.locator(".fc-app-bottom-nav-v2").evaluate(element => getComputedStyle(element).display), "grid",
      "bottom navigation must remain visible after signed-out auth prompt closes");
    checks.push("Signed-out Profile & Addresses auth prompt closes back to visible Home content");
    await signedOutPage.close();

    // Task 29: exercise the real My Orders view with a deterministic demo order.
    await menu.click();
    await page.locator("#fc-orders-nav-link").click();
    await page.locator("#fc-customer-orders-v8").waitFor({ state: "visible" });
    await page.waitForFunction(() => document.querySelector("#fc-orders-total")?.textContent === "1");
    assert.equal(await page.locator("#fc-orders-list .fc-order-card").count(), 1);
    assert.match(await page.locator("#fc-orders-list").textContent(), /QA-ORDER-001/);
    assert.match(await page.locator("#fc-orders-list").textContent(), /Apple × 2/);
    await page.locator('#fc-orders-list [data-order-id="QA-ORDER-001"]').click();
    await page.locator("#fc-orders-details").waitFor({ state: "visible" });
    assert.equal(await page.locator("#fc-orders-detail-title").textContent(), "QA-ORDER-001");
    assert.match(await page.locator("#fc-orders-detail-content").textContent(), /Apple × 2/);
    assert.match(await page.locator("#fc-orders-detail-content").textContent(), /Order placed/);
    await page.locator("#fc-orders-close").click();
    await page.locator("#fc-orders-back").click();
    await page.waitForFunction(() => !document.querySelector("main")?.classList.contains("fc-orders-mode"));
    checks.push("My Orders loads, renders order history, opens tracking details, and returns to Shop");

    assert.deepEqual(pageErrors, [], "no uncaught JavaScript page errors should occur");
    assert.deepEqual(failedAppRequests, [], "local application assets and API requests should not fail");

    fs.mkdirSync(path.join(__dirname, "..", "artifacts"), { recursive: true });
    await page.screenshot({ path: path.join(__dirname, "..", "artifacts", "task29-mobile-navigation.png"), fullPage: false });
    fs.writeFileSync(path.join(__dirname, "..", "artifacts", "task29-mobile-navigation-report.json"), JSON.stringify({
      status: "PASS", viewport: { width: 390, height: 844 }, checks,
      pageErrors, consoleErrors, failedAppRequests, finalUrl: page.url()
    }, null, 2));
    console.log("PASS: mobile hamburger expands and its links are visibly rendered.");
    console.log("PASS: Home navigation updates the route and closes the menu.");
    console.log("PASS: Our Story navigation updates the route, becomes visible, and closes the menu.");
    console.log("PASS: Categories restores Home after switching screens.");
    console.log("PASS: Home restores Home after visiting Shop.");
    console.log("PASS: account manager hides app navigation while open.");
    console.log("PASS: X closes account manager, then Our Story remains visible and bottom navigation remains usable.");
    console.log("PASS: no uncaught page errors or failed same-origin requests.");
  } catch (error) {
    fs.mkdirSync(path.join(__dirname, "..", "artifacts"), { recursive: true });
    if (page) {
      await page.screenshot({ path: path.join(__dirname, "..", "artifacts", "task29-mobile-navigation-failure.png"), fullPage: true }).catch(() => {});
    }
    fs.writeFileSync(path.join(__dirname, "..", "artifacts", "task29-mobile-navigation-report.json"), JSON.stringify({
      status: "FAIL", error: error.stack || error.message, checks,
      pageErrors, consoleErrors, failedAppRequests, finalUrl: page ? page.url() : null
    }, null, 2));
    throw error;
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null) {
      server.kill("SIGTERM");
      await new Promise(resolve => {
        const timeout = setTimeout(resolve, 3000);
        server.once("exit", () => { clearTimeout(timeout); resolve(); });
      });
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
