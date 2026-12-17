// A separate experiment from the GCS replay. Metres east and north of the
// start, one step per second. Only the simulated receiver knows the tag.
export const field = { width: 200, height: 160 };
export const speed = 5;
const rowSpacing = 20;
// Stop both flights as the last parallel pass reaches the opposite corner.
const rows = field.height / rowSpacing + 1;
export const duration = (field.width * rows + field.height) / speed;
const leg = 8;
const verticalSeparation = 30 - 2;
const noise = 2;
const cell = 5;

// Paired flights get the same detection draws and Gaussian errors, even if
// one receives a ping the other misses. A new location doesn't reroll them.
function pulses(seed) {
    function random() {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return (seed + 0.5) / 4294967296;
    }
    return Array.from({ length: duration }, () => ({
        draw: random(),
        error: noise * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random())
    }));
}

// The ground station simulator's detection curve and path loss, evaluated
// at cruising height. The 1 Hz clock here omits launch and pulse jitter.
function range2(x, y, point) {
    return (x - point.x) ** 2 + (y - point.y) ** 2 + verticalSeparation ** 2;
}

function receiver(tag, samples) {
    return (x, y, second) => {
        const d2 = range2(x, y, tag);
        const sample = samples[second - 1];
        if (sample.draw > 0.6 * Math.max(0, 1 - d2 / 500 ** 2)) return null;
        const power = 100 - 10 * Math.log10(d2) + sample.error;
        return power > -60 ? power : null;
    };
}

function localizer(snapshot) {
    // Start with equal weight on every cell. For each possible tag location
    // fit its own transmit level. The scatter of those implied levels is the
    // residual sum of squares for that location, updated online.
    const cells = [];
    for (let y = cell / 2; y < field.height; y += cell) {
        for (let x = cell / 2; x < field.width; x += cell) {
            cells.push({ x, y, level: 0, residual: 0, weight: 0 });
        }
    }
    let count = 0;
    function listen(x, y, power) {
        count++;
        let best = Infinity;
        for (const p of cells) {
            const implied = power + 10 * Math.log10(range2(x, y, p));
            const delta = implied - p.level;
            p.level += delta / count;
            p.residual += delta * (implied - p.level);
            best = Math.min(best, p.residual);
        }
        if (count < 4) return null;
        let sum = 0,
            east = 0,
            north = 0;
        for (const p of cells) {
            p.weight = Math.exp((best - p.residual) / (2 * noise ** 2));
            sum += p.weight;
            east += p.weight * p.x;
            north += p.weight * p.y;
        }
        return { x: east / sum, y: north / sum, heat: snapshot?.(cells) };
    }

    // Where would the remaining locations disagree most about signal
    // strength? Compare the weighted variance at equal-distance endpoints.
    function next(x, y, previous, seconds) {
        let best = -1,
            target,
            forward = false;
        for (let i = 0; i < 16; i++) {
            const angle = (i * Math.PI) / 8;
            const u = x + speed * seconds * Math.cos(angle);
            const v = y + speed * seconds * Math.sin(angle);
            if (u < -1e-8 || u > field.width + 1e-8 || v < -1e-8 || v > field.height + 1e-8)
                continue;
            // Avoid doubling back unless a corner leaves no forward leg.
            const ahead = (u - x) * (x - previous.x) + (v - y) * (y - previous.y) >= -1e-8;
            if (!ahead && forward) continue;
            let sum = 0,
                mean = 0,
                square = 0;
            for (const p of cells) {
                if (p.weight < 1e-8) continue;
                const prediction = p.level - 10 * Math.log10(range2(u, v, p));
                sum += p.weight;
                mean += p.weight * prediction;
                square += p.weight * prediction ** 2;
            }
            const variance = square / sum - (mean / sum) ** 2;
            if ((ahead && !forward) || variance > best) {
                best = variance;
                forward = ahead;
                target = {
                    x: Math.max(0, Math.min(u, field.width)),
                    y: Math.max(0, Math.min(v, field.height))
                };
            }
        }
        return target;
    }
    return { listen, next };
}

