"use strict";

const { loadMaster } = require("./_lib/load");
const { resolvePublicCv } = require("./_lib/cv");
const { loadProjectPages } = require("./_lib/pages");
const { budgetForecast } = require("./_lib/budget");

const master = loadMaster();
const months = budgetForecast(master, resolvePublicCv(master), loadProjectPages());
console.log("Next six months assuming current work continues. CV selections are unchanged.");
for (const { month, changes } of months) {
    console.log("\n" + month);
    for (const change of changes.length ? changes : ["No changes"]) console.log("  " + change);
}
