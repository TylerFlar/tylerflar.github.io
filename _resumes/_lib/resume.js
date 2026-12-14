"use strict";

/**
 * An application's resume. _resumes/applications/<name>/resume.yaml starts
 * from master.yaml, the whole record, and says what to keep, in what order.
 * The public CV is one of these too: _resumes/data/cv.yaml, through cv.js.
 *
 *   headline, summary, fontSize     read, but the standard every document meets
 *                                   (standard.js) holds them off: no headline or
 *                                   summary, and the CV's 11pt
 *   coursework: false               optional; hides the Relevant Coursework line,
 *                                   and a list of courses keeps just those
 *   maxPages: 1                     optional; the build fails if the PDF runs longer
 *   compactHeading: true            optional; one contact line instead of the CV's two
 *   sections:
 *     - Education                   a CV section's title prints it as on the CV
 *     - Experience:                 a title with entries prints just those, in order
 *         arclab: all               every CV bullet of the entry
 *         resmed:
 *           - docs-toolchain
 *           - usage-analysis: ...   a bullet reworded for this job
 *         e4e: [lead, rtt.software] bullet ids; a subproject id takes all of it,
 *                                   and subproject.bullet picks one of its bullets
 *     - Teaching and Mentoring (role):   any title, with its kind in parentheses
 *         ta: all
 *     - Projects:
 *         tasque: { tagline: ..., bullets: [experiment] }   a reworded tagline
 *     - Publications:
 *         chaser: { note: ... }     a reworded note, on a paper or an award
 *         chaser: { note: ros }     or one of master.yaml's other wordings
 *                                   of it (the entry's `rewordings`), by id
 *     - Skills: [languages, { cloud: ["AWS (Lambda, S3)", Docker] }]
 *                                   skill groups by key, or some of a group's items,
 *                                   and some of the names in a skill's parentheses;
 *                                   a bare "Skills" takes all
 *
 * A resume can only say what the CV says, so a rewording has to pass the CV's
 * own rules (rewordProblems): the voice lint, the bullet rules for a bullet or
 * a note, and no number that isn't in the record for its entry (its text and
 * its notes) or on the entry's project page. The build prints each one as a word diff against the
 * CV for the rest. Skills and coursework can be trimmed, never added to. Past
 * resolving, npm run apply holds a resume to the standard the CV meets
 * (standard.js), and nothing cv.yaml holds below it can be picked. Which roles
 * go on is the resume's choice, by relevance, and each one it keeps prints at
 * least one bullet, as on the CV. A role held to one bullet prints one that
 * stands for the whole role, one of its oneBullet where it has the list.
 *
 * `npm run apply new <name>` writes one with every entry in it, so making a
 * resume is deleting lines and reordering the rest (see _apply.js).
 */

const { loadInterests, resolveCv, REWORDING_ID } = require("./load.js");
const { normalizeBulletText } = require("./markup.js");
const { findTells, bulletProblems } = require("./voice.js");
const { loadProjectPages } = require("./pages.js");
const { STANDARD, bulletRefs } = require("./standard.js");
const { skillName, skillListed } = require("./skills.js");
const { fail } = require("./fail.js");

// Collection kinds a custom "Title (kind)" section can draw from.
const COLLECTIONS = {
    role: "roles",
    project: "projects",
    publication: "publications",
    award: "awards",
    volunteer: "volunteering",
    education: "education"
};
// Kinds whose entries print whole: no bullets to pick, so only "id: all".
const WHOLE_KINDS = ["education", "publication", "award"];
// What an entry can set in the map form, "id: { ... }": a project's tagline
// and its bullets, and a paper's or an award's note.
const MAP_KEYS = { project: ["tagline", "bullets"], publication: ["note"], award: ["note"] };
const CUSTOM_KINDS = [...Object.keys(COLLECTIONS), "skills"];
const SPEC_KEYS = [
    "headline",
    "summary",
    "fontSize",
    "coursework",
    "maxPages",
    "compactHeading",
    "sections"
];

// Number words the CV spells out ("two wildlife-tracking projects"), so a
// rewording that writes the digit still finds its number.
const NUMBER_WORDS = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    dozen: 12,
    hundred: 100,
    thousand: 1000
};

const onCv = (bullets) => (bullets || []).filter((bullet) => !bullet.alt);
// "all" prints each bullet once, in its own wording. A bullet that `rewords`
// another (master.yaml) prints only when it's picked by its id.
const originals = (bullets) => onCv(bullets).filter((bullet) => !bullet.rewords);

/** A bullet's id for a menu, with what it is when it isn't a plain CV bullet. */
const menuId = (bullet) =>
    bullet.id + (bullet.alt ? " (short)" : bullet.rewords ? ` (rewords ${bullet.rewords})` : "");

