// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// scenes.js: the scenery of the places, drawn in the mascots' own pixels: a quay, an olive tree, a stoa and
// a square, somewhere around the Aegean, by day or by night depending on the look. Nothing but drawing:
// who stands there is place.ts, and those that are drawn for a room are draw.js.

(function (A) {
    "use strict";
    const { h } = A;

    const DAY = {
        sky: ["#79BDEB", "#93CCF0", "#B1DCF4", "#D0EAF5", "#EDF1E6"], cloud: ["#FFFFFF", "#E4F1F8"], sun: "#FFF3CF",
        far: "#A5C3D6", near: "#87ADC5", temple: "#EFE9DB", sea: ["#5FAED6", "#489CCB", "#3789BC"], glint: "#CDEBF5",
        wall: ["#FBF4E4", "#DDCFB4"], ground: "#EBDCC0", stone: "#F2E6CE", joint: "#DAC7A3", shade: "#D5C19C",
        pillar: ["#FFFAEE", "#EADFC9", "#CBBB9F"], inside: "#C7B393", inside2: "#B7A182", roof: ["#D9875A", "#C26F45", "#A6583A"], lamp: null,
        leaf: ["#9DB67F", "#7F9C66", "#62804F"], cypress: ["#5C8A6A", "#457056", "#335843"], trunk: ["#A58463", "#86684C"], wood: ["#B98E62", "#97704B", "#74543A"],
        water: ["#8ED0E6", "#66B7D6"], clay: ["#D98A5B", "#B96C43"], cream: "#FFF5E2", grass: ["#B9CF8E", "#A6C07C", "#90AC69"], hill: ["#93B7A4", "#7FA98F"], bloom: ["#FFFFFF", "#F2B24A", "#E58A9B"],
        paper: "#F3E6C8", ink: "#2B2233",
    };
    const NIGHT = {
        sky: ["#12163A", "#1B2150", "#2A2F66", "#443F7C", "#6A5488"], cloud: ["#4A4A86", "#3C3E78"], sun: "#FFF3D6",
        far: "#3C3F74", near: "#2F3364", temple: "#9C97C4", sea: ["#2C3870", "#232E62", "#1B2552"], glint: "#8D93CE",
        wall: ["#8580B2", "#625D8E"], ground: "#4E4A72", stone: "#57537D", joint: "#423E64", shade: "#3E3A5F",
        pillar: ["#A39EC9", "#817CAC", "#5E598A"], inside: "#6E5476", inside2: "#5A4668", roof: ["#8A5468", "#70445A", "#59364B"], lamp: "#FFD27A",
        leaf: ["#5E7A72", "#48635F", "#364D4E"], cypress: ["#3D5A60", "#2E474F", "#22363F"], trunk: ["#65566E", "#4E425A"], wood: ["#7C647C", "#625067", "#4B3D54"],
        water: ["#7FA0D8", "#5B7CBC"], clay: ["#94607A", "#784C64"], cream: "#E9DDF0", grass: ["#4F6670", "#455A66", "#3A4C5B"], hill: ["#3D4C72", "#34416A"], bloom: ["#C9C3EA", "#D8A55C", "#B4748F"],
        paper: "#C9BBD2", ink: "#241C38",
    };
    let C = DAY, k = 3;

    // ---------- drawing ----------
    // A canvas of w × h art pixels; draw(p, disc) fills rectangles, p(x, y, w, h, color), and ellipses.
    function art(w, hh, draw, cls = "") {
        const c = h(`canvas${cls ? `.${cls}` : ""}`, { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(hh)) }), ctx = c.getContext("2d");
        Object.assign(c.style, { width: `${c.width * k}px`, height: `${c.height * k}px` });
        const p = (x, y, a, b, color) => { if (!color || a <= 0 || b <= 0) return; ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(a)), Math.max(1, Math.round(b))); };
        const disc = (cx, cy, r, color, ry = r) => { for (let y = -Math.ceil(ry); y <= ry; y++) { const half = Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)) * r; if (half >= 0.5) p(cx - half, cy + y, 2 * half, 1, color); } };
        draw(p, disc);
        return c;
    }
    const noise = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

    // The sky, with what's far away: a sun or a moon, islands, a temple on one of them.
    function sky(p, disc, W, horizon, { sun = 0.76 } = {}) {
        const n = C.sky.length;
        C.sky.forEach((c, i) => {
            const y0 = Math.round(horizon * (i / n) ** 0.9), y1 = Math.round(horizon * ((i + 1) / n) ** 0.9);
            p(0, y0, W, y1 - y0 + 1, c);
            if (i) for (let x = 0; x < W; x += 4) if ((x / 4 + i) % 2) p(x, y0 - 1, 4, 1, c);
        });
        if (C.lamp) for (let i = 0; i < W * 0.3; i++) p(noise(i, 1) * W, noise(i, 2) * horizon * 0.85, 1, 1, noise(i, 3) > 0.75 ? "#FFF5E2" : "#8C8FC8");
        const sx = Math.round(W * sun), sy = Math.round(horizon * 0.8);
        disc(sx, sy, 9, C.sun);
        if (C.lamp) disc(sx - 4, sy - 2, 8, C.sky[3]);
        const isle = (x0, x1, top, color, seed) => { for (let x = Math.round(x0); x < x1; x++) { const u = (x - x0) / (x1 - x0), y = Math.sin(u * Math.PI) ** 0.75 * top * (0.8 + 0.2 * Math.sin(u * 9 + seed)); p(x, horizon - y, 1, y + 1, color); } };
        return { sx, isle };
    }
    function temple(p, x, y) {
        p(x - 9, y, 19, 1, C.temple); for (let i = 0; i < 5; i++) p(x - 8 + i * 4, y - 6, 1, 6, C.temple);
        p(x - 9, y - 7, 19, 1, C.temple); p(x - 6, y - 8, 13, 1, C.temple); p(x - 3, y - 9, 7, 1, C.temple); p(x - 1, y - 10, 3, 1, C.temple);
    }
    function sea(p, W, y0, y1, sx) {
        const deep = y1 - y0;
        C.sea.forEach((c, i) => p(0, y0 + (deep * i) / 3, W, deep / 3 + 2, c));
        p(0, y0, W, 1, C.glint);
        for (let i = 0; i < (W * deep) / 90; i++) p(noise(i, 8) * W, y0 + 2 + noise(i, 7) * (deep - 4), 2 + noise(i, 9) * 5, 1, noise(i, 5) > 0.55 ? C.glint : C.sea[0]);
        for (let i = 0; i < 14; i++) p(sx - 6 + noise(i, 3) * 12, y0 + 1 + i * (deep / 14), 3 + noise(i, 2) * 6, 1, C.sun);
    }
    // Paving, in perspective: rows that get deeper as they come closer, joints that meet far away.
    function paving(p, W, H, y0, vy, { wide = 34, plain = C.ground, light = C.stone, joint = C.joint, tufts = true } = {}) {
        const rows = [], cx = W * 0.5, across = (i, y) => cx + (i * wide * (y - vy)) / (H - vy);
        p(0, y0, W, H - y0, plain);
        for (let y = y0, d = 5; y < H; y += Math.round(d), d *= 1.24) rows.push([y, Math.round(d)]);
        rows.forEach(([y, d], r) => {
            const off = r % 2 ? 0.5 : 0;
            for (let i = -26; i < 26; i++) {
                const pale = noise(i, r) > 0.74, tuft = tufts && noise(i, r + 50) > 0.965;
                for (let v = y; v < Math.min(H, y + d); v++) {
                    const a = across(i + off, v), b = across(i + off + 1, v);
                    if (b < 0 || a > W) continue;
                    if (pale) p(a, v, b - a, 1, light);
                    p(a, v, 1, 1, joint);
                }
                if (tuft) { const a = across(i + off + 0.4, y + d); p(a, y + d - 2, 2, 1, C.grass[1]); p(a + 1, y + d - 3, 1, 1, C.grass[1]); }
            }
            p(0, y, W, 1, joint);
        });
    }

    // ---------- things ----------
    const cloud = (n) => art(34 + n * 8, 13, (p, disc) => { disc(12, 9, 9, C.cloud[1], 4); disc(20 + n * 3, 7, 11, C.cloud[1], 6); disc(12, 8, 8, C.cloud[0], 4); disc(20 + n * 3, 5, 10, C.cloud[0], 5); disc(27 + n * 5, 9, 7, C.cloud[0], 3); p(4, 12, 26 + n * 7, 1, C.cloud[1]); }, "cloud");
    const cypress = (tall) => art(15, tall, (p) => {
        for (let y = 0; y < tall - 4; y++) { const u = y / (tall - 4), half = 6.5 * Math.sin(Math.min(1, u * 1.12 + 0.05) * Math.PI * 0.62) ** 0.8; p(7.5 - half, y, half * 2, 1, C.cypress[1]); p(7.5 - half, y, Math.max(1, half * 0.6), 1, C.cypress[0]); p(7.5 + half * 0.45, y, half * 0.55, 1, C.cypress[2]); }
        for (let i = 0; i < 16; i++) p(3 + noise(i, tall) * 9, 6 + noise(i, 3) * (tall - 16), 1, 2, C.cypress[i % 2 ? 2 : 0]);
        p(6, tall - 4, 3, 4, C.trunk[1]);
    });
    // A jar: tall, with two handles, and a band of the channel's colour.
    function amphora(p, disc, x, y, color, tone = 0) {
        const [a, b] = tone ? [C.clay[1], C.wood[1]] : C.clay;
        disc(x, y - 9, 5, a, 6); p(x - 3, y - 4, 6, 3, a); p(x - 2, y - 1, 4, 1, b); p(x - 1, y - 19, 3, 5, a); p(x - 2, y - 20, 5, 1, b);
        p(x + 3, y - 14, 2, 9, b); p(x - 5, y - 11, 10, 2, color); p(x - 4, y - 18, 2, 1, b); p(x - 5, y - 17, 1, 4, b); p(x + 4, y - 18, 1, 1, b); p(x + 5, y - 17, 1, 4, b); p(x - 3, y - 13, 1, 3, C.cream);
    }
    function crate(p, x, y, w, hh) {
        p(x, y - hh, w, hh, C.wood[1]); p(x, y - hh, w, 2, C.wood[0]); p(x, y - 1, w, 1, C.wood[2]); for (let i = 1; i < hh / 5; i++) p(x, y - hh + i * 5, w, 1, C.wood[2]);
        p(x, y - hh, 2, hh, C.wood[0]); p(x + w - 2, y - hh, 2, hh, C.wood[2]);
    }

    // The ship that's about to leave: a merchant's, with an eye painted on its bow, as they had.
    const ship = (color) => art(150, 98, (p, disc) => {
        const base = 95, len = 134, x0 = 6, mast = 74;
        const top = (x) => { const u = (x - x0) / len; return base - 17 - 20 * Math.max(0, u - 0.76) ** 1.3 * 6 - 16 * Math.max(0, 0.2 - u) ** 1.2 * 9; };
        const low = (x) => { const u = (x - x0) / len; return base - 17 * Math.max(0, u - 0.7) ** 2 * 11 - 15 * Math.max(0, 0.18 - u) ** 2 * 26; };
        // the rigging, behind
        for (let i = 0; i <= 40; i++) { p(mast + (i / 40) * 56, 10 + (i / 40) * 62, 1, 1, C.wood[2]); p(mast - (i / 40) * 60, 10 + (i / 40) * 58, 1, 1, C.wood[2]); }
        p(mast - 1, 8, 3, base - 24, C.wood[1]); p(mast - 1, 8, 1, base - 24, C.wood[0]);
        // the sail, full of wind
        const w0 = 34, sy0 = 17, sy1 = 58;
        for (let y = sy0; y < sy1; y++) {
            const v = (y - sy0) / (sy1 - sy0), half = w0 + Math.round(3 * Math.sin(v * Math.PI));
            p(mast - half, y, half * 2, 1, C.cream);
            for (const u of [-0.78, -0.26, 0.26, 0.78]) p(mast + u * half - half * 0.11, y, half * 0.22, 1, color);
            p(mast + half - 3, y, 3, 1, "rgba(43,34,51,.13)"); p(mast - half, y, 1, 1, "rgba(255,255,255,.5)");
        }
        for (let x = -w0; x < w0; x++) { const d = Math.round(3 * (1 - (x / w0) ** 2)); p(mast + x, sy1 - d, 1, d + 1, C.sky[4]); }
        p(mast - w0 - 3, sy0 - 3, w0 * 2 + 6, 3, C.wood[1]); p(mast - w0 - 3, sy0 - 3, w0 * 2 + 6, 1, C.wood[0]);
        p(mast + 2, 3, 13, 5, color); p(mast + 13, 5, 2, 1, C.sky[2]); p(mast - 1, 2, 3, 7, C.wood[2]);
        // the hull
        for (let x = x0; x < x0 + len; x++) {
            const t = Math.round(top(x)), b = Math.round(low(x));
            if (b <= t) continue;
            p(x, t, 1, b - t, C.wood[1]); p(x, t, 1, 2, C.wood[0]); p(x, t + 5, 1, 3, color); p(x, t + 11, 1, 1, C.wood[2]); p(x, b - 3, 1, 3, C.wood[2]);
        }
        // the stern's curl, the oars at rest, the cabin
        p(4, 56, 4, 14, C.wood[1]); p(2, 52, 4, 6, C.wood[1]); p(4, 50, 6, 3, C.wood[0]); p(9, 51, 3, 3, C.wood[1]);
        p(24, 66, 22, 13, C.wood[0]); p(24, 66, 22, 2, color); p(24, 77, 22, 1, C.wood[2]); p(30, 70, 4, 5, C.lamp || C.wood[2]); p(38, 70, 4, 5, C.lamp || C.wood[2]);
        // the eye
        const ex = x0 + len - 20, ey = Math.round(top(ex)) + 11;
        disc(ex, ey, 5, C.cream, 3); disc(ex + 1, ey, 2, C.ink, 2); p(ex - 6, ey - 4, 12, 1, C.ink);
    }, "bobs");
    // An olive tree.
    const olive = () => art(104, 96, (p, disc) => {
        disc(52, 93, 34, C.grass[2], 3);
        for (let y = 44; y < 92; y++) { const w = 7 + Math.abs(y - 66) * 0.17, x = 50 + Math.sin(y * 0.13) * 3; p(x - w / 2, y, w, 1, C.trunk[0]); p(x + w / 2 - 3, y, 3, 1, C.trunk[1]); if (y % 7 < 2) p(x - w / 2 + 2, y, 2, 1, C.trunk[1]); }
        p(38, 44, 3, 10, C.trunk[1]); p(41, 52, 6, 3, C.trunk[1]); p(62, 40, 3, 13, C.trunk[1]); p(56, 52, 6, 3, C.trunk[1]);
        for (const [x, y, r, c] of [[27, 38, 17, 2], [77, 37, 18, 2], [52, 26, 24, 2], [24, 33, 16, 1], [76, 30, 17, 1], [51, 20, 22, 1], [20, 28, 10, 0], [44, 12, 13, 0], [72, 22, 12, 0], [58, 17, 10, 0], [34, 30, 8, 0]]) disc(x, y, r, C.leaf[c], r * 0.76);
        for (let i = 0; i < 90; i++) { const x = 9 + noise(i, 1) * 84, y = 6 + noise(i, 2) * 40; p(x, y, 2, 1, C.leaf[noise(i, 3) > 0.5 ? 0 : 2]); }
        for (let i = 0; i < 16; i++) p(16 + noise(i, 9) * 72, 18 + noise(i, 8) * 26, 1, 2, C.lamp ? "#9A93C4" : "#4B5B3A");
        if (C.lamp) for (const [x, y] of [[26, 53], [70, 54], [84, 50]]) { p(x, y - 6, 1, 6, C.trunk[1]); disc(x, y + 1, 4, "rgba(255,210,122,.25)", 4); p(x - 1, y, 3, 4, C.lamp); }
    });
    // Tea, on a low round table, on a rug.
    const tea = (color) => art(118, 38, (p, disc) => {
        disc(59, 25, 57, color, 12); disc(59, 25, 52, C.cream, 10.4); disc(59, 25, 49, color, 9.6); disc(59, 25, 46, C.lamp ? "rgba(20,16,44,.16)" : "rgba(255,245,226,.18)", 9);
        disc(59, 21, 24, C.wood[2], 6); p(57, 20, 5, 10, C.wood[2]); disc(59, 17, 25, C.wood[1], 6); disc(59, 16, 25, C.wood[0], 6);
        // the pot, the cups
        disc(58, 9, 6, C.clay[0], 5); p(55, 3, 7, 1, C.clay[1]); p(57, 1, 3, 2, C.clay[1]); p(63, 7, 4, 2, C.clay[0]); p(66, 5, 2, 2, C.clay[0]); p(50, 6, 2, 5, C.clay[1]); p(51, 5, 2, 1, C.clay[1]); p(55, 10, 7, 1, color);
        for (const [x, y] of [[41, 14], [47, 18], [70, 18], [77, 13]]) { p(x, y - 2, 5, 3, C.cream); p(x + 5, y - 2, 1, 2, C.cream); p(x, y - 2, 5, 1, C.clay[1]); }
        // cushions
        for (const x of [8, 98]) { disc(x + 5, 20, 9, C.clay[1], 4.5); disc(x + 5, 18.5, 9, C.clay[0], 4.2); p(x + 1, 17, 8, 1, C.cream); }
    });
    // A column, as tall as asked.
    const column = (tall) => art(22, tall, (p) => {
        p(4, 6, 14, tall - 12, C.pillar[1]); for (const x of [5, 9, 13]) { p(x, 6, 1, tall - 12, C.pillar[0]); p(x + 2, 6, 1, tall - 12, C.pillar[2]); } p(16, 6, 2, tall - 12, C.pillar[2]);
        p(1, 0, 20, 3, C.pillar[0]); p(2, 3, 18, 2, C.pillar[1]); p(3, 5, 16, 1, C.pillar[2]);
        p(3, tall - 7, 16, 2, C.pillar[0]); p(1, tall - 5, 20, 3, C.pillar[1]); p(0, tall - 2, 22, 2, C.pillar[2]);
    });
    // Shelves full of scrolls, against a plastered wall with a painted band.
    const scrolls = (tall, color) => art(64, tall, (p) => {
        const plain = C.lamp ? "#77709F" : "#EFE2C6", band = Math.max(4, tall - 92);
        p(0, 0, 64, tall, plain); p(61, 0, 3, tall, C.lamp ? "#625D8E" : "#DDCDAB"); p(0, tall - 4, 64, 4, C.inside2);
        // (a key pattern, the oldest wallpaper there is)
        p(0, band, 64, 1, color); p(0, band + 10, 64, 1, color);
        for (let x = 1; x < 64; x += 9) { p(x, band + 2, 7, 1, color); p(x, band + 2, 1, 7, color); p(x + 6, band + 2, 1, 5, color); p(x + 3, band + 6, 4, 1, color); p(x + 3, band + 4, 1, 3, color); p(x, band + 8, 9, 1, color); }
        const x0 = 6, w = 52, y0 = tall - 62;
        p(x0 - 2, y0 - 3, w + 4, 61, C.wood[2]); p(x0 - 2, y0 - 3, w + 4, 2, C.wood[0]); p(x0 - 2, y0 - 1, w + 4, 1, C.wood[1]);
        for (let r = 0; r < 3; r++) {
            const y = y0 + r * 19;
            p(x0, y, w, 16, C.lamp ? "#33283F" : "#6E523A"); p(x0, y + 16, w, 3, C.wood[1]); p(x0, y + 16, w, 1, C.wood[0]);
            // each one seen from its end, in piles
            for (let i = 0; i < 8; i++) for (let j = 0; j < 3 - (noise(i, r) > 0.55) - (noise(i, r + 9) > 0.6); j++) {
                const x = x0 + 2 + i * 6 + (j % 2) * 3, yy = y + 11 - j * 5;
                if (x > x0 + w - 6) continue;
                p(x + 1, yy, 3, 5, C.paper); p(x, yy + 1, 5, 3, C.paper); p(x + 1, yy + 4, 3, 1, C.lamp ? "#A596B2" : "#D3BD93"); p(x + 2, yy + 2, 1, 1, C.wood[2]);
            }
        }
        p(x0 + 34, y0 - 12, 9, 9, C.clay[0]); p(x0 + 36, y0 - 14, 5, 2, C.clay[1]); p(x0 + 34, y0 - 9, 9, 2, C.cream); p(x0 + 6, y0 - 7, 15, 4, C.paper); p(x0 + 5, y0 - 8, 2, 6, C.clay[1]); p(x0 + 20, y0 - 8, 2, 6, C.clay[1]);
    });
    // A reading desk, with something unrolled on it.
    const lectern = () => art(34, 40, (p) => {
        p(5, 38, 24, 2, C.shade); p(15, 14, 4, 22, C.wood[1]); p(15, 14, 1, 22, C.wood[0]); p(8, 35, 18, 3, C.wood[2]); p(8, 35, 18, 1, C.wood[0]);
        for (let i = 0; i < 12; i++) p(3 + i * 0.4, 14 - i * 0.6, 28 - i * 0.8, 1, i < 2 ? C.wood[2] : C.wood[0]);
        for (let i = 0; i < 9; i++) p(7 + i * 0.4, 12 - i * 0.7, 19 - i * 0.4, 1, C.paper); for (let i = 0; i < 4; i++) p(9 + i, 11 - i * 1.6, 12 - (i % 2) * 3, 1, C.wood[2]);
        p(5, 11, 3, 3, C.clay[1]); p(26, 11, 3, 3, C.clay[1]);
    });
    const lamp = () => art(11, 30, (p, disc) => { p(5, 0, 1, 18, C.wood[2]); if (C.lamp) disc(5.5, 22, 5.5, "rgba(255,210,122,.28)", 6); p(3, 18, 5, 2, C.clay[1]); p(2, 20, 7, 6, C.lamp || C.clay[0]); p(3, 26, 5, 1, C.clay[1]); });
    const fountain = (color) => art(92, 62, (p, disc) => {
        disc(46, 57, 43, C.shade, 5); disc(46, 50, 41, C.pillar[2], 10); disc(46, 47, 41, C.pillar[1], 10); disc(46, 46, 40, C.pillar[0], 9); disc(46, 46, 36, C.water[1], 7.4); disc(43, 45, 27, C.water[0], 4.6);
        p(43, 20, 6, 25, C.pillar[1]); p(43, 20, 2, 25, C.pillar[0]); p(48, 20, 1, 25, C.pillar[2]); disc(46, 21, 15, C.pillar[2], 4); disc(46, 20, 15, C.pillar[1], 3.6); disc(46, 19, 13, C.water[0], 2.6); p(42, 37, 8, 3, color);
        p(45, 6, 2, 12, C.water[0]); for (const [x, y, hh] of [[34, 16, 20], [57, 16, 20], [31, 20, 17], [60, 20, 17], [41, 9, 6], [50, 9, 6], [38, 11, 5], [53, 11, 5]]) p(x, y, 1, hh, C.glint);
        for (const [x, y] of [[22, 47], [66, 45], [36, 49], [58, 50]]) p(x, y, 5, 1, C.glint);
    });
    // A market stall, under an awning in the channel's colour.
    const stall = (color) => art(76, 60, (p) => {
        p(6, 58, 66, 2, C.shade); for (const x of [6, 68]) { p(x, 16, 2, 42, C.wood[1]); p(x, 16, 1, 42, C.wood[0]); }
        p(8, 18, 60, 20, C.lamp ? "#6B5478" : C.inside); p(12, 26, 52, 1, C.wood[2]);
        for (const [x, c] of [[15, C.clay[0]], [22, C.cream], [28, C.clay[1]], [36, C.water[1]], [43, C.clay[0]], [50, C.cream], [57, C.clay[1]]]) { p(x, 22, 4, 4, c); p(x + 1, 21, 2, 1, c); }
        p(4, 38, 68, 3, C.wood[0]); p(4, 40, 68, 1, C.wood[2]); p(6, 41, 64, 17, C.wood[1]); for (let x = 6; x < 70; x += 9) p(x, 41, 1, 17, C.wood[2]);
        for (const [x, c] of [[10, "#E3954A"], [14, "#E3954A"], [12, "#D9743C"], [21, "#A9C46A"], [25, "#A9C46A"], [23, "#8DAF55"], [33, "#C65A6A"], [37, "#C65A6A"]]) p(x, 35, 3, 3, c);
        p(54, 31, 7, 7, C.clay[0]); p(55, 29, 5, 2, C.clay[1]); p(56, 28, 3, 1, C.clay[0]);
        for (let i = 0; i < 13; i++) { const c = i % 2 ? C.cream : color; p(i * 6 - 1, 6, 6, 10, c); p(i * 6, 16, 4, 2, c); p(i * 6 + 1, 18, 2, 1, c); }
        p(2, 4, 72, 2, C.wood[0]); p(0, 14, 76, 1, "rgba(43,34,51,.16)"); if (C.lamp) p(37, 19, 3, 4, C.lamp);
    });
    // The stoa seen from outside: a long covered walk.
    const portico = (n) => art(12 + n * 17, 66, (p) => {
        const w = 12 + n * 17;
        p(4, 20, w - 8, 38, C.inside); p(4, 20, w - 8, 7, C.inside2);
        if (C.lamp) for (let i = 0; i < n; i++) { const x = 14 + i * 17; p(x - 2, 30, 5, 6, "#A87358"); p(x - 1, 31, 3, 4, C.lamp); p(x, 27, 1, 3, C.inside2); }
        for (let i = 0; i <= n; i++) { const x = 4 + i * 17; p(x - 1, 20, 6, 2, C.pillar[0]); p(x, 22, 4, 34, C.pillar[1]); p(x, 22, 1, 34, C.pillar[0]); p(x + 3, 22, 1, 34, C.pillar[2]); p(x - 1, 55, 6, 2, C.pillar[0]); }
        p(2, 15, w - 4, 5, C.pillar[1]); p(2, 15, w - 4, 1, C.pillar[0]); p(2, 19, w - 4, 1, C.pillar[2]);
        for (let x = 6; x < w - 6; x += 6) p(x, 16, 1, 3, C.pillar[2]);
        for (let i = 0; i < 9; i++) p(i * 0.7, 14 - i, w - i * 1.4, 1, C.roof[i > 6 ? 0 : i % 3 === 2 ? 2 : 1]);
        for (let x = 2; x < w - 2; x += 5) p(x, 6, 1, 8, C.roof[2]);
        p(6, 5, w - 12, 1, C.roof[0]);
        p(1, 57, w - 2, 3, C.pillar[0]); p(1, 59, w - 2, 1, C.pillar[2]); p(0, 60, w, 4, C.pillar[1]); p(0, 63, w, 1, C.pillar[2]); p(0, 64, w, 2, C.shade);
    });

    // ---------- the four places ----------
    // Each: a name, a line about it, and build(room), where room is { W, H, horizon, foot, color }, all in art
    // pixels: the horizon is under the chat, and `foot` is as far down as anybody can stand, just above the
    // box. It returns the backdrop, the floor's upper edge, and the things on it, each standing on the
    // bottom of its drawing: [drawing, x of its middle, y of its foot].
    const SCENES = {
        quay: { name: "The quay", about: "Something's about to leave", stamp: [146, 46, 92], build({ W, H, horizon, foot, color }) {
            const edge = Math.round(horizon + (foot - horizon) * 0.5), back = art(W, H, (p, disc) => {
                const { sx, isle } = sky(p, disc, W, horizon, { sun: 0.2 });
                isle(W * 0.02, W * 0.3, 9, C.far, 1); isle(W * 0.78, W * 1.08, 20, C.near, 2); temple(p, Math.round(W * 0.92), horizon - 17);
                sea(p, W, horizon, edge + 1, sx);
                // the quay: big blocks, an edge worn pale
                paving(p, W, H, edge + 7, horizon - 40, { wide: 46, tufts: false });
                p(0, edge, W, 3, C.wall[0]); p(0, edge + 3, W, 4, C.wall[1]); for (let x = 9; x < W; x += 31) p(x, edge, 1, 7, C.joint); p(0, edge + 7, W, 1, C.shade);
            });
            const jars = art(62, 40, (p, disc) => { disc(30, 37, 30, C.shade, 3); crate(p, 2, 37, 24, 20); crate(p, 6, 17, 15, 12); amphora(p, disc, 34, 38, color); amphora(p, disc, 45, 36, color, 1); amphora(p, disc, 54, 39, color); });
            const post = () => art(13, 17, (p, disc) => { disc(6, 15, 6, C.shade, 1.6); p(3, 4, 7, 11, C.wood[1]); p(3, 4, 2, 11, C.wood[0]); p(8, 4, 2, 11, C.wood[2]); p(2, 2, 9, 3, C.wood[0]); p(2, 8, 9, 3, C.cream); p(2, 9, 9, 1, C.clay[1]); });
            const gull = art(12, 9, (p) => { const white = C.lamp ? "#DAD5EE" : "#FFFFFF"; p(2, 3, 7, 3, white); p(7, 1, 3, 3, white); p(10, 2, 2, 1, "#E9A13B"); p(8, 2, 1, 1, C.ink); p(1, 3, 4, 2, C.lamp ? C.wall[0] : "#B9C6D2"); p(0, 4, 2, 1, C.ink); p(5, 6, 1, 3, "#E9A13B"); });
            const at = Math.min(W * 0.64, W - 78);
            return { back, floor: edge + 8, things: [[ship(color), at, edge + 1, "bobs"], [post(), at - 82, edge + 11], [post(), Math.min(W - 9, at + 72), edge + 11], [gull, at - 81, edge - 4], [jars, Math.max(30, W * 0.09), edge + 13]] };
        } },
        olive: { name: "The olive tree", about: "Shade, and something warm to drink", stamp: [12, 40, 92], build({ W, H, horizon, foot, color }) {
            const top = horizon + 6, back = art(W, H, (p, disc) => {
                const { sx, isle } = sky(p, disc, W, horizon, { sun: 0.62 });
                isle(W * 0.5, W * 0.8, 8, C.far, 3);
                sea(p, W, horizon, horizon + 14, sx);
                const hill = (y, a, n, ph, c) => { for (let x = 0; x < W; x++) { const v = y - a * Math.sin((x / W) * n + ph); p(x, v, 1, H - v, c); } };
                hill(horizon + 2, 9, 5, 2.1, C.hill[0]); hill(horizon + 7, 5, 6.5, 4.4, C.hill[1]);
                temple(p, Math.round(W * 0.88), Math.round(horizon + 2 - 9 * Math.sin(0.88 * 5 + 2.1)));
                // the meadow, in broad strokes
                hill(top + 9, 3, 4, 0.8, C.grass[0]); hill(top + 24, 3, 5, 2.2, C.grass[1]); hill(foot - 1, 3, 4, 4, C.grass[2]);
                for (let i = 0; i < (W * (H - top)) / 150; i++) { const x = noise(i, 4) * W, y = top + 16 + noise(i, 6) * (H - top - 18), c = C.grass[noise(i, 2) > 0.5 ? 0 : 2]; p(x, y, 1, 2, c); p(x + 2, y + 1, 1, 1, c); }
                for (let i = 0; i < W / 9; i++) { const x = noise(i, 14) * W, y = top + 20 + noise(i, 16) * (H - top - 24), c = C.bloom[Math.floor(noise(i, 5) * 3)]; p(x, y, 2, 2, c); p(x, y + 2, 1, 2, C.grass[2]); }
            });
            return { back, floor: top + 22, things: [[olive(), Math.max(38, W * 0.19), top + 32], [cypress(56), W * 0.93, top + 20], [cypress(42), W * 0.93 + 14, top + 23], [tea(color), W * 0.54, Math.round(top + (foot - top) * 0.62)]] };
        } },
        stoa: { name: "The stoa", about: "Quiet, with shelves", stamp: [6, 42, 92], build({ W, H, horizon, foot, color }) {
            const floor = Math.round(horizon + (foot - horizon) * 0.36), wall = 64, bays = Math.max(2, Math.round((W - wall) / 74)), step = (W - wall - 4) / bays;
            const back = art(W, H, (p, disc) => {
                const { sx, isle } = sky(p, disc, W, horizon, { sun: 0.5 });
                isle(W * 0.6, W * 0.9, 17, C.near, 2); temple(p, Math.round(W * 0.72), horizon - 15);
                sea(p, W, horizon, floor - 7, sx);
                p(0, floor - 9, W, 3, C.wall[0]); p(0, floor - 6, W, 5, C.wall[1]); p(0, floor - 1, W, 1, C.shade);
                paving(p, W, H, floor, horizon - 60, { wide: 40, plain: C.lamp ? "#4A3F63" : "#D9B48C", light: C.lamp ? "#54486E" : "#E4C39F", joint: C.lamp ? "#3C3354" : "#C79F77", tufts: false });
                // the beam that the columns carry
                p(0, 0, W, 9, C.pillar[1]); p(0, 7, W, 2, C.pillar[2]); p(0, 9, W, 1, C.inside2);
                // a runner on the floor
                for (let i = 0; i < 9; i++) { const y = foot - 13 + i * 2, m = 16 - i * 1.6; p(wall * 0.7 + m, y, W - wall * 0.7 - 2 * m, 2, color); if (i === 1 || i === 7) p(wall * 0.7 + m + 3, y, W - wall * 0.7 - 2 * m - 6, 1, C.cream); }
            });
            const things = [[scrolls(floor + 2, color), wall / 2, floor + 2]];
            for (let i = 0; i <= bays; i++) things.push([column(floor - 6), Math.round(wall + 6 + i * step), floor + 3]);
            for (let i = 0; i < bays; i++) things.push([lamp(), Math.round(wall + 6 + (i + 0.5) * step), 9 + 30 + Math.round(horizon * 0.42), "hangs"]);
            things.push([lectern(), W - 34, floor + 16]);
            return { back, floor: floor + 10, things };
        } },
        square: { name: "The square", about: "Where everybody passes", stamp: [113, 58, 92], build({ W, H, horizon, color }) {
            const wall = horizon + 11, back = art(W, H, (p, disc) => {
                const { sx, isle } = sky(p, disc, W, horizon, { sun: 0.58 });
                isle(W * 0.38, W * 0.62, 9, C.far, 1); isle(W * 0.72, W * 0.98, 21, C.near, 2); temple(p, Math.round(W * 0.845), horizon - 17);
                sea(p, W, horizon, wall, sx);
                p(0, wall, W, 2, C.wall[0]); p(0, wall + 2, W, 4, C.wall[1]); for (let x = 3; x < W; x += 14) p(x, wall + 2, 1, 4, C.joint); p(0, wall + 6, W, 1, C.shade);
                paving(p, W, H, wall + 7, horizon - 26);
            });
            const n = Math.max(3, Math.min(6, Math.round((W * 0.3 - 12) / 17)));
            return { back, floor: wall + 16, things: [[portico(n), 8 + n * 8.5, wall + 21], [cypress(58), 26 + n * 17, wall + 9], [cypress(44), 38 + n * 17, wall + 11], [stall(color), W - 44, wall + 24], [fountain(color), W * 0.53, wall + 34]] };
        } },
    };

    // Those that were drawn for a room, by their id (draw.js puts them there).
    const drawn = new Map(), find = (id) => (Object.hasOwn(SCENES, id) ? SCENES[id] : drawn.get(id) || SCENES.square);

    // A scene, laid out for a room of w × h pixels, `foot` pixels down to where one can stand: the element, and
    // the lines that place.ts needs, in art pixels.
    function scene(id, { w, h: hh, foot, color, scale = 3 }) {
        const dpr = window.devicePixelRatio || 1, S = find(id);
        k = Math.max(1, Math.round(scale * dpr)) / dpr;
        C = S.palette ? S.palette() : A.dark ? NIGHT : DAY;
        const W = Math.ceil(w / k), H = Math.ceil(hh / k), low = Math.round(foot / k), horizon = Math.round(low * 0.56);
        const { back, floor, things, air = [], indoors = id === "stoa" } = S.build({ W, H, horizon, foot: low, color });
        const el = h("div.scene", back);
        back.classList.add("back");
        for (let i = 0; i < 3 && !indoors; i++) { const c = cloud(i); Object.assign(c.style, { top: `${Math.round(horizon * (0.42 + 0.16 * i)) * k}px`, animationDelay: `${-i * 71 - 40}s`, animationDuration: `${190 + i * 50}s` }); el.append(c); }
        // how: hangs from above (hung: down to its own height), bobs on the water, or is a wall, behind everybody.
        for (const [thing, x, y, how] of things) {
            Object.assign(thing.style, { left: `${Math.round(x - thing.width / 2) * k}px`, top: `${Math.round(y - thing.height + (thing.sink || 0)) * k}px`, zIndex: how === "hangs" || how === "hung" ? 2 : how === "bobs" || how === "wall" ? 1 : Math.round(y) });
            if (how === "hangs") thing.style.top = `${10 * k}px`;
            el.append(thing);
        }
        el.append(...air);   // (what falls, or floats about)
        const stands = things.filter(([, , , how]) => !how).map(([thing, x, y]) => ({ x0: x - thing.width / 2, x1: x + thing.width / 2, y }));
        return { el, k, W, H, floor, foot: low, dark: S.night ? S.night() : A.dark, stands };
    }
    // All of it on one canvas, at one pixel each. Clouds are left out.
    function flat(S) {
        const c = h("canvas", { width: S.W, height: S.H }), g = c.getContext("2d");
        for (const x of [...S.el.querySelectorAll("canvas:not(.cloud)")].sort((a, b) => (+a.style.zIndex || 0) - (+b.style.zIndex || 0))) g.drawImage(x, Math.round((parseFloat(x.style.left) || 0) / S.k), Math.round((parseFloat(x.style.top) || 0) / S.k));
        return c;
    }
    // Its picture in the list, as faces are: the best square of the view.
    const stamps = new Map();
    function stamp(id, color, size = 26) {
        const S = find(id), key = [id, color, A.dark, S.seed].join();
        if (!stamps.has(key)) {
            const W = 300, c = h("canvas", { width: size * 3, height: size * 3 }), g = c.getContext("2d"), dpr = window.devicePixelRatio || 1, all = flat(scene(id, { w: W / dpr, h: 190 / dpr, foot: 172 / dpr, color, scale: 1 / dpr })), [x, y, s] = S.stamp || [W * 0.5 - 46, 52, 92];
            g.imageSmoothingQuality = "high";
            g.drawImage(all, x, y, s, s, 0, 0, c.width, c.height);
            stamps.set(key, c.toDataURL());
        }
        return h("img.stamp", { src: stamps.get(key), alt: "", width: String(size), height: String(size), draggable: "false" });
    }

    A.scenes = { all: SCENES, drawn, build: scene, flat, stamp, kit: { art, noise, sea, paving, cloud, cypress, olive, crate, amphora, ship, tea, column, lectern, fountain, stall, DAY, NIGHT, get C() { return C; }, get k() { return k; } } };
})(window.Kit);
