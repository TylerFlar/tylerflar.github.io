"use strict";

const { test, expect } = require("@playwright/test");
const { html, serve } = require("../../_resumes/dashboard/build");
const fs = require("node:fs");
const { once } = require("node:events");
const { pathToFileURL } = require("node:url");

// A synthetic 47-application funnel exercises each outcome without reading
// anyone's job history. Several paths share a screen before they diverge.
function fake(i) {
    const interviewDates = ["2026-11-05", "2026-11-10", "2026-11-15", "2026-11-20", "2026-12-01"];
    const rounds = [22, 9, 4, 3, 2].filter((count) => i < count).length;
    const outcome =
        i === 0
            ? "accepted"
            : i === 1
              ? "declined"
              : i === 2
                ? "withdrawn"
                : i < 19
                  ? "rejected"
                  : i < 32
                    ? "closed"
                    : "ghosted";
    return {
        id: String(i),
        applied: "2026-10-04",
        title: "Software Engineer",
        company: "Example " + i,
        channel: i < 31 ? "cold" : "referral",
        kind: i % 2 ? "software" : "data",
        interviews: interviewDates.slice(0, rounds),
        outcome
    };
}

async function open(page, rows) {
    const progress = Object.fromEntries(
        rows
            .filter((row) => row.interviews.length)
            .map((row) => [row.id, { labels: { "2026-11-05": "Screen" } }])
    );
    const body = html({ rows, progress, today: "2026-12-13" });
    await page.route("http://portfolio.test/", (route) =>
        route.fulfill({ contentType: "text/html", body })
    );
    await page.goto("/");
}

test("diagram counts, keyboard drilldown, filters and offline details", async ({ page }, info) => {
    await open(
        page,
        Array.from({ length: 47 }, (_, i) => fake(i))
    );
    await expect(page.locator("#count")).toHaveText("47");
    await page.screenshot({ path: info.outputPath("tracker.png") });
    await page.getByRole("button", { name: "Referred · 16", exact: true }).press("Enter");
    await expect(page.locator("#count")).toHaveText("16");
    await page.locator("#focus").click();
    await page.getByRole("button", { name: "Offer → Accepted · 1", exact: true }).press("Enter");
    await expect(page.locator("#count")).toHaveText("1");
    await page.locator("#focus").click();
    await page.getByText("Transitions").click();
    await expect(
        page.getByRole("table", { name: "Transitions between application stages" })
    ).toBeVisible();
    await page.getByRole("searchbox").fill("Example 38");
    await page.getByRole("button", { name: "Example 38", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.locator("#edit")).toBeHidden();
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByText("Reset").click();
    await page.getByLabel("Source", { exact: true }).selectOption("Referred");
    await expect(page.locator("#count")).toHaveText("16");
    await page.setViewportSize({ width: 375, height: 840 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test("no applications and no contact data required", async ({ page }) => {
    await open(page, []);
    await expect(page.locator("#diagram")).toContainText("No applications");
    await expect(page.locator("#count")).toHaveText("0");
});

test("editor persists follow-ups and rounds without changing career records", async ({
    page
}, info) => {
    const paths = {
        source: info.outputPath("synthetic.csv"),
        changes: info.outputPath("progress.json"),
        out: info.outputPath("report.html")
    };
    const original =
        "company,title,status,applied_on,interviews,channel\nExample,Developer,applied,2026-12-04,[],cold\nOther,Designer,inbound,2026-11-06,[],inbound\n";
    fs.writeFileSync(paths.source, original);
    const editor = serve(0, paths);
    try {
        await once(editor, "listening");
        const url = "http://127.0.0.1:" + editor.address().port;
        await page.goto(url);
        await expect(page.locator("#count")).toHaveText("1");
        const older = await page.context().newPage();
        await older.goto(url);
        await older.getByText("Example", { exact: true }).click();
        await page.getByText("Example", { exact: true }).click();
        await page.getByText("+ Add round").click();
        await page.getByLabel("Round date").fill("2099-12-18");
        await page.getByLabel("Follow-up date").fill("2000-12-12");
        await page.getByText("Save changes").click();
        await expect(page.locator("#rows")).toContainText("Scheduled");
        await older.getByText("Save changes").click();
        await expect(older.locator("#error")).toContainText("Reload");
        await page.reload();
        await page.getByText("Follow-ups due").click();
        await expect(page.locator("#count")).toHaveText("1");
        await expect(page.locator("#diagram")).toContainText("Screen");
        expect(fs.readFileSync(paths.source, "utf8")).toBe(original);
        await page.goto(pathToFileURL(paths.out).href);
        await expect(page.locator("#rows")).toContainText("Scheduled");
        await expect(page.locator("#mode")).toHaveText("Local snapshot");
    } finally {
        editor.closeAllConnections();
        editor.close();
    }
});
