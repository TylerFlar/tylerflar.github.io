"use strict";
const { test, expect } = require("./preview");

async function visit(page, slug, selector = "#demo") {
    await page.goto("/projects/" + slug + "/");
    const example = page.locator(selector);
    await example.scrollIntoViewIfNeeded();
    await expect(example).toBeVisible();
    return example;
}

test("the homepage and project index request no demo runtime or media", async ({ page }) => {
    const requests = [];
    page.on("request", (r) => requests.push(new URL(r.url()).pathname));
    for (const path of ["/", "/projects/"]) {
        await page.goto(path);
        await expect(page.locator(".demo,.card video,.card button,.card .demo-play")).toHaveCount(
            0
        );
    }
    expect(requests.filter((path) => /\/demos\/|\/(plot|video)\.js|demos\.css/.test(path))).toEqual(
        []
    );
});

// A compact fingerprint is enough to tell whether the illustration changed.
// Keep the entire pixels in the browser so assertion failures stay readable.
const pixels = (canvas) =>
    canvas.evaluate((c) => {
        const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let hash = 0;
        for (let i = 0; i < data.length; i += 28) hash = (Math.imul(hash, 31) + data[i]) | 0;
        return hash;
    });
async function scrollAway(page, figure) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(figure).not.toBeInViewport();
}

for (const slug of ["fpga-dsp", "graph-isomorphism", "parallel-computing"]) {
    test(
        slug + " starts at frame zero under reduced motion with a single click",
        async ({ page }) => {
            await page.setViewportSize({ width: 900, height: 360 });
            const figure = await visit(page, slug);
            await page.evaluate(() => document.fonts.ready);
            const stage = figure.locator(".motion");
            const canvas = figure.locator("canvas");
            const before = await pixels(canvas);
            await expect(stage).toHaveAttribute("data-running", "false");
            // A browser can timestamp the next frame just before the action that
            // queued it. Force that condition on this very first playback tick.
            await stage.evaluate((el) => {
                const frame = window.requestAnimationFrame.bind(window);
                const before = performance.now() - 6;
                window.requestAnimationFrame = (cb) => {
                    window.requestAnimationFrame = frame;
                    return frame(() => cb(before));
                };
                el.querySelector("button").click();
            });
            await expect(stage).toHaveAttribute("data-running", "true");
            await expect.poll(() => pixels(canvas)).not.toBe(before);
            await stage.locator("button").press("Space");
            await expect(stage).toHaveAttribute("data-running", "false");
            const paused = await pixels(canvas);
            await stage.locator("button").click();
            await expect.poll(() => pixels(canvas)).not.toBe(paused);
            await scrollAway(page, stage);
            await expect(stage).toHaveAttribute("data-running", "false");
        }
    );
}

test("silent figures play in view, suspend offscreen and remember a deliberate pause", async ({
    page
}) => {
    await page.setViewportSize({ width: 390, height: 740 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    for (const slug of [
        "fpga-dsp",
        "graph-isomorphism",
        "parallel-computing",
        "jackdaw",
        "radio-telemetry-tracker",
        "baboons-on-the-move",
        "endoscopic-navigation"
    ]) {
        const figure = await visit(page, slug);
        const stage = figure.locator(".motion");
        await expect(stage).toHaveAttribute("data-running", "true");
        await expect(figure.locator(".demo-player,select")).toHaveCount(0);
        await expect(stage.locator(".motion-toggle")).toHaveCSS("opacity", "0");
        await scrollAway(page, stage);
        await expect(stage).toHaveAttribute("data-running", "false");
        await stage.scrollIntoViewIfNeeded();
        await expect(stage).toHaveAttribute("data-running", "true");
        await stage.locator(".motion-toggle").press("Space");
        await expect(stage).toHaveAttribute("data-running", "false");
        await scrollAway(page, stage);
        await stage.scrollIntoViewIfNeeded();
        await expect(stage).toHaveAttribute("data-running", "false");
    }
});
test("a silent video defers its still and movie and plays without controls on approach", async ({
    page
}) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const requests = [];
    page.on("request", (req) => requests.push(req.url()));
    await page.goto("/projects/baboons-on-the-move/");
    expect(requests.filter((s) => s.includes("/demos/spot"))).toEqual([]);
    const movie = page.locator("#demo video");
    await movie.scrollIntoViewIfNeeded();
    await expect.poll(() => movie.evaluate((v) => v.currentTime)).toBeGreaterThan(0);
    expect(await movie.evaluate((v) => v.muted && v.loop && v.playsInline && !v.controls)).toBe(
        true
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(() => movie.evaluate((v) => v.paused)).toBe(true);
});
test("the music player waits for a listener and plays each choice in one click", async ({
    page
}) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const figure = await visit(page, "music-generation");
    await expect(figure.locator("button[aria-pressed=true]")).toHaveCount(0);
    for (const choice of ["Model repair", "Leave a gap", "Original"]) {
        const canvas = figure.locator("canvas");
        const button = figure.getByRole("button", { name: new RegExp(choice) });
        await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "true");
        const starting = await pixels(canvas);
        await expect.poll(() => pixels(canvas)).not.toBe(starting);
        await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "false");
    }
});