export function fly(receive, adaptive, snapshot) {
    const { listen, next } = localizer(snapshot);
    let x = 0,
        y = 0,
        estimate = null;
    let target = { x: field.width, y: 0 };
    const track = [{ x, y, target, estimate }];
    for (let t = 1; t <= duration; t++) {
        const distance = Math.hypot(target.x - x, target.y - y);
        const arrived = distance <= speed + 1e-8;
        x = arrived ? target.x : x + (speed * (target.x - x)) / distance;
        y = arrived ? target.y : y + (speed * (target.y - y)) / distance;
        const power = receive(x, y, t);
        if (power !== null) estimate = listen(x, y, power);
        if (arrived && t < duration) {
            // With no fix, keep sweeping. Neither planner sees the hidden tag.
            if (adaptive && estimate)
                target = next(x, y, track.at(-1), Math.min(leg, duration - t));
            else if (track.at(-1).y === y) target = { x, y: y + rowSpacing };
            else target = { x: x === 0 ? field.width : 0, y };
        }
        track.push({ x, y, target, estimate, heard: power !== null });
    }
    return track;
}

export function compare(tag, seed, snapshot) {
    const receive = receiver(tag, pulses(seed));
    return [fly(receive, false, snapshot), fly(receive, true, snapshot)];
}

// Store a tiny raster of the relative likelihood only for interactive flights.
// Cells run west to east, starting at the southern edge of the field.
function heat(cells) {
    const image = new ImageData(field.width / cell, field.height / cell);
    for (let i = 0; i < cells.length; i++) {
        image.data[i * 4] = 44;
        image.data[i * 4 + 1] = 243;
        image.data[i * 4 + 2] = 214;
        image.data[i * 4 + 3] = 111 * cells[i].weight;
    }
    return image;
}

// Crop the same ground-station tiles once for both views. The illustrated
// field has a 20 m margin. Its southwest corner is the replay's launch site.
const margin = 20;
const width = field.width + margin * 2;
const height = field.height + margin * 2;
function terrain(tiles) {
    const buffer = document.createElement("canvas");
    buffer.width = width * 2;
    buffer.height = height * 2;
    const ctx = buffer.getContext("2d");
    ctx.fillStyle = "#485849";
    ctx.fillRect(0, 0, buffer.width, buffer.height);
    tiles.forEach((tile, i) => {
        if (tile.naturalWidth)
            ctx.drawImage(tile, (i % 3) * 256 - 203, Math.floor(i / 3) * 256 - 217);
    });
    ctx.fillStyle = "rgba(5, 25, 32, .32)";
    ctx.fillRect(0, 0, buffer.width, buffer.height);
    ctx.strokeStyle = "rgba(255, 255, 255, .42)";
    ctx.strokeRect(margin * 2, margin * 2, field.width * 2, field.height * 2);
    return buffer;
}

