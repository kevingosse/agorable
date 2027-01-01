// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Somebody who moves: an assistant, or the egg that a chat is, on a small canvas. It breathes, blinks, works on its laptop, puts
// a hand up when it waits for an answer, looks at whoever speaks, and sleeps. The engine (engine/) animates one mascot, so each
// one is put there for the instant it's drawn.
//
// It knows nothing of the window it's in: any page can have some. They're drawn twelve times a second, like what's animated by
// hand, and only those that can be seen. When none can, or when the user asked their system for less motion, nothing runs.

import "./css/bodies.css";
import { h } from "./dom.ts";
import { engine, kit } from "./kit.ts";
import type { Director, Drawn, Frame, Glyph, Mascot, Pose } from "./kit.ts";
import "./engine/core.js";
import "./engine/glyphs.js";
import "./engine/rig.js";
import "./engine/body.js";
import "./engine/pack.js";
import "./engine/emotes.js";
import "./engine/acting.js";
import "./engine/director.js";
import "./engine/mascots.js";
import "./engine/wardrobe.js";

const C = engine(), { TAU, seg, ease, lerp } = C;
// What they're drawn on, in their own pixels, and where they stand on it. The tallest can jump there, with a sign over its head.
const W = 80, H = 76, GX = 40, GY = 68, FPS = 12;
export const now = (): number => performance.now() / 1000;
const ratio = (): number => window.devicePixelRatio || 1;
const snap = (v: number): number => Math.round(v * ratio()) / ratio();

// ---------- what somebody's up to ----------

const br = (t: number, period: number, phase = 0): number => Math.sin((t / period + phase) * TAU);
Object.assign(C.EXPR, {
    // eyes on the laptop, tapping away
    working: { eyes: "normal", take: 0.4, rest: true,
        body: (t: number) => ({ sq: 0.02 + 0.02 * br(t, 2.8), lookX: 0.35 * Math.sign(br(t, 3.1)) * (Math.abs(br(t, 3.1)) > 0.3 ? 1 : 0), lookY: 0.95,
            aL: -0.35 + 0.28 * Math.max(0, br(t, 0.34)), aR: -0.35 + 0.28 * Math.max(0, br(t, 0.41, 0.3)), dy: br(t, 0.7) > 0.86 ? -1 : 0 }) },
    // a hand up, waiting for an answer
    asking: { eyes: "normal", mouth: "o", take: 0.7, rest: true,
        body: (t: number) => ({ lean: -0.03, aL: 1.35 + 0.16 * br(t, 0.62), aR: 0.05, dy: -1.2 * Math.abs(br(t, 2.4)), lookX: 0, lookY: -0.1 }) },
    // pleased with itself, till somebody looks at what it did
    finished: { eyes: "happy", mouth: "smile", blush: 0.35, take: 0.6, rest: true,
        body: (t: number) => ({ dy: -1.2 * Math.abs(br(t, 2.4)), sq: 0.02 * br(t, 1.2), aL: 0.3 + 0.12 * br(t, 2.4), aR: 0.3 - 0.12 * br(t, 2.4) }) },
    failed: { eyes: "sad", mouth: "wobble", take: 0.5, rest: true, tint: "pale", tintK: 0.12,
        body: (t: number) => ({ sq: 0.05 + 0.015 * br(t, 4), aL: -0.6, aR: -0.55, lookY: 0.4 }) },
    // looking up at whoever holds the keyboard
    attentive: { eyes: "normal", mouth: "smile", take: 0.4, rest: true,
        body: (t: number) => ({ sq: 0.02 * br(t, 3.2), lean: 0.02 * br(t, 6), aL: 0.2 + 0.05 * br(t, 3.2), aR: 0.2 - 0.05 * br(t, 3.2) }) },
});
/** done, and attentive: those aren't in Live.status, they're up to whoever shows it. */
export type Doing = "idle" | "asleep" | "starting" | "thinking" | "working" | "asking" | "failed" | "done" | "attentive";
export type Sign = "done" | "ask" | "fail" | "news";
export type Gesture = "wave" | "nod" | "headshake" | "jump" | "bounce" | "clap" | "cheer" | "shrug" | "facepalm" | "peek" | "stretch" | "yawn" | "spin" | "dance" | "startle";
const MOODS: Record<Doing, string> = { idle: "neutral", asleep: "sleepy", starting: "neutral", thinking: "thinking", working: "working", asking: "asking", failed: "failed", done: "finished", attentive: "attentive" };
const SIGN: Partial<Record<Doing, Sign>> = { asking: "ask", failed: "fail", done: "done" };

