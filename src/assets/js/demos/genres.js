"use strict";
(() => {
    const root = document.getElementById("demo");
    const data = JSON.parse(root.dataset.matrices);
    const [model, genre] = root.querySelectorAll("select");
    const labels = Array.from(genre.options, (o) => o.text);
    const chart = root.querySelector("svg");
    const guesses = root.querySelector(".genre-guesses");
    const truth = root.querySelector(".genre-truth");
    function show() {
        const correct = genre.selectedIndex;
        const all = data[model.value][correct];
        const sum = all.reduce((a, b) => a + b);
        const rows = all
            .map((count, i) => ({ label: labels[i], count, match: i === correct }))
            .sort((a, b) => b.count - a.count);
        // Keep the correct bucket visible even when it falls outside the top five.
        const keep = rows.slice(0, 5);
        if (!keep.some((item) => item.match)) keep[4] = rows.find((item) => item.match);
        const remaining = rows.filter((item) => !keep.includes(item));
        keep.push({ label: "Other", count: remaining.reduce((n, item) => n + item.count, 0) });
        const total = document.createElement("strong");
        total.textContent = sum + " " + genre.value;
        truth.replaceChildren(total, "tracks");
        chart.replaceChildren();
        guesses.replaceChildren();
        // Both ends of each ribbon represent the same number of songs.
        const unit = Math.min(134 / sum, 26 / keep[0].count);
        let y = (180 - sum * unit) / 2;
        keep.forEach(({ label, count, match }, index) => {
            const h = count * unit;
            const to = (index + 0.5) * 30 - h / 2;
            const color = match ? "var(--accent)" : "var(--muted)";
            const path = document.createElementNS(chart.namespaceURI, "path");
            path.setAttribute(
                "d",
                "M0 " +
                    y +
                    "H8 C112 " +
                    y +
                    " 128 " +
                    to +
                    " 232 " +
                    to +
                    " h8 v" +
                    h +
                    " h-8 C128 " +
                    (to + h) +
                    " 112 " +
                    (y + h) +
                    " 8 " +
                    (y + h) +
                    " H0Z"
            );
            path.setAttribute("fill", color);
            path.setAttribute("opacity", match ? 1 : 0.44);
            chart.append(path);
            y += h;
            const item = document.createElement("span");
            if (match) item.className = "genre-match";
            item.textContent = label;
            const n = document.createElement("b");
            n.textContent = count;
            item.append(n);
            if (label === "Other")
                item.title = remaining.map((row) => row.label + " " + row.count).join(", ");
            guesses.append(item);
        });
    }
    model.onchange = genre.onchange = show;
    show();
    root.hidden = false;
})();
