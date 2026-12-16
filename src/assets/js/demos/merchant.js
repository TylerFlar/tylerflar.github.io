"use strict";
(() => {
    const root = document.getElementById("demo");
    const inputs = root.querySelectorAll("input");
    const output = root.querySelector("output");
    let sample = 0;
    const samples = [
        Array.from(inputs, (el) => el.value),
        [inputs[0].value, "CHIPOTLE #1234 SEATTLE WA"],
        ["ANTHROPIC* CLAUDE SUB", "Anthropic Claude Sub 01-26"]
    ];
    // money_engine.finance.normalize_merchant, including its three-word limit.
    function normalize(description) {
        const words = description
            .toUpperCase()
            .replace(/[*#]+/g, " ")
            .replace(/\b\d[\d\/.:\-]*\b/g, " ")
            .replace(/[^A-Z& ]+/g, " ")
            .split(/ +/)
            .filter((w) => w.length > 1 || w === "&");
        if (words.length > 2 && words.at(-1).length === 2) words.pop();
        return words.slice(0, 3).join(" ").toLowerCase();
    }
    function compare() {
        const [a, b] = Array.from(inputs, (input) => normalize(input.value));
        output.textContent =
            !a || !b ? "Type two store names" : a === b ? "Same key · " + a : a + " ≠ " + b;
    }
    inputs.forEach((el) => (el.oninput = compare));
    root.querySelector("button").onclick = () => {
        sample = (sample + 1) % samples.length;
        inputs.forEach((el, j) => (el.value = samples[sample][j]));
        compare();
    };
    compare();
    root.hidden = false;
})();
