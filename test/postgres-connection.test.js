const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { X509Certificate } = require("node:crypto");
const { test } = require("node:test");
const { buildPostgresPoolConfig } = require("../postgres-connection");

test("PostgreSQL pool config pins Supabase CA and requires certificate verification", () => {
    const ca = fs.readFileSync(
        path.join(__dirname, "..", "certs", "prod-ca-2021.crt"),
        "utf8"
    );
    const certificate = new X509Certificate(ca);
    const fingerprint = certificate.fingerprint256.replace(/:/g, "").toLowerCase();

    assert.match(certificate.subject, /CN=Supabase Root 2021 CA/);
    assert.equal(
        fingerprint,
        "807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa"
    );

    const config = buildPostgresPoolConfig(
        "postgresql://postgres.project:password@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require&application_name=external",
        ca
    );

    const parsed = new URL(config.connectionString);
    assert.equal(parsed.hostname, "aws-0-ap-south-1.pooler.supabase.com");
    assert.equal(parsed.port, "5432");
    assert.equal(parsed.searchParams.has("sslmode"), false);
    assert.equal(parsed.searchParams.get("application_name"), "external");
    assert.equal(config.ssl.ca, ca);
    assert.equal(config.ssl.rejectUnauthorized, true);
    assert.equal(config.max, 5);
    assert.equal(config.options, "-c search_path=app");
});

test("PostgreSQL pool config rejects missing URL or untrusted CA input", () => {
    assert.throws(() => buildPostgresPoolConfig("", "certificate"), /connection URL/i);
    assert.throws(
        () => buildPostgresPoolConfig("postgres://localhost/postgres", ""),
        /CA certificate/i
    );
});
