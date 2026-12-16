"use strict";
// Leave native controls in place without scripts. Muted clips need no player
// bar, and neither the movie nor its still should load on a distant page.
for (const video of document.querySelectorAll(".demo video")) {
    const frame = document.createElement("div");
    video.before(frame);
    frame.append(video);
    video.controls = false;
    video.loop = true;
    video.muted = true;
    if ("IntersectionObserver" in window) {
        const near = new IntersectionObserver(
            (entries) => {
                if (!entries.at(-1).isIntersecting) return;
                near.disconnect();
                if (!video.readyState) video.poster = video.dataset.poster;
            },
            { rootMargin: "200px" }
        );
        near.observe(video);
    } else video.poster = video.dataset.poster;
    const motion = inlineMotion(frame, {
        name: video.getAttribute("aria-label"),
        start() {
            video.play().catch((error) => {
                // A quick scroll or a second tap can cancel a pending play.
                if (error.name !== "AbortError") motion.pause();
            });
        },
        stop() {
            video.pause();
        }
    });
}
