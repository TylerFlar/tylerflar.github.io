"use strict";
mountPlot(({ line, dot, text, status, paper, dim, mint, gold, blue, bg }) => {
    // The two inputs share no vertex IDs. Assign colors jointly, using only
    // degree, then each vertex's own color and multiset of neighbor colors.
    const edges = [
        [0, 1],
        [0, 2],
        [2, 3],
        [0, 4],
        [4, 5],
        [5, 6],
        [6, 7]
    ];
    const permutation = [3, 5, 0, 2, 7, 1, 4, 6];
    const positions = [
        [138, 134],
        [68, 78],
        [218, 92],
        [297, 113],
        [90, 211],
        [158, 263],
        [247, 247],
        [310, 194]
    ];
    const palette = [mint, gold, blue, "#ff8f85", "#e2abff", "#f4f694", "#6be5ef", "#f6b3d0"];
    const stages = [
        "Two layouts",
        "Count edges",
        "Refine once",
        "Refine twice",
        "Line up the pairs"
    ];
    function solve(order) {
        const second = edges.map((pair) => pair.map((i) => order[i] + 8));
        const adj = Array.from({ length: 16 }, () => []);
        for (const [i, j] of edges.concat(second)) {
            adj[i].push(j);
            adj[j].push(i);
        }
        let colors = adj.map(() => 0);
        const rounds = [colors];
        for (let step = 0; step < 3; step++) {
            const ids = new Map();
            colors = adj.map((neighbors, i) => {
                const signature =
                    colors[i] +
                    "|" +
                    neighbors
                        .map((j) => colors[j])
                        .sort()
                        .join(",");
                if (!ids.has(signature)) ids.set(signature, ids.size);
                return ids.get(signature);
            });
            rounds.push(colors);
        }
        return { rounds, second };
    }
    const solved = solve(permutation);
    function draw(t) {
        const stage = Math.min(Math.floor(t), 4);
        const { rounds, second } = solved,
            colors = rounds[Math.min(stage, 3)];
        let fraction = Math.max(0, Math.min(1, (t - 3.74) / 0.85));
        fraction = fraction * fraction * (3 - 2 * fraction);
        const points = positions.concat(
            positions.map(([x, y], i) => {
                const j = rounds[3].indexOf(rounds[3][8 + i]);
                const [u, v] = positions[j];
                return [360 + x + fraction * (u - x), y + fraction * (v - y)];
            })
        );
        line(
            [
                [360, 24],
                [360, 296]
            ],
            "#315257",
            2,
            [6, 6]
        );
        text("Graph A", 180, 34, dim, 23);
        text("Graph B", 540, 34, dim, 23);
        for (const [a, b] of edges.concat(second))
            line([points[a], points[b]], fraction === 1 ? mint : "#8cb3bd", 4);
        // Each refinement collects the colors of adjacent vertices. Show the
        // two directions on every edge before revealing the new classes.
        if (t > 0 && stage < 3) {
            const part = Math.min(1, (t - stage) / 0.84);
            const mix = (a, b) => a + (b - a) * part;
            for (const [a, b] of edges.concat(second)) {
                const [x, y] = points[a],
                    [u, v] = points[b];
                dot(mix(x, u), mix(y, v), 6, stage ? palette[colors[a]] : mint);
                dot(mix(u, x), mix(v, y), 6, stage ? palette[colors[b]] : mint);
            }
        }
        let pairs = 0;
        for (let i = 0; i < 16; i++) {
            const [x, y] = points[i];
            const unique = colors.filter((c) => c === colors[i]).length === 2;
            if (unique) {
                pairs++;
                dot(x, y, 26, paper);
            }
            dot(x, y, 23, bg);
            dot(x, y, 20, stage ? palette[colors[i]] : dim);
            text(i < 8 ? String.fromCharCode(i + 65) : String(i - 7), x, y + 1, bg, 23);
        }
        status(stages[stage], pairs / 2 + " / 8 pairs");
    }
    return { name: "graph matching", end: 4.65, speed: 0.47, draw };
});
