"use strict";
// Only the Arena's reader runs in the article. There is no API or game state to simulate.
(() => {
    const root = document.getElementById("demo");
    const get = (s) => root.querySelector(s);
    const seek = get(".arena-scrub");
    const speed = 2;

    async function readTape() {
        const result = await fetch(root.dataset.tape);
        if (!result.ok) throw Error("Unavailable replay");
        const stream = result.body.pipeThrough(new DecompressionStream("gzip"));
        const [page] = await new Response(stream).json();
        return page.frames;
    }

    async function setup() {
        const [{ player, sceneOf, buildTimeline, START, names }, frames] = await Promise.all([
            import(root.dataset.engine),
            readTape()
        ]);
        const last = frames.length - 1;
        const tiles = JSON.parse(root.dataset.tiles);
        root.style.setProperty("--sheet", 'url("' + root.dataset.atlas + '")');
        function art(el, key) {
            const [x, y] = tiles[key];
            el.style.backgroundPosition = x * 10 + "% " + y * 10 + "%";
        }
        art(get(".arena-back"), "back");
        const [hands, discards] = root.querySelectorAll(".arena-limits b");
        const inspect = get(".arena-inspect");
        function describe(el) {
            inspect.textContent = el?.getAttribute("aria-label") || "";
            inspect.hidden = !el;
        }
        root.addEventListener("pointerover", (event) => {
            const card = event.target.closest(".arena-card");
            if (card) describe(card);
        });
        root.addEventListener("pointerout", (event) => {
            if (event.target.closest(".arena-card")) describe();
        });
        root.addEventListener("focusin", (event) => {
            if (event.target.matches(".arena-card")) describe(event.target);
        });
        root.addEventListener("focusout", () => describe());
        root.addEventListener("click", (event) => {
            const card = event.target.closest(".arena-card");
            if (card) {
                motion.pause();
                describe(card);
            }
        });
        const reduced = matchMedia("(prefers-reduced-motion: reduce)");
        const format = new Intl.NumberFormat("en-US");
        const cards = new Map();
        const rows = ["items", "play", "hand"].map((name) => get(".arena-" + name));
        let state = player(START, { type: "seek", i: 1 });
        let timer;
        seek.max = last;
        function node(text, css) {
            const el = document.createElement("span");
            el.textContent = text;
            el.className = css;
            return el;
        }
        function tile({ card, raised, active, leaving }, price, selected = false) {
            let el = cards.get(card.id);
            if (!el) {
                el = node("", "");
                cards.set(card.id, el);
            }
            el.className = "arena-card";
            const ordinary = card.rank && !card.face_down;
            const label = ordinary
                ? card.rank + " of " + card.suit
                : card.face_down
                  ? "Face down"
                  : names[card.key] || card.key;
            const face = node("", "arena-face");
            face.setAttribute("aria-hidden", "true");
            art(face, card.face_down ? "back" : card.front || card.key);
            el.replaceChildren(face);
            if (!ordinary && !card.face_down) {
                el.classList.add("arena-item");
                if (price) el.append(node("$" + card.cost, "arena-price"));
            }
            if (card.debuff) el.classList.add("debuff");
            if (card.edition) el.classList.add(card.edition);
            el.setAttribute("role", "img");
            el.setAttribute(
                "aria-label",
                label +
                    (card.debuff ? " · Debuffed" : "") +
                    (card.edition ? " · " + card.edition : "") +
                    (price ? " · $" + card.cost : "")
            );
            el.tabIndex = ordinary || card.face_down ? -1 : 0;
            if (raised || selected) el.classList.add("raised");
            if (selected) el.classList.add("chosen");
            if (active) el.classList.add("active");
            if (leaving) el.classList.add("leaving");
            return el;
        }

        function paint() {
            const { i, beats, beat } = state;
            describe();
            const scene = beats?.[beat].scene || sceneOf(frames[i]);
            const { hud, frame, zones, phase, banner, popups } = scene;
            const before = new Map();
            if (!reduced.matches && beats) {
                for (const el of root.querySelectorAll(".arena-card"))
                    before.set(el, el.getBoundingClientRect());
            }
            const current = Object.values(frame.blinds || {}).find((b) => b.status === "SELECT");
            const goal = frame.blind?.chips || (phase === "blind_select" && current?.score);
            get(".arena-round").textContent = "Ante " + hud.ante + " · R" + hud.round;
            get(".arena-blind").textContent =
                {
                    shop: "Shop",
                    pack_opening: "Pack",
                    game_over: "Game over",
                    blind_select: current?.name
                }[phase] ||
                frame.blind?.name ||
                "";
            get(".arena-money").textContent = "$" + hud.dollars;
            get(".arena-chips").textContent = goal
                ? format.format(hud.score) + " / " + format.format(goal)
                : "";
            hands.textContent = hud.hands;
            discards.textContent = hud.discards;
            get(".arena-stock b").textContent = frame.deck_size;
            const hand = hud.hand;
            const message = get(".arena-message");
            message.replaceChildren();
            if (banner) message.append(node(banner, "arena-bonus"));
            else if (hand)
                message.append(
                    node(hand.name, ""),
                    node(hand.chips, "chips"),
                    node("×", ""),
                    node(hand.mult, "mult")
                );
            for (const p of popups) message.append(node(p.text, p.tone));
            const [move, which] = (!beats && frame.action) || [];
            const choosing = move === "Discard" || move === "PlayHand";
            const items = [...zones.jokers, ...zones.consumables];
            const market = [...zones.shop, ...zones.boosters, ...zones.vouchers];
            rows[0].replaceChildren(...items.map((s) => tile(s, false)));
            if (!items.length) rows[0].append(node("Red Deck  ·  White Stake", "arena-agent"));
            if (phase === "shop" || phase === "pack_opening") {
                rows[1].replaceChildren(
                    ...(phase === "shop" ? market : zones.pack).map((s) => {
                        const picked = {
                            BuyCard: zones.shop,
                            OpenBooster: zones.boosters,
                            PickPackCard: zones.pack
                        }[move]?.[which];
                        return tile(s, phase === "shop", s === picked);
                    })
                );
            } else if (phase === "blind_select") {
                rows[1].replaceChildren(
                    ...Object.values(frame.blinds).map((b) =>
                        node(
                            b.name + " · " + format.format(b.score),
                            "arena-target" + (b.status === "SELECT" ? " selected" : "")
                        )
                    )
                );
            } else if (phase === "round_eval") {
                rows[1].replaceChildren(
                    node("Round cleared  ·  " + format.format(hud.score), "arena-result")
                );
            } else if (phase === "game_over") {
                rows[1].replaceChildren(node("14 blinds cleared", "arena-result"));
            } else if (choosing) {
                const count = which.length;
                const verb = move === "Discard" ? "Discard" : "Play";
                rows[1].replaceChildren(
                    node(verb + " " + count + " card" + (count === 1 ? "" : "s"), "arena-choice")
                );
            } else rows[1].replaceChildren(...zones.play.map((s) => tile(s, false)));
            rows[2].replaceChildren(
                ...zones.hand.map((s, index) => tile(s, false, choosing && which.includes(index)))
            );
            if (phase === "shop" || phase === "pack_opening" || !zones.hand.length) {
                rows[2].replaceChildren();
                rows[2].hidden = true;
            } else rows[2].hidden = false;
            const action = frame.description;
            get(".arena-action").textContent = action
                ? (beats ? "" : "Next · ") + action
                : "End of run";
            get(".arena-count").textContent = i + " / " + last;
            seek.value = i;
            seek.setAttribute(
                "aria-valuetext",
                "Action " + i + " of " + last + ". " + (action || "End of run")
            );
            if (before.size) {
                const duration = Math.min(210, beats[beat].ms * 0.9) / speed;
                for (const el of root.querySelectorAll(".arena-card")) {
                    const old = before.get(el);
                    const now = el.getBoundingClientRect();
                    if (!old) el.animate([{ opacity: 0, translate: "0 .5rem" }, {}], { duration });
                    else if (old.x !== now.x || old.y !== now.y) {
                        el.animate(
                            [{ translate: old.x - now.x + "px " + (old.y - now.y) + "px" }, {}],
                            { duration, easing: "ease-out" }
                        );
                    }
                }
            }
        }

        function dispatch(type, options) {
            clearTimeout(timer);
            state = player(state, { type, ...options });
            if (state.i === last && state.playing) state = player(state, { type: "pause" });
            paint();
            if (!state.playing) {
                if (state.i === last) motion.pause();
                return;
            }
            const duration = state.beats?.[state.beat].ms;
            if (duration) timer = setTimeout(() => dispatch("tick"), duration / speed);
            else
                timer = setTimeout(
                    () => {
                        if (reduced.matches) dispatch("seek", { i: state.i + 1 });
                        else
                            dispatch("animate", {
                                beats: buildTimeline(frames[state.i], frames[state.i + 1])
                            });
                    },
                    (reduced.matches ? 1200 : 610) / speed
                );
        }
        function jump(i) {
            state = player(state, { type: "pause" });
            dispatch("seek", { i: Math.min(i, last) });
        }
        paint();
        let opening = true;
        const motion = inlineMotion(get(".arena-table"), {
            name: "Jackdaw Arena replay",
            corner: true,
            start() {
                if (state.i === last) jump(0);
                // Keep the opening decision in view before the first discard.
                if (opening)
                    timer = setTimeout(() => {
                        opening = false;
                        dispatch("play");
                    }, 1450);
                else dispatch("play");
            },
            stop() {
                clearTimeout(timer);
                if (state.playing) dispatch("pause");
            }
        });
        seek.oninput = () => {
            motion.pause();
            opening = false;
            jump(Number(seek.value));
        };
        root.classList.add("ready");
    }
    function load() {
        setup().catch(() => {
            root.hidden = true;
        }); // The original Arena link is always in the text.
    }
    if ("IntersectionObserver" in window) {
        const target = root;
        const watch = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) return;
                watch.disconnect();
                load();
            },
            { rootMargin: "420px" }
        );
        watch.observe(target);
    } else load();
})();