/** "Its bullets: a, b. Subprojects: rtt (x, y)" for an error message or a scaffold comment. */
function bulletMenu(entry) {
    const own = (entry.bullets || []).map(menuId);
    const subs = (entry.subprojects || []).map(
        (sub) => `${sub.id} (${(sub.bullets || []).map(menuId).join(", ")})`
    );
    return [own.length ? own.join(", ") : null, subs.length ? subs.join(", ") : null]
        .filter(Boolean)
        .join("; ");
}

/** master.yaml's other wordings of an entry's tagline or note (its `rewordings`). */
const rewordingsOf = (entry, field) =>
    (entry.rewordings || []).filter((rewording) => rewording.rewords === field);

/** "Its other wordings of the note: ros, spot" for an error message or a scaffold comment. */
function rewordingMenu(entry, field) {
    const ids = rewordingsOf(entry, field).map((rewording) => rewording.id);
    return ids.length
        ? `Its other wordings of the ${field}: ${ids.join(", ")}`
        : `It has no other wording of the ${field}`;
}

/** The section a spec item names: a CV section title, "Interests", or "Title (kind)". */
function parseTitle(raw, master, label) {
    const custom = new RegExp(`^(.*\\S)\\s*\\((${CUSTOM_KINDS.join("|")})\\)$`).exec(raw);
    if (custom) return { title: custom[1], kind: custom[2], fromCv: false };
    if (raw === "Interests") return { title: raw, kind: "interests", fromCv: false };
    const section = master.sections.find((candidate) => candidate.title === raw);
    if (!section) {
        const titles = master.sections.map((candidate) => candidate.title).join(", ");
        fail(
            `${label}: the CV has no section called "${raw}". Use one of ${titles}, ` +
                'or "Interests", or name your own with its kind, like "Teaching and Mentoring (role)".'
        );
    }
    return { title: raw, kind: section.kind, fromCv: true };
}

/** The key and value of a one-key map, which is how YAML reads "- key: value" in a list. */
function soleEntry(item) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const entries = Object.entries(item);
    return entries.length === 1 ? entries[0] : null;
}

/** New wording for a bullet, tagline or note, on one line however the YAML wrapped it. */
function wording(value, label) {
    if (typeof value !== "string" || !value.trim()) fail(`${label}: give the new wording as text`);
    return value.replace(/\s+/g, " ").trim();
}

/** A bullet pick: "id", "subproject", "subproject.id", or "id: new wording". */
function parsePick(pick, label) {
    if (pick === null || typeof pick !== "object") return { ref: String(pick) };
    const sole = soleEntry(pick);
    if (!sole) fail(`${label}: pick a bullet by its id, or reword one as "id: new wording"`);
    return { ref: sole[0], text: wording(sole[1], `${label} -> ${sole[0]}`) };
}

/**
 * An entry's bullets and subprojects, picked by "all" or a list of picks. A
 * bullet picked with new wording goes through `reword`, which records it.
 */
