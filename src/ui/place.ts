// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A room as a place: what's behind it, those who are in it, who stand in the middle and speak in bubbles, and the chat above them,
// up in the sky, which repeats what they say. The chat and the box to type in are talk.ts's: they're the room's, whichever way
// it's shown.
//
// Those who are asleep sleep where they'd stand. The others look at whoever speaks, and at what you type. They walk in when they
// join, and out when they leave. Somebody who's out on the desktop isn't here: there's only one of each, and its words are still in
// the chat.

import "./css/place.css";
import { may } from "./asks.ts";
import { Body, caretOf, onDrawing, still } from "./bodies.ts";
import { Bubble } from "./bubbles.ts";
import type { Box, Offer } from "./bubbles.ts";
import { h, md, menu, plain } from "./dom.ts";
import type { Scene } from "./kit.ts";
import { scenery } from "./look.ts";
import { lifts } from "./drag.ts";
import { agora, awake, members, on, out, people, roomAt } from "./state.ts";
import type { Person } from "./state.ts";
import { there } from "./there.ts";
import { afterwards } from "../shared/md.ts";
import { AGORA } from "../shared/types.ts";
import type { Line, RoomInfo } from "../shared/types.ts";

/** What it needs of the conversation that it's in. */
export interface Around {
    el: HTMLElement;
    /** The chat, that hangs above the place; and what's under it, with the box to type in. */
    log: HTMLElement;
    foot: HTMLElement;
    text: HTMLTextAreaElement;
    /** To the last thing that was said, or to that one. */
    bottom(): void;
    reach(l: Line): void;
    /** It's in the light of the place: at night it's dark, whatever the rest of the window looks like. */
    light(night: boolean): void;
    /** Who has a question over its head isn't the same any more. */
    asked(): void;
    /** What you write is for that one. */
    to(who: string): void;
}

/** Somebody there. x and y: where it stands, in the pixels of the place. at: where it is while it goes there, and how fast. */
interface Folk { body: Body; x: number; y: number; at: { x: number; y: number; pace: number } | null; bubble: Bubble | null; asks: string | null }

/** Of those pixels, at each drawing; and in how many of those it gets there at the latest, however far that is. */
const PACE = 2.8, SOON = 40;
/** The room that each of them needs, for what it holds up and what's over its head too: there's more of that on its right. */
const LEFT = 26, RIGHT = 36, NEAR = 36, FAR = 110;
/** Who stands how far back, when they're all in one row. */
const DEPTH = [0, 9, 3, 12, 6, 1, 10, 4];
/** Under their feet; under the edge of the window, for when the box grows and they go up; and the least there is of the chat. */
const UNDER = 24, MORE = 170, SKY = 90;
/** Of a message, over a head: the rest is in the chat. */
const LONG = 150;

const clamp = (v: number, from: number, to: number): number => Math.max(from, Math.min(v, to));
const from = (x: number, y: number, tx: number, ty: number): NonNullable<Folk["at"]> => ({ x, y, pace: Math.max(PACE, Math.hypot(tx - x, ty - y) / SOON) });
const present = (r: RoomInfo): Person[] => members(r).filter((p) => !(p.id in out));
const shorten = (s: string, long: number): string => (s.length > long ? `${s.slice(0, long).replace(/\s+\S*$/, "")}…` : s);

/** How big they're drawn, and in how many rows they stand, for all of them to fit. */
function plan(w: number, foot: number, n: number): { scale: number; rows: number } {
    const d = window.devicePixelRatio || 1, per = (scale: number): number => Math.max(1, Math.floor((w / (Math.round(scale * d) / d) - LEFT - RIGHT) / NEAR) + 1);
    const ways: [number, number][] = foot < 380 ? [[2, 1], [2, 2]] : [[3, 1], [3, 2], [2, 2], [2, 3]];
    const [scale, rows] = ways.find(([s, r]) => n <= per(s) * r) ?? ways.at(-1)!;
    return { scale, rows };
}

