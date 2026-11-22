(() => {
    const header = document.querySelector(".navbar");
    const nav = document.querySelector("#primary-navigation");
    const actions = header?.querySelector(".nav-actions");
    if (!header || !nav || !actions || document.querySelector("#fc-mobile-menu-toggle")) return;

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.id = "fc-mobile-menu-toggle";
    toggle.className = "fc-mobile-menu-toggle";
    toggle.setAttribute("aria-controls", "primary-navigation");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation menu");
    toggle.innerHTML = '<span></span><span></span><span></span>';
    header.insertBefore(toggle, actions);

    const closeMenu = () => {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Open navigation menu");
    };

    toggle.addEventListener("click", () => {
        const open = toggle.getAttribute("aria-expanded") !== "true";
        nav.classList.toggle("is-open", open);
        toggle.setAttribute("aria-expanded", String(open));
        toggle.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
    });

    nav.addEventListener("click", event => {
        if (event.target.closest("a")) closeMenu();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeMenu();
    });

    const sections = ["home", "categories", "products", "about"]
        .map(id => document.getElementById(id))
        .filter(Boolean);
    const links = [...nav.querySelectorAll('a[href^="#"]')];

    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
            const visible = entries
                .filter(entry => entry.isIntersecting)
                .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
            if (!visible) return;

            links.forEach(link => {
                const active = link.getAttribute("href") === "#" + visible.target.id;
                if (active) link.setAttribute("aria-current", "location");
                else link.removeAttribute("aria-current");
            });
        }, { rootMargin: "-25% 0px -60% 0px", threshold: [0, 0.15, 0.35] });

        sections.forEach(section => observer.observe(section));
    }

    window.addEventListener("resize", () => {
        if (window.innerWidth > 700) closeMenu();
    });
})();