function pickBullets(entry, selection, label, reword) {
    if (selection === "all") {
        return {
            bullets: originals(entry.bullets),
            subprojects: (entry.subprojects || []).map((sub) => ({
                ...sub,
                bullets: originals(sub.bullets)
            }))
        };
    }
    if (!Array.isArray(selection) || !selection.length) {
        fail(`${label}: use "all" or a list of bullet ids. Its bullets: ${bulletMenu(entry)}`);
    }
    const bullets = [];
    const picked = new Map();
    const seen = new Set();
    const mixed = (sub) =>
        `${label}: "${sub.id}" is picked whole and one bullet at a time. Pick it one way.`;
    for (const pick of selection) {
        const { ref, text } = parsePick(pick, label);
        if (seen.has(ref)) fail(`${label}: "${ref}" is picked twice`);
        seen.add(ref);
        const [first, second, ...extra] = ref.split(".");
        const sub = (entry.subprojects || []).find((candidate) => candidate.id === first);
        if (second === undefined && !extra.length) {
            const bullet = (entry.bullets || []).find((candidate) => candidate.id === first);
            if (bullet) {
                bullets.push(reword(bullet, text, ref));
                continue;
            }
            if (!sub) {
                fail(
                    `${label}: no bullet or subproject "${ref}". Its bullets: ${bulletMenu(entry)}`
                );
            }
            if (text !== undefined) {
                const example = (sub.bullets || [])[0]?.id ?? "bullet";
                fail(
                    `${label} -> ${ref}: that's a whole subproject. Reword one of its bullets, like ${ref}.${example}`
                );
            }
            if (picked.has(sub.id)) fail(mixed(sub));
            picked.set(sub.id, "all");
            continue;
        }
        const bullet = sub && !extra.length && (sub.bullets || []).find((b) => b.id === second);
        if (!bullet) fail(`${label}: no bullet "${ref}". Its bullets: ${bulletMenu(entry)}`);
        if (picked.get(sub.id) === "all") fail(mixed(sub));
        picked.set(sub.id, [...(picked.get(sub.id) || []), reword(bullet, text, ref)]);
    }
    // Subprojects keep the CV's order, whatever order they were picked in.
    const subprojects = (entry.subprojects || [])
        .filter((sub) => picked.has(sub.id))
        .map((sub) => ({
            ...sub,
            bullets: picked.get(sub.id) === "all" ? originals(sub.bullets) : picked.get(sub.id)
        }));
    // One wording of a bullet to a document.
    const clash = (chosen, source, prefix) => {
        const ids = chosen.map((bullet) => bullet.id);
        for (const bullet of source || []) {
            if (bullet.rewords && ids.includes(bullet.id) && ids.includes(bullet.rewords)) {
                fail(
                    `${label}: "${prefix}${bullet.id}" rewords "${prefix}${bullet.rewords}", ` +
                        "so pick one of them"
                );
            }
        }
    };
    clash(bullets, entry.bullets, "");
    for (const sub of subprojects) {
        const source = entry.subprojects.find((candidate) => candidate.id === sub.id);
        clash(sub.bullets, source.bullets, `${sub.id}.`);
    }
    // A role's own bullet can reword one of its subprojects' ("rtt.modernized").
    for (const bullet of bullets) {
        const source = (entry.bullets || []).find((candidate) => candidate.id === bullet.id);
        const [subId, original, ...extra] = String(source?.rewords ?? "").split(".");
        if (original === undefined || extra.length) continue;
        const sub = subprojects.find((candidate) => candidate.id === subId);
        if ((sub?.bullets || []).some((picked) => picked.id === original)) {
            fail(`${label}: "${bullet.id}" rewords "${source.rewords}", so pick one of them`);
        }
    }
    return { bullets, subprojects };
}

function resolveEntries(kind, value, master, label, context) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        fail(`${label}: list entries as "id: all" or "id: [bullet ids]"`);
    }
    const collection = master[COLLECTIONS[kind]];
    return Object.entries(value).map(([id, selection]) => {
        const entry = collection.find((candidate) => candidate.id === id);
        if (!entry) {
            const valid = collection.map((candidate) => candidate.id).join(", ");
            fail(`${label}: no ${kind} "${id}". Valid ids: ${valid}`);
        }
        const where = `${label} -> ${id}`;
        const record = (what, cv, text, isBullet) =>
            context.rewordings.push({ where: what, kind, entry, cv, text, isBullet });

        const isMap =
            Boolean(selection) && typeof selection === "object" && !Array.isArray(selection);
        if (isMap && !MAP_KEYS[kind]) {
            fail(
                WHOLE_KINDS.includes(kind)
                    ? `${where}: use "all"`
                    : `${where}: use "all" or a list of bullet ids. Its bullets: ${bulletMenu(entry)}`
            );
        }
        const options = isMap ? selection : {};
        for (const key of Object.keys(options)) {
            if (!MAP_KEYS[kind].includes(key)) {
                fail(`${where}: a ${kind} sets ${MAP_KEYS[kind].join(" and ")} here, not "${key}"`);
            }
        }
        const reworded = {};
        // The ids of master.yaml's other wordings this picks, for cv.yaml's
        // off list and the standard (printedKeys in standard.js).
        const pickedRewordings = [];
        for (const field of ["tagline", "note"]) {
            if (options[field] === undefined) continue;
            if (typeof entry[field] !== "string") {
                fail(`${where}: it has no ${field} on the CV to reword`);
            }
            // master.yaml's own other wording, by its id, prints as master.yaml
            // has it, like a bullet that rewords another.
            const kept = rewordingsOf(entry, field);
            const other = kept.find((rewording) => rewording.id === options[field]);
            if (other) {
                reworded[field] = other.text;
                pickedRewordings.push(other.id);
                continue;
            }
            if (typeof options[field] === "string" && REWORDING_ID.test(options[field].trim())) {
                fail(
                    `${where} ${field}: master.yaml has no other wording of its ${field} called ` +
                        `"${options[field]}". ${rewordingMenu(entry, field)}. To reword it for ` +
                        `this resume only, write the new ${field} out.`
                );
            }
            reworded[field] = wording(options[field], `${where} ${field}`);
            record(`${id} ${field}`, entry[field], reworded[field], field === "note");
        }
        const picked = pickedRewordings.length ? { pickedRewordings } : {};

        if (WHOLE_KINDS.includes(kind)) {
            if (!isMap && selection !== "all") fail(`${where}: use "all"`);
            return { kind, ...entry, ...reworded, ...picked };
        }
        const reword = (bullet, text, ref) => {
            if (text === undefined) return bullet;
            record(`${id} -> ${ref}`, bullet.text, text, true);
            // Only the id and the new text: a tex: or html: escape hatch on the
            // CV's bullet would print the old wording.
            return { id: bullet.id, text };
        };
        const bullets = isMap ? (options.bullets ?? "all") : selection;
        // A role with nothing picked resolves to its heading, so the standard
        // (standard.js) can say what to do: pick a bullet or leave it off.
        if (kind === "role" && Array.isArray(bullets) && !bullets.length) {
            return { kind, ...entry, bullets: [], subprojects: [] };
        }
        return {
            kind,
            ...entry,
            ...reworded,
            ...picked,
            ...pickBullets(entry, bullets, where, reword)
        };
    });
}

