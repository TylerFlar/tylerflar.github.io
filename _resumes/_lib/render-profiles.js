"use strict";

/**
 * Plain text for LinkedIn and GitHub, from the CV and profile.yaml. LinkedIn
 * carries what the CV does, entry for entry: the roles, projects, paper,
 * awards, skills and education cv.yaml picks, with the same bullets, so the
 * two never disagree. It's deterministic, so a profile carries the CV's own
 * words: paste it, don't retype it. Every field is checked against the limit
 * the site enforces, and a field over its limit is a problem, not a truncation.
 *
 *   linkedin.md       headline, About, one description per role and project,
 *                     publications, awards, skills, education, volunteering
 *   github-readme.md  the profile README (TylerFlar/tylerflar)
 *   github-bio.txt    the profile bio
 */

const { loadMaster, loadProfile, PROFILE_LIMITS: LIMITS } = require("./load.js");
const { resolvePublicCv } = require("./cv.js");
const { renderPlain, normalizeBulletText, formatMonthYear, dateRange } = require("./markup.js");
const { bioParagraphs, loadWebsite } = require("./render-web.js");
const { loadProjectPages } = require("./pages.js");
const { portfolio, featuredRefs } = require("./portfolio.js");

const SITE = require("../../src/_data/site.json").url;
const count = (text) => [...text].length;

// ASCII dates in descriptions; the site's own date pickers hold the real ones.
// One month prints once.
const dates = (start, end, label) => dateRange(start, end, label, " - ");

const bulletLines = (bullets, label) =>
    (bullets || [])
        .filter((bullet) => !bullet.alt)
        .map((bullet) => `• ${renderPlain(normalizeBulletText(bullet.text), label)}`);

function roleDescription(role, pages) {
    const lines = bulletLines(role.bullets, `role ${role.id}`);
    for (const sub of role.subprojects || []) {
        const page = pages.get(`role/${role.id}/${sub.id}`);
        lines.push(
            "",
            `${sub.name} (${dates(sub.start, sub.end, sub.id)})${page ? `: ${page}` : ""}`,
            ...bulletLines(sub.bullets, `role ${role.id}/${sub.id}`)
        );
    }
    return lines.join("\n");
}

// The tagline leads, as it does on the CV, since that's where a team project
// says it was one.
function projectDescription(project, pages) {
    const lines = [
        ...(project.tagline ? [renderPlain(project.tagline, `project ${project.id} tagline`)] : []),
        ...bulletLines(project.bullets, `project ${project.id}`)
    ];
    const page = pages.get(`project/${project.id}`);
    if (page) lines.push("", `More: ${page}`);
    return lines.join("\n");
}

/**
 * Render every profile text. Returns the files to write, every limited field
 * with its length, and the problems (fields over their limit).
 */
