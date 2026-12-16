"use strict";
// Explore a tools/list snapshot. No MCP transport or account is needed.
(async () => {
    const root = document.getElementById("demo");
    const get = (selector) => root.querySelector(selector);
    const select = get("select"),
        fields = get(".tool-fields"),
        details = get(".tool-argument");
    const catalog = await fetch(root.dataset.src).then((response) => response.json());
    function type(field) {
        if (field.type === "array") return type(field.items) + "[]";
        return field.type || (field.anyOf || []).map(type).join(" / ") || "any";
    }
    function fieldInfo(field, required) {
        details.replaceChildren();
        const info = document.createElement("strong");
        info.textContent = type(field) + (required ? " · required" : " · optional");
        details.append(info);
        if (field.description) details.append("  " + field.description);
        const values = field.enum || field.items?.enum || Object.keys(field.properties || {});
        if (!values.length) return;
        const choices = document.createElement("div");
        choices.textContent = values.join(" · ");
        details.append(choices);
    }
    function inspect() {
        const [service, key] = select.value.split("/");
        const [description, schema, required] = catalog[service][key];
        get(".tool-description").textContent = description;
        const names = Object.keys(schema);
        fields.replaceChildren(...names.map((name) => new Option(name, name)));
        fields.parentElement.hidden = !names.length;
        details.textContent = "No inputs";
        if (!names.length) return;
        fields.value = names.find((name) => schema[name].enum) ?? names[0];
        fields.onchange = () => fieldInfo(schema[fields.value], required.includes(fields.value));
        fields.onchange();
    }
    for (const [id, label] of [
        ["canvas", "Canvas"],
        ["multi-google", "Multi-Google"],
        ["fitbit", "Fitbit"]
    ]) {
        const group = document.createElement("optgroup");
        group.label = label;
        for (const key of Object.keys(catalog[id]).sort())
            group.append(new Option(key, id + "/" + key));
        select.append(group);
    }
    select.onchange = inspect;
    select.value = "canvas/list-assignments";
    inspect();
    root.hidden = false;
})().catch(() => {});