const sameText = (a, b) => a.toLowerCase() === b.toLowerCase();
// A skill by its name, or by what comes before its parentheses ("AWS" for
// "AWS (EC2, Lambda, ...)"), which saves quoting the commas in a YAML list.
// A pick with parentheses of its own, like "AWS (Lambda, S3)", matches by name
// and keeps just those (trimSkill).
const skillMatches = (item, pick) =>
    sameText(item, pick) || sameText(skillName(item), skillName(pick));
// A course by its full name or by its code, like "CSE 237D".
const courseMatches = (course, pick) =>
    sameText(course, pick) || course.toLowerCase().startsWith(`${pick.toLowerCase()} `);

/**
 * A skill as a pick prints it: whole, or with some of the names in its
 * parentheses, in the order picked ("AWS (Lambda, S3)" from "AWS (EC2,
 * Lambda, S3)"). Like a group's items, they can be trimmed but not added to.
 */
function trimSkill(item, pick, label) {
    const picked = skillListed(pick);
    if (!picked.length || sameText(item, pick)) return item;
    const listed = skillListed(item);
    const kept = picked.map(
        (name) =>
            listed.find((candidate) => sameText(candidate, name)) ??
            fail(
                `${label}: "${skillName(item)}" doesn't list "${name}". ` +
                    (listed.length ? `It lists ${listed.join(", ")}` : "It lists nothing")
            )
    );
    const twice = kept.find((name, i) => kept.indexOf(name) !== i);
    if (twice) fail(`${label}: "${twice}" is picked twice in "${skillName(item)}"`);
    return `${skillName(item)} (${kept.join(", ")})`;
}

/**
 * Some of a list's items, in the order picked: skills from a group, or courses
 * from the coursework. Each pick matches exactly one item, which prints as the
 * CV has it, or as `shape` trims it, so a resume can trim a list but never add
 * to it.
 */
function pickFrom(items, picks, label, noun, matches, shape = (item) => item) {
    if (!Array.isArray(picks) || !picks.length) {
        fail(`${label}: list the ${noun}s to keep. Its ${noun}s: ${items.join(", ")}`);
    }
    const found = picks.map((pick) => {
        const matched = items.filter((item) => matches(item, String(pick)));
        if (matched.length > 1) {
            fail(`${label}: "${pick}" matches more than one ${noun}: ${matched.join(", ")}`);
        }
        return (
            matched[0] ?? fail(`${label}: no ${noun} "${pick}". Its ${noun}s: ${items.join(", ")}`)
        );
    });
    const twice = found.find((item, i) => found.indexOf(item) !== i);
    if (twice) fail(`${label}: "${twice}" is picked twice`);
    return found.map((item, i) => shape(item, String(picks[i])));
}

function resolveSkills(value, master, label) {
    if (value == null) return Object.values(master.skills);
    if (!Array.isArray(value)) fail(`${label}: list skill groups by key`);
    const keys = Object.keys(master.skills).join(", ");
    const seen = new Set();
    return value.map((item) => {
        const [key, picks] =
            typeof item === "string"
                ? [item, undefined]
                : (soleEntry(item) ??
                  fail(`${label}: list a skill group by its key, or as "key: [skills to keep]"`));
        if (seen.has(key)) fail(`${label}: "${key}" is listed twice`);
        seen.add(key);
        const group =
            master.skills[key] ?? fail(`${label}: no skill group "${key}". Keys: ${keys}`);
        if (picks === undefined) return group;
        const where = `${label} -> ${key}`;
        return {
            ...group,
            items: pickFrom(group.items, picks, where, "skill", skillMatches, (item, pick) =>
                trimSkill(item, pick, where)
            )
        };
    });
}

