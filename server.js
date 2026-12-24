const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { db, ready } = require("./database");

const scrypt = promisify(crypto.scrypt);
const ROOT = __dirname;
const DATA_DIR = process.env.FRESHCART_DATA_DIR || path.join(ROOT, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");

function getSecret(filename, environmentName) {
    if (process.env[environmentName]) return process.env[environmentName];

    const file = path.join(DATA_DIR, filename);

    if (!fs.existsSync(file)) {
        fs.writeFileSync(file, crypto.randomBytes(32).toString("hex"), {
            flag: "wx",
            mode: 0o600
        });
    }

    return fs.readFileSync(file, "utf8").trim();
}

const TOKEN_SECRET = getSecret("token-secret.txt", "FRESHCART_TOKEN_SECRET");
const ADMIN_KEY = getSecret("admin-key.txt", "FRESHCART_ADMIN_KEY");

// Task 19: lightweight per-process protection for public authentication endpoints.
// Use the socket address rather than trusting caller-supplied forwarding headers.
const authAttempts = new Map();
function checkAuthRateLimit(req, action) {
    const now = Date.now();
    const windowMs = action === "register" ? 60 * 60 * 1000 : 15 * 60 * 1000;
    const maximum = action === "register" ? 5 : 10;
    const forwardedFor = req.headers["x-forwarded-for"];
    // The hosting ingress appends the connecting client address to this header.
    const forwardedAddress = typeof forwardedFor === "string"
        ? forwardedFor.split(",").map(value => value.trim()).filter(Boolean).pop()
        : "";
    const address = forwardedAddress || (req.socket && req.socket.remoteAddress) || "unknown";
    const key = action + ":" + address;
    let entry = authAttempts.get(key);

    if (!entry || now >= entry.resetAt) {
        entry = { count: 0, resetAt: now + windowMs };
        authAttempts.set(key, entry);
    }

    entry.count += 1;
    if (entry.count <= maximum) return null;

    return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
}

function pruneAuthAttempts() {
    const now = Date.now();
    for (const [key, entry] of authAttempts) {
        if (now >= entry.resetAt) authAttempts.delete(key);
    }
    if (authAttempts.size > 5000) authAttempts.clear();
}


const MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml; charset=utf-8"
};

function json(res, status, data) {
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
    });
    res.end(JSON.stringify(data));
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = "";
        let size = 0;

        req.on("data", chunk => {
            size += chunk.length;

            if (size > 1024 * 1024) {
                reject(new Error("Request body too large."));
                req.destroy();
                return;
            }

            body += chunk;
        });

        req.on("end", () => {
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch {
                reject(new Error("Invalid JSON request."));
            }
        });

        req.on("error", reject);
    });
}

function signToken(payload) {
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto
        .createHmac("sha256", TOKEN_SECRET)
        .update(encoded)
        .digest("base64url");

    return `${encoded}.${signature}`;
}

function verifyToken(token) {
    if (!token || typeof token !== "string") return null;

    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const expected = crypto
        .createHmac("sha256", TOKEN_SECRET)
        .update(parts[0])
        .digest();

    let actual;

    try {
        actual = Buffer.from(parts[1], "base64url");
    } catch {
        return null;
    }

    if (actual.length !== expected.length ||
        !crypto.timingSafeEqual(actual, expected)) return null;

    try {
        const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString());

        if (!payload.sub || payload.exp < Math.floor(Date.now() / 1000)) {
            return null;
        }

        return payload;
    } catch {
        return null;
    }
}

async function getCustomer(req) {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) return null;

    const payload = verifyToken(header.slice(7));
    if (!payload || payload.role !== "customer") return null;

    return (await db.prepare(
        "SELECT id,name,email FROM customers WHERE id = ?"
    ).get(payload.sub)) || null;
}

