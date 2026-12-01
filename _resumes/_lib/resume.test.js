"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const yaml = require("js-yaml");
const { loadMaster, resolveCv, validateMaster } = require("./load.js");
const { resolveResume, scaffoldResume } = require("./resume.js");
const { resolvePublicCv, triageProblems } = require("./cv.js");
const { renderResumeTex } = require("./render-tex.js");
const { standardProblems, printedKeys } = require("./standard.js");
const { wordDiff } = require("./word-diff.js");
const { normalizeBulletText } = require("./markup.js");

// Tailored resumes start from the CV: a bare section title prints it as the
// CV does, and a title with entries prints just those, in that order. These
// pin the format and its error messages against the real master.yaml.

const master = loadMaster();
const resolve = (spec) => resolveResume(spec, master, "test");
const ids = (section) => section.entries.map((entry) => entry.id);
const bulletIds = (entry) => (entry.bullets || []).map((bullet) => bullet.id);
const fails = (spec, pattern) => assert.throws(() => resolve(spec), pattern);

test("a bare CV section title prints that section as the CV does", () => {
    const cv = resolveCv(master);
    const resume = resolve({ sections: ["Experience", "Skills"] });
    const cvSection = cv.sections.find((section) => section.title === "Experience");
    assert.deepEqual(ids(resume.sections[0]), ids(cvSection));
    assert.equal(resume.sections[1].groups.length, Object.keys(master.skills).length);
});

test("listed entries print in the listed order with the picked bullets", () => {
    const resume = resolve({
        sections: [{ Projects: { followme: "all", jackdaw: ["validation"] } }]
    });
    const [section] = resume.sections;
    assert.deepEqual(ids(section), ["followme", "jackdaw"]);
    assert.deepEqual(bulletIds(section.entries[1]), ["validation"]);
    // "all" means the CV's bullets: website-only ones stay out.
    const all = section.entries[0].bullets;
    assert.ok(all.length > 0 && all.every((bullet) => !bullet.alt));
});

test("a subproject id takes all of it, and subproject.bullet takes one bullet", () => {
    const [section] = resolve({
        sections: [{ Experience: { e4e: ["lead", "rtt", "baboons.baselines"] } }]
    }).sections;
    const e4e = section.entries[0];
    assert.deepEqual(bulletIds(e4e), ["lead"]);
    assert.deepEqual(
        e4e.subprojects.map((sub) => [sub.id, bulletIds(sub)]),
        [
            ["rtt", ["modernized", "software", "readme", "records"]],
            ["baboons", ["baselines"]]
        ]
    );
});

test("a bullet's other wording prints only when it's picked, and never beside it", () => {
    const [section] = resolve({ sections: [{ Experience: { e4e: "all" } }] }).sections;
    assert.ok(bulletIds(section.entries[0]).includes("lead"));
    assert.ok(!bulletIds(section.entries[0]).includes("lead-zoo"), '"all" prints the original');
    const [picked] = resolve({ sections: [{ Experience: { e4e: ["lead-zoo"] } }] }).sections;
    assert.deepEqual(bulletIds(picked.entries[0]), ["lead-zoo"]);
    fails(
        { sections: [{ Experience: { e4e: ["lead", "lead-zoo"] } }] },
        /"lead-zoo" rewords "lead", so pick one of them/
    );
    // A reworded pick of the original still counts as the original.
    fails(
        { sections: [{ Experience: { e4e: [{ lead: "Led two projects." }, "lead-zoo"] } }] },
        /"lead-zoo" rewords "lead"/
    );
});

test("a role's own bullet can be another wording of a subproject's", () => {
    // E4E's lead-rtt rewords rtt.modernized.
    const [all] = resolve({ sections: [{ Experience: { e4e: "all" } }] }).sections;
    assert.ok(!bulletIds(all.entries[0]).includes("lead-rtt"), '"all" prints the original');
    const [picked] = resolve({
        sections: [{ Experience: { e4e: ["lead-zoo", "lead-rtt", "rtt.software"] } }]
    }).sections;
    assert.deepEqual(bulletIds(picked.entries[0]), ["lead-zoo", "lead-rtt"]);
    fails(
        { sections: [{ Experience: { e4e: ["lead-rtt", "rtt.modernized"] } }] },
        /"lead-rtt" rewords "rtt\.modernized", so pick one of them/
    );
    // The subproject picked whole has the original in it.
    fails({ sections: [{ Experience: { e4e: ["lead-rtt", "rtt"] } }] }, /"lead-rtt" rewords/);
});

