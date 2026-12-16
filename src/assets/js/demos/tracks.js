"use strict";
(() => {
    const root = document.getElementById("mixture");
    const get = (s) => root.querySelector(s);
    const context = get("canvas").getContext("2d");
    const pixels = 300 * 338;
    const mask = context.createImageData(300, 338);

    async function setup() {
        const [counts, raw] = await Promise.all([
            fetch(root.dataset.counts).then((response) => response.json()),
            fetch(root.dataset.masks).then((response) =>
                new Response(
                    response.body.pipeThrough(new DecompressionStream("gzip"))
                ).arrayBuffer()
            )
        ]);
        const bits = new Uint8Array(raw);
        const frames = counts.frames;
        const last = frames.length - 1;
        const labels = root.querySelectorAll(".mixture-counts button");
        const badge = get(".mixture-mode");
        let mode = "5";
        const values = root.querySelectorAll(".mixture-value");
        const curves = root.querySelectorAll(".mixture-curve");
        for (const [i, mode] of ["5", "100"].entries()) {
            const curve = counts[mode].map(
                (n, j) =>
                    (6 + ((j + 1) * 288) / 299).toFixed(1) +
                    " " +
                    (102 - (96 * n) / pixels).toFixed(2)
            );
            curves[i].setAttribute("d", "M" + curve.join("L"));
        }
        function paint(i) {
            const frame = frames[i],
                count = counts[mode][frame - 1];
            const offset = i * pixels;
            // One bit per sample from the 5-component C++ model. Every
            // measured 100-component mask is full on this particular clip.
            mask.data.fill(255);
            if (count !== pixels) {
                for (let j = 0; j < pixels; j++) {
                    const k = offset + j;
                    if (bits[k >> 3] & (128 >> (k & 7))) continue;
                    mask.data[4 * j] = mask.data[4 * j + 1] = mask.data[4 * j + 2] = 0;
                }
            }
            context.putImageData(mask, 0, 0);
            get(".mixture-cursor").setAttribute(
                "transform",
                "translate(" + (6 + (288 * frame) / 299) + " 0)"
            );
            values[0].textContent = counts["5"][frame - 1].toLocaleString("en-US") + " px";
            values[1].textContent = counts["100"][frame - 1].toLocaleString("en-US") + " px";
            get(".mixture-frame").textContent = "Frame " + frame;
            badge.textContent = mode + " Gaussians";
            get("canvas").setAttribute(
                "aria-label",
                badge.textContent + ", frame " + frame + ", " + count + " foreground pixels"
            );
            labels.forEach((button) => button.setAttribute("aria-pressed", button.value === mode));
        }
        // Hold the same image in the input clip while comparing two masks.
        // Run the portion where the five-component background has settled.
        const first = frames.indexOf(157);
        const compareAt = new Set([180, 241]);
        let i = last,
            timer,
            opening = true;
        function run() {
            paint(i);
            const paired = i === last || compareAt.has(frames[i]);
            const delay =
                mode === "100" ? 1650 : paired ? 900 : (1000 * (frames[i + 1] - frames[i])) / 30;
            timer = setTimeout(() => {
                if (mode === "100") {
                    mode = "5";
                    paint(i);
                    timer = setTimeout(advance, 750);
                } else if (paired) {
                    mode = "100";
                    run();
                } else advance();
            }, delay);
        }
        function advance() {
            i = i === last ? first : i + 1;
            run();
        }
        // A still preview for readers who opt out of autoplay.
        paint(i);
        const motion = inlineMotion(get(".mixture-mask"), {
            name: "foreground masks",
            start() {
                if (opening) i = first;
                opening = false;
                run();
            },
            stop: () => clearTimeout(timer)
        });
        labels.forEach(
            (button) =>
                (button.onclick = () => {
                    motion.pause();
                    opening = false;
                    mode = button.value;
                    paint(i);
                })
        );
    }
    const load = () =>
        setup().catch(() => {
            root.hidden = true;
        });
    if ("IntersectionObserver" in window) {
        const watcher = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                watcher.disconnect();
                load();
            },
            { rootMargin: "200px" }
        );
        watcher.observe(root);
    } else load();
})();
