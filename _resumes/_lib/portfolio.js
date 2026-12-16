"use strict";

const path = require("node:path");
const { findCvEntry } = require("./load");
const { budgetRows } = require("./budget");

// Sites that haven't opted into a curated set retain their CV picks.
function featuredRefs(spec, cv) {
    return (
        spec.featuredProjects ??
        cv.sections
            .filter((section) => section.kind === "project")
            .flatMap((section) => section.entries.map((entry) => "project/" + entry.id))
    );
}

function portfolio(master, pages, featuredProjects, { today, topicOrder = [] } = {}) {
    const retired = new Set(
        budgetRows(master, { today })
            .filter((r) => !r.budget)
            .map((r) => r.kind + "/" + r.entry.id)
    );
    const byRef = {};
    const topics = new Set();
    for (const page of pages.filter((p) => !p.draft)) {
        const { cv, file } = page;
        findCvEntry(master, cv, file);
        if (byRef[cv]) throw new Error(file + ": another page already uses " + cv);
        const archived = retired.has(cv.split("/").slice(0, 2).join("/"));
        byRef[cv] = {
            title: page.title,
            summary: page.summary,
            href: "/projects/" + path.basename(file, ".md") + "/",
            topics: page.topics,
            archived
        };
        if (!archived) {
            for (const topic of page.topics) topics.add(topic);
        }
    }
    for (const ref of featuredProjects) {
        if (!Object.hasOwn(byRef, ref))
            throw new Error("website.yaml featuredProjects: no published page for " + ref);
    }
    return {
        byRef,
        topics: [
            ...topicOrder.filter((topic) => topics.has(topic)),
            ...[...topics]
                .filter((topic) => !topicOrder.includes(topic))
                .sort((a, b) => a.localeCompare(b, "en"))
        ],
        featured: featuredProjects.filter((ref) => !byRef[ref].archived)
    };
}
module.exports = { portfolio, featuredRefs };
