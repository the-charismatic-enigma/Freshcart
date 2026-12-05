const cart = (() => {
    try {
        const saved = JSON.parse(sessionStorage.getItem("freshcartCheckoutCart") || "[]");
        return Array.isArray(saved) ? saved : [];
    } catch (error) {
        return [];
    }
})();

const itemsContainer = document.getElementById("checkout-items");
const itemCount = document.getElementById("item-count");
const subtotalElement = document.getElementById("checkout-subtotal");
const totalElement = document.getElementById("checkout-total");
const checkoutForm = document.getElementById("checkout-form");
const submitButton = checkoutForm.querySelector(".place-order-button");

const API_BASE = "";
let liveProducts = [];
let orderSubmissionInFlight = false;

function formatPrice(amount) {
    return "₹" + Number(amount).toLocaleString("en-IN");
}

function getToken() {
    try { return localStorage.getItem("freshcartAuthToken"); }
    catch (error) { return null; }
}

function setCheckoutCatalogueStatus(kind, text) {
    let box = document.getElementById("fc-checkout-catalogue-status");
    if (!box) {
        box = document.createElement("p");
        box.id = "fc-checkout-catalogue-status";
        box.className = "fc-checkout-catalogue-status";
        box.setAttribute("role", "status");
        box.setAttribute("aria-live", "polite");
        itemsContainer.parentNode.insertBefore(box, itemsContainer);
    }
    box.dataset.state = kind;
    box.textContent = text || "";
    box.hidden = !text;
}

function showMessage(message, isError = true) {
    let box = document.getElementById("fc-checkout-message");

    if (!box) {
        box = document.createElement("p");
        box.id = "fc-checkout-message";
        box.setAttribute("role", isError ? "alert" : "status");
        box.className = "fc-checkout-message";
        const slot = document.getElementById("checkout-message-slot");
        (slot || checkoutForm).insertBefore(box, slot ? null : submitButton);
    }

    box.textContent = message;
    box.dataset.state = isError ? "error" : "info";
    box.setAttribute("role", isError ? "alert" : "status");
    box.setAttribute("aria-live", isError ? "assertive" : "polite");
    box.style.background = isError ? "#fff1ed" : "#edf7ef";
    box.style.color = isError ? "#9b3525" : "#245b38";
}

function setButtonState(disabled, text) {
    submitButton.disabled = disabled;
    submitButton.setAttribute("aria-busy", String(disabled && text.toLowerCase().includes("placing")));
    const label = submitButton.querySelector(".button-label");
    if (label) label.textContent = text.replace(/\s*→$/, "");
    else submitButton.textContent = text;
    submitButton.style.opacity = disabled ? "0.65" : "1";
    submitButton.style.cursor = disabled ? "not-allowed" : "pointer";
}

function getProduct(item) {
    return liveProducts.find(
        product => Number(product.id) === Number(item.id)
    ) || item;
}

function renderCheckout() {
    itemsContainer.innerHTML = "";

    if (!cart.length) {
        itemsContainer.innerHTML =
            '<div class="empty-message"><p>Your shopping bag is empty.</p><a href="index.html#products">Return to FreshCart and explore products →</a></div>';

        itemCount.textContent = "0 items";
        subtotalElement.textContent = "₹0";
        totalElement.textContent = "₹0";
        setButtonState(true, "Your bag is empty");
        return;
    }

    let subtotal = 0;
    let totalQuantity = 0;

    cart.forEach(item => {
        const product = getProduct(item);
        const quantity = Number(item.quantity || item.qty || 1);
        const price = Number(product.price || item.price || 0);
        const lineTotal = price * quantity;

        subtotal += lineTotal;
        totalQuantity += quantity;

        const row = document.createElement("div");
        row.className = "checkout-item";

        const img = document.createElement("img");
        img.src = product.image || item.image || "";
        img.alt = product.name || item.name || "FreshCart product";
        img.onerror = () => img.style.display = "none";

        const info = document.createElement("div");
        info.className = "checkout-item-info";

        const name = document.createElement("strong");
        name.textContent = product.name || item.name || "Fresh product";

        const qty = document.createElement("span");
        qty.textContent = "Qty: " + quantity;

        const priceLabel = document.createElement("strong");
        priceLabel.className = "checkout-item-price";
        priceLabel.textContent = formatPrice(lineTotal);

        info.append(name, qty);
        row.append(img, info, priceLabel);
        itemsContainer.appendChild(row);
    });

    itemCount.textContent =
        `${totalQuantity} item${totalQuantity === 1 ? "" : "s"}`;

    subtotalElement.textContent = formatPrice(subtotal);
    totalElement.textContent = formatPrice(subtotal);
}

async function loadLiveProducts() {
    setCheckoutCatalogueStatus("loading", "Refreshing product details…");
    itemsContainer.setAttribute("aria-busy", "true");
    try {
        const response = await fetch(API_BASE + "/api/products", { headers: { Accept: "application/json" }, cache: "no-store" });
        if (!response.ok) throw new Error("Product API unavailable");

        const data = await response.json();
        if (!data.success || !Array.isArray(data.products)) {
            throw new Error("Unexpected product response");
        }

        liveProducts = data.products;
        renderCheckout();
        setCheckoutCatalogueStatus("", "");
        const messageBox = document.getElementById("fc-checkout-message");
        if (messageBox && messageBox.dataset.state === "info") messageBox.remove();
    } catch (error) {
        console.warn("Using saved checkout product details:", error.message);
        renderCheckout();
        setCheckoutCatalogueStatus("warning", "Product details could not be refreshed. Your saved cart is preserved; the demo server will recheck current stock when you submit.");
    } finally {
        itemsContainer.removeAttribute("aria-busy");
    }
}

