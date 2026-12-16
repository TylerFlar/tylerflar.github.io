"use strict";

// Start a silent illustration only once enough of it is on screen to follow.
// Remember a reader's pause across scrolling, tab changes and page restores.
function inlineMotion(host, { name, start, stop, corner = false }) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const automatic = () => !reduced.matches && !navigator.connection?.saveData;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "motion-toggle" + (corner ? " motion-corner" : "");
    host.classList.add("motion");
    host.append(button);
    let visible = !("IntersectionObserver" in window);
    let wanted = automatic();
    let running = false;

    function reflect() {
        host.dataset.running = String(running);
        button.setAttribute("aria-label", (running ? "Pause " : "Play ") + name);
    }
    function update() {
        const next = wanted && visible && !document.hidden;
        if (next === running) return;
        running = next;
        reflect();
        if (running) start();
        else stop();
    }
    function pause() {
        wanted = false;
        update();
    }
    button.onclick = () => {
        visible = true;
        wanted = !running;
        update();
    };
    reflect();
    if ("IntersectionObserver" in window) {
        new IntersectionObserver(
            (entries) => {
                const entry = entries.at(-1);
                // Require a larger visible area to start than to keep playing.
                // This avoids repeatedly restarting at the edge of the viewport.
                visible =
                    entry.isIntersecting && entry.intersectionRatio >= (visible ? 0.12 : 0.35);
                update();
            },
            { threshold: [0, 0.12, 0.35] }
        ).observe(host);
    } else update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pagehide", () => {
        visible = false;
        update();
    });
    window.addEventListener("pageshow", (event) => {
        if (!event.persisted) return;
        const bounds = host.getBoundingClientRect();
        visible = bounds.bottom > 0 && bounds.top < innerHeight;
        update();
    });
    reduced.addEventListener("change", () => {
        if (!automatic()) pause();
    });
    return { pause };
}
