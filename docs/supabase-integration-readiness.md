# Supabase PostgreSQL integration status

Status: deployed to Render and connected to the dedicated FreshCart Supabase project.

## Live deployment

- Render service: `freshcart-web`
- Public URL: https://freshcart-web-xth9.onrender.com
- Live commit: `e12ef6735b8ac2a5c9c4581731cace4665402567`
- Render deploy: `dep-dc43rfa8ghsc73fa3330`
- Startup log confirms: `FreshCart PostgreSQL connected; catalogue seed verified.`
- The server reports its active backend as Supabase PostgreSQL and reaches its ready state.

## Implemented

- `postgres-database.js` provides an asynchronous PostgreSQL adapter with positional parameter conversion, normalized `get/all/run` results, identity retrieval through `RETURNING id`, SQLite-style `INSERT OR IGNORE` translation, and transaction-scoped client handling through `AsyncLocalStorage`.
- `postgres-connection.js` removes URL SSL parameters that can override explicit driver TLS configuration and pins the Supabase root CA with certificate verification enabled.
- `certs/prod-ca-2021.crt` contains the public Supabase Root 2021 CA certificate. Its SHA-256 fingerprint is checked by an automated test.
- `database.js` keeps the existing local SQLite implementation when `DATABASE_URL` is absent. Its async wrapper serializes database access and transactions so request concurrency cannot interleave statements inside a SQLite transaction.
- `postgres-runtime.js` verifies the private `app` schema, seeds the 51-product catalogue idempotently, preserves operational product fields after the one-time presentation sync, and advances the product identity sequence.
- The HTTP server waits for database initialization before accepting requests and closes the database pool during shutdown.
- Customer authentication, profile, address-book, checkout, order-history, and admin query paths await database operations.
- Address mutations use managed transactions. PostgreSQL address changes lock the owning customer row to serialize default-address changes.
- Checkout locks PostgreSQL product rows, performs guarded stock decrements, and rolls back the order and line items if stock is no longer available.
- Order history normalizes SQLite JSON text and PostgreSQL JSONB objects to the same API response shape.
- Duplicate customer emails map PostgreSQL unique-violation errors to HTTP 409.

## Verification completed

- Latest GitHub Actions run: **36 tests passed, 0 failed**.
- Coverage includes SQLite API regression, customer authentication, address operations, order placement and rollback, concurrent checkout stock protection, schema-contract assertions, PostgreSQL adapter unit tests, and Supabase TLS configuration tests.
- Render build completed and the new deployment is live.
- Render startup logs confirm a successful PostgreSQL connection and catalogue seed.
- A read-only Supabase verification query confirmed: 51 products, 7 categories, catalogue migration marker applied, 0 customers, and 0 orders.
- All six tables in private schema `app` have RLS enabled.

## Remaining verification and operations

- A direct HTTP health/API smoke probe could not be completed from this session. The live deployment and startup were confirmed through Render; the catalogue was confirmed through a read-only Supabase query. Recheck the public site and exercise registration, addresses, checkout, order history, and admin routes in a browser before relying on those flows.
- Render logs show the token secret and admin key are still using local-file fallback. On a free ephemeral filesystem, those values may change after a restart or redeploy. Set stable `FRESHCART_TOKEN_SECRET` and `FRESHCART_ADMIN_KEY` environment variables in Render before depending on long-lived customer sessions or admin access.
- No local SQLite database, customer accounts, addresses, or order history were copied. PostgreSQL startup seeded only the 51-product catalogue. Any owner-data migration requires separate review.
- The repository's checked-in lockfile predates the new `pg` dependency; CI refreshes it before `npm ci`, and Render's `npm install` successfully installed the dependency. Commit a generated lockfile in a future maintenance pass so local `npm ci` is reproducible.

## Safety boundaries

- Do not expose `DATABASE_URL`, database passwords, or admin credentials in browser code or logs.
- Keep the local SQLite database intact for local development and recovery.
- Do not migrate owner-controlled customer/order data without a separately reviewed plan.
