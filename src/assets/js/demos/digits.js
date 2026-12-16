"use strict";
(() => {
    const root = document.getElementById("digits");
    async function start() {
        const [{ network }, buffer] = await Promise.all([
            import(root.dataset.network),
            fetch(root.dataset.src).then((response) => response.arrayBuffer())
        ]);
        const { images, labels, predict } = network(buffer);
        const canvas = root.querySelector("canvas"),
            ctx = canvas.getContext("2d");
        const rows = root.querySelectorAll(".digit-score");
        const [next, miss, clear] = root.querySelectorAll("button");
        let index = 0,
            bitmap,
            edited,
            drawing,
            cursor;
        function render() {
            const { scores, digit } = predict(bitmap);
            ctx.fillStyle = "#122129";
            ctx.fillRect(0, 0, 280, 280);
            let ink = 0;
            ctx.fillStyle = "#f3f5ed";
            for (let i = 0; i < 784; i++) {
                if (bitmap[i >> 4] & (1 << (i % 16))) continue;
                ctx.fillRect(10 * (i % 28), 10 * Math.floor(i / 28), 10, 10);
                ink++;
            }
            if (cursor) {
                ctx.strokeStyle = "#f0ad43";
                ctx.lineWidth = 2;
                ctx.strokeRect(cursor[0] * 10 - 9, cursor[1] * 10 - 9, 28, 28);
            }
            const label = edited ? "Prediction" : labels[index] + " → predicted";
            root.querySelector("output").textContent = ink
                ? label + " " + digit
                : "Draw on the grid";
            rows.forEach((row, i) => {
                const score = ink ? scores[i] : 0;
                row.classList.toggle("best", !!ink && digit === i);
                const bar = row.querySelector("i");
                bar.style.left = 50 + (Math.min(score, 0) * 50) / 64 + "%";
                bar.style.width = (Math.abs(score) * 50) / 64 + "%";
                row.lastElementChild.textContent = ink ? score : "–";
            });
            clear.textContent = edited ? "Clear" : "Draw a digit";
        }
        function sample(n) {
            index = (n + images.length) % images.length;
            edited = false;
            cursor = null;
            bitmap = images[index].slice();
            render();
        }
        next.onclick = () => sample(index + 1);
        miss.onclick = () => {
            for (let n = 1; n <= images.length; n++) {
                const i = (index + n) % images.length;
                if (predict(images[i]).digit !== labels[i]) return sample(i);
            }
        };
        clear.onclick = () => {
            bitmap.fill(65535);
            edited = true;
            cursor = null;
            render();
            canvas.focus({ preventScroll: true });
        };
        function mark(x, y, erase) {
            edited = true;
            for (let j = Math.max(0, y - 1); j <= Math.min(27, y + 1); j++) {
                for (let k = Math.max(0, x - 1); k <= Math.min(27, x + 1); k++) {
                    const i = 28 * j + k;
                    if (erase) bitmap[i >> 4] |= 1 << (i % 16);
                    else bitmap[i >> 4] &= ~(1 << (i % 16));
                }
            }
        }
        function position(e) {
            const bounds = canvas.getBoundingClientRect();
            return [
                Math.floor(((e.clientX - bounds.left) / bounds.width) * 28),
                Math.floor(((e.clientY - bounds.top) / bounds.height) * 28)
            ];
        }
        function draw(e) {
            if (!drawing || !canvas.hasPointerCapture(e.pointerId)) return;
            const [x, y] = position(e);
            const dx = x - drawing.x,
                dy = y - drawing.y;
            const steps = Math.max(1, Math.abs(dx), Math.abs(dy));
            for (let t = 1; t <= steps; t++)
                mark(
                    Math.round(drawing.x + (dx * t) / steps),
                    Math.round(drawing.y + (dy * t) / steps),
                    drawing.erase
                );
            drawing.x = x;
            drawing.y = y;
            render();
        }
        canvas.onpointerdown = (e) => {
            if (!e.isPrimary || e.button !== 0) return;
            const [x, y] = position(e),
                i = 28 * y + x;
            cursor = null;
            drawing = { x, y, erase: !(bitmap[i >> 4] & (1 << (i % 16))) };
            canvas.setPointerCapture(e.pointerId);
            draw(e);
        };
        canvas.onpointermove = draw;
        canvas.onlostpointercapture = () => {
            drawing = null;
        };
        canvas.onkeydown = (e) => {
            const move = {
                ArrowLeft: [-1, 0],
                ArrowRight: [1, 0],
                ArrowUp: [0, -1],
                ArrowDown: [0, 1]
            };
            if (!Object.hasOwn(move, e.key) && e.key !== " " && e.key !== "Backspace") return;
            e.preventDefault();
            cursor ??= [14, 14];
            if (move[e.key])
                cursor = cursor.map((n, i) => Math.min(27, Math.max(0, n + move[e.key][i])));
            else mark(...cursor, e.key === "Backspace");
            render();
        };
        canvas.onblur = () => {
            cursor = null;
            render();
        };
        sample(0);
    }
    const load = () =>
        start().catch(() => {
            root.hidden = true;
        });
    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                observer.disconnect();
                load();
            },
            { rootMargin: "180px" }
        );
        observer.observe(root);
    } else load();
})();
