"use strict";

// Shared by the offline report, editor and tests. A round means a logged date,
// including future bookings. Only the user can label a round as a screen, etc.
const outcomes = [
    "Rejected",
    "Closed",
    "Withdrawn",
    "Ghosted",
    "Offer pending",
    "Accepted",
    "Declined"
];
const roundNames = ["Screen", "Coding challenge", "Hiring manager", "Interview", "Final round"];
const channels = {
    cold: "Direct",
    referral: "Referred",
    former_employer: "Former employer",
    inbound: "Inbound"
};
const age = (now, date) => (Date.parse(now) - Date.parse(date)) / 86400000;

function currentStatus(row, progress, today, next, interviewed) {
    // A newer employer outcome supersedes the disposition in the editor.
    if (progress.outcome && !(row.outcomeOn > progress.asOf)) return progress.outcome;
    const recorded = outcomes.find((value) => value.toLowerCase() === row.outcome);
    if (recorded) return recorded;
    if (row.reply === "rejected") return "Rejected";
    if (next) return "Scheduled";
    if (interviewed) return "In progress";
    if (row.reply) return "Replied";
    return age(today, row.applied) > 35 ? "No reply >35d" : "Waiting";
}

function application(row, progress, today) {
    const rounds = [...new Set([...row.interviews, ...Object.keys(progress.labels ?? {})])]
        .sort()
        .map((date, i) => ({ date, label: progress.labels?.[date] || "Round " + (i + 1) }));
    const next = rounds.find((r) => r.date >= today);
    const interview = !!rounds.length || row.reply === "interview_request";
    const status = currentStatus(row, progress, today, next, interview);
    const offer = ["Offer pending", "Accepted", "Declined"].includes(status);
    const source = channels[row.channel] || "Unspecified";
    return {
        ...row,
        source,
        status,
        rounds,
        interview,
        offer,
        progress,
        replied: !!row.reply || interview || offer || status === "Rejected",
        next: outcomes.includes(status) ? "" : (next?.date ?? ""),
        followUp: progress.followUp || "",
        due: !!progress.followUp && progress.followUp <= today
    };
}

function steps(app) {
    const result = [
        { id: "source/" + app.source, label: app.source, kind: "source" },
        { id: "applications", label: "Applications", kind: "total" }
    ];
    for (const [i, round] of app.rounds.entries()) {
        result.push({ id: "round/" + i + "/" + round.label, label: round.label, kind: "round" });
    }
    if (app.interview && !app.rounds.length)
        result.push({ id: "invite", label: "Invited", kind: "round" });
    if (app.offer) result.push({ id: "offer", label: "Offer", kind: "offer" });
    result.push({ id: "end/" + app.status, label: app.status, kind: "outcome" });
    return result;
}

// Each application contributes exactly one unit to every edge in its path.
// Adjacent transitions with the same endpoints share a ribbon.
function flow(rows) {
    const nodes = new Map(),
        links = new Map();
    for (const app of rows) {
        let previous;
        for (const step of steps(app)) {
            if (!nodes.has(step.id)) nodes.set(step.id, { ...step, ids: [] });
            nodes.get(step.id).ids.push(app.id);
            if (previous) {
                const key = previous + "→" + step.id;
                if (!links.has(key))
                    links.set(key, { source: previous, target: step.id, value: 0, ids: [] });
                const edge = links.get(key);
                edge.value++;
                edge.ids.push(app.id);
            }
            previous = step.id;
        }
    }
    return { nodes: [...nodes.values()], links: [...links.values()] };
}

module.exports = { application, flow, outcomes, roundNames };
