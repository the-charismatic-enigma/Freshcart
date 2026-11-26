"use strict";

const { AsyncLocalStorage } = require("node:async_hooks");

function toPostgresParameters(sql, values) {
    let output = "";
    let index = 0;
    let quote = null;
    let escaped = false;

    for (let i = 0; i < sql.length; i += 1) {
        const char = sql[i];

        if (quote) {
            output += char;
            if (escaped) {
                escaped = false;
            } else if (char === "\\" && quote !== "'") {
                escaped = true;
            } else if (char === quote) {
                if (sql[i + 1] === quote) {
                    output += sql[i + 1];
                    i += 1;
                } else {
                    quote = null;
                }
            }
            continue;
        }

        if (char === "'" || char === '"' || char === "`") {
            quote = char;
            output += char;
            continue;
        }

        if (char === "?") {
            index += 1;
            output += "$" + index;
            continue;
        }

        output += char;
    }

    if (index !== values.length) {
        throw new Error("SQL parameter count does not match supplied values.");
    }

    return output;
}

function normalizeSql(sql) {
    if (!/^\\s*INSERT\\s+OR\\s+IGNORE\\s+INTO\\s+/i.test(sql)) {
        return sql;
    }

    const normalized = sql.replace(/^\\s*INSERT\\s+OR\\s+IGNORE\\s+INTO\\s+/i, "INSERT INTO ");
    return normalized.replace(/;?\\s*$/, " ON CONFLICT DO NOTHING");
}

function createPostgresDatabase({ pool, ownsPool = false }) {
    if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
        throw new TypeError("A PostgreSQL-compatible pool is required.");
    }

    const transactions = new AsyncLocalStorage();

    function currentClient() {
        return transactions.getStore() || pool;
    }

    async function query(sql, values = []) {
        const normalized = normalizeSql(sql);
        const statement = toPostgresParameters(normalized, values);
        return currentClient().query(statement, values);
    }

    function prepare(sql) {
        const normalized = normalizeSql(sql);
        return {
            async get(...values) {
                const result = await query(normalized, values);
                return result.rows[0];
            },
            async all(...values) {
                const result = await query(normalized, values);
                return result.rows;
            },
            async run(...values) {
                let statement = normalized;
                if (/^\s*INSERT\s+INTO\s+(?!app\.catalogue_migrations\b)/i.test(statement) &&
                    !/\bRETURNING\b/i.test(statement)) {
                    statement = statement.replace(/;?\s*$/, " RETURNING id");
                } else if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO\s+/i.test(sql) &&
                    !/\bRETURNING\b/i.test(statement)) {
                    statement = statement.replace(/;?\s*$/, " RETURNING id");
                }

                const result = await query(statement, values);
                return {
                    changes: result.rowCount || 0,
                    lastInsertRowid: result.rows[0]?.id
                };
            }
        };
    }

    async function exec(sql) {
        if (/^\s*(BEGIN|BEGIN\s+IMMEDIATE)\s*;?\s*$/i.test(sql)) {
            throw new Error("Use db.transaction(work) instead of manual transaction statements.");
        }
        if (/^\s*(COMMIT|ROLLBACK)\s*;?\s*$/i.test(sql)) {
            throw new Error("Transaction boundaries are managed by db.transaction(work).");
        }
        return query(sql);
    }

    async function transaction(work) {
        if (transactions.getStore()) {
            throw new Error("Nested database transactions are not supported.");
        }

        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            const result = await transactions.run(client, work);
            await client.query("COMMIT");
            return result;
        } catch (error) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                error.rollbackError = rollbackError;
            }
            throw error;
        } finally {
            client.release();
        }
    }

    return {
        dialect: "postgres",
        prepare,
        exec,
        transaction,
        async close() {
            if (ownsPool && typeof pool.end === "function") {
                await pool.end();
            }
        }
    };
}

module.exports = { createPostgresDatabase, toPostgresParameters };
