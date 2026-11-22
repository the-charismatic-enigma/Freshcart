(() => {
"use strict";

const $ = id => document.getElementById(id);
let adminKey = "";
let orders = [];
let selectedOrderId = null;
let pollHandle = null;
let firstLoad = true;
let knownOrderIds = new Set();

const statusNames = {
    placed: "New",
    confirmed: "Confirmed",
    preparing: "Preparing",
    dispatched: "Dispatched",
    delivered: "Delivered",
    cancelled: "Cancelled"
};

const money = value => "₹" + Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2
});

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[char]));

function toast(message) {
    const element = $("toast");
    element.textContent = message;
    element.classList.add("show");
    setTimeout(() => element.classList.remove("show"), 3000);
}

function headers() {
    return {
        "x-admin-key": adminKey,
        "Content-Type": "application/json"
    };
}

function setConnection(connected) {
    const el = $("connectionState");
    el.classList.toggle("connected", connected);
    el.innerHTML = connected
        ? "<i></i> CONNECTED"
        : "<i></i> CONNECTION LOST";
}

function formatDate(value) {
    if (!value) return "Date unavailable";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString("en-IN", {
        day:"2-digit", month:"short", year:"numeric",
        hour:"2-digit", minute:"2-digit"
    });
}

function addressOf(order) {
    return order.delivery_address && typeof order.delivery_address === "object"
        ? order.delivery_address : {};
}