test("the tape keeps the original discard, score and illustrated hand", async ({ page }) => {
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.goto("/projects/jackdaw/");
    expect(requests.filter((s) => /\.tape|arena-player|table\.png/.test(s))).toEqual([]);
    const replay = page.locator("#demo");
    await replay.scrollIntoViewIfNeeded();
    await expect(replay).toHaveClass(/ready/);
    await expect(replay.locator(".arena-hand .arena-face")).toHaveCount(8);
    await expect(replay.locator(".arena-hand .chosen")).toHaveCount(5);
    await expect(replay.locator(".arena-hand .arena-card").first()).toHaveAttribute(
        "aria-label",
        "Jack of Spades"
    );
    await expect(replay.locator(".arena-choice")).toHaveText("Discard 5 cards");
    await replay.locator("input").press("ArrowRight");
    await expect(replay.locator(".arena-action")).toContainText("Play J♠ J♥ J♣ 10♠ 10♦");
    await replay.locator("input").press("End");
    await expect(replay.locator(".arena-chips")).toHaveText("30,078 / 44,000");
    await expect(replay.locator(".arena-result")).toHaveText("14 blinds cleared");
    await expect(replay.locator(".arena-items .arena-item")).toHaveCount(5);
    await replay.locator(".motion-toggle").click();
    await expect(replay.locator(".arena-count")).toHaveText("1 / 130");
});

test("scoring playback reaches the end without an unillustrated beat", async ({ page }) => {
    const replay = await visit(page, "jackdaw");
    await expect(replay).toHaveClass(/ready/);
    await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await page.clock.pauseAt(new Date("2026-01-01T00:00:03Z"));
    await replay.evaluate((el) => {
        const seen = new Set(),
            missed = new Set(),
            scores = new Set();
        new MutationObserver(() => {
            seen.add(el.querySelector("input").value);
            for (const card of el.querySelectorAll(".arena-card")) {
                if (!card.querySelector(".arena-face")?.style.backgroundPosition)
                    missed.add(card.getAttribute("aria-label"));
            }
            scores.add(el.querySelector(".arena-message").textContent);
        }).observe(el, { subtree: true, childList: true });
        el.report = () => [seen.size, missed.size, scores.has("Full House: 360")];
    });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await replay.locator(".motion-toggle").click();
    await page.clock.runFor(360000);
    expect(await replay.evaluate((el) => el.report())).toEqual([130, 0, true]);
    await expect(replay.locator(".arena-count")).toHaveText("130 / 130");
});