function renderProfiles() {
    const master = loadMaster();
    const profile = loadProfile();
    const cv = resolvePublicCv(master);
    const projects = portfolio(master, loadProjectPages(), featuredRefs(loadWebsite(), cv));
    const pages = new Map(
        Object.entries(projects.byRef).map(([ref, page]) => [ref, SITE + page.href])
    );
    // The CV's entries of one kind, in the CV's order, with the CV's bullets.
    const onCv = (kind) =>
        cv.sections
            .filter((section) => section.kind === kind)
            .flatMap((section) => section.entries);
    const fields = [];
    const field = (name, text, limit) => {
        fields.push({ name, length: count(text), limit });
        return text;
    };

    const headline = field(
        "LinkedIn headline",
        profile.linkedinHeadline.trim(),
        LIMITS.linkedinHeadline
    );
    // The bio's paragraphs. LinkedIn's About is plain text, so a link there is
    // just its words: the pointer at the end is the one address it carries.
    const bio = bioParagraphs(profile.bio);
    const about = field(
        "LinkedIn About",
        [
            ...bio.map((paragraph) => renderPlain(paragraph, "profile.yaml bio", { urls: false })),
            "More at tylerflar.com."
        ].join("\n\n"),
        LIMITS.linkedinAbout
    );

    const sections = [`# LinkedIn`, "", "## Headline", "", headline, "", "## About", "", about];

    sections.push("", "## Experience");
    for (const role of onCv("role")) {
        // LinkedIn asks for the location and the location type separately.
        const type = role.workType && role.workType !== role.location ? role.workType : null;
        const place = [role.location, type].filter(Boolean).join(" · ");
        const where = place ? ` (${place})` : "";
        sections.push(
            "",
            `### ${role.title}, ${role.org}${where}, ${dates(role.start, role.end, role.id)}`,
            "",
            field(
                `Experience: ${role.org}`,
                roleDescription(role, pages),
                LIMITS.linkedinDescription
            )
        );
    }

    sections.push("", "## Projects");
    for (const project of onCv("project")) {
        sections.push(
            "",
            `### ${project.name}, ${dates(project.start, project.end, project.id)}`,
            "",
            field(
                `Project: ${project.name}`,
                projectDescription(project, pages),
                LIMITS.linkedinDescription
            )
        );
    }

    sections.push("", "## Publications");
    for (const pub of onCv("publication")) {
        const venue = [pub.venue, pub.location, formatMonthYear(pub.date, pub.id)]
            .filter(Boolean)
            .join(", ");
        const body = [
            renderPlain(pub.authors, `publication ${pub.id} authors`),
            venue,
            ...(pub.note ? [renderPlain(pub.note, `publication ${pub.id} note`)] : []),
            ...(pub.url ? [pub.url] : [])
        ].join("\n");
        sections.push(
            "",
            `### ${pub.title}`,
            "",
            field(`Publication: ${pub.id}`, body, LIMITS.linkedinDescription)
        );
    }

    const awards = onCv("award");
    if (awards.length) {
        sections.push("", "## Honors & Awards");
        for (const award of awards) {
            sections.push("", `### ${award.name}, ${award.issuer}, ${award.term}`);
            if (award.note) {
                sections.push(
                    "",
                    field(
                        `Award: ${award.id}`,
                        renderPlain(award.note, `award ${award.id} note`),
                        LIMITS.linkedinDescription
                    )
                );
            }
        }
    }

    sections.push("", "## Skills", "");
    sections.push(
        cv.sections
            .filter((section) => section.kind === "skills")
            .flatMap((section) => section.groups)
            .flatMap((group) => group.items)
            .join(", ")
    );

    sections.push("", "## Education");
    for (const school of onCv("education")) {
        sections.push(
            "",
            `### ${school.school}: ${school.degree} in ${school.field}, ${dates(school.start, school.end, school.id)}`
        );
        if (school.gpa) sections.push("", `GPA: ${school.gpa}`);
    }

    // Like Honors & Awards, the heading only when the CV has something under it.
    const volunteering = onCv("volunteer");
    if (volunteering.length) sections.push("", "## Volunteering");
    for (const entry of volunteering) {
        sections.push(
            "",
            `### ${entry.title}, ${entry.org}, ${dates(entry.start, entry.end, entry.id)}`,
            "",
            field(
                `Volunteering: ${entry.org}`,
                bulletLines(entry.bullets, `volunteering ${entry.id}`).join("\n"),
                LIMITS.linkedinDescription
            )
        );
    }

    // The README is markdown, so the canonical markup goes through as written.
    const readme = [
        "# Tyler Flar",
        "",
        (profile.intro ?? profile.bio)
            .trim()
            .replace(/\]\(\//g, "](" + SITE + "/")
            .replaceAll("\n", "\n\n"),
        "",
        ...(projects.featured.length
            ? [
                  "## Featured projects",
                  "",
                  projects.featured
                      .map((ref) => {
                          const project = projects.byRef[ref];
                          return `### [${project.title}](${pages.get(ref)})\n\n${project.summary}`;
                      })
                      .join("\n\n")
              ]
            : []),
        "",
        ...(master.researchInterests
            ? [`**Research:** ${master.researchInterests.trim()}`, ""]
            : []),
        `My projects and CV are at [tylerflar.com](${SITE}). I'm also on [LinkedIn](https://www.linkedin.com/in/tyler-flar/).`,
        ""
    ].join("\n");

    const githubBio = field("GitHub bio", profile.githubBio.trim(), LIMITS.githubBio);

    const problems = fields
        .filter((item) => item.length > item.limit)
        .map((item) => `${item.name}: ${item.length} characters, over the limit of ${item.limit}`);

    return {
        files: {
            "linkedin.md": `${sections.join("\n")}\n`,
            "github-readme.md": readme,
            "github-bio.txt": `${githubBio}\n`
        },
        fields,
        problems
    };
}

module.exports = { renderProfiles, LIMITS };