async function api(path, options = {}) {
    const response = await fetch(path, {
        ...options,
        headers: { ...headers(), ...(options.headers || {}) }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status})`);
    }
    return data;
}

async function login(key) {
    adminKey = key;
    try {
        await loadOrders(true);
        $("loginScreen").hidden = true;
        $("dashboard").hidden = false;
        $("logoutBtn").hidden = false;
        $("loginError").textContent = "";
        $("adminKey").value = "";
        $("todayLabel").textContent = new Date().toLocaleDateString("en-IN", {
            weekday:"long", day:"2-digit", month:"long", year:"numeric"
        }).toUpperCase();

        if (pollHandle) clearInterval(pollHandle);
        pollHandle = setInterval(() => loadOrders(false), 10000);
        toast("Welcome, Mr. Shelby. Owner Desk is online.");
    } catch (error) {
        adminKey = "";
        $("loginError").textContent = error.message;
        setConnection(false);
    }
}

function logout() {
    adminKey = "";
    orders = [];
    selectedOrderId = null;
    knownOrderIds.clear();
    if (pollHandle) clearInterval(pollHandle);
    pollHandle = null;
    $("dashboard").hidden = true;
    $("loginScreen").hidden = false;
    $("logoutBtn").hidden = true;
    $("orderList").innerHTML = "";
    $("detailPanel").innerHTML = "";
    $("loginError").textContent = "";
    setConnection(false);
}

async function loadOrders(isLogin = false) {
    try {
        const data = await api("/api/admin/orders");
        const incoming = Array.isArray(data.orders) ? data.orders : [];

        if (!firstLoad && !isLogin) {
            const newOrders = incoming.filter(order => !knownOrderIds.has(order.id));
            if (newOrders.length) {
                toast(`${newOrders.length} new order${newOrders.length > 1 ? "s" : ""} received.`);
                if ("Notification" in window && Notification.permission === "granted") {
                    new Notification("FreshCart — New order", {
                        body: `${newOrders.length} new order received.`
                    });
                }
            }
        }

        knownOrderIds = new Set(incoming.map(order => order.id));
        firstLoad = false;
        orders = incoming;
        setConnection(true);
        render();
    } catch (error) {
        setConnection(false);
        if (isLogin) throw error;
        toast("Unable to refresh orders: " + error.message);
    }
}

function renderStats() {
    $("statTotal").textContent = orders.length;
    $("statNew").textContent = orders.filter(o => o.status === "placed").length;
    $("statPreparing").textContent = orders.filter(o =>
        ["confirmed","preparing"].includes(o.status)).length;
    $("statDelivered").textContent = orders.filter(o => o.status === "delivered").length;
}

function filteredOrders() {
    const term = $("searchOrders").value.trim().toLowerCase();
    const status = $("statusFilter").value;

    return orders.filter(order => {
        const matchesStatus = status === "all" || order.status === status;
        const matchesText = !term ||
            String(order.order_number || "").toLowerCase().includes(term) ||
            String(order.customer_name || "").toLowerCase().includes(term) ||
            String(order.customer_email || "").toLowerCase().includes(term);
        return matchesStatus && matchesText;
    });
}

function renderList() {
    const filtered = filteredOrders();
    $("orderCount").textContent = `${filtered.length} RECORDS`;

    if (!filtered.length) {
        $("orderList").innerHTML = '<div class="empty-state">No matching orders found.</div>';
        return;
    }

    $("orderList").innerHTML = filtered.map(order => `
        <article class="order-card ${selectedOrderId === order.id ? "selected" : ""}"
            data-id="${Number(order.id)}">
            <div class="order-top">
                <span class="order-number">${escapeHtml(order.order_number)}</span>
                <span class="status-pill ${escapeHtml(order.status)}">
                    ${escapeHtml(statusNames[order.status] || order.status)}
                </span>
            </div>
            <div class="order-customer">${escapeHtml(order.customer_name || "Customer")}</div>
            <div class="order-meta">
                <span>${escapeHtml(formatDate(order.created_at))}</span>
                <strong>${money(order.total)}</strong>
            </div>
        </article>
    `).join("");
}

function renderDetail() {
    const order = orders.find(o => o.id === selectedOrderId);

    if (!order) {
        $("detailPanel").innerHTML = `
            <div class="detail-empty">
                <div class="detail-symbol">▤</div>
                <h3>Select an order</h3>
                <p>Order information and available actions will appear here.</p>
            </div>`;
        return;
    }

    const address = addressOf(order);
    const items = Array.isArray(order.items) ? order.items : [];

    const itemHtml = items.length ? items.map(item => `
        <div class="item-row">
            <span>${escapeHtml(item.product_name)} <small>× ${Number(item.quantity)}</small></span>
            <strong>${money(Number(item.unit_price) * Number(item.quantity))}</strong>
        </div>
    `).join("") : '<p>Item details unavailable. Restart the server to load the upgraded order API.</p>';

    const addressLines = [
        address.name,
        address.phone,
        address.line1,
        address.city,
        address.pincode
    ].filter(Boolean);

    $("detailPanel").innerHTML = `
        <div class="detail-header">
            <div>
                <div class="detail-label">ORDER REFERENCE</div>
                <h3>${escapeHtml(order.order_number)}</h3>
                <div class="detail-label">${escapeHtml(formatDate(order.created_at))}</div>
            </div>
            <span class="status-pill ${escapeHtml(order.status)}">
                ${escapeHtml(statusNames[order.status] || order.status)}
            </span>
        </div>

        <div class="detail-block">
            <h4>CUSTOMER INFORMATION</h4>
            <p><strong>${escapeHtml(order.customer_name || "Customer")}</strong></p>
            <p>${escapeHtml(order.customer_email || "")}</p>
        </div>

        <div class="detail-block">
            <h4>DELIVERY DETAILS</h4>
            ${addressLines.length
                ? addressLines.map(line => `<p>${escapeHtml(line)}</p>`).join("")
                : "<p>Delivery address unavailable.</p>"}
        </div>

        <div class="detail-block">
            <h4>ORDER ITEMS</h4>
            ${itemHtml}
            <div class="total-row"><span>ORDER TOTAL</span><strong>${money(order.total)}</strong></div>
        </div>

        <div class="detail-block">
            <h4>UPDATE ORDER STATUS</h4>
            <div class="action-row">
                <select id="newStatus">
                    ${Object.entries(statusNames).map(([value,label]) =>
                        `<option value="${value}" ${order.status === value ? "selected" : ""}>${label}</option>`
                    ).join("")}
                </select>
                <button class="gold-btn" id="saveStatus">Update status</button>
                <button class="print-btn" id="printOrder">Print slip</button>
            </div>
        </div>
    `;

    $("saveStatus").addEventListener("click", () => updateStatus(order.id));
    $("printOrder").addEventListener("click", () => printOrder(order));
}

function render() {
    renderStats();
    renderList();
    renderDetail();
}

async function updateStatus(id) {
    const status = $("newStatus").value;
    try {
        await api(`/api/admin/orders/${id}/status`, {
            method:"PATCH",
            body:JSON.stringify({ status })
        });
        toast("Order status updated.");
        await loadOrders(false);
    } catch (error) {
        toast("Status update failed: " + error.message);
    }
}

function printOrder(order) {
    const address = addressOf(order);
    const items = Array.isArray(order.items) ? order.items : [];
    const addressText = [
        address.name, address.phone, address.line1, address.city, address.pincode
    ].filter(Boolean).join(", ");

    const rows = items.map(item => `
        <tr>
            <td>${escapeHtml(item.product_name)}</td>
            <td>${Number(item.quantity)}</td>
            <td>${money(item.unit_price)}</td>
            <td>${money(Number(item.unit_price) * Number(item.quantity))}</td>
        </tr>
    `).join("");

    const win = window.open("", "_blank", "width=750,height=850");
    if (!win) {
        toast("Allow pop-ups to print the packing slip.");
        return;
    }

    win.document.write(`
        <!DOCTYPE html><html><head><title>FreshCart Packing Slip</title>
        <style>
        body{font-family:Arial,sans-serif;padding:35px;color:#222}
        h1{letter-spacing:4px}small{color:#777}
        table{width:100%;border-collapse:collapse;margin-top:25px}
        th,td{text-align:left;padding:12px;border-bottom:1px solid #ddd}
        .total{text-align:right;font-size:20px;margin-top:25px}
        </style></head><body>
        <h1>FRESHCART</h1><small>ORDER PACKING SLIP · DEMO</small>
        <hr><h2>${escapeHtml(order.order_number)}</h2>
        <p><strong>Customer:</strong> ${escapeHtml(order.customer_name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(order.customer_email)}</p>
        <p><strong>Delivery:</strong> ${escapeHtml(addressText)}</p>
        <p><strong>Status:</strong> ${escapeHtml(statusNames[order.status] || order.status)}</p>
        <table><thead><tr><th>Product</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
        <tbody>${rows}</tbody></table>
        <div class="total"><strong>Total: ${money(order.total)}</strong></div>
        <p style="margin-top:45px">FreshCart · CE Technologies · Demonstration only</p>
        <script>window.onload=()=>window.print();<\/script>
        </body></html>
    `);
    win.document.close();
}

$("loginForm").addEventListener("submit", event => {
    event.preventDefault();
    login($("adminKey").value);
});

$("logoutBtn").addEventListener("click", logout);
$("refreshBtn").addEventListener("click", () => loadOrders(false));
$("searchOrders").addEventListener("input", renderList);
$("statusFilter").addEventListener("change", renderList);

$("orderList").addEventListener("click", event => {
    const card = event.target.closest(".order-card");
    if (!card) return;
    selectedOrderId = Number(card.dataset.id);
    render();
});

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/owner-sw.js").catch(error => {
        console.warn("Owner Desk offline shell registration failed:", error);
    });
}

if ("Notification" in window && Notification.permission === "default") {
    // Permission is requested only after the owner chooses to enable it.
    console.info("Browser notifications are available.");
}

setConnection(false);
})();