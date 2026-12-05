(() => {
    "use strict";
    const tokenKey = "freshcartAuthToken";
    const select = document.getElementById("fc-saved-address-select-v9");
    const note = document.getElementById("fc-saved-address-note-v9");
    const fields = {
        name: document.getElementById("customer-name"),
        phone: document.getElementById("customer-phone"),
        pincode: document.getElementById("customer-pincode"),
        line1: document.getElementById("customer-address"),
        city: document.getElementById("customer-city")
    };
    if (!select || !note || Object.values(fields).some(field => !field)) return;

    const readToken = () => {
        try { return localStorage.getItem(tokenKey); }
        catch (error) { return null; }
    };
    let addresses = [];
    let loading = false;

    function setNote(text, state = "info") {
        note.textContent = text;
        note.dataset.state = state;
        note.setAttribute("role", state === "error" ? "alert" : "status");
    }

    function fillAddress(address) {
        fields.name.value = address.recipient_name || "";
        fields.phone.value = address.phone || "";
        fields.pincode.value = address.pincode || "";
        fields.line1.value = address.line1 || "";
        fields.city.value = address.city || "";
        Object.values(fields).forEach(field => field.dispatchEvent(new Event("change", { bubbles: true })));
    }

    function clearFields() {
        Object.values(fields).forEach(field => { field.value = ""; });
    }

    function renderOptions() {
        select.replaceChildren();
        const manual = document.createElement("option");
        manual.value = "";
        manual.textContent = "Enter a new address manually";
        select.appendChild(manual);
        addresses.forEach(address => {
            const option = document.createElement("option");
            option.value = String(address.id);
            const parts = [address.city, address.pincode].filter(Boolean).join(", ");
            option.textContent = (address.label || "Saved address") + (parts ? " · " + parts : "") + (address.is_default ? " · DEFAULT" : "");
            select.appendChild(option);
        });
        select.disabled = loading || addresses.length === 0;
    }

    async function loadSavedAddresses() {
        const authToken = readToken();
        if (!authToken) {
            renderOptions();
            setNote("Sign in on FreshCart to use saved addresses. You can still enter your delivery details manually.");
            return;
        }
        loading = true;
        renderOptions();
        setNote("Loading your saved addresses…");
        try {
            const response = await fetch("/api/customer/addresses", {
                headers: { "Authorization": "Bearer " + authToken, "Accept": "application/json" },
                cache: "no-store"
            });
            const data = await response.json().catch(() => ({}));
            if (response.status === 401) throw new Error("Your sign-in session has expired. Sign in again to load saved addresses.");
            if (!response.ok || !data.success || !Array.isArray(data.addresses)) {
                throw new Error(data.error || "Saved addresses could not be loaded.");
            }
            addresses = data.addresses;
            renderOptions();
            if (!addresses.length) {
                setNote("No saved addresses yet. You can add one from the Account tab, or enter a new address below.");
                return;
            }
            const preferred = addresses.find(address => Number(address.is_default) === 1) || addresses[0];
            select.value = String(preferred.id);
            fillAddress(preferred);
            setNote("Your default address is selected. You can choose another saved address or edit these delivery fields for this demo order.");
        } catch (error) {
            renderOptions();
            setNote(error.message + " You can still enter the delivery details manually.", "error");
        } finally {
            loading = false;
            renderOptions();
        }
    }

    select.addEventListener("change", () => {
        if (!select.value) {
            clearFields();
            setNote("Manual entry selected. Enter the delivery details below.");
            fields.name.focus();
            return;
        }
        const address = addresses.find(item => String(item.id) === select.value);
        if (!address) return;
        fillAddress(address);
        setNote((address.label || "Saved address") + " selected. Review the details before continuing.");
    });

    loadSavedAddresses();
})();