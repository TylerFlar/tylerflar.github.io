"use strict";
mountPlot(({ line, dot, text, ctx, paper, dim, blue, mint, gold, rect }) => {
    const inputs = [
        [4, 3],
        [1, 4],
        [3, -2]
    ];
    const deg = (x) => (x * 180) / Math.PI;
    function rotate([x, y]) {
        let theta = 0;
        const steps = [[x, y, theta]];
        for (let i = 0; i < 14; i++) {
            const sign = y >= 0 ? 1 : -1,
                shift = sign * 2 ** -i;
            [x, y] = [x + shift * y, y - shift * x];
            theta += Math.atan(shift);
            steps.push([x, y, theta]);
        }
        return steps;
    }
    const paths = inputs.map(rotate);
    const signed = (n) => n.toFixed(3) + "°";
    function draw(t, mode) {
        const k = Math.floor(t),
            steps = paths[mode],
            [x, y, theta] = steps[k];
        const target = Math.atan2(inputs[mode][1], inputs[mode][0]);
        const end = (angle, r = 116) => [95 + Math.cos(angle) * r, 160 - Math.sin(angle) * r];
        for (const radius of [58, 116, 174]) {
            ctx.beginPath();
            ctx.arc(95, 160, radius, -1.27, 1.27);
            ctx.strokeStyle = "#244246";
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        line(
            [
                [38, 160],
                [315, 160]
            ],
            dim,
            2
        );
        line(
            [
                [95, 16],
                [95, 304]
            ],
            dim,
            2
        );
        text("x", 323, 158, dim);
        text("y", 70, 28, dim);
        line([[95, 160], end(target, 160)], blue, 4, [6, 5]);
        dot(...end(target, 160), 6, blue);
        const angle = Math.atan2(y, x);
        const progress = (t - k) ** 2 * (3 - 2 * (t - k));
        const next = steps[k + 1] ?? steps[k];
        const shown = angle + (Math.atan2(next[1], next[0]) - angle) * progress;
        const head = end(shown, 160);
        line([[95, 160], head], gold, 5);
        dot(...head, 10, gold);
        dot(95, 160, 6, paper);
        text("Input (" + inputs[mode].join(", ") + ")", 370, 49, blue, 23, "left");
        text(signed(deg(target)), 684, 49, paper, 26, "right");
        text("Sum of turns", 370, 104, gold, 23, "left");
        text(signed(deg(theta)), 684, 104, paper, 26, "right");
        line(
            [
                [370, 144],
                [687, 144]
            ],
            "#345358",
            2
        );
        text("Angle left", 370, 185, dim, 23, "left");
        text(signed(deg(angle)), 684, 185, mint, 26, "right");
        for (let i = 0; i < 14; i++) rect(370 + i * 23, 242, 16, 28, i < k ? mint : "#335055", 3);
    }
    return { name: "CORDIC rotations", end: 14, speed: 1.45, modes: inputs.length, draw };
});
