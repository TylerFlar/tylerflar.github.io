"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { findTells, bulletProblems, proseFromMarkdown, findMarkdownTells } = require("./voice.js");
const { loadMaster, loadProfile } = require("./load.js");

// Every surface a reader sees is held to the voice lint: the CV's text, the
// about-me text, and every project page. A failure lists each hit
// with where it is, what it is, and the words around it.

const ROOT = path.join(__dirname, "..", "..");
const PAGE_DIRS = ["projects"].map((dir) => path.join(ROOT, "src", "content", dir));

const report = (hits) =>
    hits.map((hit) => `  ${hit.where}: ${hit.reason} | "${hit.snippet}"`).join("\n");

test("long dashes are tells, except an en dash between numbers", () => {
    assert.equal(findTells("a cue — when vision fails").length, 1);
    assert.equal(findTells("a cue – when vision fails").length, 1);
    assert.equal(findTells("deletes 2–6 bars across MIDI 21–108").length, 0);
});

test("the banned words fire, and their legitimate neighbours don't", () => {
    for (const text of [
        "an honest finding",
        "Honestly, it worked",
        "a dependable platform",
        "genuinely useful",
        "crucially, the gate",
        "the load-bearing part",
        "a nuanced result",
        "a clear-eyed analysis",
        "we delve into",
        "leveraging MCP",
        "utilized the GPU",
        "seamlessly integrated",
        "a cutting-edge model",
        "an innovative design",
        "a game-changer",
        "spearheaded the effort",
        "passionate about robots",
        "thrilled to share",
        "it's worth noting that",
        "not only fast but also small",
        "in today’s world"
    ]) {
        assert.equal(findTells(text).length, 1, `expected one tell in "${text}"`);
    }
    for (const text of [
        "robust human following",
        "joker synergies",
        "a genuine failure",
        "a crucial step",
        "not only that"
    ]) {
        assert.equal(findTells(text).length, 0, `expected no tell in "${text}"`);
    }
});

test("a bullet is one sentence of at most 220 characters, as the CV prints it", () => {
    assert.deepEqual(bulletProblems("Built a thing.", "x"), []);
    // Measured as printed: the closing period the CV adds counts.
    assert.deepEqual(bulletProblems("x".repeat(219), "x"), []);
    assert.match(bulletProblems("x".repeat(220), "x")[0], /221 characters/);
    assert.match(bulletProblems("Built a thing; then another.", "x")[0], /a semicolon/);
    // A bullet says what the work is, not what it isn't.
    assert.match(
        bulletProblems("Built a job queue instead of nine agents.", "x")[0],
        /"instead of"; say what it is/
    );
    assert.match(bulletProblems("Used SQL rather than a script.", "x")[0], /"rather than"/);
    // A link counts only its text, as on the CV.
    const linked = `Built [a thing](https://example.com/${"long/".repeat(60)}).`;
    assert.deepEqual(bulletProblems(linked, "x"), []);
});

test("a CV bullet says ongoing work in the present, not with a gerund", () => {
    assert.match(bulletProblems("Building a navigation system.", "x")[0], /opens with "Building"/);
    assert.match(bulletProblems("**Researching** navigation.", "x")[0], /"Researching"/);
    assert.deepEqual(bulletProblems("Build a navigation system.", "x"), []);
    // A role is described by what was done, teaching included, not by a job title.
    assert.match(
        bulletProblems("Teaching assistant for CSE 142L.", "x")[0],
        /opens with "Teaching"/
    );
    // Words that only look like a gerund, and a website summary, which may use one.
    assert.deepEqual(bulletProblems("Bring up a robot.", "x"), []);
    assert.deepEqual(bulletProblems("Working on navigation.", "x", { alt: true }), []);
});

test("only prose is linted in markdown, and line numbers survive", () => {
    const page = [
        "---",
        'summary: "front matter — skipped here"',
        "---",
        "Some prose.",
        "```python",
        "x = 1  # a comment — in code",
        "```",
        "Inline `code — here` and $a — b$ math, and [a link](https://x.y/—).",
        "$$",
        "y — z",
        "$$",
        "A real tell — here."
    ].join("\n");
    const prose = proseFromMarkdown(page);
    assert.equal(prose.split("\n").length, page.split("\n").length);
    assert.deepEqual(
        findMarkdownTells(page).map((hit) => hit.line),
        [12]
    );
    assert.match(prose, /\[a link\]/);
});

/**
 * The voice lint's hits in a master.yaml record: every bullet, note, tagline,
 * award and the research line, and each other wording of a tagline or note
 * (an entry's `rewordings`), held to its field's rules the way a bullet that
 * rewords another is held to a bullet's.
 */
