// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody says, over its head: a cream box in a frame of the mascots' own pixels. The words are typed out while its mouth
// moves; then come the buttons, if it asks something. Like bodies.ts, it knows nothing of the window it's in.

import "./css/bubbles.css";
import { now, still } from "./bodies.ts";
import type { Body } from "./bodies.ts";
import { h } from "./dom.ts";

const SPEED = 62;   // characters a second
const TAIL = ["icccci.", ".iccci.", "..icci.", "...ici.", "....ii."];
/** What's left free between two of them, and at the edges. */
const GAP = 9, EDGE = 10;

export interface Offer { label: string; main?: boolean; title?: string; act(): void }
export interface Box { x: number; y: number; w: number; h: number }
export interface Said {
    /** What it's in, and never gets out of. */
    host: HTMLElement;
    words: HTMLElement;
    offers?: Offer[];
    /** How long it stays, once all of it is said. Without that, until somebody closes it. */
    seconds?: number;
    /** All of it at once. */
    quick?: boolean;
    /** Of the page, for each of the pixels of its frame. */
    px?: number;
    /** How far up it may go in its host. */
    ceiling?(): number;
    /** Those who'd rather not be hidden by it. */
    others?(): Body[];
    closed?(): void;
}

const clamp = (v: number, from: number, to: number): number => Math.max(from, Math.min(v, to));
function tail(px: number): HTMLElement {
    const c = h("canvas.tail", { width: 7, height: 5, style: { width: `${7 * px}px`, height: `${5 * px}px` } }) as HTMLCanvasElement, on = c.getContext("2d")!;
    TAIL.forEach((row, y) => [...row].forEach((v, x) => { if (v !== ".") { on.fillStyle = v === "i" ? "#2B2233" : "#FFF5E2"; on.fillRect(x, y, 1, 1); } }));
    return c;
}

export class Bubble {
    readonly el: HTMLElement;
    readonly body: Body;
    readonly born = now();
    /** It waits for an answer. */
    readonly asks: boolean;
    /** How many characters there are to say. */
    readonly long: number;
    closed = false;
    private o: Said;
    private px: number;
    private tail: HTMLElement;
    private parts: { node: Text; rest: HTMLElement; text: string }[] = [];
    private held = false;
    private until: number;
    private timer = 0;
    /** Where it is, of the ways there are to be near its head. */
    private way = -1;

