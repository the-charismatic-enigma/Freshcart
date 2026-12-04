const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "script.js"), "utf8").replace(/\r\n/g, "\n");
const helperMatch = source.match(/function fcRefreshCategoryButtons\(\) \{[\s\S]*?\n\}/);

assert.ok(helperMatch, "category refresh helper must exist");

function runRefresh({ products, activeCategory = "All" }) {
    const buttons = [];
    const container = {
        replaceChildren() {
            buttons.length = 0;
        },
        appendChild(button) {
            buttons.push(button);
        }
    };

    const context = {
        products,
        activeCategory,
        fcCategoryGroups: {
            "Fresh Fruits": ["Berries", "Citrus"],
            "Vegetables": ["Vegetables"],
            "Healthy Greens": ["Healthy Greens", "Greens"]
        },
        document: {
            getElementById(id) {
                return id === "fc-categories" ? container : null;
            },
            createElement(tag) {
                assert.equal(tag, "button");
                return {
                    dataset: {},
                    className: "",
                    textContent: "",
                    type: "",
                    setAttribute(name, value) {
                        this[name] = value;
                    }
                };
            }
        }
    };

    vm.runInNewContext(
        `${helperMatch[0]}; fcRefreshCategoryButtons();`,
        context
    );

    return { buttons, activeCategory: context.activeCategory };
}

test("renders collection groups and categories from the live catalogue", () => {
    const result = runRefresh({
        products: [{ category: "Apples" }, { category: "Seasonal Fruits" }]
    });
    const labels = result.buttons.map(button => button.textContent);

    assert.ok(labels.includes("All"));
    assert.ok(labels.includes("Fresh Fruits"));
    assert.ok(labels.includes("Vegetables"));
    assert.ok(labels.includes("Healthy Greens"));
    assert.ok(labels.includes("Apples"));
    assert.ok(labels.includes("Seasonal Fruits"));
});

test("removes duplicate category labels", () => {
    const result = runRefresh({
        products: [{ category: "Apples" }, { category: "Apples" }]
    });
    const labels = result.buttons.map(button => button.textContent);

    assert.equal(labels.filter(label => label === "Apples").length, 1);
});

test("preserves a selected category that still exists", () => {
    const result = runRefresh({
        products: [{ category: "Apples" }],
        activeCategory: "Apples"
    });
    const selected = result.buttons.find(button => button.textContent === "Apples");

    assert.equal(result.activeCategory, "Apples");
    assert.match(selected.className, /\bactive\b/);
});

test("resets to All when the selected category no longer exists", () => {
    const result = runRefresh({
        products: [{ category: "Apples" }],
        activeCategory: "Discontinued"
    });
    const selected = result.buttons.filter(button => /\bactive\b/.test(button.className));

    assert.equal(result.activeCategory, "All");
    assert.equal(selected.length, 1);
    assert.equal(selected[0].textContent, "All");
});

test("uses textContent for category labels instead of HTML rendering", () => {
    const unsafeLabel = "<img src=x onerror=alert(1)>";
    const result = runRefresh({ products: [{ category: unsafeLabel }] });
    const button = result.buttons.find(item => item.dataset.category === unsafeLabel);

    assert.ok(button);
    assert.equal(button.textContent, unsafeLabel);
});

test("toolbar creation and live catalogue loading both refresh categories", () => {
    const toolbarIndex = source.indexOf("function installToolbar()");
    const toolbarRefreshIndex = source.indexOf("fcRefreshCategoryButtons();", toolbarIndex);
    const liveAssignmentIndex = source.indexOf("products = liveProducts;");
    const liveRefreshIndex = source.indexOf("fcRefreshCategoryButtons();", liveAssignmentIndex);

    assert.ok(toolbarIndex >= 0);
    assert.ok(toolbarRefreshIndex > toolbarIndex);
    assert.ok(liveAssignmentIndex >= 0);
    assert.ok(liveRefreshIndex > liveAssignmentIndex);
});
