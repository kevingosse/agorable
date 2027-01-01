// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Choices that are seen instead of read: each is a small scene with the user's own assistants in it. It holds still and says what it's
// about by that alone; with the mouse on it, or the keyboard, it's played.

import { Body, still } from "./bodies.ts";
import type { Doing, Who } from "./bodies.ts";
import { arrows, h, icon } from "./dom.ts";
import type { Icon } from "./dom.ts";
import { face, owl, stamp } from "./look.ts";
import { awake, people, rooms } from "./state.ts";
import type { Permissions, Settings } from "../shared/types.ts";

/** A piece of a page that follows what's set. starts: where one goes on in there. */
export interface Part { el: HTMLElement; update(): void; starts?: HTMLElement; dispose?(): void }

// How far down the ground is, in px, on the 240 by 132 that a scene is drawn on.
const GROUND = 118;

interface Play {
    /** As it is when nothing moves: what it shows has to be clear from that. */
    rests(): void;
    /** What happens, and when: in ms from the beginning. The first one puts everything where it begins. */
    beats?: [number, () => void][];
    /** How long it takes until it begins again. */
    lasts?: number;
}
class Scene {
    private set = h("div.mini-set");
    readonly el = h("div.mini", { "aria-hidden": "true" }, this.set);
    private bodies: Body[] = [];
    private timers: ReturnType<typeof setTimeout>[] = [];
    private play: Play;
    private on = false;

    constructor(make: (s: Scene) => Play) { this.play = make(this); this.holds(); }
    add<T extends HTMLElement>(el: T, to: HTMLElement = this.set): T { to.append(el); return el; }
    /** Somebody, with their feet there. */
    body(who: Who, x: number, y: number, scale: number, doing: Doing = "idle", to: HTMLElement = this.set): Body {
        const b = new Body(who);
        b.is(doing);
        b.stand(to, x, y, scale);
        this.bodies.push(b);
        return b;
    }
    private holds(): void {
        const draw = (): void => { for (const b of this.bodies) b.draw(); };
        for (const b of this.bodies) b.acting.calm = true;
        this.el.classList.add("holds");
        this.play.rests();
        draw();
        // (whoever was at work needs a moment to put their things away)
        this.goes([setTimeout(draw, 900)]);
    }
    private goes(next: ReturnType<typeof setTimeout>[]): void { for (const t of this.timers) clearTimeout(t); this.timers = next; }
    private round(): void {
        const { beats = [], lasts = 4000 } = this.play;
        this.goes([...beats.map(([at, does]) => setTimeout(does, at)), setTimeout(() => this.round(), lasts)]);
    }
    plays(is: boolean): void {
        if (is === this.on || (is && still())) return;
        this.on = is;
        if (!is) return this.holds();
        for (const b of this.bodies) b.acting.calm = false;
        // (what it begins with is there at once)
        this.play.beats?.[0]?.[1]();
        void this.el.offsetTop;
        this.el.classList.remove("holds");
        this.round();
    }
    dispose(): void { this.goes([]); for (const b of this.bodies) b.leave(); }
}
type Drawn = (s: Scene) => Play;

