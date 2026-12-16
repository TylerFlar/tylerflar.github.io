// Original low-resolution illustrations for the read-only PPO tape. No art assets
// are read: the tape supplies the identifiers and determines which faces to draw.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import sharp from "sharp";

const output = (name) => new URL("../../src/assets/demos/" + name, import.meta.url);
const [{ frames }] = JSON.parse(gunzipSync(readFileSync(output("ppo.tape"))));
const keys = new Set();
for (const frame of frames) {
    for (const c of [
        ...frame.hand,
        ...frame.jokers,
        ...frame.consumables,
        ...frame.pack,
        ...frame.shop.cards,
        ...frame.shop.boosters,
        ...frame.shop.vouchers
    ]) {
        keys.add(c.face_down ? "back" : c.front || c.key);
    }
}
assert.equal(keys.size, 121);
const W = 42,
    H = 58,
    cols = 11;
const sheet = Buffer.alloc(W * H * keys.size * 4);
const pixel = Buffer.alloc(W * H * 4);
const ink = 0x1d2238,
    navy = 0x293453,
    blue = 0x335894,
    sky = 0x62c6d1,
    ice = 0xb1ece2;
const wine = 0x8d2646,
    red = 0xce3146,
    rose = 0xff7562,
    peach = 0xffcc8b,
    cream = 0xfff5d8,
    white = 0xfffefa;
const green = 0x317b68,
    mint = 0x88df94,
    ochre = 0xb05b24,
    gold = 0xf5ab35,
    yellow = 0xffde68;
const lilac = 0xb994ee,
    violet = 0x643d98,
    purple = 0x482e66,
    pink = 0xe763a4;
const suits = "SHCD";
const colors = [ink, red, 0x1c4259, 0xd8452d];
const stamps = {
    S: [
        "....#....",
        "...###...",
        "..#####..",
        ".#######.",
        "#########",
        "#########",
        ".##.#.##.",
        "...###...",
        "..#####.."
    ],
    H: [
        ".##...##.",
        "####.####",
        "#########",
        "#########",
        ".#######.",
        "..#####..",
        "...###...",
        "....#...."
    ],
    C: [
        "...###...",
        "..#####..",
        "..#####..",
        "...###...",
        ".#######.",
        "#########",
        "###.#.###",
        ".##.#.##.",
        "...###...",
        "..#####.."
    ],
    D: [
        "....#....",
        "...###...",
        "..#####..",
        ".#######.",
        "#########",
        ".#######.",
        "..#####..",
        "...###...",
        "....#...."
    ]
};
const small = {
    S: ["..#..", ".###.", "#####", "##.##", ".###."],
    H: [".#.#.", "#####", "#####", ".###.", "..#.."],
    C: ["..#..", ".###.", "#####", "##.##", ".###."],
    D: ["..#..", ".###.", "#####", ".###.", "..#.."]
};
const ranks = {
    A: [".###.", "##.##", "##.##", "#####", "##.##", "##.##", "##.##"],
    K: ["##.##", "##.##", "####.", "###..", "####.", "##.##", "##.##"],
    Q: [".###.", "##.##", "##.##", "##.##", "#####", ".###.", "...##"],
    J: ["..###", "...##", "...##", "...##", "##.##", "##.##", ".###."],
    T: [".#..###.", "##.##.##", ".#.##.##", ".#.##.##", ".#.##.##", ".#.##.##", "###.###."],
    9: [".###.", "##.##", "##.##", ".####", "...##", "..##.", ".##.."],
    8: [".###.", "##.##", "##.##", ".###.", "##.##", "##.##", ".###."],
    7: ["#####", "...##", "...##", "..##.", "..##.", ".##..", ".##.."],
    6: ["..##.", ".##..", "##...", "####.", "##.##", "##.##", ".###."],
    5: ["#####", "##...", "####.", "...##", "...##", "##.##", ".###."],
    4: ["...##", "..###", ".####", "##.##", "#####", "...##", "...##"],
    3: ["####.", "...##", "...##", ".###.", "...##", "...##", "####."],
    2: [".###.", "##.##", "...##", "..##.", ".##..", "##...", "#####"]
};

