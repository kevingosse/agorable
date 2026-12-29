// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A background that was drawn for a room, as a short text: the light, what's far away, what's underfoot, what stands there. A
// model writes it, and anybody can write in a room's folder, so nothing in it is taken as it comes: what isn't known is left
// out, and each number, colour and list has its bounds. src/ui/engine/draw.js makes a picture of it, in the mascots' own pixels.

/** any: day or night, as the window is light or dark. */
export const LIGHTS = ["any", "day", "sunset", "night", "space"] as const;
export const WHERES = ["outside", "inside", "greenhouse", "spaceship", "underwater"] as const;
/** What falls, or floats about. */
export const AIRS = ["rain", "snow", "petals", "leaves", "bubbles", "fireflies"] as const;
export const WALLS = ["plain", "planks", "bricks", "stones", "paper", "panels", "tiles"] as const;
export const FARS = ["hills", "peak", "city", "forest", "bushes", "sea", "island", "mesa", "pyramid", "clouds", "planet", "earth"] as const;
export const GROUNDS = ["grass", "snow", "sand", "earth", "dust", "boards", "paving", "tiles", "carpet", "metal", "clouds"] as const;
/** wall: against the wall, or outside, in the distance and in the sky. */
export const ONS = ["floor", "wall", "ceiling", "sea"] as const;

/** What's drawn already, for whoever writes one. w and h: how big it is, in its own pixels, or between what and what. color:
 *  what of it takes the colour it's given. */
export interface Piece { is: string; w: number | [number, number] | "all"; h: number | [number, number]; color?: string; on?: (typeof ONS)[number] }
export const PIECES: Record<string, Piece> = {
    tree: { is: "a big round tree", w: 84, h: [50, 110], color: "its leaves" },
    pine: { is: "a pine, with snow on it if there's snow on the ground", w: [20, 72], h: [30, 110] },
    palm: { is: "a palm tree", w: 74, h: [60, 120] },
    cypress: { is: "a cypress", w: 15, h: [30, 80] },
    olive: { is: "an old olive tree", w: 104, h: 96 },
    cactus: { is: "a cactus", w: 34, h: [30, 80] },
    bush: { is: "a bush", w: [24, 70], h: 24, color: "its leaves" },
    fern: { is: "a fern in a pot", w: 40, h: 40 },
    plant: { is: "a tall plant in a pot", w: 40, h: 58 },
    flowers: { is: "flowers in a pot", w: 40, h: 36 },
    mushrooms: { is: "big red mushrooms", w: 46, h: 34 },
    rocks: { is: "a few rocks", w: 40, h: 18 },
    fire: { is: "a campfire", w: 30, h: 34 },
    tent: { is: "a tent", w: 76, h: 48, color: "its cloth" },
    parasol: { is: "a beach parasol", w: 66, h: 64, color: "its stripes" },
    towel: { is: "a beach towel", w: 58, h: 15, color: "its stripes" },
    cottage: { is: "a small house", w: 92, h: 78, color: "its roof" },
    windmill: { is: "a windmill", w: 84, h: 104, color: "its cap" },
    lighthouse: { is: "a lighthouse", w: 40, h: 118, color: "its bands" },
    torii: { is: "a red Japanese gate", w: 96, h: 84 },
    snowman: { is: "a snowman", w: 34, h: 46, color: "its scarf" },
    rocket: { is: "a rocket on its feet", w: 48, h: 96, color: "its nose" },
    flag: { is: "a flag on a pole", w: 26, h: 40, color: "the flag" },
    fountain: { is: "a stone fountain", w: 92, h: 62 },
    stall: { is: "a market stall", w: 76, h: 60, color: "its awning" },
    crates: { is: "wooden crates", w: 40, h: 32 },
    barrel: { is: "a barrel", w: 20, h: 24 },
    jars: { is: "three tall clay jars", w: 34, h: 24, color: "a band around them" },
    column: { is: "a stone column", w: 22, h: [30, 110] },
    streetlamp: { is: "a street lamp, lit at night", w: 18, h: 66 },
    bench: { is: "a bench", w: 48, h: 24, color: "its wood" },
    fence: { is: "a wooden fence", w: [30, 200], h: 20, color: "its wood" },
    ship: { is: "an old sailing ship", w: 150, h: 98, color: "the stripes of its sail", on: "sea" },
    boat: { is: "a small sailing boat", w: 46, h: 48, color: "its sail", on: "sea" },
    lanterns: { is: "a string of paper lanterns, all across", w: "all", h: 26, color: "one out of two", on: "ceiling" },
    books: { is: "a bookcase, full", w: [30, 130], h: [40, 110] },
    hearth: { is: "a stone fireplace, with a fire in it", w: 70, h: 92 },
    chair: { is: "an armchair", w: 44, h: 42, color: "its cloth" },
    sofa: { is: "a sofa", w: 82, h: 36, color: "its cloth" },
    bed: { is: "a bed", w: 86, h: 36, color: "its blanket" },
    desk: { is: "a desk with a screen and a mug", w: 74, h: 46, color: "the mug" },
    table: { is: "a plain wooden table", w: [30, 110], h: 28, color: "its wood" },
    tea: { is: "a low round table with tea on it, on a round rug, with cushions", w: 118, h: 38, color: "the rug" },
    lectern: { is: "a reading desk", w: 34, h: 40 },
    lamp: { is: "a lamp that hangs", w: 11, h: 30, on: "ceiling" },
    rug: { is: "a rug, flat on the floor", w: [40, 220], h: 16, color: "the rug" },
    picture: { is: "a landscape in a frame", w: [16, 60], h: [12, 40], color: "its sky", on: "wall" },
    weed: { is: "seaweed", w: 16, h: [20, 90] },
    coral: { is: "coral", w: 40, h: 34, color: "the coral" },
    fish: { is: "a fish", w: 18, h: 10, color: "the fish", on: "wall" },
    consoles: { is: "the controls of a spaceship", w: 66, h: 34, color: "a light" },
};

