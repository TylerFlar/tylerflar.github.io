"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { parse } = require("csv-parse/sync");
const { buildSync } = require("esbuild");
const { outcomes, roundNames } = require("./model");

const root = path.resolve(__dirname, "..");
const career = path.join(root, "applications", "_career");
const out = path.join(root, "output", "dashboard.html");
const files = {
    source: path.join(career, "applications.csv"),
    changes: path.join(career, "dashboard.json"),
    out
};
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const date = (value) => String(value || "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Los_Angeles" });

// Read only the records needed for the dashboard. Never copy email text,
// contacts, job descriptions, or internal notes into the HTML.
function projectRows(csv) {
    const rows = parse(csv, { bom: true, columns: true, skip_empty_lines: true });
    const ids = new Set();
    return rows
        .filter((row) => row.status?.trim().toLowerCase() === "applied")
        .map((row) => {
            const applied = date(row.applied_on);
            // Keep edits attached if a role is renamed or the posting URL changes.
            const key = row.folder?.trim()
                ? ["folder", row.folder.trim()]
                : [row.company, row.title, row.url, applied];
            const id = hash(JSON.stringify(key)).slice(0, 24);
            if (ids.has(id))
                throw new Error("Duplicate application. Check the career records before saving.");
            ids.add(id);
            const response = row.response ?? "";
            return {
                id,
                applied,
                company: row.company,
                title: row.title || "Role unspecified",
                location: row.location,
                channel: row.channel?.trim() || "",
                kind: row.kind || "other",
                url: /^https?:\/\//i.test(row.url) ? row.url : "",
                interviews: [...new Set(row.interviews?.match(/\d{4}-\d{2}-\d{2}/g) ?? [])].sort(),
                reply:
                    /['"]status['"]:\s*['"]([a-z_]+)['"]/i.exec(response)?.[1] ||
                    (response.trim() ? "other" : ""),
                replyOn: date(/['"]date['"]:\s*['"]([^'"]+)/.exec(response)?.[1]),
                outcome: row.outcome?.trim().toLowerCase() || "",
                outcomeOn: date(row.outcome_on)
            };
        });
}

function snapshot({ source: file, changes }) {
    const rows = projectRows(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
    const progress = fs.existsSync(changes) ? JSON.parse(fs.readFileSync(changes, "utf8")) : {};
    const day = today();
    return { today: day, rows, progress, revision: hash(JSON.stringify([day, rows, progress])) };
}

function validated(value, today) {
    function checkDate(input) {
        if (
            typeof input !== "string" ||
            !date(input) ||
            !Number.isFinite(Date.parse(input)) ||
            new Date(input).toISOString().slice(0, 10) !== input
        )
            throw new Error("Invalid date");
        return input;
    }
    if (!["", ...outcomes].includes(value.outcome)) throw new Error("Invalid outcome");
    const labels = {};
    for (const [when, label] of Object.entries(value.labels)) {
        if (!roundNames.includes(label)) throw new Error("Unknown stage");
        labels[checkDate(when)] = label;
    }
    return {
        labels,
        asOf: today,
        followUp: value.followUp ? checkDate(value.followUp) : "",
        outcome: value.outcome
    };
}

let template, script;
function html(data, editable = false) {
    template ??= fs
        .readFileSync(path.join(__dirname, "index.html"), "utf8")
        .replace("/* CSS */", () => fs.readFileSync(path.join(__dirname, "style.css"), "utf8"))
        .replace(
            "FONT_DATA",
            fs
                .readFileSync(path.join(root, "../src/assets/fonts/space-grotesk-latin.woff2"))
                .toString("base64")
        );
    script ??= buildSync({
        entryPoints: [path.join(__dirname, "client.js")],
        bundle: true,
        write: false,
        minify: true,
        platform: "browser"
    }).outputFiles[0].text;
    const content = JSON.stringify({ ...data, editable }).replaceAll("<", "\\u003c");
    return template.replace("/* APP */", () => script).replace("DATA_JSON", () => content);
}

function atomic(file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = file + "." + process.pid + ".tmp";
    fs.writeFileSync(temp, text);
    fs.renameSync(temp, file);
}

function generate(paths = files) {
    const data = snapshot(paths);
    atomic(paths.out, html(data));
    return data;
}

// The editor serves only this report on loopback, never a directory.
// Edits live beside the career records. The CSV remains owned by records.py.
function serve(port = 4077, paths = files) {
    const server = http.createServer(async (req, res) => {
        const host = "127.0.0.1:" + server.address().port;
        const origin = "http://" + host;
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
        const stop = (code) => {
            res.statusCode = code;
            res.end();
        };
        try {
            if (req.headers.host !== host) return stop(403);
            if (req.url === "/" && req.method === "GET") {
                res.setHeader("Content-Type", "text/html; charset=utf-8");
                return res.end(html(snapshot(paths), true));
            }
            if (req.url !== "/progress" || req.method !== "POST") return stop(404);
            if (req.headers.origin !== origin || req.headers["content-type"] !== "application/json")
                return stop(403);
            let body = "";
            req.setEncoding("utf8");
            for await (const chunk of req) {
                body += chunk;
                if (body.length > 16384) return stop(413);
            }
            const { id, revision, entry } = JSON.parse(body);
            const data = snapshot(paths);
            if (revision !== data.revision) return stop(409);
            if (!data.rows.some((r) => r.id === id)) return stop(400);
            data.progress[id] = validated(entry, data.today);
            atomic(paths.changes, JSON.stringify(data.progress, null, 2) + "\n");
            const fresh = generate(paths);
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ revision: fresh.revision, entry: fresh.progress[id] }));
        } catch (error) {
            console.error(error.message);
            stop(400);
        }
    });
    return server.listen(port, "127.0.0.1");
}

if (require.main === module) {
    generate();
    console.log("Private dashboard written to " + out);
    if (process.argv.includes("--serve"))
        serve().on("listening", () => console.log("Private editor at http://127.0.0.1:4077"));
}
module.exports = { projectRows, validated, html, serve };
