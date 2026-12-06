const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

class FakeClassList {
    constructor() { this.values = new Set(); }
    add(value) { this.values.add(value); }
    remove(value) { this.values.delete(value); }
    contains(value) { return this.values.has(value); }
    toggle(value, force) {
        const shouldAdd = force === undefined ? !this.values.has(value) : Boolean(force);
        if (shouldAdd) this.values.add(value);
        else this.values.delete(value);
        return shouldAdd;
    }
}

function makeElement(attributes = {}) {
    const listeners = new Map();
    const values = new Map(Object.entries(attributes));
    return {
        listeners,
        attributes: values,
        classList: new FakeClassList(),
        setAttribute(name, value) { values.set(name, String(value)); },
        getAttribute(name) { return values.get(name) ?? null; },
        removeAttribute(name) { values.delete(name); },
        addEventListener(type, callback) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(callback);
        },
        dispatch(type, event = {}) {
            for (const callback of listeners.get(type) || []) callback(event);
        }
    };
}

test("mobile navigation opens, follows Shop, closes, and supports Escape/desktop resize", () => {
    const shopTarget = { id: "products", scrollCalls: [], scrollIntoView(options) { this.scrollCalls.push(options); } };
    const links = ["#home", "#categories", "#products", "#about"].map(href => makeElement({ href }));
    const nav = makeElement();
    nav.querySelectorAll = () => links;

    const actions = makeElement();
    const header = makeElement();
    header.querySelector = selector => selector === ".nav-actions" ? actions : null;
    header.insertBefore = element => { header.toggle = element; };

    const documentListeners = new Map();
    const document = {
        body: { classList: new FakeClassList(), dataset: {} },
        querySelector(selector) {
            if (selector === ".navbar") return header;
            if (selector === "#primary-navigation") return nav;
            if (selector === "#fc-mobile-menu-toggle") return null;
            return null;
        },
        createElement() { return makeElement(); },
        getElementById(id) { return id === "products" ? shopTarget : { id }; },
        addEventListener(type, callback) { documentListeners.set(type, callback); }
    };

    document.body.classList.add("fc-app-experience-v2");

    const windowListeners = new Map();
    const window = {
        innerWidth: 390,
        location: { hash: "" },
        matchMedia: () => ({ matches: false }),
        addEventListener(type, callback) { windowListeners.set(type, callback); },
        requestAnimationFrame(callback) { callback(); }
    };

    const source = fs.readFileSync(path.join(__dirname, "..", "professional-navigation-v1.js"), "utf8");
    vm.runInNewContext(source, {
        document, window, decodeURIComponent, IntersectionObserver: undefined,
        requestAnimationFrame(callback) { callback(); }
    });

    const toggle = header.toggle;
    assert.ok(toggle, "hamburger button is inserted");
    assert.equal(toggle.getAttribute("aria-expanded"), "false");

    toggle.dispatch("click");
    assert.equal(nav.classList.contains("is-open"), true, "hamburger opens the menu");
    assert.equal(toggle.getAttribute("aria-expanded"), "true");

    let prevented = false;
    const shopLink = links.find(link => link.getAttribute("href") === "#products");
    nav.dispatch("click", {
        target: { closest: selector => selector === 'a[href^="#"]' ? shopLink : null },
        preventDefault() { prevented = true; }
    });

    assert.equal(prevented, true, "Shop click takes the explicit navigation path");
    assert.equal(window.location.hash, "#products", "Shop updates the URL hash");
    assert.equal(document.body.dataset.fcAppScreen, "shop", "Shop switches the app to the Shop screen");
    assert.equal(shopTarget.scrollCalls.length, 1, "Shop scrolls to the products section");
    assert.equal(shopTarget.scrollCalls[0].block, "start");
    assert.equal(nav.classList.contains("is-open"), false, "menu closes after choosing Shop");
    assert.equal(toggle.getAttribute("aria-expanded"), "false");

    toggle.dispatch("click");
    documentListeners.get("keydown")({ key: "Escape" });
    assert.equal(nav.classList.contains("is-open"), false, "Escape closes the menu");

    toggle.dispatch("click");
    window.innerWidth = 900;
    windowListeners.get("resize")();
    assert.equal(nav.classList.contains("is-open"), false, "switching to desktop closes the mobile menu");
});
