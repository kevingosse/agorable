// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// draw.js: the places that are drawn for somebody's room. Each of them is a short text (src/shared/scene.ts says what's in it,
// and whatever comes here was read with care there first), and it becomes a scene like those of scenes.js: a light, what's far
// away, what's underfoot, and what stands there. That's one of the things below, or something of its own: boxes, ovals, lines
// and shapes, that get their light and their shadow here, so that they look like the rest.

(function (A) {
    "use strict";
    const { h } = A, K = A.scenes.kit, { art, noise } = K, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), INK = "#2B2233";
    let C = K.DAY, color = "#4E73D2";   // the light of what's being drawn, and the colour of the room it's for

    const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`; };
    const clear = (c, a) => `rgba(${rgb(c).join(", ")}, ${a})`;
    // A colour as it looks in that light.
    const lit = (c) => (C.dim ? mix(c, C.dim, C.much) : c);
    const tones = (c) => [mix(c, "#FFFFFF", 0.24), c, mix(c, INK, 0.26)], three = (c) => tones(c).map(lit);
    // "room" and "main" are the room's own colour, unless a thing was given another one.
    const hue = (c, main = color) => (!c || c === "main" ? main : c === "room" ? color : c);

    // ---------- the light ----------
    const SUNSET = {
        ...K.DAY, sky: ["#474C8E", "#855F9E", "#CE7390", "#F49C77", "#FFD08C"], cloud: ["#F6B79F", "#D58CA0"], sun: "#FFE9B0",
        far: "#A07FA8", near: "#7D6493", temple: "#EDBFA4", sea: ["#C27C92", "#946796", "#6D5892"], glint: "#FFCB9C",
        wall: ["#F3CFB2", "#C99E97"], ground: "#D8AC93", stone: "#E5BDA0", joint: "#BE8E86", shade: "#A67A81", pillar: ["#FBDFC5", "#DCB2A3", "#B48690"], inside: "#A87C80", inside2: "#936B77", lamp: "#FFD98A",
        leaf: ["#A3A06A", "#7F845B", "#5E674E"], cypress: ["#64735F", "#4C5B50", "#384541"], trunk: ["#94695A", "#76524C"], wood: ["#B07E62", "#8E624E", "#6C4A45"],
        grass: ["#BBAC74", "#9F9766", "#83805C"], hill: ["#A08C98", "#82758A"], cream: "#FFEBD0", dim: "#8A4F6E", much: 0.2,
    };
    const NIGHT = { ...K.NIGHT, dim: "#2A2558", much: 0.42 };
    const SPACE = { ...NIGHT, sky: ["#07081C", "#0A0C24", "#0F112D", "#151738", "#1C1E44"], much: 0.1 };
    // Rain takes the colour out of everything, a little.
    const wet = (P) => { const out = { ...P }; for (const k of ["sky", "cloud", "sea", "grass", "hill", "leaf", "far", "near", "ground", "stone"]) out[k] = Array.isArray(P[k]) ? P[k].map((c) => mix(c, P.stars === false || !P.lamp ? "#8593A6" : "#2C3358", 0.4)) : mix(P[k], "#77839A", 0.3); return out; };
    const LIGHTS = { day: { ...K.DAY }, sunset: { ...SUNSET, stars: false }, night: NIGHT, space: SPACE };
    // As many colours as asked, out of those that were given.
    const spread = (all, n) => Array.from({ length: n }, (_, i) => { const u = (i / (n - 1)) * (all.length - 1), j = Math.min(all.length - 2, Math.floor(u)); return mix(all[j], all[j + 1], u - j); });
    const lightOf = (d) => (d.light === "any" ? (A.dark ? "night" : "day") : d.light);
    function palette(d) {
        const light = lightOf(d), P = { ...LIGHTS[light] }, sea = d.far.find((f) => f.is === "sea" && f.color), { ground } = d;
        // (by night, a sky that's green by day is still a night sky)
        if (d.sky) P.sky = spread(d.sky, 5).map((c, i) => (d.light === "any" && light === "night" ? mix(P.sky[i], c, 0.3) : c));
        C = d.air.includes("rain") ? { ...wet(P) } : P;
        if (sea) { const [a, b, c] = three(hue(sea.color)); Object.assign(C, { sea: [a, b, c], glint: mix(a, "#FFFFFF", 0.4) }); }
        if (ground.is === "grass" && ground.color) C.grass = three(hue(ground.color));
        C.white = ground.is === "snow" ? snowy() : null;
        return C;
    }

    // The sky, with whatever shines in it.
    function heavens(p, disc, { W, horizon, light, seed, gloomy, d, at }) {
        const n = C.sky.length, sx = at(d.sun ?? 0.24 + 0.52 * noise(seed, 3));
        C.sky.forEach((c, i) => {
            const y0 = Math.round(horizon * (i / n) ** 0.9), y1 = Math.round(horizon * ((i + 1) / n) ** 0.9);
            p(0, y0, W, y1 - y0 + 1, c);
            if (i) for (let x = 0; x < W; x += 4) if ((x / 4 + i) % 2) p(x, y0 - 1, 4, 1, c);
        });
        p(0, horizon, W, 24, C.sky[n - 1]);   // (hills aren't straight: it shows behind them)
        if (light === "night" || light === "space") for (let i = 0; i < W * (light === "space" ? 0.9 : 0.35); i++) p(noise(i, 1) * W, noise(i, 2) * horizon * 0.94, 1, 1, noise(i, 3) > 0.75 ? "#FFF5E2" : "#8C8FC8");
        if (gloomy) return sx;
        if (light === "sunset") { disc(sx, horizon - 5, 17, mix(C.sun, C.sky[4], 0.55)); disc(sx, horizon - 5, 13, C.sun); }
        else if (light === "night") { disc(sx, horizon * 0.52, 9, C.sun); disc(sx - 4, horizon * 0.52 - 2, 8, C.sky[2]); }
        else if (light === "day") disc(sx, horizon * 0.62, 9, C.sun);
        return sx;
    }

    // ---------- far away ----------
    const roll = (p, W, H, y, a, n, ph, c) => { for (let x = 0; x < W; x++) { const v = y - a * Math.sin((x / W) * n + ph) - a * 0.3 * Math.sin((x / W) * n * 2.7 + ph * 3); p(x, v, 1, H - v, c); } };
    function peak(p, cx, base, tall, wide, [bright, dark], snow, seed) {
        for (let y = 0; y < tall; y++) {
            const u = y / tall, jag = (n) => Math.round((noise(Math.floor(y / 3), seed + n) - 0.5) * 7 * u), x0 = cx - wide * u + jag(1), x1 = cx + wide * u + jag(2), yy = base - tall + y;
            const ridge = clamp(cx + Math.round(Math.sin(y * 0.4 + seed) * 2.5 + (noise(Math.floor(y / 4), seed) - 0.4) * 9 * u), x0, x1);
            p(x0, yy, ridge - x0, 1, bright); p(ridge, yy, x1 - ridge, 1, dark);
            // (the snow stops at a different height every few pixels)
            if (snow) for (let x = Math.round(x0); x < x1; x += 3) if (u < 0.24 + 0.2 * noise(Math.floor(x / 3), seed + 4)) p(x, yy, Math.min(3, x1 - x), 1, x < ridge ? snow[0] : snow[1]);
        }
    }
    function skyline(p, W, y0, tall, color, light, seed) {
        for (let x = -4, i = 0; x < W; i++) {
            const w = 10 + Math.floor(noise(i, seed) * 15), t = Math.round(tall * (0.3 + 0.7 * noise(i, seed + 1)));
            p(x, y0 - t, w, t, color);
            if (noise(i, seed + 2) > 0.7) p(x + w / 2, y0 - t - 7, 1, 7, color); else if (noise(i, seed + 2) < 0.25) p(x + 2, y0 - t - 3, w - 5, 3, color);
            for (let yy = y0 - t + 3; yy < y0 - 3; yy += 4) for (let xx = x + 2; xx < x + w - 2; xx += 3) if (noise(xx * 1.7, yy + seed) > (C.lamp ? 0.58 : 0.4)) p(xx, yy, 1, 2, light);
            x += w + Math.floor(noise(i, seed + 3) * 3);
        }
    }
    const snowy = () => (C.lamp && C.dim === NIGHT.dim ? ["#B9BCE6", "#8A8DC4"] : C.lamp ? ["#FFE3D2", "#D9A9B6"] : ["#FFFFFF", "#CFDDEC"]);
    // (what's far away has something of the sky)
    const haze = (c, t = 0.28) => mix(lit(hue(c)), C.sky[C.sky.length - 1], t), two = (c) => [haze(mix(hue(c), "#FFFFFF", 0.1)), haze(mix(hue(c), INK, 0.16))];
    // Each stands on o.base; what's in the sky is between o.top and that.
    const FAR = {
        hills(p, disc, o, f, i) { const a = clamp(f.h ?? 16, 4, 60) / 1.3; roll(p, o.W, o.H, o.base + 4 - a * 0.3, a, 5 + i, o.seed + i * 2.3, f.color ? haze(f.color) : C.hill[i % 2]); },
        peak(p, disc, o, f, i) { const tall = f.h ?? 60; peak(p, o.at(f.x ?? 0.6), o.base + 3, tall, (f.w ?? tall * 2.6) / 2, f.color ? two(f.color) : [C.far, C.near], f.snow ? snowy() : null, o.seed % 7 + i * 3); },
        city(p, disc, o, f, i) { skyline(p, o.W, o.base + 4, f.h ?? 60, f.color ? haze(f.color, 0.2) : i % 2 ? C.near : C.far, C.lamp || "#DCEFF8", o.seed + i * 9); },
        forest(p, disc, o, f, i) {
            const t = f.h ?? 40, n = o.W / clamp(t * 0.24, 5, 14), c = f.color ? haze(f.color) : [C.far, C.near, mix(C.near, C.cypress[2], 0.5)][(i + (o.near ? 1 : 0)) % 3];
            for (let j = 0; j < n; j++) { const x = ((j + noise(j, t + i)) / n) * o.W, tall = t * (0.68 + 0.32 * noise(j, t + 1)); for (let y = 0; y < tall; y++) { const half = 1 + y * 0.2 * (0.6 + 0.4 * ((y / 9) % 1)); p(x - half, o.base + 4 - tall + y, half * 2, 1, c); } }
            p(0, o.base, o.W, 16, c);   // (the grass doesn't begin at the same height everywhere)
        },
        bushes(p, disc, o, f, i) { const t = f.h ?? 16, c = f.color ? haze(f.color, 0.14) : C.leaf[i % 2 ? 1 : 2]; for (let j = 0; j < o.W / 7; j++) { const r = t * (0.4 + 0.24 * noise(j, 5 + i)); disc(noise(j, 3 + i) * o.W, o.base - noise(j, 6 + i) * (t - r), r * 1.2, c, r); } p(0, o.base - 1, o.W, 17, c); },
        island(p, disc, o, f, i) { const w = f.w ?? 80, t = f.h ?? 14, x0 = o.at(f.x ?? 0.5) - w / 2; for (let x = 0; x < w; x++) { const u = x / w, y = Math.sin(u * Math.PI) ** 0.75 * t * (0.8 + 0.2 * Math.sin(u * 9 + o.seed + i)); p(x0 + x, o.base - y, 1, y + 1, f.color ? haze(f.color) : i % 2 ? C.near : C.far); } },
        mesa(p, disc, o, f) { const w = f.w ?? 50, t = f.h ?? 32, x = o.at(f.x ?? 0.6) - w / 2, m = tones(hue(f.color || "#C97E54")).map((c) => haze(c, 0.12)), y = o.base; p(x, y - t, w, t + 4, m[1]); p(x + w * 0.6, y - t, w * 0.4, t + 4, m[2]); p(x - 4, y - t * 0.45, w + 8, t * 0.45 + 4, m[1]); p(x + w * 0.66, y - t * 0.45, w * 0.34 + 4, t * 0.45 + 4, m[2]); p(x, y - t, w, 2, m[0]); p(x, y - t * 0.7, w, 1, m[2]); },
        pyramid(p, disc, o, f) { const t = f.h ?? 44, c = tones(hue(f.color || "#E0BC7E")).map((x) => haze(x, 0.1)); peak(p, o.at(f.x ?? 0.7), o.base + 3, t, (f.w ?? t * 2.4) / 2, [c[0], c[2]], null, 0.2); },
        clouds(p, disc, o, f, i) { const t = f.h ?? 18; for (const [c, up, k] of [[C.cloud[1], 0, 1], [C.cloud[0], 3, 0.86]]) for (let j = 0; j < o.W / 15; j++) { const r = (11 + noise(j, 5 + i) * 12) * k; disc(noise(j, 9 + i) * o.W, o.base + 4 - up - noise(j, 4 + i) * t, r, c, r * 0.55); } },
        planet(p, disc, o, f, i) {
            const r = (f.w ?? 40) / 2, x = o.at(f.x ?? 0.7), y = o.top + (o.base - o.top) * (f.y ?? 0.35), [a, b, c] = tones(hue(f.color || "#7A67AE"));
            disc(x, y, r, c); disc(x - r * 0.1, y - r * 0.1, r * 0.88, b); disc(x - r * 0.36, y - r * 0.4, r * 0.34, a, r * 0.26);
            if (r > 7) for (let j = 0; j < 4; j++) { const q = r * (0.1 + 0.13 * noise(j, o.seed + i)), v = noise(j, o.seed + 4) * 6.28; disc(x + Math.cos(v) * r * 0.5, y + Math.sin(v) * r * 0.5, q * 1.3, c, q * 0.8); }
        },
        earth(p, disc, o, f) {
            const x = o.at(f.x ?? 0.7), y = o.top + (o.base - o.top) * (f.y ?? 0.35);
            disc(x, y, 17, "#3B7FC0"); for (const [a, b, r, q] of [[-7, -5, 6, 4], [5, 3, 7, 4], [-3, 9, 5, 2.4], [8, -9, 3, 2]]) disc(x + a, y + b, r, "#7DB57E", q); for (const [a, b, w] of [[-13, -1, 13], [-3, -11, 11], [0, 7, 14]]) p(x + a, y + b, w, 2, "#F4F8FC"); for (let i = -17; i <= 17; i++) { const half = Math.sqrt(289 - i * i); p(x + half * 0.35, y + i, half * 0.65, 1, "rgba(7, 8, 28, .5)"); }
        },
    };
    const distant = (p, disc, o) => o.d.far.forEach((f, i) => FAR[f.is]?.(p, disc, o, f, i));

    // ---------- underfoot ----------
    function grass(p, W, H, top, foot, seed, flowers = true) {
        roll(p, W, H, top + 3, 2, 4, seed, C.grass[0]); roll(p, W, H, top + (foot - top) * 0.4, 2, 5, seed + 2, C.grass[1]); roll(p, W, H, foot + 3, 2, 4, seed + 4, C.grass[2]);
        for (let i = 0; i < (W * (H - top)) / 130; i++) { const x = noise(i, seed + 4) * W, y = top + 8 + noise(i, seed + 6) * (H - top - 10), c = C.grass[noise(i, 2) > 0.5 ? 0 : 2]; p(x, y, 1, 2, c); p(x + 2, y + 1, 1, 1, c); }
        if (flowers) for (let i = 0; i < W / 10; i++) { const x = noise(i, seed + 14) * W, y = top + 12 + noise(i, seed + 16) * (H - top - 16); p(x, y, 2, 2, C.bloom[Math.floor(noise(i, 5) * 3)]); p(x, y + 2, 1, 2, C.grass[2]); }
    }
    function plain(p, W, H, top, [a, b, c], seed, specks = 0.02) {
        roll(p, W, H, top + 2, 1.5, 5, seed, a);
        for (let i = 0; i < 26; i++) { const y = top + 7 + noise(i, seed + 1) * (H - top - 8); p(noise(i, seed + 2) * W, y, 14 + noise(i, seed + 3) * 34, 1, noise(i, 4) > 0.5 ? b : c); }
        for (let i = 0; i < W * (H - top) * specks; i++) p(noise(i, seed + 5) * W, top + 6 + noise(i, seed + 7) * (H - top - 6), 1, 1, noise(i, 6) > 0.5 ? b : c);
    }
    // Floorboards: they all meet far away.
    function boards(p, W, H, y0, [a, b, c]) {
        const cx = W / 2, vy = y0 - 70;
        p(0, y0, W, H - y0, b);
        for (let i = -22; i < 22; i++) for (let y = y0; y < H; y++) { const w = (30 * (y - vy)) / (H - vy), x = cx + i * w; if (x + w < 0 || x > W) continue; if (noise(i, 3) > 0.6) p(x, y, w, 1, a); p(x, y, 1, 1, c); if ((y - y0 + ((i * 17 + 400) % 23)) % 41 === 0) p(x, y, w, 1, c); }
        p(0, y0, W, 1, c);
    }
    // Two colours in turn, that meet far away.
    function checks(p, W, H, y0, vy, [a, b, c], wide = 30) {
        const across = (i, y) => W / 2 + (i * wide * (y - vy)) / (H - vy);
        for (let y = y0, d = 4.5, r = 0; y < H; y += Math.round(d), d *= 1.22, r++) for (let v = y; v < Math.min(H, y + Math.round(d)); v++) for (let i = -30; i < 30; i++) { const x = across(i, v), x1 = across(i + 1, v); if (x1 > 0 && x < W) p(x, v, x1 - x + 1, 1, (i + r) & 1 ? a : b); }
        p(0, y0, W, 1, c);
    }
    function plates(p, W, H, y0, [a, b, c]) {
        p(0, y0, W, H - y0, b);
        for (let i = -20; i < 20; i++) for (let y = y0; y < H; y++) { const x = W / 2 + i * 34 * ((y - y0 + 60) / (H - y0 + 60)); p(x, y, 1, 1, c); p(x + 1, y, 1, 1, a); }
        for (let y = y0 + 3, d = 5; y < H; y += d, d *= 1.35) p(0, y, W, 1, c);
    }
    function puffs(p, disc, W, H, y0, [a, b, c], seed) {
        // (a few lumps make one, and there's some shade under it)
        const under = mix(b, c, 0.62);
        p(0, y0 + 3, W, H - y0, mix(b, c, 0.34));
        for (let y = y0 + 6, r = 12, n = 0; y < H + r; y += r * 0.74, r *= 1.17, n++) for (let x = -3 * r * noise(n, seed + 3), i = 0; x < W + 2 * r; x += r * (2.5 + noise(i, n + seed + 9)), i++) {
            const lumps = [0, 1, 2, 3].map((j) => [x + (j - 1.5) * r * 0.66, y + (noise(j + i * 5, n + seed) - 0.5) * r * 0.36, r * (0.5 + 0.42 * noise(j + i * 7, n + seed + 2))]);
            for (const [u, v, q] of lumps) disc(u, v + 1 + r * 0.09, q, under, q * 0.48);
            for (const [u, v, q] of lumps) disc(u, v, q, b, q * 0.48);
            for (const [u, v, q] of lumps) disc(u - q * 0.18, v - q * 0.14, q * 0.62, a, q * 0.24);
        }
    }
    const HARD = ["paving", "boards", "tiles", "metal", "carpet"], USUAL = { sand: "#F3DCA6", earth: "#B98B62", dust: "#A6A9CC", paving: "", boards: "", tiles: "#E9E2D2", carpet: "#9C4F5C", metal: "#5B608F", clouds: "#F1F5FC" };
    // y0: where it begins.
    function under(p, disc, o, y0) {
        const { W, H, foot, seed, horizon, d } = o, { is, color: own, flowers, craters } = d.ground, c = own ? hue(own) : USUAL[is], [a, b, dark] = c ? three(c) : is === "grass" ? C.grass : is === "snow" ? [C.white[0], ...C.white] : is === "boards" ? C.wood : [C.stone, C.ground, C.joint];
        if (is === "grass") grass(p, W, H, y0, foot, seed, !!flowers);
        else if (is === "snow") plain(p, W, H, y0, [C.white[0], mix(C.white[0], "#FFFFFF", 0.7), C.white[1]], seed);
        else if (["sand", "earth", "dust"].includes(is)) plain(p, W, H, y0, [b, a, dark], seed, is === "dust" ? 0.03 : 0.02);
        else if (is === "boards") boards(p, W, H, y0, [a, b, dark]);
        else if (is === "paving") K.paving(p, W, H, y0, horizon - 40, { wide: 34, tufts: d.where !== "inside" && !craters, ...(c ? { plain: b, light: a, joint: dark } : {}) });
        else if (is === "tiles") checks(p, W, H, y0, horizon - 50, [b, lit(mix(c, INK, 0.2)), dark]);
        else if (is === "carpet") { p(0, y0, W, H - y0, b); for (let y = y0 + 5, r = 0, s = 5; y < H; y += s, s *= 1.12, r++) for (let x = (r % 2) * s * 1.1 - s; x < W; x += s * 2.2) { p(x, y, 2, 1, a); p(x + 3, y + 1, 1, 1, dark); } p(0, y0, W, 1, dark); }
        else if (is === "metal") plates(p, W, H, y0, [a, b, dark]);
        else if (is === "clouds") puffs(p, disc, W, H, y0, [a, b, lit(mix(c, "#7F9CCB", 0.42))], seed);
        if (craters) for (let i = 0; i < 9; i++) { const x = noise(i, seed + 8) * W, y = y0 + 12 + noise(i, seed + 9) * (H - y0 - 18), r = 5 + (y - y0) * 0.12 + noise(i, 3) * 6; disc(x, y, r, dark, r * 0.34); disc(x + 1, y + 1, r * 0.8, mix(dark, INK, 0.25), r * 0.24); p(x - r * 0.8, y - r * 0.34, r * 1.6, 1, a); }
        // (what has fallen already)
        const fell = d.where === "inside" ? null : d.air.includes("petals") ? CHERRY.map(lit) : d.air.includes("leaves") ? AUTUMN.map(lit) : null;
        if (fell) for (let i = 0; i < W * 0.3; i++) p(noise(i, 24) * W, y0 + 4 + noise(i, 25) * (H - y0 - 5), 2, 1, fell[i % 3]);
        if (o.gloomy && HARD.includes(is) && d.where === "outside") for (let i = 0; i < W / 34; i++) { const r = 9 + noise(i, 27) * 16; disc(noise(i, 28) * W, y0 + 9 + noise(i, 29) * (H - y0 - 12), r, clear(C.sky[4], 0.3), r * 0.16); }
    }

    // ---------- things ----------
    const SHADOW = "rgba(43, 34, 51, .2)";
    const pine = (tall, snow) => art(tall * 0.66, tall, (p) => {
        const cx = tall * 0.33, n = 4, high = tall - 6;
        p(cx - 1, high - 2, 4, 8, C.trunk[1]); p(cx - 1, high - 2, 1, 8, C.trunk[0]);
        for (let y = 0; y < high; y++) {
            const u = y / high, v = (u * n) % 1, half = Math.max(0.6, tall * 0.31 * (0.2 + 0.8 * u) * (0.45 + 0.55 * v)), s = snow && v > 0.02 && v < 0.3;
            p(cx - half, y, half * 2, 1, C.cypress[1]); p(cx - half, y, half * 0.65, 1, s ? snow[0] : C.cypress[0]); p(cx + half * 0.45, y, half * 0.55, 1, s ? snow[1] : C.cypress[2]); if (s) p(cx - half * 0.4, y, half * 0.9, 1, snow[0]);
        }
    });
    const CHERRY = ["#FFD9E4", "#F6AFC9", "#DC86A9"], AUTUMN = ["#F3B853", "#DE843C", "#B85D36"];
    const tree = (tall, leaf) => art(84, tall, (p, disc) => {
        const cx = 42, m = tall * 0.36;
        disc(cx, tall - 2, 22, C.grass[2], 2);
        for (let y = Math.round(m); y < tall - 1; y++) { const w = 6 + Math.max(0, y - tall + 12) * 0.5, x = cx + Math.sin(y * 0.11) * 2; p(x - w / 2, y, w, 1, C.trunk[0]); p(x + w / 2 - 2, y, 2, 1, C.trunk[1]); }
        p(cx - 13, m + 6, 3, 9, C.trunk[1]); p(cx - 11, m + 14, 10, 3, C.trunk[1]); p(cx + 10, m + 2, 3, 10, C.trunk[1]); p(cx + 2, m + 11, 10, 3, C.trunk[1]);
        for (const [x, y, r, c] of [[-22, 0.98, 16, 2], [22, 0.94, 17, 2], [0, 0.72, 24, 2], [-24, 0.84, 15, 1], [22, 0.78, 16, 1], [0, 0.56, 22, 1], [-15, 0.5, 11, 0], [10, 0.36, 12, 0], [26, 0.62, 9, 0], [-28, 0.76, 7, 0]]) disc(cx + x, m * y, r, leaf[c], r * 0.78);
        for (let i = 0; i < 70; i++) p(cx - 36 + noise(i, 1) * 72, m * 0.2 + noise(i, 2) * m * 0.95, 2, 1, leaf[noise(i, 3) > 0.5 ? 0 : 2]);
    });
    const palm = (tall) => art(74, tall, (p, disc) => {
        const tx = 32, ty = 17;
        for (let y = ty; y < tall; y++) { const u = (y - ty) / (tall - ty), x = tx + 12 * u * u - 2; p(x, y, 4 + u, 1, C.trunk[0]); p(x + 3, y, 1 + u, 1, C.trunk[1]); if (y % 5 === 0) p(x, y, 4 + u, 1, C.trunk[1]); }
        for (const [dir, up, len, c] of [[-1, 9, 30, 2], [1, 9, 31, 2], [-1, 2, 23, 2], [1, 3, 24, 2], [-1, 13, 25, 1], [1, 13, 26, 1], [-1, 6, 27, 1], [1, 6, 28, 0], [-1, 15, 15, 0]]) for (let i = 0; i < len; i++) { const u = i / len, y = ty - up * Math.sin(u * 2.4) + 17 * u ** 3; p(tx + dir * i, y, 1, 3, C.leaf[c]); if (i % 3 && i > 4) p(tx + dir * i, y + 3, 1, 3 * (1 - u) + 1, C.leaf[c]); }
        disc(tx - 1, ty + 3, 2.4, C.wood[2]); disc(tx + 4, ty + 4, 2.4, C.wood[1]);
    });
    const cactus = (tall) => art(34, tall, (p) => {
        const g = C.cypress, arm = (x, y, hh, inner) => { p(x, y, 6, hh, g[1]); p(x + 1, y - 1, 4, 1, g[1]); p(x, y, 1, hh, g[0]); p(x + 5, y, 1, hh, g[2]); p(Math.min(x, inner), y + hh - 5, Math.abs(inner - x) + 6, 5, g[1]); p(Math.min(x, inner), y + hh - 1, Math.abs(inner - x) + 6, 1, g[2]); };
        arm(3, tall * 0.4, tall * 0.26, 11); arm(26, tall * 0.26, tall * 0.28, 18);
        p(13, 3, 9, tall - 3, g[1]); p(14, 1, 7, 2, g[1]); p(13, 3, 2, tall - 3, g[0]); p(20, 3, 2, tall - 3, g[2]); p(17, 3, 1, tall - 3, g[2]);
        for (let i = 0; i < tall / 5; i++) p(15 + (i % 2) * 4, 5 + i * 5, 1, 1, C.cream);
        p(15, 0, 5, 2, lit("#E58A9B"));
    });
    // In a pot: a fern, a tall one, or flowers.
    const plant = (kind) => art(40, [40, 58, 36][kind], (p, disc) => {
        const H = [40, 58, 36][kind], y0 = H - 14, pot = three("#D98A5B");
        if (kind === 0) for (const [dir, up, len, c] of [[-1, 13, 17, 2], [1, 13, 17, 2], [-1, 20, 13, 1], [1, 20, 13, 1], [-1, 7, 18, 0], [1, 7, 18, 1], [-1, 24, 6, 0], [1, 24, 6, 0]]) for (let i = 0; i < len; i++) { const u = i / len, y = y0 - up * Math.sin(u * 2.5) + 6 * u ** 2; p(20 + dir * i, y, 1, 3, C.leaf[c]); if (i % 2) p(20 + dir * i, y + 2, 1, 3, C.leaf[c]); }
        if (kind === 1) { p(19, 12, 2, y0 - 12, C.trunk[1]); for (const [x, y, r, c] of [[12, 30, 8, 2], [28, 26, 9, 2], [11, 17, 8, 1], [27, 13, 8, 1], [20, 7, 8, 0], [19, 22, 7, 1], [15, 38, 5, 1], [26, 36, 5, 2]]) { disc(x, y, r, C.leaf[c], r * 0.62); p(x - r * 0.7, y, r * 1.4, 1, C.leaf[c ? 0 : 1]); } }
        if (kind === 2) { for (let i = 0; i < 9; i++) p(10 + i * 2.5, y0 - 8 - noise(i, 2) * 8, 1, 16, C.leaf[2]); disc(20, y0 - 3, 12, C.leaf[1], 5); for (let i = 0; i < 9; i++) { const x = 9 + i * 2.6, y = y0 - 11 - noise(i, 2) * 8; disc(x, y, 2.6, lit(["#F2B24A", "#E5728A", "#FFF5E2"][i % 3])); p(x, y, 1, 1, lit("#C65A3A")); } }
        p(11, y0, 18, 3, pot[0]); p(12, y0 + 3, 16, 9, pot[1]); p(24, y0 + 3, 4, 9, pot[2]); p(13, y0 + 12, 14, 1, pot[2]); disc(20, H - 1, 11, C.shade, 1);
    });
    const SPINES = ["#B5545C", "#4E6FA8", "#D9A441", "#5E8C6A", "#8A6BA8", "#C77B4A", "#E9DDC4", "#3F7F86"];
    const books = (w, tall, seed = 0) => art(w, tall, (p) => {
        p(0, 0, w, tall, C.wood[2]); p(0, 0, w, 2, C.wood[0]); p(0, 0, 1, tall, C.wood[1]);
        for (let y = tall - 21, r = 0; y > 3; y -= 19, r++) {
            p(3, y, w - 6, 16, lit("#4A3528")); p(2, y + 16, w - 4, 3, C.wood[1]); p(2, y + 16, w - 4, 1, C.wood[0]);
            for (let x = 4, i = 0; x < w - 7; i++) { const bw = 2 + Math.floor(noise(i, r + seed) * 3), bh = 9 + Math.floor(noise(i, r + 7 + seed) * 6); if (noise(i, r + 3 + seed) > 0.09) { p(x, y + 16 - bh, bw, bh, lit(SPINES[Math.floor(noise(i, r + 13 + seed) * SPINES.length)])); p(x, y + 18 - bh, bw, 1, "rgba(255, 245, 226, .42)"); } x += bw + (noise(i, r + 21 + seed) > 0.9 ? 3 : 0); }
        }
    });
    // (lift: how far above its foot it burns. It stands in front of its fireplace, and burns inside)
    const flame = (lift = 10) => art(18, 22 + lift, (p) => { for (let y = 0; y < 22; y++) { const u = y / 22, half = 8 * Math.sin(Math.min(1, u * 0.86 + 0.02) * Math.PI) ** 0.8, x = 9 + Math.sin(y * 0.55) * 1.6 * (1 - u); p(x - half, y, half * 2, 1, "#E8683A"); if (u > 0.24) p(x - half * 0.68, y, half * 1.36, 1, "#F7A541"); if (u > 0.5) p(x - half * 0.36, y, half * 0.72, 1, "#FFE58A"); } }, "flickers");
    const hearth = () => art(70, 92, (p) => {
        const s = three("#B9A08C");
        p(8, 0, 54, 92, s[1]); for (let y = 0, r = 0; y < 92; y += 7, r++) { p(8, y, 54, 1, s[2]); for (let x = 8 + (r % 2) * 6; x < 62; x += 12) p(x, y, 1, 7, s[2]); if (noise(r, 2) > 0.4) p(9 + noise(r, 4) * 40, y + 1, 11, 6, s[0]); }
        p(3, 38, 64, 5, C.wood[1]); p(3, 38, 64, 2, C.wood[0]); p(3, 43, 64, 1, "rgba(43, 34, 51, .3)"); p(17, 52, 36, 40, s[2]); p(20, 55, 30, 37, "#2A1A20"); p(20, 78, 30, 14, "#4A2520");
        p(23, 84, 24, 4, C.wood[2]); p(26, 81, 18, 3, C.wood[1]); p(4, 89, 62, 3, s[0]);
        p(12, 29, 6, 9, lit("#4E6FA8")); p(13, 27, 4, 2, lit("#4E6FA8")); p(50, 31, 11, 7, C.wood[1]); p(51, 32, 9, 5, C.cream); p(30, 32, 3, 6, C.cream); p(31, 30, 1, 2, "#F7A541");
    });
    const chair = (color) => art(44, 42, (p, disc) => { const c = three(color); disc(22, 40, 21, "rgba(43, 34, 51, .2)", 2); p(7, 37, 3, 5, C.wood[2]); p(34, 37, 3, 5, C.wood[2]); disc(22, 11, 16, c[1], 11); p(6, 11, 32, 18, c[1]); p(33, 8, 5, 21, c[2]); p(9, 6, 14, 1, c[0]); p(9, 23, 26, 8, c[0]); p(2, 18, 9, 20, c[1]); p(3, 17, 7, 2, c[0]); p(33, 18, 9, 20, c[1]); p(34, 17, 7, 2, c[0]); p(40, 19, 2, 19, c[2]); p(11, 31, 22, 7, c[2]); });
    const tent = (color) => art(76, 48, (p, disc) => { const c = three(color); disc(38, 46, 37, "rgba(43, 34, 51, .2)", 2); for (let y = 0; y < 44; y++) { const half = 2 + y * 0.78; p(38 - half, y + 2, half * 2, 1, c[1]); p(38 - half, y + 2, half * 0.5, 1, c[0]); p(38 + half * 0.3, y + 2, half * 0.7, 1, c[2]); if (y > 10) { const o = (y - 10) * 0.36; p(36 - o, y + 2, o * 2, 1, C.lamp && y > 24 ? "#8A5A3E" : "#3A2A3C"); } } p(37, 0, 2, 5, C.wood[1]); p(3, 44, 3, 3, C.wood[2]); p(70, 44, 3, 3, C.wood[2]); });
    const logs = () => art(30, 12, (p, disc) => { disc(15, 9, 15, "rgba(43, 34, 51, .22)", 2.4); p(3, 5, 24, 4, C.wood[1]); p(3, 5, 24, 1, C.wood[0]); p(7, 2, 17, 3, C.wood[2]); for (const x of [0, 6, 13, 20, 26]) disc(x + 2, 10, 2.2, C.pillar[2], 1.6); });
    const parasol = (color) => art(66, 64, (p, disc) => { const c = three(color); disc(36, 62, 22, "rgba(43, 34, 51, .16)", 2); for (let y = 12; y < 62; y++) p(32 + (y - 12) * 0.08, y, 2, 1, C.cream); for (let y = 0; y < 21; y++) { const half = 32 * Math.sqrt(1 - ((20 - y) / 21) ** 2); for (let i = 0; i < 6; i++) { const a = -half + (i * half) / 3; p(33 + a, y + 1, half / 3 + 0.6, 1, i % 2 ? C.cream : c[y > 13 ? 2 : 1]); } } for (let i = 0; i < 11; i++) p(1 + i * 6, 22, 4, 2, i % 2 ? c[2] : C.cream); p(32, 0, 3, 2, C.cream); });
    const towel = (color) => art(58, 15, (p) => { for (let y = 0; y < 14; y++) { const a = 6 - y * 0.42; p(a, y, 44, 1, C.cream); for (let i = 0; i < 4; i++) p(a + 4 + i * 11, y, 5, 1, lit(color)); } p(1, 13, 43, 2, "rgba(43, 34, 51, .16)"); });
    const cottage = (color) => art(92, 78, (p) => {
        const w = three("#F5E8D0"), r = three(color);
        p(66, 6, 9, 20, lit("#B9A08C")); p(65, 5, 11, 3, lit("#9A8374"));
        p(10, 38, 72, 38, w[1]); p(10, 38, 72, 4, w[2]); p(76, 38, 6, 38, w[2]);
        for (let y = 0; y < 30; y++) { p(26 - y * 0.86, 10 + y, 40 + y * 1.72, 1, r[y % 6 === 5 ? 2 : 1]); if (y % 6 === 0) p(26 - y * 0.86, 10 + y, 40 + y * 1.72, 1, r[0]); }
        for (const x of [18, 60]) { p(x - 1, 48, 15, 15, C.wood[1]); p(x, 49, 13, 13, C.lamp || lit("#8FC3DE")); p(x + 6, 49, 1, 13, C.wood[1]); p(x, 55, 13, 1, C.wood[1]); p(x - 2, 63, 17, 3, C.wood[0]); for (let i = 0; i < 5; i++) p(x - 1 + i * 3, 61, 2, 2, C.bloom[i % 3]); }
        p(39, 50, 14, 26, C.wood[1]); p(40, 51, 12, 25, r[2]); p(49, 64, 2, 2, "#FFE27A"); p(36, 75, 20, 3, C.pillar[1]);
    });
    const windmill = (color) => art(84, 104, (p, disc) => {
        const w = three("#F5E8D0"), r = three(color), cx = 42, cy = 40;
        for (let y = 38; y < 102; y++) { const half = 11 + (y - 38) * 0.13; p(cx - half, y, half * 2, 1, w[1]); p(cx - half, y, 3, 1, w[0]); p(cx + half - 5, y, 5, 1, w[2]); }
        for (let y = 0; y < 14; y++) { const half = 13 * Math.sin(((y + 1) / 14) * Math.PI * 0.5); p(cx - half, 25 + y, half * 2, 1, r[1]); p(cx + half * 0.4, 25 + y, half * 0.6, 1, r[2]); }
        p(cx - 5, 84, 11, 18, C.wood[1]); p(cx - 4, 85, 9, 17, C.wood[2]); p(cx - 3, 60, 7, 8, C.wood[1]); p(cx - 2, 61, 5, 6, C.lamp || lit("#8FC3DE")); disc(cx, 102, 20, C.grass[2], 1.6);
        for (const a of [0.5, 2.07, 3.64, 5.21]) { const dx = Math.cos(a), dy = Math.sin(a); for (let i = 3; i < 39; i++) { const x = cx + dx * i, y = cy + dy * i; if (i > 9) for (let j = 1; j < 9; j++) p(x - dy * j, y + dx * j, 1.4, 1.4, (i % 6 === 0 || j === 8) ? C.wood[2] : C.cream); p(x, y, 2, 2, C.wood[1]); } }
        disc(cx, cy, 3, C.wood[2]);
    });
    const lighthouse = (color) => art(40, 118, (p, disc) => {
        const c = three(color), w = three("#FBF4E8");
        for (let y = 24; y < 112; y++) { const u = (y - 24) / 88, half = 8 + 5 * u, band = Math.floor((y - 24) / 18) % 2; p(20 - half, y, half * 2, 1, band ? c[1] : w[1]); p(20 - half, y, 3, 1, band ? c[0] : w[0]); p(20 + half - 4, y, 4, 1, band ? c[2] : w[2]); }
        p(9, 21, 22, 3, C.wood[2]); p(13, 9, 14, 12, C.lamp || lit("#BFE3F0")); p(13, 9, 1, 12, C.wood[2]); p(19, 9, 2, 12, C.wood[2]); p(26, 9, 1, 12, C.wood[2]); for (let i = 0; i < 7; i++) p(12 + i, 8 - i, 16 - i * 2, 1, c[1]);
        if (C.lamp) { disc(20, 15, 12, "rgba(255, 217, 138, .22)"); } p(17, 98, 7, 14, C.wood[2]); disc(20, 113, 19, C.pillar[2], 4); disc(20, 112, 17, C.pillar[1], 3);
    });
    const torii = () => art(96, 84, (p, disc) => { const c = three("#D5573F"); disc(48, 82, 40, "rgba(43, 34, 51, .14)", 1.6); for (const x of [18, 71]) { p(x, 14, 7, 68, c[1]); p(x, 14, 2, 68, c[0]); p(x + 5, 14, 2, 68, c[2]); p(x - 1, 74, 9, 8, "#3A2F3C"); } p(12, 25, 72, 6, c[1]); p(12, 25, 72, 1, c[0]); p(12, 30, 72, 1, c[2]); p(45, 12, 6, 13, c[2]); for (let x = 0; x < 96; x++) { const y = 3 * ((x - 47.5) / 47.5) ** 2; p(x, 5 - y, 1, 4, "#3A2F3C"); p(x, 9 - y, 1, 5, c[1]); } });
    const snowman = (color) => art(34, 46, (p, disc) => { const s = snowy(); disc(17, 44, 16, "rgba(43, 34, 51, .14)", 2); disc(17, 33, 13, s[1], 11); disc(16, 32, 12, s[0], 10); disc(17, 16, 9, s[1], 8); disc(16, 15, 8, s[0], 7.4); p(12, 13, 2, 2, "#2B2233"); p(18, 13, 2, 2, "#2B2233"); p(15, 16, 6, 2, "#E8833A"); p(8, 21, 18, 4, lit(color)); p(21, 24, 4, 9, lit(color)); p(10, 5, 14, 2, "#3A2F3C"); p(12, 0, 10, 6, "#3A2F3C"); for (const y of [28, 33]) p(16, y, 2, 2, "#2B2233"); p(0, 24, 7, 1, C.trunk[1]); p(29, 22, 5, 1, C.trunk[1]); });
    const mushrooms = () => art(46, 34, (p, disc) => { for (const [x, y, r] of [[15, 14, 13], [33, 21, 9], [6, 25, 6]]) { p(x - r * 0.24, y, r * 0.5, 33 - y, C.cream); disc(x, y, r, lit("#C94F55"), r * 0.66); p(x - r, y, r * 2, r * 0.7, "rgba(0,0,0,0)"); p(x - r + 1, y + 1, r * 2 - 2, 2, lit("#EBC9B0")); for (const [a, b] of [[-0.5, -0.2], [0.1, -0.45], [0.5, -0.12]]) p(x + a * r, y + b * r, 2, 2, C.cream); } });
    const rocket = (color) => art(48, 96, (p, disc) => {
        const c = three(color), w = ["#FFFFFF", "#E4E2EE", "#A9A6C4"];
        disc(24, 93, 22, "rgba(8, 8, 28, .3)", 2.4);
        for (let y = 0; y < 26; y++) { const half = 12 * Math.sin((y / 26) * Math.PI * 0.5) ** 0.75; p(24 - half, y, half * 2, 1, c[1]); p(24 + half * 0.4, y, half * 0.6, 1, c[2]); }
        p(12, 26, 24, 46, w[1]); p(12, 26, 5, 46, w[0]); p(30, 26, 6, 46, w[2]); p(12, 60, 24, 3, c[1]); disc(23, 40, 7, c[2]); disc(23, 40, 5, "#8ED0E6"); p(20, 37, 2, 2, "#FFFFFF");
        for (let y = 0; y < 22; y++) { p(11 - y * 0.42, 58 + y, 2 + y * 0.42, 1, c[1]); p(36, 58 + y, 2 + y * 0.42, 1, c[2]); } p(17, 72, 14, 5, w[2]); p(4, 80, 3, 13, w[2]); p(41, 80, 3, 13, w[2]); p(22, 77, 4, 16, w[2]); p(1, 92, 8, 2, w[1]); p(39, 92, 8, 2, w[1]);
    });
    const flag = (color) => art(26, 40, (p) => { p(3, 0, 2, 40, "#D9D7EA"); p(5, 1, 20, 13, lit(color)); p(5, 1, 20, 2, three(color)[0]); p(11, 5, 6, 5, "#FFF5E2"); });
    const rocks = (n) => art(40, 18, (_, disc) => { for (const [x, y, r] of [[13, 12, 11], [28, 13, 9], [21, 9, 7]].slice(n % 2)) { disc(x, y, r, C.pillar[2], r * 0.55); disc(x - 1, y - 1.4, r * 0.8, C.pillar[1], r * 0.38); } });
    const desk = (color) => art(74, 46, (p) => { p(4, 22, 66, 4, C.wood[0]); p(4, 25, 66, 2, C.wood[2]); p(8, 27, 4, 19, C.wood[1]); p(62, 27, 4, 19, C.wood[1]); p(44, 27, 18, 13, C.wood[1]); p(44, 33, 18, 1, C.wood[2]); p(52, 29, 3, 1, C.cream); p(16, 2, 28, 17, "#3A3546"); p(18, 4, 24, 13, lit("#7FB7D9")); p(20, 6, 11, 1, "#FFF5E2"); p(20, 9, 16, 1, "#FFF5E2"); p(20, 12, 8, 1, lit(color)); p(27, 19, 6, 3, "#5A5366"); p(52, 15, 5, 7, lit(color)); p(57, 17, 2, 3, lit(color)); });
    const lanterns = (W, color) => art(W, 26, (p, disc) => { const n = Math.round(W / 34); for (let x = 0; x < W; x++) p(x, 2 + 5 * Math.abs(Math.sin((x / W) * n * Math.PI)), 1, 1, C.wood[2]); for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n) * W, c = three(i % 2 ? color : "#E8683A"); p(x, 7, 1, 4, C.wood[2]); if (C.lamp) disc(x, 16, 9, "rgba(255, 210, 122, .2)"); disc(x, 16, 6, c[1], 5.4); disc(x - 1, 15, 3.4, C.lamp ? "#FFD98A" : c[0], 3.6); p(x - 3, 10, 7, 1, C.wood[2]); p(x - 3, 21, 7, 1, C.wood[2]); } });
    const weed = (tall, dark) => art(16, tall, (p) => { const c = three(dark ? "#2F7F6A" : "#4CA982"); for (const [x0, k, ph] of [[4, 1, 0], [8, 0.8, 1.6], [12, 0.62, 3]]) for (let y = 0; y < tall * k; y++) p(x0 + Math.sin(y * 0.16 + ph) * 2.4, tall - y, 3 - (y / (tall * k)) * 1.6, 1, c[y % 9 < 2 ? 0 : 1]); }, "sways");
    const coral = (color) => art(40, 34, (p, disc) => { const c = three(color), limb = (x, y, a, n, w) => { for (let i = 0; i < n; i++) p(x + Math.sin(a) * i, y - Math.cos(a) * i, w, 2, c[i % 5 ? 1 : 0]); }; for (const [x, a, n, w] of [[18, 0, 28, 4], [18, -0.7, 19, 3], [20, 0.75, 20, 3], [12, -0.2, 18, 3], [27, 0.25, 19, 3]]) limb(x, 32, a, n, w); disc(20, 33, 14, c[2], 2); });
    const fish = (color, flip) => art(18, 10, (p, disc) => { const c = three(color); disc(flip ? 11 : 7, 5, 6, c[1], 3.6); p(flip ? 0 : 13, 1, 4, 3, c[2]); p(flip ? 0 : 13, 6, 4, 3, c[2]); p(flip ? 3 : 12, 4, 3, 3, c[1]); p(flip ? 14 : 3, 4, 1, 1, "#2B2233"); p(flip ? 9 : 8, 2, 1, 6, C.cream); });
    const consoles = (color) => art(66, 34, (p) => { p(4, 12, 58, 22, "#4A4E78"); p(4, 12, 58, 2, "#8388B8"); for (let i = 0; i < 12; i++) p(4 + i * 0.7, 11 - i, 58 - i * 1.4, 1, i < 2 ? "#6D72A4" : "#5B608F"); p(14, 3, 17, 6, "#1C2550"); p(15, 5, 9, 1, "#8ED0E6"); p(15, 7, 13, 1, color); for (let i = 0; i < 7; i++) p(35 + (i % 4) * 5, 3 + Math.floor(i / 4) * 4, 3, 2, ["#F2B24A", "#8ED0E6", "#E5728A", "#7FD09C"][i % 4]); p(10, 19, 20, 9, "#3B3F66"); p(36, 19, 20, 9, "#3B3F66"); });
    const bush = (w, leaf) => art(w, 24, (p, disc) => {
        const n = Math.max(2, Math.round(w / 13)), at = (i) => 9 + ((w - 18) * i) / (n - 1);
        disc(w / 2, 22, w * 0.48, SHADOW, 1.8);
        for (const [c, r, up] of [[2, 9.5, 0], [1, 7.6, 2.4], [0, 4, 5]]) for (let i = 0; i < n; i++) disc(at(i) - (c ? 0 : 2), 13 - up + noise(i, 3) * 4, r * (0.85 + 0.25 * noise(i, 7)), leaf[c]);
        for (let i = 0; i < w * 0.6; i++) p(3 + noise(i, 1) * (w - 6), 5 + noise(i, 2) * 14, 2, 1, leaf[noise(i, 3) > 0.5 ? 0 : 2]);
    });
    const barrel = () => art(20, 24, (p, disc) => {
        disc(10, 22, 10, SHADOW, 1.6);
        for (let y = 0; y < 22; y++) { const half = 7 + 2 * Math.sin((y / 21) * Math.PI), iron = y === 4 || y === 17; p(10 - half, y + 1, half * 2, 1, iron ? lit("#6E6A78") : C.wood[1]); if (!iron) { p(10 - half, y + 1, 2, 1, C.wood[0]); p(10 + half - 3, y + 1, 3, 1, C.wood[2]); p(7, y + 1, 1, 1, C.wood[2]); p(12, y + 1, 1, 1, C.wood[2]); } }
        disc(10, 1.6, 7, C.wood[0], 1.4); disc(10, 1.8, 5.4, C.wood[2], 0.9);
    });
    const streetlamp = () => art(30, 66, (p, disc) => {
        const iron = three("#4B4A5C");
        disc(15, 64, 8, SHADOW, 1.6); p(12, 60, 6, 4, iron[1]); p(13, 57, 4, 3, iron[0]); p(14, 18, 2, 40, iron[1]); p(14, 18, 1, 40, iron[0]); p(12, 24, 6, 2, iron[1]);
        if (C.lamp) disc(15, 11, 14, clear(C.lamp, 0.16), 11);
        p(11, 5, 8, 12, C.lamp || lit("#DDEBF0")); p(11, 5, 1, 12, iron[1]); p(18, 5, 1, 12, iron[1]); p(10, 16, 10, 2, iron[1]); p(10, 4, 10, 2, iron[1]); p(12, 2, 6, 2, iron[0]); p(14, 0, 2, 2, iron[1]);
    });
    const bench = (c) => art(48, 24, (p, disc) => { const w = three(c); disc(24, 22, 23, SHADOW, 1.6); for (const x of [6, 39]) { p(x, 2, 3, 20, lit("#4B4A5C")); p(x - 2, 14, 7, 2, lit("#4B4A5C")); } for (const y of [2, 7]) { p(1, y, 46, 4, w[1]); p(1, y, 46, 1, w[0]); p(1, y + 3, 46, 1, w[2]); } p(0, 13, 48, 3, w[0]); p(0, 15, 48, 1, w[2]); });
    const fence = (w, c) => art(w, 20, (p) => { const t = three(c); p(0, 18, w, 2, "rgba(43, 34, 51, .14)"); for (const y of [6, 12]) { p(0, y, w, 2, t[1]); p(0, y + 1, w, 1, t[2]); } for (let x = 1; x < w - 3; x += 9) { p(x, 2, 4, 17, t[1]); p(x, 2, 1, 17, t[0]); p(x + 3, 2, 1, 17, t[2]); p(x + 1, 1, 2, 1, t[1]); } });
    const boat = (c) => art(46, 48, (p) => { const t = three(c); p(21, 1, 2, 38, C.wood[1]); for (let y = 0; y < 30; y++) { const r = 1 + y * 0.6, l = 1 + y * 0.42; p(24, 5 + y, r, 1, y % 8 === 7 ? t[2] : t[1]); p(24, 5 + y, 1, 1, t[0]); p(20 - l, 7 + y * 0.94, l, 1, C.cream); } for (let y = 0; y < 9; y++) { p(4 + y * 0.9, 38 + y, 38 - y * 1.8, 1, y < 2 ? C.wood[0] : y > 6 ? C.wood[2] : C.wood[1]); } p(5, 41, 36, 1, t[1]); }, "bobs");
    const sofa = (c) => art(82, 36, (p, disc) => { const t = three(c); disc(41, 34, 40, SHADOW, 1.8); for (const x of [8, 71]) p(x, 31, 3, 5, C.wood[2]); p(6, 2, 70, 22, t[1]); p(6, 2, 70, 2, t[0]); p(40, 4, 1, 13, t[2]); p(6, 17, 70, 9, t[0]); p(40, 17, 1, 9, t[2]); p(6, 25, 70, 7, t[2]); for (const x of [1, 71]) { p(x, 11, 10, 21, t[1]); p(x + 1, 10, 8, 2, t[0]); p(x + 8, 12, 2, 20, t[2]); } p(16, 9, 11, 9, C.cream); p(16, 17, 11, 1, C.pillar[2]); });
    const bed = (c) => art(86, 36, (p, disc) => { const t = three(c); disc(43, 34, 42, SHADOW, 1.8); p(0, 0, 5, 34, C.wood[1]); p(0, 0, 1, 34, C.wood[0]); p(4, 0, 1, 34, C.wood[2]); p(80, 12, 5, 22, C.wood[1]); p(80, 12, 1, 22, C.wood[0]); p(5, 24, 75, 6, C.wood[1]); p(5, 29, 75, 1, C.wood[2]); p(5, 15, 75, 9, C.cream); p(7, 9, 17, 8, C.cream); p(7, 9, 17, 1, lit("#FFFFFF")); p(9, 16, 15, 1, C.pillar[2]); p(27, 12, 53, 14, t[1]); p(27, 12, 53, 2, t[0]); p(27, 25, 53, 1, t[2]); p(27, 12, 6, 14, t[0]); for (let x = 42; x < 78; x += 11) p(x, 15, 1, 10, t[2]); });
    const table = (w, c) => art(w, 28, (p, disc) => { const t = c ? three(c) : C.wood; disc(w / 2, 26, w * 0.48, SHADOW, 1.6); for (const x of [3, w - 7]) { p(x, 6, 4, 21, t[1]); p(x + 3, 6, 1, 21, t[2]); } p(0, 2, w, 5, t[1]); p(0, 1, w, 2, t[0]); p(0, 6, w, 1, t[2]); });
    const rug = (w, c) => art(w, 16, (p) => { const t = three(c), motif = mix(t[1], C.cream, 0.34), many = Math.floor((w / 2 - 20) / 16); for (let y = 0; y < 16; y++) { const a = (15 - y) * 0.7, n = w - 2 * a, edge = y < 1 || y > 14; p(a, y, n, 1, edge ? C.cream : t[1]); if (!edge) { p(a + 3, y, 2, 1, C.cream); p(a + n - 5, y, 2, 1, C.cream); if (y === 3 || y === 12) p(a + 7, y, n - 14, 1, t[0]); else if (y > 4 && y < 11) for (let i = -many; i <= many; i++) { const half = 5 - 1.5 * Math.abs(7.5 - y); p(w / 2 + i * 16 * (n / w) - half, y, 2 * half, 1, motif); } } } });
    const picture = (w, hh, c) => art(w, hh, (p, disc) => { const s = three(c); p(0, 0, w, hh, C.wood[2]); p(0, 0, w, 1, C.wood[0]); p(0, 0, 1, hh, C.wood[0]); p(2, 2, w - 4, hh - 4, s[0]); p(2, 2, w - 4, (hh - 4) * 0.4, s[1]); disc(w * 0.68, hh * 0.38, 2, "#FFF0C4"); for (let x = 2; x < w - 2; x++) { const y = hh * 0.66 - Math.sin(x * 0.24 + w) * 2; p(x, y, 1, hh - 2 - y, C.leaf[2]); } });
    // It hangs from the top of the picture, however far that is.
    const lamp = (tall) => art(26, tall, (p, disc) => { const y = tall - 13; p(12, 0, 1, y, C.wood[2]); if (C.lamp) disc(12.5, y + 6, 12, clear(C.lamp, 0.16), 8); p(9, y - 2, 7, 2, C.clay[1]); for (let i = 0; i < 5; i++) p(9 - i, y + i, 7 + 2 * i, 1, C.clay[i < 2 ? 0 : 1]); p(8, y + 5, 9, 3, C.lamp || C.cream); });

    // ---------- something of its own ----------
    // Three by five, each row as a number: 4 is its left, 2 its middle and 1 its right.
    const LETTERS = { A: "25755", B: "65656", C: "34443", D: "65556", E: "74647", F: "74644", G: "34553", H: "55755", I: "72227", J: "11152", K: "55655", L: "44447", M: "57755", N: "65555", O: "25552", P: "65644", Q: "25563", R: "65655", S: "34216", T: "72222", U: "55557", V: "55552", W: "55775", X: "55255", Y: "55222", Z: "71247", 0: "75557", 1: "26227", 2: "61247", 3: "61216", 4: "55711", 5: "74616", 6: "34757", 7: "71222", 8: "75757", 9: "75716", ".": "00002", ",": "00024", "!": "22202", "?": "61202", ":": "02020", "-": "00700", "'": "22000", "&": "25253", "+": "02720", "/": "11244", "*": "05250", "=": "07070", "#": "57575", "%": "51245", "<": "12421", ">": "42124", "€": "34643", "$": "36263" };
    function letters(p, text, x, y, s, c) { for (const l of text.normalize("NFD").replace(/\p{M}/gu, "")) { [...(LETTERS[l] || "")].forEach((row, j) => { for (let i = 0; i < 3; i++) if (row & (4 >> i)) p(x + i * s, y + j * s, s, s, c); }); x += 4 * s; } }
    const boxed = (p, x, y, w, hh, [a, b, c]) => { p(x, y, w, hh, b); if (w < 4 || hh < 3) return; const e = w > 11 ? 2 : 1; p(x, y, e, hh, a); p(x, y, w, 1, a); p(x + w - e, y, e, hh, c); if (hh > 3) p(x, y + hh - 1, w, 1, c); };
    const round = (disc, x, y, rx, ry, [a, b, c]) => { if (Math.min(rx, ry) < 3) return disc(x, y, rx, b, ry); disc(x, y, rx, c, ry); disc(x - rx * 0.07, y - ry * 0.08, rx * 0.9, b, ry * 0.88); disc(x - rx * 0.28, y - ry * 0.36, rx * 0.4, a, ry * 0.3); };
    // Whatever its corners are, a row at a time.
    function shaped(p, at, [a, b, c], more = 0) {
        const ys = at.filter((_, i) => i % 2), n = at.length;
        for (let y = Math.round(Math.min(...ys)); y < Math.max(...ys); y++) {
            const v = y + 0.5, xs = [];
            for (let i = 0; i < n; i += 2) { const [x0, y0, x1, y1] = [at[i], at[i + 1], at[(i + 2) % n], at[(i + 3) % n]]; if ((y0 <= v) !== (y1 <= v)) xs.push(x0 + ((v - y0) / (y1 - y0)) * (x1 - x0)); }
            xs.sort((m, q) => m - q);
            for (let i = 0; i + 1 < xs.length; i += 2) { const x = Math.round(xs[i]) - more, w = Math.round(xs[i + 1]) + more - x; if (w < 1) continue; p(x, y, w, 1, b); if (w > 4 && !more) { p(x, y, w * 0.14, 1, a); p(x + w - Math.max(1, w * 0.22), y, w * 0.22, 1, c); } }
        }
    }
    function streak(p, [x0, y0, x1, y1], w, c) { const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0)), e = (w - 1) / 2; for (let i = 0; i <= n; i++) p(x0 + ((x1 - x0) * i) / n - e, y0 + ((y1 - y0) * i) / n - e, w, w, c); }
    // main: the colour it was given where it stands. The halo of what shines goes past its edges: what's left around it is in `sink`.
    function own(o, main, { flip, shadow }) {
        const shines = !!C.lamp && o.art.some((s) => s.glow), m = shines ? 9 : 2;
        const el = art(o.w + 2 * m, o.h + 2 * m, (p0, disc0) => {
            const g = [m, m], p = (x, y, ...r) => p0(x + g[0], y + g[1], ...r), disc = (x, y, ...r) => disc0(x + g[0], y + g[1], ...r);
            if (shadow) disc(o.w / 2, o.h - 0.5, o.w * 0.5, SHADOW, 1.8);
            for (const s of o.art) {
                const c = hue(s.c, main), t = s.glow ? [mix(c, "#FFFFFF", 0.3), c, c] : s.flat ? [lit(c), lit(c), lit(c)] : three(c), [nx, ny] = s.times || [1, 1], [dx, dy] = s.step || [0, 0], light = clear(c, 0.13), halo = shines && s.glow;
                for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
                    g[0] = m + i * dx; g[1] = m + j * dy;
                    if (s.box) { const [x, y, w, hh] = s.box; if (halo) { p(x - 5, y - 2, w + 10, hh + 4, light); p(x - 2, y - 5, w + 4, hh + 10, light); } boxed(p, x, y, w, hh, t); }
                    else if (s.oval) { const [x, y, rx, ry] = s.oval; if (halo) { disc(x, y, rx + 6, light, ry + 6); disc(x, y, rx + 3, light, ry + 3); } round(disc, x, y, rx, ry, t); }
                    else if (s.line) { if (halo) streak(p, s.line, (s.wide || 1) + 4, clear(c, 0.05)); streak(p, s.line, s.wide || 1, t[1]); }
                    else if (s.shape) { if (halo) shaped(p, s.shape, [light, light, light], 4); shaped(p, s.shape, t); }
                    else if (s.text) { const k = s.size || 1; if (halo) p(s.at[0] - 3, s.at[1] - 3, s.text.length * 4 * k + 5, 5 * k + 6, light); letters(p, s.text, ...s.at, k, t[1]); }
                }
            }
        });
        el.sink = m;
        return flip && !o.art.some((s) => s.text) ? mirrored(el) : el;
    }
    function mirrored(c) { const out = art(c.width, c.height, () => {}, c.className), g = out.getContext("2d"); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0); out.sink = c.sink; return out; }

    // What each thing is made of: drawings, how far each is from the middle and under the foot, and how it moves. c: the colour
    // it was given, if any. (PIECES in scene.ts says the same names, with what they are)
    const THINGS = {
        tree: (t, c) => [[tree(t.h || 84, c ? three(c) : C.leaf)]], pine: (t) => [[pine(t.h || 72, C.white)]], palm: (t) => [[palm(t.h || 90)]], cypress: (t) => [[K.cypress(t.h || 56)]], olive: () => [[K.olive()]], cactus: (t) => [[cactus(t.h || 56)]], bush: (t, c) => [[bush(t.w || 44, c ? three(c) : C.leaf)]],
        fern: () => [[plant(0)]], plant: () => [[plant(1)]], flowers: () => [[plant(2)]], mushrooms: () => [[mushrooms()]], rocks: (t) => [[rocks(t.x > 0.5 ? 1 : 0)]], fire: () => [[logs()], [flame(7), 0, 1]], tent: (t, c) => [[tent(c || color)]], parasol: (t, c) => [[parasol(c || color)]], towel: (t, c) => [[towel(c || color), 0, 0, "wall"]],
        cottage: (t, c) => [[cottage(c || color)]], windmill: (t, c) => [[windmill(c || color)]], lighthouse: (t, c) => [[lighthouse(c || color)]], torii: () => [[torii()]], snowman: (t, c) => [[snowman(c || color)]], rocket: (t, c) => [[rocket(c || color)]], flag: (t, c) => [[flag(c || color)]], fountain: (t, c) => [[K.fountain(c || color)]], stall: (t, c) => [[K.stall(c || color)]],
        crates: () => [[art(40, 32, (p) => { K.crate(p, 2, 32, 24, 19); K.crate(p, 7, 13, 14, 12); K.crate(p, 27, 32, 13, 13); })]], barrel: () => [[barrel()]], jars: (t, c) => [[art(36, 26, (p, disc) => { disc(18, 24, 17, SHADOW, 1.6); [7, 18, 29].forEach((x, i) => K.amphora(p, disc, x, i % 2 ? 25 : 23, c || color, i % 2)); })]], column: (t) => [[K.column(t.h || 84)]],
        streetlamp: () => [[streetlamp()]], bench: (t, c) => [[bench(c || "#A9764C")]], fence: (t, c) => [[fence(t.w || 60, c || "#B98E62")]], ship: (t, c) => [[K.ship(c || color)]], boat: (t, c) => [[boat(c || color)]],
        books: (t) => [[books(t.w || 58, t.h || 84, Math.round(t.x * 90))]], hearth: () => [[hearth()], [flame(), 0, 1]], chair: (t, c) => [[chair(c || color)]], sofa: (t, c) => [[sofa(c || color)]], bed: (t, c) => [[bed(c || color)]], desk: (t, c) => [[desk(c || color)]], table: (t, c) => [[table(t.w || 60, c)]], tea: (t, c) => [[K.tea(c || color)]], lectern: () => [[K.lectern()]],
        rug: (t, c) => [[rug(t.w || 110, c || color), 0, 0, "wall"]], picture: (t, c) => [[picture(t.w || 34, t.h || 24, c || "#8FC3DE")]], weed: (t) => [[weed(t.h || 56, t.x > 0.5)]], coral: (t, c) => [[coral(c || "#E5728A")]], fish: (t, c) => [[fish(c || color, t.x < 0.5)]], consoles: (t, c) => [[consoles(c || color)]],
        // (these two hang: from the top of the picture, down to where they're put)
        lamp: (t, c, down) => [[lamp(clamp(down, 26, 140))]], lanterns: (t, c, down, W) => [[lanterns(W, c || color)]],
    };

    // ---------- in the air ----------
    // Rain, snow, petals: one tile, repeated, that slides by a whole number of itself.
    function falling(kind) {
        const T = kind === "rain" ? 72 : 144, tile = h("canvas", { width: T, height: T }), g = tile.getContext("2d"), dot = (x, y, w, hh, c) => { g.fillStyle = c; for (const a of [0, -T]) for (const b of [0, -T]) g.fillRect(Math.round(x + a), Math.round(y + b), w, hh); };
        const pale = C.lamp ? "rgba(178, 196, 240, .5)" : "rgba(232, 243, 252, .72)", petal = kind === "leaves" ? AUTUMN.map(lit) : CHERRY.map(lit);
        for (let i = 0; i < { rain: 26, snow: 90, petals: 26, leaves: 22, bubbles: 12 }[kind]; i++) {
            const x = noise(i, 21) * T, y = noise(i, 22) * T;
            if (kind === "rain") for (let j = 0; j < 3; j++) dot(x - j, y + j * 3, 1, 3, pale);
            else if (kind === "snow") dot(x, y, i % 3 ? 1 : 2, i % 3 ? 1 : 2, "rgba(255, 255, 255, .92)");
            else if (kind === "bubbles") { const r = 2 + (i % 3); dot(x, y - r, r, 1, "#D9F4F2"); dot(x, y + r, r, 1, "#D9F4F2"); dot(x - 1, y - r + 1, 1, 2 * r - 1, "#D9F4F2"); dot(x + r, y - r + 1, 1, 2 * r - 1, "#D9F4F2"); }
            else { dot(x, y, 2, 1, petal[i % 3]); dot(x + 1, y + 1, 2, 1, petal[(i + 1) % 3]); }
        }
        const px = T * K.k;
        return h("i.weather", { class: kind, style: { "--t": `${px}px`, backgroundImage: `url(${tile.toDataURL()})`, backgroundSize: `${px}px ${px}px` } });
    }
    const sparks = (W, H, y0, n = 16) => Array.from({ length: n }, (_, i) => h("i.spark", { style: { left: `${Math.round(noise(i, 31) * W) * K.k}px`, top: `${Math.round(y0 + noise(i, 32) * (H - y0)) * K.k}px`, width: `${2 * K.k}px`, height: `${2 * K.k}px`, animationDelay: `${-noise(i, 33) * 4}s`, animationDuration: `${2.4 + noise(i, 34) * 2.6}s` } }));

    // ---------- where it is ----------
    const holes = (c, list) => { const g = c.getContext("2d"); for (const [x, y, w, hh] of list) g.clearRect(Math.round(x), Math.round(y), Math.round(w), Math.round(hh)); return c; };
    // How the wall of a room is made, in three tones of the same colour.
    const WALLS = {
        plain() {},
        planks(p, W, y, w) { for (let x = 5; x < W; x += 15) p(x, 0, 1, y, w[2]); },
        bricks(p, W, y1, w) { for (let y = 0, r = 0; y < y1; y += 6, r++) { p(0, y, W, 1, w[2]); for (let x = (r % 2) * 7 - 7; x < W; x += 14) { p(x, y, 1, 6, w[2]); if (noise(x, r) > 0.8) p(x + 1, y + 1, 13, 5, w[0]); } } },
        stones(p, W, y1, w) { for (let y = -3, r = 0; y < y1; y += 11, r++) { p(0, y, W, 1, w[2]); for (let x = -noise(r, 2) * 20, i = 0; x < W; i++) { const n = 14 + noise(i, r) * 16; if (noise(i, r + 7) > 0.72) p(x, y + 1, n, 10, w[0]); p(x, y, 1, 11, w[2]); x += n; } } },
        paper(p, W, y1, w) { for (let y = 5, r = 0; y < y1; y += 10, r++) for (let x = (r % 2) * 8 + 4; x < W; x += 16) { p(x, y - 1, 1, 3, w[0]); p(x - 1, y, 3, 1, w[0]); p(x, y + 3, 1, 1, w[2]); } },
        panels(p, W, y1, w) { for (let x = 0; x < W; x += 42) { p(x, 0, 1, y1, w[2]); p(x + 1, 0, 1, y1, w[0]); } p(0, y1 - 40, W, 1, w[2]); p(0, y1 - 39, W, 1, w[0]); },
        tiles(p, W, y1, w) { const between = mix(w[1], w[2], 0.45); for (let y = y1 % 8; y < y1; y += 8) p(0, y, W, 1, between); for (let x = 3; x < W; x += 8) p(x, 0, 1, y1, between); for (let i = 0; i < W * 0.24; i++) p(4 + Math.floor(noise(i, 3) * (W / 8)) * 8, (y1 % 8) + 1 + Math.floor(noise(i, 5) * (y1 / 8)) * 8, 7, 1, w[0]); },
    };
    // Each gives the drawing behind everything, the farthest that one can stand (floor), where things stand at the back (base),
    // where the floor begins (line), and what's in front of what's outside.
    const PLACES = {
        outside(o) {
            const { d, W, H, horizon, foot } = o, deep = foot - horizon, has = (x) => d.far.some((f) => f.is === x), sea = has("sea"), hard = HARD.includes(d.ground.is), wall = !sea && hard && has("city");
            const edge = horizon + (sea ? Math.round(deep * 0.34) : wall ? Math.round(deep * 0.24) : 6), top = edge + (wall ? 12 : 0);
            const back = art(W, H, (p, disc) => {
                const sx = heavens(p, disc, o);
                distant(p, disc, { ...o, top: 0, base: wall ? edge - 3 : horizon });
                if (sea) K.sea(p, W, horizon, edge + 4, sx);
                if (wall) { p(0, edge, W, 3, C.wall[0]); p(0, edge + 3, W, 9, C.wall[1]); for (let x = 6; x < W; x += 26) p(x, edge + 3, 1, 9, C.joint); }
                under(p, disc, o, top);
                if (sea && hard) { const [a, , c] = d.ground.is === "boards" && !d.ground.color ? C.wood : three(hue(d.ground.color || "#C9BBA4")); p(0, edge, W, 2, a); p(0, edge + 2, W, 2, c); }
                else if (sea) for (let x = 0; x < W; x++) { const y = edge + 2 * Math.sin(x * 0.07) + 1.4 * Math.sin(x * 0.19 + 2); p(x, y - 1, 1, 3, C.glint); }
            });
            return { back, line: top + 1, base: top + 8, floor: top + (hard ? 10 : 15), sea: sea ? [horizon + 5, edge + 1] : null, things: [], indoors: o.light === "space" };
        },
        inside(o) {
            const { d, W, H, horizon, foot } = o, floor = Math.round(horizon + (foot - horizon) * 0.3), { is, color: c, low, windows } = d.wall, w = three(hue(c)), l = low && three(hue(low)), frame = ["planks", "stones", "bricks", "plain"].includes(is) ? C.wood : three("#EFE9DD");
            const at = windows.map((v) => { const tall = clamp(v.h, 14, floor - 30), wide = Math.min(v.w, W - 8), x = clamp(o.at(v.x) - wide / 2, 4, W - 4 - wide); return { x: Math.round(x), y: floor - 26 - tall, wide: Math.round(wide), tall, round: v.round }; });
            const x0 = Math.min(...at.map((v) => v.x)), x1 = Math.max(...at.map((v) => v.x + v.wide)), out = { ...o, top: Math.min(...at.map((v) => v.y)), base: floor - 26, near: true, at: (u) => x0 + u * (x1 - x0) };
            const back = art(W, H, (p, disc) => { if (!at.length) return; heavens(p, disc, { ...out, horizon: floor - 24 }); distant(p, disc, out); if (!d.far.length) roll(p, W, H, floor - 28, 4, 5, o.seed, C.hill[0]); });
            const cut = [];
            // (one with a round top is cut a row at a time)
            for (const v of at) { const r = v.round ? Math.min(v.wide / 2, v.tall * 0.6) : 0; for (let y = 0; y < r; y++) { const half = (v.wide / 2) * Math.sqrt(1 - (1 - (y + 0.5) / r) ** 2); cut.push([v.x + v.wide / 2 - half, v.y + y, half * 2, 1]); } cut.push([v.x, v.y + r, v.wide, v.tall - r]); }
            const front = holes(art(W, H, (p, disc) => {
                p(0, 0, W, floor, w[1]);
                WALLS[is](p, W, floor, w);
                if (l) { p(0, floor - 21, W, 21, l[1]); p(0, floor - 22, W, 2, l[0]); for (let x = 8; x < W; x += 24) { p(x, floor - 16, 16, 11, l[2]); p(x + 1, floor - 15, 15, 10, l[1]); } }
                p(0, 0, W, 6, w[2]); p(0, floor - 3, W, 3, (l || w)[2]);
                under(p, disc, o, floor);
                for (const v of at) { p(v.x - 3, v.y - 3, v.wide + 6, v.tall + 6, frame[1]); p(v.x - 3, v.y - 3, v.wide + 6, 1, frame[0]); p(v.x - 6, v.y + v.tall + 3, v.wide + 12, 4, frame[0]); p(v.x - 6, v.y + v.tall + 6, v.wide + 12, 1, frame[2]); }
            }), cut);
            const g = front.getContext("2d");
            g.fillStyle = frame[1];
            for (const v of at) { const n = Math.max(2, Math.round(v.wide / 26)); for (let i = 1; i < n; i++) g.fillRect(Math.round(v.x + (v.wide * i) / n) - 1, v.y, 2, v.tall); if (v.tall > 26) g.fillRect(v.x, v.y + Math.round(v.tall * 0.42), v.wide, 2); }
            return { back, line: floor, base: floor + 2, floor: floor + 9, things: [[front, W / 2, H, "wall"]], indoors: true, behind: true };
        },
        greenhouse(o) {
            const { d, W, H, horizon, foot } = o, floor = Math.round(horizon + (foot - horizon) * 0.3), iron = three("#EDEFE6");
            const back = art(W, H, (p, disc) => { heavens(p, disc, { ...o, horizon: floor - 12 }); roll(p, W, H, floor - 14, 6, 5, o.seed, C.hill[1]); if (d.far.length) distant(p, disc, { ...o, top: 0, base: floor - 14 }); else FAR.bushes(p, disc, { ...o, base: floor - 14 }, { h: 20 }, 0); });
            const frame = art(W, H, (p, disc) => {
                under(p, disc, o, floor);
                p(0, floor - 12, W, 14, C.pillar[1]); p(0, floor - 13, W, 2, C.pillar[0]); for (let y = floor - 10, r = 0; y < floor + 1; y += 4, r++) { p(0, y, W, 1, C.pillar[2]); for (let x = (r % 2) * 6; x < W; x += 12) p(x, y, 1, 4, C.pillar[2]); }
                const n = Math.max(2, Math.round(W / 40)), step = W / n, high = horizon * 0.36;
                for (let i = 0; i <= n; i++) { const x = i * step; p(x - 1, 0, 3, floor - 12, iron[1]); p(x + 1, 0, 1, floor - 12, iron[2]); p(x + step / 2, high, 1, floor - 12 - high, iron[1]); for (let a = 0; a <= step; a++) p(x + a, high - 9 * Math.sin((a / step) * Math.PI), 1, 2, iron[1]); for (let a = 0; a < 26; a++) p(x + 8 + a * 0.5, horizon * 0.5 + 34 - a, 1, 2, "rgba(255, 255, 255, .2)"); }
                p(0, high, W, 2, iron[1]); p(0, floor - 48, W, 2, iron[1]); p(0, floor - 46, W, 1, iron[2]);
            });
            return { back, line: floor, base: floor + 4, floor: floor + 11, things: [[frame, W / 2, H, "wall"]], indoors: true, behind: true };
        },
        spaceship(o) {
            const { d, W, H, horizon, foot } = o, floor = Math.round(horizon + (foot - horizon) * 0.3), y0 = Math.round(horizon * 0.3), y1 = floor - 18, x0 = Math.min(26, Math.round(W * 0.1)), x1 = W - x0;
            const back = art(W, H, (p, disc) => { heavens(p, disc, { ...o, horizon: floor }); distant(p, disc, { ...o, top: y0, base: y1 }); });
            const wall = holes(art(W, H, (p, disc) => {
                p(0, 0, W, floor, "#5B608F"); for (let x = 0; x < W; x += 38) { p(x, 0, 1, floor, "#4A4E78"); p(x + 1, 0, 1, floor, "#7378A8"); } p(0, 0, W, 9, "#4A4E78"); p(0, 9, W, 2, color);
                p(x0 - 6, y0 - 6, x1 - x0 + 12, y1 - y0 + 12, "#8388B8"); p(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8, "#3B3F66"); p(0, floor - 5, W, 5, "#3B3F66");
                under(p, disc, o, floor);
            }), [[x0, y0, x1 - x0, y1 - y0]]);
            const g = wall.getContext("2d");
            g.fillStyle = "#6D72A4";
            for (const u of [0.25, 0.5, 0.75]) g.fillRect(Math.round(x0 + (x1 - x0) * u) - 2, y0, 4, y1 - y0);
            return { back, line: floor, base: floor + 3, floor: floor + 9, things: [[wall, W / 2, H, "wall"]], indoors: true, behind: true };
        },
        underwater(o) {
            const { d, W, H, horizon, seed } = o, top = horizon + 8, dark = ["night", "space"].includes(o.light), w = d.sky ? spread(d.sky, 5) : dark ? ["#2A5C8E", "#214C7C", "#1A3D69", "#153258", "#112848"] : ["#8FE0DC", "#5CC5CF", "#3BA6BF", "#2C88AB", "#236F96"];
            // (what's down there has the colour of the water)
            Object.assign(C, { dim: w[3], much: dark ? 0.42 : 0.14, sky: [w[2], w[2], w[2], w[2], w[2]], hill: [w[3], mix(w[3], w[4], 0.5)], far: w[3], near: mix(w[3], w[4], 0.4) });
            const back = art(W, H, (p, disc) => {
                w.forEach((c, i) => { const y = (H * i) / 5; p(0, y, W, H / 5 + 1, c); if (i) for (let x = 0; x < W; x += 6) if ((x / 6 + i) % 2) p(x, y - 1, 6, 1, c); });
                for (let i = 0; i < 6; i++) for (let y = 0; y < top; y++) p(W * noise(i, seed) + y * 0.45, y, 9 + noise(i, 4) * 14, 1, "rgba(255, 255, 255, .07)");
                if (d.far.length) distant(p, disc, { ...o, top: 0, base: top }); else { roll(p, W, H, top - 6, 12, 5, seed, w[3]); roll(p, W, H, top + 2, 7, 7, seed + 2, C.hill[1]); }
                under(p, disc, o, top + 10);
            });
            return { back, line: top + 10, base: top + 16, floor: top + 22, things: [], indoors: true };
        },
    };

    // ---------- from the text to a scene ----------
    // In the middle is where everybody stands: what's tall goes to the back there.
    const MIDDLE = [0.27, 0.73], TALL = 40;
    // (as wide as the list's small pictures: it was thought out for that much)
    const USUALLY = 280;
    function build(d, room) {
        const { W, H, horizon, foot } = room, seed = [...d.id].reduce((v, c) => (v * 31 + c.charCodeAt(0)) % 997, 7);
        color = room.color;
        const o = { d, W, H, horizon, foot, seed, light: lightOf(d), gloomy: d.air.includes("rain"), at: (u) => Math.round(u * W) }, r = PLACES[d.where](o), low = foot - 3, there = [];
        for (const t of d.things) {
            const mine = d.own[t.is], on = t.on === "sea" && !r.sea ? "floor" : t.on || "floor", c = t.color ? hue(t.color) : null, x = !mine && t.is === "lanterns" ? Math.round(W / 2) : o.at(t.x), hung = on === "ceiling";
            const at = on === "wall" ? t.y * r.line : hung ? (t.y || (t.is === "lanterns" ? 0.6 : 0.74)) * r.line : on === "sea" ? r.sea[0] + t.y * (r.sea[1] - r.sea[0]) : 0;
            const parts = mine ? [[own(mine, c || color, { flip: t.flip, shadow: on === "floor" })]] : THINGS[t.is](t, c, at, W), [first] = parts, tall = first[0].height;
            let y = at;
            if (on === "floor") { const back = tall > TALL && first[3] !== "wall" && t.x > MIDDLE[0] && t.x < MIDDLE[1]; y = r.base + (back ? Math.min(t.y, 0.12) : t.y) * (low - r.base); }
            y = Math.round(y);
            // (in a small window there isn't room for all of it: what was thought of first stays)
            const x0 = x - first[0].width / 2, x1 = x + first[0].width / 2;
            if (W < USUALLY && there.some((b) => b.on === on && Math.abs(b.y - y) < 16 && Math.min(b.x1, x1) - Math.max(b.x0, x0) > 0.5 * Math.min(b.x1 - b.x0, x1 - x0))) continue;
            there.push({ on, x0, x1, y });
            const cord = hung && mine && r.indoors ? y - tall + 2 * first[0].sink : 0;
            if (cord > 0) r.things.push([art(1, cord, (p) => p(0, 0, 1, cord, C.wood[2])), x, cord, "hung"]);
            for (const [el, dx = 0, dy = 0, how] of parts) r.things.push([!mine && t.flip ? mirrored(el) : el, x + dx, y + dy, on === "wall" ? "wall" : hung ? "hung" : on === "sea" ? "bobs" : how]);
        }
        const air = d.air.flatMap((a) => (a === "fireflies" ? sparks(W, H, horizon * 0.6) : [falling(a)]));
        if (r.behind) for (const x of air) x.classList.add("behind");
        return { ...r, air };
    }
    // Whether it's dark up there, where the chat goes.
    const bright = (c) => { const [r, g, b] = rgb(c); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };
    function night(d) {
        const light = lightOf(d);
        if (d.where === "inside") { palette(d); return bright(three(hue(d.wall.color, "#8A8A8A"))[1]) < 0.36; }
        return d.sky && d.light !== "any" ? bright(mix(d.sky[0], d.sky[1], 0.5)) < 0.36 : ["night", "space"].includes(light);
    }
    // From then on it's a scene like any other, under its id.
    function know(d) {
        if (A.scenes.drawn.has(d.id)) return;
        const at = d.things.find((t) => !t.on || t.on === "floor") ?? d.things[0];
        A.scenes.drawn.set(d.id, { name: d.name, about: d.words, stamp: [clamp(Math.round((at?.x ?? 0.5) * 300) - 46, 4, 204), 44, 92], palette: () => palette(d), night: () => night(d), build: (room) => build(d, room) });
    }
    Object.assign(A.scenes, { know, things: Object.keys(THINGS), fars: [...Object.keys(FAR), "sea"], walls: Object.keys(WALLS), places: Object.keys(PLACES) });
})(window.Kit);
