const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { test } = require("node:test");

async function getFreePort() {
    const listener = net.createServer();
    listener.listen(0, "127.0.0.1");
    await once(listener, "listening");
    const { port } = listener.address();
    await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
    return port;
}

async function waitForServer(baseUrl, child) {
    const deadline = Date.now() + 10000;

    while (Date.now() < deadline) {
        if (child.exitCode !== null) {
            throw new Error("FreshCart test server exited early.");
        }

        try {
            const response = await fetch(baseUrl + "/api/health");
            if (response.ok) return;
        } catch {
            // The server may still be starting.
        }

        await new Promise(resolve => setTimeout(resolve, 100));
    }

    throw new Error("FreshCart test server did not become ready within 10 seconds.");
}

async function api(baseUrl, route, options = {}) {
    const response = await fetch(baseUrl + route, {
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            ...(options.headers || {})
        }
    });

    const body = await response.json();
    return { response, body };
}

test("FreshCart API and catalogue integration", async t => {
    const projectRoot = path.resolve(__dirname, "..");
    const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "freshcart-ci-"));
    const files = [
        "server.js",
        "database.js",
        "products.json",
        "index.html",
        "script.js",
        "premium-catalogue-cards-v1.css",
        "checkout.html",
        "checkout.js",
        "customer-account-v8.css",
        "customer-account-v8.js",
        "orders.html",
        "orders.css",
        "orders.js",
        "customer-orders-v8.css",
        "customer-orders-v8.js",
        "order-confirmation.html",
        "order-confirmation.css",
        "order-confirmation.js",
        "robots.txt",
        "sitemap.xml"
    ];

    for (const file of files) {
        fs.copyFileSync(path.join(projectRoot, file), path.join(isolatedRoot, file));
    }

    const port = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const child = spawn(process.execPath, [path.join(isolatedRoot, "server.js")], {
        cwd: isolatedRoot,
        env: {
            ...process.env,
            HOST: "127.0.0.1",
            PORT: String(port),
            FRESHCART_TOKEN_SECRET: "ci-only-token-secret",
            FRESHCART_ADMIN_KEY: "ci-only-admin-key",
            FRESHCART_DATA_DIR: path.join(isolatedRoot, "persistent-data")
        },
        stdio: ["ignore", "pipe", "pipe"]
    });

    let serverOutput = "";
    child.stdout.on("data", chunk => { serverOutput += chunk; });
    child.stderr.on("data", chunk => { serverOutput += chunk; });

    try {
        await waitForServer(baseUrl, child);

        await t.test("customer authentication uses the same persistent token store across pages", async () => {
            const accountScript = fs.readFileSync(path.join(isolatedRoot, "customer-account-v8.js"), "utf8");
            const checkoutScript = fs.readFileSync(path.join(isolatedRoot, "checkout.js"), "utf8");
            const ordersScript = fs.readFileSync(path.join(isolatedRoot, "orders.js"), "utf8");

            assert.ok(accountScript.includes("localStorage.getItem(tokenKey)"));
            assert.ok(!accountScript.includes("sessionStorage.getItem(tokenKey)"));
            assert.ok(checkoutScript.includes('localStorage.getItem("freshcartAuthToken")'));
            assert.ok(!checkoutScript.includes('sessionStorage.getItem("freshcartAuthToken")'));
            assert.ok(ordersScript.includes("localStorage.getItem(tokenKey)"));
            assert.ok(ordersScript.includes("localStorage.removeItem(tokenKey)"));
            assert.ok(!ordersScript.includes("sessionStorage.getItem(tokenKey)"));
            assert.ok(!ordersScript.includes("sessionStorage.removeItem(tokenKey)"));
        });

        await t.test("health endpoint reports a connected database", async () => {
            const { response, body } = await api(baseUrl, "/api/health");
            assert.equal(response.status, 200);
            assert.equal(body.success, true);
            assert.equal(body.database, "connected");
            assert.equal(body.service, "FreshCart API");
        });

        await t.test("live catalogue returns safe, usable product records", async () => {
            const { response, body } = await api(baseUrl, "/api/products");
            assert.equal(response.status, 200);
            assert.equal(body.success, true);
            assert.ok(Array.isArray(body.products));
            assert.equal(body.products.length, 51);
            assert.equal(new Set(body.products.map(product => product.category)).size, 7);

            for (const product of body.products) {
                assert.ok(product.description.trim().length >= 60, product.name);
                assert.ok(Number.isSafeInteger(product.id));
                assert.equal(typeof product.name, "string");
                assert.equal(typeof product.category, "string");
                assert.ok(Number.isFinite(product.price));
                assert.ok(Number.isFinite(product.stock));
                assert.match(product.image, /^https:\/\//);
                assert.equal(Object.hasOwn(product, "password_hash"), false);
            }
        });

        await t.test("My Orders is integrated into the FreshCart customer storefront", async () => {
            const page = await fetch(baseUrl + "/");
            assert.equal(page.status, 200);
            const html = await page.text();
            assert.match(html, /fc-customer-orders-v8/);
            assert.ok(html.toLowerCase().includes("order history"));
            assert.match(html, /Demo tracking/);
            assert.ok(html.includes("customer-orders-v8.css"));
            assert.ok(html.includes("customer-orders-v8.js"));
            const ordersScript = fs.readFileSync(path.join(isolatedRoot, "customer-orders-v8.js"), "utf8");
            assert.ok(ordersScript.includes("fc-orders-nav-link"));
            for (const asset of ["/customer-orders-v8.css", "/customer-orders-v8.js"]) {
                const response = await fetch(baseUrl + asset);
                assert.equal(response.status, 200);
            }
        });

        await t.test("SEO routes, crawler metadata, and static cache policies are correct", async () => {
            const homepage = await fetch(baseUrl + "/");
            assert.equal(homepage.status, 200);
            assert.equal(homepage.headers.get("cache-control"), "no-cache");
            const html = await homepage.text();
            assert.match(html, /<link rel="canonical" href="https:\/\/freshcart-web-xth9\.onrender\.com\/">/);
            assert.match(html, /property="og:title"/);
            assert.match(html, /application\/ld\+json/);
            assert.match(html, /Skip to main content/);

            const robots = await fetch(baseUrl + "/robots.txt");
            assert.equal(robots.status, 200);
            assert.match(robots.headers.get("content-type"), /text\/plain/);
            assert.match(await robots.text(), /Sitemap: https:\/\/freshcart-web-xth9\.onrender\.com\/sitemap\.xml/);

            const sitemap = await fetch(baseUrl + "/sitemap.xml");
            assert.equal(sitemap.status, 200);
            assert.match(sitemap.headers.get("content-type"), /application\/xml/);
            assert.match(await sitemap.text(), /https:\/\/freshcart-web-xth9\.onrender\.com\//);

            const versionedAsset = await fetch(baseUrl + "/customer-orders-v8.css?v=20261127-1");
            assert.equal(versionedAsset.status, 200);
            assert.equal(versionedAsset.headers.get("cache-control"), "public, max-age=31536000, immutable");

            for (const route of ["/checkout.html", "/orders.html", "/order-confirmation.html"]) {
                const response = await fetch(baseUrl + route);
                assert.equal(response.status, 200);
                assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
            }
        });

        await t.test("legacy My Orders URL forwards customers to the integrated storefront", async () => {
            const page = await fetch(baseUrl + "/orders.html");
            assert.equal(page.status, 200);
            const html = await page.text();
            assert.ok(html.includes("url=/" + String.fromCharCode(35) + "my-orders"));
            assert.ok(html.includes("window.location.replace(" + String.fromCharCode(39) + "/" + String.fromCharCode(35) + "my-orders" + String.fromCharCode(39) + ")"));
        });

        await t.test("legacy order-confirmation URL returns customers to integrated My Orders", async () => {
            const page = await fetch(baseUrl + "/order-confirmation.html?order=FC-DEMO-123");
            assert.equal(page.status, 200);
            const html = await page.text();
            assert.match(html, /Opening My Orders/);
            assert.match(html, /freshcartOrder/);
            assert.match(html, /destination\.hash = "my-orders"/);
        });

        await t.test("checkout routes successful orders into the integrated customer storefront", async () => {
            const checkout = await fetch(baseUrl + "/checkout.js");
            assert.equal(checkout.status, 200);
            const source = await checkout.text();
            assert.match(source, /freshcartOrder/);
            assert.match(source, /confirmationUrl\.hash = "my-orders"/);

            const orders = await fetch(baseUrl + "/customer-orders-v8.js");
            assert.equal(orders.status, 200);
            assert.match(await orders.text(), /showConfirmation/);
        });

        await t.test("homepage and premium catalogue stylesheet are served", async () => {
            const page = await fetch(baseUrl + "/");
            assert.equal(page.status, 200);
            const html = await page.text();
            assert.match(html, /premium-catalogue-cards-v1\.css/);

            const stylesheet = await fetch(baseUrl + "/premium-catalogue-cards-v1.css");
            assert.equal(stylesheet.status, 200);
            assert.match(stylesheet.headers.get("content-type"), /text\/css/);
            assert.match(await stylesheet.text(), /product-card/);
        });

        let otherCustomerToken;\n\n        await t.test("registration validates input and prevents duplicate accounts", async () => {
            const invalid = await api(baseUrl, "/api/auth/register", {
                method: "POST",
                body: JSON.stringify({ name: "A", email: "not-an-email", password: "short" })
            });
            assert.equal(invalid.response.status, 400);

            const registered = await api(baseUrl, "/api/auth/register", {
                method: "POST",
                body: JSON.stringify({
                    name: "FreshCart CI",
                    email: "freshcart-ci@example.test",
                    password: "FreshCartTest!2026"
                })
            });
            assert.equal(registered.response.status, 201);
            assert.equal(registered.body.success, true);
            assert.ok(registered.body.token);
            assert.equal(registered.body.customer.email, "freshcart-ci@example.test");

            const duplicate = await api(baseUrl, "/api/auth/register", {
                method: "POST",
                body: JSON.stringify({
                    name: "FreshCart CI",
                    email: "FRESHCART-CI@example.test",
                    password: "FreshCartTest!2026"
                })
            });
            assert.equal(duplicate.response.status, 409);

            const second = await api(baseUrl, "/api/auth/register", {
                method: "POST",
                body: JSON.stringify({
                    name: "Second CI",
                    email: "freshcart-address-owner@example.test",
                    password: "FreshCartTest!2026"
                })
            });
            assert.equal(second.response.status, 201);
            otherCustomerToken = second.body.token;
        });

        let token;

        await t.test("registration rejects weak passwords and malformed identity fields", async () => {
            const shortPassword = await api(baseUrl, "/api/auth/register", {
                method: "POST",
                body: JSON.stringify({
                    name: "FreshCart Test",
                    email: "weak-password@example.test",
                    password: "short"
                })
            });
            assert.equal(shortPassword.response.status, 400);

            const badName = await api(baseUrl, "/api/auth/register", {
                method: "POST",
                body: JSON.stringify({
                    name: "A",
                    email: "valid-name@example.test",
                    password: "FreshCartTest!2026"
                })
            });
            assert.equal(badName.response.status, 400);
        });

        await t.test("login rejects unknown accounts and invalid credentials without revealing account existence", async () => {
            const unknown = await api(baseUrl, "/api/auth/login", {
                method: "POST",
                body: JSON.stringify({
                    email: "missing-account@example.test",
                    password: "FreshCartTest!2026"
                })
            });
            assert.equal(unknown.response.status, 401);
            assert.equal(unknown.body.error, "Invalid email or password.");

            const wrongPassword = await api(baseUrl, "/api/auth/login", {
                method: "POST",
                body: JSON.stringify({
                    email: "freshcart-ci@example.test",
                    password: "IncorrectPassword!2026"
                })
            });
            assert.equal(wrongPassword.response.status, 401);
            assert.equal(wrongPassword.body.error, "Invalid email or password.");
        });

        await t.test("login issues a token accepted by the customer profile endpoint", async () => {
            const login = await api(baseUrl, "/api/auth/login", {
                method: "POST",
                body: JSON.stringify({
                    email: "FRESHCART-CI@example.test",
                    password: "FreshCartTest!2026"
                })
            });
            assert.equal(login.response.status, 200);
            assert.equal(login.body.success, true);
            token = login.body.token;

            const profile = await api(baseUrl, "/api/auth/me", {
                headers: { Authorization: "Bearer " + token }
            });
            assert.equal(profile.response.status, 200);
            assert.equal(profile.body.customer.email, "freshcart-ci@example.test");

            const unauthorized = await api(baseUrl, "/api/auth/me");
            assert.equal(unauthorized.response.status, 401);
        });

        await t.test("tampered customer tokens are rejected", async () => {
            const invalidToken = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
            const rejected = await api(baseUrl, "/api/auth/me", {
                headers: { Authorization: "Bearer " + invalidToken }
            });
            assert.equal(rejected.response.status, 401);
        });

        await t.test("sign-in attempts are rate-limited with a retry hint", async () => {
            for (let attempt = 0; attempt < 7; attempt += 1) {
                const failed = await api(baseUrl, "/api/auth/login", {
                    method: "POST",
                    body: JSON.stringify({
                        email: "freshcart-ci@example.test",
                        password: "IncorrectPassword!2026"
                    })
                });
                assert.equal(failed.response.status, 401);
            }

            const limited = await api(baseUrl, "/api/auth/login", {
                method: "POST",
                body: JSON.stringify({
                    email: "freshcart-ci@example.test",
                    password: "FreshCartTest!2026"
                })
            });
            assert.equal(limited.response.status, 429);
            assert.ok(Number(limited.response.headers.get("retry-after")) > 0);
        });

        await t.test("customer sign-up UI provides confirmation and accessible password visibility controls", async () => {
            const response = await fetch(baseUrl + "/script.js");
            assert.equal(response.status, 200);
            const source = await response.text();
            assert.match(source, /name="passwordConfirm"/);
            assert.match(source, /data-password-target="fc-register-password"/);
            assert.match(source, /aria-pressed="false"/);
            assert.match(source, /The passwords do not match\./);
            assert.match(source, /autocomplete="new-password"/);
        });

        await t.test("customer address book supports validation, full CRUD, default switching, and account isolation", async () => {
            const headers = { Authorization: "Bearer " + token };
            const invalid = await api(baseUrl, "/api/customer/addresses", {
                method: "POST", headers,
                body: JSON.stringify({ recipient_name: "CI" })
            });
            assert.equal(invalid.response.status, 400);

            const first = await api(baseUrl, "/api/customer/addresses", {
                method: "POST", headers,
                body: JSON.stringify({
                    label: "Home", recipient_name: "FreshCart CI", phone: "9876543210",
                    pincode: "680001", line1: "123 Test Street", city: "Thrissur"
                })
            });
            assert.equal(first.response.status, 201);
            assert.equal(first.body.address.is_default, 1);
            const firstId = first.body.address.id;

            const second = await api(baseUrl, "/api/customer/addresses", {
                method: "POST", headers,
                body: JSON.stringify({
                    label: "Work", recipient_name: "FreshCart CI", phone: "9876543210",
                    pincode: "680002", line1: "45 Sample Road", city: "Thrissur"
                })
            });
            assert.equal(second.response.status, 201);
            assert.equal(second.body.address.is_default, 0);
            const secondId = second.body.address.id;

            const edited = await api(baseUrl, "/api/customer/addresses/" + firstId, {
                method: "PATCH", headers,
                body: JSON.stringify({ label: "Parents' Home", line1: "123 Updated Test Street" })
            });
            assert.equal(edited.response.status, 200);
            assert.equal(edited.body.address.label, "Parents' Home");
            assert.equal(edited.body.address.line1, "123 Updated Test Street");

            const switched = await api(baseUrl, "/api/customer/addresses/" + secondId + "/default", {
                method: "PATCH", headers
            });
            assert.equal(switched.response.status, 200);
            let list = await api(baseUrl, "/api/customer/addresses", { headers });
            assert.equal(list.response.status, 200);
            assert.equal(list.body.addresses.length, 2);
            assert.equal(list.body.addresses.filter(address => Number(address.is_default) === 1).length, 1);
            assert.equal(Number(list.body.addresses[0].id), Number(secondId));
            assert.equal(Number(list.body.addresses[0].is_default), 1);

            const otherHeaders = { Authorization: "Bearer " + otherCustomerToken };
            const privateList = await api(baseUrl, "/api/customer/addresses", { headers: otherHeaders });
            assert.equal(privateList.response.status, 200);
            assert.equal(privateList.body.addresses.length, 0);
            const forbiddenEdit = await api(baseUrl, "/api/customer/addresses/" + firstId, {
                method: "PATCH", headers: otherHeaders,
                body: JSON.stringify({ label: "Not mine" })
            });
            assert.equal(forbiddenEdit.response.status, 404);
            const forbiddenDelete = await api(baseUrl, "/api/customer/addresses/" + firstId, {
                method: "DELETE", headers: otherHeaders
            });
            assert.equal(forbiddenDelete.response.status, 404);

            const deleted = await api(baseUrl, "/api/customer/addresses/" + firstId, {
                method: "DELETE", headers
            });
            assert.equal(deleted.response.status, 200);
            list = await api(baseUrl, "/api/customer/addresses", { headers });
            assert.equal(list.body.addresses.length, 1);
            assert.equal(Number(list.body.addresses[0].id), Number(secondId));
            assert.equal(Number(list.body.addresses[0].is_default), 1);

            const deleteDefault = await api(baseUrl, "/api/customer/addresses/" + secondId, {
                method: "DELETE", headers
            });
            assert.equal(deleteDefault.response.status, 200);
            list = await api(baseUrl, "/api/customer/addresses", { headers });
            assert.equal(list.body.addresses.length, 0);
        });

        await t.test("orders require authentication and valid delivery details", async () => {
            const payload = {
                items: [{ id: 1, quantity: 2 }],
                deliveryAddress: {
                    name: "FreshCart CI",
                    phone: "9876543210",
                    pincode: "680001",
                    line1: "123 Test Street",
                    city: "Thrissur"
                }
            };

            const unauthorized = await api(baseUrl, "/api/orders", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            assert.equal(unauthorized.response.status, 401);

            const invalidAddress = await api(baseUrl, "/api/orders", {
                method: "POST",
                headers: { Authorization: "Bearer " + token },
                body: JSON.stringify({ items: payload.items, deliveryAddress: {} })
            });
            assert.equal(invalidAddress.response.status, 400);
        });

        await t.test("valid order records the server-calculated total and reduces stock", async () => {
            const headers = { Authorization: "Bearer " + token };
            const before = await api(baseUrl, "/api/products");
            const product = before.body.products.find(item => item.id === 1);
            assert.ok(product);
            const quantity = 2;

            const placed = await api(baseUrl, "/api/orders", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    items: [{ id: product.id, quantity }],
                    deliveryAddress: {
                        name: "FreshCart CI",
                        phone: "9876543210",
                        pincode: "680001",
                        line1: "123 Test Street",
                        city: "Thrissur"
                    }
                })
            });

            assert.equal(placed.response.status, 201);
            assert.equal(placed.body.order.total, product.price * quantity);
            assert.equal(placed.body.order.status, "placed");

            const after = await api(baseUrl, "/api/products");
            const updatedProduct = after.body.products.find(item => item.id === product.id);
            assert.equal(updatedProduct.stock, product.stock - quantity);

            const history = await api(baseUrl, "/api/orders", { headers });
            assert.equal(history.response.status, 200);
            assert.equal(history.body.orders.length, 1);
            assert.equal(history.body.orders[0].total, product.price * quantity);
        });

        await t.test("concurrent checkouts cannot oversell the same stock", async () => {
            const headers = { Authorization: "Bearer " + token };
            const before = await api(baseUrl, "/api/products");
            const product = before.body.products.find(item => item.id === 1);
            assert.ok(product.stock >= 70);

            const makeOrder = () => api(baseUrl, "/api/orders", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    items: [{ id: product.id, quantity: 70 }],
                    deliveryAddress: {
                        name: "FreshCart CI",
                        phone: "9876543210",
                        pincode: "680001",
                        line1: "123 Test Street",
                        city: "Thrissur"
                    }
                })
            });

            const results = await Promise.all([makeOrder(), makeOrder()]);
            assert.deepEqual(
                results.map(result => result.response.status).sort(),
                [201, 400]
            );

            const after = await api(baseUrl, "/api/products");
            const updated = after.body.products.find(item => item.id === product.id);
            assert.equal(updated.stock, product.stock - 70);
        });

        await t.test("insufficient stock rejects an order without partial writes", async () => {
            const headers = { Authorization: "Bearer " + token };
            const beforeProducts = await api(baseUrl, "/api/products");
            const product = beforeProducts.body.products.find(item => item.id === 1);
            const beforeOrders = await api(baseUrl, "/api/orders", { headers });

            const rejected = await api(baseUrl, "/api/orders", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    items: [{ id: product.id, quantity: product.stock + 1 }],
                    deliveryAddress: {
                        name: "FreshCart CI",
                        phone: "9876543210",
                        pincode: "680001",
                        line1: "123 Test Street",
                        city: "Thrissur"
                    }
                })
            });
            assert.equal(rejected.response.status, 400);
            assert.match(rejected.body.error, /insufficient stock/i);

            const afterProducts = await api(baseUrl, "/api/products");
            const afterProduct = afterProducts.body.products.find(item => item.id === product.id);
            assert.equal(afterProduct.stock, product.stock);

            const afterOrders = await api(baseUrl, "/api/orders", { headers });
            assert.equal(afterOrders.body.orders.length, beforeOrders.body.orders.length);
        });

        await t.test("admin routes reject requests without the admin key", async () => {
            const { response } = await api(baseUrl, "/api/admin/products");
            assert.equal(response.status, 401);
        });

        await t.test("private server and database source files are not publicly served", async () => {
            const serverFile = await fetch(baseUrl + "/server.js");
            const databaseFile = await fetch(baseUrl + "/database.js");
            assert.equal(serverFile.status, 403);
            assert.equal(databaseFile.status, 403);
        });
    } finally {
        if (child.exitCode === null) {
            child.kill("SIGTERM");
            await Promise.race([
                once(child, "exit"),
                new Promise(resolve => setTimeout(resolve, 3000))
            ]);
        }

        fs.rmSync(isolatedRoot, { recursive: true, force: true });

        if (child.exitCode !== 0 && child.exitCode !== null) {
            assert.fail("FreshCart test server exited unexpectedly. " + serverOutput);
        }
    }
});
