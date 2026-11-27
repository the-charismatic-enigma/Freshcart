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

console.log("FreshCart automated mobile Lighthouse results");
console.log(JSON.stringify(results, null, 2));

const checks = [
    ["Performance score", results.performance >= 45, ">= 45", results.performance],
    ["Accessibility score", results.accessibility >= 95, ">= 95", results.accessibility],
    ["Best Practices score", results.bestPractices >= 95, ">= 95", results.bestPractices],
    ["SEO score", results.seo >= 95, ">= 95", results.seo],
    ["Largest Contentful Paint", Number.isFinite(results.lcpMs) && results.lcpMs <= 6000, "<= 6000 ms", results.lcpMs],
    ["Total Blocking Time", Number.isFinite(results.tbtMs) && results.tbtMs <= 2500, "<= 2500 ms", results.tbtMs],
    ["Cumulative Layout Shift", Number.isFinite(results.cls) && results.cls <= 0.1, "<= 0.1", results.cls]
];

const failures = checks.filter(([, passed]) => !passed);
for (const [name, passed, target, actual] of checks) {
    console.log((passed ? "PASS" : "FAIL") + " " + name + ": " + actual + " (target " + target + ")");
}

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