function dot(x, y, c) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const i = 4 * (y * W + x);
    pixel[i] = c >> 16;
    pixel[i + 1] = c >> 8;
    pixel[i + 2] = c;
    pixel[i + 3] = 255;
}
function box(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, c);
}
function circle(x, y, rx, ry, c) {
    for (let i = -ry; i <= ry; i++)
        for (let j = -rx; j <= rx; j++)
            if ((j * j) / (rx * rx) + (i * i) / (ry * ry) <= 1.03) dot(x + j, y + i, c);
}
function line(x, y, u, v, c, w = 1) {
    const n = Math.max(Math.abs(u - x), Math.abs(v - y), 1);
    for (let i = 0; i <= n; i++)
        box(Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n), w, w, c);
}
function shape(c, ...coords) {
    const edges = [];
    for (let i = 0; i < coords.length; i += 2) {
        const end = (i + 2) % coords.length;
        edges.push([coords[i], coords[i + 1], coords[end], coords[end + 1]]);
    }
    for (let y = 0; y < H; y++) {
        const xs = [];
        for (const [x1, y1, x2, y2] of edges) {
            if (y1 > y !== y2 > y) xs.push(x1 + ((x2 - x1) * (y - y1)) / (y2 - y1));
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i < xs.length; i += 2)
            for (let x = Math.ceil(xs[i]); x <= xs[i + 1]; x++) dot(x, y, c);
    }
    for (const e of edges) line(...e, c);
}
function stamp(rows, x, y, c, flip = false, scale = 1) {
    rows.forEach((r, j) =>
        [...r].forEach((cell, i) => {
            if (cell === ".") return;
            const u = x + i * scale,
                v = y + j * scale;
            box(flip ? W - u - scale : u, flip ? H - v - scale : v, scale, scale, c);
        })
    );
}
function star(x, y, c = cream, n = 2) {
    line(x - n, y, x + n, y, c);
    line(x, y - n, x, y + n, c);
    if (n > 2) box(x - 1, y - 1, 3, 3, c);
}
function base(c, edge = ink, rim = cream) {
    for (let y = 0; y < H; y++) {
        const d = Math.min(y, H - 1 - y);
        const left = d === 0 ? 3 : d === 1 ? 1 : 0;
        box(left, y, W - 2 * left, 1, d === 0 || y > H - 3 ? edge : c);
        if (d) {
            dot(left, y, edge);
            dot(W - 1 - left, y, edge);
            if (d === 1 && y === 1) box(left + 1, y, W - 2 * left - 2, 1, rim);
            if (d >= 2) dot(left + 1, y, rim);
        }
    }
}
function mirror() {
    for (let i = 0; i < (W * H) / 2; i++) {
        const j = W * H - 1 - i;
        for (let k = 0; k < 4; k++) pixel[j * 4 + k] = pixel[i * 4 + k];
    }
}
// A paired, double-ended portrait. The two suits use different brocade.
function court(suit, rank) {
    const isRed = suit === "H" || suit === "D";
    const main = isRed ? red : blue,
        other = isRed ? blue : red;
    const shadow = isRed ? wine : navy;
    box(10, 3, 25, 26, ink);
    box(11, 4, 23, 25, cream);
    for (let x = 12; x < 34; x += 4) for (let y = 5; y < 28; y += 4) dot(x, y, gold);
    shape(ink, 7, 28, 8, 24, 15, 20, 17, 17, 23, 18, 29, 22, 34, 28);
    shape(main, 8, 28, 9, 25, 16, 21, 23, 20, 29, 23, 33, 28);
    shape(other, 9, 28, 13, 23, 17, 22, 23, 28);
    line(14, 23, 20, 28, yellow, 2);
    line(19, 21, 27, 28, gold, 2);
    for (let k = 0; k < 3; k++) dot(16 + 3 * k, 25 + k, white);
    // hair, cheek and profile
    circle(20, 14, 7, 8, ink);
    circle(18, 15, 4, 6, ochre);
    box(15, 13, 3, 7, gold);
    box(13, 18, 3, 4, ink);
    box(14, 18, 2, 3, gold);
    box(20, 11, 7, 8, peach);
    box(21, 18, 5, 2, peach);
    box(21, 12, 5, 4, cream);
    box(24, 13, 2, 2, ink);
    box(22, 12, 4, 1, ink);
    box(26, 15, 3, 2, ink);
    box(26, 15, 2, 1, peach);
    box(24, 17, 3, 1, red);
    box(21, 20, 5, 1, ink);
    box(18, 20, 2, 2, cream);
    if (rank === "K") {
        shape(ink, 18, 15, 23, 18, 28, 18, 26, 24, 22, 23, 18, 20);
        line(19, 17, 24, 22, ochre, 2);
        line(22, 19, 26, 19, gold);
        line(30, 12, 30, 24, ink, 2);
        line(28, 20, 33, 20, gold, 2);
    }
    if (rank === "J") {
        shape(ink, 12, 10, 16, 6, 24, 5, 29, 10, 28, 12, 15, 12);
        shape(main, 14, 9, 17, 7, 23, 6, 27, 10, 15, 11);
        box(15, 10, 13, 2, gold);
        line(14, 13, 10, 6, other, 2);
        box(10, 5, 3, 2, other);
        line(17, 8, 22, 7, white);
    } else {
        shape(ink, 13, 5, 18, 8, 21, 4, 24, 8, 29, 5, 27, 12, 15, 12);
        shape(gold, 14, 6, 18, 10, 21, 5, 24, 10, 28, 6, 26, 11, 16, 11);
        box(17, 10, 10, 1, yellow);
        box(20, 9, 3, 3, main);
        if (rank === "Q") {
            circle(30, 18, 3, 3, other);
            star(30, 18, yellow, 1);
            line(29, 22, 27, 26, green);
        }
    }
    if (suit === "C" || suit === "D") {
        box(12, 24, 3, 3, shadow);
        star(13, 25, cream, 1);
    }
    box(7, 28, 28, 1, ink);
}