function resolveSection(item, master, context) {
    const isMap = item && typeof item === "object" && !Array.isArray(item);
    if (typeof item !== "string" && !(isMap && Object.keys(item).length === 1)) {
        fail(`${context.label}: each section is a title, or a title with what to include`);
    }
    const [raw, value] = typeof item === "string" ? [item, undefined] : Object.entries(item)[0];
    const label = `${context.label} section "${raw}"`;
    const { title, kind, fromCv } = parseTitle(raw, master, label);
    const section = { title, kind };

    if (kind === "research-interests" || kind === "interests") {
        if (value != null) fail(`${label}: takes no entries, just the title`);
        if (kind === "interests") return { ...section, items: loadInterests().selected };
        return { ...section, text: master.researchInterests };
    }
    if (kind === "skills") return { ...section, groups: resolveSkills(value, master, label) };

    let entries;
    if (value == null) {
        if (!fromCv) fail(`${label}: a section you name yourself needs its entries listed`);
        entries = context.cv.sections.find((cvSection) => cvSection.title === title).entries;
    } else {
        entries = resolveEntries(kind, value, master, label, context);
    }
    if (kind === "education" && context.coursework === false) {
        entries = entries.map(({ coursework, ...entry }) => entry);
    } else if (kind === "education" && Array.isArray(context.coursework)) {
        entries = entries.map((entry) =>
            entry.coursework ? { ...entry, coursework: context.coursework } : entry
        );
    }
    return { ...section, entries };
}

// Keep units in the comparison. Scale the decimal digits as strings so a
// rounded floating point result can't make two spellings of 1.005M disagree.
const SCALES = { k: 3, thousand: 3, m: 6, million: 6, b: 9, billion: 9 };
function numbersIn(text) {
    const amount =
        /(?:(US\$|[$£€]|\bUSD\b)\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?:([kmb])\b|\s+(thousand|million|billion)\b)?(?:\s*(%|percent\b|dollars?\b|USD\b))?/gi;
    return [...text.matchAll(amount)].map(([raw, prefix, digits, letter, word, suffix]) => {
        const scale = SCALES[(letter || word || "").toLowerCase()] ?? 0;
        const [whole, fraction = ""] = digits.replaceAll(",", "").split(".");
        const all = whole + fraction.padEnd(scale, "0");
        const point = whole.length + scale;
        const decimal = all.slice(point).replace(/0+$/, "");
        const number =
            all.slice(0, point).replace(/^0+(?=\d)/, "") + (decimal ? "." + decimal : "");
        const unit = /^(%|percent)$/i.test(suffix)
            ? "%"
            : /[£€]/.test(prefix)
              ? prefix
              : prefix || suffix
                ? "$"
                : "";
        return { raw, value: unit + number };
    });
}

/** Every value a set of texts gives a number, in digits or spelled out. */
function knownNumbers(texts) {
    const known = new Set();
    for (const text of texts) {
        for (const { value } of numbersIn(text)) known.add(value);
        for (const word of text.toLowerCase().match(/[a-z]+/g) || []) {
            if (NUMBER_WORDS[word] !== undefined) known.add(String(NUMBER_WORDS[word]));
        }
    }
    return known;
}

/** Every piece of text in a master.yaml entry, its subprojects included. */
function entryText(value) {
    if (typeof value === "string") return [value];
    if (Array.isArray(value)) return value.flatMap(entryText);
    if (value && typeof value === "object" && !(value instanceof Map)) {
        return Object.values(value).flatMap(entryText);
    }
    return [];
}

/** The project pages about an entry: its own, its subprojects', or one linking the paper. */
function pagesFor(kind, entry, pages) {
    return pages.filter((page) => {
        const cv = String(page.cv);
        if (kind === "project") return cv === `project/${entry.id}`;
        if (kind === "role") return cv === `role/${entry.id}` || cv.startsWith(`role/${entry.id}/`);
        if (kind === "publication") return Boolean(entry.url) && page.raw.includes(entry.url);
        return false;
    });
}

/** A bullet or note as the resume prints it, closing period and all. */
const printed = (text, isBullet) => {
    const flat = text.replace(/\s+/g, " ").trim();
    return isBullet ? normalizeBulletText(flat) : flat;
};

/**
 * What keeps a rewording off the resume: the voice lint's tells, the bullet
 * rules for a bullet or a note, a number that isn't in the record for its
 * entry (its text and its notes) or on the entry's project page, and wording
 * that's the CV's already.
 * A stretched verb gets past all of these, which is what the build's word diff
 * is for.
 */
