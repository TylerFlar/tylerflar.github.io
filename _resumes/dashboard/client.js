"use strict";
const { sankey, sankeyLinkHorizontal } = require("d3-sankey");
const { application, flow, outcomes, roundNames } = require("./model");

const $ = (id) => document.getElementById(id);
const data = JSON.parse($("data").textContent);
const size = 15;
const dateText = (date) =>
    date
        ? new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              timeZone: "UTC"
          })
        : "—";
const color = {
    Direct: "#6679ca",
    Referred: "#995dab",
    "Former employer": "#4297bd",
    Inbound: "#897957",
    Applications: "#53647b",
    Waiting: "#7296c4",
    "No reply >35d": "#e4a050",
    Rejected: "#d66572",
    Closed: "#8b97a8",
    Withdrawn: "#a980bd",
    "In progress": "#229887",
    Scheduled: "#239198",
    Accepted: "#118575",
    Declined: "#be6a4c",
    "Offer pending": "#4b9e71",
    Ghosted: "#c18238",
    Offer: "#53965d"
};
const ink = (node) => color[node.label] ?? (node.kind === "round" ? "#259689" : "#8392ac");
const text = (tag, content) => {
    const node = document.createElement(tag);
    node.textContent = content;
    return node;
};
const button = (label, onClick) => {
    const b = text("button", label);
    b.type = "button";
    b.onclick = onClick;
    return b;
};
const options = (select, values) => {
    for (const value of new Set(values)) select.add(new Option(value, value));
};
const percent = (count, total) =>
    total ? ((100 * count) / total).toFixed(1).replace(/\.0$/, "") + "%" : "—";
let records,
    selection,
    sort = "applied",
    direction = -1,
    page = 0,
    due = false,
    active;

function load() {
    records = data.rows.map((row) => application(row, data.progress[row.id] ?? {}, data.today));
    for (const key of ["source", "kind", "outcome"]) {
        const select = $(key),
            old = select.value;
        select.length = 1;
        options(select, records.map((r) => (key === "outcome" ? r.status : r[key])).sort());
        select.value = old;
        if (select.selectedIndex === -1) select.selectedIndex = 0;
    }
}

function metrics(rows) {
    const submissions = rows.length,
        replies = rows.filter((r) => r.replied).length;
    const meetings = rows.filter((r) => r.interview).length,
        offers = rows.filter((r) => r.offer).length;
    const stats = [
        [
            "Applied",
            submissions,
            new Set(rows.map((r) => r.company)).size + " companies",
            color.Direct
        ],
        ["Replies", replies, percent(replies, submissions) + " of applications", "#d88d40"],
        [
            "Interviews",
            meetings,
            percent(meetings, submissions) + " of applications",
            color.Scheduled
        ],
        [
            "Offers",
            offers,
            rows.filter((r) => r.status === "Accepted").length + " accepted",
            "#9763b7"
        ]
    ];
    $("metrics").replaceChildren(
        ...stats.map(([title, count, subtitle, tint]) => {
            const box = document.createElement("div");
            box.className = "stat";
            box.style.setProperty("--dot", tint);
            box.append(
                text("b", title),
                text("strong", count.toLocaleString()),
                text("small", subtitle)
            );
            return box;
        })
    );
}

function svgNode(tag, attributes, label) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (label !== undefined) node.textContent = label;
    return node;
}

function drill(label, ids) {
    selection = { label, ids: new Set(ids) };
    page = 0;
    $("search").value = "";
    $("outcome").value = "";
    due = false;
    list();
    $("focus").focus({ preventScroll: true });
    $("records").scrollIntoView({ block: "start" });
}