test("a role held to one bullet prints one that stands for the whole role", () => {
    const problems = (picks) =>
        standardProblems(resolve({ sections: [{ Experience: { e4e: picks } }] }));
    assert.deepEqual(problems(["lead-rtt"]), []);
    assert.deepEqual(problems(["lead-zoo"]), []);
    assert.deepEqual(problems(["rtt.software"]), [
        "prints e4e with one bullet, rtt.software. A role held to one bullet prints one that stands for the whole role (its oneBullet in master.yaml): pick lead-rtt, lead-zoo, lead-feedback, lead or lead-short, or give the role another bullet"
    ]);
    assert.deepEqual(problems(["rtt.modernized", "rtt.software"]), []);
});

test("a short website bullet can stand in for a role's CV bullets", () => {
    const [section] = resolve({
        sections: [{ Experience: { resmed: ["web-summary"] } }]
    }).sections;
    assert.deepEqual(bulletIds(section.entries[0]), ["web-summary"]);
});

test("a role with no bullets picked resolves to its heading, which the standard holds off", () => {
    const resume = resolve({
        sections: [{ Experience: { leidos: ["doj-monitoring"], cubic: [] } }]
    });
    const [leidos, cubic] = resume.sections[0].entries;
    assert.deepEqual([bulletIds(cubic), cubic.subprojects], [[], []]);
    assert.deepEqual(bulletIds(leidos), ["doj-monitoring"]);
    // Every role prints at least one bullet, as on the CV, so it can't go out.
    assert.deepEqual(standardProblems(resume), [
        "prints cubic with no bullets. A role prints at least one, as on the CV: pick one, or leave the role off"
    ]);
    // Only a role resolves to its heading. A project with nothing picked is an error.
    fails(
        { sections: [{ Projects: { jackdaw: [] } }] },
        /jackdaw: use "all" or a list of bullet ids/
    );
});

test("a title with its kind in parentheses mixes entries from different CV sections", () => {
    const [section] = resolve({
        sections: [{ "Teaching and Research (role)": { ta: "all", arclab: "all" } }]
    }).sections;
    assert.equal(section.title, "Teaching and Research");
    assert.deepEqual(ids(section), ["ta", "arclab"]);
});

test("skills by group key, and coursework can be switched off", () => {
    const resume = resolve({
        coursework: false,
        sections: ["Education", { Skills: ["languages"] }]
    });
    assert.ok(resume.sections[0].entries.every((entry) => !entry.coursework));
    assert.deepEqual(resume.sections[1].groups, [master.skills.languages]);
    const withCourses = resolve({ sections: ["Education"] }).sections[0];
    assert.ok(withCourses.entries.some((entry) => entry.coursework?.length));
});

test("headline, summary and font size reach the .tex", () => {
    const tex = renderResumeTex(
        resolve({
            headline: "Robotics engineer",
            summary: "Short.",
            fontSize: "10pt",
            sections: ["Education"]
        })
    );
    assert.match(tex, /\\documentclass\[letterpaper,10pt\]\{article\}/);
    assert.match(tex, /\\def\\resumeHeadline\{Robotics engineer\}/);
    assert.match(tex, /\\section\{Summary\}/);
    assert.match(tex, /\\def\\resumeDocumentType\{Resume\}/, "the PDF's title says Resume");
    assert.match(tex, /^% AUTO-GENERATED from _resumes\/applications\/test\/resume\.yaml/);
    assert.ok(!tex.includes("\\def\\resumeCompact"), "the full heading by default");
    const compact = renderResumeTex(resolve({ compactHeading: true, sections: ["Education"] }));
    assert.ok(compact.includes("\\def\\resumeCompact{}"), "compactHeading reaches the .tex");
});