function rewordProblems(change, sources) {
    const problems = findTells(change.text).map((hit) => `${hit.reason}: "${hit.snippet}"`);
    if (change.isBullet) problems.push(...bulletProblems(change.text, change.where));
    const known = knownNumbers(sources);
    const unknown = new Set(
        numbersIn(change.text)
            .filter((number) => !known.has(number.value))
            .map((number) => number.raw)
    );
    for (const raw of unknown) {
        problems.push(
            `"${raw}" isn't in master.yaml for ${change.entry.id} (its text and notes) or on its project page`
        );
    }
    if (printed(change.text, change.isBullet) === printed(change.cv, change.isBullet)) {
        problems.push("that's the CV's wording already, so leave the rewording out");
    }
    return problems;
}

/** Resolve a parsed spec against the CV into something render-tex can print. */
function resolveResume(spec, master, name, { pages } = {}) {
    const label = `resume "${name}"`;
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
        fail(`${label}: expected headline, summary, fontSize, coursework and a sections list`);
    }
    for (const key of Object.keys(spec)) {
        if (!SPEC_KEYS.includes(key))
            fail(`${label}: unknown key "${key}". A spec takes ${SPEC_KEYS.join(", ")}`);
    }
    for (const key of ["headline", "summary"]) {
        if (spec[key] !== undefined && (typeof spec[key] !== "string" || !spec[key].trim())) {
            fail(`${label}: "${key}" must be text`);
        }
    }
    const fontSize = spec.fontSize ?? STANDARD.fontSize;
    if (!/^(10|11|12)pt$/.test(fontSize)) fail(`${label}: fontSize is 10pt, 11pt or 12pt`);
    if (spec.compactHeading !== undefined && typeof spec.compactHeading !== "boolean") {
        fail(`${label}: compactHeading is true or false`);
    }
    if (spec.maxPages !== undefined && !(Number.isInteger(spec.maxPages) && spec.maxPages > 0)) {
        fail(`${label}: maxPages is a whole number of pages, like 1`);
    }
    let coursework = spec.coursework;
    const courseCarrier = master.education.find((entry) => entry.coursework);
    if (Array.isArray(coursework)) {
        if (!courseCarrier) fail(`${label}: the CV lists no coursework to pick from`);
        coursework = pickFrom(
            courseCarrier.coursework,
            coursework,
            `${label} coursework`,
            "course",
            courseMatches
        );
    } else if (coursework !== undefined && typeof coursework !== "boolean") {
        fail(`${label}: coursework is true, false or a list of courses to keep`);
    }
    if (!Array.isArray(spec.sections) || !spec.sections.length) {
        fail(`${label}: needs a sections list. A new application's resume.yaml has a full one.`);
    }
    const context = { label, coursework, cv: resolveCv(master), rewordings: [] };
    const sections = spec.sections.map((item) => resolveSection(item, master, context));

    const printedEntries = new Set();
    for (const section of sections) {
        for (const entry of section.entries || []) {
            const key = `${entry.kind}:${entry.id}`;
            if (printedEntries.has(key))
                fail(`${label}: "${entry.id}" is in more than one section`);
            printedEntries.add(key);
        }
    }
    if (Array.isArray(coursework) && !printedEntries.has(`education:${courseCarrier.id}`)) {
        fail(`${label}: coursework comes from ${courseCarrier.id}, which isn't on this resume`);
    }

    // Every rewording's problems at once, so one build lists everything to fix.
    if (context.rewordings.length) {
        const allPages = pages ?? loadProjectPages();
        const problems = context.rewordings.flatMap((change) => {
            const sources = [
                ...entryText(change.entry),
                ...pagesFor(change.kind, change.entry, allPages).map((page) => page.prose)
            ];
            return rewordProblems(change, sources).map(
                (problem) => `  ${change.where}: ${problem}`
            );
        });
        if (problems.length) fail(`${label}: fix these rewordings:\n${problems.join("\n")}`);
    }

    return {
        name,
        fontSize,
        maxPages: spec.maxPages,
        compactHeading: spec.compactHeading === true,
        headline: spec.headline?.trim(),
        summary: spec.summary?.trim(),
        source: `_resumes/applications/${name}/resume.yaml`,
        regenerate: `npm run apply ${name}`,
        // Each rewording as it prints, beside the CV's, for the build to diff.
        rewordings: context.rewordings.map(({ where, cv, text, isBullet }) => ({
            where,
            cv: printed(cv, isBullet),
            text: printed(text, isBullet)
        })),
        sections
    };
}