function draw(rows) {
    const area = $("diagram");
    area.replaceChildren();
    $("transitions").replaceChildren();
    if (!rows.length) {
        const empty = text("p", "No applications match these filters.");
        empty.className = "empty";
        area.append(empty);
        $("transitions").append(empty.cloneNode(true));
        return;
    }
    const graph = flow(rows);
    const width = Math.max(
        1020,
        275 + 128 * (2 + Math.max(...rows.map((r) => r.rounds.length + (r.offer ? 1 : 0))))
    );
    const height = Math.max(386, graph.nodes.filter((n) => n.kind === "outcome").length * 45 + 42);
    // Keep early exits at the top and the offer decisions together, so
    // long interview paths don't run under the unanswered applications.
    const exitOrder = [
        "Ghosted",
        "No reply >35d",
        "Waiting",
        "Rejected",
        "Closed",
        "Withdrawn",
        "Replied",
        "In progress",
        "Scheduled",
        "Offer pending",
        "Declined",
        "Accepted"
    ];
    const layout = sankey()
        .nodeId((n) => n.id)
        .nodeSort((a, b) =>
            a.kind === "outcome"
                ? exitOrder.indexOf(a.label) - exitOrder.indexOf(b.label)
                : b.ids.length - a.ids.length
        )
        .nodeWidth(10)
        .nodePadding(30)
        .extent([
            [158, 20],
            [width - 154, height - 26]
        ]);
    const { links, nodes } = layout(graph);
    // Keep small round labels away from the dense ribbons near the top.
    for (const n of nodes.filter((n) => n.kind === "round" || n.kind === "offer")) {
        const peers = nodes.filter((other) => other.layer === n.layer);
        if (peers.length === 1 && n.value / rows.length < 0.11) {
            const h = n.y1 - n.y0;
            n.y0 = height - 50 - h;
            n.y1 = n.y0 + h;
        }
    }
    layout.update(graph);
    const svg = svgNode("svg", {
        viewBox: "0 0 " + width + " " + height,
        role: "group",
        "aria-label": "Application paths from source to status"
    });
    svg.style.minWidth = width * 0.9 + "px";
    const parts = [];
    function interactive(node, label, ids) {
        node.setAttribute("role", "button");
        node.setAttribute("tabindex", "0");
        node.setAttribute("aria-label", label);
        node.append(svgNode("title", {}, label));
        node.onclick = () => drill(label, ids);
        node.onkeydown = (e) => {
            if (["Enter", " "].includes(e.key)) {
                e.preventDefault();
                node.onclick();
            }
        };
        const selected = new Set(ids);
        parts.push({ node, ids });
        node.onmouseenter = node.onfocus = () => {
            for (const part of parts)
                part.node.classList.toggle("muted", !part.ids.some((id) => selected.has(id)));
        };
        node.onmouseleave = node.onblur = () =>
            parts.forEach((p) => p.node.classList.remove("muted"));
        svg.append(node);
    }
    const path = sankeyLinkHorizontal();
    const table = document.createElement("table");
    table.setAttribute("aria-label", "Transitions between application stages");
    const head = table.createTHead().insertRow();
    for (const name of ["From", "To", "Applications", "Share of origin"])
        head.append(text("th", name));
    const body = table.createTBody();
    for (const link of links.sort((a, b) => a.source.depth - b.source.depth || b.value - a.value)) {
        const { source, target, value, ids } = link;
        const label = source.label + " → " + target.label + " · " + value;
        const ribbon = svgNode("path", {
            d: path(link),
            fill: "none",
            stroke: ink(target.kind === "total" ? source : target),
            "stroke-width": Math.max(0.9, link.width),
            "stroke-opacity": 0.45
        });
        interactive(ribbon, label, ids);
        const row = body.insertRow();
        row.insertCell().append(button(source.label, () => drill(label, ids)));
        for (const cell of [target.label, value, percent(value, source.value)])
            row.insertCell().textContent = cell;
    }
    $("transitions").append(table);
    for (const n of nodes) {
        const group = svgNode("g", {});
        group.append(
            svgNode("rect", {
                x: n.x0,
                y: n.y0,
                width: 10,
                height: Math.max(n.y1 - n.y0, 2),
                fill: ink(n),
                rx: 2
            })
        );
        const first = n.kind === "source",
            last = n.kind === "outcome";
        const attr =
            first || last
                ? {
                      x: first ? n.x0 - 9 : n.x1 + 9,
                      y: (n.y0 + n.y1) / 2 + 4,
                      "text-anchor": first ? "end" : "start"
                  }
                : {
                      x: (n.x0 + n.x1) / 2,
                      y: n.y0 > 42 ? n.y0 - 9 : (n.y0 + n.y1) / 2,
                      "text-anchor": "middle"
                  };
        const label = n.label + " · " + n.value;
        group.append(svgNode("text", attr, label));
        interactive(group, label, n.ids);
    }
    area.append(svg);
}

