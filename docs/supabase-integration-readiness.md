# Supabase PostgreSQL integration readiness

Status: asynchronous PostgreSQL runtime implemented in the integration branch; awaiting live Render connectivity verification before merge/deployment.

## Implemented

- `postgres-database.js` provides an asynchronous PostgreSQL adapter with positional parameter conversion, normalized `get/all/run` results, identity retrieval through `RETURNING id`, SQLite-style `INSERT OR IGNORE` translation, and transaction-scoped client handling through `AsyncLocalStorage`.
- `database.js` keeps the existing local SQLite implementation when `DATABASE_URL` is absent. Its async wrapper serializes database access and transactions so request concurrency cannot interleave statements inside a SQLite transaction.
- `postgres-runtime.js` uses the trusted server-side `pg` client, connects to the private `app` schema, verifies the configured search path, seeds the 51-product catalogue idempotently, preserves operational product fields after the one-time catalogue presentation migration, and advances the product identity sequence.
- The HTTP server waits for database initialization before accepting requests and closes the database pool during shutdown.
- Customer authentication, profile, address-book, checkout, order-history, and admin query paths now await database operations.
- Address mutations use managed transactions. PostgreSQL address changes lock the owning customer row to serialize default-address changes.
- Checkout locks PostgreSQL product rows, performs guarded stock decrements, and rolls back the order and line items if stock is no longer available.
- Order history normalizes SQLite JSON text and PostgreSQL JSONB objects to the same API shape.
- Duplicate customer emails map PostgreSQL unique-violation errors to HTTP 409.
- CI refreshes the lockfile for the declared PostgreSQL runtime dependency before running `npm ci`.

## Verification completed

- GitHub Actions on the integration branch: 34 tests passed, 0 failed.
- Tests include the existing isolated SQLite API regression suite, customer authentication, addresses, checkout atomicity, concurrent checkout stock protection, schema-contract assertions, and fake-pool PostgreSQL adapter tests for parameter binding, inserts, transactions, rollback, and release.
- Supabase project `FreshCart` is `ACTIVE_HEALTHY`; the six expected tables exist in private schema `app`, all have RLS enabled, and all currently contain zero rows.
- The app uses the shared pooler Session mode connection URI already saved in Render. Supabase recommends session mode for persistent IPv4-only backends; the pool is capped at five client connections and SSL is required with certificate validation.

## Still required before merge/deploy

1. Verify the Render service can connect with the saved `DATABASE_URL`, initializes the catalogue, and passes health, customer registration/login, order creation, stock, and admin read/write smoke checks.
2. Confirm Render has stable `FRESHCART_TOKEN_SECRET` and `FRESHCART_ADMIN_KEY` environment values. The current fallback creates local files, which are not guaranteed to survive a free-service restart.
3. Decide whether any owner-controlled customer/order data from an existing database needs a separately reviewed migration. No local SQLite data is automatically uploaded.
4. Commit a generated dependency lockfile containing `pg`; the current CI step generates the matching lockfile during the run because the repository's checked-in lockfile predates this dependency.

## Data and safety boundaries

- PostgreSQL startup seeds only the 51-product catalogue. Customer, address, order, and order-item tables remain empty until new activity is created.
- The local SQLite database is not read, copied, or modified by PostgreSQL startup.
- No browser code receives the database URL or a database credential.
- Keep PR #9 open until live Render connectivity and the end-to-end smoke checks pass. If the deployment fails, restore the previous Render deployment before further changes.