test("mistakes fail with what to write instead", () => {
    fails(
        { sections: ["Work History"] },
        /no section called "Work History"\. Use one of Education, Skills, Experience, Projects/
    );
    fails(
        { sections: [{ Projects: { nope: "all" } }] },
        /no project "nope"\. Valid ids: .*jackdaw/
    );
    fails(
        { sections: [{ Projects: { jackdaw: ["nope"] } }] },
        /no bullet or subproject "nope"\. Its bullets: engine/
    );
    fails({ sections: [{ Experience: { e4e: ["rtt.nope"] } }] }, /no bullet "rtt\.nope"/);
    fails({ sections: ["Experience (role)"] }, /needs its entries listed/);
    fails({ sections: [{ Skills: ["nope"] }] }, /no skill group "nope"\. Keys: languages/);
    fails({ sections: ["Education"], summery: "x" }, /unknown key "summery"/);
    fails({ sections: ["Education"], maxPages: 0 }, /maxPages is a whole number of pages, like 1/);
    fails({ sections: ["Education"], maxPages: "one" }, /maxPages is a whole number/);
    fails({ sections: ["Education"], compactHeading: "yes" }, /compactHeading is true or false/);
    fails({ sections: [] }, /needs a sections list/);
    fails(
        {
            sections: [
                { Projects: { jackdaw: "all" } },
                { "Software (project)": { jackdaw: "all" } }
            ]
        },
        /"jackdaw" is in more than one section/
    );
});

// RTT's hardware bullet, reworded to name the drone from the RTT page (the
// Matrice 350) and keep the CV's numbers (about 4 hours, a 20-minute flight).
const RTT_REWORDED =
    "Revived a dormant drone radio-tracking system for the San Diego Zoo Wildlife Alliance, " +
    "flying a new SDR payload on a DJI Matrice 350, so about 4 hours of tracking on foot " +
    "became a 20-minute flight.";

test("a bullet can be reworded for one resume, and the build gets it beside the CV's", () => {
    const resume = resolve({
        sections: [
            {
                Experience: {
                    e4e: ["lead", { "rtt.modernized": RTT_REWORDED }, "rtt.software"]
                }
            }
        ]
    });
    const [rtt] = resume.sections[0].entries[0].subprojects;
    assert.deepEqual(bulletIds(rtt), ["modernized", "software"]);
    assert.equal(rtt.bullets[0].text, RTT_REWORDED);
    assert.match(renderResumeTex(resume), /DJI Matrice 350/);
    const cv = master.index.role.get("e4e").subprojectIndex.get("rtt").bullets[0];
    assert.deepEqual(resume.rewordings, [
        { where: "e4e -> rtt.modernized", cv: normalizeBulletText(cv.text), text: RTT_REWORDED }
    ]);
});

test("a rewording is held to the CV's rules, and its numbers to the record and the project page", () => {
    const reword = (text) => ({ sections: [{ Projects: { jackdaw: [{ validation: text }] } }] });
    fails(
        reword("Built a harness that replays the real game across 9,999 scenarios."),
        /jackdaw -> validation: "9,999" isn't in master\.yaml for jackdaw \(its text and notes\) or on its project page/
    );
    fails(reword("Leveraged a harness that diffs the real game's state."), /"leverage"/);
    fails(reword("Built a harness; it diffs the real game's state."), /a semicolon/);
    fails(reword(`Built ${"a very long harness ".repeat(12)}`), /a bullet is at most 220/);
    const cv = master.index.project.get("jackdaw").bullets.find((b) => b.id === "validation");
    fails(reword(cv.text), /that's the CV's wording already/);
    // One build lists every problem, not just the first.
    assert.throws(
        () => resolve(reword("Leveraged 9,999 scenarios; more.")),
        (error) => ["leverage", "9,999", "semicolon"].every((part) => error.message.includes(part))
    );
    // A number the CV spells out ("two wildlife-tracking projects") can be digits.
    const lead = "Led 2 wildlife-tracking projects and mentored the student teams building them.";
    assert.doesNotThrow(() => resolve({ sections: [{ Experience: { e4e: [{ lead }] } }] }));
});

