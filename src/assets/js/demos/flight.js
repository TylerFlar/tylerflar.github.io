"use strict";
// Reduced map view of UCSD-E4E's radio-telemetry-tracker-drone-gcs.
// The frequency hues, normalized signal rings and pin convention follow DataLayers.tsx.
// Copyright 2024 The Regents of the University of California. See /assets/demos/map/LICENSE.txt.
(() => {
    const root = document.getElementById("demo");
    const get = (s) => root.querySelector(s);
    const map = get(".gcs-map"),
        canvas = get("canvas"),
        ctx = canvas.getContext("2d");
    const popup = get(".gcs-popup");
    const speed = 24;
    const [plus, minus, home] = root.querySelectorAll(".gcs-zoom button");

    const clock = (t) => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
    const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

    // Both figures use the same nine tiles. They can load in either order.
    const source = new URL(root.dataset.flight, location.href);
    let background;
    async function loadTiles() {
        const tiles = Array.from({ length: 9 }, (_, idx) => {
            const tile = new Image();
            tile.src = new URL((idx % 3) + "-" + Math.floor(idx / 3) + ".jpg", source);
            return tile;
        });
        await Promise.allSettled(tiles.map((t) => t.decode()));
        return tiles;
    }
    const aerial = () => (background ??= loadTiles());

    async function boot() {
        const load = fetch(source).then((response) => response.json());
        const [
            {
                map: [level, left, top],
                track,
                layers
            },
            tiles
        ] = await Promise.all([load, aerial()]);
        const end = track.at(-1)[0];
        const bands = Array.from(root.querySelectorAll("[data-band]"), (field) => {
            const mhz = Number(field.dataset.band);
            const f = mhz * 1e6;
            const color = "hsl(" + ((f * 0.618033988749895) % 1) * 360 + " 70% 45%)";
            const layer = field.querySelector("input");
            const pin = document.createElement("button");
            pin.type = "button";
            pin.className = "gcs-pin";
            pin.style.color = color;
            pin.setAttribute("aria-label", mhz + " MHz location estimate");
            pin.innerHTML =
                '<svg viewBox="0 0 24 30" fill="white" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M22 11C22 18 12 28 12 28S2 18 2 11a10 10 0 1 1 20 0Z"/><circle cx="12" cy="11" r="3.6"/></svg>';
            get(".gcs-pins").append(pin);
            field.style.setProperty("--band", color);
            const band = {
                mhz,
                color,
                layer,
                pin,
                rows: layers[f],
                count: field.querySelector(".ping-count")
            };
            pin.onclick = () => inspect(band.latest);
            field.onchange = () => {
                dismiss();
                paint();
            };
            return band;
        });
        let width,
            height,
            scale,
            ox,
            oy,
            zoom = 1,
            cx = 466,
            cy = 395;
        let current = 140,
            request,
            start,
            hold,
            points = [],
            drag;
        const screen = (x, y) => [x * scale + ox, y * scale + oy];
        function dismiss() {
            popup.hidden = true;
        }
        function inspect(point) {
            if (!point) return;
            motion.pause();
            const [x, y] = screen(point.x, point.y);
            const lon = ((left + point.x / 256) / 2 ** level) * 360 - 180;
            const lat =
                (Math.atan(Math.sinh(Math.PI * (1 - (2 * (top + point.y / 256)) / 2 ** level))) *
                    180) /
                Math.PI;
            popup.textContent =
                (point.power == null
                    ? "Location estimate"
                    : "Ping · " + point.power.toFixed(1) + " dB") +
                "\n" +
                point.mhz +
                " MHz  ·  " +
                clock(point.time) +
                "\n" +
                lat.toFixed(5) +
                ", " +
                lon.toFixed(5);
            popup.hidden = false;
            popup.style.left =
                clamp(x - popup.offsetWidth / 2, 5, width - popup.offsetWidth - 5) + "px";
            popup.style.top =
                (y > popup.offsetHeight + 38 ? y - popup.offsetHeight - 32 : y + 11) + "px";
        }
        popup.onclick = dismiss;
        function drawBand(band) {
            const { rows, mhz, color, layer, pin, count } = band;
            let i = 0,
                min = Infinity,
                max = -Infinity,
                latest;
            while (i < rows.length && rows[i][0] <= current) {
                const [time, , , power, x, y] = rows[i++];
                min = Math.min(min, power);
                max = Math.max(max, power);
                if (x != null) latest = { mhz, x, y, time };
            }
            count.textContent = i;
            band.latest = latest;
            if (layer.checked) {
                const dots = clamp(width / 670, 0.48, 0.8);
                for (let j = 0; j < i; j++) {
                    const [time, x, y, power] = rows[j];
                    const norm = max === min ? 0.5 : (power - min) / (max - min);
                    const [u, v] = screen(x, y);
                    const radius = (4 + 4 * norm) * dots;
                    ctx.beginPath();
                    ctx.arc(u, v, radius, 0, 2 * Math.PI);
                    ctx.fillStyle = color;
                    ctx.fill();
                    ctx.lineWidth = radius / 4;
                    ctx.strokeStyle = "hsl(" + (1 - norm) * 240 + " 100% 50%)";
                    ctx.stroke();
                    points.push({ x, y, power, time, mhz, u, v });
                }
            }
            pin.hidden = !layer.checked || !latest;
            if (!pin.hidden) {
                const [x, y] = screen(latest.x, latest.y);
                pin.style.left = x + "px";
                pin.style.top = y + "px";
            }
        }
        function paint() {
            if (!width || !height) return;
            scale = Math.max(width / 768, height / 768, Math.min(width / 625, height / 471)) * zoom;
            const rx = width / (2 * scale),
                ry = height / (2 * scale);
            cx = clamp(cx, rx, 768 - rx);
            cy = clamp(cy, ry, 768 - ry);
            ox = width / 2 - cx * scale;
            oy = height / 2 - cy * scale;
            ctx.fillStyle = "#96998a";
            ctx.fillRect(0, 0, width, height);
            tiles.forEach((tile, i) => {
                if (tile.naturalWidth === 0) return;
                const [x, y] = screen((i % 3) * 256, Math.floor(i / 3) * 256);
                ctx.drawImage(tile, x, y, 256 * scale + 0.45, 256 * scale + 0.45);
            });
            ctx.fillStyle = "rgba(0,10,22,.08)";
            ctx.fillRect(0, 0, width, height);
            ctx.beginPath();
            let X, Y;
            for (let i = 0; i < track.length; i++) {
                let [t, x, y] = track[i];
                if (t > current) {
                    const [prev, a, b] = track[i - 1],
                        ratio = (current - prev) / (t - prev);
                    x = a + (x - a) * ratio;
                    y = b + (y - b) * ratio;
                }
                [X, Y] = screen(x, y);
                ctx.lineTo(X, Y);
                if (t > current) break;
            }
            ctx.strokeStyle = "rgba(255,255,255,.88)";
            ctx.lineWidth = 1.3;
            ctx.stroke();
            points = [];
            bands.forEach(drawBand);
            ctx.fillStyle = "#186eea";
            ctx.strokeStyle = "white";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(X, Y, 5.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            get(".gcs-time").textContent = clock(current);
            plus.disabled = zoom >= 3;
            minus.disabled = zoom <= 1;
        }
        function resize() {
            width = map.clientWidth;
            height = map.clientHeight;
            const dpr = Math.min(2, devicePixelRatio || 1);
            canvas.width = Math.round(dpr * width);
            canvas.height = Math.round(dpr * height);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            dismiss();
            paint();
        }
        new ResizeObserver(resize).observe(map);
        function view(delta, x = 0, y = 0) {
            dismiss();
            zoom = clamp(zoom + delta, 1, 3);
            cx += x / scale;
            cy += y / scale;
            paint();
        }
        plus.onclick = () => view(0.5);
        minus.onclick = () => view(-0.5);
        home.onclick = () => {
            cx = 466;
            cy = 395;
            view(-2);
        };
        canvas.onkeydown = (e) => {
            const commands = {
                "+": [0.5],
                "=": [0.5],
                "-": [-0.5],
                ArrowRight: [0, 35, 0],
                ArrowLeft: [0, -35, 0],
                ArrowUp: [0, 0, -35],
                ArrowDown: [0, 0, 35]
            };
            if (Object.hasOwn(commands, e.key)) {
                e.preventDefault();
                view(...commands[e.key]);
            }
            if (e.key === "Home") home.click();
        };
        canvas.onpointerdown = (e) => {
            if (!e.isPrimary || e.button !== 0) return;
            drag = [e.clientX, e.clientY, false];
            canvas.setPointerCapture(e.pointerId);
        };
        canvas.onpointermove = (e) => {
            if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
            const dx = drag[0] - e.clientX,
                dy = drag[1] - e.clientY;
            if (!drag[2] && Math.hypot(dx, dy) < 4) return;
            view(0, dx, dy);
            drag = [e.clientX, e.clientY, true];
        };
        canvas.onlostpointercapture = () => {
            drag = null;
        };
        canvas.onpointerup = (e) => {
            if (!drag || drag[2]) return;
            dismiss();
            let best,
                distance = 13;
            for (const p of points) {
                const d = Math.hypot(e.offsetX - p.u, e.offsetY - p.v);
                if (d <= distance) {
                    distance = d;
                    best = p;
                }
            }
            inspect(best);
        };
        function tick(now) {
            if (start === undefined) start = now;
            if (now - start >= 1000 / 24) {
                current = Math.min(end, current + (speed * (now - start)) / 1000);
                start = now;
                paint();
            }
            if (current >= end) {
                hold = setTimeout(() => {
                    current = 0;
                    start = undefined;
                    request = requestAnimationFrame(tick);
                }, 2200);
            } else request = requestAnimationFrame(tick);
        }
        resize();
        const motion = inlineMotion(map, {
            name: "simulated flight",
            corner: true,
            start() {
                if (current >= end) current = 0;
                dismiss();
                start = undefined;
                request = requestAnimationFrame(tick);
            },
            stop() {
                cancelAnimationFrame(request);
                clearTimeout(hold);
            }
        });
    }
    function whenNear(host, show) {
        const load = () =>
            show().catch(() => {
                host.hidden = true;
            });
        if (!("IntersectionObserver" in window)) return load();
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                observer.disconnect();
                load();
            },
            { rootMargin: "200px" }
        );
        observer.observe(host);
    }
    whenNear(root, boot);
    const survey = document.getElementById("survey");
    if (survey)
        whenNear(survey, async () => {
            const [model, tiles] = await Promise.all([import(survey.dataset.model), aerial()]);
            model.mount(survey, tiles, inlineMotion);
        });
})();
