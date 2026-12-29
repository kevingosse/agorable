// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Draw me one…", in a room's settings. A few words say what should be behind it, and what the user's assistants run on draws it.
// That takes a while, so it goes on when the settings are closed meanwhile; and what was drawn stays among the pictures to choose
// from for as long as the window is there. What's chosen is kept with the room (sheets.ts).

import { Body, caretOf, still } from "./bodies.ts";
import { fill, h, icon } from "./dom.ts";
import * as home from "./home.ts";
import { kit } from "./kit.ts";
import { know, within } from "./look.ts";
import { ask, rooms } from "./state.ts";
import { kept } from "../shared/scene.ts";
import type { Drawing } from "../shared/scene.ts";

/** What's drawn for a room. "" is for one that isn't there yet. */
interface Sketches {
    room: string;
    words: string;
    busy: boolean;
    /** Why it couldn't be. */
    wrong: string;
    /** What came of those words. */
    last: Drawing | null;
    /** What was drawn since the window is there: it stays at hand, whether the room has it or not. */
    tried: Drawing[];
}
const all = new Map<string, Sketches>(), ears = new Set<{ room: string; changed(): void }>();
const of = (room: string): Sketches => all.get(room) ?? all.set(room, { room, words: "", busy: false, wrong: "", last: null, tried: [] }).get(room)!;
/** False: nobody's looking. */
const tell = (room: string): boolean => { const there = [...ears].filter((e) => e.room === room); for (const e of there) e.changed(); return there.length > 0; };

/** The last ones, and the one that's chosen. */
export const tried = (room: string, chosen: string): Drawing[] => kept(of(room).tried, chosen);
export const busy = (room: string): boolean => of(room).busy;
/** changed: something was drawn for that room, or is being drawn. */
export function follow(room: string, changed: () => void): () => void { const e = { room, changed }; ears.add(e); return () => { ears.delete(e); }; }
/** It's there now: what was drawn for it is its own. */
export function made(room: string): void { const s = all.get(""); if (s) { all.delete(""); s.room = room; all.set(room, s); } }

async function draw(s: Sketches, words: string, was: Drawing | null): Promise<void> {
    Object.assign(s, { words, busy: true, wrong: "", last: null });
    tell(s.room);
    try {
        const d = s.last = await ask.draw(words, was);
        s.tried = [...s.tried.filter((x) => x.id !== d.id), d];
    } catch (err) { s.wrong = err instanceof Error ? err.message : String(err); }
    s.busy = false;
    const r = rooms.get(s.room);
    if (tell(s.room) || (s.room && !r)) return;
    home.toast(s.last ? `“${s.last.name}” is drawn. It's among the pictures ${r ? `of ${r.name}, in its settings` : "for a new room"}.` : `What you wanted ${r ? `behind ${r.name}` : "for a new room"} couldn't be drawn. ${s.wrong}`);
}

const IDEAS = ["A library with a fireplace", "A beach at sunset", "The far side of the moon", "Kyoto, with cherry blossoms"];
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Where it's drawn. An egg does it, and stands there once it's done: that's how big an assistant is in it. */
export class Easel {
    readonly el: HTMLElement;
    readonly foot: (HTMLElement | null)[];
    readonly box: HTMLInputElement;
    private s: Sketches;
    private color: string;
    private was: Drawing | null;
    private stage = h("div.easel");
    private hint = h("p.easel-hint");
    private state = h("span.dim.easel-state", { role: "status" });
    private egg = new Body({ species: "egg", coat: "cream" });
    private go: HTMLButtonElement;
    private use: HTMLButtonElement;
    private ideas: HTMLElement;
    private shown: Drawing | null = null;
    private scene: HTMLElement | null = null;
    private size = "";
    private sized = new ResizeObserver(() => { if (this.size !== [this.stage.clientWidth, this.stage.clientHeight].join()) this.place(); });
    private off: () => void;