test("a project's tagline and a paper's note can be reworded too", () => {
    const tagline = "An agent platform built by directing coding agents";
    const note =
        "Contribution: the BLE angle-of-arrival module, from an antenna array's readings to a heading.";
    const resume = resolve({
        sections: [
            { Projects: { tasque: { tagline, bullets: ["experiment"] } } },
            { Publications: { chaser: { note } } }
        ]
    });
    const [tasque] = resume.sections[0].entries;
    assert.equal(tasque.tagline, tagline);
    assert.deepEqual(bulletIds(tasque), ["experiment"]);
    assert.equal(resume.sections[1].entries[0].note, note);
    assert.deepEqual(
        resume.rewordings.map((change) => change.where),
        ["tasque tagline", "chaser note"]
    );
    // Without a bullets key, the map form takes all of them, in their own wording.
    const [entry] = resolve({ sections: [{ Projects: { tasque: { tagline } } }] }).sections[0]
        .entries;
    const cvBullets = master.index.project
        .get("tasque")
        .bullets.filter((b) => !b.alt && b.rewords === undefined);
    assert.deepEqual(bulletIds(entry), bulletIds({ bullets: cvBullets }));
    // A paper's numbers come from the record once its project's page is gone.
    // Its notes hold what FollowMe's page said: the 4×4 array and the 70% result.
    const fromNotes =
        "Contribution: the BLE angle-of-arrival module on a 4×4 antenna array, in a system that cut tracking interruptions by 70%.";
    const reworded = (text) => ({ sections: [{ Publications: { chaser: { note: text } } }] });
    assert.equal(resolve(reworded(fromNotes)).sections[0].entries[0].note, fromNotes);
    fails(
        reworded(fromNotes.replace("70%", "90%")),
        /chaser note: "90%?" isn't in master\.yaml for chaser \(its text and notes\) or on its project page/
    );
});

/**
 * A small record whose project and paper keep other wordings of their tagline
 * and note, held apart from the real master.yaml so these pin the format alone.
 */
function rewordedRecord() {
    return validateMaster({
        sections: [
            { title: "Experience", kind: "role", tracks: ["research"] },
            { title: "Projects", kind: "project" },
            { title: "Publications", kind: "publication" },
            { title: "Education", kind: "education" },
            { title: "Volunteering", kind: "volunteer" },
            { title: "Skills", kind: "skills" }
        ],
        education: [
            {
                id: "ms",
                school: "School",
                degree: "M.S.",
                field: "CS",
                start: "2025-04",
                end: "expected 2027-03"
            }
        ],
        roles: [
            {
                id: "lab",
                org: "Lab",
                title: "Researcher",
                track: "research",
                start: "2025-09",
                end: "2026-06",
                skills: ["Python"],
                bullets: [{ id: "a", text: "Built a rig." }]
            }
        ],
        projects: [
            {
                id: "tool",
                name: "Tool",
                tagline: "Platform that runs agents as jobs",
                start: "2026-01",
                end: "2026-02",
                bullets: [
                    { id: "t", text: "Built a tool." },
                    { id: "u", text: "Tested the tool." }
                ],
                rewordings: [
                    { id: "directed", rewords: "tagline", text: "Platform that ran agents as jobs" }
                ]
            }
        ],
        publications: [
            {
                id: "paper",
                title: "A Paper",
                authors: "**A. Author**",
                venue: "A Venue",
                date: "2026-07",
                note: "Contribution: the module, cutting interruptions by 70%.",
                notes: ["The array was 4×4."],
                rewordings: [
                    {
                        id: "ros",
                        rewords: "note",
                        text: "Contribution: the module in C and C++ (ROS), cutting interruptions by 70%."
                    },
                    {
                        id: "array",
                        rewords: "note",
                        text: "Contribution: the module on a 4×4 array, cutting interruptions by 70%."
                    }
                ]
            }
        ],
        volunteering: [],
        skills: { languages: { label: "Languages", items: ["Python"] } }
    });
}

