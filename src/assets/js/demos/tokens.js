"use strict";
(() => {
    const root = document.getElementById("demo");
    const input = root.querySelector("input");
    const buttons = root.querySelectorAll("button");
    const output = root.querySelector("output");
    const encoder = new TextEncoder();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const vocab = Array.from({ length: 256 }, (_, i) => [i]);
    const merges = JSON.parse(root.dataset.merges);
    for (const [a, b] of merges) vocab.push([...vocab[a], ...vocab[b]]);
    // Same replacement order as Tokenizer.encode. A merge can only create a
    // pair with a later rule, so one pass over the learned ranks is enough.
    function encode(bytes) {
        let ids = bytes;
        for (let rank = 0; rank < merges.length && ids.length > 1; rank++) {
            const [left, right] = merges[rank];
            const next = [];
            for (let i = 0; i < ids.length; i++) {
                if (ids[i] === left && ids[i + 1] === right) {
                    next.push(rank + 256);
                    i++;
                } else next.push(ids[i]);
            }
            ids = next;
        }
        return ids;
    }
    function label(id) {
        const bytes = vocab[id];
        try {
            return decoder.decode(Uint8Array.from(bytes)).replaceAll(" ", "·");
        } catch {
            // A UTF-8 character can span several tokens.
            return bytes.map((n) => "0x" + n.toString(16).toUpperCase()).join(" ");
        }
    }
    let raw = false;
    function render() {
        const bytes = [...encoder.encode(input.value)];
        const ids = encode(bytes);
        output.replaceChildren(
            ...(raw ? bytes : ids).map((id) => {
                const token = document.createElement("span");
                token.textContent = label(id);
                const tag = document.createElement("small");
                tag.textContent = id;
                token.append(tag);
                return token;
            })
        );
        root.querySelector(".token-count").textContent =
            bytes.length +
            (bytes.length === 1 ? " byte" : " bytes") +
            " · " +
            ids.length +
            (ids.length === 1 ? " token" : " tokens");
        buttons.forEach((b, i) => b.setAttribute("aria-pressed", Boolean(i) === raw));
    }
    input.addEventListener("input", render);
    buttons.forEach(
        (b, i) =>
            (b.onclick = () => {
                raw = Boolean(i);
                render();
            })
    );
    root.hidden = false;
    render();
})();
