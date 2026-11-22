(() => {
    "use strict";

    const tokenKey = "freshcartAuthToken";
    const signedPanel = document.getElementById("fc-auth-signed");
    if (!signedPanel || document.getElementById("fc-account-v8-open")) return;

    const token = () => sessionStorage.getItem(tokenKey);
    const request = async (url, options = {}) => {
        const response = await fetch(url, {
            ...options,
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + (token() || ""),
                ...(options.headers || {})
            }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.success === false) {
            throw new Error(data.error || data.message || "Request failed.");
        }
        return data;
    };

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.id = "fc-account-v8-open";
    openButton.className = "fc-account-v8-open";
    openButton.textContent = "Manage profile & addresses";

    const panel = document.createElement("section");
    panel.id = "fc-account-v8";
    panel.className = "fc-account-v8";
    panel.hidden = true;
    panel.innerHTML = `
        <div class="fc-v8-heading">
            <div><span class="fc-v8-kicker">YOUR ACCOUNT</span><h3>Profile & addresses</h3></div>
            <button type="button" class="fc-v8-close" aria-label="Close account manager">×</button>
        </div>
        <p class="fc-v8-message" role="status"></p>
        <form class="fc-v8-profile">
            <label>Full name<input name="name" minlength="2" maxlength="80" required></label>
            <label>Email address<input name="email" type="email" readonly></label>
            <button type="submit">Save profile</button>
        </form>
        <div class="fc-v8-address-heading"><h4>Saved delivery addresses</h4><span class="fc-v8-count"></span></div>
        <div class="fc-v8-address-list"></div>
        <form class="fc-v8-address-form">
            <h4 class="fc-v8-form-title">Add a new address</h4>
            <div class="fc-v8-fields">
                <label>Address label<input name="label" placeholder="Home, Work..." maxlength="30" value="Home" required></label>
                <label>Recipient name<input name="recipient_name" minlength="2" maxlength="80" required></label>
                <label>10-digit phone<input name="phone" inputmode="numeric" pattern="[0-9]{10}" maxlength="10" required></label>
                <label>6-digit PIN code<input name="pincode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label>
                <label class="fc-v8-wide">House / Street / Area<input name="line1" minlength="5" maxlength="180" required></label>
                <label class="fc-v8-wide">City / Town<input name="city" minlength="2" maxlength="80" required></label>
            </div>
            <label class="fc-v8-default"><input type="checkbox" name="is_default"> Set as default address</label>
            <div class="fc-v8-form-actions">
                <button type="submit" class="fc-v8-save-address">Save address</button>
                <button type="button" class="fc-v8-cancel-edit" hidden>Cancel edit</button>
            </div>
        </form>
    `;

    const logout = document.getElementById("fc-auth-logout");
    if (logout && logout.parentNode === signedPanel) {
        signedPanel.insertBefore(openButton, logout);
    } else {
        signedPanel.appendChild(openButton);
    }
    signedPanel.appendChild(panel);

    const message = panel.querySelector(".fc-v8-message");
    const profileForm = panel.querySelector(".fc-v8-profile");
    const addressForm = panel.querySelector(".fc-v8-address-form");
    const addressList = panel.querySelector(".fc-v8-address-list");
    const count = panel.querySelector(".fc-v8-count");
    const formTitle = panel.querySelector(".fc-v8-form-title");
    const saveAddressButton = panel.querySelector(".fc-v8-save-address");
    const cancelEditButton = panel.querySelector(".fc-v8-cancel-edit");
    let addresses = [];
    let editingId = null;

    function notify(text, error = false) {
        message.textContent = text;
        message.classList.toggle("is-error", error);
        message.classList.toggle("is-success", !error);
    }

    function resetAddressForm() {
        editingId = null;
        addressForm.reset();
        addressForm.elements.label.value = "Home";
        formTitle.textContent = "Add a new address";
        saveAddressButton.textContent = "Save address";
        cancelEditButton.hidden = true;
    }

    function renderAddresses() {
        addressList.replaceChildren();
        count.textContent = addresses.length + (addresses.length === 1 ? " saved" : " saved");

        if (!addresses.length) {
            const empty = document.createElement("p");
            empty.className = "fc-v8-empty";
            empty.textContent = "No saved addresses yet. Add one below for faster checkout.";
            addressList.appendChild(empty);
            return;
        }

        addresses.forEach(address => {
            const card = document.createElement("article");
            card.className = "fc-v8-address-card";

            const top = document.createElement("div");
            top.className = "fc-v8-address-top";
            const label = document.createElement("strong");
            label.textContent = address.label || "Address";
            top.appendChild(label);

            if (address.is_default) {
                const badge = document.createElement("span");
                badge.className = "fc-v8-default-badge";
                badge.textContent = "DEFAULT";
                top.appendChild(badge);
            }

            const details = document.createElement("p");
            details.textContent = `${address.recipient_name} · ${address.phone}\n${address.line1}, ${address.city} - ${address.pincode}`;
            const actions = document.createElement("div");
            actions.className = "fc-v8-address-actions";

            const edit = document.createElement("button");
            edit.type = "button";
            edit.textContent = "Edit";
            edit.dataset.action = "edit";
            edit.dataset.id = address.id;
            actions.appendChild(edit);

            if (!address.is_default) {
                const makeDefault = document.createElement("button");
                makeDefault.type = "button";
                makeDefault.textContent = "Make default";
                makeDefault.dataset.action = "default";
                makeDefault.dataset.id = address.id;
                actions.appendChild(makeDefault);
            }

            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "Delete";
            remove.className = "fc-v8-delete";
            remove.dataset.action = "delete";
            remove.dataset.id = address.id;
            actions.appendChild(remove);

            card.append(top, details, actions);
            addressList.appendChild(card);
        });
    }

    async function loadAccount() {
        if (!token()) {
            notify("Please sign in again to manage your account.", true);
            return;
        }
        try {
            const [profile, addressData] = await Promise.all([
                request("/api/auth/me"),
                request("/api/customer/addresses")
            ]);
            profileForm.elements.name.value = profile.customer.name || "";
            profileForm.elements.email.value = profile.customer.email || "";
            addresses = Array.isArray(addressData.addresses) ? addressData.addresses : [];
            renderAddresses();
            notify("Your account details are up to date.");
        } catch (error) {
            notify(error.message, true);
        }
    }

    openButton.addEventListener("click", async () => {
        panel.hidden = !panel.hidden;
        if (!panel.hidden) await loadAccount();
    });

    panel.querySelector(".fc-v8-close").addEventListener("click", () => {
        panel.hidden = true;
    });

    profileForm.addEventListener("submit", async event => {
        event.preventDefault();
        const button = profileForm.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            const result = await request("/api/customer/profile", {
                method: "PATCH",
                body: JSON.stringify({ name: profileForm.elements.name.value.trim() })
            });
            profileForm.elements.name.value = result.customer.name;
            notify("Profile updated successfully.");
        } catch (error) {
            notify(error.message, true);
        } finally {
            button.disabled = false;
        }
    });

    addressForm.addEventListener("submit", async event => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(addressForm).entries());
        const payload = {
            label: fields.label,
            recipient_name: fields.recipient_name,
            phone: fields.phone,
            pincode: fields.pincode,
            line1: fields.line1,
            city: fields.city,
            is_default: addressForm.elements.is_default.checked
        };
        saveAddressButton.disabled = true;
        try {
            if (editingId) {
                await request("/api/customer/addresses/" + editingId, {
                    method: "PATCH",
                    body: JSON.stringify(payload)
                });
                notify("Address updated.");
            } else {
                await request("/api/customer/addresses", {
                    method: "POST",
                    body: JSON.stringify(payload)
                });
                notify("Address saved.");
            }
            resetAddressForm();
            const data = await request("/api/customer/addresses");
            addresses = data.addresses || [];
            renderAddresses();
        } catch (error) {
            notify(error.message, true);
        } finally {
            saveAddressButton.disabled = false;
        }
    });

    cancelEditButton.addEventListener("click", resetAddressForm);

    addressList.addEventListener("click", async event => {
        const button = event.target.closest("button[data-action]");
        if (!button) return;
        const id = Number(button.dataset.id);
        const address = addresses.find(item => Number(item.id) === id);
        if (!address) return;

        try {
            if (button.dataset.action === "edit") {
                editingId = id;
                ["label", "recipient_name", "phone", "pincode", "line1", "city"].forEach(key => {
                    addressForm.elements[key].value = address[key] || "";
                });
                addressForm.elements.is_default.checked = Boolean(address.is_default);
                formTitle.textContent = "Edit saved address";
                saveAddressButton.textContent = "Update address";
                cancelEditButton.hidden = false;
                addressForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
                return;
            }

            if (button.dataset.action === "delete") {
                if (!window.confirm("Delete this saved address?")) return;
                await request("/api/customer/addresses/" + id, { method: "DELETE" });
                notify("Address deleted.");
            } else if (button.dataset.action === "default") {
                await request("/api/customer/addresses/" + id + "/default", { method: "PATCH" });
                notify("Default address updated.");
            }

            const data = await request("/api/customer/addresses");
            addresses = data.addresses || [];
            renderAddresses();
            if (editingId === id) resetAddressForm();
        } catch (error) {
            notify(error.message, true);
        }
    });

    console.log("FreshCart Customer Account V8 initialized.");
})();