test("a resume picks master.yaml's other wording of a tagline or note by its id", () => {
    const record = rewordedRecord();
    const build = (spec) => resolveResume(spec, record, "test", { pages: [] });
    const resume = build({
        sections: [
            { Projects: { tool: { tagline: "directed", bullets: ["t"] } } },
            { Publications: { paper: { note: "ros" } } }
        ]
    });
    const [tool] = resume.sections[0].entries;
    const [paper] = resume.sections[1].entries;
    assert.equal(tool.tagline, "Platform that ran agents as jobs");
    assert.deepEqual(bulletIds(tool), ["t"]);
    assert.equal(
        paper.note,
        "Contribution: the module in C and C++ (ROS), cutting interruptions by 70%."
    );
    assert.match(renderResumeTex(resume), /\(ROS\), cutting interruptions/);
    // It's master.yaml's wording, so it isn't a rewording for the build to diff,
    // and it prints as a key of its own, for cv.yaml's off list and the standard.
    assert.deepEqual(resume.rewordings, []);
    assert.deepEqual(
        printedKeys(resume).filter((key) => key.split(".").length > 1),
        ["tool.directed", "tool.t", "paper.ros"]
    );
    // Without a pick, the field prints its own wording.
    const plain = build({ sections: [{ Projects: { tool: "all" } }, "Publications"] });
    assert.equal(plain.sections[0].entries[0].tagline, "Platform that runs agents as jobs");
    assert.equal(
        plain.sections[1].entries[0].note,
        "Contribution: the module, cutting interruptions by 70%."
    );
    // New text is a rewording for this resume alone, as before, held to the
    // record's numbers.
    const inline = build({
        sections: [{ Publications: { paper: { note: "Contribution: the module, in ROS." } } }]
    });
    assert.deepEqual(
        inline.rewordings.map((change) => change.where),
        ["paper note"]
    );
    assert.throws(
        () =>
            build({ sections: [{ Publications: { paper: { note: "Contribution: 90% less." } } }] }),
        /paper note: "90%?" isn't in master\.yaml for paper/
    );
    // An id it doesn't have fails with the ones it does, the other field's too.
    assert.throws(
        () => build({ sections: [{ Publications: { paper: { note: "spot" } } }] }),
        /paper note: master\.yaml has no other wording of its note called "spot"\. Its other wordings of the note: ros, array\./
    );
    assert.throws(
        () => build({ sections: [{ Projects: { tool: { tagline: "ros" } } }] }),
        /tool tagline: master\.yaml has no other wording of its tagline called "ros"\. Its other wordings of the tagline: directed\./
    );
});

test("the CV can pick another wording by id, and has to place every one", () => {
    const record = rewordedRecord();
    const spec = (sections, room = {}) => ({ maxPages: 2, sections, off: { room } });
    const problems = (picks) => triageProblems(record, picks, resolvePublicCv(record, picks));
    const all = ["Experience", "Projects", "Publications", "Education", "Skills"];
    // A bare title prints the original, and leaves each other wording to place.
    const unplaced = problems(spec(all));
    assert.equal(unplaced.length, 1);
    assert.match(
        unplaced[0],
        /not placed yet: tagline rewording "tool\.directed", note rewording "paper\.ros", note rewording "paper\.array"/
    );
    const room = {
        "tool.directed": "Another wording of the tagline.",
        "paper.ros": "Another wording of the note.",
        "paper.array": "Another wording of the note."
    };
    assert.deepEqual(problems(spec(all, room)), []);
    // Picked, it's on the CV, and the CV prints master.yaml's words, so it's
    // no rewording there.
    const picked = [
        "Experience",
        { Projects: { tool: { tagline: "directed" } } },
        { Publications: { paper: { note: "ros" } } },
        "Education",
        "Skills"
    ];
    const cv = resolvePublicCv(record, spec(picked, room));
    assert.equal(cv.sections[1].entries[0].tagline, "Platform that ran agents as jobs");
    assert.match(
        problems(spec(picked, room)).join("\n"),
        /"tool\.directed" is on the CV and in off\.room/
    );
    const { "tool.directed": _, "paper.ros": __, ...rest } = room;
    assert.deepEqual(problems(spec(picked, rest)), []);
    // One cv.yaml holds below the standard, no resume prints.
    const resume = resolveResume(
        { sections: [{ Publications: { paper: { note: "array" } } }] },
        record,
        "test",
        { pages: [] }
    );
    const below = new Map([["paper.array", "Not yet."]]);
    assert.match(standardProblems(resume, { below }).join("\n"), /prints paper\.array, /);
});

