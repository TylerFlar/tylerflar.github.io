// Run the browser's model, without a DOM or a connection to the ground station.
// node tools/demos/survey.mjs
import assert from "node:assert/strict";
import { compare, duration, field, fly, speed } from "../../src/assets/js/demos/survey.mjs";

// No detections means no reason to leave the sweep. Delayed detections
// cannot change the flown path or the leg selected before they arrived.
const silent = () => null;
const sweep = fly(silent, false);
assert.equal(sweep.at(-1).x, field.width);
assert.equal(sweep.at(-1).y, field.height);
assert.deepEqual(fly(silent, true), sweep);
const delayed = fly((x, y, t) => (t <= 40 ? null : 70), true);
assert.deepEqual(delayed.slice(0, 41), sweep.slice(0, 41));
assert(delayed[44].estimate);
assert.notDeepEqual(delayed[44].target, sweep[44].target);

// Use a separate stream for placements and trial seeds. Each pair shares
// one tag, detection draws and receiver noise, not the resulting readings.
let state = 20261216;
function random() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
}

const trials = 1000;
const checkpoints = [180, duration].map((time) => ({ time, errors: [[], []] }));
for (let i = 0; i < trials; i++) {
    const tag = { x: random() * field.width, y: random() * field.height };
    const pair = compare(tag, Math.floor(random() * 2 ** 32));
    // Same observations through the first pass. Only the *next* leg can differ.
    assert.deepEqual(pair[0].slice(0, field.width / speed), pair[1].slice(0, field.width / speed));
    assert.deepEqual(pair[0][field.width / speed].estimate, pair[1][field.width / speed].estimate);
    pair.forEach((track, route) => {
        assert.equal(track.length, duration + 1);
        track.forEach(({ x, y }, t) => {
            assert(x >= 0 && x <= field.width && y >= 0 && y <= field.height);
            if (!t) return;
            const last = track[t - 1];
            assert(Math.abs(Math.hypot(x - last.x, y - last.y) - speed) < 1e-7);
        });
        for (const { time, errors } of checkpoints) {
            const fix = track[time].estimate;
            errors[route].push(Math.hypot(fix.x - tag.x, fix.y - tag.y));
        }
    });
}

for (const { time, errors } of checkpoints) {
    const closer = errors[1].filter((error, i) => error < errors[0][i]).length;
    assert(closer > 0 && closer < trials);
    console.log(
        `After ${time} s (${time * speed} m), adaptive closer in ${closer}/${trials} pairs.`
    );
    for (const [i, name] of ["Lawnmower", "Adaptive"].entries()) {
        const sorted = errors[i].sort((a, b) => a - b);
        const median = (sorted[trials / 2 - 1] + sorted[trials / 2]) / 2;
        console.log(`${name}: median position error ${median.toFixed(1)} m`);
    }
}
