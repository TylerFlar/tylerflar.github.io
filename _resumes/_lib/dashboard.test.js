"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { flow, application } = require("../dashboard/model");
const { projectRows, validated, html } = require("../dashboard/build");
const today = "2026-12-13";
const row = { id: "1", interviews: [], applied: "2026-10-02", channel: "referral" };

test("Sankey counts submissions once and preserves the path through rejections and offers", () => {
    const a = application(
        { ...row, interviews: ["2026-10-10", "2026-11-02"], outcome: "rejected" },
        {},
        today
    );
    const b = application(
        { ...row, id: "2", interviews: ["2026-11-23"] },
        { outcome: "Accepted" },
        today
    );
    const c = application({ ...row, id: "3" }, {}, today);
    assert.equal(c.status, "No reply >35d");
    const { nodes, links } = flow([a, b, c]);
    assert.equal(nodes.find((n) => n.kind === "total").ids.length, 3);
    assert.equal(nodes.find((n) => n.label === "Round 1").ids.length, 2);
    assert.equal(nodes.find((n) => n.kind === "offer").ids.length, 1);
    assert.ok(links.some((l) => l.target === "end/Rejected" && l.source.includes("Round 2")));
    for (const node of nodes) {
        const sum = (edges) => edges.reduce((s, e) => s + e.value, 0);
        if (node.kind !== "source")
            assert.equal(sum(links.filter((l) => l.target === node.id)), node.ids.length);
        if (node.kind !== "outcome")
            assert.equal(sum(links.filter((l) => l.source === node.id)), node.ids.length);
    }
});

test("private snapshots leave out message text and escape HTML in job titles", () => {
    const rows = projectRows(
        "company,title,status,applied_on,response,interviews,outcome,channel\nAcme,</script><x>,applied,2026-12-12,personal correspondence,[],open,cold\n"
    );
    const page = html({ rows, progress: {}, today });
    assert.doesNotMatch(page, /personal correspondence|<\/script><x>/);
    assert.equal(rows[0].reply, "other");
    assert.deepEqual(projectRows(""), []);
});

test("a corrected title or link keeps dashboard edits for the same folder", () => {
    const records =
        "company,title,status,folder,url\nAcme,Role,applied,acme-job,https://example.org";
    const [a] = projectRows(records);
    const [b] = projectRows(records.replace("Role", "Engineer").replace(".org", ".net"));
    assert.equal(a.id, b.id);
});

test("bookings, dispositions and follow-ups can be updated independently", () => {
    const edit = validated(
        { labels: { "2026-12-16": "Screen" }, outcome: "", followUp: today },
        today
    );
    const app = application(row, edit, today);
    assert.equal(app.next, "2026-12-16");
    assert.equal(app.due, true);
    assert.equal(app.rounds[0].label, "Screen");
    assert.throws(() => validated({ ...edit, followUp: "2026-02-31" }, today));
    assert.throws(() => validated({ ...edit, outcome: "Pending?" }, today));
    assert.equal(
        application(
            { ...row, outcome: "rejected", outcomeOn: "2026-12-15" },
            { ...edit, outcome: "Ghosted" },
            "2026-12-16"
        ).status,
        "Rejected"
    );
});
