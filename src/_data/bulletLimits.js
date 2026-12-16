// Reuse the CV's budget rules. Only the displayed labels and counts are public.
const { loadMaster } = require("../../_resumes/_lib/load.js");
const { budgetRows } = require("../../_resumes/_lib/budget.js");

module.exports = () => {
    const master = loadMaster();
    const now = new Date();
    const start = now.getFullYear() * 12 + now.getMonth();
    const offsets = [0, 12, 24, 36];
    const samples = offsets.map((offset) => budgetRows(master, { today: start + offset }));
    return ["e4e", "resmed", "leidos", "jackdaw", "active-perception"].map((id) => {
        const entries = samples.map((rows) => rows.find((row) => row.entry.id === id));
        const { entry } = entries[0];
        return { name: entry.org || entry.name, counts: entries.map((row) => row.budget) };
    });
};
