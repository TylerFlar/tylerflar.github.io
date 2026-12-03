"use strict";

/**
 * The public CV, /cv.pdf. master.yaml is the record. _resumes/data/cv.yaml
 * picks the pages the CV prints from it, in the same form as an application's
 * resume.yaml (resume.js), minus what the CV doesn't take:
 *
 *   maxPages: 2           required; npm run cv fails if the PDF runs longer
 *   coursework: [...]     optional; the courses to print, by code or name
 *   sections: [...]       which sections, entries and bullets, in order
 *   off: {...}            the entries and bullets it leaves off, and why
 *
 * No headline or summary, since the CV opens on Education, and no compact
 * heading, since it has the full one. No rewording either: the CV prints
 * master.yaml's words, so a better bullet goes in master.yaml, where LinkedIn
 * and the site get it too. It can pick master.yaml's other wordings by id: a
 * bullet that rewords another, or one of a tagline's or note's `rewordings`.
 * LinkedIn and the homepage print what the CV does.
 *
 * `off` is how something new gets placed. Every entry, subproject and bullet
 * in master.yaml is either on the CV or listed there, so a new one fails npm
 * run cv and the tests until someone decides:
 *
 *   room:        up to the standard, left off for space ("id" or "id.bullet": why)
 *   below:       not up to the standard yet, so no resume prints it either
 *
 * Three kinds of thing need no listing. Another wording (a bullet with
 * `rewords:`, or a tagline's or note's `rewordings`) is off unless the CV picks
 * it, since the CV prints one wording of each. Skills and courses print the
 * top of their rank (rank.js), which fails the CV when one it leaves off
 * outranks one it prints, so what's left off is whatever falls below the cut.
 */

const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { resolveResume } = require("./resume.js");
const { ancestors, printedKeys } = require("./standard.js");
const { fail } = require("./fail.js");

const CV_SPEC = path.join(__dirname, "..", "data", "cv.yaml");
const CV_KEYS = ["maxPages", "coursework", "sections", "off"];
const OFF_KEYS = ["room", "below"];

function loadCvSpec(file = CV_SPEC) {
    return yaml.load(fs.readFileSync(file, "utf8"));
}

/** cv.yaml resolved against master.yaml into something render-tex can print. */
function resolvePublicCv(master, spec = loadCvSpec()) {
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
        fail("cv.yaml: expected maxPages, coursework and a sections list");
    }
    for (const key of Object.keys(spec)) {
        if (!CV_KEYS.includes(key)) {
            fail(
                `cv.yaml: the CV doesn't take "${key}". It takes ${CV_KEYS.join(", ")}. ` +
                    "A headline or summary is on no document, and the one-line heading is a resume's."
            );
        }
    }
    if (spec.maxPages === undefined) {
        fail("cv.yaml: set maxPages, the most pages the CV may run to");
    }

    // The off list is bookkeeping (triageProblems); the picks are what prints.
    const picks = Object.fromEntries(Object.entries(spec).filter(([key]) => key !== "off"));
    let cv;
    try {
        // No project pages to read: a rewording fails below either way.
        cv = resolveResume(picks, master, "cv", { pages: [] });
    } catch (error) {
        error.message = error.message.replaceAll('resume "cv"', "cv.yaml");
        throw error;
    }
    if (cv.rewordings.length) {
        const where = cv.rewordings.map((change) => change.where).join(", ");
        fail(`cv.yaml: the CV prints master.yaml's wording, so reword it there (${where})`);
    }
    return {
        ...cv,
        name: "_cv",
        documentType: "CV",
        source: "_resumes/data/cv.yaml",
        regenerate: "node _resumes/_generate.js"
    };
}

/** What cv.yaml holds below the standard: key -> why. No resume prints these. */
function belowStandard(spec = loadCvSpec()) {
    return new Map(Object.entries(spec?.off?.below ?? {}));
}

