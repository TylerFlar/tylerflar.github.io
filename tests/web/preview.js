"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { test: base, expect } = require("@playwright/test");
const root = path.resolve(__dirname, "../../docs");

// Serve the exact production output without a network listener or remote services.
const test = base.extend({
    page: async ({ page }, use) => {
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route("**/*", async (route) => {
            const url = new URL(route.request().url());
            if (url.origin !== "http://portfolio.test") return route.abort();
            const file = path.join(
                root,
                url.pathname + (url.pathname.endsWith("/") ? "index.html" : "")
            );
            if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "Missing file" });
            // Native video seeking requires byte ranges even for tiny offline fixtures.
            const ext = path.extname(file);
            const range = route
                .request()
                .headers()
                .range?.match(/^bytes=(\d+)-(\d*)$/);
            if (range && [".webm", ".mp4"].includes(ext)) {
                const data = fs.readFileSync(file);
                const start = Number(range[1]);
                const end = Math.min(
                    data.length - 1,
                    range[2] ? Number(range[2]) : data.length - 1
                );
                if (start > end)
                    return route.fulfill({
                        status: 416,
                        headers: { "Content-Range": "bytes */" + data.length }
                    });
                return route.fulfill({
                    status: 206,
                    body: data.subarray(start, end + 1),
                    contentType: "video/" + ext.slice(1),
                    headers: {
                        "Accept-Ranges": "bytes",
                        "Content-Range": "bytes " + start + "-" + end + "/" + data.length
                    }
                });
            }
            return route.fulfill({ path: file });
        });
        await use(page);
        expect(errors).toEqual([]);
    }
});
module.exports = { test, expect, root };