type Of<T extends readonly string[]> = T[number];
/** box: x, y, width, height. oval: its middle, and how far it goes to the side and up. line: from there, to there. shape: its
 *  corners. text: that, from the corner in `at`. times: so many across and down, each `step` further. */
export interface Stroke { box?: number[]; oval?: number[]; line?: number[]; shape?: number[]; text?: string; at?: number[]; c: string; wide?: number; size?: number; flat?: true; glow?: true; times?: number[]; step?: number[] }
/** Something that wasn't drawn yet. */
export interface Own { w: number; h: number; art: Stroke[] }
export interface Thing { is: string; x: number; y: number; on?: Of<typeof ONS>; w?: number; h?: number; color?: string; flip?: true }
export interface Far { is: Of<typeof FARS>; x?: number; y?: number; w?: number; h?: number; color?: string; snow?: true }
export interface Drawing {
    id: string;
    name: string;
    /** What it was asked for with. */
    words: string;
    light: Of<typeof LIGHTS>;
    where: Of<typeof WHERES>;
    air: Of<typeof AIRS>[];
    /** Its own colours, from the top down to the horizon. */
    sky?: string[];
    /** Where the sun is, or the moon, from the left to the right. */
    sun?: number;
    wall?: { is: Of<typeof WALLS>; color: string; low?: string; windows: { x: number; w: number; h: number; round?: true }[] };
    far: Far[];
    ground: { is: Of<typeof GROUNDS>; color?: string; flowers?: true; craters?: true };
    own: Record<string, Own>;
    things: Thing[];
}

/** (a room keeps the last ones, and the one it has) */
export const KEPT = 6;
export const isDrawn = (scene: string): boolean => scene.startsWith("drawn-");

type Raw = Record<string, unknown>;
const raw = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? x as Raw : {});
const all = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const words = (x: unknown, most: number): string => (typeof x === "string" ? x : "").replace(/\s+/g, " ").trim().slice(0, most).trim();
const one = <T extends string>(of: readonly T[], x: unknown): T | undefined => of.find((o) => o === String(x ?? "").toLowerCase().trim());
/** Null: that isn't a number. */
const num = (x: unknown, lo: number, hi: number): number | null => { const n = typeof x === "string" && x.trim() ? Number(x) : x; return typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
const px = (x: unknown, lo: number, hi: number): number | null => { const n = num(x, lo, hi); return n === null ? null : Math.round(n); };
const part = (x: unknown, usual: number): number => Math.round((num(x, 0, 1) ?? usual) * 1000) / 1000;
/** room: the room's colour. main: the colour that a thing is given where it stands. */
const hue = (x: unknown): string | undefined => {
    const s = String(x ?? "").trim().toLowerCase(), short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
    return short ? `#${short.slice(1).map((c) => c + c).join("")}`.toUpperCase() : /^#[0-9a-f]{6}$/.test(s) ? s.toUpperCase() : s === "room" || s === "main" ? s : undefined;
};
/** Only what's there: a key with nothing in it would come back as something else. */
const only = <T extends object>(x: T): T => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && v !== null && v !== false)) as T;

function stroke(x: unknown): Stroke | null {
    const s = raw(x), c = hue(s.c ?? s.color), many = (v: unknown, n: number): number[] | undefined => { const l = all(v).slice(0, n).map((y) => px(y, -200, 400)); return l.length && l.every((y) => y !== null) ? l as number[] : undefined; };
    const box = many(s.box, 4), oval = many(s.oval, 4), line = many(s.line, 4), shape = many(s.shape, 60), text = words(s.text, 16).toUpperCase(), at = many(s.at, 2);
    const is = box?.length === 4 ? { box } : oval && oval.length >= 3 ? { oval: oval.length === 4 ? oval : [...oval, oval[2]!] } : line?.length === 4 ? { line } : shape && shape.length >= 6 ? { shape: shape.slice(0, shape.length - (shape.length % 2)) } : text && at?.length === 2 ? { text, at } : null;
    if (!is || !c) return null;
    const times = many(s.times, 2)?.map((n) => Math.max(1, Math.min(60, n))), step = many(s.step, 2), again = !!times && !!step && times[0]! * (times[1] ?? 1) <= 240;
    return only({ ...is, c, wide: is.line ? px(s.wide, 1, 24) ?? undefined : undefined, size: is.text ? px(s.size, 1, 4) ?? undefined : undefined, flat: s.flat === true || undefined, glow: s.glow === true || undefined, ...(again ? { times: [times[0]!, times[1] ?? 1], step: [step[0]!, step[1] ?? step[0]!] } : {}) });
}
/** What it's called by whoever writes it: only that matters. */
const called = (x: unknown): string => words(x, 32).toLowerCase();

