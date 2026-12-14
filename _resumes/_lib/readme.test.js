"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const yaml = require("js-yaml");
const path = require("path");
const { STANDARD } = require("./standard.js");
const {
    HOURS_BY_KIND,
    CAREER_SHARE,
    QUARTERS,
    HEADS_UP_MONTHS,
    FIRST_AUTHOR_FTE
} = require("./budget.js");
const { BULLET_MAX } = require("./voice.js");
const { PROFILE_LIMITS, MAX_INTERESTS } = require("./load.js");

// Keep the documented limits in sync across the public guides.
const root = path.join(__dirname, "..", "..");
const readme = ["README.md", "guides/record.md", "guides/site.md", "guides/applications.md"]
    .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
    .join("\n");
const says = (text, what) =>
    assert.ok(readme.includes(text), `Guides should say ${what}: "${text}"`);
const thousands = (count) => count.toLocaleString("en-US");

// A private checkout exposes the local skills to Codex via .agents/skills.
// Parse only front matter and report the filename, never private content.
const skills = path.join(root, ".agents", "skills");
if (fs.existsSync(skills)) {
    test("local career skills have valid discovery metadata", () => {
        for (const name of ["career", "application", "cv"]) {
            const file = path.join(skills, name, "SKILL.md");
            const header = fs.readFileSync(file, "utf8").match(/^---\r?\n([\s\S]+?)\r?\n---\r?\n/);
            assert.ok(header, name + " needs YAML front matter");
            let metadata;
            try {
                metadata = yaml.load(header[1]);
            } catch {
                assert.fail(name + " has invalid YAML front matter");
            }
            assert.equal(metadata.name, name);
            assert.ok(
                typeof metadata.description === "string" && metadata.description.trim(),
                name + " needs a description"
            );
        }
    });
}

test("the guides' standard is the code's", () => {
    says(`- ${STANDARD.fontSize}.`, "the font size");
    says(`- at most ${STANDARD.maxCourses} courses.`, "the course limit");
    says(
        `- at most ${STANDARD.maxSkillsPerGroup} skills in a group and ${STANDARD.maxSkillsPerPage} a page.`,
        "the skill limits"
    );
    says(
        `- full pages, with at most ${STANDARD.maxFreeLines} lines free on the last one.`,
        "how full the last page has to be"
    );
    says(
        `The CV also keeps at least ${STANDARD.cvMinFreeLines} lines free`,
        "the CV's margin for the deploy's TeX"
    );
});

test("the guides' bullet budget is the code's", () => {
    says(
        `The week is ${HOURS_BY_KIND.industry} hours for industry roles, ${HOURS_BY_KIND.research} for research, ` +
            `${HOURS_BY_KIND.teaching} for teaching, volunteering and work for myself, and ${HOURS_BY_KIND.project} for a project`,
        "each kind of work's typical week"
    );
    for (const kind of ["volunteer", "self-employed"]) {
        assert.equal(
            HOURS_BY_KIND[kind],
            HOURS_BY_KIND.teaching,
            "the guide gives them one number"
        );
    }
    says(
        `Under 1/${CAREER_SHARE} of the career earns 1 bullet, 1/${CAREER_SHARE} earns 2`,
        "the share"
    );
    // The guide spells these two out as words.
    assert.equal(QUARTERS, 4, 'the guide says "each whole quarter of the career"');
    says("each whole quarter of the career", "the decay");
    assert.equal(HEADS_UP_MONTHS, 3, 'the guide says "within three months"');
    says("A drop due within three months", "the heads-up");
    says(
        `a first-author paper counts as ${FIRST_AUTHOR_FTE} full-time months of work, and one I'm the k-th author of as ${FIRST_AUTHOR_FTE} over k`,
        "a paper's weight"
    );
});

test("the guides' writing and profile limits are the code's", () => {
    says(`at most ${BULLET_MAX} characters`, "a bullet's length");
    says(
        `headline ${PROFILE_LIMITS.linkedinHeadline}, About ${thousands(PROFILE_LIMITS.linkedinAbout)}, ` +
            `descriptions ${thousands(PROFILE_LIMITS.linkedinDescription)}, GitHub bio ${PROFILE_LIMITS.githubBio}`,
        "each profile field's limit"
    );
    assert.ok(MAX_INTERESTS >= 8, "the interests row takes the 6 to 8 the homepage aims for");
});