function card(front) {
    const [s, rank] = front.split("_");
    const r = rank === "10" ? "T" : rank;
    const color = colors[suits.indexOf(s)];
    const art = stamps[s];
    base(0xfffbec, 0xcbbfa9, white);
    stamp(ranks[r], r === "T" ? 2 : 3, 3, color);
    stamp(small[s], 3, 11, color);
    if (["J", "Q", "K"].includes(r)) {
        court(s, r);
        mirror();
        return;
    }
    mirror();
    if (r === "A") {
        stamp(art, 12, 29 - art.length, color, false, 2);
        return;
    }
    function pip(x, y) {
        const reverse = y > 29;
        stamp(
            art,
            (reverse ? W - x : x) - 4,
            (reverse ? H - y : y) - Math.floor(art.length / 2),
            color,
            reverse
        );
    }
    const n = r === "T" ? 10 : Number(r);
    if (n < 4) {
        pip(21, 10);
        pip(21, 48);
    } else {
        const rows = n < 6 ? [10, 48] : n < 9 ? [10, 29, 48] : [9, 22, 36, 49];
        for (const y of rows) {
            pip(13, y);
            pip(29, y);
        }
    }
    if ([3, 5, 9].includes(n)) pip(21, 29);
    if ([7, 8].includes(n)) pip(21, 19);
    if (n === 8) pip(21, 39);
    if (n === 10) {
        pip(21, 15);
        pip(21, 43);
    }
}

