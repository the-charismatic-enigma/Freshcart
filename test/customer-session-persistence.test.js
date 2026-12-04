const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8").replace(/\r\n/g, "\n");

test("customer session is cleared only after an explicit 401 response", () => {
    const apiRequest = source.match(/async function apiRequest\([\s\S]*?\n    function acceptSession/);
    assert.ok(apiRequest, "customer API request helper exists");
    assert.match(apiRequest[0], /error\.status = response\.status/);

    const restore = source.match(/async function restoreSession\(\) \{[\s\S]*?\n    \}\n\n    \/\/ Retry a preserved session/);
    assert.ok(restore, "session restoration function exists");
    assert.match(restore[0], /if \(error\.status === 401\)\s*\{[\s\S]*?localStorage\.removeItem\(tokenKey\)/);
    assert.match(restore[0], /else\s*\{[\s\S]*?sessionRestoreFailed = true/);
    assert.doesNotMatch(restore[0].split("else")[1] || "", /localStorage\.removeItem\(tokenKey\)/);
});

test("saved sessions are retried when connectivity or page visibility returns", () => {
    assert.match(source, /window\.addEventListener\("online", restoreSession\)/);
    assert.match(source, /window\.addEventListener\("focus", restoreSession\)/);
    assert.match(source, /document\.addEventListener\("visibilitychange"/);
});

test("authentication errors carry their HTTP status for safe session handling", () => {
    assert.match(source, /error\.status = response\.status/);
    assert.match(source, /error\.status === 401/);
});