/** What somebody wrote, as something that can be drawn; or null, when there's nothing like that in it. */
export function reads(x: unknown, asked = ""): Drawing | null {
    const d = raw(x), where = one(WHERES, d.where), g = raw(typeof d.ground === "string" ? { is: d.ground } : d.ground), ground = one(GROUNDS, g.is), w = raw(d.wall);
    const own: Record<string, Own> = {};
    let left = 700;   // strokes, in all of it
    for (const [k, v] of Object.entries(raw(d.own)).slice(0, 16)) {
        const o = raw(v), art = all(o.art).slice(0, Math.min(90, left)).flatMap((s) => stroke(s) ?? []), name = called(k);
        if (!name || name === "__proto__" || !art.length) continue;
        left -= art.length;
        own[name] = { w: px(o.w, 4, 200) ?? 40, h: px(o.h, 4, 160) ?? 40, art };
    }
    const things = all(d.things).slice(0, 48).flatMap((t): Thing[] => {
        const s = raw(t), is = called(s.is), piece = Object.hasOwn(PIECES, is) ? PIECES[is]! : null;
        if (!piece && !Object.hasOwn(own, is)) return [];
        const size = (v: unknown, of: Piece["w"] | undefined): number | undefined => (Array.isArray(of) ? px(v, ...of) ?? undefined : undefined), mine = Object.hasOwn(own, is) ? null : piece;
        return [only({ is, x: part(s.x, 0.5), y: part(s.y, 0), on: one(ONS, s.on) ?? mine?.on, w: size(s.w, mine?.w), h: size(s.h, mine?.h), color: hue(s.color), flip: s.flip === true || undefined })];
    });
    const far = all(d.far).slice(0, 10).flatMap((f): Far[] => { const s = raw(typeof f === "string" ? { is: f } : f), is = one(FARS, s.is); return is ? [only({ is, x: s.x === undefined ? undefined : part(s.x, 0.5), y: s.y === undefined ? undefined : part(s.y, 0.5), w: px(s.w, 6, 400) ?? undefined, h: px(s.h, 2, 130) ?? undefined, color: hue(s.color), snow: s.snow === true || undefined })] : []; });
    if (!where && !ground && !things.length && !far.length) return null;
    const sky = all(d.sky).slice(0, 6).flatMap((c) => { const v = hue(c); return v?.startsWith("#") ? [v] : []; }), said = words(d.words, 600) || words(asked, 600), inside = where === "inside";
    const out: Omit<Drawing, "id"> = only({
        name: words(d.name, 28) || words(said, 28) || "A place", words: said, light: one(LIGHTS, d.light) ?? "any", where: where ?? "outside",
        air: [...new Set((Array.isArray(d.air) ? d.air : [d.air]).flatMap((a) => one(AIRS, a) ?? []))].slice(0, 2), sky: sky.length > 1 ? sky : undefined, sun: num(d.sun, 0, 1) === null ? undefined : part(d.sun, 0.5),
        wall: inside ? only({ is: one(WALLS, w.is) ?? "plain", color: hue(w.color) ?? "#C79A6C", low: hue(w.low), windows: all(w.windows).slice(0, 5).map((v) => { const s = raw(v); return only({ x: part(s.x, 0.5), w: px(s.w, 14, 260) ?? 46, h: px(s.h, 14, 90) ?? 48, round: s.round === true || undefined }); }) }) : undefined,
        far, ground: only({ is: ground ?? ({ inside: "boards", greenhouse: "paving", spaceship: "metal", underwater: "sand", outside: "grass" } as const)[where ?? "outside"], color: hue(g.color), flowers: g.flowers === true || undefined, craters: g.craters === true || undefined }),
        own, things,
    });
    // (the same drawing always has the same name, so it can be kept in many places)
    return { id: typeof d.id === "string" && /^drawn-[a-z0-9]{4,16}$/.test(d.id) ? d.id : `drawn-${hash(JSON.stringify(out))}`, ...out };
}
export function hash(s: string): string {
    let a = 0x811c9dc5, b = 0x9e3779b1;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); }
    return ((a >>> 0).toString(36) + (b >>> 0).toString(36)).slice(0, 14);
}
/** Those that a room keeps: the last ones, and the one it has whatever its age. */
export const kept = (all: Drawing[], scene: string): Drawing[] => { const one = [...new Map(all.map((d) => [d.id, d])).values()], late = one.slice(-KEPT), has = one.find((d) => d.id === scene); return has && !late.includes(has) ? [has, ...late.slice(1)] : late; };
