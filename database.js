const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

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
`);
const seedProducts = [
    [1,"Fresh Strawberries","Berries",180,"250g","BESTSELLER","https://images.unsplash.com/photo-1464965911861-746a04b4bca6?w=600&q=80","Sweet, juicy strawberries.",100],
    [2,"Sweet Oranges","Citrus",90,"1 kg","FRESH PICK","https://images.unsplash.com/photo-1547514701-42782101795e?w=600&q=80","Bright and refreshing oranges.",100],
    [3,"Fresh Avocados","Exotic",140,"2 pcs","POPULAR","https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?w=600&q=80","Creamy fresh avocados.",100],
    [4,"Green Apples","Apples",160,"1 kg","FRESH PICK","https://images.unsplash.com/photo-1568702846914-96b305d2aaeb?w=600&q=80","Crisp green apples.",100],
    [5,"Fresh Mangoes","Tropical",120,"1 kg","SEASONAL","https://images.unsplash.com/photo-1553279768-865429fa0078?w=600&q=80","Delicious tropical mangoes.",100],
    [6,"Red Grapes","Berries",130,"500g","POPULAR","https://images.unsplash.com/photo-1537640538966-79f369143f8f?w=600&q=80","Fresh red grapes.",100],
    [7,"Fresh Bananas","Tropical",60,"1 dozen","EVERYDAY","https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=600&q=80","Everyday fresh bananas.",100],
    [8,"Fresh Pineapple","Tropical",85,"1 pc","FRESH PICK","https://images.unsplash.com/photo-1550258987-190a2d41a8ba?w=600&q=80","Fresh tropical pineapple.",100]
];

const insertProduct = db.prepare(`
    INSERT OR IGNORE INTO products
    (id,name,category,price,unit,tag,image,description,stock)
    VALUES (?,?,?,?,?,?,?,?,?)
`);

for (const product of seedProducts) {
    insertProduct.run(...product);
}

module.exports = { db, DB_PATH };