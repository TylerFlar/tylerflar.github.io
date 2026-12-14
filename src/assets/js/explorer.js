"use strict";

(() => {
    const explorer = document.getElementById("explorer");
    const buttons = [...explorer.querySelectorAll("button")];
    const count = explorer.querySelector("output");
    const groups = Array.from(document.querySelectorAll(".project-group"), (section) => ({
        section,
        cards: section.querySelectorAll(".card")
    }));

    function select(topic) {
        for (const button of buttons) {
            button.setAttribute("aria-pressed", button.value === topic);
        }
        let total = 0;
        for (const { section, cards } of groups) {
            let matches = 0;
            for (const card of cards) {
                card.hidden = !!topic && !card.dataset.topics.split("|").includes(topic);
                if (!card.hidden) matches++;
            }
            section.hidden = matches === 0;
            total += matches;
        }
        count.value = total === 1 ? "1 project" : total + " projects";

        const url = new URL(location.href);
        // Older shared URLs can still carry filters that no longer exist.
        for (const key of ["view", "tech", "q"]) url.searchParams.delete(key);
        if (topic) url.searchParams.set("topic", topic);
        else url.searchParams.delete("topic");
        if (url.href !== location.href) history.replaceState(history.state, "", url);
    }

    for (const button of buttons) button.addEventListener("click", () => select(button.value));
    const requested = new URLSearchParams(location.search).get("topic");
    select(buttons.some((button) => button.value === requested) ? requested : "");
    explorer.hidden = false;
})();