export class Place {
    readonly el: HTMLElement;
    /** The lower edge of the chat, to pull down for more of it. */
    readonly edge: HTMLElement;
    /** The room's, as a conversation. */
    private id: string;
    private around: Around;
    private floats = h("div.place-floats");
    private scene: Scene | null = null;
    private folk = new Map<string, Folk>();
    private leaving: Folk[] = [];
    private rows = 1;
    /** What it was drawn for: how big it is, how far down one can stand, and what the screen is like. */
    private drawn = { w: 0, h: 0, foot: 0, ratio: 0, is: "" };
    private mine: HTMLElement | null = null;
    private tag: { who: string; el: HTMLElement } | null = null;
    /** Whose question is over its head, for all to see. */
    private asking = new Set<string>();
    private offs: (() => void)[];
    private over = false;

    constructor(id: string, around: Around) {
        this.id = id;
        this.around = around;
        this.el = h("div.place", { role: "group", "aria-label": "Who's here" }, this.floats);
        this.edge = h("div.sky-edge", { role: "separator", tabindex: "0", title: "Pull it for more of the chat, or for less", "aria-label": "How much of the chat there is", "aria-orientation": "horizontal", onpointerdown: (e: PointerEvent) => this.pull(e), onkeydown: (e: KeyboardEvent) => { const by = { ArrowUp: -24, ArrowDown: 24 }[e.key]; if (by) { e.preventDefault(); this.sky(around.log.offsetHeight + by); } } });
        let later = 0;
        // (what's typed makes the box grow. When the window changes size, it's drawn again once that's over)
        const sized = new ResizeObserver(() => { const w = this.el.clientWidth, hh = this.el.clientHeight; if (w === this.drawn.w && hh === this.drawn.h) return this.lift(); clearTimeout(later); if (this.scene) { this.lift(); later = window.setTimeout(() => this.draw(), 90); } else this.draw(); });
        sized.observe(this.el);
        sized.observe(around.foot);
        const typed = (): void => this.watched();
        around.text.addEventListener("input", typed);
        this.offs = [
            () => { sized.disconnect(); clearTimeout(later); around.text.removeEventListener("input", typed); },
            onDrawing((t) => this.step(t)),
            on("person", (who) => { if (this.folk.has(who)) this.dress(who); }),
            on("cast", () => { if (this.changed()) this.draw(); else this.gather(); }),
            on("look", () => this.draw()),
        ];
    }
    dispose(): void {
        this.over = true;
        this.offs.forEach((f) => f());
        for (const f of [...this.folk.values(), ...this.leaving]) { f.bubble?.close(true); f.body.leave(); }
        this.folk.clear();
        this.leaving = [];
        this.mine?.remove();
        this.edge.remove();
        this.el.remove();
    }
    private get room() { return this.id === AGORA ? agora() : roomAt(this.id); }

    // ---------- the scenery ----------
    /** Where they'd stand now: just above the box, and what's above that. */
    private ground(): number { return this.around.foot.getBoundingClientRect().top - this.el.getBoundingClientRect().top - UNDER; }
    private changed(): boolean { const r = this.room, n = r ? present(r).length : 0, p = plan(this.drawn.w, this.drawn.foot, n); return !!this.scene && !!r && this.drawn.is !== [r.scene, r.color, p.scale, p.rows].join(); }
    draw(): void {
        const w = this.el.clientWidth, hh = this.el.clientHeight, r = this.room;
        if (!w || !hh || !r) return;
        const foot = this.ground(), { scale, rows } = plan(w, foot, present(r).length), old = this.scene;
        this.drawn = { w, h: hh, foot, ratio: window.devicePixelRatio, is: [r.scene, r.color, scale, rows].join() };
        this.rows = rows;
        this.scene = scenery(r.scene, { w, h: hh + MORE, foot, color: r.color, scale });
        this.around.light(this.scene.dark);
        for (const f of this.leaving.splice(0)) f.body.leave();
        // (they're moved over, and not made again)
        for (const f of this.folk.values()) this.scene.el.append(f.body.el);
        if (old) old.el.replaceWith(this.scene.el); else this.el.prepend(this.scene.el);
        this.gather(true);
        this.sky();
    }
    /** The box has grown, and they go up with the ground they stand on. */
    private lift(): void {
        if (!this.scene) return;
        const up = this.drawn.foot - this.ground();
        if (up < 0 || up > MORE) return this.draw();
        this.scene.el.style.top = `${-Math.round(up)}px`;
        this.sky();
    }