/**
 * An entry's picks for a new resume: "all", or the bullets and subprojects
 * left once what cv.yaml holds below the standard is taken out and the rest is
 * held to the entry's bullet budget (`budget`, none by default). Within the
 * budget, the bullets the CV prints (`preferred`, as "id" or "sub.id") come
 * first, then the rest in master.yaml's order, each in one wording: the CV's,
 * or else master.yaml's original.
 */
function scaffoldPicks(entry, below, { budget = Infinity, preferred = [] } = {}) {
    const held = (key) => below.has(key);
    // Each offered bullet with the bullet it's a wording of, so one wording goes in.
    const offered = new Map();
    let trimmed = false;
    const offer = (bullets, key, prefix) => {
        for (const bullet of onCv(bullets)) {
            if (held(`${key}.${bullet.id}`)) trimmed = true;
            else offered.set(`${prefix}${bullet.id}`, `${prefix}${bullet.rewords ?? bullet.id}`);
        }
    };
    offer(entry.bullets, entry.id, "");
    for (const sub of entry.subprojects || []) {
        const key = `${entry.id}.${sub.id}`;
        if (held(key)) trimmed = true;
        else offer(sub.bullets, key, `${sub.id}.`);
    }
    const refs = [...offered.keys()];
    const ordered = [
        ...preferred.filter((ref) => offered.has(ref)),
        ...refs.filter((ref) => !preferred.includes(ref))
    ];
    const worded = new Set();
    const choices = ordered.filter((ref) => {
        const original = offered.get(ref);
        // A rewording goes in only where the CV prints it.
        if (worded.has(original) || (original !== ref && !preferred.includes(ref))) return false;
        worded.add(original);
        return true;
    });
    const kept = choices.slice(0, budget);
    // "all" prints the originals, so it's "all" only when they're what's kept.
    const all = refs.filter((ref) => offered.get(ref) === ref);
    if (kept.length < all.length || kept.some((ref) => !all.includes(ref))) trimmed = true;
    if (!trimmed) return "all";
    // A subproject picked whole goes by its id, where its first bullet would be.
    const picks = [];
    for (const ref of kept) {
        const [sub] = ref.split(".");
        const whole = (entry.subprojects || []).find(
            (candidate) =>
                ref.includes(".") &&
                candidate.id === sub &&
                onCv(candidate.bullets).every(
                    (bullet) =>
                        kept.includes(`${sub}.${bullet.id}`) === (bullet.rewords === undefined)
                )
        );
        if (!whole) picks.push(ref);
        else if (!picks.includes(sub)) picks.push(sub);
    }
    return `[${picks.join(", ")}]`;
}

/**
 * A new application's resume.yaml: every entry in master.yaml but what cv.yaml
 * holds below the standard (`below`), each annotated with its bullet ids, held
 * to one page with the one-line heading. With `budgets` ("kind:id" -> its
 * bullet budget, budget.js), each entry starts within its budget, the CV's
 * own picks first (`publicCv`, the resolved CV), and one out of budget is left
 * out.
 */
