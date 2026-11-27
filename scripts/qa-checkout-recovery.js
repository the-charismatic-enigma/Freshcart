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
        if (child.exitCode !== null) {
            throw new Error("FreshCart server exited before becoming ready.\n" + getLogs());
        }
        try {
            const response = await fetch(url + "/api/health");
            if (response.ok) return;
        } catch {
            // The server is still starting.
        }
        await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error("FreshCart server did not become ready.\n" + getLogs());
}

async function main() {
    const port = await freePort();
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "freshcart-qa-"));
    let logs = "";
    const server = spawn(process.execPath, ["server.js"], {
        cwd: path.resolve(__dirname, ".."),
        env: {
            ...process.env,
            DATABASE_URL: "",
            FRESHCART_DATA_DIR: dataDir,
            FRESHCART_TOKEN_SECRET: "freshcart-qa-only-token-secret",
            FRESHCART_ADMIN_KEY: "freshcart-qa-only-admin-key",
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
        const page = await browser.newPage();

        let orderAttempts = 0;
        await page.route("**/api/**", async route => {
            const request = route.request();
            const pathname = new URL(request.url()).pathname;

            if (pathname === "/api/products" && request.method() === "GET") {
                return route.fulfill({
                    status: 200,
                    contentType: "application/json",
                    body: JSON.stringify({
                        success: true,
                        products: [{
                            id: 1,
                            name: "QA Demo Apple",
                            category: "Fresh Fruits",
                            unit: "1 kg",
                            price: 120,
                            stock: 20,
                            image: "/favicon.svg"
                        }]
                    })
                });
            }

            if (pathname === "/api/customer/addresses" && request.method() === "GET") {
                return route.fulfill({
                    status: 200,
                    contentType: "application/json",
                    body: JSON.stringify({ success: true, addresses: [] })
                });
            }

            if (pathname === "/api/orders" && request.method() === "POST") {
                orderAttempts += 1;

                // First attempt simulates a connection failure. The retry is a
                // mocked success; no order request reaches the demo server.
                if (orderAttempts === 1) return route.abort("failed");

                return route.fulfill({
                    status: 201,
                    contentType: "application/json",
                    body: JSON.stringify({
                        success: true,
                        order: { id: 900001, orderNumber: "DEMO-QA-RECOVERY" }
                    })
                });
            }

            return route.continue();
        });

        await page.addInitScript(() => {
            localStorage.setItem("freshcartAuthToken", "qa-only-auth-token");
            if (window.location.pathname.endsWith("/checkout.html")) {
                sessionStorage.setItem("freshcartAuthToken", "qa-only-auth-token");
                sessionStorage.setItem("freshcartCheckoutCart", JSON.stringify([{
                    id: 1,
                    name: "QA Demo Apple",
                    price: 120,
                    unit: "1 kg",
                    quantity: 2,
                    image: "/favicon.svg"
                }]));
            }
        });

        await page.goto(baseUrl + "/checkout.html", { waitUntil: "domcontentloaded" });
        await page.locator(".checkout-item").waitFor({ state: "visible" });

        await page.locator("#customer-name").fill("QA Demo Customer");
        await page.locator("#customer-phone").fill("9999999999");
        await page.locator("#customer-pincode").fill("680001");
        await page.locator("#customer-address").fill("Automated test address");
        await page.locator("#customer-city").fill("Thrissur");

        const submit = page.locator(".place-order-button");
        await submit.click();

        const error = page.locator("#fc-checkout-message");
        await page.waitForFunction(() => {
            const message = document.getElementById("fc-checkout-message");
            return message && /couldn’t reach the FreshCart demo server/i.test(message.textContent);
        });
        assert.match(await error.textContent(), /couldn’t reach the FreshCart demo server/i);
        assert.equal(await submit.isEnabled(), true, "retry button must be re-enabled after connection failure");

        const savedCart = await page.evaluate(() =>
            JSON.parse(sessionStorage.getItem("freshcartCheckoutCart") || "[]")
        );
        assert.equal(savedCart.length, 1, "failed request must preserve the demo cart");
        assert.equal(savedCart[0].quantity, 2, "failed request must preserve cart quantity");

        await submit.click();
        await page.waitForURL(url =>
            url.pathname === "/index.html" &&
            url.searchParams.get("freshcartOrder") === "DEMO-QA-RECOVERY" &&
            url.hash === "#my-orders"
        );

        assert.equal(orderAttempts, 2, "the retry should issue exactly one second request");
        assert.equal(
            await page.evaluate(() => sessionStorage.getItem("freshcartCheckoutCart")),
            null,
            "successful mocked demo checkout should clear the checkout cart"
        );

        console.log("PASS: checkout connection failure, visible recovery message, cart preservation, retry, and success routing.");
        console.log("PASS: both order attempts were intercepted; no real order was created.");
    } finally {
        if (browser) await browser.close();
        if (server.exitCode === null) {
            server.kill("SIGTERM");
            await new Promise(resolve => {
                const timeout = setTimeout(resolve, 3000);
                server.once("exit", () => {
                    clearTimeout(timeout);
                    resolve();
                });
            });
        }
        fs.rmSync(dataDir, { recursive: true, force: true });
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
