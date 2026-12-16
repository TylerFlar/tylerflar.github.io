"use strict";
for (const group of document.querySelectorAll(".views")) {
    const views = group.querySelectorAll(".observation");
    let index = 0,
        timer;
    function show() {
        const next = (index + 1) % views.length;
        // Fetch just the following observation, only once the scene is visible.
        views[next].querySelector("img").loading = "eager";
        timer = setTimeout(() => {
            views[index].hidden = true;
            views[next].hidden = false;
            index = next;
            show();
        }, 3000);
    }
    inlineMotion(group, {
        name: group.getAttribute("aria-label"),
        start: show,
        stop: () => clearTimeout(timer)
    });
}