function scaffoldResume(
    master,
    name,
    { below = new Map(), budgets = new Map(), publicCv = null, eligibleSkills } = {}
) {
    const lines = [
        `# Resume for ${name}. It starts with every entry in master.yaml. Delete what`,
        `# this job doesn't need, reorder the rest, then build it with: npm run apply ${name}`,
        "#",
        "# A bare title prints that CV section as it is. Under a title, each entry is",
        '# "id: all" or a list of bullet ids. A subproject id takes all of it, and',
        '# subproject.bullet takes one of its bullets. A "(short)" bullet is the',
        '# one-line website summary, and "(rewords x)" marks another wording of',
        "# bullet x, so pick one or the other. One marked (rewords tagline) or",
        "# (rewords note) is another wording of the tagline or note: pick it as",
        '# "id: { tagline: its-id }" or "id: { note: its-id }". Name your own section',
        '# with its kind, like "Teaching and Mentoring (role)", to mix entries from',
        "# different CV sections.",
        "#",
        "# Give the entries this job cares about 2 or 3 bullets before a weakly",
        "# related one keeps its one. One it needs less shrinks to one bullet, then",
        "# comes off: every role keeps at least one, as on the CV, and a role held to",
        '# one prints one that stands for the whole role ("one bullet:" below, where',
        "# it has the list). The internships go last, and for a software job the",
        "# tutoring and TA role goes first.",
        "#",
        "# To reword a bullet for this job, give it new text in the list, as",
        "# \"- bullet-id: new wording\". A project's tagline and a paper's note can be",
        "# reworded too (see guides/applications.md). The build prints each rewording as a",
        "# word diff against the CV, and fails one that breaks a rule the CV keeps or",
        "# has a number the record and the project page don't. Skills and coursework can",
        "# be trimmed, but not added to.",
        "#",
        // The numbers are standard.js's own, so this can't fall behind the rule.
        "# The build holds it to the CV's standard (_resumes/_lib/standard.js): one",
        `# full page, no headline or summary, ${STANDARD.fontSize}, at most ${STANDARD.maxCourses} courses, and at most ${STANDARD.maxSkillsPerGroup}`,
        `# skills in a group and ${STANDARD.maxSkillsPerPage} in all. What cv.yaml holds below the standard`,
        "# isn't here, since no resume prints it.",
        "#",
        "# Each entry prints within its bullet budget, the same as the CV: the number",
        "# in its comment, from how long the work ran and how long ago it ended",
        "# (_resumes/_lib/budget.js). The build fails past it. master.yaml holds",
        "# more bullets than that, so swap in the ones this job wants.",
        "",
        `# coursework: false   (or up to ${STANDARD.maxCourses} courses to keep, by code)`,
        "maxPages: 1",
        "compactHeading: true",
        "",
        "sections:"
    ];
    const record = resolveCv(master);
    // What the CV prints of each entry, so a new resume starts from the CV's picks.
    const cvPicks = new Map();
    // The other wordings of a tagline or note the CV prints, by id.
    const cvWordings = new Map();
    for (const section of publicCv?.sections || []) {
        for (const entry of section.entries || []) {
            cvPicks.set(`${entry.kind}:${entry.id}`, bulletRefs(entry));
            cvWordings.set(`${entry.kind}:${entry.id}`, entry.pickedRewordings || []);
        }
    }
    for (const section of master.sections) {
        if (["research-interests", "skills"].includes(section.kind)) {
            if (section.kind === "skills" && eligibleSkills) {
                const groups = Object.entries(eligibleSkills);
                if (groups.length) lines.push("  - " + section.title + ":");
                for (const [key, group] of groups) {
                    lines.push("      - " + key + ": " + JSON.stringify(group.items));
                }
                continue;
            }
            let hint = "";
            if (section.kind === "skills") {
                const keys = Object.keys(master.skills);
                const last = keys[keys.length - 1];
                const some = master.skills[last].items.slice(0, 2).join(", ");
                hint = `   # pick groups: [${keys.join(", ")}], and trim one like { ${last}: [${some}] }`;
            }
            lines.push(`  - ${section.title}${hint}`);
            continue;
        }
        const budgetOf = (entry) => budgets.get(`${section.kind}:${entry.id}`);
        const entries = record.sections
            .find((cvSection) => cvSection.title === section.title)
            .entries.filter((entry) => !below.has(entry.id) && budgetOf(entry) !== 0);
        if (!entries.length) continue;
        lines.push(`  - ${section.title}:`);
        for (const entry of entries) {
            const source = master[COLLECTIONS[section.kind]].find((item) => item.id === entry.id);
            const whole = WHOLE_KINDS.includes(section.kind);
            const budget = budgetOf(entry);
            const alone = source.oneBullet ? `; one bullet: ${source.oneBullet.join(", ")}` : "";
            // The other wordings of its tagline or note, marked as a bullet's are.
            const others = (source.rewordings || [])
                .map((rewording) => `${rewording.id} (rewords ${rewording.rewords})`)
                .join(", ");
            const menu = [
                whole
                    ? ""
                    : `${budget === undefined ? "" : `budget ${budget}: `}${bulletMenu(source)}${alone}`,
                others
            ]
                .filter(Boolean)
                .join("; ");
            const bullets = whole
                ? "all"
                : scaffoldPicks(source, below, {
                      budget: budget ?? Infinity,
                      preferred: cvPicks.get(`${section.kind}:${entry.id}`) || []
                  });
            // A wording the CV prints goes in, unless cv.yaml holds it below.
            const worded = (cvWordings.get(`${section.kind}:${entry.id}`) || [])
                .filter((id) => !below.has(`${entry.id}.${id}`))
                .map((id) => source.rewordings.find((rewording) => rewording.id === id))
                .map((rewording) => `${rewording.rewords}: ${rewording.id}`);
            const picks = !worded.length
                ? bullets
                : `{ ${[...worded, ...(bullets === "all" ? [] : [`bullets: ${bullets}`])].join(", ")} }`;
            lines.push(`      ${entry.id}: ${picks}${menu ? `   # ${menu}` : ""}`);
        }
    }
    return `${lines.join("\n")}\n`;
}

module.exports = { resolveResume, scaffoldResume, skillMatches, courseMatches };
