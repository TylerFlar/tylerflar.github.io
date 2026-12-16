"use strict";
// Local preview of the PlayersCommand result and the server event templates.
(() => {
    const feed = document.querySelector(".relay-preview");
    const [join, command, reply, award, leave] = feed.children;
    const steps = [
        [join, command, reply],
        [command, reply, award],
        [award, leave],
        [leave, command, reply],
        [join]
    ];
    let current = 0,
        timer;
    function render() {
        for (const item of [join, command, reply, award, leave]) {
            item.hidden = !steps[current].includes(item);
        }
        // Move the latest messages to the bottom of the visible conversation.
        for (const item of steps[current]) feed.append(item);
        const list = reply.lastElementChild;
        if (current === 3) list.textContent = "There are no players online.";
        else
            list.replaceChildren(
                "There are 1 player(s) online:",
                document.createElement("br"),
                "Tulikko"
            );
        timer = setTimeout(
            () => {
                current = (current + 1) % steps.length;
                render();
            },
            current === 4 ? 1400 : 3200
        );
    }
    inlineMotion(feed, { name: "server events", start: render, stop: () => clearTimeout(timer) });
})();
