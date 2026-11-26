"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");
const { createPostgresDatabase } = require("./postgres-database");

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for the PostgreSQL runtime.");
}

const connectionUrl = new URL(process.env.DATABASE_URL);
// node-postgres lets URL SSL parameters override its explicit SSL options.
// Remove them so the pinned Supabase CA is always used for verification.
for (const parameter of ["sslmode", "sslrootcert", "sslcert", "sslkey"]) {
    connectionUrl.searchParams.delete(parameter);
}
const supabaseRootCa = fs.readFileSync(
    path.join(__dirname, "certs", "prod-ca-2021.crt"),
    "utf8"
);

const pool = new Pool({
    connectionString: connectionUrl.toString(),
    ssl: { ca: supabaseRootCa, rejectUnauthorized: true },
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    options: "-c search_path=app",
    application_name: "freshcart-web"
});

pool.on("error", () => {
    console.error("FreshCart PostgreSQL pool reported an idle connection error.");
});

const db = createPostgresDatabase({ pool, ownsPool: true });
const DB_PATH = null;
const seedProducts = JSON.parse(
    fs.readFileSync(path.join(__dirname, "products.json"), "utf8")
);

async function initializePostgres() {
    const schema = await db.prepare("SELECT current_schema() AS schema").get();
    if (schema?.schema !== "app") {
        throw new Error("FreshCart PostgreSQL search_path is not set to the private app schema.");
    }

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
    await db.transaction(async () => {
        const alreadyApplied = await db.prepare(
            "SELECT version FROM catalogue_migrations WHERE version = ?"
        ).get(catalogueVersion);

        for (const product of seedProducts) {
            await insertProduct.run(
                product.id, product.name, product.category, product.price,
                product.unit, product.tag, product.image, product.description,
                product.stock, product.is_active
            );

            if (!alreadyApplied) {
                // One-time presentation sync only; owner-controlled operational fields remain untouched.
                await syncProductPresentation.run(
                    product.description, product.image, product.id
                );
            }
        }

        if (!alreadyApplied) {
            await db.prepare(
                "INSERT INTO catalogue_migrations (version) VALUES (?)"
            ).run(catalogueVersion);
        }

        await db.prepare(`
            SELECT setval(
                pg_get_serial_sequence('products', 'id'),
                GREATEST(COALESCE((SELECT MAX(id) FROM products), 1), 1),
                true
            )
        `).get();
    });

    console.log("FreshCart PostgreSQL connected; catalogue seed verified.");
}

const ready = initializePostgres();

module.exports = { db, DB_PATH, dialect: "postgres", ready };
