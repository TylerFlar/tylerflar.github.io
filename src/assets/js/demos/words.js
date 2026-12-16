"use strict";
(async () => {
    const root = document.getElementById("demo");
    const { feedbackPattern, filterCandidatesArray, suggestNext, priors } = await import(
        root.dataset.scoring
    );
    const initial = Object.keys(priors);
    const guesses = ["", "trace", "trade", "traps"];
    let i = 0,
        timer;
    const tbody = root.querySelector("tbody");
    function show(guess) {
        const words = guess
            ? filterCandidatesArray(initial, guess, feedbackPattern(guess, "track"))
            : initial;
        const ranked = suggestNext(
            { words, priors },
            { attemptsLeft: guess ? 4 : 5, attemptsMax: 6 }
        );
        root.querySelector("caption").textContent =
            "TRAIL" +
            (guess ? " + " + guess.toUpperCase() : "") +
            " · " +
            words.length +
            " possibilities left";
        tbody.replaceChildren();
        for (const entry of ranked) {
            const tr = tbody.insertRow();
            const th = document.createElement("th");
            th.scope = "row";
            th.textContent = entry.guess.toUpperCase();
            tr.append(th);
            const info = tr.insertCell(),
                odds = tr.insertCell();
            info.textContent = entry.eig.toFixed(2) + " bits";
            odds.textContent =
                entry.solveProb < 0.001 ? "<0.1%" : (entry.solveProb * 100).toFixed(1) + "%";
            info.style.setProperty("--score", 50 * entry.eig + "%");
            odds.style.setProperty("--score", 100 * entry.solveProb + "%");
        }
    }
    show(guesses[i]);
    root.hidden = false;
    inlineMotion(root, {
        name: "comparison of second guesses",
        start() {
            timer = setInterval(() => {
                i = (i + 1) % guesses.length;
                show(guesses[i]);
            }, 3500);
        },
        stop: () => clearInterval(timer)
    });
})().catch(() => {});