test("both versions of the graph stay aligned to the camera", async ({ page }) => {
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.goto("/projects/endoscopic-navigation/");
    expect(requests.filter((s) => /kidney\.bin|\.webm|\.mp4/.test(s))).toEqual([]);
    const cloud = page.locator("#cloud canvas");
    await cloud.scrollIntoViewIfNeeded();
    await expect.poll(() => pixels(cloud)).not.toBe(0);
    const start = await pixels(cloud);
    await cloud.press("ArrowRight");
    await expect.poll(() => pixels(cloud)).not.toBe(start);
    await cloud.press("Home");
    await expect.poll(() => pixels(cloud)).toBe(start);
    const figure = page.locator("#explore");
    const graph = figure.locator(".explore-track");
    await figure.scrollIntoViewIfNeeded();
    await expect(graph.first()).toHaveAttribute("aria-label", /Fork 1, then Dead end/);
    await expect(graph.last()).toHaveAttribute("aria-label", /Fork 1, then Fork 2/);
    const video = figure.locator("video");
    await figure.locator(".motion-toggle").click();
    await expect.poll(() => video.evaluate((v) => v.currentTime)).toBeGreaterThan(0);
    await figure.locator(".motion-toggle").click();
    await video.evaluate((v) => {
        v.currentTime = 2.5;
    });
    await expect(figure.locator("output")).toHaveText("3 openings");
    await expect(graph.first()).toHaveAttribute("aria-label", /Fork 1$/);
    await expect(graph.last()).toHaveAttribute("aria-label", /Fork 1$/);
    await video.evaluate((v) => {
        v.currentTime = 365 / 60;
    });
    await expect(graph.first()).toHaveAttribute("aria-label", /Fork 1, then Dead end/);
    await expect(graph.last()).toHaveAttribute("aria-label", /Fork 1, then Fork 2/);
    await figure.locator(".motion-toggle").click();
    await scrollAway(page, video);
    await expect.poll(() => video.evaluate((v) => v.paused)).toBe(true);
});

test("the ground station can inspect and filter tags and reaches both final counts", async ({
    page
}) => {
    const requests = [];
    page.on("request", (req) => requests.push(req.url()));
    await page.goto("/projects/radio-telemetry-tracker/");
    expect(requests.some((url) => url.includes("/demos/map/"))).toBeFalsy();
    const panel = page.locator("#demo");
    await panel.scrollIntoViewIfNeeded();
    const pins = panel.locator(".gcs-pin:visible");
    await expect(pins).toHaveCount(2);
    await pins.first().click();
    await expect(panel.locator(".gcs-popup")).toContainText("Location estimate");
    await panel.locator('[data-band="124"] input').uncheck();
    await expect(pins).toHaveCount(1);
    await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await page.clock.pauseAt(new Date("2026-01-01T00:00:02Z"));
    await panel.locator(".motion-toggle").click();
    await page.clock.runFor(15300);
    await expect(panel.locator('[data-band="124"] .ping-count')).toHaveText("250");
    await expect(panel.locator('[data-band="512"] .ping-count')).toHaveText("276");
    await page.clock.runFor(2600);
    await expect(panel.locator('[data-band="512"] .ping-count')).not.toHaveText("276");
});

test("the survey reuses the map, and moving the tag can change which route wins", async ({
    page
}) => {
    const requests = [];
    page.on("request", (req) => requests.push(new URL(req.url()).pathname));
    await page.goto("/projects/radio-telemetry-tracker/");
    expect(requests.some((url) => url.endsWith("/survey.mjs"))).toBeFalsy();
    const panel = page.locator("#survey");
    await panel.scrollIntoViewIfNeeded();
    await expect(panel).toHaveAttribute("data-running", "false");
    await expect(panel.locator(".survey-clock")).toHaveText("6:32");
    const errors = panel.locator("output");
    await expect(errors).toHaveText(["7.4 m off", "2.9 m off"]);

    // The 200 by 160 m field has a 20 m margin. Move the tag to (30, 40).
    const maps = panel.locator("canvas");
    await expect(maps).toHaveCount(2);
    const box = await maps.last().boundingBox();
    await page.mouse.click(
        Math.round(box.x + (box.width * 50) / 240),
        Math.round(box.y + (box.height * 140) / 200)
    );
    await expect(errors).toHaveText(["2.1 m off", "2.7 m off"]);
    await maps.first().press("ArrowUp");
    await expect(errors).not.toHaveText(["2.1 m off", "2.7 m off"]);
    await maps.last().press("ArrowDown");
    await expect(errors).toHaveText(["2.1 m off", "2.7 m off"]);
    await expect(panel).toHaveAttribute("data-running", "false");

    await page.locator("#demo").scrollIntoViewIfNeeded();
    await expect(page.locator(".gcs-pin:visible")).toHaveCount(2);
    expect(requests.filter((url) => /\/demos\/map\/\d-\d\.jpg$/.test(url))).toHaveLength(9);
});

