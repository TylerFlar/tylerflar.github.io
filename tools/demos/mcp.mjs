// Read only the public tools' names, descriptions and Zod definitions.
// No server imports, handlers, configuration or credentials.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const catalog = {};
for (const [service, count] of [
    ["canvas", 55],
    ["multi-google", 24],
    ["fitbit", 40]
]) {
    const base = path.resolve(process.argv[2], "claude-" + service + "-mcp");
    const require = createRequire(path.join(base, "package.json"));
    const ts = require("typescript");
    const { z } = require("zod");
    const { zodToJsonSchema } = require("zod-to-json-schema");
    const dir = path.join(base, "src/tools");
    const result = {};
    for (const filename of readdirSync(dir)
        .filter((name) => name.endsWith(".ts"))
        .sort()) {
        const ast = ts.createSourceFile(
            filename,
            readFileSync(path.join(dir, filename), "utf8"),
            ts.ScriptTarget.Latest,
            true
        );
        const vars = new Map([["z", z]]);
        // Only interpret literal values and Zod expressions used in schemas.
        function value(node) {
            if (ts.isStringLiteralLike(node)) return node.text;
            if (ts.isNumericLiteral(node)) return Number(node.text);
            if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
            if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
            if (ts.isIdentifier(node) && vars.has(node.text)) return vars.get(node.text);
            if (ts.isObjectLiteralExpression(node))
                return Object.fromEntries(
                    node.properties.map((p) => [p.name.text, value(p.initializer || p.name)])
                );
            if (ts.isArrayLiteralExpression(node)) return node.elements.map(value);
            if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
                const method = node.expression.name.text;
                const receiver = value(node.expression.expression);
                if (
                    (receiver === z || receiver instanceof z.ZodType) &&
                    /^(array|boolean|default|describe|enum|int|literal|max|min|nullable|number|object|optional|record|string|union|url|email|partial|positive|any|unknown|nonnegative)$/.test(
                        method
                    )
                )
                    return receiver[method](...node.arguments.map(value));
            }
            throw new Error("Unhandled schema in " + filename + ": " + node.getText().slice(0, 85));
        }
        function extract(node) {
            if (ts.isVariableDeclaration(node) && node.initializer?.getText().startsWith("z.")) {
                vars.set(node.name.text, value(node.initializer));
            }
            if (ts.isCallExpression(node) && node.expression.getText() === "server.tool") {
                const [name, desc, fields] = node.arguments.slice(0, 3).map(value);
                const schema = zodToJsonSchema(z.object(fields), { $refStrategy: "none" });
                assert(!Object.hasOwn(result, name));
                result[name] = [desc, schema.properties, schema.required || []];
                return;
            }
            ts.forEachChild(node, extract);
        }
        extract(ast);
    }
    assert.equal(Object.keys(result).length, count);
    catalog[service] = Object.fromEntries(
        Object.entries(result).sort(([a], [b]) => a.localeCompare(b, "en"))
    );
    console.log(service, count);
}
writeFileSync(
    new URL("../../src/assets/demos/tools.json", import.meta.url),
    JSON.stringify(catalog)
);
