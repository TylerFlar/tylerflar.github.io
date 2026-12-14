"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { compileTex, RESUMES_ROOT } = require("./pdflatex");
const { loadMaster } = require("./load");
const { resolvePublicCv } = require("./cv");
const { renderResumeTex } = require("./render-tex");

// Local builds use only public data. Actions supplies its checked PDF before
// the browser and link tests. No TeX installation is needed to edit the site.
function registerPreview(config, out, site) {
    const actions = process.env.GITHUB_ACTIONS === "true";
    const local = !actions && spawnSync("pdflatex", ["--version"]).status === 0;
    config.addGlobalData("cvHref", actions || local ? "/cv.pdf" : site.url + "/cv.pdf");
    if (!local) return;
    for (const file of ["_preamble.tex", "_heading.tex"])
        config.addWatchTarget("./_resumes/" + file);
    let previous;
    config.on("eleventy.after", () => {
        const target = path.join(out, "cv.pdf");
        const tex = renderResumeTex(resolvePublicCv(loadMaster()));
        const key =
            tex +
            ["_preamble.tex", "_heading.tex"]
                .map((name) => fs.readFileSync(path.join(RESUMES_ROOT, name), "utf8"))
                .join("");
        if (previous === key && fs.existsSync(target)) return;
        const { pdf } = compileTex({
            tex,
            outDir: path.join(RESUMES_ROOT, "output", "preview"),
            base: "cv"
        });
        fs.copyFileSync(pdf, target);
        previous = key;
    });
}
module.exports = { registerPreview };
