// Rebuild the small, exact subset behind the TRAIL example.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { build } from "esbuild";

const root = path.resolve(process.argv[2]);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const { outputFiles } = await build({
    absWorkingDir: root,
    write: false,
    target: "es2020",
    bundle: true,
    minify: true,
    format: "esm",
    stdin: {
        resolveDir: root,
        contents: [
            "export {feedbackPattern} from './src/solver/feedback.ts'",
            "export {filterCandidatesArray} from './src/solver/filter.ts'",
            "export {suggestNext} from './src/solver/scoring.ts'"
        ].join("\n")
    }
});
const code = outputFiles[0].text;
const { feedbackPattern, filterCandidatesArray, suggestNext } = await import(
    "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
const all = read("public/wordlists/en/en-5.txt").trim().split(/\r?\n/);
const original = JSON.parse(read("public/wordlists/en/en-5-priors.json"));
const after = (words, guess) =>
    filterCandidatesArray(words, guess, feedbackPattern(guess, "track"));
const words = after(all, "trail");
const priors = Object.fromEntries(words.map((word) => [word, original[word]]));
assert.equal(words.length, 93);
for (const [guess, total, top] of [
    ["", 93, "trace"],
    ["trace", 7, "track"],
    ["trade", 71, "track"],
    ["traps", 67, "track"]
]) {
    const subset = guess ? after(words, guess) : words;
    const score = (weights) =>
        suggestNext(
            { words: subset, priors: weights },
            { attemptsLeft: guess ? 4 : 5, attemptsMax: 6 }
        );
    assert.equal(subset.length, total);
    assert.deepEqual(score(priors), score(original));
    assert.equal(score(priors)[0].guess, top);
    console.log(guess || "trail", total, top);
}
const header = "/*\n" + read("LICENSE").trim() + "\n*/\n";
fs.writeFileSync(
    new URL("../../src/assets/demos/ibexicon.js", import.meta.url),
    header + code + "\nexport const priors=" + JSON.stringify(priors) + ";\n"
);