// Euterpe's director, for a body that goes places, and that can hold still.
export interface Acting extends Director {
    /** Where it's turned: 1 to the right, -1 to the left, 0 to whoever looks at it. */
    face(way: number, t: number): void;
    moving: boolean;
    /** Of its walk: 1 is once with each leg. */
    step: number;
    /** It doesn't move at all: only its face says what it's up to. */
    calm: boolean;
}
class Actor extends C.Director implements Acting {
    private turn = { from: 0, to: 0, t0: -9 };
    moving = false;
    step = 0;
    private rests = "neutral";
    calm = false;

    override setExpression(name: string, t: number, o?: { fresh?: boolean; hold?: boolean }): void {
        if (o?.hold || (C.EXPR[name] as { rest?: boolean } | undefined)?.rest) this.rests = name;
        super.setExpression(name, t, o);
    }
    private heading(t: number): number { return lerp(this.turn.from, this.turn.to, ease(seg(t, this.turn.t0, this.turn.t0 + 0.24))); }
    face(way: number, t: number): void {
        const to = way ? 0.25 * Math.sign(way) : 0;
        if (this.turn.to !== to) this.turn = { from: this.heading(t), to, t0: t };
    }
    override pose(t: number): Pose {
        // (one picture for each thing that lasts, as it is once it has settled)
        if (less.matches || this.calm) { const p = C.feel(this.rests, 0); return { ...p, emoteK: p.emote && !this.calm ? 1 : 0, emoteAge: 1.3, blink: false }; }
        const p = super.pose(t), at = this.heading(t);
        if (p.hidden || Math.abs(at) <= 0.03 || this.dragAt(t)) return p;
        Object.assign(p, C.spinView(at));
        if (Math.abs(at) > 0.2) Object.assign(p, { lookX: 0, lookY: 0, lean: 0, front: null });
        if (this.moving) { const k = Math.sin(this.step * Math.PI); Object.assign(p, { walk: this.step, dy: -Math.round(Math.abs(k)), aL: -0.35 + 0.3 * k }); }
        return p;
    }
}

// ---------- what it holds, and what's over its head ----------

const g = (rows: string[], colors?: Record<string, string>): Glyph => ({ rows, w: rows[0]!.length, h: rows.length, ...(colors ? { colors } : {}) });
const LAPTOP = [
    ".wwwwwwwwwwww.",
    ".wggggggggggG.",
    ".wggggaaggggG.",
    ".wggggaaggggG.",
    ".wggggggggggG.",
    ".wGGGGGGGGGGG.",
    "gggggggggggggg",
];
const SIGNS: Record<Sign, Glyph> = {
    done: g([".ccccccc.", "ccccccc1c", "cccccc11c", "c1ccc11cc", "c11c11ccc", "cc111cccc", "ccc1ccccc", ".ccccccc.", "..cc....."], { 1: "#3E9B62" }),
    ask: g([".YYYYYYY.", "YYYYiYYYY", "YYYYiYYYY", "YYYYiYYYY", "YYYYiYYYY", "YYYYYYYYY", "YYYYiYYYY", ".YYYYYYY.", "..YY....."]),
    fail: g([".ccccccc.", "ccccccccc", "cc1ccc1cc", "ccc1c1ccc", "cccc1cccc", "ccc1c1ccc", "cc1ccc1cc", ".ccccccc.", "..cc....."], { 1: "#D4405C" }),
    // a letter: it has something to tell
    news: g([".........", "ccccccccc", "cGcccccGc", "ccGcccGcc", "cccGcGccc", "ccccGcccc", "ccccccccc", "ccccccccc"]),
};
// An egg about to hatch: each knock opens it a little more. (From the ground up, so that it moves with the shell.)
const CRACKS: ([Glyph, number, number] | null)[] = [null,
    [g(["..i...", ".i.i..", "i...ii"]), 4, -19],
    [g([".....i....i..", "..i.i.i..i.i.", "ii.i...ii...i"]), 3, -19],
    [g(["...i....i.....i...", "..i.i..i.i...i.i..", "ii...ii...i.i...ii", "...........i......"]), 0, -18],
];
const SLIDE = 0.4;

