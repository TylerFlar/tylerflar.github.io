"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const yaml = require("js-yaml");
const { answersFromJob } = require("../_resumes/_lib/greenhouse");
const { loadMaster } = require("../_resumes/_lib/load");
const { printableSkills } = require("../_resumes/_lib/budget");

test("CLI only hands over a checked build, and protects the last good copy", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "application-test-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const root = path.join(__dirname, "..");
    // Copy only public inputs. No user applications or contact details.
    for (const file of [
        "src/content/projects",
        "_resumes/data",
        "_resumes/_lib",
        "_resumes/_apply.js",
        "_resumes/_heading.tex",
        "_resumes/_preamble.tex"
    ]) {
        fs.cpSync(path.join(root, file), path.join(dir, file), { recursive: true });
    }
    const apply = (expected, ...args) => {
        const result = spawnSync(process.execPath, ["_resumes/_apply.js", ...args], {
            cwd: dir,
            env: { ...process.env, NODE_PATH: path.join(root, "node_modules") },
            encoding: "utf8"
        });
        const log = result.stdout + result.stderr;
        assert.equal(result.status, expected, log);
        return log;
    };
    const folder = path.join(dir, "_resumes/applications/demo");
    const file = (name) => path.join(folder, name);
    const write = (name, text) => fs.writeFileSync(file(name), text);
    const resume = file("tyler-flar-resume.pdf");
    const letter = file("tyler-flar-cover-letter.pdf");
    apply(0, "new", "demo");
    assert.match(apply(0), /demo  \(Draft\)/);
    const template = yaml.load(fs.readFileSync(file("resume.yaml"), "utf8"));
    const groups = printableSkills(loadMaster());
    assert.deepEqual(
        template.sections.find((section) => section.Skills).Skills,
        Object.entries(groups).map(([key, group]) => ({ [key]: group.items }))
    );
    assert.match(apply(1, "demo"), /over by/);
    assert.equal(fs.existsSync(resume), false);
    assert.match(apply(0), /demo  \(Failed\)/);
    // Reuse the checked, full two-page spec for a portable success case.
    const { off, ...spec } = yaml.load(
        fs.readFileSync(path.join(dir, "_resumes/data/cv.yaml"), "utf8")
    );
    // A reusable resume has no posting or employer. It can seed a normal application.
    const base = "_resume-robotics";
    const baseDir = path.join(dir, "_resumes/applications", base);
    apply(0, "new", base);
    assert.deepEqual(fs.readdirSync(baseDir), ["resume.yaml"]);
    fs.writeFileSync(path.join(baseDir, "resume.yaml"), yaml.dump(spec));
    apply(0, base);
    assert.equal(apply(0, "status", base).trim(), "Ready");
    assert.doesNotMatch(apply(0), /_resume/);
    assert.match(apply(1, "letter", base), /standalone resume/);
    assert.match(apply(1, "new", "_career"), /lowercase/);
    assert.match(apply(1, "new", "_resume-../escape"), /lowercase/);
    apply(0, "new", "demo-robotics", base);
    const copy = path.join(dir, "_resumes/applications/demo-robotics");
    assert.ok(fs.existsSync(path.join(copy, "posting.md")));
    assert.deepEqual(yaml.load(fs.readFileSync(path.join(copy, "resume.yaml"), "utf8")), spec);
    write("resume.yaml", yaml.dump(spec));
    write("posting.md", "# Job\nLink:\n---\nPython.");
    apply(0, "letter", "demo");
    write("cover-letter.md", "---\ncompany: Example\n---\nI loved using your app.\n");
    assert.match(apply(0, "demo"), /1 eligible skills?.*Python/);
    assert.equal(apply(0, "status", "demo").trim(), "Ready");
    assert.ok(fs.existsSync(letter));
    write("posting.md", "# Job\nLink:\nSent: 2026-12-01\n---\nPython.");
    assert.equal(apply(0, "status", "demo").trim(), "Ready");
    write("posting.md", "# Job\nLink:\n---\nPython.");
    const good = fs.readFileSync(resume);
    assert.equal(good.subarray(0, 4).toString(), "%PDF");
    const questions = answersFromJob(
        { questions: [{ label: "Why? (5 characters)", fields: [{ type: "textarea" }] }] },
        { date: "2026-12-01", link: "https://example.org" }
    );
    write("answers.md", questions.replace("\n> ", "\n> too long"));
    assert.match(apply(1, "status", "demo"), /Stale/);
    assert.match(apply(1, "demo"), /over its limit/);
    assert.deepEqual(fs.readFileSync(resume), good);
    assert.match(apply(1, "status", "demo"), /Failed/);
    write("answers.md", questions.replace("\n> ", "\n> yes"));
    write("cover-letter.md", "---\ncompany: Example\n---\n");
    apply(0, "demo");
    assert.equal(fs.existsSync(letter), false);
    fs.appendFileSync(resume, "changed");
    assert.match(apply(1, "status", "demo"), /Stale/);
    write("resume.yaml", "sections: [invalid]");
    apply(1, "demo");
    assert.match(apply(0), /demo  \(Failed\)/);
    assert.ok(!fs.readdirSync(folder).some((name) => name.startsWith(".build-")));
});