    /** was: what's behind the room now, if it was drawn: "the same by night" is about that one. */
    constructor(room: string, color: string, was: Drawing | null, back: () => void, use: (d: Drawing) => void) {
        const s = this.s = of(room);
        this.color = color;
        this.was = was;
        // (a new sheet of paper, unless something is being drawn, or couldn't be)
        if (!s.busy && !s.wrong) Object.assign(s, { words: "", last: null });
        this.box = h("input", { type: "text", maxlength: "300", spellcheck: "false", "aria-label": "What should it look like?", placeholder: "A greenhouse at night, with rain", value: s.words,
            oninput: () => { this.label(); const at = caretOf(this.box); this.egg.look(at.x, at.y); }, onkeydown: (e: KeyboardEvent) => { if (e.key !== "Enter" || e.isComposing) return; e.preventDefault(); this.start(); } }) as HTMLInputElement;
        this.go = h("button.btn", { type: "button", onclick: () => this.start() }, "Draw it") as HTMLButtonElement;
        this.use = h("button.btn.main", { type: "button", onclick: () => { if (this.shown) use(this.shown); } }, "Use it") as HTMLButtonElement;
        this.ideas = h("div.chips", IDEAS.map((x) => h("button.chip", { type: "button", onclick: () => { this.box.value = x; this.start(); } }, x)));
        this.stage.append(this.hint);
        this.el = h("div.atelier", this.stage, h("div.atelier-line", this.box, this.go), this.ideas);
        this.foot = [this.state, h("button.btn", { type: "button", onclick: back }, "Back"), this.use];
        this.off = follow(room, () => this.refresh());
        this.sized.observe(this.stage);
        this.refresh();
    }
    dispose(): void { this.off(); this.sized.disconnect(); this.egg.leave(); this.shown = null; }

    private start(): void {
        const words = this.box.value.trim(), { s } = this;
        if (!words || s.busy) return;
        this.box.focus({ preventScroll: true });
        // (an idea that's picked is another place: the one that's there has nothing to do with it)
        void draw(s, words, IDEAS.includes(words) && this.shown?.words !== words ? null : this.shown ?? this.was);
    }
    private label(): void {
        const { s } = this;
        this.go.disabled = s.busy || !this.box.value.trim();
        this.go.textContent = s.last || s.wrong || this.shown ? "Draw it again" : "Draw it";
        // (what's on the easel can be had while another one is drawn)
        this.use.disabled = !this.shown;
        for (const b of this.ideas.children) (b as HTMLButtonElement).disabled = s.busy;
    }
    private refresh(): void {
        const { s, egg } = this;
        this.hint.textContent = s.busy ? `“${s.words}”` : "Where is it, what time, what's the weather like?";
        egg.is(s.busy ? "working" : s.wrong ? "failed" : this.shown || s.last ? "idle" : "attentive");
        fill(this.state, s.busy ? [h("i.dots3"), "Drawing it. That takes about half a minute."] : s.wrong ? [icon("warn", 14), h("span", s.wrong)] : s.last ? `“${s.last.name}”. Not quite? Change the words, or have it drawn again.` : null);
        this.state.classList.toggle("wrong", !!s.wrong && !s.busy);
        if (s.last && s.last !== this.shown) void this.unveil(s.last);
        this.label();
    }

    // ---------- the picture ----------
    // (with nothing drawn yet, that's only for where the egg stands)
    private build(d: Drawing | null) { this.size = [this.stage.clientWidth, this.stage.clientHeight].join(); return within(this.stage, d ? know(d) : "square", this.color); }
    private place(): void {
        if (!this.stage.clientWidth) return;
        const S = this.build(this.shown);
        this.hint.hidden = !!this.shown;
        this.scene?.remove();
        this.scene = this.shown ? S.el : null;
        if (this.scene) this.stage.prepend(this.scene);
        this.egg.stand(this.stage, "50%", S.foot * S.k, S.k);
    }
    /** It gets sharper, until it's there. */
    private async unveil(d: Drawing): Promise<void> {
        this.shown = d;
        if (!this.stage.clientWidth) return;
        if (!still()) {
            const S = this.build(d), all = kit.scenes.flat(S), show = h("canvas", { width: S.W, height: S.H, style: { width: `${S.W * S.k}px`, height: `${S.H * S.k}px` } }) as HTMLCanvasElement, small = h("canvas") as HTMLCanvasElement, on = show.getContext("2d")!, by = small.getContext("2d")!;
            for (const n of [28, 14, 7, 3]) {
                small.width = Math.ceil(S.W / n);
                small.height = Math.ceil(S.H / n);
                by.imageSmoothingQuality = "high";
                by.drawImage(all, 0, 0, small.width, small.height);
                on.imageSmoothingEnabled = false;
                on.drawImage(small, 0, 0, small.width * n, small.height * n);
                if (n === 28) { this.hint.hidden = true; this.scene?.remove(); this.stage.prepend(this.scene = show); }
                await wait(260);
                if (this.shown !== d || !show.isConnected) return;
            }
        }
        this.place();
        this.egg.play("cheer");
    }
}