function drawLaptop(frame: Frame, x: number, y: number, accent: string, up: number): void {
    const rows = LAPTOP.slice(LAPTOP.length - Math.round(LAPTOP.length * ease(up))), colors: Record<string, string> = { w: "#E9EAF2", g: "#C3C6D8", G: "#9A9EB8", a: accent };
    if (rows.length) frame.part((l) => rows.forEach((row, j) => [...row].forEach((c, i) => { if (colors[c]) l.px(x - 7 + i, y - rows.length + j, colors[c]); })));
}
function drawSign(frame: Frame, kind: Sign, info: Drawn, side: number, age: number): void {
    const s = SIGNS[kind], k = C.backOut(seg(age, 0.1, 0.4));
    if (k <= 0.05) return;
    const bob = Math.round(kind === "ask" ? Math.abs(Math.sin(age * 3.2)) * 2 : Math.sin(age * 2) * 0.7);
    const x = Math.round(side > 0 ? info.corner.x - 4 : info.corner.x - s.w + 4), y = Math.round(info.head.y - 6 + (1 - k) * 6 - bob);
    frame.part((l) => C.drawGlyph(l, s, x, Math.max(1, y), side < 0));
}

// ---------- the body ----------

export interface Who { species: string; coat: string }
/** Only one is drawn at a time. */
const frame = new C.Frame(W, H);

export class Body {
    /** Where its feet are. */
    readonly el: HTMLElement;
    /** As big as it is, for whoever wants it to take clicks, or to be carried. */
    readonly grab = h("div.body-grab");
    readonly acting: Acting = new Actor();
    /** An egg's: 0 is whole, 3 is about to open. */
    cracked = 0;
    shaking = false;
    /** There's a bubble over its head: no room for a sign. */
    speaking = false;
    /** On which side of its head its sign is: 1 for the right, -1 for the left. */
    signSide = 1;
    /** It's where its picture would be (see look.ts), and looks like that: exactly as large, without a shadow, and it minds nobody. */
    small = false;
    /** Of the page, for each of its own pixels. */
    k = 1;
    private canvas = h("canvas", { width: W, height: H }) as HTMLCanvasElement;
    private on = this.canvas.getContext("2d", { willReadFrequently: true })!;
    private image: ImageData;
    private pixels: Uint32Array;
    private who: Who = { species: "", coat: "" };
    private brought = 0;
    private mascot!: Mascot;
    private accent = "";
    private scale = 3;
    private sized = 0;
    private doing: Doing | null = null;
    private laptop = { on: false, t: -9 };
    private sign: Sign | null = null;
    private signT = 0;
    /** Until then its face says how it feels, and not what it's up to. */
    private felt = -9;
    private watches: { x: number; y: number; until: number } | null = null;

    constructor(who: Who) {
        this.el = h("div.body", this.canvas, this.grab);
        this.image = new ImageData(W, H);
        this.pixels = new Uint32Array(this.image.data.buffer);
        of.set(this.canvas, this);
        this.dress(who);
    }
    dress({ species, coat }: Who): void {
        // (one that an extension brings can have changed since)
        if (this.who.species === species && this.who.coat === coat && this.brought === kit.brought) return;
        this.brought = kit.brought;
        const cut = kit.tailor(species, coat), draw = cut.mascot.draw, [dx, dy] = cut.S.desk;
        this.who = { species, coat };
        this.accent = kit.accentOf(species, coat);
        this.mascot = { ...cut.mascot, draw: (f, x, y, pose, t) => {
            const info = draw(f, x, y, this.small ? { ...pose, noShadow: true } : pose, t), crack = CRACKS[this.cracked];
            if ((pose.view ?? "front") !== "front") return info;
            if (crack) C.glyphAt(f, info.xf, ...crack, false);
            const k = less.matches ? 1 : seg(t, this.laptop.t, this.laptop.t + SLIDE), up = this.laptop.on ? k : 1 - k;
            if (up > 0) drawLaptop(f, info.xf.ox + dx, y + dy + Math.round(Math.max(0, pose.dy ?? 0)), this.accent, up);
            return info;
        } };
        this.scaleTo(this.scale);
    }

