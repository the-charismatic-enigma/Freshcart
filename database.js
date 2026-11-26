if (process.env.DATABASE_URL) {
    module.exports = require("./postgres-runtime");
} else {
    const fs = require("node:fs");
    const path = require("node:path");
    const { DatabaseSync } = require("node:sqlite");
    const { AsyncLocalStorage } = require("node:async_hooks");
    
    const DATA_DIR = process.env.FRESHCART_DATA_DIR || path.join(__dirname, "data");
    fs.mkdirSync(DATA_DIR, { recursive: true });
    
    const DB_PATH = path.join(DATA_DIR, "freshcart.sqlite");
    const db = new DatabaseSync(DB_PATH);
    
    db.exec(`
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;
        PRAGMA busy_timeout = 5000;
    
        CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            password_salt TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
    
        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            price INTEGER NOT NULL CHECK(price >= 0),
            unit TEXT NOT NULL,
            tag TEXT NOT NULL DEFAULT 'FRESH PICK',
            image TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            stock INTEGER NOT NULL DEFAULT 100 CHECK(stock >= 0),
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
    
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_number TEXT NOT NULL UNIQUE,
            customer_id INTEGER NOT NULL,
            total INTEGER NOT NULL CHECK(total >= 0),
            delivery_address TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'placed',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(customer_id) REFERENCES customers(id)
        );
    
        CREATE TABLE IF NOT EXISTS order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            product_id INTEGER NOT NULL,
            product_name TEXT NOT NULL,
            unit_price INTEGER NOT NULL,
            quantity INTEGER NOT NULL CHECK(quantity > 0),
            FOREIGN KEY(order_id) REFERENCES orders(id),
            FOREIGN KEY(product_id) REFERENCES products(id)
        );
    
        CREATE INDEX IF NOT EXISTS idx_orders_customer
            ON orders(customer_id);
    
        CREATE INDEX IF NOT EXISTS idx_order_items_order
            ON order_items(order_id);
    `);
    
    db.exec(`
        CREATE TABLE IF NOT EXISTS customer_addresses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL,
            label TEXT NOT NULL DEFAULT 'Home',
            recipient_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            pincode TEXT NOT NULL,
            line1 TEXT NOT NULL,
            city TEXT NOT NULL,
            is_default INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE
        );
    
        CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer
            ON customer_addresses(customer_id);
        CREATE TABLE IF NOT EXISTS catalogue_migrations (
            version TEXT PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
    `);
    const seedProducts = JSON.parse(
        fs.readFileSync(path.join(__dirname, "products.json"), "utf8")
    );
    
    const insertProduct = db.prepare(`
        INSERT OR IGNORE INTO products
        (id,name,category,price,unit,tag,image,description,stock,is_active)
        VALUES (?,?,?,?,?,?,?,?,?,?)
    `);
    
    const syncProductPresentation = db.prepare(`
        UPDATE products
        SET description = ?, image = ?
        WHERE id = ?
    `);
    
    const catalogueVersion = "task-04-catalogue-v1";
    const catalogueAlreadyApplied = db.prepare(
        "SELECT version FROM catalogue_migrations WHERE version = ?"
    ).get(catalogueVersion);
    
    if (!catalogueAlreadyApplied) {
        db.exec("BEGIN IMMEDIATE");
        try {
            for (const product of seedProducts) {
                insertProduct.run(
                    product.id, product.name, product.category, product.price,
                    product.unit, product.tag, product.image, product.description,
                    product.stock, product.is_active
                );
                // Preserve live price, stock, category, unit, tags and active state.
                syncProductPresentation.run(product.description, product.image, product.id);
            }
    
            db.prepare(
                "INSERT INTO catalogue_migrations (version) VALUES (?)"
            ).run(catalogueVersion);
    
            db.exec("COMMIT");
        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
    } else {
        // Continue to seed any missing catalogue rows without overwriting existing records.
        for (const product of seedProducts) {
            insertProduct.run(
                product.id, product.name, product.category, product.price,
                product.unit, product.tag, product.image, product.description,
                product.stock, product.is_active
            );
        }
    }
    
    const sqlite = db;
    const transactionContext = new AsyncLocalStorage();
    let lockTail = Promise.resolve();
    
    async function withDatabaseLock(work) {
        if (transactionContext.getStore()) return work();
    
        let release;
        const previous = lockTail;
        lockTail = new Promise(resolve => { release = resolve; });
        await previous;
        try {
            return await work();
        } finally {
            release();
        }
    }
    
    const asyncDb = {
        prepare(sql) {
            const statement = sqlite.prepare(sql);
            return {
                async get(...values) {
                    return withDatabaseLock(() => statement.get(...values));
                },
                async all(...values) {
                    return withDatabaseLock(() => statement.all(...values));
                },
                async run(...values) {
                    return withDatabaseLock(() => statement.run(...values));
                }
            };
        },
        async exec(sql) {
            return withDatabaseLock(() => sqlite.exec(sql));
        },
        async transaction(work) {
            return withDatabaseLock(async () => {
                sqlite.exec("BEGIN IMMEDIATE");
                try {
                    const result = await transactionContext.run(true, work);
                    sqlite.exec("COMMIT");
                    return result;
                } catch (error) {
                    sqlite.exec("ROLLBACK");
                    throw error;
                }
            });
        },
        close() {
            return sqlite.close();
        },
        dialect: "sqlite"
    };
    
    module.exports = { db: asyncDb, DB_PATH, dialect: "sqlite", ready: Promise.resolve() };
}
