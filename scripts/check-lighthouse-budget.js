"use strict";

const fs = require("node:fs");

const reportPath = process.argv[2] || "artifacts/freshcart-mobile.json";
if (!fs.existsSync(reportPath)) {
    throw new Error("Lighthouse JSON report not found: " + reportPath);
}

const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const score = id => Math.round((report.categories[id]?.score ?? 0) * 100);
const metric = id => report.audits[id]?.numericValue;
const results = {
    performance: score("performance"),
    accessibility: score("accessibility"),
    bestPractices: score("best-practices"),
    seo: score("seo"),
    lcpMs: metric("largest-contentful-paint"),
    tbtMs: metric("total-blocking-time"),
    cls: metric("cumulative-layout-shift")
};

const checks = [
    ["Performance score", results.performance >= 45, ">= 45", results.performance],
    ["Accessibility score", results.accessibility >= 95, ">= 95", results.accessibility],
    ["Best Practices score", results.bestPractices >= 95, ">= 95", results.bestPractices],
    ["SEO score", results.seo >= 95, ">= 95", results.seo],
    ["Largest Contentful Paint", Number.isFinite(results.lcpMs) && results.lcpMs <= 6000, "<= 6000 ms", results.lcpMs],
    ["Total Blocking Time", Number.isFinite(results.tbtMs) && results.tbtMs <= 2500, "<= 2500 ms", results.tbtMs],
    ["Cumulative Layout Shift", Number.isFinite(results.cls) && results.cls <= 0.1, "<= 0.1", results.cls]
];

const diagnosticIds = [
    "mainthread-work-breakdown",
    "long-tasks",
    "dom-size",
    "bootup-time",
    "render-blocking-resources",
    "uses-responsive-images",
    "uses-optimized-images",
    "uses-long-cache-ttl",
    "unused-javascript",
    "largest-contentful-paint-element",
    "lcp-discovery-insight",
    "third-party-summary"
];

function clean(value) {
    return String(value ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
}

function diagnosticRows() {
    return diagnosticIds.flatMap(id => {
        const audit = report.audits[id];
        if (!audit) return [];
        const detailItems = audit.details?.items || [];
        const examples = detailItems.slice(0, 4).map(item => {
            const label = item.groupLabel || item.url || item.node?.snippet ||
                item.entity || item.label || item.source || "";
            const numbers = ["duration", "total", "scripting", "scriptParseCompile", "wastedMs", "wastedBytes", "nodeCount"]
                .filter(key => Number.isFinite(item[key]))
                .map(key => key + "=" + Math.round(item[key]));
            return [clean(label), numbers.join(", ")].filter(Boolean).join(" (") +
                (numbers.length ? ")" : "");
        }).filter(Boolean);
        return [{
            id,
            result: audit.displayValue || (audit.score === null ? "informative" : "score " + audit.score),
            examples: examples.join("; ")
        }];
    });
}

console.log("FreshCart automated mobile Lighthouse results");
console.log(JSON.stringify(results, null, 2));
console.log("Diagnostic audits");
for (const row of diagnosticRows()) {
    console.log(row.id + ": " + row.result + (row.examples ? " — " + row.examples : ""));
}

for (const [name, passed, target, actual] of checks) {
    console.log((passed ? "PASS" : "FAIL") + " " + name + ": " + actual + " (target " + target + ")");
}

const failures = checks.filter(([, passed]) => !passed);
const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
    const lines = [
        "## FreshCart mobile Lighthouse",
        "",
        "| Metric | Result | Gate |",
        "|---|---:|---:|",
        "| Performance | " + results.performance + " | >= 45 |",
        "| Accessibility | " + results.accessibility + " | >= 95 |",
        "| Best Practices | " + results.bestPractices + " | >= 95 |",
        "| SEO | " + results.seo + " | >= 95 |",
        "| LCP | " + Math.round(results.lcpMs) + " ms | <= 6000 ms |",
        "| TBT | " + Math.round(results.tbtMs) + " ms | <= 2500 ms |",
        "| CLS | " + results.cls + " | <= 0.1 |",
        "",
        "### Performance diagnostics",
        "",
        "| Audit | Finding | Representative items |",
        "|---|---|---|",
        ...diagnosticRows().map(row =>
            "| " + row.id + " | " + clean(row.result) + " | " + clean(row.examples) + " |"
        ),
        "",
        failures.length ? "**Result: budget failed.**" : "**Result: all automated gates passed.**"
    ];
    fs.appendFileSync(summaryPath, lines.join("\n") + "\n");
}

if (failures.length) {
    console.error(failures.length + " Lighthouse budget check(s) failed.");
    process.exitCode = 1;
} else {
    console.log("All Lighthouse budget checks passed.");
}
