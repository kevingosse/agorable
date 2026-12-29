// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// wardrobe.js: the bodies there are. A body is a species (one of Euterpe's packs, Clawd, or the owl and
// the egg below) in a coat. With one agent, a species is enough to know who it is; with ten, two of them are
// going to be cats. A coat is the pack with other colours, and gives its agent the colour that the
// app uses for it: its name, its messages, its highlights.

(function (A) {
    "use strict";
    const C = globalThis.Clawd, PACKS = window.MASCOTS;

    // The little owl of Athens, from the coins that changed hands on its agora. (The app's icon is that coin.)
    PACKS.obol = {
        name: "Obol",
        description: "The little owl from the coins of Athens. Worth a sixth of a drachma, and offended if you mention it.",
        body: "a small round owl, taupe with pale spots, a big pale face and stubby ear tufts",
        colors: { 1: "#F6ECDC", 2: "#EFAE3A", 3: "#D8C8B6", B: "#A08C7B", L: "#BEAC9C", H: "#DCCFC2", M: "#836F60", D: "#C98A2C" },
        arms: { y: 14, length: 4, thickness: 3, front: [[0, -1], [23, 1]], side: [[8, 0]], back: [[0, -1], [23, 1]] },
        legs: { width: 3, height: 2, front: [[7, 0], [14, 0]], side: [[8, 1], [11, 0]], back: [[7, 0], [14, 0]] },
        views: {
            front: {
                rows: [
                    "...MM..............MM...",
                    "...LBM............MBM...",
                    "...LBBMLLLLLLLLLLMBBM...",
                    "..LBBBBBBBBBBBBBBBBBBM..",
                    "..LBHHBBBBBBBBBBBBBBBM..",
                    ".LBBH1111BBBBBB1111BBBM.",
                    ".LBB111111BBBB111111BBM.",
                    ".LB111111111111111111BM.",
                    "LBB111111112211111111BBM",
                    "LBB111111112211111111BBM",
                    "LBB111111112211111111BBM",
                    "LBB111111111111111111BBM",
                    "LBBB111111BBBB111111BBBM",
                    "LBBBB1111BBBBBB1111BBBBM",
                    "LBBBBBBBBBBBBBBBBBBBBBBM",
                    "LBB3BBB3BBB33BBB3BBB3BBM",
                    "MBBBB3BBB3BBBB3BBB3BBBBM",
                    ".MBB3BBB3BBBBBB3BBB3BBM.",
                    ".MBBBBBBBBBBBBBBBBBBBBM.",
                    "..MBBBBBBBBBBBBBBBBBBM..",
                    "...MMBBBBBBBBBBBBBBMM...",
                    ".....MMMMMMMMMMMMMM.....",
                ],
                eyes: [[7.5, 9], [16.5, 9]], mouth: [12, 13], blush: [[5, 13], [19, 13]],
            },
            side: {
                rows: [
                    "............MM......",
                    "...........LBM......",
                    ".......LLLLLBBM.....",
                    ".....LLBBBBBBBBM....",
                    "....LBBHHBBBBBBBM...",
                    "...LBBHBBBB11111M...",
                    "...LBBBBBB1111111M..",
                    "..LBBBBBBB1111111M..",
                    "..LBBBBBBB111111122.",
                    "..LBBBBBBB1111111222",
                    "..LBBBBBBB1111111M2.",
                    "..LBBBBBBB1111111M..",
                    "..LBBBBBBBB11111BM..",
                    ".LBBBBBBBBBBBBBBBM..",
                    ".LBBBBBBBBBBBBBBBM..",
                    ".LBBBBBBBBBB3BBB3M..",
                    "LBBBBBBBBBBBBB3BBM..",
                    "MBBBBBBBBBBB3BBB3M..",
                    "MBBBBBBBBBBBBBBBM...",
                    "MMBBBBBBBBBBBBBBM...",
                    "MMMMMBBBBBBBBBMM....",
                    "MM.....MMMMMMM......",
                ],
                eyes: [[13.5, 9]], mouth: [15, 13], blush: [[12, 13]],
            },
            back: {
                rows: [
                    "...MM..............MM...",
                    "...MBM............MBL...",
                    "...MBBMLLLLLLLLLLMBBL...",
                    "..MBBBBBBBBBBBBBBBBBBL..",
                    "..MBBBBBBBBBBBBBBBBBBL..",
                    ".MBBBBBBBBBBBBBBBBBBBBL.",
                    ".MBBBBBBBBBBBBBBBBBBBBL.",
                    ".MBBBB3BBBBBBBBBB3BBBBL.",
                    "MBBBBBBB3BBBBBB3BBBBBBBL",
                    "MBBBBBBBBBB33BBBBBBBBBBL",
                    "MBBBBBBBBBBBBBBBBBBBBBBL",
                    "MBBBB3BBBBBBBBBBBB3BBBBL",
                    "MBBBBBBB3BBBBBB3BBBBBBBL",
                    "MBBBBBBBBBB33BBBBBBBBBBL",
                    "MBBBBBBBBBBBBBBBBBBBBBBL",
                    "MBB3BBB3BBB33BBB3BBB3BBL",
                    "MBBBB3BBB3BBBB3BBB3BBBBM",
                    ".MBB3BBB3BBBBBB3BBB3BBM.",
                    ".MBBBBBBBBBBBBBBBBBBBBM.",
                    "..MBBBBBBBBBBBBBBBBBBM..",
                    "...MMBBBBBBBBBBBBBBMM...",
                    ".....MMMMMMMMMMMMMM.....",
                ],
            },
        },
    };

    // An egg: a conversation, which may turn into somebody or not. (Its cracks are drawn by bodies.js.)
    const SHELL = [
        ".......LLLLLL.......",
        ".....LLLBBBBBBM.....",
        "....LLHHBBBBBBBM....",
        "...LLHHBBBBB1BBBM...",
        "...LHHBBBBBBBBBBM...",
        "..LLHHBB1BBBBBBBBM..",
        "..LBHBBBBBBBBBB1BM..",
        ".LLBBBBBBBBBBBBBBBM.",
        ".LBBBBBBBBBBBBBBBBM.",
        ".LBBBBBBBBBBBBBBBBM.",
        "LLBBBBBBBBBBBBBBBBBM",
        "LBBBBBBBBBBBBBBBBBBM",
        "LBBBBBBBBBBBBBBBBBBM",
        "LBBBBBBBBBBBBBBBBBBM",
        "LBBBBBBBBBBBBBBBBBBM",
        "LB1BBBBBBBBBBBBBBBBM",
        "LBBBBBBBBBBBBBBBB1MM",
        ".LBBBB1BBBBBBBBBBMM.",
        ".MBBBBBBBBBB11BBBMM.",
        "..MBBB1BBBBBBBBMMM..",
        "...MMBBBBBBBBMMMM...",
        ".....MMMMMMMMMM.....",
    ];
    PACKS.egg = {
        name: "Egg",
        description: "A conversation. It may hatch.",
        body: "a small speckled egg with stubby arms and two little feet",
        colors: { B: "#FAEEDC", L: "#FFF9EF", H: "#FFFFFF", M: "#E2CDB0", D: "#C0A683", 1: "#D7A273" },
        arms: { y: 13, length: 3, thickness: 3, front: [[0, -1], [19, 1]], side: [[9, 0]], back: [[0, -1], [19, 1]] },
        legs: { width: 3, height: 2, front: [[5, 0], [12, 0]], side: [[7, 1], [10, 0]], back: [[5, 0], [12, 0]] },
        views: {
            front: { rows: SHELL, eyes: [[5.5, 10], [14.5, 10]], mouth: [10, 14], blush: [[3.5, 13.5], [16.5, 13.5]] },
            side: { rows: SHELL, eyes: [[14.5, 10]], mouth: [16, 14], blush: [[12.5, 13.5]] },
            back: { rows: SHELL },
        },
    };

    // Each species: its coats (the first is the pack as drawn), where it puts a laptop down, and whether
    // only some harness may wear it.
    const SPECIES = {
        mochi: { label: "Cat", desk: [0, 0], coats: {
            ginger: { accent: "#E39A45" },
            smoke: { accent: "#8E8AA6", colors: { B: "#A19DB6", L: "#BBB8CC", H: "#DEDCE9", M: "#827E98", D: "#686480", 2: "#EDEAF3", 1: "#E8A0A4" } },
            vanilla: { accent: "#D9A66E", colors: { B: "#F4E8D8", L: "#FCF6EC", H: "#FFFFFF", M: "#DCC6AB", D: "#BFA384", 2: "#FFFDF8", 1: "#F2AFA8" } },
            matcha: { accent: "#86AC58", colors: { B: "#A8C778", L: "#C3DB9B", H: "#E3F0C9", M: "#87A757", D: "#698743", 2: "#F1F3D9", 1: "#EFA39A" } },
        } },
        obol: { label: "Owl", desk: [0, 0], coats: {
            taupe: { accent: "#A98F79" },
            night: { accent: "#7A78B8", colors: { B: "#6F6C9E", L: "#8D8AB8", H: "#B6B4D8", M: "#555282", 3: "#A9A6D2", 1: "#EFEAF8" } },
            coin: { accent: "#D09A33", only: "chat", colors: { B: "#EDB94E", L: "#F9D988", H: "#FFF0C4", M: "#C98F2F", 3: "#FBE3A4", 1: "#FFF5E2", 2: "#D9702F", D: "#B4742A" } },
            snow: { accent: "#8FA6BC", colors: { B: "#EEF1F5", L: "#FBFCFE", H: "#FFFFFF", M: "#C5CEDA", 3: "#AEBAC9", 1: "#FFFFFF" } },
        } },
        boo: { label: "Ghost", desk: [0, 0], coats: {
            lavender: { accent: "#A08FCB" },
            mint: { accent: "#6DB594", colors: { B: "#CDEBDB", L: "#E5F6ED", H: "#FFFFFF", M: "#A5D2BB", D: "#7DB097" } },
            peach: { accent: "#E59572", colors: { B: "#FBD9C6", L: "#FEECE1", H: "#FFFFFF", M: "#EDB79A", D: "#CC9070" } },
        } },
        inky: { label: "Ink drop", desk: [0, 0], coats: {
            royal: { accent: "#4E73D2" },
            crimson: { accent: "#D4506A", colors: { B: "#D9566E", L: "#EC7F92", H: "#FBDCE1", M: "#BC3F58", D: "#912E45" } },
            moss: { accent: "#3F9E6C", colors: { B: "#46A675", L: "#6AC295", H: "#D6F3E2", M: "#34895D", D: "#266846" } },
        } },
        clippy: { label: "Paperclip", desk: [0, 0], coats: {
            steel: { accent: "#8C94A8" },
            gold: { accent: "#D0A02F", colors: { B: "#DFB246", L: "#F4DB8E", H: "#FFF5D2", M: "#B78728", D: "#8D651A" } },
        } },
        piper: { label: "Muse", desk: [-8, -9], coats: {
            cream: { accent: "#C99A3C" },
            dusk: { accent: "#A889CE", colors: { B: "#E9DDF8", L: "#F6F0FD", H: "#FFFFFF", M: "#CBB6E6", D: "#A088C4", 1: "#4B4A78", 2: "#7D86B8", 3: "#AEB9DC", 4: "#D8E0F2", 5: "#F4F8FF" } },
        } },
        clawd: { label: "Clawd", desk: [0, 0], only: "claude", coats: { terracotta: { accent: "#D97757" } } },
        egg: { label: "Egg", desk: [0, 0], only: "chat", coats: {
            cream: { accent: "#C08A52" },
            sky: { accent: "#5B9BB0", colors: { B: "#CBE6EC", L: "#E6F5F8", H: "#FFFFFF", M: "#A2C8D2", D: "#7BA6B3", 1: "#7FAAB8" } },
            rose: { accent: "#CF7F86", colors: { B: "#F8DAD8", L: "#FDEDEB", H: "#FFFFFF", M: "#E2B3B2", D: "#C38E90", 1: "#D98F92" } },
            sage: { accent: "#7F9F5F", colors: { B: "#DCE8CC", L: "#EEF5E3", H: "#FFFFFF", M: "#B9CBA2", D: "#93A97A", 1: "#93B06F" } },
            lilac: { accent: "#9480C4", colors: { B: "#E3DBF4", L: "#F2EDFB", H: "#FFFFFF", M: "#C1B4DE", D: "#9C8DC0", 1: "#A593D2" } },
        } },
    };

    // Those that extensions bring, in place of the ones they brought before. off: only to be looked at, as long as the user
    // hasn't said yes.
    function bring(all) {
        for (const id of Object.keys(SPECIES)) if (id.includes(":")) { delete SPECIES[id]; delete PACKS[id]; }
        for (const m of all) { SPECIES[m.id] = { label: m.name, desk: m.desk, coats: m.coats, off: m.off }; PACKS[m.id] = m.is; }
        A.brought++;
    }

    // Which body that is, and in which coat. A card may name one that isn't here: it came with an extension that's off, or gone.
    // It has another one until then, always the same. ("?" before its name: as it would be, for one that's only offered)
    function worn(any, coat) {
        const tried = any.startsWith("?"), id = tried ? any.slice(1) : any, S = Object.hasOwn(SPECIES, id) ? SPECIES[id] : null;
        if (S && (tried || !S.off)) return [id, Object.hasOwn(S.coats, coat) ? coat : Object.keys(S.coats)[0]];
        const all = Object.entries(SPECIES).filter(([k, s]) => !s.only && !k.includes(":")).flatMap(([k, s]) => Object.entries(s.coats).filter(([, c]) => !c.only).map(([c]) => [k, c]));
        return all[[...`${id}/${coat}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % all.length];
    }

    // A body for one agent: its own copy, since its coat and what it wears are its own.
    function tailor(any, its) {
        const [species, coat] = worn(any, its), S = SPECIES[species];
        if (species === "clawd") return { mascot: { ...C.CLAWD }, eyes: [[-7.5, -18], [7.5, -18]], S };
        const pack = PACKS[species], dye = S.coats[coat].colors;
        const mascot = C.compileMascot(dye ? { ...pack, colors: { ...pack.colors, ...dye } } : pack, species);
        // where the eyes are, from the ground up (as engine/pack.js counts): a portrait is centred on them
        const f = pack.views.front, w = Math.max(...f.rows.map((r) => r.length)), [gx, gy] = (f.ground || [w / 2, f.rows.length + (pack.legs ? pack.legs.height : 0)]).map(Math.round);
        return { mascot, eyes: f.eyes.map(([x, y]) => [x - gx, y - gy]), S };
    }

    // What an agent can be given: not what's kept for conversations, nor another harness's own mascot.
    const choices = (harness) => Object.entries(SPECIES).filter(([, S]) => !S.off && (!S.only || S.only === harness)).map(([id, S]) => ({ id, label: S.label, coats: Object.entries(S.coats).filter(([, c]) => !c.only).map(([coat, c]) => ({ id: coat, accent: c.accent })) }));

    const accentOf = (any, its) => { const [species, coat] = worn(any, its); return SPECIES[species].coats[coat].accent; };

    Object.assign(A, { SPECIES, choices, tailor, accentOf, bring, brought: 0 });
})(window.Kit);