function recordHits(master) {
    const hits = [];
    const check = (text, where, isBullet, alt = false) => {
        for (const hit of findTells(text)) hits.push({ where, ...hit });
        if (!isBullet) return;
        for (const reason of bulletProblems(text, where, { alt })) {
            hits.push({ where, reason, snippet: text.slice(0, 60) });
        }
    };
    const groups = [
        ["role", master.roles],
        ["project", master.projects],
        ["volunteer", master.volunteering]
    ];
    // Notes don't print, but a rewording can lift from one, so they're held to
    // the same words, as plain text and not as bullets.
    const notes = (entry, where) => {
        for (const [i, note] of (entry.notes || []).entries())
            check(note, `${where} note ${i + 1}`);
    };
    // Another wording of a tagline is plain text, and of a note, a bullet.
    const rewordings = (entry, where) => {
        for (const rewording of entry.rewordings || []) {
            check(
                rewording.text,
                `${where} ${rewording.rewords} rewording ${rewording.id}`,
                rewording.rewords === "note"
            );
        }
    };
    for (const [kind, entries] of groups) {
        for (const entry of entries) {
            notes(entry, `${kind} ${entry.id}`);
            for (const sub of entry.subprojects || []) notes(sub, `${kind} ${entry.id}/${sub.id}`);
            if (entry.tagline) check(entry.tagline, `${kind} ${entry.id} tagline`);
            rewordings(entry, `${kind} ${entry.id}`);
            for (const bullet of entry.bullets || []) {
                check(bullet.text, `${kind} ${entry.id}/${bullet.id}`, true, bullet.alt);
            }
            for (const sub of entry.subprojects || []) {
                for (const bullet of sub.bullets || []) {
                    check(
                        bullet.text,
                        `${kind} ${entry.id}/${sub.id}/${bullet.id}`,
                        true,
                        bullet.alt
                    );
                }
            }
        }
    }
    for (const pub of master.publications) {
        if (pub.note) check(pub.note, `publication ${pub.id} note`, true);
        notes(pub, `publication ${pub.id}`);
        rewordings(pub, `publication ${pub.id}`);
    }
    for (const award of master.awards || []) {
        check(award.name, `award ${award.id} name`);
        if (award.note) check(award.note, `award ${award.id} note`, true);
        rewordings(award, `award ${award.id}`);
    }
    if (master.researchInterests) check(master.researchInterests, "researchInterests");
    return hits;
}

test("master.yaml reads plainly: bullets, notes, taglines, awards, the research line", () => {
    const hits = recordHits(loadMaster());
    assert.equal(hits.length, 0, `master.yaml has ${hits.length} tells:\n${report(hits)}`);
});

test("another wording of a tagline or note is held to that field's rules", () => {
    const record = (project, paper) => ({
        roles: [],
        volunteering: [],
        projects: [{ id: "p", tagline: "Platform for agents", bullets: [], ...project }],
        publications: [{ id: "c", note: "Contribution: the module.", ...paper }]
    });
    const where = (hits) => hits.map((hit) => `${hit.where}: ${hit.reason}`);
    const tagline = (text) =>
        where(recordHits(record({ rewordings: [{ id: "x", rewords: "tagline", text }] })));
    const note = (text) =>
        where(recordHits(record({}, { rewordings: [{ id: "x", rewords: "note", text }] })));
    assert.deepEqual(tagline("Agent platform that ran jobs"), []);
    assert.deepEqual(note("Contribution: the module in C and C++ (ROS)."), []);
    // A tagline's is held to the voice lint.
    assert.match(tagline("A cutting-edge agent platform")[0], /^project p tagline rewording x: /);
    // A note's to the bullet rules too, like the note it rewords.
    assert.match(note("Contribution: the module; and more.")[0], /note rewording x: .*semicolon/);
    assert.match(note(`Contribution: ${"the module ".repeat(25)}`)[0], /at most 220/);
    assert.match(note("Contribution: the module, leveraging ROS.")[0], /note rewording x: /);
});

test("profile.yaml reads plainly", () => {
    const hits = [];
    for (const [key, text] of Object.entries(loadProfile())) {
        for (const hit of findTells(text)) hits.push({ where: key, ...hit });
    }
    assert.equal(hits.length, 0, `profile.yaml has ${hits.length} tells:\n${report(hits)}`);
});

for (const dir of PAGE_DIRS) {
    for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".md"))) {
        const name = `${path.basename(dir)}/${file}`;
        test(`${name} reads plainly`, () => {
            const text = fs.readFileSync(path.join(dir, file), "utf8");
            const hits = findMarkdownTells(text).map((hit) => ({
                where: `line ${hit.line}`,
                ...hit
            }));
            const front = yaml.load(/^---\r?\n([\s\S]*?)\r?\n---/.exec(text)[1]);
            for (const key of ["summary", "role"]) {
                if (typeof front[key] !== "string") continue;
                for (const hit of findTells(front[key])) hits.push({ where: key, ...hit });
            }
            assert.equal(hits.length, 0, `${name} has ${hits.length} tells:\n${report(hits)}`);
        });
    }
}
