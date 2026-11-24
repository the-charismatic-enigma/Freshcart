"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");

test("Task 04 catalogue migration preserves live operational fields and is one-time", t => {
    const projectRoot = path.resolve(__dirname, "..");
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "freshcart-migration-"));
    const dbPath = path.join(dataDir, "freshcart.sqlite");
    const db = new DatabaseSync(dbPath);

    try {
        db.exec(`
            CREATE TABLE products (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                price INTEGER NOT NULL,
                unit TEXT NOT NULL,
                tag TEXT NOT NULL,
                image TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                stock INTEGER NOT NULL DEFAULT 100,
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
        `);

        db.prepare(`
            INSERT INTO products
            (id,name,category,price,unit,tag,image,description,stock,is_active)
            VALUES (1,?,?,?,?,?,?,?,?,?)
        `).run(
            "Existing Strawberry", "Legacy Category", 777, "custom unit",
            "OWNER TAG", "https://example.test/old.jpg", "Old description",
            23, 0
        );

        db.prepare(`
            INSERT INTO products
            (id,name,category,price,unit,tag,image,description,stock,is_active)
            VALUES (999,?,?,?,?,?,?,?,?,?)
        `).run(
            "Owner Custom Product", "Custom", 321, "box", "CUSTOM",
            "https://example.test/custom.jpg", "Owner-authored description",
            8, 1
        );
    } finally {
        db.close();
    }

    const runMigration = () => spawnSync(
        process.execPath,
        ["-e", 'require("./database.js")'],
        {
            cwd: projectRoot,
            encoding: "utf8",
            env: { ...process.env, FRESHCART_DATA_DIR: dataDir }
        }
    );

    try {
        const firstRun = runMigration();
        assert.equal(firstRun.status, 0, firstRun.stderr || firstRun.stdout);

        const migrated = new DatabaseSync(dbPath);
        try {
            const existing = migrated.prepare("SELECT * FROM products WHERE id = 1").get();
            const canonical = JSON.parse(
                fs.readFileSync(path.join(projectRoot, "products.json"), "utf8")
            ).find(product => product.id === 1);

            assert.equal(existing.price, 777);
            assert.equal(existing.stock, 23);
            assert.equal(existing.category, "Legacy Category");
            assert.equal(existing.unit, "custom unit");
            assert.equal(existing.tag, "OWNER TAG");
            assert.equal(existing.is_active, 0);
            assert.equal(existing.image, canonical.image);
            assert.equal(existing.description, canonical.description);

            const custom = migrated.prepare("SELECT * FROM products WHERE id = 999").get();
            assert.equal(custom.name, "Owner Custom Product");
            assert.equal(custom.price, 321);
            assert.equal(custom.stock, 8);
            assert.equal(custom.description, "Owner-authored description");

            assert.equal(
                migrated.prepare("SELECT COUNT(*) AS count FROM products").get().count,
                52
            );
            assert.equal(
                migrated.prepare("SELECT COUNT(*) AS count FROM catalogue_migrations WHERE version = ?")
                    .get("task-04-catalogue-v1").count,
                1
            );

            migrated.prepare(
                "UPDATE products SET image = ?, description = ? WHERE id = 1"
            ).run("https://example.test/manual.jpg", "Later owner edit");
        } finally {
            migrated.close();
        }

        const secondRun = runMigration();
        assert.equal(secondRun.status, 0, secondRun.stderr || secondRun.stdout);

        const verified = new DatabaseSync(dbPath);
        try {
            const existing = verified.prepare(
                "SELECT image, description, price, stock FROM products WHERE id = 1"
            ).get();
            assert.equal(existing.image, "https://example.test/manual.jpg");
            assert.equal(existing.description, "Later owner edit");
            assert.equal(existing.price, 777);
            assert.equal(existing.stock, 23);
        } finally {
            verified.close();
        }
    } finally {
        fs.rmSync(dataDir, { recursive: true, force: true });
    }
});
