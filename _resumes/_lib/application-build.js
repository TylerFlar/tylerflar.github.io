"use strict";

// A PDF can exist after a failed build or be a historical copy that was
// already sent. Only a matching receipt certifies a fresh handoff.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { RESUMES_ROOT } = require("./pdflatex");

const RESUME_PDF = "tyler-flar-resume";
const LETTER_PDF = "tyler-flar-cover-letter";
const OUTPUTS = [RESUME_PDF, LETTER_PDF].map((base) => base + ".pdf");
const RECEIPT = ".build.json";

function hash(file) {
    if (!fs.existsSync(file)) return null;
    let bytes = fs.readFileSync(file);
    // Recording a submission does not change the material that went out.
    if (path.basename(file) === "posting.md") {
        bytes = bytes.toString("utf8").replace(/^Sent: \d{4}-\d{2}-\d{2}\r?\n/m, "");
    }
    return createHash("sha256").update(bytes).digest("hex");
}

function inputs(dir) {
    const files = ["resume.yaml", "posting.md", "cover-letter.md", "answers.md", "../contact.yaml"];
    const shared = [
        "data/master.yaml",
        "data/cv.yaml",
        "data/interests.yaml",
        "_preamble.tex",
        "_heading.tex"
    ];
    return JSON.stringify([
        ...files.map((file) => hash(path.join(dir, file))),
        ...shared.map((file) => hash(path.join(RESUMES_ROOT, file)))
    ]);
}

function status(dir) {
    const receipt = path.join(dir, RECEIPT);
    const existing = OUTPUTS.filter((file) => fs.existsSync(path.join(dir, file)));
    if (!fs.existsSync(receipt)) return { state: existing.length ? "Stale" : "Draft" };
    try {
        const saved = JSON.parse(fs.readFileSync(receipt, "utf8"));
        if (saved.inputs === inputs(dir)) {
            if (saved.state === "Failed") return { state: "Failed" };
            if (
                saved.state === "Ready" &&
                existing.includes(OUTPUTS[0]) &&
                existing.length === Object.keys(saved.files).length &&
                existing.every((file) => saved.files[file] === hash(path.join(dir, file)))
            ) {
                return { state: "Ready", files: existing };
            }
        }
    } catch {
        // An interrupted or unreadable receipt cannot certify any outputs.
    }
    return { state: "Stale" };
}

function buildApplication(dir, compile) {
    const before = inputs(dir);
    const receipt = path.join(dir, RECEIPT);
    const staging = fs.mkdtempSync(path.join(dir, ".build-"));
    const save = (data) => {
        const temporary = path.join(staging, RECEIPT);
        fs.writeFileSync(temporary, JSON.stringify({ ...data, inputs: before }, null, 2) + "\n");
        fs.renameSync(temporary, receipt);
    };
    const backups = [];
    const published = [];
    try {
        save({ state: "Failed" });
        compile(staging);
        if (before !== inputs(dir))
            throw new Error("Application changed during the build. Run it again.");
        if (!fs.existsSync(path.join(staging, OUTPUTS[0]))) throw new Error("Missing resume PDF.");
        const files = {};
        for (const file of OUTPUTS) {
            const source = path.join(staging, file);
            const target = path.join(dir, file);
            if (fs.existsSync(target)) {
                // Keep retired letters out of the folder used to attach files.
                const previous = fs.existsSync(source)
                    ? staging
                    : path.join(RESUMES_ROOT, "output", "previous", path.basename(dir));
                fs.mkdirSync(previous, { recursive: true });
                const backup = path.join(previous, Date.now() + "-" + file);
                fs.renameSync(target, backup);
                backups.push({ backup, target });
            }
            if (fs.existsSync(source)) {
                files[file] = hash(source);
                fs.renameSync(source, target);
                published.push(target);
            }
        }
        save({ state: "Ready", files });
        return Object.keys(files);
    } catch (error) {
        for (const target of published) fs.rmSync(target, { force: true });
        for (const { backup, target } of backups.reverse()) fs.renameSync(backup, target);
        throw error;
    } finally {
        fs.rmSync(staging, { recursive: true, force: true });
    }
}

module.exports = { status, buildApplication, RESUME_PDF, LETTER_PDF };
