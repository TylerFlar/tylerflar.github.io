"use strict";

const { test, expect, root } = require("./preview");
const fs = require("node:fs");
const path = require("node:path");
const { projects } = require("../../_resumes/_lib/render-web").render();
const listed = Object.values(projects.byRef).filter((page) => !page.archived);
const unlisted = Object.values(projects.byRef).filter((page) => page.archived);

test("homepage, featured cards, metadata and local CV", async ({ page }, info) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Featured projects" })).toBeVisible();
    const expected = projects.featured;
    const cards = page.locator(".card");
    await expect(cards).toHaveCount(expected.length);
    for (const [i, ref] of expected.entries()) {
        await expect(cards.nth(i)).toHaveAttribute("href", projects.byRef[ref].href);
    }
    await expect(page.locator("nav a[aria-current]")).toHaveText("Home");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://tylerflar.com/"
    );
    expect(
        JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())["@type"]
    ).toBe("Person");
    await page.screenshot({ path: info.outputPath("home.png") });
    await cards.first().click();
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute(
        "content",
        "1200"
    );
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute(
        "content",
        "630"
    );
    await page.getByText("Back to Projects").click();
    await expect(page).toHaveURL(/\/projects\/$/);
    await expect(page.locator('nav[aria-label="Main"] a[aria-current]')).toHaveText("Projects");
    await expect(page.locator("header a[href$='/cv/']")).toHaveCount(1);
    const redirect = fs.readFileSync(path.join(root, "cv/index.html"), "utf8");
    if (process.env.GITHUB_ACTIONS === "true" || fs.existsSync(path.join(root, "cv.pdf"))) {
        expect(redirect).toMatch(/url=\/cv\.pdf/);
        expect(fs.readFileSync(path.join(root, "cv.pdf")).subarray(0, 4).toString()).toBe("%PDF");
    } else {
        expect(redirect).toContain("url=https://tylerflar.com/cv.pdf");
    }
    expect(fs.existsSync(path.join(root, ".well-known/discord"))).toBeTruthy();
    expect(
        fs
            .readdirSync(root, { recursive: true })
            .some((p) => /dashboard|applications|_resumes|\.csv$/.test(p))
    ).toBeFalsy();
});

test("topic buttons filter projects, keep a shareable URL and reset with All", async ({
    page
}, info) => {
    await page.goto("/projects/");
    const filters = page.getByRole("group", { name: "Filter projects by topic" });
    const cards = page.locator(".card:visible");
    await expect(filters.getByRole("button")).toHaveText(["All", ...projects.topics]);
    await expect(filters.getByRole("button").nth(1)).toHaveText("Robotics");
    await expect(page.locator("select,input[type=search],#group-archive")).toHaveCount(0);
    await expect(cards).toHaveCount(listed.length);
    await page.screenshot({ path: info.outputPath("explorer.png") });
    for (const topic of projects.topics) {
        const button = filters.getByRole("button", { name: topic, exact: true });
        await button.press("Enter");
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await expect(filters.locator('[aria-pressed="true"]')).toHaveCount(1);
        const matches = listed.filter((project) => project.topics.includes(topic));
        const paths = await cards.evaluateAll((links) =>
            links.map((link) => new URL(link.href).pathname)
        );
        expect(paths.sort()).toEqual(matches.map((project) => project.href).sort());
        await expect(filters.locator("output")).toHaveText(
            matches.length === 1 ? "1 project" : matches.length + " projects"
        );
        await expect(page.locator(".project-group:visible:not(:has(.card:visible))")).toHaveCount(
            0
        );
    }
    await filters.getByRole("button", { name: "Machine learning" }).click();
    await expect(page).toHaveURL(/topic=Machine\+learning/);
    await page.reload();
    await expect(filters.getByRole("button", { name: "Machine learning" })).toHaveAttribute(
        "aria-pressed",
        "true"
    );
    await expect(cards).toHaveCount(
        listed.filter((project) => project.topics.includes("Machine learning")).length
    );
    await page.screenshot({ path: info.outputPath("filtered.png") });
    await filters.getByRole("button", { name: "All", exact: true }).click();
    await expect(page).toHaveURL("http://portfolio.test/projects/");
    await expect(cards).toHaveCount(listed.length);
    await page.goto("/projects/?view=archive&q=old&tech=old&topic=unknown");
    await expect(page).toHaveURL("http://portfolio.test/projects/");
    await expect(cards).toHaveCount(listed.length);
});

test("unlisted projects keep their direct URLs but have no incoming site links", async ({
    page
}) => {
    const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
    for (const item of listed) expect(sitemap).toContain(item.href);
    for (const item of unlisted) {
        expect(sitemap).not.toContain(item.href);
        const response = await page.goto(item.href);
        expect(response.status()).toBe(200);
        await expect(page.locator("article h1")).toHaveText(item.title);
        await expect(page.getByText("Back to Projects")).toBeVisible();
    }
    const hiddenPaths = new Set(unlisted.map((p) => p.href));
    for (const url of [
        "/",
        "/projects/",
        "/404.html",
        ...Object.values(projects.byRef).map((p) => p.href)
    ]) {
        await page.goto(url);
        const targets = await page.locator('a[href]:not([href^="#"])').evaluateAll((links) =>
            links
                .map((link) => new URL(link.href))
                .filter((url) => ["portfolio.test", "tylerflar.com"].includes(url.hostname))
                .map((url) => url.pathname)
        );
        expect(
            targets.filter((path) => hiddenPaths.has(path)),
            url
        ).toEqual([]);
    }
});

test("system preference, toggle, persistence and blocked storage", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.addInitScript(() =>
        Object.defineProperty(window, "localStorage", {
            get() {
                throw new Error("No storage");
            }
        })
    );
    await page.reload();
    await expect(page.getByRole("button", { name: "Switch to light theme" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("phone layouts fit across the site", async ({ page }, info) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ colorScheme: "dark" });
    const paths = ["/", "/projects/", ...Object.values(projects.byRef).map((p) => p.href)];
    const bad = [];
    for (const p of paths) {
        await page.goto(p);
        const width = await page.evaluate(async () => {
            await document.fonts.ready;
            return document.documentElement.scrollWidth;
        });
        if (width > 360) bad.push([p, width]);
        if (p === "/projects/") await page.screenshot({ path: info.outputPath("mobile.png") });
    }
    expect(bad).toEqual([]);
});

test.describe("without scripting", () => {
    test.use({ javaScriptEnabled: false });
    test("exploration videos and the published run stay available", async ({ page }) => {
        await page.goto("/projects/endoscopic-navigation/");
        await expect(page.locator("#explore .explore-replay")).toBeHidden();
        await expect(page.locator("#demo video[controls]")).toHaveCount(1);
        await expect(page.locator("#explore video[controls]")).toHaveCount(1);
        await expect(page.locator("#cloud")).toBeHidden();
        await expect(page.getByText(/Starting the cut just one frame later/)).toBeVisible();
        await page.goto("/projects/jackdaw/");
        await expect(page.locator("#demo")).toBeHidden();
        await expect(page.getByRole("link", { name: "full Arena replay" })).toBeVisible();
    });
    test("only listed projects appear without JavaScript", async ({ page }) => {
        await page.goto("/projects/");
        await expect(page.locator("#explorer")).toBeHidden();
        await expect(page.locator(".card:visible")).toHaveCount(listed.length);
    });
});
