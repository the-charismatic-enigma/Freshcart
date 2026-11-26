-- Safe if the index was already created by the initial schema migration.
CREATE INDEX IF NOT EXISTS idx_order_items_product ON app.order_items(product_id);