test("the two flights share a first pass and a clock on a narrow phone", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await page.clock.pauseAt(new Date("2026-01-01T00:00:02Z"));
    const panel = await visit(page, "radio-telemetry-tracker", "#survey");
    await expect(panel).toHaveAttribute("data-running", "true");
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const maps = panel.locator("canvas");
    const clock = panel.locator(".survey-clock");
    await page.clock.runFor(1750);
    await expect(clock).toHaveText(/^0:3\d$/);
    expect(await pixels(maps.first())).toEqual(await pixels(maps.last()));
    await page.clock.runFor(4500);
    expect(await pixels(maps.first())).not.toEqual(await pixels(maps.last()));
    const pause = panel.getByRole("button", { name: "Pause flight comparison" });
    await pause.click();
    const stopped = await clock.textContent();
    await page.clock.runFor(1000);
    await expect(clock).toHaveText(stopped);
    await panel.getByRole("button", { name: "Play flight comparison" }).click();
    await page.clock.runFor(14500);
    await expect(clock).toHaveText("6:32");
    await expect(panel.locator("output")).toHaveText(["7.4 m off", "2.9 m off"]);
    await scrollAway(page, panel);
    await expect(panel).toHaveAttribute("data-running", "false");
});

test("the foreground comparison shows both measured results at once", async ({ page }) => {
    const mask = await visit(page, "baboons-on-the-move", "#mixture");
    await expect(mask.locator(".mixture-value")).toHaveText(["462 px", "101,400 px"]);
    await expect(mask.locator(".mixture-frame")).toHaveText("Frame 299");
    await mask.locator('button[value="100"]').click();
    await expect(mask.locator(".mixture-frame")).toHaveText("Frame 299");
    await expect(mask.locator("canvas")).toHaveAttribute("aria-label", /^100 Gaussians/);
    await mask.locator('button[value="5"]').click();
    await mask.locator(".motion-toggle").click();
    await expect(mask.locator(".mixture-frame")).not.toHaveText("Frame 299");
    await expect(mask.locator(".mixture-value").first()).not.toHaveText("462 px");
    await expect(mask.locator(".mixture-value").last()).toHaveText("101,400 px");
});

test("the foreground mask itself flips from 5 to 100 and back on the same frame", async ({
    page
}) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 390, height: 740 });
    const mask = await visit(page, "baboons-on-the-move", "#mixture");
    const whitePixels = () =>
        mask.locator("canvas").evaluate((c) => {
            const image = c.getContext("2d").getImageData(0, 0, c.width, c.height);
            let count = 0;
            for (let i = 0; i < image.data.length; i += 4) if (image.data[i] === 255) count++;
            return count;
        });
    const badge = mask.locator(".mixture-mode");
    await expect(badge).toHaveText("5 Gaussians");
    await expect(badge).toHaveText("100 Gaussians");
    await expect(mask.locator(".mixture-frame")).toHaveText("Frame 180");
    expect(await whitePixels()).toEqual(101400);
    await expect(badge).toHaveText("5 Gaussians");
    await expect(mask.locator(".mixture-frame")).toHaveText("Frame 180");
    expect(await whitePixels()).toEqual(1476);
});

