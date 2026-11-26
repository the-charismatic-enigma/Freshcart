const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createPostgresDatabase, toPostgresParameters } = require("../postgres-database");

test("SQL placeholders become PostgreSQL parameters without changing quoted question marks", () => {
    assert.equal(
        toPostgresParameters("SELECT * FROM products WHERE id = ? AND note = '?' AND name = ?", [7, "pear"]),
        "SELECT * FROM products WHERE id = $1 AND note = '?' AND name = $2"
    );
    assert.throws(
        () => toPostgresParameters("SELECT ?", []),
        /parameter count does not match/i
    );
});

test("PostgreSQL adapter maps row queries and insert metadata", async () => {
    const calls = [];
    const pool = {
        async query(sql, values) {
            calls.push({ target: "pool", sql, values });
            if (/INSERT INTO customers/i.test(sql)) {
                return { rows: [{ id: 42 }], rowCount: 1 };
            }
            return { rows: [{ id: 42, name: "Test" }], rowCount: 1 };
        },
        async connect() {
            throw new Error("Unexpected transaction connection.");
        }
    };
    const db = createPostgresDatabase({ pool });

    const customer = await db.prepare("SELECT id,name FROM customers WHERE id = ?").get(42);
    assert.deepEqual(customer, { id: 42, name: "Test" });

    const inserted = await db.prepare(
        "INSERT INTO customers (name,email) VALUES (?,?)"
    ).run("Test", "test@example.test");
    assert.equal(inserted.lastInsertRowid, 42);
    assert.equal(inserted.changes, 1);
    assert.equal(calls[0].sql, "SELECT id,name FROM customers WHERE id = $1");
    assert.equal(calls[1].sql, "INSERT INTO customers (name,email) VALUES ($1,$2) RETURNING id");
});

test("SQLite insert-ignore statements become idempotent PostgreSQL inserts", async () => {
    let captured;
    const pool = {
        async query(sql) {
            captured = sql;
            return { rows: [], rowCount: 0 };
        },
        async connect() {
            throw new Error("Unexpected transaction connection.");
        }
    };
    const db = createPostgresDatabase({ pool });

    const result = await db.prepare(
        "INSERT OR IGNORE INTO products (id,name) VALUES (?,?)"
    ).run(1, "Apple");

    assert.equal(result.changes, 0);
    assert.match(captured, /INSERT INTO products/);
    assert.match(captured, /ON CONFLICT DO NOTHING RETURNING id$/);
});

test("transaction queries stay on one client and commit once", async () => {
    const poolCalls = [];
    const clientCalls = [];
    const client = {
        async query(sql, values) {
            clientCalls.push({ sql, values });
            if (/INSERT INTO customers/i.test(sql)) {
                return { rows: [{ id: 9 }], rowCount: 1 };
            }
            return { rows: [], rowCount: 0 };
        },
        release() {
            clientCalls.push({ sql: "RELEASE" });
        }
    };
    const pool = {
        async query(sql) {
            poolCalls.push(sql);
            return { rows: [], rowCount: 0 };
        },
        async connect() {
            return client;
        }
    };
    const db = createPostgresDatabase({ pool });

    await db.transaction(async () => {
        await db.prepare("INSERT INTO customers (name) VALUES (?)").run("A");
        await db.prepare("UPDATE customers SET name = ? WHERE id = ?").run("B", 9);
    });

    assert.deepEqual(poolCalls, []);
    assert.equal(clientCalls[0].sql, "BEGIN");
    assert.match(clientCalls[1].sql, /RETURNING id$/);
    assert.equal(clientCalls[2].sql, "UPDATE customers SET name = $1 WHERE id = $2");
    assert.equal(clientCalls[3].sql, "COMMIT");
    assert.equal(clientCalls[4].sql, "RELEASE");
});

test("failed transaction rolls back and releases its connection", async () => {
    const statements = [];
    const client = {
        async query(sql) {
            statements.push(sql);
            return { rows: [], rowCount: 0 };
        },
        release() {
            statements.push("RELEASE");
        }
    };
    const pool = {
        async query() {
            throw new Error("Queries must use the transaction client.");
        },
        async connect() {
            return client;
        }
    };
    const db = createPostgresDatabase({ pool });

    await assert.rejects(
        db.transaction(async () => {
            await db.prepare("UPDATE products SET stock = ? WHERE id = ?").run(4, 1);
            throw new Error("abort");
        }),
        /abort/
    );
    assert.deepEqual(statements, [
        "BEGIN",
        "UPDATE products SET stock = $1 WHERE id = $2",
        "ROLLBACK",
        "RELEASE"
    ]);
});

test("catalogue migration inserts do not request a nonexistent identity column", async () => {
    let captured;
    const pool = {
        async query(sql) {
            captured = sql;
            return { rows: [], rowCount: 1 };
        },
        async connect() {
            throw new Error("Unexpected transaction connection.");
        }
    };
    const db = createPostgresDatabase({ pool });

    await db.prepare(
        "INSERT INTO catalogue_migrations (version) VALUES (?)"
    ).run("catalogue-v1");

    assert.equal(
        captured,
        "INSERT INTO catalogue_migrations (version) VALUES ($1)"
    );
});
