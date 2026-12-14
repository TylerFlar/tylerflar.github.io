"use strict";
const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
    testDir: "tests/web",
    outputDir: "_resumes/output/browser-tests",
    workers: 2,
    use: {
        baseURL: "http://portfolio.test",
        viewport: { width: 1366, height: 900 },
        colorScheme: "light",
        reducedMotion: "reduce"
    },
    reporter: "list"
});