/** One of a few, each with its scene. */
export function pictured<T>(title: string, options: { is: T; name: string; about?: string; cls?: string; scene: Drawn }[], now: () => T, change: (to: T) => void): Part {
    const all = options.map((o) => {
        const scene = new Scene(o.scene), el = h("button.pic", { type: "button", role: "radio", class: o.cls ?? "", data: { is: String(o.is) }, onclick: () => { if (now() !== o.is) change(o.is); } }, scene.el, h("span.pic-says", h("b", o.name), o.about ? h("small", o.about) : null));
        plays(el, scene);
        return { o, scene, el };
    });
    const row = h("div.pics", { role: "radiogroup", "aria-label": title, class: all.length > 3 ? "four" : "", onkeydown: arrows }, all.map((x) => x.el));
    const update = (): void => { const at = now(); for (const { o, el } of all) { el.setAttribute("aria-checked", String(o.is === at)); el.tabIndex = o.is === at ? 0 : -1; } };
    update();
    return { el: h("section.set-part", { data: { part: title } }, h("h3", title), row), update, dispose: () => { for (const x of all) x.scene.dispose(); } };
}
/** One scene, with what's to be set next to it. */
export function shown(title: string, drawn: Drawn, about: (() => string) | null, end: () => HTMLElement): Part {
    const scene = new Scene(drawn), at = h("span.pic-end"), says = about ? h("small") : null, el = h("div.pic.wide", { data: { part: title } }, scene.el, h("span.pic-says", h("b", title), says), at);
    const update = (): void => { const was = at.contains(document.activeElement); if (says) says.textContent = about!(); at.replaceChildren(end()); if (was) at.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }); };
    plays(el, scene);
    update();
    return { el: h("section.set-part", el), update, dispose: () => scene.dispose() };
}
function plays(el: HTMLElement, scene: Scene): void {
    let over = false, has = false;
    const go = (): void => scene.plays(over || has);
    el.addEventListener("pointerenter", () => { over = true; go(); });
    el.addEventListener("pointerleave", () => { over = false; go(); });
    el.addEventListener("focusin", () => { has = el.matches(":focus-visible, :has(:focus-visible)"); go(); });
    el.addEventListener("focusout", () => { has = false; go(); });
}

// ---------- who's in them ----------

/** The user's own, those who are awake first; and others, when there aren't enough. */
function cast(): [Who, Who, Who] {
    const own = [...people.values()].sort((a, b) => Number(awake(b)) - Number(awake(a)) || Number(b.pinned) - Number(a.pinned)), all: Who[] = [];
    for (const w of [...own, { species: "mochi", coat: "ginger" }, { species: "boo", coat: "mint" }, { species: "inky", coat: "royal" }]) if (!all.some((x) => x.species === w.species && x.coat === w.coat)) all.push({ species: w.species, coat: w.coat });
    return all.slice(0, 3) as [Who, Who, Who];
}

// ---------- what they're made of ----------

const at = (x: number, y: number, w?: number, hh?: number): { style: Record<string, string> } => ({ style: { left: `${x}px`, top: `${y}px`, ...(w ? { width: `${w}px` } : {}), ...(hh ? { height: `${hh}px` } : {}) } });
const words = (...long: number[]): HTMLElement[] => long.map((n) => h("i.s-words", { style: { width: `${n}%` } }));
const pane = (x: number, y: number, w: number, hh: number, ...inside: HTMLElement[]): HTMLElement => h("i.s-win", at(x, y, w, hh), h("i.s-top", h("i"), h("i.s-x")), h("i.s-in", inside));
/** The screen, with what's along its foot. */
const screen = (s: Scene): HTMLElement => { const el = s.add(h("i.s-screen")); s.add(h("i.s-foot", h("i"), h("i"), h("i"), h("i.s-clock"))); return el; };
const mark = (name: Icon, cls: string, size = 11): HTMLElement => { const el = h(`i.s-mark.${cls}`, icon(name, size)); el.firstElementChild!.classList.add("fat"); return el; };
/** Something that says itself at the corner of the screen. */
const note = (from: HTMLElement, y: number): HTMLElement => h("i.s-note", { style: { top: `${y}px` } }, from, h("i.s-in", words(80, 55)));
const on = (el: HTMLElement, cls: string, is = true): void => { el.classList.toggle(cls, is); };

// ---------- the scenes ----------