function preparePaymentDemo() {
    const paymentOptions = checkoutForm.querySelectorAll(
        'input[name="payment"]'
    );

    paymentOptions.forEach(input => {
        const label = input.closest(".payment-option");
        if (!label) return;

        if (input.value === "UPI Demo") {
            label.style.display = "none";
            input.checked = false;
        } else if (input.value === "Cash on Delivery") {
            input.checked = true;

            const copy = label.querySelector(".payment-copy");
            if (copy) {
                copy.innerHTML =
                    "<strong>Cash on Delivery — demo selection</strong>" +
                    "<small>No payment is collected or recorded in this demo</small>";
            }
        }
    });

    const heading = checkoutForm.querySelector(".payment-section .section-heading p");
    if (heading) {
        heading.textContent =
            "Payment is not processed in this demonstration.";
    }

    const note = checkoutForm.querySelector(".demo-note");
    if (note) {
        note.textContent =
            "Demo order only. No payment is collected. Do not enter real payment details.";
    }

}

function checkAuthentication() {
    if (!getToken()) {
        showMessage(
            "Please sign in on the FreshCart homepage before placing your order. Your cart has been preserved."
        );
        setButtonState(true, "Sign in required");

        const message = document.getElementById("fc-checkout-message");
        if (message && !document.getElementById("fc-back-to-login")) {
            const link = document.createElement("a");
            link.id = "fc-back-to-login";
            link.href = "index.html";
            link.textContent = " Return to FreshCart to sign in";
            link.style.cssText =
                "display:inline-block;margin-left:5px;color:#245b38;font-weight:700;";
            message.appendChild(link);
        }

        return false;
    }

    return true;
}

async function placeOrder(event) {
    event.preventDefault();
    if (orderSubmissionInFlight) return;

    if (!cart.length) {
        showMessage("Your shopping bag is empty.");
        return;
    }

    if (!checkoutForm.reportValidity()) return;

    if (!checkAuthentication()) return;

    const token = getToken();

    const items = cart.map(item => ({
        id: Number(item.id),
        quantity: Number(item.quantity || item.qty || 1)
    }));

    if (items.some(item =>
        !Number.isInteger(item.id) ||
        !Number.isInteger(item.quantity) ||
        item.id <= 0 ||
        item.quantity <= 0
    )) {
        showMessage("The cart contains an invalid product or quantity. Please return to FreshCart and rebuild your cart.");
        return;
    }

    const deliveryAddress = {
        name: document.getElementById("customer-name").value.trim(),
        phone: document.getElementById("customer-phone").value.trim(),
        pincode: document.getElementById("customer-pincode").value.trim(),
        line1: document.getElementById("customer-address").value.trim(),
        city: document.getElementById("customer-city").value.trim()
    };

    orderSubmissionInFlight = true;
    setButtonState(true, "Placing your order...");
    showMessage("Checking availability and placing your demo order securely…", false);

    try {
        const response = await fetch(API_BASE + "/api/orders", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + token
            },
            body: JSON.stringify({
                items,
                deliveryAddress
            })
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok || !data.success || !data.order) {
            if (response.status === 401) {
                // Only a definitive authentication rejection clears the saved session.
                localStorage.removeItem("freshcartAuthToken");
                showMessage(
                    "Your sign-in session has expired. Return to FreshCart and sign in again. Your cart is still saved."
                );
                setButtonState(true, "Sign in required");
                return;
            } else {
                const serverMessage = data.message || data.error;
                showMessage(
                    response.status === 409
                        ? (serverMessage || "Some items are no longer available in the requested quantity. Your cart has been preserved.")
                        : response.status >= 500
                            ? "The demo order service is temporarily unavailable. Please try again; your cart is preserved."
                            : (serverMessage || "The demo server could not place this order. Your cart has been preserved.")
                );
            }

            orderSubmissionInFlight = false;
            setButtonState(false, "Place demo order →");
            return;
        }

        const orderReference = data.order.orderNumber || String(data.order.id);
        sessionStorage.removeItem("freshcartCheckoutCart");
        const confirmationUrl = new URL("/index.html", window.location.origin);
        confirmationUrl.searchParams.set("freshcartOrder", orderReference);
        confirmationUrl.hash = "my-orders";
        window.location.assign(confirmationUrl.toString());

    } catch (error) {
        console.error("FreshCart order request failed:", error);
        showMessage(
            "We couldn’t reach the FreshCart demo server. Check your connection and try again. Your cart has been preserved."
        );
        orderSubmissionInFlight = false;
        setButtonState(false, "Place demo order →");
    }
}

preparePaymentDemo();
renderCheckout();
checkAuthentication();
loadLiveProducts();

checkoutForm.addEventListener("submit", placeOrder);
