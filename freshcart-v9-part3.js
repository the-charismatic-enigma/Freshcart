/* FreshCart V9 Part 3 - Freshness Clock + Fresh Plan
   Additive, client-side only. Reads the bag and product list; never writes to the bag,
   the server or the database. Source is ASCII-only on purpose (escapes used for symbols). */
(function () {
  "use strict";

  /* Typical shelf life at home, in days. First keyword match wins (order matters:
     "pineapple" must stay above "apple"). Edit freely; this is general guidance. */
  var SHELF = [
    { k: "strawberr", d: 3, tip: "Keep unwashed in the fridge. Rinse just before eating." },
    { k: "banana", d: 4, tip: "Keep on the counter, away from other fruit." },
    { k: "mango", d: 5, tip: "Ripen on the counter, then move to the fridge." },
    { k: "papaya", d: 4, tip: "Ripen on the counter. Fridge once ripe." },
    { k: "pineapple", d: 5, tip: "Whole on the counter for a day or two, then fridge. Once cut, eat within 2 days." },
    { k: "grape", d: 6, tip: "Keep unwashed in the fridge." },
    { k: "watermelon", d: 5, tip: "Whole on the counter. Once cut, keep in the fridge." },
    { k: "orange", d: 10, tip: "Counter or fridge. Fridge keeps them longer." },
    { k: "apple", d: 14, tip: "Keep in the fridge crisper." },
    { k: "pomegranate", d: 14, tip: "Keep in a cool place or the fridge." }
  ];
  var DEFAULT_DAYS = 3;
  var DEFAULT_TIP = "Store cool and dry, and eat soon for best freshness.";
  var PEOPLE_KEY = "freshcartFreshPlanPeople";
  var MAX_DAYS_SHOWN = 14;

  function toArray(l) { return Array.prototype.slice.call(l); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- data helpers ---------- */
  function productList() {
    try { if (typeof products !== "undefined" && Array.isArray(products)) return products; } catch (e) {}
    return [];
  }
  function productById(id) {
    var list = productList();
    for (var i = 0; i < list.length; i++) { if (Number(list[i].id) === Number(id)) return list[i]; }
    return null;
  }
  function nameOf(p) { return p ? String(p.name || p.title || "") : ""; }

  function lifeFor(name) {
    var n = String(name || "").toLowerCase();
    for (var i = 0; i < SHELF.length; i++) {
      if (n.indexOf(SHELF[i].k) > -1) return { d: SHELF[i].d, tip: SHELF[i].tip, known: true };
    }
    return { d: DEFAULT_DAYS, tip: DEFAULT_TIP, known: false };
  }

  function savedIds() {
    try {
      var raw = JSON.parse(localStorage.getItem("freshcartWishlist") || "[]");
      if (Array.isArray(raw)) {
        return raw.map(function (x) { return Number(x && typeof x === "object" ? x.id : x); })
                  .filter(function (n) { return !isNaN(n); });
      }
    } catch (e) {}
    return [];
  }

  function normalizeBag(raw) {
    var out = [];
    function qtyOf(o) {
      var q = o.qty != null ? o.qty : (o.quantity != null ? o.quantity : (o.count != null ? o.count : 1));
      q = Number(q);
      return isNaN(q) || q < 1 ? 1 : Math.floor(q);
    }
    if (Array.isArray(raw)) {
      raw.forEach(function (it) {
        if (it == null) return;
        if (typeof it === "number" || typeof it === "string") { out.push({ id: Number(it), qty: 1 }); return; }
        var id = it.id != null ? it.id : (it.productId != null ? it.productId : (it.product && it.product.id));
        if (id != null) out.push({ id: Number(id), qty: qtyOf(it) });
      });
    } else if (raw && typeof raw === "object") {
      Object.keys(raw).forEach(function (k) {
        var v = raw[k];
        if (typeof v === "number") out.push({ id: Number(k), qty: Math.max(1, Math.floor(v)) });
        else if (v && typeof v === "object") out.push({ id: Number(k), qty: qtyOf(v) });
      });
    }
    var merged = {};
    var order = [];
    out.forEach(function (it) {
      if (isNaN(it.id)) return;
      if (merged[it.id]) merged[it.id].qty += it.qty;
      else { merged[it.id] = { id: it.id, qty: it.qty }; order.push(it.id); }
    });
    return order.map(function (id) { return merged[id]; });
  }

  /* Reads the bag without changing it. Tries the page's own bag variable first,
     then any localStorage entry whose key mentions cart/bag. */
  function readBag() {
    var raw = null;
    try { if (typeof cart !== "undefined") raw = cart; } catch (e) {}
    var items = normalizeBag(raw);
    if (items.length) return { items: items, source: "bag" };
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key || key === PEOPLE_KEY || !/cart|bag/i.test(key)) continue;
        var parsed = normalizeBag(JSON.parse(localStorage.getItem(key)));
        if (parsed.length) return { items: parsed, source: "bag" };
      }
    } catch (e2) {}
    var saved = savedIds().map(function (id) { return { id: id, qty: 1 }; });
    return { items: saved, source: saved.length ? "saved" : "empty" };
  }

  /* Waste guard: assumes about 1 item per person per day. */
  function assess(qty, days, people) {
    var cap = Math.max(1, people * days);
    if (qty <= cap * 0.6) return { s: "ok", label: "Comfortable", cap: cap };
    if (qty <= cap) return { s: "watch", label: "Eat steadily", cap: cap };
    return { s: "risk", label: "May go to waste", cap: cap };
  }

  function normalizeCountWords(text) {
    var tens = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
    var ones = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
    return String(text || "").toLowerCase().replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\s]+(one|two|three|four|five|six|seven|eight|nine))?\b/g, function (_, ten, one) {
      return String(tens[ten] + (one ? ones[one] : 0));
    });
  }
  function parsePlanPrompt(raw) {
    var text = normalizeCountWords(raw);
    var m = /(?:for|serves?|serving|family of|group of)\s+(\d{1,4})\b/.exec(text) ||
      /(\d{1,4})\s*(?:people|persons?|guests?)\b/.exec(text);
    if (!m) return { ok: false, reason: "count" };
    var count = Number(m[1]);
    if (!(count >= 1 && count <= 1000)) return { ok: false, reason: "range" };
    return { ok: true, people: count };
  }
  function servingsPerPack(product) {
    var name = nameOf(product).toLowerCase();
    var unit = String(product && product.unit || "");
    var dm = /(\d+(?:\.\d+)?)\s*dozen\b/i.exec(unit);
    var pm = /(\d+(?:\.\d+)?)\s*(?:pcs?|pieces?)\b/i.exec(unit);
    var gm = /(\d+(?:\.\d+)?)\s*(kg|g|gm)\b/i.exec(unit);
    if (/banana/.test(name)) return dm ? Math.max(1, Math.round(Number(dm[1]) * 12)) : (pm ? Math.max(1, Math.round(Number(pm[1]))) : 12);
    if (pm && /avocado/.test(name)) return Math.max(1, Math.round(Number(pm[1])));
    if (pm && /pineapple|watermelon|muskmelon/.test(name)) return Math.max(1, Math.round(Number(pm[1]) * 4));
    if (dm) return Math.max(1, Math.round(Number(dm[1]) * 12));
    if (pm) return Math.max(1, Math.round(Number(pm[1])));
    if (gm) {
      var grams = Number(gm[1]) * (/kg/i.test(gm[2]) ? 1000 : 1);
      var portion = /strawberr|grape|berry/.test(name) ? 50 : (/orange|lemon|lime|citrus/.test(name) ? 250 : 200);
      return Math.max(1, Math.round(grams / portion));
    }
    return 1;
  }
  function getPeople() {
    try {
      var n = parseInt(localStorage.getItem(PEOPLE_KEY), 10);
      if (n >= 1 && n <= 1000) return n;
    } catch (e) {}
    return 2;
  }
  function setPeople(n) { try { localStorage.setItem(PEOPLE_KEY, String(Math.max(1, Math.min(1000, Math.floor(Number(n) || 2))))); } catch (e) {} }

  function buildRows(items, people) {
    var rows = items.map(function (it) {
      var p = productById(it.id);
      var name = nameOf(p) || ("Item " + it.id);
      var life = lifeFor(name);
      var servings = Math.round(it.qty * servingsPerPack(p) * 10) / 10;
      return { id: it.id, name: name, qty: it.qty, servings: servings, life: life, a: assess(servings, life.d, people) };
    });
    rows.sort(function (x, y) { return x.life.d - y.life.d; });
    return rows;
  }

  /* ---------- Freshness Clock chips on product cards ---------- */
  function decorateCards() {
    var grid = document.getElementById("product-grid");
    if (!grid) return;
    toArray(grid.querySelectorAll(".product-card")).forEach(function (card) {
      if (card.getAttribute("data-fc-fresh")) return;
      card.setAttribute("data-fc-fresh", "1");
      var id = Number(card.getAttribute("data-product-detail"));
      var p = productById(id);
      var life = lifeFor(nameOf(p));
      var chip = el("div", "fc-p3-chip");
      chip.appendChild(el("span", "fc-p3-dot"));
      chip.appendChild(document.createTextNode(life.known ? "Best within " + life.d + " days" : "Eat soon for best freshness"));
      var anchor = card.querySelector(".product-price");
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(chip, anchor.nextSibling);
      else card.appendChild(chip);
    });
  }

  /* ---------- Fresh Plan panel ---------- */
  var ui = {};
  var people = 2;

  function toast(msg) {
    try { if (typeof showToast === "function") { showToast(msg); return; } } catch (e) {}
  }

  function planText(rows) {
    var lines = ["FreshCart Fresh Plan (for " + people + (people === 1 ? " person" : " people") + ")"];
    rows.forEach(function (r, i) {
      lines.push((i + 1) + ". " + r.name + " x" + r.qty + " (about " + r.servings + " portions) - best within " + r.life.d + " days - " + r.a.label);
    });
    return lines.join("\n");
  }

  function render() {
    var bag = readBag();
    var rows = buildRows(bag.items, people);
    ui.people.textContent = String(people);
    ui.list.textContent = "";
    ui.summary.textContent = "";
    ui.foot.style.display = rows.length ? "" : "none";

    if (!rows.length) {
      ui.source.textContent = "";
      ui.summary.appendChild(el("p", "fc-p3-empty", "Add fruit to your bag, or save some favourites, and your Fresh Plan appears here."));
      return;
    }

    ui.source.textContent = bag.source === "bag"
      ? "Planned from the items in your bag."
      : "Your bag is empty, so this plan uses your saved items.";

    var risky = rows.filter(function (r) { return r.a.s === "risk"; });
    var fine = rows.filter(function (r) { return r.a.s !== "risk"; }).length;
    ui.summary.appendChild(el("p", "fc-p3-first", "Eat first: " + rows[0].name + " (best within " + rows[0].life.d + " days)"));
    ui.summary.appendChild(el("p", "fc-p3-fit", fine + " of " + rows.length + " items fit " + people + (people === 1 ? " person" : " people") + " comfortably. Pack sizes are converted to estimated portions."));
    if (risky.length) {
      ui.summary.appendChild(el("p", "fc-p3-warn", "More than you can finish in time: " +
        risky.map(function (r) { return r.name + " (about " + r.a.cap + " is enough)"; }).join(", ") + "."));
    }

    var maxDays = Math.min(MAX_DAYS_SHOWN, Math.max.apply(null, rows.map(function (r) { return r.life.d; })));
    var scale = el("div", "fc-p3-scale");
    scale.appendChild(el("span", null, "Day 1"));
    scale.appendChild(el("span", null, "Day " + maxDays));
    ui.list.appendChild(scale);

    rows.forEach(function (r, i) {
      var row = el("div", "fc-p3-row fc-p3-" + r.a.s);
      var head = el("div", "fc-p3-rowhead");
      head.appendChild(el("span", "fc-p3-name", r.name + " x" + r.qty + " (about " + r.servings + " portions)"));
      head.appendChild(el("span", "fc-p3-status", i === 0 ? "Eat first - " + r.a.label : r.a.label));
      row.appendChild(head);
      var track = el("div", "fc-p3-track");
      var fill = el("div", "fc-p3-fill");
      fill.style.width = Math.min(100, Math.round((r.life.d / maxDays) * 100)) + "%";
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el("div", "fc-p3-tip", "Best within " + r.life.d + " days. " + r.life.tip));
      ui.list.appendChild(row);
    });

    ui.rows = rows;
  }

  function openPanel() {
    render();
    ui.overlay.classList.add("is-open");
    ui.fab.setAttribute("aria-expanded", "true");
    ui.close.focus();
  }
  function closePanel() {
    ui.overlay.classList.remove("is-open");
    ui.fab.setAttribute("aria-expanded", "false");
    ui.fab.focus();
  }

  function buildPanel() {
    if (document.getElementById("fc-p3-fab")) return;

    ui.fab = el("button", "fc-p3-fab", "Fresh Plan");
    ui.fab.type = "button";
    ui.fab.id = "fc-p3-fab";
    ui.fab.setAttribute("aria-haspopup", "dialog");
    ui.fab.setAttribute("aria-expanded", "false");

    ui.overlay = el("div", "fc-p3-overlay");
    ui.overlay.id = "fc-p3-overlay";
    var dlg = el("section", "fc-p3-dialog");
    dlg.setAttribute("role", "dialog");
    dlg.setAttribute("aria-modal", "true");
    dlg.setAttribute("aria-label", "Your Fresh Plan");

    var top = el("div", "fc-p3-top");
    top.appendChild(el("h2", "fc-p3-title", "Your Fresh Plan"));
    ui.close = el("button", "fc-p3-close", "Close");
    ui.close.type = "button";
    top.appendChild(ui.close);
    dlg.appendChild(top);

    ui.source = el("p", "fc-p3-source");
    dlg.appendChild(ui.source);
    var promptWrap = el("div", "fc-p3-prompt-wrap");
    ui.prompt = el("input", "fc-p3-prompt");
    ui.prompt.type = "text";
    ui.prompt.maxLength = 160;
    ui.prompt.placeholder = "Tell Fresh Plan: plan for 21 people";
    ui.prompt.setAttribute("aria-label", "Describe your household or group size");
    ui.promptHelp = el("p", "fc-p3-prompt-help", "Try: plan for 21 people, or 21 guests.");
    var applyPrompt = el("button", "fc-p3-copy", "Apply");
    applyPrompt.type = "button";
    function previewPrompt() {
      var parsed = parsePlanPrompt(ui.prompt.value);
      ui.promptHelp.textContent = parsed.ok
        ? "I understand: " + parsed.people + (parsed.people === 1 ? " person." : " people.") + " Press Apply to update the plan."
        : "Try: plan for 21 people, 21 guests, or family of twenty one.";
    }
    function commitPrompt() {
      var parsed = parsePlanPrompt(ui.prompt.value);
      if (!parsed.ok) {
        ui.promptHelp.textContent = parsed.reason === "range" ? "Please enter a group size from 1 to 1,000." : "I couldn't identify the group size. Try: plan for 21 people.";
        return;
      }
      people = parsed.people;
      setPeople(people);
      render();
      ui.promptHelp.textContent = "Updated for " + people + (people === 1 ? " person." : " people.") + " Pack-size estimates are included.";
    }
    ui.prompt.addEventListener("input", previewPrompt);
    ui.prompt.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); commitPrompt(); } });
    applyPrompt.addEventListener("click", commitPrompt);
    promptWrap.appendChild(ui.prompt);
    promptWrap.appendChild(applyPrompt);
    promptWrap.appendChild(ui.promptHelp);
    dlg.appendChild(promptWrap);
    var ppl = el("div", "fc-p3-people");
    ppl.appendChild(el("span", null, "People eating"));
    var minus = el("button", "fc-p3-step", "-");
    minus.type = "button";
    minus.setAttribute("aria-label", "Fewer people");
    ui.people = el("strong", "fc-p3-count", "2");
    var plus = el("button", "fc-p3-step", "+");
    plus.type = "button";
    plus.setAttribute("aria-label", "More people");
    ppl.appendChild(minus);
    ppl.appendChild(ui.people);
    ppl.appendChild(plus);
    dlg.appendChild(ppl);

    ui.summary = el("div", "fc-p3-summary");
    dlg.appendChild(ui.summary);
    ui.list = el("div", "fc-p3-list");
    dlg.appendChild(ui.list);

    ui.foot = el("div", "fc-p3-foot");
    ui.foot.appendChild(el("p", "fc-p3-note", "Uses estimated portions from each pack size and typical shelf life. Estimates vary; check the actual produce."));
    var copy = el("button", "fc-p3-copy", "Copy plan");
    copy.type = "button";
    ui.foot.appendChild(copy);
    dlg.appendChild(ui.foot);

    ui.overlay.appendChild(dlg);
    document.body.appendChild(ui.overlay);
    document.body.appendChild(ui.fab);

    people = getPeople();
    ui.fab.addEventListener("click", openPanel);
    ui.close.addEventListener("click", closePanel);
    ui.overlay.addEventListener("click", function (e) { if (e.target === ui.overlay) closePanel(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && ui.overlay.classList.contains("is-open")) closePanel();
    });
    minus.addEventListener("click", function () { if (people > 1) { people--; setPeople(people); render(); } });
    plus.addEventListener("click", function () { if (people < 1000) { people++; setPeople(people); render(); } });
    copy.addEventListener("click", function () {
      var text = planText(ui.rows || []);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { copy.textContent = "Copied"; setTimeout(function () { copy.textContent = "Copy plan"; }, 1500); });
          toast("Fresh Plan copied");
          return;
        }
      } catch (e) {}
      copy.textContent = "Copy not available";
    });
  }

  function init() {
    buildPanel();
    decorateCards();
    var grid = document.getElementById("product-grid");
    if (grid && window.MutationObserver) {
      new MutationObserver(function () { decorateCards(); }).observe(grid, { childList: true });
    }
  }

  window.FreshCartV9Part3 = { lifeFor: lifeFor, assess: assess, normalizeBag: normalizeBag, parsePlanPrompt: parsePlanPrompt, servingsPerPack: servingsPerPack, version: "V9-Part3-planner" };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { try { init(); } catch (e) { if (window.console) console.warn("FreshCart V9 Part 3:", e); } });
  else { try { init(); } catch (e) { if (window.console) console.warn("FreshCart V9 Part 3:", e); } }
})();