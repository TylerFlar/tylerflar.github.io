"use strict";
mountPlot(({ ctx, line, text, rect, status, paper, mint, gold }) => {
    const w = 180,
        h = 80;
    const grid = document.createElement("canvas");
    grid.width = w;
    grid.height = h;
    const pixels = grid.getContext("2d");
    const image = pixels.createImageData(w, h);
    let past = new Float32Array(w * h),
        field = past.slice(),
        next = past.slice();
    const damping = past.slice();
    let step = -1,
        isolated = false;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const d = Math.min(x, y, w - 1 - x, h - 1 - y);
            damping[y * w + x] = 0.26 * Math.max(0, 1 - d / 12) ** 2;
        }
    function reset() {
        field.fill(0);
        past.fill(0);
        next.fill(0);
        for (let y = 1; y < h - 1; y++)
            for (let x = 1; x < w - 1; x++) {
                field[x + y * w] = Math.exp(-((x - 62) ** 2 + (y - 24) ** 2) / 22);
            }
        past.set(field);
        step = 0;
    }
    // Each grid cell reads its four neighbors. An isolated partition treats
    // the unavailable halo as zero, including at the two interior seams.
    function advance() {
        for (let y = 1; y < h - 1; y++) {
            const top = isolated && y === h / 2,
                bottom = isolated && y === h / 2 - 1;
            for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
                const sum =
                    (isolated && x === w / 2 ? 0 : field[i - 1]) +
                    (isolated && x === w / 2 - 1 ? 0 : field[i + 1]) +
                    (top ? 0 : field[i - w]) +
                    (bottom ? 0 : field[i + w]);
                const laplace = sum - 4 * field[i];
                next[i] =
                    (2 * field[i] - (1 - damping[i]) * past[i] + 0.36 * laplace) / (1 + damping[i]);
            }
        }
        [past, field, next] = [field, next, past];
        step++;
    }
    function draw(t, mode) {
        const target = Math.round(t);
        if (step < 0 || target < step || isolated !== Boolean(mode)) {
            isolated = Boolean(mode);
            reset();
        }
        while (step < target) advance();
        for (let i = 0; i < field.length; i++) {
            const v = field[i],
                k = 4 * i,
                s = Math.min(1, Math.abs(v) * 10);
            image.data[k] = 11 + (v > 0 ? 108 : 244) * s;
            image.data[k + 1] = 30 + (v > 0 ? 211 : 125) * s;
            image.data[k + 2] = 35 + (v > 0 ? 198 : 80) * s;
            image.data[k + 3] = 255;
        }
        pixels.putImageData(image, 0, 0);
        ctx.drawImage(grid, 0, 0, 720, 320);
        const seam = isolated ? gold : "#95bdbc";
        line(
            [
                [360, 0],
                [360, 320]
            ],
            seam,
            2,
            [7, 6]
        );
        line(
            [
                [0, 160],
                [720, 160]
            ],
            seam,
            2,
            [7, 6]
        );
        for (let i = 0; i < 4; i++) {
            const x = i % 2 ? 647 : 16,
                y = i < 2 ? 16 : 268;
            rect(x, y, 57, 36, "#132e33ee", 6);
            text("P" + i, x + 28, y + 19, paper, 22);
        }
        status("Step " + step + " · 180 × 80 grid", isolated ? "Edges blocked" : "Edges shared");
    }
    return { name: "wave propagation", end: 188, speed: 24, modes: 2, draw };
});