// Small spot illustrations. The eight owned jokers have individual silhouettes.
function crow(main, light, mask = false) {
    shape(ink, 8, 42, 13, 32, 11, 20, 17, 14, 25, 13, 32, 21, 29, 31, 32, 41);
    shape(main, 10, 41, 15, 31, 13, 21, 17, 16, 24, 15, 30, 21, 28, 30, 30, 40);
    shape(ink, 17, 16, 12, 12, 21, 14, 15, 10, 24, 13, 28, 16);
    shape(ink, 22, 24, 30, 22, 38, 28, 29, 30, 25, 32);
    shape(light, 26, 25, 30, 24, 36, 27, 26, 28);
    circle(23, 21, 3, 3, white);
    box(24, 20, 2, 3, ink);
    box(15, 23, 3, 2, light);
    shape(ink, 11, 42, 8, 46, 9, 35, 16, 28, 21, 31, 18, 39);
    line(11, 39, 17, 32, main, 2);
    if (mask) {
        line(17, 16, 25, 20, ink, 3);
        line(22, 20, 27, 20, light);
    }
}
function gem(cx, cy, sz, c, b) {
    shape(ink, cx, cy - sz, cx + sz, cy, cx, cy + sz, cx - sz, cy);
    --sz;
    shape(c, cx, cy - sz, cx + sz, cy, cx, cy + sz, cx - sz, cy);
    shape(b, cx, cy - sz, cx + sz, cy, cx, cy + sz);
    line(cx - sz + 2, cy, cx, cy - sz + 2, cream);
}
function coin(x, y, r) {
    circle(x, y, r, r, ink);
    circle(x, y, r - 1, r - 1, gold);
    circle(x, y, r - 3, r - 3, ochre);
    circle(x, y - 1, r - 4, r - 4, yellow);
    star(x - r + 2, y - 3, white, 2);
}
function animal(gray) {
    const fur = gray ? 0x9693aa : 0xf57826;
    const head = [6, 12, 16, 19, 25, 19, 35, 12, 33, 26, 37, 33, 21, 44, 4, 33, 8, 26];
    shape(ink, ...head);
    shape(fur, 8, 15, 16, 21, 25, 21, 33, 15, 31, 26, 35, 32, 21, 42, 6, 32, 10, 26);
    shape(ink, 10, 19, 14, 22, 11, 25);
    shape(ink, 31, 19, 27, 22, 30, 25);
    shape(cream, 7, 32, 15, 31, 21, 36, 26, 31, 34, 32, 21, 42);
    if (gray) {
        shape(ink, 7, 27, 17, 25, 22, 29, 29, 25, 33, 27, 31, 33, 24, 33, 21, 31, 14, 33, 9, 32);
    }
    for (const x of [12, 24]) {
        box(x, 28, 6, 3, gray ? yellow : ink);
        box(x + 2, 28, 2, 3, gray ? ink : white);
    }
    line(12, 26, 17, 28, ink, 2);
    line(23, 28, 29, 26, ink, 2);
    shape(ink, 17, 35, 24, 35, 21, 39);
}
function item(key, index) {
    const swatches = [
        [navy, sky],
        [purple, lilac],
        [wine, rose],
        [blue, ice],
        [0x146060, mint],
        [0x613e5b, peach]
    ];
    const [bg, light] = swatches[index % swatches.length];
    const pack = key.startsWith("p_"),
        ticket = key.startsWith("v_");
    if (key === "back") {
        base(cream, ink, white);
        box(3, 3, 36, 52, wine);
        for (let i = -50; i < 38; i += 7)
            for (let y = 5; y < 53; y++) {
                for (const x of [i + y, 40 - i - y]) if (x >= 5 && x < 37) dot(x, y, rose);
            }
        gem(20, 28, 17, red, wine);
        stamp(stamps.S, 16, 24, cream);
        star(20, 9, gold);
        star(20, 47, gold);
        return;
    }
    base(bg, ink, light);
    for (let j = 3; j < 55; j++)
        for (let i = 3; i < 39; i++) if ((i + j * 3 + index) % 9 === 0) dot(i, j, ink);
    for (const x of [2, 39]) line(x, 3, x, 53, light);
    for (const y of [3, 53]) line(2, y, 39, y, light);
    if (pack) {
        for (const y of [2, 50]) {
            box(2, y, 38, 5, light);
            for (let x = 3; x <= 38; x += 3) box(x, y, 1, 5, bg);
        }
        shape(light, 3, 9, 9, 18, 8, 34, 3, 48);
        shape(ink, 39, 10, 33, 19, 34, 33, 39, 48);
    } else if (ticket) {
        for (const y of [10, 46]) for (let x = 2; x <= 36; x += 5) box(x, y, 3, 1, light);
    } else {
        for (const [x, y] of [
            [6, 7],
            [35, 49],
            [8, 43],
            [34, 11]
        ])
            star(x, y, cream);
        for (const y of [7, 49]) {
            box(14, y, 14, 1, light);
            star(21, y, light);
        }
    }
    switch (key) {
        case "j_greedy_joker":
        case "v_seed_money":
            for (const x of [7, 22]) {
                for (let y = 40; y >= 24 + (x === 7 ? 0 : 9); y -= 4) {
                    box(x, y, 14, 4, ink);
                    box(x + 1, y, 12, 3, gold);
                    box(x + 3, y, 3, 2, yellow);
                }
            }
            coin(24, 22, 11);
            gem(24, 22, 6, red, wine);
            star(33, 13, white, 3);
            return;
        case "j_mad":
            shape(
                gold,
                4,
                20,
                15,
                23,
                13,
                9,
                23,
                19,
                34,
                11,
                31,
                26,
                39,
                34,
                25,
                35,
                26,
                47,
                16,
                39,
                4,
                46,
                8,
                30
            );
            crow(red, yellow, true);
            line(28, 13, 33, 8, cream, 2);
            return;
        case "j_walkie_talkie":
            box(10, 8, 4, 22, ink);
            box(11, 8, 1, 20, sky);
            box(23, 16, 6, 6, ink);
            box(9, 19, 23, 27, ink);
            box(11, 21, 19, 23, blue);
            box(11, 21, 3, 23, sky);
            box(14, 23, 14, 8, ink);
            box(15, 24, 12, 6, mint);
            for (let j = 0; j < 4; j++) box(16 + j * 3, 28 - j, 2, j + 1, green);
            for (let j = 0; j < 3; j++) box(16, 34 + j * 3, 11, 2, ink);
            box(7, 24, 3, 6, rose);
            box(14, 20, 4, 2, red);
            for (let j = 0; j < 2; j++) {
                line(17 + j * 5, 10, 19 + j * 5, 13, yellow);
                line(19 + j * 5, 13, 17 + j * 5, 16, yellow);
            }
            return;
        case "j_sly":
            animal(false);
            return;
        case "j_wily":
            animal(true);
            return;
        case "j_gros_michel":
            for (let k = 0; k < 3; k++) {
                let j = k * 3;
                shape(
                    ink,
                    23,
                    15,
                    29,
                    14,
                    33 + j,
                    26,
                    30 + j,
                    35,
                    18 + j,
                    42,
                    5 + j,
                    39,
                    4 + j,
                    35,
                    18,
                    30,
                    23,
                    23
                );
                shape(
                    k === 2 ? yellow : gold,
                    24,
                    16,
                    28,
                    16,
                    31 + j,
                    26,
                    29 + j,
                    34,
                    18 + j,
                    40,
                    6 + j,
                    38,
                    6 + j,
                    36,
                    19,
                    31,
                    24,
                    23
                );
            }
            line(26, 18, 23, 11, green, 4);
            box(22, 10, 6, 3, ink);
            line(20, 36, 30, 29, cream, 2);
            box(10, 35, 4, 4, ink);
            return;
        case "j_card_sharp":
        case "v_magic_trick":
            for (const [dx, dy] of [
                [-6, 6],
                [-3, 3],
                [0, 0]
            ]) {
                box(14 + dx, 12 + dy, 20, 27, ink);
                box(15 + dx, 13 + dy, 18, 25, cream);
                stamp(stamps.S, 20 + dx, 21 + dy, ink);
                stamp(small.H, 16 + dx, 14 + dy, red);
            }
            star(33, 13, yellow, 4);
            star(9, 39, yellow, 2);
            return;
        case "j_fortune_teller":
        case "c_high_priestess":
            shape(ink, 12, 35, 29, 35, 34, 45, 7, 45);
            box(10, 39, 21, 4, gold);
            circle(20, 26, 14, 14, ink);
            circle(20, 26, 12, 12, violet);
            circle(19, 24, 10, 9, lilac);
            circle(19, 23, 8, 6, sky);
            star(17, 19, white, 4);
            star(24, 28, ice, 2);
            line(12, 32, 26, 19, ice);
            box(11, 41, 20, 2, ochre);
            return;
        case "j_egg":
            circle(20, 28, 12, 15, ink);
            circle(20, 28, 10, 14, cream);
            circle(22, 31, 7, 7, gold);
            star(23, 29, white);
            return;
        case "j_hanging_chad":
        case "j_reserved_parking":
        case "v_blank":
            box(8, 14, 26, 28, ink);
            box(10, 16, 22, 24, white);
            box(10, 16, 22, 6, blue);
            for (let i = 0; i < 4; i++) box(13, 25 + i * 4, 15 - i * 2, 2, navy);
            if (key === "j_hanging_chad") box(21, 33, 7, 5, red);
            return;
        case "j_ice_cream":
            shape(ochre, 10, 24, 30, 24, 20, 46);
            shape(peach, 13, 26, 27, 26, 20, 42);
            circle(20, 22, 11, 10, cream);
            circle(19, 19, 9, 8, pink);
            for (const x of [12, 17, 24]) box(x, 26, 3, 6, cream);
            star(25, 15, yellow);
            return;
        case "j_mystic_summit":
        case "c_tower":
            circle(26, 20, 8, 8, yellow);
            shape(ink, 4, 44, 16, 14, 24, 30, 29, 23, 37, 44);
            shape(ice, 12, 29, 16, 14, 21, 24, 16, 22);
            shape(blue, 13, 43, 20, 31, 28, 43);
            return;
        case "j_square":
            for (let k = 0; k < 5; k++)
                box(
                    7 + k * 3,
                    15 + k * 3,
                    28 - k * 6,
                    28 - k * 6,
                    [gold, red, cream, blue, navy][k]
                );
            return;
        case "j_onyx_agate":
        case "j_arrowhead":
        case "j_idol":
            gem(20, 28, 15, key === "j_idol" ? gold : blue, ink);
            gem(20, 28, 9, light, navy);
            return;
        case "j_banner":
            box(8, 11, 3, 35, gold);
            shape(red, 11, 14, 35, 14, 28, 23, 35, 32, 11, 32);
            star(20, 23, yellow, 4);
            return;
        case "j_juggler":
        case "j_superposition":
            for (let n = 0; n < 5; n++) {
                const x = 20 + Math.round(Math.sin(n * 1.256) * 11),
                    y = 28 - Math.round(Math.cos(n * 1.256) * 11);
                circle(x, y, 5, 5, [gold, mint, rose, ice, lilac][n]);
                dot(x - 1, y - 2, white);
            }
            return;
        case "j_drunkard":
            box(12, 18, 17, 24, cream);
            box(12, 23, 16, 19, gold);
            box(14, 24, 3, 16, yellow);
            line(29, 23, 33, 23, cream, 3);
            line(33, 24, 33, 34, cream, 3);
            line(29, 34, 33, 34, cream, 3);
            for (let i = 0; i < 3; i++) circle(13 + 6 * i, 18, 5, 5, white);
            return;
        case "v_telescope":
            line(12, 42, 21, 30, gold, 2);
            line(21, 30, 29, 42, gold, 2);
            line(7, 31, 26, 17, ink, 7);
            line(8, 31, 27, 17, sky, 5);
            line(25, 14, 31, 23, gold, 3);
            star(33, 11, white);
            return;
    }
    if (
        key.startsWith("c_") ||
        key.includes("celestial") ||
        key.includes("planet") ||
        key === "j_space" ||
        key === "j_shoot_the_moon"
    ) {
        const fill = [pink, red, sky, green, gold, lilac][index % 6];
        circle(20, 28, 12, 12, ink);
        circle(20, 28, 11, 11, fill);
        circle(18, 26, 8, 8, light);
        circle(16, 22, 3, 2, white);
        if (key === "c_saturn" || key.includes("celestial")) line(5, 32, 32, 20, yellow, 3);
        else line(11, 27, 20, 34, fill, 2);
        star(8, 14, cream, 3);
        star(30, 38, white);
        return;
    }
    if (key.startsWith("p_")) {
        if (key.includes("buffoon")) crow(sky, yellow);
        else if (key.includes("arcana")) {
            gem(20, 28, 13, violet, purple);
            star(20, 28, white, 4);
        } else {
            box(11, 15, 20, 26, cream);
            stamp(stamps.H, 16, 24, red);
        }
        if (key.includes("jumbo")) star(29, 16, yellow, 4);
        return;
    }
    crow([sky, violet, green, red, ochre, blue][index % 6], light, index % 2 === 0);
    if (index % 3 === 0) {
        box(8, 10, 19, 5, gold);
        box(12, 7, 12, 4, ink);
    }
    star(31, 38, yellow, 3);
}

const coordinates = {};
let index = 0;
for (const key of [...keys].sort()) {
    pixel.fill(0);
    const x = index % cols,
        y = Math.floor(index / cols);
    if (/^[SHDC]_/.test(key)) card(key);
    else item(key, index);
    for (let row = 0; row < H; row++) {
        const destination = ((H * y + row) * W * cols + x * W) * 4;
        pixel.copy(sheet, destination, row * W * 4, (row + 1) * W * 4);
    }
    coordinates[key] = [x, y];
    index++;
}
const png = await sharp(sheet, { raw: { width: W * cols, height: H * cols, channels: 4 } })
    .png({ compressionLevel: 9, palette: true, dither: 0 })
    .toBuffer();
writeFileSync(output("table.png"), png);
writeFileSync(new URL("../../src/_data/deck.json", import.meta.url), JSON.stringify(coordinates));
console.log(index, "original tiles,", png.length, "bytes");
