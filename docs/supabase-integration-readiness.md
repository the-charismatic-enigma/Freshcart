# Supabase PostgreSQL integration readiness

Status: preparation only. The production server still uses local SQLite. Do not merge or deploy this branch as a persistence fix.

## Confirmed repository architecture

- `server.js` imports a synchronous `DatabaseSync` instance from `database.js`.
- The API makes synchronous `.get()`, `.all()`, and `.run()` calls at 58 database-related call sites, including customer authentication, profile/address operations, checkout, stock changes, order history, and admin endpoints.
- Address changes and order placement use explicit `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` blocks. These must become real PostgreSQL transactions on one checked-out connection; issuing transaction statements through a pool's generic query method is not safe.
- `package.json` currently has no PostgreSQL client dependency, and `package-lock.json` contains no dependencies. CI currently runs `npm test` without `npm ci`.

## Confirmed Supabase schema contract

- Application tables are in the private `app` schema, not `public`.
- The server connection must set `search_path` to `app` (or qualify every table with `app.`).
- `app.orders.delivery_address` is `jsonb`, whereas SQLite currently stores serialized JSON text. Reads must normalize both representations to the same API response shape.
- PostgreSQL identity columns return generated IDs through `INSERT ... RETURNING id`; SQLite's `lastInsertRowid` is not available.
- PostgreSQL reports affected-row counts differently from SQLite's `changes` result, so the adapter must normalize this contract.
- The schema enables RLS and intentionally grants no table access to `anon` or `authenticated`. The server must connect with its trusted database role and must never expose database credentials to browser code.

## Required implementation sequence

1. Introduce a PostgreSQL adapter with parameter binding, normalized `get/all/run` results, explicit transaction-scoped connection handling, and clean shutdown. Keep SQLite as the default local-development backend until migration is verified.
2. Refactor every API database call to await the adapter, including the customer-token lookup. Do not mix synchronous SQLite assumptions with asynchronous PostgreSQL calls.
3. Add PostgreSQL schema compatibility checks and a safe, repeatable catalogue seed that preserves operational product fields. Do not migrate the user's local SQLite data automatically.
4. Add isolated integration tests for registration/login, address transactions, checkout/stock atomicity, order history JSON, and admin updates against a disposable PostgreSQL database.
5. Update CI to install locked dependencies and run both SQLite regression tests and PostgreSQL adapter tests.
6. Verify Render's `DATABASE_URL` is present without printing it, deploy only after the branch passes all tests, and verify health plus read/write round trips before calling persistence complete.

## Safety boundaries

- The live Render service and local SQLite database must remain untouched during implementation and testing.
- Never log or return `DATABASE_URL`, passwords, or other credentials.
- Do not merge PR #8 or deploy until the async refactor, tests, and a rollback plan are complete.
- The existing Supabase tables are empty; no customer, order, or catalogue data has been migrated.
