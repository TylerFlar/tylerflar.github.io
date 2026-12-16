"use strict";
// Small drawing primitives for the worked examples. A 720 by 320 viewBox
// keeps labels and geometry at the same scale on a phone and a projector.
function mountPlot(create) {
    const root = document.getElementById("demo");
    const get = (s) => root.querySelector(s);
    const canvas = get("canvas"),
        ctx = canvas.getContext("2d");
    const colors = {
        mint: "#85edbd",
        gold: "#ffd17b",
        red: "#ff967d",
        blue: "#82caff",
        paper: "#f2fffc",
        dim: "#9dbebb",
        line: "#42666d",
        bg: "#0b1e23"
    };
    function line(points, color = colors.line, width = 3, dash = []) {
        ctx.beginPath();
        for (const [x, y] of points) ctx.lineTo(x, y);
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.setLineDash([]);
    }
    function rect(x, y, w, h, c, r = 0) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }
    function dot(x, y, r, c) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 2 * Math.PI);
        ctx.fill();
    }
    function text(label, x, y, c = colors.paper, size = 24, align = "center") {
        ctx.fillStyle = c;
        ctx.font = "600 " + size + 'px "Space Grotesk", system-ui, sans-serif';
        ctx.textAlign = align;
        ctx.textBaseline = "middle";
        ctx.fillText(label, x, y);
    }
    const step = get(".demo-step"),
        value = get(".demo-value");
    function status(left, right) {
        if (step && left !== step.textContent) step.textContent = left;
        if (value && right !== value.textContent) value.textContent = right;
    }
    const data = JSON.parse(get(".demo-stage").dataset.samples || "null");
    const model = create({ canvas, ctx, ...colors, line, rect, dot, text, status, data });
    let mode = 0,
        position = 0,
        playing = false,
        request,
        last,
        timer;
    function paint(t) {
        position = Math.max(0, Math.min(model.end, t));
        ctx.setTransform(2, 0, 0, 2, 0, 0);
        ctx.clearRect(0, 0, 720, 320);
        model.draw(position, mode);
    }
    function pause() {
        if (!playing) return;
        playing = false;
        cancelAnimationFrame(request);
        clearTimeout(timer);
        model.stop?.();
        if (model.play) labelAudio();
    }
    function nextPass() {
        mode = (mode + 1) % (model.modes ?? 1);
        paint(0);
        last = undefined;
        request = requestAnimationFrame(tick);
    }
    function tick(now) {
        if (!playing) return;
        // A frame timestamp can predate the click or visibility change that
        // queued it. Measure between frames, including after a resume.
        const elapsed = last === undefined ? 0 : Math.max(0, now - last);
        if (last === undefined || elapsed >= 1000 / 32) {
            last = now;
            paint(model.clock?.() ?? position + (elapsed * (model.speed ?? 1)) / 1000);
        }
        if (position < model.end) request = requestAnimationFrame(tick);
        else if (model.play) pause();
        else timer = setTimeout(nextPass, 1600); // Let the final result sit.
    }
    function start() {
        if (position >= model.end) paint(0);
        model.play?.(position);
        playing = true;
        last = undefined;
        request = requestAnimationFrame(tick);
    }
    const choices = root.querySelectorAll(".demo-modes button");
    function labelAudio() {
        choices.forEach((button, i) => {
            const selected = i === mode && playing;
            button.setAttribute("aria-pressed", selected);
            button.setAttribute("aria-label", (selected ? "Pause " : "Play ") + button.textContent);
        });
    }
    paint(position);
    root.hidden = false;
    document.fonts.ready.then(() => paint(position));
    if (!model.play) {
        inlineMotion(get(".demo-stage"), { name: model.name, start, stop: pause });
        return;
    }
    // Sound is opt-in. A single tap plays the requested version.
    choices.forEach(
        (button, i) =>
            (button.onclick = () => {
                if (i === mode && playing) return pause();
                if (i !== mode) {
                    pause();
                    mode = i;
                    paint(0);
                }
                start();
                labelAudio();
            })
    );
    if ("IntersectionObserver" in window)
        new IntersectionObserver((entries) => {
            if (!entries.at(-1).isIntersecting) pause();
        }).observe(root);
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) pause();
    });
}