function subset() {
    return records.filter(
        (r) =>
            (!$("period").value ||
                (Date.parse(data.today) - Date.parse(r.applied)) / 86400000 <
                    Number($("period").value)) &&
            (!$("source").value || $("source").value === r.source) &&
            (!$("kind").value || $("kind").value === r.kind)
    );
}

function list() {
    $("focus").hidden = !selection;
    $("focus").textContent = selection ? selection.label + "  ×" : "";
    $("due").setAttribute("aria-pressed", due);
    const query = $("search").value.trim().toLowerCase();
    const rows = subset()
        .filter(
            (r) =>
                (!selection || selection.ids.has(r.id)) &&
                (!due || r.due) &&
                (!$("outcome").value || r.status === $("outcome").value) &&
                [r.company, r.title, r.location].join(" ").toLowerCase().includes(query)
        )
        .sort((a, b) =>
            a[sort] && b[sort]
                ? direction * a[sort].localeCompare(b[sort])
                : Number(!!b[sort]) - Number(!!a[sort])
        );
    $("count").textContent = rows.length;
    for (const node of document.querySelectorAll("[data-sort]")) {
        node.parentElement.setAttribute(
            "aria-sort",
            node.dataset.sort === sort ? (direction === 1 ? "ascending" : "descending") : "none"
        );
    }
    const start = page * size,
        visible = rows.slice(start, start + size);
    $("rows").replaceChildren();
    for (const app of visible) {
        const row = $("rows").insertRow();
        row.insertCell().append(
            button(app.company, () => detail(app)),
            text("small", app.title)
        );
        row.insertCell().textContent = dateText(app.applied);
        row.insertCell().textContent = app.source;
        const pill = text("span", app.status);
        pill.className = "pill";
        pill.style.background = (color[app.status] ?? "#7296c4") + "25";
        pill.style.color = "#26374b";
        row.insertCell().append(pill);
        row.insertCell().textContent = dateText(app.next);
        const follow = row.insertCell();
        follow.textContent = dateText(app.followUp);
        if (app.due) follow.className = "late";
    }
    if (!visible.length) {
        const cell = $("rows").insertRow().insertCell();
        cell.colSpan = 6;
        cell.className = "empty";
        cell.textContent = "No matches. Reset the filters to see all applications.";
    }
    $("range").textContent = rows.length
        ? start + 1 + "–" + (start + visible.length) + " of " + rows.length
        : "No results";
    $("prev").disabled = !start;
    $("next").disabled = start + size >= rows.length;
}

function addRound(when = "", label = "") {
    const div = document.createElement("div");
    div.className = "pair";
    const date = document.createElement("input");
    date.type = "date";
    date.value = when;
    date.required = true;
    date.readOnly = active.interviews.includes(when);
    date.setAttribute("aria-label", "Round date");
    const pick = document.createElement("select");
    pick.setAttribute("aria-label", "Stage");
    if (date.readOnly) pick.add(new Option("Numbered round", ""));
    options(pick, roundNames);
    if (label) pick.value = label;
    div.append(date, pick);
    if (!date.readOnly) div.append(button("Remove", () => div.remove()));
    $("rounds").append(div);
}

