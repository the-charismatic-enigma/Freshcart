"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "service-worker.js"), "utf8");

function loadFetchHandler(fetchImpl, cacheMatch) {
  const listeners = {};
  const calls = [];
  const caches = {
    open: async () => ({
      put: async () => { calls.push("cache.put"); }
    }),
    match: async (...args) => {
      calls.push("cache.match");
      return cacheMatch ? cacheMatch(...args) : null;
    },
    keys: async () => []
  };
  const self = {
    location: { origin: "https://freshcart.test" },
    addEventListener: (name, handler) => { listeners[name] = handler; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} }
  };

  vm.runInNewContext(source, {
    self,
    caches,
    fetch: async request => {
      calls.push("fetch");
      return fetchImpl(request);
    },
    URL,
    Response: { error: () => ({ kind: "network-error" }) }
  });

  return { handler: listeners.fetch, calls };
}

function runFetch(handler, request) {
  let responsePromise;
  handler({
    request,
    respondWith(promise) { responsePromise = promise; }
  });
  assert.ok(responsePromise, "the service worker should handle app assets");
  return responsePromise;
}

test("service worker advances the shell cache version", () => {
  assert.match(source, /CACHE_NAME\s*=\s*["']freshcart-app-shell-v3["']/);
});

test("app JavaScript and CSS use the network before any cached response", async () => {
  const networkResponse = {
    kind: "network",
    ok: true,
    clone() { return { kind: "cached-network-copy" }; }
  };
  const { handler, calls } = loadFetchHandler(async () => networkResponse);
  const response = await runFetch(handler, {
    method: "GET",
    url: "https://freshcart.test/app.js?v=latest",
    mode: "no-cors",
    destination: "script"
  });

  assert.equal(response, networkResponse);
  assert.equal(calls[0], "fetch", "network must be checked before cache lookup");
  assert.ok(calls.includes("cache.put"), "successful current assets should refresh the offline cache");
  assert.equal(calls.includes("cache.match"), false, "cached assets must not override a successful network response");
});

test("cached app assets are used only when the network is unavailable", async () => {
  const offlineCopy = { kind: "offline-copy" };
  const { handler, calls } = loadFetchHandler(
    async () => { throw new Error("offline"); },
    async () => offlineCopy
  );
  const response = await runFetch(handler, {
    method: "GET",
    url: "https://freshcart.test/app.css?v=latest",
    mode: "no-cors",
    destination: "style"
  });

  assert.equal(response, offlineCopy);
  assert.deepEqual(calls, ["fetch", "cache.match"]);
});