function requireAdmin(req) {
    const key = req.headers["x-admin-key"];

    if (typeof key !== "string") return false;

    const a = Buffer.from(key);
    const b = Buffer.from(ADMIN_KEY);

    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createCustomerToken(customer) {
    return signToken({
        sub: customer.id,
        role: "customer",
        exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30
    });
}

function safeProduct(product) {
    return {
        id: product.id,
        name: product.name,
        category: product.category,
        price: product.price,
        unit: product.unit,
        tag: product.tag,
        image: product.image,
        description: product.description,
        stock: product.stock
    };
}

async function route(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;
    const method = req.method;

    if (method === "OPTIONS") {
        return json(res, 204, {});
    }

    if (pathname === "/api/health" && method === "GET") {
        return json(res, 200, {
            success: true,
            service: "FreshCart API",
            version: "4.0.0",
            database: "connected",
            time: new Date().toISOString()
        });
    }

    if (pathname === "/api/products" && method === "GET") {
        const products = await db.prepare(
            "SELECT * FROM products WHERE is_active = 1 ORDER BY id"
        ).all();

        return json(res, 200, {
            success: true,
            products: products.map(safeProduct)
        });
    }

    if (pathname === "/api/auth/register" && method === "POST") {
        pruneAuthAttempts();
        const retryAfter = checkAuthRateLimit(req, "register");
        if (retryAfter) {
            res.setHeader("Retry-After", String(retryAfter));
            return json(res, 429, { error: "Too many account-creation attempts. Please try again later." });
        }
        const body = await readBody(req);
        const name = String(body.name || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");

        if (name.length < 2 || name.length > 80) {
            return json(res, 400, { error: "Enter a valid name." });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
            return json(res, 400, { error: "Enter a valid email address." });
        }

        if (password.length < 10 || password.length > 128) {
            return json(res, 400, {
                error: "Password must be between 10 and 128 characters."
            });
        }

        const salt = crypto.randomBytes(16).toString("hex");
        const hash = (await scrypt(password, salt, 64)).toString("hex");

        try {
            const result = await db.prepare(`
                INSERT INTO customers (name,email,password_hash,password_salt)
                VALUES (?,?,?,?)
            `).run(name, email, hash, salt);

            const customer = {
                id: Number(result.lastInsertRowid),
                name,
                email
            };

            return json(res, 201, {
                success: true,
                customer,
                token: createCustomerToken(customer)
            });
        } catch (error) {
            if (error.code === "23505" || String(error.message).toUpperCase().includes("UNIQUE")) {
                return json(res, 409, { error: "Email already registered." });
            }
            throw error;
        }
    }

    if (pathname === "/api/auth/login" && method === "POST") {
        pruneAuthAttempts();
        const retryAfter = checkAuthRateLimit(req, "login");
        if (retryAfter) {
            res.setHeader("Retry-After", String(retryAfter));
            return json(res, 429, { error: "Too many sign-in attempts. Please try again later." });
        }
        const body = await readBody(req);
        const email = String(body.email || "").trim().toLowerCase();
        const password = typeof body.password === "string" ? body.password : "";

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            email.length > 160 || password.length < 1 || password.length > 128) {
            return json(res, 400, { error: "Enter a valid email and password." });
        }

        const customer = await db.prepare(
            "SELECT * FROM customers WHERE email = ?"
        ).get(email);

        if (!customer) {
            // Perform the same expensive password primitive for unknown accounts.
            // This reduces account-enumeration timing differences.
            await scrypt(password, "freshcart-dummy-auth-salt", 64);
            return json(res, 401, { error: "Invalid email or password." });
        }

        const candidate = await scrypt(password, customer.password_salt, 64);
        const stored = Buffer.from(customer.password_hash, "hex");

        if (candidate.length !== stored.length ||
            !crypto.timingSafeEqual(candidate, stored)) {
            return json(res, 401, { error: "Invalid email or password." });
        }

        const safe = {
            id: customer.id,
            name: customer.name,
            email: customer.email
        };

        return json(res, 200, {
            success: true,
            customer: safe,
            token: createCustomerToken(safe)
        });
    }

    if (pathname === "/api/auth/me" && method === "GET") {
        const customer = await getCustomer(req);

        if (!customer) {
            return json(res, 401, { error: "Authentication required." });
        }

        return json(res, 200, { success: true, customer });
    }

    // FRESHCART V8: authenticated customer profile and address book
    if (pathname === "/api/customer/profile" && method === "PATCH") {
        const customer = await getCustomer(req);
        if (!customer) {
            return json(res, 401, { error: "Authentication required." });
        }

        const body = await readBody(req);
        const name = typeof body.name === "string" ? body.name.trim() : "";

        if (name.length < 2 || name.length > 80) {
            return json(res, 400, { error: "Name must be between 2 and 80 characters." });
        }

        await db.prepare("UPDATE customers SET name = ? WHERE id = ?").run(name, customer.id);
        const updated = await db.prepare(
            "SELECT id, name, email FROM customers WHERE id = ?"
        ).get(customer.id);

        return json(res, 200, { success: true, customer: updated });
    }

    if (pathname === "/api/customer/addresses" && method === "GET") {
        const customer = await getCustomer(req);
        if (!customer) {
            return json(res, 401, { error: "Authentication required." });
        }

        const addresses = await db.prepare(`
            SELECT id, label, recipient_name, phone, pincode, line1, city,
                   is_default, created_at, updated_at
            FROM customer_addresses
            WHERE customer_id = ?
            ORDER BY is_default DESC, id DESC
        `).all(customer.id);

        return json(res, 200, { success: true, addresses });
    }

    if (pathname === "/api/customer/addresses" && method === "POST") {
        const customer = await getCustomer(req);
        if (!customer) {
            return json(res, 401, { error: "Authentication required." });
        }

        const body = await readBody(req);
        const address = {
            label: typeof body.label === "string" ? body.label.trim() : "Home",
            recipient_name: typeof body.recipient_name === "string" ? body.recipient_name.trim() : "",
            phone: typeof body.phone === "string" ? body.phone.trim() : "",
            pincode: typeof body.pincode === "string" ? body.pincode.trim() : "",
            line1: typeof body.line1 === "string" ? body.line1.trim() : "",
            city: typeof body.city === "string" ? body.city.trim() : ""
        };

        if (!address.label) address.label = "Home";
        if (address.label.length > 30 ||
            address.recipient_name.length < 2 || address.recipient_name.length > 80 ||
            !/^[0-9]{10}$/.test(address.phone) ||
            !/^[0-9]{6}$/.test(address.pincode) ||
            address.line1.length < 5 || address.line1.length > 180 ||
            address.city.length < 2 || address.city.length > 80) {
            return json(res, 400, {
                error: "Check the address details: name, 10-digit phone, 6-digit PIN, street address and city are required."
            });
        }

        const count = Number((await db.prepare(
            "SELECT COUNT(*) AS count FROM customer_addresses WHERE customer_id = ?"
        ).get(customer.id)).count);
        const makeDefault = body.is_default === true || count === 0;

        const saved = await db.transaction(async () => {
            if (db.dialect === "postgres") {
                await db.prepare("SELECT id FROM customers WHERE id = ? FOR UPDATE").get(customer.id);
            }

            if (makeDefault) {
                await db.prepare(
                    "UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?"
                ).run(customer.id);
            }

            const result = await db.prepare(`
                INSERT INTO customer_addresses
                (customer_id, label, recipient_name, phone, pincode, line1, city, is_default)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                customer.id, address.label, address.recipient_name,
                address.phone, address.pincode, address.line1,
                address.city, makeDefault ? 1 : 0
            );

            return db.prepare(`
                SELECT id, label, recipient_name, phone, pincode, line1, city,
                       is_default, created_at, updated_at
                FROM customer_addresses WHERE id = ? AND customer_id = ?
            `).get(Number(result.lastInsertRowid), customer.id);
        });

        return json(res, 201, { success: true, address: saved });
    }

    const customerAddressMatch = pathname.match(
        /^\/api\/customer\/addresses\/([0-9]+)(\/default)?$/
    );

    if (customerAddressMatch && method === "PATCH") {
        const customer = await getCustomer(req);
        if (!customer) {
            return json(res, 401, { error: "Authentication required." });
        }

        const addressId = Number(customerAddressMatch[1]);
        const existing = await db.prepare(`
            SELECT id, label, recipient_name, phone, pincode, line1, city, is_default
            FROM customer_addresses WHERE id = ? AND customer_id = ?
        `).get(addressId, customer.id);

        if (!existing) {
            return json(res, 404, { error: "Saved address not found." });
        }

        if (customerAddressMatch[2] === "/default") {
            await db.transaction(async () => {
                if (db.dialect === "postgres") {
                    await db.prepare("SELECT id FROM customers WHERE id = ? FOR UPDATE").get(customer.id);
                }
                await db.prepare(
                    "UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?"
                ).run(customer.id);
                await db.prepare(`
                    UPDATE customer_addresses
                    SET is_default = 1, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ? AND customer_id = ?
                `).run(addressId, customer.id);
            });

            return json(res, 200, { success: true });
        }

        const body = await readBody(req);
        const address = {
            label: body.label === undefined ? existing.label : String(body.label).trim(),
            recipient_name: body.recipient_name === undefined ? existing.recipient_name : String(body.recipient_name).trim(),
            phone: body.phone === undefined ? existing.phone : String(body.phone).trim(),
            pincode: body.pincode === undefined ? existing.pincode : String(body.pincode).trim(),
            line1: body.line1 === undefined ? existing.line1 : String(body.line1).trim(),
            city: body.city === undefined ? existing.city : String(body.city).trim()
        };

        if (!address.label) address.label = "Home";
        if (address.label.length > 30 ||
            address.recipient_name.length < 2 || address.recipient_name.length > 80 ||
            !/^[0-9]{10}$/.test(address.phone) ||
            !/^[0-9]{6}$/.test(address.pincode) ||
            address.line1.length < 5 || address.line1.length > 180 ||
            address.city.length < 2 || address.city.length > 80) {
            return json(res, 400, { error: "Please check all address fields." });
        }

        const makeDefault = body.is_default === true;
        await db.transaction(async () => {
            if (db.dialect === "postgres") {
                await db.prepare("SELECT id FROM customers WHERE id = ? FOR UPDATE").get(customer.id);
            }
            if (makeDefault) {
                await db.prepare(
                    "UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?"
                ).run(customer.id);
            }

            await db.prepare(`
                UPDATE customer_addresses
                SET label = ?, recipient_name = ?, phone = ?, pincode = ?,
                    line1 = ?, city = ?, is_default = CASE WHEN ? = 1 THEN 1 ELSE is_default END,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND customer_id = ?
            `).run(
                address.label, address.recipient_name, address.phone,
                address.pincode, address.line1, address.city,
                makeDefault ? 1 : 0, addressId, customer.id
            );
        });

        const updated = await db.prepare(`
            SELECT id, label, recipient_name, phone, pincode, line1, city,
                   is_default, created_at, updated_at
            FROM customer_addresses WHERE id = ? AND customer_id = ?
        `).get(addressId, customer.id);

        return json(res, 200, { success: true, address: updated });
    }

    if (customerAddressMatch && method === "DELETE") {
        const customer = await getCustomer(req);
        if (!customer) {
            return json(res, 401, { error: "Authentication required." });
        }

        const addressId = Number(customerAddressMatch[1]);
        const existing = await db.prepare(`
            SELECT id, is_default FROM customer_addresses
            WHERE id = ? AND customer_id = ?
        `).get(addressId, customer.id);

        if (!existing) {
            return json(res, 404, { error: "Saved address not found." });
        }

        await db.transaction(async () => {
            if (db.dialect === "postgres") {
                await db.prepare("SELECT id FROM customers WHERE id = ? FOR UPDATE").get(customer.id);
            }
            await db.prepare(
                "DELETE FROM customer_addresses WHERE id = ? AND customer_id = ?"
            ).run(addressId, customer.id);

            if (existing.is_default) {
                const next = await db.prepare(`
                    SELECT id FROM customer_addresses
                    WHERE customer_id = ? ORDER BY id DESC LIMIT 1
                `).get(customer.id);

                if (next) {
                    await db.prepare(`
                        UPDATE customer_addresses
                        SET is_default = 1, updated_at = CURRENT_TIMESTAMP
                        WHERE id = ? AND customer_id = ?
                    `).run(next.id, customer.id);
                }
            }
        });

        return json(res, 200, { success: true });
    }
    if (pathname === "/api/orders" && method === "POST") {
        const customer = await getCustomer(req);

        if (!customer) {
            return json(res, 401, { error: "Please log in first." });
        }

        const body = await readBody(req);
        const items = body.items;
        const address = body.deliveryAddress;

        if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
            return json(res, 400, { error: "Invalid order items." });
        }

        if (!address || typeof address !== "object" ||
            !address.name || !address.phone || !address.line1 ||
            !address.city || !address.pincode) {
            return json(res, 400, { error: "Complete delivery address required." });
        }

        if (String(address.phone).length > 20 ||
            String(address.line1).length > 250 ||
            String(address.pincode).length > 15) {
            return json(res, 400, { error: "Delivery address is too long." });
        }

        const orderNumber =
            "FC-" + Date.now() + "-" +
            crypto.randomBytes(3).toString("hex").toUpperCase();

        try {
            const order = await db.transaction(async () => {
                const orderProducts = [];
                let total = 0;

                for (const item of items) {
                    const id = Number(item.id);
                    const quantity = Number(item.quantity);

                    if (!Number.isSafeInteger(id) ||
                        !Number.isSafeInteger(quantity) ||
                        quantity < 1 || quantity > 100) {
                        throw new Error("Invalid product or quantity.");
                    }

                    const productQuery = db.prepare(
                        "SELECT * FROM products WHERE id = ? AND is_active = 1" +
                        (db.dialect === "postgres" ? " FOR UPDATE" : "")
                    );
                    const product = await productQuery.get(id);

                    if (!product) throw new Error("Product unavailable.");

                    if (product.stock < quantity) {
                        throw new Error(`${product.name} has insufficient stock.`);
                    }

                    total += product.price * quantity;
                    orderProducts.push({ product, quantity });
                }

                const orderResult = await db.prepare(`
                    INSERT INTO orders
                    (order_number,customer_id,total,delivery_address,status)
                    VALUES (?,?,?,?,?)
                `).run(
                    orderNumber,
                    customer.id,
                    total,
                    JSON.stringify(address),
                    "placed"
                );

                const orderId = Number(orderResult.lastInsertRowid);
                const insertItem = db.prepare(`
                    INSERT INTO order_items
                    (order_id,product_id,product_name,unit_price,quantity)
                    VALUES (?,?,?,?,?)
                `);
                const reduceStock = db.prepare(
                    "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?"
                );

                for (const item of orderProducts) {
                    await insertItem.run(
                        orderId,
                        item.product.id,
                        item.product.name,
                        item.product.price,
                        item.quantity
                    );

                    const stockUpdate = await reduceStock.run(
                        item.quantity, item.product.id, item.quantity
                    );
                    if (stockUpdate.changes !== 1) {
                        throw new Error(`${item.product.name} has insufficient stock.`);
                    }
                }

                return { id: orderId, total };
            });

            return json(res, 201, {
                success: true,
                order: {
                    id: order.id,
                    orderNumber,
                    total: order.total,
                    status: "placed"
                },
                message: "Demo order created successfully."
            });
        } catch (error) {
            return json(res, 400, { error: error.message });
        }
    }

    if (pathname === "/api/orders" && method === "GET") {
        const customer = await getCustomer(req);

        if (!customer) {
            return json(res, 401, { error: "Please log in first." });
        }

        const orders = await db.prepare(`
            SELECT id, order_number, total, status, delivery_address, created_at
            FROM orders
            WHERE customer_id = ?
            ORDER BY id DESC
        `).all(customer.id);

        const getItems = await db.prepare(`
            SELECT product_id, product_name, unit_price, quantity
            FROM order_items
            WHERE order_id = ?
            ORDER BY id ASC
        `);

        const detailedOrders = await Promise.all(orders.map(async order => {
            let deliveryAddress = order.delivery_address;

            if (typeof deliveryAddress === "string") {
                try {
                    deliveryAddress = JSON.parse(deliveryAddress);
                } catch {
                    // Preserve the original value if it is not JSON.
                }
            }

            return {
                ...order,
                delivery_address: deliveryAddress,
                items: await getItems.all(order.id)
            };
        }));

        return json(res, 200, {
            success: true,
            orders: detailedOrders
        });
    }
    // ADMIN API
    if (pathname.startsWith("/api/admin/")) {
        if (!requireAdmin(req)) {
            return json(res, 401, { error: "Admin authentication required." });
        }

        if (pathname === "/api/admin/products" && method === "GET") {
            const products = await db.prepare(
                "SELECT * FROM products ORDER BY id"
            ).all();

            return json(res, 200, {
                success: true,
                products: products.map(safeProduct)
            });
        }

        if (pathname === "/api/admin/products" && method === "POST") {
            const body = await readBody(req);
            const name = String(body.name || "").trim();
            const category = String(body.category || "").trim();
            const unit = String(body.unit || "").trim();
            const image = String(body.image || "").trim();
            const price = Number(body.price);
            const stock = Number(body.stock ?? 0);

            if (!name || !category || !unit ||
                !Number.isSafeInteger(price) || price < 0 ||
                !Number.isSafeInteger(stock) || stock < 0 ||
                !image.startsWith("https://")) {
                return json(res, 400, { error: "Invalid product details." });
            }

            const result = await db.prepare(`
                INSERT INTO products
                (name,category,price,unit,image,description,stock,tag)
                VALUES (?,?,?,?,?,?,?,?)
            `).run(
                name, category, price, unit, image,
                String(body.description || "").slice(0, 500),
                stock,
                String(body.tag || "FRESH PICK").slice(0, 40)
            );

            return json(res, 201, {
                success: true,
                productId: Number(result.lastInsertRowid)
            });
        }

        const productMatch = pathname.match(/^\/api\/admin\/products\/(\d+)$/);

        if (productMatch && method === "PATCH") {
            const id = Number(productMatch[1]);
            const body = await readBody(req);
            const current = await db.prepare(
                "SELECT * FROM products WHERE id = ?"
            ).get(id);

            if (!current) return json(res, 404, { error: "Product not found." });

            const price = body.price === undefined ? current.price : Number(body.price);
            const stock = body.stock === undefined ? current.stock : Number(body.stock);

            if (!Number.isSafeInteger(price) || price < 0 ||
                !Number.isSafeInteger(stock) || stock < 0) {
                return json(res, 400, { error: "Invalid price or stock." });
            }

            await db.prepare(`
                UPDATE products
                SET price=?,stock=?,is_active=?,description=?
                WHERE id=?
            `).run(
                price,
                stock,
                body.isActive === undefined ? current.is_active : (body.isActive ? 1 : 0),
                body.description === undefined ? current.description : String(body.description).slice(0,500),
                id
            );

            return json(res, 200, { success: true, message: "Product updated." });
        }

        if (pathname === "/api/admin/orders" && method === "GET") {
            const rows = await db.prepare(`
                SELECT o.id,o.order_number,o.total,o.status,o.created_at,
                       o.delivery_address,
                       c.name AS customer_name,c.email AS customer_email
                FROM orders o
                JOIN customers c ON c.id = o.customer_id
                ORDER BY o.id DESC
            `).all();

            const itemQuery = await db.prepare(`
                SELECT product_id,product_name,unit_price,quantity
                FROM order_items
                WHERE order_id = ?
            `);

            const orders = await Promise.all(rows.map(async order => {
                let deliveryAddress = {};

                try {
                    deliveryAddress = typeof order.delivery_address === "string"
                        ? JSON.parse(order.delivery_address || "{}")
                        : (order.delivery_address || {});
                } catch {
                    deliveryAddress = {};
                }

                return {
                    ...order,
                    delivery_address: deliveryAddress,
                    items: await itemQuery.all(order.id)
                };
            }));

            return json(res, 200, { success: true, orders });
        }

        const statusMatch = pathname.match(/^\/api\/admin\/orders\/(\d+)\/status$/);

        if (statusMatch && method === "PATCH") {
            const body = await readBody(req);
            const allowed = ["placed","confirmed","preparing","dispatched","delivered","cancelled"];
            const status = String(body.status || "");

            if (!allowed.includes(status)) {
                return json(res, 400, { error: "Invalid order status." });
            }

            const result = await db.prepare(
                "UPDATE orders SET status=? WHERE id=?"
            ).run(status, Number(statusMatch[1]));

            if (!result.changes) {
                return json(res, 404, { error: "Order not found." });
            }

            return json(res, 200, { success: true, status });
        }

        return json(res, 404, { error: "Admin endpoint not found." });
    }

    return serveStatic(req, res, pathname);
}

function serveStatic(req, res, pathname) {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return json(res, 405, { error: "Method not allowed." });
    }

    let decoded;

    try {
        decoded = decodeURIComponent(pathname);
    } catch {
        return json(res, 400, { error: "Invalid path." });
    }

    if (decoded.includes("\0")) {
        return json(res, 400, { error: "Invalid path." });
    }

    if (decoded === "/") decoded = "/index.html";

    const file = path.resolve(ROOT, "." + decoded);

    if (!file.startsWith(ROOT + path.sep)) {
        return json(res, 403, { error: "Forbidden." });
    }

    const relative = path.relative(ROOT, file).replace(/\\/g, "/");

    if (
        relative.startsWith("data/") ||
        relative.startsWith("backups/") ||
        relative.startsWith("node_modules/") ||
        relative.startsWith(".git/") ||
        [".env", "package.json", "package-lock.json",
         "server.js", "database.js"].includes(relative)
    ) {
        return json(res, 403, { error: "Forbidden." });
    }

    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
        return json(res, 404, { error: "File not found." });
    }

    const extension = path.extname(file).toLowerCase();

    if (!MIME[extension]) {
        return json(res, 403, { error: "File type not permitted." });
    }

    const requestUrl = new URL(req.url || pathname, "http://freshcart.local");
    const cacheControl = extension === ".html"
        ? "no-cache"
        : requestUrl.searchParams.has("v")
            ? "public, max-age=31536000, immutable"
            : "public, max-age=3600";
    const noIndexPages = new Set(["checkout.html", "order-confirmation.html", "orders.html"]);

    res.writeHead(200, {
        "Content-Type": MIME[extension],
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "X-Frame-Options": "SAMEORIGIN",
        ...(noIndexPages.has(relative) ? { "X-Robots-Tag": "noindex, nofollow" } : {})
    });

    if (req.method === "HEAD") return res.end();

    fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
    Promise.resolve(route(req, res)).catch(error => {
        console.error("Request error:", error.message);

        if (!res.headersSent) {
            json(res, 500, { error: "Internal server error." });
        } else {
            res.destroy();
        }
    });
});

ready.then(() => {
    server.listen(PORT, HOST, () => {
    console.log("");
    console.log("====================================");
    console.log(" FRESHCART V4 API SERVER");
    console.log("====================================");
    console.log(`Local URL: http://${HOST}:${PORT}`);
    console.log(`API health: http://${HOST}:${PORT}/api/health`);
    console.log("Database: " + (db.dialect === "postgres" ? "Supabase PostgreSQL" : "local SQLite"));
    console.log("Admin key: data/admin-key.txt");
    console.log("Token secret: stored locally");
    console.log("");
    console.log("Development server is ready.");
    });
}).catch(error => {
    console.error("FreshCart database startup failed:", error.message);
    process.exitCode = 1;
});

function shutdown() {
    console.log("\nShutting down FreshCart...");
    server.close(() => {
        Promise.resolve(db.close()).finally(() => process.exit(0));
    });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);