function detail(app) {
    active = app;
    $("company").textContent = app.company;
    $("role").textContent = [app.title, app.location].filter(Boolean).join(" · ");
    $("posting").hidden = !app.url;
    if (app.url) $("posting").href = app.url;
    const statusDate =
        app.progress.outcome === app.status ? app.progress.asOf : app.outcomeOn || app.replyOn;
    const timeline = [
        [app.applied, "Applied · " + app.source],
        ...app.rounds.map((r) => [r.date, r.label]),
        [statusDate, app.status]
    ];
    if (app.followUp) timeline.push([app.followUp, "Follow up"]);
    $("timeline").replaceChildren(
        ...timeline.map(([date, label]) => {
            const line = document.createElement("div");
            line.append(text("span", dateText(date)), text("strong", label));
            return line;
        })
    );
    $("rounds").replaceChildren();
    for (const { date } of app.rounds) addRound(date, app.progress.labels?.[date]);
    $("followUp").value = app.followUp;
    $("result").value = app.progress.outcome === app.status ? app.status : "";
    $("error").textContent = "";
    $("detail").showModal();
}

$("edit").onsubmit = async (event) => {
    event.preventDefault();
    const labels = {};
    const used = new Set();
    for (const row of $("rounds").children) {
        const [date, stage] = row.children;
        if (used.has(date.value)) {
            $("error").textContent = "Use one round per date.";
            return;
        }
        used.add(date.value);
        if (stage.value) labels[date.value] = stage.value;
    }
    const entry = { labels, followUp: $("followUp").value, outcome: $("result").value };
    try {
        const response = await fetch("/progress", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entry, revision: data.revision, id: active.id })
        });
        if (response.status === 409) throw new Error("Records changed. Reload before saving.");
        if (!response.ok) throw new Error("Unable to save. Check the dates and local editor.");
        const saved = await response.json();
        data.revision = saved.revision;
        data.progress[active.id] = saved.entry;
        $("detail").close();
        load();
        refresh();
    } catch (e) {
        $("error").textContent = e.message;
    }
};

function refresh() {
    selection = null;
    page = 0;
    const rows = subset();
    metrics(rows);
    draw(rows);
    list();
}
function tab(chart) {
    $("chartTab").setAttribute("aria-pressed", chart);
    $("tableTab").setAttribute("aria-pressed", !chart);
    $("diagram").hidden = !chart;
    $("transitions").hidden = chart;
}
$("today").textContent = dateText(data.today);
$("edit").hidden = !data.editable;
$("offline").hidden = data.editable;
if (data.editable) $("mode").textContent = "Local editor";
else $("hint").textContent = "Refresh with npm run dashboard.";
options($("result"), outcomes);
$("add").onclick = () => addRound();
$("close").onclick = () => $("detail").close();
$("chartTab").onclick = () => tab(true);
$("tableTab").onclick = () => tab(false);
$("prev").onclick = () => {
    page--;
    list();
};
$("next").onclick = () => {
    page++;
    list();
};
$("focus").onclick = () => {
    selection = null;
    page = 0;
    list();
};
$("due").onclick = () => {
    due = !due;
    page = 0;
    list();
};
for (const node of document.querySelectorAll("[data-sort]")) {
    node.onclick = () => {
        direction = sort === node.dataset.sort ? -direction : 1;
        sort = node.dataset.sort;
        page = 0;
        list();
    };
}
for (const id of ["source", "period", "kind"]) $(id).onchange = refresh;
for (const id of ["outcome", "search"])
    $(id).oninput = () => {
        page = 0;
        list();
    };
$("reset").onclick = () => {
    for (const id of ["source", "period", "kind", "search", "outcome"]) $(id).value = "";
    due = false;
    sort = "applied";
    direction = -1;
    refresh();
};
load();
refresh();
