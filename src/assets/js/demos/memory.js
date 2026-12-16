"use strict";
(() => {
    const root = document.getElementById("demo");
    const input = root.querySelector("input");
    const samples = [
        input.value,
        "test navigation on simulated kidneys",
        "match the Python reference on an FPGA"
    ];
    const tokens = (s) => new Set(s.toLowerCase().match(/[a-z0-9]+/g));
    // Tasque's select_relevant_excerpt with position_bias=0. The public
    // summaries stand in for the Markdown sections in a memory file.
    const notes = Array.from(root.querySelectorAll(".memory-selection div"), (el) => {
        const section =
            "## " + el.firstElementChild.textContent + "\n" + el.lastElementChild.textContent;
        return { el, terms: tokens(section), length: Array.from(section).length };
    });
    function show() {
        const query = Array.from(tokens(input.value));
        const order = notes
            .map((note) => ({
                note,
                score: query.filter((word) => note.terms.has(word)).length / (query.length || 1)
            }))
            .sort((a, b) => b.score - a.score);
        // The first heading is always retained. Reserve space for Tasque's
        // 63-character omission marker before each additional section.
        let used = "# Projects".length;
        for (const { note } of order) {
            const cost = note.length + 63;
            note.el.hidden = used + cost > 300;
            if (!note.el.hidden) used += cost;
        }
    }
    root.querySelector("button").onclick = () => {
        input.value = samples[(samples.indexOf(input.value) + 1) % samples.length];
        show();
    };
    input.oninput = show;
    show();
    root.hidden = false;
})();