    // ---------- who's here ----------
    private spots(n: number): { x: number; y: number }[] {
        const { W, foot, floor, stands } = this.scene!, { rows } = this, wide = Math.max(1, W - LEFT - RIGHT), per = Math.ceil(n / rows);
        const gap = rows === 1 ? Math.min(FAR, wide / Math.max(1, n - 0.4)) : wide / (per - 0.5), back = rows === 1 ? 0 : Math.min(24, (foot - floor) / (rows - 1));
        return Array.from({ length: n }, (_, i) => {
            const row = Math.floor(i / per), missing = row === rows - 1 ? per * rows - n : 0;
            // (those behind are between those in front)
            const p = rows === 1 ? { x: LEFT + wide / 2 + (i - (n - 1) / 2) * gap, y: foot - DEPTH[i % DEPTH.length]! } : { x: LEFT + gap * ((i % per) + Math.floor(missing / 2) + (row % 2) / 2), y: foot - row * back - (i % 2) * 2 };
            // (nobody's hidden by what stands there)
            for (const s of stands) if (s.x1 > p.x - 15 && s.x0 < p.x + 15) p.y = Math.max(p.y, s.y + 1);
            return { x: p.x, y: clamp(p.y, floor, foot) };
        });
    }
    /** Everybody at their spot. Whoever has just joined walks in, whoever left walks out, and the others make room. */
    private gather(atOnce = false): void {
        const s = this.scene, r = this.room;
        if (!s || !r) return;
        const all = present(r), spots = this.spots(all.length), first = !this.folk.size && !this.leaving.length && atOnce;
        all.forEach((p, i) => {
            const { x, y } = spots[i]!, fresh = !this.folk.has(p.id), f = this.folk.get(p.id) ?? this.comes(p);
            // (nobody walks in its sleep)
            if (still() || first || !awake(p) || (atOnce && !fresh)) { f.at = null; f.body.acting.moving = false; }
            else if (fresh) f.at = from(x < s.W / 2 ? -14 : s.W + 14, y, x, y);
            else if (Math.hypot(f.x - x, f.y - y) > 1) f.at = from(f.at?.x ?? f.x, f.at?.y ?? f.y, x, y);
            f.x = x;
            f.y = y;
            // (what's over its head goes to the other side near the edge)
            f.body.signSide = x > s.W - RIGHT ? -1 : 1;
            this.stand(f);
            this.dress(p.id);
        });
        for (const [id, f] of this.folk) {
            if (all.some((p) => p.id === id)) continue;
            this.folk.delete(id);
            f.bubble?.close();
            if (this.tag?.who === id) this.untag();
            const { x, y } = f.at ?? f;
            f.x = x < s.W / 2 ? -16 : s.W + 16;
            f.at = from(x, y, f.x, f.y);
            const p = people.get(id);
            if (atOnce || still() || !p || !awake(p) || id in out) f.body.leave(); else this.leaving.push(f);
        }
        this.arrange();
    }
    private comes(p: Person): Folk {
        const { id } = p, body = new Body(p), g = body.grab, f: Folk = { body, x: 0, y: 0, at: null, bubble: null, asks: null };
        this.folk.set(id, f);
        for (const [k, v] of Object.entries({ role: "button", tabindex: "0" })) g.setAttribute(k, v);
        g.dataset.who = id;
        g.addEventListener("click", (e) => { if (e.detail > 1) return there.show(id); body.boop(); this.around.to(id); });
        g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.around.to(id); } });
        g.addEventListener("contextmenu", (e) => { e.preventDefault(); const items = there.personMenu?.(people.get(id) ?? p); if (items) menu(items, { x: e.clientX, y: e.clientY }); });
        lifts(g, id, () => people.get(id) ?? p, () => body);
        for (const k of ["pointerenter", "focus"]) g.addEventListener(k, () => this.names(id));
        for (const k of ["pointerleave", "blur"]) g.addEventListener(k, () => { if (!g.matches(":hover, :focus-visible")) this.untag(); });
        return f;
    }
    private stand(f: Folk): void {
        const s = this.scene!, { x, y } = f.at ?? f;
        f.body.stand(s.el, x * s.k, y * s.k, s.k);
        f.body.el.style.zIndex = String(Math.round(y));
    }
    /** As it is now: what it looks like, what it's up to, and what it asks. */
    private dress(id: string): void {
        const p = people.get(id), f = this.folk.get(id);
        if (!p || !f) return;
        f.body.dress(p);
        f.body.is(p.live.status);
        f.body.grab.setAttribute("aria-label", `${p.name}: ${up(p)}. ${this.id === AGORA ? "Open" : "Write to it"}`);
        if (this.tag?.who === id) this.names(id);
        const q = p.live.ask;
        if ((q?.id ?? null) === f.asks) return;
        if (f.asks) f.bubble?.close();
        f.asks = q?.id ?? null;
        if (q) this.says(f, { ...may(id, q, () => there.show(id)), quick: true });
        this.arrange();
    }
    private step(t: number): void {
        const s = this.scene;
        if (!s) return;
        // (it was moved to another screen)
        if (this.drawn.ratio !== window.devicePixelRatio) return this.draw();
        /** One more step. True: it's there. */
        const walk = (f: Folk): boolean => {
            const { at, body: { acting } } = f;
            if (!at) return true;
            const dx = f.x - at.x, dy = f.y - at.y, far = Math.hypot(dx, dy), d = Math.min(far, at.pace);
            if (far < 0.5) { f.at = null; acting.moving = false; acting.face(0, t); return true; }
            at.x += (dx / far) * d;
            at.y += (dy / far) * d;
            acting.face(Math.sign(Math.round(dx)), t);
            acting.moving = true;
            acting.step += Math.min(0.45, at.pace / 11);
            f.body.moveTo(at.x * s.k, at.y * s.k);
            f.body.el.style.zIndex = String(Math.round(at.y));
            return false;
        };
        let moved = false;
        for (const [id, f] of this.folk) if (f.at) { moved = true; const p = people.get(id); if (walk(f) && p && awake(p)) f.body.play("wave"); }
        if (this.leaving.length) this.leaving = this.leaving.filter((f) => { if (!walk(f)) return true; f.body.leave(); return false; });
        if (moved) this.arrange();
    }

    // ---------- what's said ----------
    private says(f: Folk, o: { words: HTMLElement; offers?: Offer[]; ask?: string; seconds?: number; quick?: boolean }): Bubble {
        f.bubble?.close(true);
        const log = this.around.log, b: Bubble = new Bubble(f.body, {
            // (a question can wait above the box, where it hides nobody)
            ...o, host: this.floats, most: o.offers ? 0.4 : 1, others: () => [...this.folk.values()].map((x) => x.body),
            ceiling: () => log.getBoundingClientRect().bottom - this.el.getBoundingClientRect().top + 9,
            closed: () => { if (f.bubble === b) f.bubble = null; queueMicrotask(() => this.arrange()); },
        });
        // (its words are in the chat too, which is read out already)
        if (!b.asks) b.el.setAttribute("aria-hidden", "true");
        return (f.bubble = b);
    }
    /** Somebody spoke. */
    said(l: Line): void {
        if (l.from === "you") return this.yours(l);
        const f = this.folk.get(l.from);
        if (!f || !this.scene) return;
        if (l.mood) f.body.feels(l.mood);
        const files = (l.files ?? []).map((x) => x.split(/[\\/]/).pop()).join(", "), text = plain(l.text) || files, long = text.length > LONG;
        // (a question stays until it's answered, and the words are in the chat anyway)
        if (!f.asks) {
            const words = h("div.said", { onclick: (e: Event) => { if (!(e.target as Element).closest("a, button") && !getSelection()?.toString()) this.around.reach(l); } }, long || !l.text ? h("p", shorten(text, LONG - 10)) : [...h("div", { html: md(l.text) }).childNodes]);
            this.says(f, { words, seconds: long ? 6.5 : 2.6 + 0.034 * text.length });
            this.arrange();
        }
        const at = f.body.feet(), seconds = 1.4 + Math.min(text.length, LONG) / 60;
        for (const [id, x] of this.folk) { const p = people.get(id); if (x !== f && p && awake(p)) x.body.look(at.x, at.y - f.body.tall * 0.6, seconds); }
    }
    /** What you say comes up from the box, and they look at it. */
    private yours(l: Line): void {
        this.mine?.remove();
        const text = plain(l.text) || (l.files ?? []).map((x) => x.split(/[\\/]/).pop()).join(", "), el = this.mine = h("div.mine", h("span", shorten(text, 110)));
        this.around.foot.append(el);
        const r = this.around.text.getBoundingClientRect();
        this.look(r.left + r.width / 2, r.top);
        setTimeout(() => { el.classList.add("closing"); setTimeout(() => el.remove(), 320); }, 1900 + 25 * Math.min(text.length, 110));
    }
    private look(x: number, y: number): void { for (const [id, f] of this.folk) { const p = people.get(id); if (p && awake(p)) f.body.look(x, y); } }
    /** They read along while you type. */
    private watched(): void { if (this.scene) { const { x, y } = caretOf(this.around.text); this.look(x, y); } }

    /** All the bubbles where they hide the least: questions before words, the oldest question and the newest words first. Words
     *  that there's no room for are gone, as they're in the chat. A question goes above the box instead. */
    private arrange(): void {
        if (this.over) return;
        const taken: Box[] = [], asking = new Set<string>(), all = [...this.folk].flatMap(([id, f]) => (f.bubble && !f.bubble.closed ? [{ id, b: f.bubble }] : []));
        for (const { id, b } of all.sort((x, y) => Number(y.b.asks) - Number(x.b.asks) || (x.b.asks ? x.b.born - y.b.born : y.b.born - x.b.born))) {
            const at = b.place(taken);
            if (at) taken.push(at); else if (!b.asks) b.close(true);
            if (at && b.asks) asking.add(id);
        }
        const same = asking.size === this.asking.size && [...asking].every((id) => this.asking.has(id));
        this.asking = asking;
        if (!same) this.around.asked();
    }
    /** Whether what it asks can be answered over its head. */
    shows(id: string): boolean { return this.asking.has(id); }

    // ---------- the chat above ----------
    /** How much of the place it takes. There's always room under it for the tallest of them, and for what's over its head. */
    private sky(px?: number): void {
        const { log, el } = this.around, s = this.scene, high = this.drawn.h;
        if (!s || !high) return;
        const bodies = [...this.folk.values()], head = Math.min(s.foot * s.k, ...bodies.map((f) => f.y * s.k - f.body.tall)), most = Math.max(SKY, head - 18 * s.k - (this.drawn.foot - this.ground()));
        if (px !== undefined) localStorage.setItem("sky", String(clamp(px, SKY, most) / high));
        const at = clamp(px ?? high * (Number(localStorage.getItem("sky")) || 0.32), SKY, most), near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
        el.style.setProperty("--sky", `${Math.round(at)}px`);
        for (const [k, v] of Object.entries({ min: SKY, max: most, now: at })) this.edge.setAttribute(`aria-value${k}`, String(Math.round(v)));
        if (near) this.around.bottom();
        this.arrange();
    }
    private pull(e: PointerEvent): void {
        const { edge } = this, from = this.around.log.offsetHeight - e.clientY, move = (e: PointerEvent): void => this.sky(from + e.clientY), over = (): void => { edge.removeEventListener("pointermove", move); edge.removeEventListener("lostpointercapture", over); };
        if (e.button) return;
        e.preventDefault();
        edge.setPointerCapture(e.pointerId);
        edge.addEventListener("pointermove", move);
        edge.addEventListener("lostpointercapture", over);
    }

    // ---------- who that is ----------
    /** Its name under its feet, for as long as it's pointed at. */
    private names(id: string): void {
        const p = people.get(id), f = this.folk.get(id), s = this.scene;
        this.untag();
        if (!p || !f || !s) return;
        const el = h("div.tag", h("b", p.name), h("span", up(p))), at = f.body.feet(), r = this.el.getBoundingClientRect();
        this.floats.append(el);
        el.style.left = `${Math.round(clamp(at.x - r.left - el.offsetWidth / 2, 6, r.width - el.offsetWidth - 6))}px`;
        el.style.top = `${Math.round(at.y - r.top + 2 * s.k)}px`;
        this.tag = { who: id, el };
    }
    private untag(): void { this.tag?.el.remove(); this.tag = null; }
}
/** What it's up to, in a few words; or what it's for, when that's nothing. */
const up = (p: Person): string => (p.live.status === "asleep" ? "asleep" : p.live.status === "idle" ? plain(p.job) || "awake" : p.live.status === "asking" && p.live.needs !== "look" ? "needs your OK" : afterwards(p.live.line));