test("a new spec starts from the wording the CV picks, and its menu names the others", () => {
    const record = rewordedRecord();
    const picked = {
        maxPages: 2,
        sections: [
            "Experience",
            { Projects: { tool: { tagline: "directed", bullets: ["t"] } } },
            { Publications: { paper: { note: "ros" } } },
            "Education",
            "Skills"
        ]
    };
    const publicCv = resolvePublicCv(record, picked);
    const text = scaffoldResume(record, "test", { publicCv });
    assert.match(
        text,
        /^\s+tool: \{ tagline: directed \}\s+# t, u; directed \(rewords tagline\)$/m
    );
    assert.match(
        text,
        /^\s+paper: \{ note: ros \}\s+# ros \(rewords note\), array \(rewords note\)$/m
    );
    const resume = resolveResume(yaml.load(text), record, "test", { pages: [] });
    const entries = resume.sections.flatMap((section) => section.entries || []);
    assert.equal(entries.find((e) => e.id === "tool").tagline, "Platform that ran agents as jobs");
    // Held below the standard, a wording isn't offered, and the original goes in.
    const below = new Map([["paper.ros", "Not yet."]]);
    assert.match(scaffoldResume(record, "test", { publicCv, below }), /^\s+paper: all\s+# ros/m);
    // With no CV to start from, every entry starts in its own wording.
    assert.match(scaffoldResume(record, "test"), /^\s+tool: all\s+# t, u; directed/m);
});

test("rewording mistakes fail with what to write instead", () => {
    const research = (e4e) => ({ sections: [{ Experience: { e4e } }] });
    fails(
        research([{ rtt: "New wording" }]),
        /e4e -> rtt: that's a whole subproject\. Reword one of its bullets, like rtt\.modernized/
    );
    fails(
        research(["rtt", { "rtt.modernized": RTT_REWORDED }]),
        /"rtt" is picked whole and one bullet at a time/
    );
    fails(research(["lead", "lead"]), /"lead" is picked twice/);
    fails(research([{ lead: " " }]), /e4e -> lead: give the new wording as text/);
    fails(research({ tagline: "x" }), /e4e: use "all" or a list of bullet ids/);
    fails(
        { sections: [{ Projects: { followme: { note: "x" } } }] },
        /a project sets tagline and bullets here, not "note"/
    );
    fails(
        { sections: [{ Publications: { chaser: { tagline: "x" } } }] },
        /a publication sets note here, not "tagline"/
    );
    fails({ sections: [{ Education: { "ucsd-ms": { note: "x" } } }] }, /ucsd-ms: use "all"/);
});

test("a skill group can be trimmed to some of its skills, in the order picked", () => {
    const { languages, cloud } = master.skills;
    const aws = cloud.items.find((item) => item.startsWith("AWS ("));
    const [section] = resolve({
        sections: [{ Skills: ["languages", { cloud: ["docker", "Terraform", "AWS"] }] }]
    }).sections;
    assert.deepEqual(section.groups, [
        languages,
        { ...cloud, items: ["Docker", "Terraform", aws] }
    ]);
    fails(
        { sections: [{ Skills: [{ cloud: ["Kubernetes"] }] }] },
        /-> cloud: no skill "Kubernetes"\. Its skills: AWS \(/
    );
    fails(
        { sections: [{ Skills: [{ cloud: ["Docker", "docker"] }] }] },
        /"Docker" is picked twice/
    );
    fails({ sections: [{ Skills: [{ cloud: [] }] }] }, /list the skills to keep/);
    fails({ sections: [{ Skills: ["cloud", "cloud"] }] }, /"cloud" is listed twice/);
});

test("a skill's parentheses can be trimmed to some of their names, never added to", () => {
    const pick = (awsPick) =>
        resolve({ sections: [{ Skills: [{ cloud: [awsPick] }] }] }).sections[0].groups[0].items;
    assert.deepEqual(pick("AWS (s3, Lambda)"), ["AWS (S3, Lambda)"], "in the order picked");
    assert.deepEqual(pick("AWS"), [master.skills.cloud.items[0]], "a bare name keeps them all");
    fails(
        { sections: [{ Skills: [{ cloud: ["AWS (Lambda, DynamoDB)"] }] }] },
        /-> cloud: "AWS" doesn't list "DynamoDB"\. It lists EC2, Lambda/
    );
    fails(
        { sections: [{ Skills: [{ cloud: ["AWS (S3, s3)"] }] }] },
        /"S3" is picked twice in "AWS"/
    );
    fails(
        { sections: [{ Skills: [{ cloud: ["Docker (Compose)"] }] }] },
        /"Docker" doesn't list "Compose"\. It lists nothing/
    );
});

test("coursework can be trimmed to some courses, by code or by name", () => {
    const carrier = master.education.find((entry) => entry.coursework);
    const [first, second] = carrier.coursework;
    const code = (course) => course.split(" ").slice(0, 2).join(" ");
    const [section] = resolve({
        coursework: [code(second), first],
        sections: ["Education"]
    }).sections;
    const printed = section.entries.find((entry) => entry.coursework);
    assert.deepEqual(printed.coursework, [second, first]);
    fails(
        { coursework: ["CSE 999"], sections: ["Education"] },
        /coursework: no course "CSE 999"\. Its courses: /
    );
    fails({ coursework: ["CSE"], sections: ["Education"] }, /"CSE" matches more than one course/);
    fails(
        { coursework: [code(first)], sections: [{ Skills: ["languages"] }] },
        new RegExp(`coursework comes from ${carrier.id}, which isn't on this resume`)
    );
    fails(
        { coursework: "some", sections: ["Education"] },
        /coursework is true, false or a list of courses to keep/
    );
});

test("a rewording prints as a word diff against the CV", () => {
    assert.equal(
        wordDiff("so about 4 hours of tracking", "so 4 hours of tracking"),
        "so [-about-] 4 hours of tracking"
    );
    assert.equal(
        wordDiff("picking new payload hardware", "picking an SDR"),
        "picking [-new payload hardware-] {+an SDR+}"
    );
    assert.equal(wordDiff("same words", "same words"), "same words");
});

test("a new spec starts as the whole record and builds to it", () => {
    const spec = yaml.load(scaffoldResume(master, "test"));
    const resume = resolve(spec);
    const cv = resolveCv(master);
    const shape = (resolved) =>
        resolved.sections.map((section) => [
            section.title,
            (section.entries || []).map((entry) => [
                entry.id,
                bulletIds(entry),
                (entry.subprojects || []).map((sub) => bulletIds(sub))
            ])
        ]);
    assert.deepEqual(shape(resume), shape(cv));
});

test("a new spec starts within each entry's budget, from the CV's own picks", () => {
    const publicCv = resolvePublicCv(master);
    const budgets = new Map([
        ["role:resmed", 3],
        ["role:e4e", 6],
        ["role:leidos", 4],
        ["role:cubic", 0],
        ["project:jackdaw", 3]
    ]);
    const text = scaffoldResume(master, "test", { budgets, publicCv });
    // The CV prints lead-zoo, so lead stays out, and the budget fills from
    // master.yaml's order after the CV's picks.
    assert.match(text, /^\s+e4e: \[lead-zoo, rtt, baboons\.dataset\]/m);
    // Its menu names each other wording, and the bullets that can stand alone.
    assert.match(
        text,
        /^\s+e4e: .*lead-rtt \(rewords rtt\.modernized\).*; one bullet: lead-rtt, lead-zoo, lead-feedback, lead, lead-short$/m
    );
    assert.match(text, /^\s+resmed: \[docs-toolchain, sql-mcp, usage-analysis\]/m);
    // The CV prints Jackdaw's engine bullet, and a budget of 3 takes the next
    // two in master.yaml's order.
    assert.match(text, /^\s+jackdaw: \[engine, port, interface\]/m);
    assert.ok(!/^\s+cubic:/m.test(text), "an entry out of budget isn't offered");
    assert.match(text, /^\s+leidos: all/m, "an entry within its budget stays whole");
    // And it builds, within every budget.
    const resume = resolve(yaml.load(text));
    assert.deepEqual(
        resume.sections
            .flatMap((section) => section.entries || [])
            .filter((entry) => entry.id === "e4e")
            .map((entry) => [bulletIds(entry), entry.subprojects.map(bulletIds)]),
        [[["lead-zoo"], [["modernized", "software", "readme", "records"], ["dataset"]]]]
    );
});

test("a new spec leaves out what cv.yaml holds below the standard", () => {
    const below = new Map([
        ["aquamesh", "No results yet."],
        ["e4e.baboons", "Weaker."],
        ["tasque.audit", "Weaker."]
    ]);
    const text = scaffoldResume(master, "test", { below });
    assert.ok(!/^\s+aquamesh:/m.test(text), "a held entry isn't offered");
    assert.match(text, /^\s+e4e: \[lead, rtt\]/m, "nor a held subproject");
    assert.match(
        text,
        /^\s+tasque: \[experiment, tools, memory, oversight, model-audit\]/m,
        "nor a held bullet"
    );
    assert.match(text, /^\s+jackdaw: all/m, "the rest stays whole");
    assert.ok(
        !/^#?\s*(headline|summary|fontSize):/m.test(text),
        "no option the standard holds off"
    );
});
