"use strict";

(() => {
    const cloud = document.getElementById("cloud");
    const canvas = cloud.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    const { width, height } = canvas;
    const initial = [-0.22, 0.34];

    async function showCloud() {
        const response = await fetch(canvas.dataset.src);
        if (!response.ok) throw Error("Point cloud unavailable");
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!bytes.length || bytes.length % 5) throw Error("Incomplete point cloud");
        const image = ctx.createImageData(width, height);
        const depth = new Float32Array(width * height);
        let [yaw, pitch] = initial;
        let drag, queued;
        // Orthographic projection with a small depth buffer. Redraw on input
        // only. Each sample is XYZ + RGB565 from the actual reconstruction.
        function paint() {
            queued = false;
            const a = Math.cos(yaw),
                b = Math.sin(yaw);
            const c = Math.cos(pitch),
                d = Math.sin(pitch);
            const scale = 3.1;
            const pixels = image.data;
            pixels.fill(0);
            depth.fill(-Infinity);
            for (let i = 0; i < bytes.length; i += 5) {
                const x = bytes[i] - 127,
                    y = bytes[i + 1] - 127,
                    z = bytes[i + 2] - 127;
                const v = b * x + a * z;
                const u = Math.round(width / 2 + scale * (a * x - b * z));
                const w = Math.round(height / 2 - scale * (c * y - d * v));
                const h = d * y + c * v;
                if (u < 4 || w < 4 || u >= width - 4 || w >= height - 4) continue;
                const gain = 0.88 + h / 420;
                const r = (bytes[i + 3] & 248) * gain;
                const g = ((bytes[i + 3] & 7) * 32 + ((bytes[i + 4] >> 3) & 28)) * gain;
                const blue = ((bytes[i + 4] & 31) << 3) * gain;
                for (let sy = -3; sy <= 3; sy++) {
                    for (let sx = -3; sx <= 3; sx++) {
                        if (sx * sx + sy * sy > 11) continue;
                        const k = width * (sy + w) + sx + u;
                        if (depth[k] >= h) continue;
                        depth[k] = h;
                        pixels[4 * k] = r;
                        pixels[4 * k + 1] = g;
                        pixels[4 * k + 2] = blue;
                        pixels[4 * k + 3] = 255;
                    }
                }
            }
            ctx.putImageData(image, 0, 0);
        }

        function move(dx, dy) {
            yaw += dx;
            pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch + dy));
            if (!queued) {
                queued = true;
                requestAnimationFrame(paint);
            }
        }
        function reset() {
            [yaw, pitch] = initial;
            move(0, 0);
        }
        canvas.addEventListener("pointerdown", (event) => {
            if (event.button || !event.isPrimary) return;
            drag = [event.clientX, event.clientY];
            canvas.setPointerCapture(event.pointerId);
        });
        canvas.addEventListener("pointermove", (event) => {
            if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
            const factor = Math.PI / (canvas.clientWidth * 0.7);
            move((drag[0] - event.clientX) * factor, (event.clientY - drag[1]) * factor);
            drag = [event.clientX, event.clientY];
        });
        canvas.addEventListener("lostpointercapture", () => {
            drag = null;
        });
        canvas.addEventListener("dblclick", reset);
        canvas.addEventListener("keydown", (event) => {
            const actions = {
                ArrowLeft: () => move(0.24, 0),
                ArrowRight: () => move(-0.24, 0),
                ArrowUp: () => move(0, -0.2),
                ArrowDown: () => move(0, 0.2),
                Home: reset
            };
            if (Object.hasOwn(actions, event.key)) {
                event.preventDefault();
                actions[event.key]();
            }
        });
        paint();
    }

    function load() {
        showCloud().catch(() => {
            cloud.hidden = true;
        });
    }
    if ("IntersectionObserver" in window) {
        const watcher = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                watcher.disconnect();
                load();
            },
            { rootMargin: "180px" }
        );
        watcher.observe(cloud);
    } else load();

    const run = document.getElementById("explore");
    const video = run.querySelector("video");
    const output = run.querySelector("output");
    const { first, fps, stride, counts, poster } = JSON.parse(run.dataset.run);
    const trace = JSON.parse(run.dataset.trace);
    const graph = run.querySelector(".explore-replay");
    const time = run.querySelector(".explore-time");
    const charts = Array.from(graph.querySelectorAll(".explore-track"), (el) => ({
        name: el.previousElementSibling.textContent,
        model: trace[el.dataset.traceKey],
        chart: el.querySelector("svg"),
        labels: el.querySelector(".explore-nodes")
    }));
    let preview = true,
        callback;
    function edge(chart, d, arrow, active) {
        const color = active ? "var(--accent)" : "var(--muted)";
        for (const [path, fill] of [
            [d, "none"],
            [arrow, color]
        ]) {
            const shape = document.createElementNS(chart.namespaceURI, "path");
            shape.setAttribute("d", path);
            shape.setAttribute("stroke", color);
            shape.setAttribute("stroke-width", active ? 2.1 : 1.4);
            shape.setAttribute("fill", fill);
            chart.append(shape);
        }
    }
    function drawGraph(frame, row) {
        const { model, chart, labels } = row;
        // The log is 60 Hz and the exported diagnostic images are 12 Hz.
        // Bind each transition to the nearest available image.
        const until = frame + Math.floor(stride / 2);
        const route = model.route.filter(([t]) => t <= until);
        const latest = route.at(-1)[1];
        if (row.length === route.length) return;
        row.length = route.length;
        const x = (i) => 50 + 100 * i;
        chart.replaceChildren();
        labels.replaceChildren();
        for (const [id, t, type] of model.nodes) {
            if (t > until) break;
            const label = document.createElement("span");
            const name =
                type === "junction" ? "Fork " + (id - 1) : type === "start" ? "Entry" : "Dead end";
            label.textContent = name;
            label.style.left = x(id) / 4 + "%";
            if (id === latest) label.className = "current";
            labels.append(label);
        }
        for (let i = 1; i < route.length; i++) {
            const a = x(route[i - 1][1]),
                b = x(route[i][1]);
            const last = i === route.length - 1;
            if (a < b)
                edge(
                    chart,
                    "M" + (a + 8) + " 40H" + (b - 15),
                    "M" + (b - 11) + " 40l-8 -4v8Z",
                    last
                );
            else
                edge(
                    chart,
                    "M" + a + " 31C" + a + " -1 " + b + " -1 " + b + " 26",
                    "M" + b + " 30l-4 -8h8Z",
                    last
                );
        }
        const sequence = route.map(([, id]) => labels.children[id].textContent).join(", then ");
        chart.parentElement.setAttribute("aria-label", row.name + ", " + sequence);
    }
    function update() {
        const t = preview ? (poster - first) / (stride * fps) : video.currentTime;
        const i = Math.min(counts.length - 1, Math.floor((t + 0.001) * fps));
        const text = counts[i] + (counts[i] === 1 ? " opening" : " openings");
        if (output.textContent !== text) output.textContent = text;
        const frame = first + i * stride;
        time.textContent = (frame / (stride * fps)).toFixed(1) + " s";
        charts.forEach((row) => drawGraph(frame, row));
    }
    function step() {
        update();
        if (!video.paused && video.requestVideoFrameCallback)
            callback = video.requestVideoFrameCallback(step);
    }
    video.addEventListener("playing", () => {
        preview = false;
        if (callback != null) video.cancelVideoFrameCallback(callback);
        step();
    });
    if (!video.requestVideoFrameCallback) video.addEventListener("timeupdate", update);
    video.addEventListener("seeked", update);
    video.addEventListener("pause", () => {
        if (callback != null) video.cancelVideoFrameCallback(callback);
        update();
    });
    graph.hidden = false;
    update();
})();
