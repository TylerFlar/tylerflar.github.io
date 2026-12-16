// Pack the BNN testbench fixtures and verify the actual browser arithmetic.
import fs from "node:fs";
import assert from "node:assert/strict";
const url = new URL("../../src/assets/js/demos/network.js", import.meta.url);
const { network } = await import(
    "data:text/javascript;base64," + fs.readFileSync(url).toString("base64")
);
const source = fs.readFileSync(process.argv[2], "utf8");
const table = (name) => {
    const m = source.match(new RegExp("\\b" + name + "(?:\\[\\d+\\])+\\s*=\\s*(\\{[^;]+\\});"));
    if (!m) throw Error("Missing " + name);
    return JSON.parse(m[1].replaceAll("{", "[").replaceAll("}", "]"));
};
const values = ["fc1w", "fc2w", "fc3w", "test_inputs"].flatMap((name) => table(name).flat());
const labels = table("test_labels");
const buffer = new ArrayBuffer(values.length * 2 + labels.length);
const data = new DataView(buffer);
values.forEach((word, i) => data.setUint16(2 * i, word, true));
new Uint8Array(buffer, 2 * values.length).set(labels);
const { images, predict, pack, dense } = network(buffer);
const expected = ["golden_layer1", "golden_layer2", "golden_output"].map(table);
let checks = 0;
const misses = [];
images.forEach((img, i) => {
    const { scores, digit } = predict(img);
    const tests = [
        [dense(img, 0), expected[0][i]],
        [dense(pack(expected[0][i]), 1), expected[1][i]],
        [dense(pack(expected[1][i]), 2), expected[2][i]],
        [scores, expected[2][i]]
    ];
    for (const [actual, target] of tests) {
        assert.deepEqual([...actual], target);
        checks += target.length;
    }
    if (digit !== labels[i]) misses.push(i + 1);
});
assert.equal(misses.length, 11);
assert.equal(checks, 21200);
fs.writeFileSync(
    new URL("../../src/assets/demos/digits.bin", import.meta.url),
    new Uint8Array(buffer)
);
console.log(checks, "checks matched,", buffer.byteLength, "bytes, misclassified samples", misses);