function draw(view, background, track, tag, time) {
    const { canvas, ctx, output } = view;
    const t = Math.floor(time);
    const { x, y, target, estimate } = track[t];
    const next = track[t + 1] || track[t];
    const u = x + (next.x - x) * (time - t);
    const v = y + (next.y - y) * (time - t);
    // Scale symbols more slowly than the map on a phone.
    const size = view.size;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.drawImage(background, 0, 0, width, height);
    ctx.translate(margin, margin + field.height);
    ctx.scale(1, -1);
    if (estimate) {
        if (view.previous !== estimate) {
            view.grid.putImageData(estimate.heat, 0, 0);
            view.previous = estimate;
        }
        ctx.drawImage(view.grid.canvas, 0, 0, field.width, field.height);
    }
    ctx.lineCap = ctx.lineJoin = "round";
    function stroke(color, weight) {
        ctx.strokeStyle = color;
        ctx.lineWidth = size * weight;
        ctx.stroke();
    }

    // A solid track is history. Show only the current instruction ahead.
    ctx.beginPath();
    for (let i = 0; i <= t; i++) ctx.lineTo(track[i].x, track[i].y);
    ctx.lineTo(u, v);
    stroke("#102331aa", 3.4);
    stroke("#fff", 1.7);
    const angle = Math.atan2(target.y - v, target.x - u);
    if (t < duration && Math.hypot(target.y - v, target.x - u) > 11 * size) {
        ctx.save();
        ctx.translate(target.x, target.y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.setLineDash([3 * size, 3 * size]);
        ctx.moveTo(-5 * size, 0);
        ctx.lineTo(-Math.hypot(target.y - v, target.x - u), 0);
        stroke("#ffe494", 1.7);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(-5 * size, -3 * size);
        ctx.lineTo(0, 0);
        ctx.lineTo(-5 * size, 3 * size);
        stroke("#ffe494", 1.9);
        ctx.restore();
    }

    // Aircraft, true position and the estimate have distinct silhouettes.
    ctx.save();
    ctx.translate(u, v);
    const previous = track[t - 1] || track[t];
    ctx.rotate(t === duration ? Math.atan2(y - previous.y, x - previous.x) : angle);
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, 5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-5, -5);
    ctx.closePath();
    ctx.fillStyle = "#196ade";
    ctx.fill();
    ctx.strokeStyle = "white";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
    if (estimate) {
        ctx.beginPath();
        ctx.arc(estimate.x, estimate.y, 7.5 * size, 0, 2 * Math.PI);
        stroke("#102e32", 3.8);
        stroke("#73ffeb", 2);
    }
    ctx.save();
    ctx.translate(tag.x, tag.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#ffcd57";
    ctx.beginPath();
    ctx.rect(-3.8 * size, -3.8 * size, 7.6 * size, 7.6 * size);
    ctx.fill();
    stroke("#332405", 1.5);
    ctx.restore();
    const error = estimate ? Math.hypot(estimate.x - tag.x, estimate.y - tag.y) : null;
    const label = error === null ? "Listening" : error.toFixed(1) + " m off";
    if (output.textContent !== label) output.textContent = label;
}

export function mount(host, tiles, motion) {
    const background = terrain(tiles);
    const clock = host.querySelector(".survey-clock");
    const views = Array.from(host.querySelectorAll("canvas"), (canvas) => {
        const grid = document.createElement("canvas");
        grid.width = field.width / cell;
        grid.height = field.height / cell;
        return {
            canvas,
            ctx: canvas.getContext("2d"),
            grid: grid.getContext("2d"),
            output: canvas.parentElement.querySelector("output")
        };
    });
    let tag = { x: 100, y: 120 };
    let pair = compare(tag, 2025, heat);
    let time = duration,
        last,
        frame,
        hold;
    function paint() {
        views.forEach((view, i) => draw(view, background, pair[i], tag, time));
        const stamp = Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0");
        if (clock.textContent !== stamp) clock.textContent = stamp;
    }
    function resize() {
        for (const view of views)
            view.size = Math.min(1.5, Math.max(1, 225 / view.canvas.clientWidth));
        paint();
    }
    function tick(now) {
        if (last == null) last = now;
        if (now - last >= 1000 / 24) {
            time = Math.min(duration, time + (now - last) * 0.02);
            last = now;
            paint();
        }
        if (time === duration) hold = setTimeout(play, 5000);
        else frame = requestAnimationFrame(tick);
    }
    function play() {
        if (time === duration) time = 0;
        last = null;
        paint();
        frame = requestAnimationFrame(tick);
    }
    function stop() {
        cancelAnimationFrame(frame);
        clearTimeout(hold);
    }
    function move(x, y) {
        tag = {
            x: Math.max(0, Math.min(field.width, Math.round(x))),
            y: Math.max(0, Math.min(field.height, Math.round(y)))
        };
        pair = compare(tag, 2025, heat);
        if (host.dataset.running === "true") {
            stop();
            time = field.width / speed;
            play();
        } else paint();
    }
    for (const { canvas } of views) {
        canvas.onclick = (e) => {
            const rect = canvas.getBoundingClientRect();
            move(
                ((e.clientX - rect.left) / rect.width) * width - margin,
                field.height + margin - ((e.clientY - rect.top) / rect.height) * height
            );
        };
        canvas.onkeydown = (e) => {
            const delta = {
                ArrowLeft: [-10, 0],
                ArrowRight: [10, 0],
                ArrowUp: [0, 10],
                ArrowDown: [0, -10]
            }[e.key];
            if (!delta) return;
            e.preventDefault();
            move(tag.x + delta[0], tag.y + delta[1]);
        };
    }
    resize();
    new ResizeObserver(resize).observe(views[0].canvas);
    motion(host, { name: "flight comparison", corner: true, start: play, stop });
}
