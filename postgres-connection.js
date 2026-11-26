"use strict";

function buildPostgresPoolConfig(databaseUrl, ca) {
    if (typeof databaseUrl !== "string" || !databaseUrl.trim()) {
        throw new TypeError("A PostgreSQL connection URL is required.");
    }
    if (typeof ca !== "string" || !ca.includes("-----BEGIN CERTIFICATE-----")) {
        throw new TypeError("A trusted Supabase CA certificate is required.");
    }

    const url = new URL(databaseUrl);
    // node-postgres connection-string SSL parameters can override the explicit
    // TLS options below. Trust only the configured CA and keep verification on.
    for (const parameter of ["sslmode", "sslrootcert", "sslcert", "sslkey"]) {
        url.searchParams.delete(parameter);
    }

    return {
        connectionString: url.toString(),
        ssl: { ca, rejectUnauthorized: true },
        max: 5,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 30000,
        options: "-c search_path=app",
        application_name: "freshcart-web"
    };
}

module.exports = { buildPostgresPoolConfig };