/** Agorable by day, by night, or as the system has it. */
export function looks(look: Settings["look"]): Drawn {
    return (s) => {
        const [who] = cast(), world = (is: "light" | "dark"): HTMLElement => s.add(h("i.s-world", { data: { look: is } }, h("i.s-sky", h(`i.s-${is === "light" ? "sun" : "moon"}`)), h("i.s-win", at(38, 20, 164, 98), h("i.s-side", h("i"), h("i"), h("i")), h("i.s-in", words(70, 46)), h("i.s-box"))));
        const day = look === "dark" ? null : world("light"), night = look === "light" ? null : world("dark"), b = s.body(who, 142, 97, 1, look === "dark" ? "asleep" : "idle");
        if (!day || !night) return { rests: () => {}, beats: look === "light" ? [[0, () => {}], [300, () => b.play("wave")]] : [[0, () => {}]], lasts: 3600 };
        const cut = (at: number): void => night.style.setProperty("--cut", `${at}%`);
        return { rests: () => { cut(50); b.is("idle"); }, beats: [[0, () => cut(50)], [200, () => { cut(100); b.is("idle"); }], [2200, () => { cut(0); b.is("asleep"); }]], lasts: 4400 };
    };
}
/** The window is closed, and whoever was at work goes on, or doesn't. */
export function closes(stays: boolean): Drawn {
    return (s) => {
        screen(s);
        const [who] = cast(), win = s.add(pane(26, 14, 118, 78, ...words(70, 85, 50, 76))), hand = s.add(h("i.s-hand")), b = s.body(who, 184, GROUND, 2, "working");
        const put = (x: number, y: number): void => { hand.style.transform = `translate(${x}px, ${y}px)`; }, over = (is: boolean): void => on(win, "gone", is);
        return {
            rests: () => { over(true); put(137, 20); b.is(stays ? "working" : "asleep"); },
            beats: [[0, () => { over(false); put(96, 66); b.is("working"); }], [700, () => put(137, 20)], [1500, () => over(true)], [1900, () => b.is(stays ? "working" : "asleep")]], lasts: 4600,
        };
    };
}
/** Two keys, and there's somebody to ask, over whatever else is there. keys: what's on them. */
export function asks(keys: string[]): Drawn {
    return (s) => {
        screen(s);
        const [who] = cast();
        s.add(pane(14, 10, 212, 84, ...words(64, 82, 40, 76, 58)));
        const box = s.add(h("i.s-ask", at(62, 66, 116, 24), h("i.s-words"))), b = s.body(who, 88, 67, 1, "attentive"), caps = s.add(h("i.s-keys", keys.map((k) => h("i", k))));
        const there = (is: boolean): void => { on(box, "gone", !is); b.el.hidden = !is; }, press = (is: boolean): void => on(caps, "down", is);
        return { rests: () => { there(true); on(box, "said"); press(false); }, beats: [[0, () => { there(false); on(box, "said", false); press(false); }], [600, () => press(true)], [850, () => { press(false); there(true); }], [1300, () => on(box, "said")]], lasts: 3800 };
    };
}
/** Somebody on the desktop, that large. */
export function sizes(size: number): Drawn {
    return (s) => {
        screen(s);
        const [who] = cast();
        s.add(pane(20, 16, 120, 76, ...words(70, 85, 50, 76)));
        const b = s.body(who, 172, GROUND, size - 1);
        return { rests: () => {}, beats: [[0, () => {}], [250, () => b.play("wave")]], lasts: 3800 };
    };
}
/** Where whoever one writes to is meanwhile. */
export function stands(perch: Settings["perch"]): Drawn {
    return (s) => {
        const [who] = cast(), chat = s.add(h("i.s-chat", h("i.s-you"), h("i.s-in", words(62, 44)))), behind = s.add(h("i.s-behind"));
        s.add(h("i.s-write", h("i.s-words"), mark("up", "send", 9)));
        on(chat, "aside", perch !== "off");
        if (perch === "off") return { rests: () => {} };
        const b = s.body(who, 62, 0, 2, perch === "up" ? "working" : "idle", behind), down = perch === "peeks" ? b.high - b.brow : 1;
        b.moveTo(62, 92 + down);
        b.speaking = true;
        return { rests: () => { b.is(perch === "up" ? "working" : "idle"); }, ...(perch === "up" ? { beats: [[0, () => b.is("working")], [1700, () => { b.is("idle"); b.talk(1); }], [2700, () => b.play("wave")]], lasts: 4600 } as const : { beats: [[0, () => {}]], lasts: 4000 }) } as Play;
    };
}
/** Somebody on their own, and others in a room: which of them is heard. */
export function tells(what: Settings["tell"]): Drawn {
    return (s) => {
        screen(s);
        const all = cast(), own = [...rooms.values()][0], look = [own?.scene ?? "quay", own?.color ?? "#4E73D2"] as const;
        s.add(h("i.s-room", stamp(...look, 84)));
        const alone = s.body(all[0], 26, GROUND, 1), there = [all[1], all[2]].map((w, i) => s.body(w, 72 + i * 37, GROUND - 4, 1));
        const notes = what === "nothing" ? [] : [face(all[0], 15), ...(what === "all" ? [stamp(...look, 15)] : [])].map((from, i) => s.add(note(from, 82 - i * 32)));
        if (!notes.length) s.add(h("i.s-hush", icon("bell", 22)));
        const comes = (i: number, is = true): void => { if (notes[i]) on(notes[i], "gone", !is); };
        there[1]!.acting.face(-1, 0);
        return {
            rests: () => { comes(0); comes(1); },
            beats: [[0, () => { comes(0, false); comes(1, false); }], [400, () => alone.talk(1)], [1000, () => comes(0)], [1700, () => there[0]!.talk(0.8)], [2300, () => there[1]!.talk(0.8)], [2700, () => comes(1)]], lasts: 5000,
        };
    };
}
/** Who says it: the system, in its corner, or whoever it's from, in person. */
export function brings(visits: boolean): Drawn {
    return (s) => {
        const ground = screen(s), [who] = cast();
        s.add(pane(20, 14, 128, 78, ...words(70, 85, 50, 76)));
        if (!visits) { const n = s.add(note(owl(), 82)); return { rests: () => on(n, "gone", false), beats: [[0, () => on(n, "gone")], [600, () => on(n, "gone", false)], [3000, () => on(n, "gone")]], lasts: 3800 }; }
        const hole = s.add(h("i.s-behind.low")), lift = s.add(h("i.s-lift"), hole), b = s.body(who, 190, GROUND, 2, "idle", lift), says = s.add(h("i.s-says", h("i.s-in", words(84, 58))));
        b.speaking = true;
        ground.after(hole);
        const up = (is: boolean): void => on(lift, "gone", !is), speaks = (is: boolean): void => on(says, "gone", !is);
        return { rests: () => { up(true); speaks(true); }, beats: [[0, () => { up(false); speaks(false); }], [500, () => up(true)], [1000, () => { speaks(true); b.talk(1.2); }], [3300, () => speaks(false)], [3600, () => up(false)]], lasts: 4400 };
    };
}
/** A chat is an egg, and somebody comes out of it. */
export const hatches: Drawn = (s) => {
    const [who] = cast(), egg = s.body({ species: "egg", coat: "cream" }, 72, GROUND - 6, 2), b = s.body(who, 166, GROUND - 6, 2);
    s.add(mark("right", "then", 15));
    const open = (n: number): void => { egg.cracked = n; }, there = (is: boolean): void => { b.el.hidden = !is; };
    return { rests: () => { open(2); there(true); }, beats: [[0, () => { open(0); there(false); }], [700, () => { open(1); egg.play("bounce"); }], [1300, () => { open(2); egg.play("bounce"); }], [1900, () => open(3)], [2300, () => { there(true); b.play("cheer"); }]], lasts: 5000 };
};
/** What gets done without a question, what's asked first, and what isn't done at all: a file, a command, and something risky. */
export function checks(level: Permissions): Drawn {
    const ok = "ok", ask = "ask", no = "no", each = { auto: [ok, ok, no], edits: [ok, ask, ask], ask: [ask, ask, ask], never: [ok, ok, ok] }[level];
    return (s) => {
        const [who] = cast(), b = s.body(who, 76, GROUND - 4, 2, "working"), marks = (["pencil", "prompt", "bolt"] as Icon[]).map((what, i) => s.add(h("i.s-deed", { class: i === 2 ? "risky" : "", style: { top: `${15 + i * 35}px` } }, icon(what, 15), each[i] === ask ? h("i.s-mark.ask", "?") : mark(each[i] === ok ? "check" : "close", each[i]!))));
        const upTo = (n: number): void => marks.forEach((m, i) => on(m, "gone", i >= n));
        return {
            rests: () => { upTo(3); b.is(level === "ask" ? "asking" : "working"); },
            beats: [[0, () => { upTo(0); b.is("working"); }], ...each.map((is, i): [number, () => void] => [500 + i * 1000, () => { upTo(i + 1); b.is(is === ask ? "asking" : "working"); }])], lasts: 4600,
        };
    };
}