    // ---------- where it is ----------
    /** Its feet at that point of `parent`: from its corner, or as CSS says it ("50%"). scale: of the page, for each of its own
     *  pixels; it's rounded to whole pixels of the screen, for its edges to stay sharp. */
    stand(parent: HTMLElement, x: number | string, y: number | string, scale = this.scale): void {
        if (scale !== this.scale) this.scaleTo(scale);
        this.moveTo(x, y);
        if (this.el.parentElement !== parent) { parent.append(this.el); seeing.observe(this.canvas); }
        this.draw();
    }
    moveTo(x: number | string, y: number | string): void {
        this.el.style.left = typeof x === "number" ? `${snap(x)}px` : x;
        this.el.style.top = typeof y === "number" ? `${snap(y)}px` : y;
    }
    leave(): void { seeing.unobserve(this.canvas); this.el.remove(); see(this, false); }
    get here(): boolean { return this.el.isConnected; }
    scaleTo(scale: number): void {
        const d = ratio(), k = this.k = this.small ? scale : Math.max(1, Math.round(scale * d)) / d, half = this.mascot.halfWidth + 1, top = this.mascot.top - 2;
        this.scale = scale;
        this.sized = d;
        Object.assign(this.canvas.style, { width: `${W * k}px`, height: `${H * k}px`, left: `${-GX * k}px`, top: `${-GY * k}px` });
        Object.assign(this.grab.style, { width: `${2 * half * k}px`, height: `${(3 - top) * k}px`, left: `${-half * k}px`, top: `${top * k}px` });
        if (this.here) this.draw();
    }
    /** The scale at which it's whole when that much is free above its feet, with whatever comes over its head. */
    fits(height: number, most = 4): number { const d = ratio(); return Math.max(1, Math.min(Math.round(most * d), Math.floor((height * d) / (16 + (this.mascot.float ?? 0) - this.mascot.top)))) / d; }
    /** On the page. */
    feet(): { x: number; y: number } { const r = this.el.getBoundingClientRect(); return { x: r.left, y: r.top }; }
    get tall(): number { return -this.mascot.top * this.k; }
    /** The same from the ground, for one that floats. */
    get high(): number { return ((this.mascot.float ?? 0) - this.mascot.top) * this.k; }
    /** From its top to right under its eyes. */
    get brow(): number { return (this.mascot.eyeY + 3 - this.mascot.top) * this.k; }
    get half(): number { return this.mascot.halfWidth * this.k; }
    /** Whether that point of the page is on it, or next to it by one of its pixels. */
    holds(x: number, y: number): boolean {
        const f = this.feet(), px = Math.floor((x - f.x) / this.k) + GX, py = Math.floor((y - f.y) / this.k) + GY;
        for (let j = py - 1; j <= py + 1; j++) for (let i = px - 1; i <= px + 1; i++) if (i >= 0 && j >= 0 && i < W && j < H && this.pixels[j * W + i]! >>> 24 > 100) return true;
        return false;
    }

    // ---------- what it does ----------
    /** What it's up to, for as long as that lasts: on its face, in its hands and over its head. */
    is(doing: Doing): void {
        const was = this.doing;
        if (was === doing) return;
        this.doing = doing;
        this.laptop = this.laptop.on === (doing === "working") ? this.laptop : { on: doing === "working", t: was ? now() : -9 };
        this.setSign(SIGN[doing] ?? null);
        if (was === "asleep" && doing !== "failed") this.play(doing === "attentive" ? null : "stretch");
        if (was && doing === "asleep") this.play("yawn");
        // (it doesn't fall asleep before your eyes because you open its page)
        // (it goes on for a moment with the face it has just said something with, unless it needs somebody)
        if (SIGN[doing] || doing === "asleep") this.felt = -9;
        this.settles(was ? now() : now() - 60);
        this.changed();
    }
    private settles(t: number): void { if (this.doing) this.acting.setExpression(MOODS[this.doing], Math.max(t, this.felt), { hold: this.doing === "thinking" }); }
    /** It said something, and feels like that about it. After a while its face is that of what it's up to again. */
    feels(mood: string, seconds = 10): void {
        const t = now();
        if (this.doing === "asleep") return;
        this.acting.setExpression(mood, t);
        this.felt = t + seconds;
        this.settles(t);
        this.changed();
    }
    /** How it feels: it relaxes after a while, unless it's one of those above. */
    mood(name: string, o?: { fresh?: boolean; hold?: boolean }): void { this.acting.setExpression(name, now(), o); this.changed(); }
    setSign(kind: Sign | null): void { if (this.sign === kind) return; this.sign = kind; this.signT = now(); this.changed(); }
    play(gesture: Gesture | null): void { if (gesture && this.here) this.acting.play(gesture, now()); }
    talk(seconds: number): void { this.acting.talk(now(), seconds); }
    boop(): void { this.acting.boop(now()); }
    /** The user pets it. Whoever sleeps or needs somebody keeps the face it has. */
    pet(): void { this.boop(); if (this.doing && !SIGN[this.doing]) this.feels("love", 2.5); }
    /** Its eyes on a point of the page, however far that is, and on nothing else in the meantime. */
    look(x: number, y: number, seconds = 1.6): void { this.watches = { x, y, until: now() + seconds }; }
    private eyes(t: number): void {
        if (this.watches && t > this.watches.until) { this.watches = null; this.acting.lookClear(); }
        // (what's near enough, when there's nothing better to look at: the pointer)
        const at = this.watches ?? (t - pointer.t < 0.3 ? pointer : null);
        if (!at) return;
        const f = this.feet(), dx = (at.x - f.x) / this.k, dy = (at.y - f.y) / this.k - this.mascot.eyeY, far = Math.hypot(dx, dy);
        if (this.watches || far < 90) this.acting.lookAt(...(far > 80 ? [(dx * 80) / far, (dy * 80) / far] as const : [dx, dy] as const), t);
    }

