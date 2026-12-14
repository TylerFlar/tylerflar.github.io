"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadMaster } = require("./load");
const { portfolio } = require("./portfolio");
const { resolveResume } = require("./resume");
const { resolvePublicCv } = require("./cv");
const { loadProjectPages } = require("./pages");
const { standardProblems } = require("./standard");
const { questionLine } = require("./greenhouse");
const { answerLengths } = require("./answers");
const { monthKey } = require("./order");
const { budgetForecast, budgetRows, printableSkills } = require("./budget");
const { postingCoverage } = require("./posting");
const { renderProfiles } = require("./render-profiles");
const master = loadMaster();

test("rewording checks preserve magnitudes, percentages and currency", () => {
    const tryAmount = (amount) =>
        resolveResume(
            {
                sections: [
                    {
                        Experience: {
                            leidos: [
                                {
                                    "doj-monitoring":
                                        "Led a project that saved " + amount + " per year."
                                }
                            ]
                        }
                    }
                ]
            },
            master,
            "amount"
        );
    for (const amount of [
        "$120K",
        "$120,000",
        "USD 120000",
        "$0.12 million",
        "120 thousand dollars"
    ])
        assert.doesNotThrow(() => tryAmount(amount));
    for (const amount of ["$120M", "£120K", "120%", "$120", "$0.12 billion"])
        assert.throws(() => tryAmount(amount), /isn't in master/);
    const change = (percent) =>
        resolveResume(
            {
                sections: [
                    { Publications: { chaser: { note: "Cut interruptions by " + percent + "." } } }
                ]
            },
            master,
            "rate"
        );
    assert.doesNotThrow(() => change("70 percent"));
    assert.throws(() => change("70 million"), /isn't in master/);
});

test("Greenhouse text limits survive the generated answer template", () => {
    for (const label of [
        "Why here? (10 characters)",
        "Why here? 10-character limit",
        "Why here? Character limit: 10",
        "Why here?"
    ]) {
        const line = questionLine({
            label,
            required: true,
            fields: [{ type: "textarea", max_length: 10 }]
        });
        const [answer] = answerLengths(line.replace("> ", "> This is too long."));
        assert.equal(answer.limit, 10);
        assert.equal(answer.length, 17);
    }
});

test("legacy Greenhouse list answers keep their limits and any colons in the text", () => {
    const [answer] = answerLengths("- Why? (5 characters) ✱: One: two");
    assert.equal(answer.limit, 5);
    assert.equal(answer.length, 8);
});

test("the skills cap covers multiple sections", () => {
    const section = {
        kind: "skills",
        groups: [
            { label: "A", items: Array(15) },
            { label: "B", items: Array(14) }
        ]
    };
    assert.match(standardProblems({ sections: [section, section] })[0], /58 skills/);
});

test("placement and the six-month forecast use the same month keys", () => {
    const today = monthKey("2026-12");
    const cv = resolvePublicCv(master);
    const pages = loadProjectPages();
    const changes = budgetForecast(master, cv, pages, { today });
    assert.equal(changes.length, 6);
    assert.equal(changes[0].month, "2027-01");
    assert.equal(changes[5].month, "2027-06");
    assert.ok(changes[1].changes.some((c) => c.includes("leidos")));
    assert.ok(changes[5].changes.some((c) => c.includes("stoatix.md")));
    assert.ok(changes[5].changes.some((c) => c.includes("CUDA")));
    const skills = printableSkills(master, budgetRows(master, { today }));
    assert.deepEqual(
        postingCoverage("Python, Java and WebAssembly", cv, skills).map((s) => s.term),
        ["Python"]
    );
});

test("unlisted pages keep their URLs and leave the featured list and topic buttons", () => {
    const pages = loadProjectPages().map((page) =>
        page.cv === "project/stoatix" ? { ...page, topics: ["A unique topic"] } : page
    );
    const featured = ["project/stoatix", "role/arclab/endonav"];
    const before = portfolio(master, pages, featured, { today: monthKey("2026-12") });
    const later = portfolio(master, pages, featured, { today: monthKey("2027-06") });
    assert.equal(before.byRef[featured[0]].archived, false);
    assert.equal(later.byRef[featured[0]].archived, true);
    assert.equal(later.byRef[featured[0]].href, before.byRef[featured[0]].href);
    assert.deepEqual(before.featured, featured);
    assert.deepEqual(later.featured, [featured[1]]);
    assert.ok(before.topics.includes("A unique topic"));
    assert.ok(!later.topics.includes("A unique topic"));
    assert.throws(
        () =>
            portfolio(
                master,
                pages.map((p) => ({ ...p, draft: p.cv === featured[0] })),
                featured
            ),
        /no published page/
    );
    const files = renderProfiles().files;
    assert.match(files["github-readme.md"], /Featured projects/);
    assert.doesNotMatch(files["github-readme.md"], /\]\(\//);
    assert.match(files["linkedin.md"], /553M/);
});