test("the digit panel loads on approach and predicts from real input", async ({ page }) => {
    const root = await visit(page, "fpga-dsp", "#digits");
    await root.getByRole("button", { name: "Next miss" }).click();
    await expect(root.locator("output")).toHaveText("5 → predicted 6");
    await root.getByRole("button", { name: "Draw a digit" }).click();
    const r = await root.locator("canvas").boundingBox();
    await page.mouse.move(r.x + 0.48 * r.width, r.y + 0.2 * r.height);
    await page.mouse.down();
    await page.mouse.move(r.x + 0.47 * r.width, r.y + 0.82 * r.height, { steps: 12 });
    await page.mouse.up();
    await expect(root.locator("output")).toHaveText("Prediction 1");
});

test("text examples use the original tokenizer and word weights", async ({ page }) => {
    const tokens = await visit(page, "gpt-from-scratch");
    await tokens.locator("input").fill("Hi, 世界!");
    await expect(tokens.locator("output small")).toHaveText([
        "72",
        "105",
        "261",
        "228",
        "184",
        "150",
        "231",
        "149",
        "140",
        "33"
    ]);
    const words = await visit(page, "ibexicon");
    await expect(words.locator("tbody th").first()).toHaveText("TRACE");
    await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await page.clock.pauseAt(new Date("2026-01-01T00:00:02Z"));
    await words.locator(".motion-toggle").click();
    await page.clock.runFor(3600);
    await expect(words.locator("caption")).toContainText("7 possibilities");
    await expect(words.locator("tbody th").first()).toHaveText("TRACK");
    await page.clock.runFor(3500);
    await expect(words.locator("caption")).toContainText("71 possibilities");
});

test("the comparison figures include all the results without a control bar", async ({ page }) => {
    const bench = await visit(page, "stoatix");
    await expect(bench.locator("circle")).toHaveCount(120);
    await expect(bench.locator(".bench-axis")).toContainText("250");
    await expect(bench.locator(".bench-row").nth(1)).toContainText("125.6");
    for (const slug of ["personal-website", "papyrus", "nlp-from-scratch"]) {
        const panel = await visit(page, slug);
        await expect(panel.locator("button,select,input,script")).toHaveCount(0);
        await expect(page.locator('script[src*="/js/demos/"]')).toHaveCount(0);
    }
    await expect(page.locator(".beam-sample")).toHaveCount(3);
    await expect(page.locator(".beam-sample").first().locator("mark")).toHaveCount(3);
});

test("the input examples still re-rank, normalize and describe real schemas", async ({ page }) => {
    const task = await visit(page, "tasque");
    await expect(task.locator(".memory-selection a:visible").first()).toContainText(
        "Radio Telemetry"
    );
    await task.getByText("Next task").click();
    await expect(task.locator("input")).toHaveValue(/navigation/);
    await expect(task.locator(".memory-selection a:visible").first()).toContainText(/Navigation/i);
    const purchases = await visit(page, "money-engine");
    await expect(purchases.locator("output")).toContainText("Same key");
    await purchases.getByText("Next example").click();
    await expect(purchases.locator("output")).toContainText("seattle");
    const tools = await visit(page, "mcp-servers");
    await expect(tools.locator("optgroup option")).toHaveCount(119);
    await expect(tools.locator(".tool-fields")).toHaveValue("bucket");
    await expect(tools.locator(".tool-argument")).toContainText("unsubmitted");
    await tools.getByLabel("Tool", { exact: true }).selectOption("fitbit/fitbit_sleep_range");
    await expect(tools.locator(".tool-description")).toContainText(/sleep/i);
});

test("the observations and server events advance without a control panel", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const views = await visit(page, "active-perception", "#clermont");
    await expect(views.locator(".observation:visible")).toHaveText("Street");
    await expect(views.locator(".observation:visible")).toHaveText("Turn");
    const feed = await visit(page, "minecord-link");
    await expect(feed.locator(".relay-list")).toContainText("Tulikko");
    await expect(feed.locator(".relay-award")).toBeVisible();
});
