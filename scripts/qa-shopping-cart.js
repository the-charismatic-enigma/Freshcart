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
                { id: 1, name: "QA Demo Apple", category: "Apples", unit: "1 kg", price: 120, stock: 5, tag: "FRESH PICK", image: "/favicon.svg", description: "A crisp sample apple for cart testing." },
                { id: 2, name: "QA Demo Orange", category: "Citrus", unit: "1 kg", price: 90, stock: 7, tag: "SEASONAL", image: "/favicon.svg", description: "A sample citrus product for cart testing." }
            ]
        })
    }));
}

async function main() {
    const port = await freePort();
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "freshcart-cart-qa-"));
    let logs = "";
    const server = spawn(process.execPath, ["server.js"], {
        cwd: path.resolve(__dirname, ".."),
        env: {
            ...process.env,
            DATABASE_URL: "",
            FRESHCART_DATA_DIR: dataDir,
            FRESHCART_TOKEN_SECRET: "freshcart-cart-qa-token",
            FRESHCART_ADMIN_KEY: "freshcart-cart-qa-admin",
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
        let orderRequests = 0;
        await page.route("**/api/orders", route => {
            orderRequests += 1;
            return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false }) });
        });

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
        await page.locator("#fc-task22-product-page").waitFor({ state: "visible" });
        await page.locator('[data-fc22-action="increase"]').click();
        await page.locator('[data-fc22-action="add"]').first().click();
        assert.equal(await page.locator("#cart-count").textContent(), "2", "two selected units should appear in the bag count");

        await page.locator('[data-fc22-action="back"]').first().click();
        await page.waitForURL(url => !url.searchParams.has("product"));
        await page.locator(".cart-button").click();
        await page.locator(".fc23-cart-item").waitFor({ state: "visible" });

        assert.equal(await page.locator(".fc23-cart-item").count(), 1);
        assert.match(await page.locator(".fc23-summary-meta").textContent(), /1 product · 2 items/);
        assert.match(await page.locator(".fc23-line-total").textContent(), /240/);
        assert.match(await page.locator("#cart-total").textContent(), /240/);
        assert.equal(await page.locator(".cart-total span").textContent(), "Subtotal");
        assert.match(await page.locator(".fc23-stock").textContent(), /In stock/);

        await page.evaluate(() => {
            products.find(product => product.id === 1).stock = 1;
            updateCart();
        });
        assert.match(await page.locator(".fc23-stock").textContent(), /Only 1 available — reduce quantity/);
        await page.locator("#checkout-button").click();
        assert.match(await page.locator(".fc23-validation-message").textContent(), /availability or quantity update/);
        assert.equal(new URL(page.url()).pathname.endsWith("/checkout.html"), false, "invalid quantity must not advance to checkout");

        await page.locator('[data-cart-product="1"] [data-action="minus"]').click();
        assert.equal(await page.locator(".fc23-cart-controls output").textContent(), "1");
        assert.match(await page.locator("#cart-total").textContent(), /120/);
        assert.equal(await page.locator('[data-cart-product="1"] [data-action="plus"]').isDisabled(), true, "quantity cannot exceed the latest stock");

        await page.locator("#checkout-button").click();
        await page.waitForURL(url => url.pathname.endsWith("/checkout.html"));
        assert.match(await page.locator("#checkout-subtotal").textContent(), /120/);
        assert.match(await page.locator("#checkout-total").textContent(), /120/);
        assert.equal(await page.locator(".checkout-item").count(), 1);
        assert.equal(orderRequests, 0, "QA must not submit a demo order");

        console.log("PASS: cart shows product count, unit count, current unit price, line total and INR subtotal.");
        console.log("PASS: quantity changes recalculate the bag and the checkout snapshot.");
        console.log("PASS: a quantity above refreshed stock is clearly flagged and blocked before checkout.");
        console.log("PASS: correcting the quantity allows checkout review; no order or payment is submitted.");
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