/** Everything in master.yaml the CV could print, by key, with a name for messages. */
function inventory(master) {
    const items = [];
    // optional: another wording, which is off unless the CV picks it.
    const add = (key, what, optional = false) => items.push({ key, what, optional });
    const collections = [
        ["education", master.education],
        ["role", master.roles],
        ["project", master.projects],
        ["publication", master.publications],
        ["award", master.awards || []],
        ["volunteer", master.volunteering]
    ];
    for (const [kind, list] of collections) {
        for (const entry of list) {
            add(entry.id, `${kind} "${entry.id}"`);
            for (const rewording of entry.rewordings || []) {
                const key = `${entry.id}.${rewording.id}`;
                add(key, `${rewording.rewords} rewording "${key}"`, true);
            }
            for (const bullet of entry.bullets || []) {
                if (!bullet.alt) {
                    const key = `${entry.id}.${bullet.id}`;
                    add(key, `bullet "${key}"`, Boolean(bullet.rewords));
                }
            }
            for (const sub of entry.subprojects || []) {
                add(`${entry.id}.${sub.id}`, `subproject "${entry.id}.${sub.id}"`);
                for (const bullet of sub.bullets || []) {
                    if (bullet.alt) continue;
                    const key = `${entry.id}.${sub.id}.${bullet.id}`;
                    add(key, `bullet "${key}"`, Boolean(bullet.rewords));
                }
            }
        }
    }
    return { items, collections };
}

/**
 * Whether everything in master.yaml is placed: on the CV, or in cv.yaml's off
 * list with why. Returns messages that say what to do; empty when it all is.
 */
function triageProblems(master, spec, cv) {
    const problems = [];
    const off = spec.off ?? {};
    if (typeof off !== "object" || Array.isArray(off)) {
        return ["cv.yaml off: list the entries and bullets the CV leaves out under room and below"];
    }
    for (const key of Object.keys(off)) {
        if (!OFF_KEYS.includes(key)) {
            problems.push(
                `cv.yaml off: "${key}" isn't a list here. Use ${OFF_KEYS.join(" and ")}. ` +
                    "Skills and courses the CV doesn't print need no listing: they fall below the rank's cut"
            );
        }
    }

    // An entry's key is its id alone, so ids have to be unique across master.yaml.
    const { items, collections } = inventory(master);
    const seen = new Map();
    for (const [kind, list] of collections) {
        for (const entry of list) {
            if (seen.has(entry.id)) {
                problems.push(
                    `master.yaml: "${entry.id}" is both a ${seen.get(entry.id)} and a ${kind}. Rename one, so cv.yaml can tell them apart`
                );
            }
            seen.set(entry.id, kind);
        }
    }

    const known = new Set(items.map((item) => item.key));
    const printed = new Set(printedKeys(cv));
    const placed = new Map();
    for (const tier of ["room", "below"]) {
        const list = off[tier] ?? {};
        if (typeof list !== "object" || Array.isArray(list)) {
            problems.push(`cv.yaml off.${tier}: list it as "key: why it's off"`);
            continue;
        }
        for (const [key, why] of Object.entries(list)) {
            if (typeof why !== "string" || !why.trim()) {
                problems.push(`cv.yaml off.${tier} ${key}: say why it's off`);
            }
            if (placed.has(key)) {
                problems.push(
                    `cv.yaml: "${key}" is under both off.${placed.get(key)} and off.${tier}`
                );
            }
            placed.set(key, tier);
            if (!known.has(key)) {
                problems.push(
                    `cv.yaml off.${tier} lists "${key}", which master.yaml doesn't have. Take it out, or fix the key`
                );
            } else if (printed.has(key)) {
                problems.push(
                    `cv.yaml: "${key}" is on the CV and in off.${tier}. It's one or the other`
                );
            }
        }
    }
    const unplaced = items
        .filter((item) => !item.optional && !printed.has(item.key))
        .filter((item) => !ancestors(item.key).some((key) => placed.has(key)))
        .map((item) => item.what);

    if (unplaced.length) {
        problems.push(
            `cv.yaml: not placed yet: ${unplaced.join(", ")}. Put each on the CV under sections, ` +
                "or under off with why: room (up to the standard, no space) or below (not up to it yet). " +
                "The cv skill (.claude/skills/cv) says how to decide."
        );
    }
    return problems;
}

module.exports = { resolvePublicCv, loadCvSpec, belowStandard, triageProblems, CV_SPEC };