    // ---------- drawing it ----------
    draw(t = now()): void {
        // (another screen, or a zoom)
        if (this.sized !== ratio()) return this.scaleTo(this.scale);
        const still = less.matches || this.acting.calm;
        if (!still && !this.small) this.eyes(t);
        C.useMascot(this.mascot);
        frame.clear();
        const info = this.acting.render(frame, GX + (this.shaking && !still && Math.floor(t * FPS) % 2 ? 1 : 0), GY, t);
        if (info && this.sign && !this.speaking) drawSign(frame, this.sign, info, this.signSide, still ? 1 : t - this.signT);
        // (most of the time, nothing moved by a whole pixel)
        let i = 0;
        while (i < W * H && frame.data[i] === this.pixels[i]) i++;
        if (i === W * H) return;
        this.pixels.set(frame.data);
        this.on.putImageData(this.image, 0, 0);
    }
    /** With no clock to draw it, whatever changes is drawn right then. */
    private changed(): void { if (!clock && this.here) this.draw(); }
}

// ---------- who's seen, and when they're drawn ----------

const of = new WeakMap<Element, Body>(), seen = new Set<Body>(), before = new Set<(t: number) => void>();
// (one is asked at each drawing, and the other one tells: whoever is asked just before it would tell has nothing to tell any more)
const LESS = "(prefers-reduced-motion: reduce)", less = matchMedia(LESS), turns = matchMedia(LESS);
/** Whether the user asked their system for less motion. */
export const still = (): boolean => less.matches;
let clock: { stop(): void } | null = null;
// (at the instant they're drawn, whatever each has to do to be there)
function draw(t: number): void { for (const fn of before) fn(t); for (const b of seen) b.draw(t); }
function run(): void {
    const on = seen.size > 0 && !less.matches;
    if (on === !!clock) return;
    clock?.stop();
    clock = on ? C.ticker(FPS, draw, { hidden: false }) : null;
}
function see(b: Body, is: boolean): void { if (is) seen.add(b); else seen.delete(b); run(); }
const seeing = new IntersectionObserver((all) => { for (const e of all) { const b = of.get(e.target); if (b) see(b, e.isIntersecting && b.here); } });
turns.addEventListener("change", () => { run(); for (const b of seen) b.draw(); });
/** At each drawing, before it: whoever walks moves in step with its legs. It isn't called while nobody can be seen. */
export function onDrawing(fn: (t: number) => void): () => void { before.add(fn); return () => { before.delete(fn); }; }

const pointer = { x: 0, y: 0, t: -9 };
window.addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = now(); }, { passive: true });

/** Where the caret of a box is on the page, near enough for a pair of eyes. */
const pen = document.createElement("canvas").getContext("2d")!;
export function caretOf(box: HTMLTextAreaElement | HTMLInputElement): { x: number; y: number } {
    const r = box.getBoundingClientRect(), css = getComputedStyle(box), lines = box.value.slice(0, box.selectionStart ?? undefined).split("\n");
    pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const w = pen.measureText(lines.at(-1)!).width, wide = Math.max(40, r.width - 16), high = parseFloat(css.lineHeight) || 20;
    return { x: r.left + 8 + (w % wide), y: Math.min(r.bottom - 6, r.top + high * (lines.length - 1 + Math.floor(w / wide)) + high / 2) };
}