    constructor(body: Body, o: Said) {
        const { host, words, offers = [], seconds, quick = false, px = 2 } = o;
        this.body = body;
        this.o = o;
        this.px = px;
        this.asks = offers.length > 0;
        this.el = h("div.bubble", { style: { "--px": `${px}px` }, role: offers.length ? "group" : "status" },
            h("div.bubble-box", h("div.bubble-text", words), offers.length ? h("div.bubble-buttons", offers.map((b) => h("button", { type: "button", class: b.main ? "main" : "", title: b.title, onclick: (e: Event) => { e.stopPropagation(); b.act(); } }, b.label))) : null),
            this.tail = tail(px));
        this.el.addEventListener("pointerenter", () => { this.held = true; });
        this.el.addEventListener("pointerleave", () => { this.held = false; this.stay(2.5); });
        // (those that aren't said yet keep their place, so that it's as big from the start as it's going to be)
        const texts: Text[] = [];
        for (const walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT); walk.nextNode();) texts.push(walk.currentNode as Text);
        this.long = texts.reduce((n, t) => n + t.data.length, 0);
        const all = quick || still();
        if (!all) this.parts = texts.map((node) => { const text = node.data, rest = h("span.unsaid", text); node.data = ""; node.after(rest); return { node, rest, text }; });
        // (with less motion it's all there from the start, and there's as much time to read it)
        this.until = seconds === undefined ? Infinity : now() + (quick ? 0 : this.long / SPEED) + seconds;
        host.append(this.el);
        body.speaking = true;
        if (all) this.el.classList.add("typed"); else { body.talk(this.long / SPEED); this.type(); }
        this.wait();
    }

    /** At least that long from now. */
    private stay(seconds: number): void { if (this.until < Infinity) { this.until = Math.max(this.until, now() + seconds); this.wait(); } }
    private wait(): void {
        clearTimeout(this.timer);
        if (this.until < Infinity && !this.closed) this.timer = window.setTimeout(() => { if (this.held || now() < this.until) this.stay(0.3); else this.close(); }, Math.max(0, this.until - now()) * 1000 + 20);
    }
    private type = (): void => {
        if (this.closed) return;
        let left = Math.floor((now() - this.born) * SPEED);
        const over = left >= this.long;
        for (const p of this.parts) {
            const k = over ? p.text.length : clamp(left, 0, p.text.length);
            if (p.node.data.length !== k) { p.node.data = p.text.slice(0, k); p.rest.textContent = p.text.slice(k); }
            if (over) p.rest.remove();
            left -= p.text.length;
        }
        if (over) { this.parts = []; this.el.classList.add("typed"); } else requestAnimationFrame(this.type);
    };

    /** Over its head or, when there's no room there, beside it: where it hides the least of the others, never past the ceiling and
     *  never over one of those that are placed already. Null when there's no such place, and then it can't be seen. */
    place(taken: Box[] = []): Box | null {
        const { body: b, px } = this, host = this.o.host.getBoundingClientRect(), f = b.feet(), x = f.x - host.left, y = f.y - host.top;
        const w = this.el.offsetWidth, tall = this.el.offsetHeight, head = y - b.tall - 4 * px - 6, top = this.o.ceiling?.() ?? EDGE;
        const others = (this.o.others?.() ?? []).filter((o) => o !== b && o.here).map((o) => { const at = o.feet(); return { x: at.x - host.left - o.half, y: at.y - host.top - o.tall, w: 2 * o.half, h: o.tall }; });
        const over = (a: Box, c: Box, gap = 0): number => Math.max(0, Math.min(a.x + a.w, c.x + c.w + gap) - Math.max(a.x, c.x - gap)) * Math.max(0, Math.min(a.y + a.h, c.y + c.h + gap) - Math.max(a.y, c.y - gap));
        const free = (v: number): number => clamp(v, EDGE, Math.max(EDGE, host.width - w - EDGE));
        const ways: (() => { box: Box; side: "up" | "left" | "right"; lifted: boolean })[] = [
            // (how far to the left of its head it begins, in bubbles)
            ...[0.42, 0.7, 0.2, 0.86, 0.13].map((k) => () => {
                const box = { x: free(x - w * k), y: head - tall, w, h: tall };
                let lifted = false;
                for (let n = 0; n < 12; n++) { const on = taken.find((r) => over(box, r, GAP - 1)); if (!on) break; box.y = on.y - tall - GAP; lifted = true; }
                return { box, side: "up" as const, lifted };
            }),
            ...(["right", "left"] as const).map((side) => () => ({ box: { x: side === "right" ? x + b.half + 6 * px : x - b.half - 6 * px - w, y: clamp(y - b.tall * 0.8 - tall / 2, top, Math.max(top, host.height - tall - EDGE)), w, h: tall }, side, lifted: false })),
        ];
        let best: { box: Box; side: string; lifted: boolean } | null = null, least = Infinity, way = -1;
        ways.forEach((make, i) => {
            const at = make(), { box } = at;
            if (box.y < top || box.x < EDGE - 1 || box.x + w > host.width - EDGE + 1 || taken.some((r) => over(box, r, GAP - 2))) return;
            // (it doesn't jump from one to the other for a few pixels)
            const costs = others.reduce((n, o) => n + over(box, o), 0) + (at.side === "up" ? 0 : 1600) + (at.lifted ? 500 : 0) + i * 40 - (i === this.way ? 600 : 0);
            if (costs < least) { least = costs; best = at; way = i; }
        });
        const at = best as { box: Box; side: string; lifted: boolean } | null;
        this.way = way;
        this.el.classList.toggle("nowhere", !at);
        if (!at) return null;
        Object.assign(this.el.style, { left: `${Math.round(at.box.x)}px`, top: `${Math.round(at.box.y)}px` });
        this.el.dataset.side = at.side;
        this.el.classList.toggle("lifted", at.lifted);
        const end = clamp(x - at.box.x - 3.5 * px, 4 * px, w - 11 * px);
        this.tail.style.left = at.side === "up" ? `${Math.round(end)}px` : "";
        this.tail.classList.toggle("flip", at.side === "up" && end > w * 0.5);
        return at.box;
    }

    close(atOnce = false): void {
        if (this.closed) return;
        this.closed = true;
        clearTimeout(this.timer);
        this.body.speaking = false;
        if (atOnce) this.el.remove(); else { this.el.classList.add("closing"); setTimeout(() => this.el.remove(), 140); }
        this.o.closed?.();
    }
}
