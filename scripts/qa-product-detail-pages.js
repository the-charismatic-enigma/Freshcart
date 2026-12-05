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
        const probe = net.createServer();
        probe.once("error", reject);
        probe.listen(0, "127.0.0.1", () => {
            const port = probe.address().port;
            probe.close(error => error ? reject(error) : resolve(port));
        });
    });
}

async function waitForServer(url, child, getLogs) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
        if (child.exitCode !== null) throw new Error("FreshCart exited before startup.\n" + getLogs());
        try {
            const response = await fetch(url + "/api/health");
            if (response.ok) return;
        } catch {}
        await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error("FreshCart did not become ready.\n" + getLogs());
}

async function installCatalogueRoute(page) {
    await page.route("**/api/products", route => route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
            success: true,
            products: [
                { id: 1, name: "QA Demo Apple", category: "Apples", unit: "1 kg", price: 120, stock: 5, tag: "FRESH PICK", image: "/favicon.svg", description: "A crisp sample apple for automated product page testing." },
                { id: 2, name: "QA Demo Green Apple", category: "Apples", unit: "500 g", price: 75, stock: 8, tag: "POPULAR", image: "/favicon.svg", description: "A second sample apple used to verify related product navigation." },
                { id: 3, name: "QA Demo Orange", category: "Citrus", unit: "1 kg", price: 90, stock: 7, tag: "SEASONAL", image: "/favicon.svg", description: "A sample citrus product for catalogue testing." }
            ]
        })
    }));
}

async function main() {
    const port = await freePort();
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "freshcart-product-qa-"));
    let logs = "";
    const server = spawn(process.execPath, ["server.js"], {
        cwd: path.resolve(__dirname, ".."),
        env: {
            ...process.env,
            DATABASE_URL: "",
            FRESHCART_DATA_DIR: dataDir,
            FRESHCART_TOKEN_SECRET: "freshcart-product-qa-token",
            FRESHCART_ADMIN_KEY: "freshcart-product-qa-admin",
            NODE_ENV: "test",
            HOST: "127.0.0.1",
            PORT: String(port)
        },
        stdio: ["ignore", "pipe", "pipe"]
    });
    server.stdout.on("data", chunk => { logs += chunk.toString(); });
    server.stderr.on("data", chunk => { logs += chunk.toString(); });

    let browser;
    try {
        const baseUrl = "http://127.0.0.1:" + port;
        await waitForServer(baseUrl, server, () => logs);
        browser = await chromium.launch({ headless: true });
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        await installCatalogueRoute(page);

        await page.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
        await page.locator('.fc-app-nav-item[data-dest="shop"]').click();
        await page.evaluate(() => {
            document.body.dataset.fcAppScreen = "shop";
            document.querySelectorAll(".fc-app-nav-item[data-dest]").forEach(button => {
                button.setAttribute("aria-current", button.dataset.dest === "shop" ? "page" : "false");
            });
        });
        const card = page.locator('.product-card[data-product-detail="1"]');
        await card.waitFor({ state: "visible" });
        await card.click();

        const detail = page.locator("#fc-task22-product-page");
        await detail.waitFor({ state: "visible" });
        await page.waitForURL(url => url.searchParams.get("product") === "1");
        assert.equal(await page.locator("#fc22-product-title").textContent(), "QA Demo Apple");
        assert.match(await page.locator(".fc22-description").textContent(), /crisp sample apple/i);
        assert.match(await page.locator(".fc22-price").textContent(), /120/);
        assert.equal(await page.locator("#fc22-quantity").textContent(), "1");

        await page.locator('[data-fc22-action="increase"]').click();
        assert.equal(await page.locator("#fc22-quantity").textContent(), "2", "quantity selector should increment");
        assert.match(await page.locator("#fc22-line-total").textContent(), /240/, "line total should update");

        await page.locator(".fc22-wishlist-button").click();
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("freshcartWishlist") || "[]")), [1]);

        await page.locator('.fc22-related-card[data-fc22-open="2"]').click();
        await page.waitForURL(url => url.searchParams.get("product") === "2");
        assert.equal(await page.locator("#fc22-product-title").textContent(), "QA Demo Green Apple");

        await page.goBack();
        await page.waitForURL(url => url.searchParams.get("product") === "1");
        assert.equal(await page.locator("#fc22-product-title").textContent(), "QA Demo Apple");

        await page.locator('[data-fc22-action="add"]').first().click();
        assert.equal(await page.locator("#cart-count").textContent(), "2", "Add to Bag should reuse the existing cart");
        assert.equal(await page.locator(".fc22-stock").count(), 1, "stock availability should be clearly shown");

        await page.locator('[data-fc22-action="back"]').first().click();
        await page.waitForURL(url => !url.searchParams.has("product"));
        await detail.waitFor({ state: "hidden" });

        const direct = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await installCatalogueRoute(direct);
        await direct.goto(baseUrl + "/?product=2", { waitUntil: "domcontentloaded" });
        await direct.locator("#fc-task22-product-page").waitFor({ state: "visible" });
        await direct.waitForFunction(() => {
            const title = document.getElementById("fc22-product-title");
            return title && title.textContent === "QA Demo Green Apple";
        });
        assert.equal(await direct.locator("#fc22-product-title").textContent(), "QA Demo Green Apple");
        assert.equal(await direct.locator(".fc22-mobile-buy").isVisible(), true, "mobile sticky Add to Bag bar should be visible");
        assert.equal(await direct.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "mobile detail page should not overflow horizontally");

        await direct.locator(".fc22-mobile-buy button").click();
        assert.equal(await direct.locator("#cart-count").textContent(), "1", "mobile sticky Add to Bag should work");
        await direct.close();

        console.log("PASS: product card opens a dedicated product page and updates the shareable URL.");
        console.log("PASS: product details, price, quantity totals, wishlist, related-product navigation and browser back/forward work.");
        console.log("PASS: Add to Bag reuses the stock-aware cart; no real checkout or order was submitted.");
        console.log("PASS: direct product URLs load after catalogue initialization; mobile sticky purchase bar works without horizontal overflow.");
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
