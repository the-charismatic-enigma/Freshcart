const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const migrationDir = path.join(__dirname, "..", "supabase", "migrations");
const schema = fs.readFileSync(
    path.join(migrationDir, "20261124150227_freshcart_app_schema_v1.sql"),
    "utf8"
);
const indexMigration = fs.readFileSync(
    path.join(migrationDir, "20261124150234_freshcart_order_items_product_index.sql"),
    "utf8"
);

function tableDefinition(name) {
    const match = schema.match(
        new RegExp("CREATE TABLE app\\." + name + " \\(([\\s\\S]*?)\\n\\);", "i")
    );
    assert.ok(match, "Missing app." + name + " table");
    return match[1];
}

function hasColumn(definition, column) {
    return new RegExp("^\\s*" + column + "\\s+", "im").test(definition);
}

test("Supabase schema matches the FreshCart server data contract", async t => {
    const expected = {
        customers: ["id", "name", "email", "password_hash", "password_salt", "created_at"],
        products: ["id", "name", "category", "price", "unit", "tag", "image", "description", "stock", "is_active"],
        orders: ["id", "order_number", "customer_id", "total", "delivery_address", "status", "created_at"],
        order_items: ["id", "order_id", "product_id", "product_name", "unit_price", "quantity"],
        customer_addresses: ["id", "customer_id", "label", "recipient_name", "phone", "pincode", "line1", "city", "is_default", "created_at", "updated_at"],
        catalogue_migrations: ["version", "applied_at"]
    };

    for (const [table, columns] of Object.entries(expected)) {
        await t.test("app." + table + " contains every required column", () => {
            const definition = tableDefinition(table);
            for (const column of columns) {
                assert.ok(hasColumn(definition, column), "app." + table + " is missing " + column);
            }
        });
    }
});

test("Supabase schema stays private and protected by row-level security", () => {
    assert.match(schema, /CREATE SCHEMA IF NOT EXISTS app/i);
    assert.match(schema, /REVOKE ALL ON SCHEMA app FROM PUBLIC/i);
    assert.match(schema, /REVOKE ALL ON SCHEMA app FROM anon, authenticated/i);

    for (const table of [
        "customers",
        "products",
        "orders",
        "order_items",
        "customer_addresses",
        "catalogue_migrations"
    ]) {
        assert.match(
            schema,
            new RegExp("ALTER TABLE app\\." + table + " ENABLE ROW LEVEL SECURITY", "i")
        );
    }

    assert.match(schema, /REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, anon, authenticated/i);
    assert.match(schema, /REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM PUBLIC, anon, authenticated/i);
});

test("case-insensitive customer email uniqueness is enforced", () => {
    assert.ok(schema.includes("CREATE UNIQUE INDEX customers_email_lower_uq ON app.customers (lower(email))"));
});

test("order-item product index migration is safe to re-run", () => {
    assert.match(indexMigration, /CREATE INDEX IF NOT EXISTS idx_order_items_product/i);
});

test("Supabase schema preserves relational constraints and lookup indexes", () => {
    assert.ok(schema.includes("customer_id integer NOT NULL REFERENCES app.customers(id)"));
    assert.ok(schema.includes("order_id integer NOT NULL REFERENCES app.orders(id) ON DELETE CASCADE"));
    assert.ok(schema.includes("product_id integer NOT NULL REFERENCES app.products(id)"));
    assert.ok(schema.includes("CREATE INDEX idx_orders_customer ON app.orders(customer_id)"));
    assert.ok(schema.includes("CREATE INDEX idx_order_items_order ON app.order_items(order_id)"));
    assert.ok(schema.includes("CREATE INDEX idx_customer_addresses_customer ON app.customer_addresses(customer_id)"));
    assert.ok(schema.includes("CHECK (price >= 0)"));
    assert.ok(schema.includes("CHECK (stock >= 0)"));
    assert.ok(schema.includes("CHECK (quantity > 0)"));
});
