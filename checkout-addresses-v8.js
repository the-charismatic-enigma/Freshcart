(() => {
    "use strict";
    const token = sessionStorage.getItem("freshcartAuthToken");
    const select = document.getElementById("fc-saved-address-select-v8");
    const note = document.getElementById("fc-saved-address-note-v8");
    if (!select || !note || !token) {
        if (note && !token) note.textContent = "Sign in on FreshCart to use saved addresses. You can still enter an address manually.";
        return;
    }

    const fields = {
        name: document.getElementById("customer-name"),
        phone: document.getElementById("customer-phone"),
        pincode: document.getElementById("customer-pincode"),
        line1: document.getElementById("customer-address"),
        city: document.getElementById("customer-city")
    };

    async function loadSavedAddresses() {
        try {
            const response = await fetch("/api/customer/addresses", {
                headers: { "Authorization": "Bearer " + token }
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.success) {
                throw new Error(data.error || "Saved addresses could not be loaded.");
            }

            const addresses = Array.isArray(data.addresses) ? data.addresses : [];
            addresses.forEach(address => {
                const option = document.createElement("option");
                option.value = String(address.id);
                option.textContent = `${address.label || "Address"} — ${address.city}, ${address.pincode}${address.is_default ? " (Default)" : ""}`;
                select.appendChild(option);
            });

            if (!addresses.length) {
                note.textContent = "No saved addresses yet. Add one from your account on the FreshCart homepage.";
                select.disabled = true;
                return;
            }

            note.textContent = "Choose a saved address or select manual entry. You can still edit the delivery fields below.";
            const preferred = addresses.find(address => address.is_default) || addresses[0];
            select.value = String(preferred.id);
            applyAddress(preferred);
            select.addEventListener("change", () => {
                const chosen = addresses.find(address => String(address.id) === select.value);
                if (chosen) applyAddress(chosen);
            });
        } catch (error) {
            note.textContent = error.message + " You can enter your address manually.";
        }
    }

    function applyAddress(address) {
        fields.name.value = address.recipient_name || "";
        fields.phone.value = address.phone || "";
        fields.pincode.value = address.pincode || "";
        fields.line1.value = address.line1 || "";
        fields.city.value = address.city || "";
    }

    loadSavedAddresses();
})();