// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's said, and the box to answer in: with an assistant (its portrait next to what it says), in a room (a card each, in
// everybody's colour), or in a chat (only words, as they're written). A room can also be shown as a place (place.ts): the box
// stays where it is, and what's said goes up in the sky, which it lets through. What assistants write to each other in private looks
// like a room, without a box: it's only there to be read. So does the Agora, where all that they say to the user comes together. With an assistant, it's one of those they've had: that one stays there,
// whatever else they're in by now, and what's written there goes on with it.

import { button, capital, fill, h, hour, icon, line as inline, list, low, md, menu, near, paint, plain, redraws, sameDay, time, when } from "./dom.ts";
import { brief, choices, flat, isShort, readFirst, ripens } from "./asks.ts";
import { composer, drops } from "./composer.ts";
import type { Box } from "./composer.ts";
import { attached } from "./files.ts";
import { accentOf, face, sight, tile } from "./look.ts";
import { there as home } from "./there.ts";
import type { Part as Piece } from "./there.ts";
import { Perch } from "./perch.ts";
import { Place } from "./place.ts";
import { Ring } from "./ring.ts";
import { runChips } from "./chips.ts";
import { programOf, starter } from "./runs.ts";
import { agora, ask, awake, chatAt, failed, firstNew, lines, members, nameOf, on, people, roomAt, saying, sources, unread } from "./state.ts";
import type { Asked, Person } from "./state.ts";
import { NEW, picks } from "./switching.ts";
import { query } from "../shared/find.ts";
import { tokens as inTokens } from "../shared/context.ts";
import { uncoded } from "../shared/md.ts";
import { MARK, pictures } from "../shared/pictures.ts";
import { lasted } from "../shared/times.ts";
import { AGORA, BETWEEN, chapterKey, inOrder, isNews, isSaid } from "../shared/types.ts";
import type { Ask, Context, Hit, Line, Live, Part, RoomInfo, Saying } from "../shared/types.ts";

const MINUTE = 60_000;
/** How it is in a conversation that nobody's in. */
const NOBODY = { status: "asleep", line: "", did: [], ask: null, waiting: [], stuck: false, behind: [], since: null, context: null, needs: null, terminal: false } satisfies Partial<Live>;

/** The one on the other side, when it's only one. name: as in the middle of a sentence. */
interface Other { id: string; name: string; live: Live; harness: string; rests: boolean }

/** (each part of it begins on the side where it's read from) */
const words = (text: string): HTMLElement => h("div.msg-text", { dir: "auto", html: md(text) });
/** The same, with where its pictures were pasted: a click there opens that one, like on the picture itself. */
function wordsOf({ text, files = [] }: Line): HTMLElement {
    const el = words(text), all = pictures(files), those: Text[] = [];
    if (!all.length) return el;
    for (const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walk.nextNode();) if (!walk.currentNode.parentElement!.closest("a, code, button")) those.push(walk.currentNode as Text);
    for (const t of those) {
        const parts = t.data.split(MARK);
        // (every other one is a number)
        if (parts.length > 1) t.replaceWith(...parts.map((s, i) => { const f = i % 2 ? all[+s - 1] : null; return i % 2 ? (f ? h("a.path.mark", { role: "button", tabindex: "0", title: "Open it", data: { path: f } }, `Image ${s}`) : `[Image ${s}]`) : s; }));
    }
    return el;
}

/** Somebody is in the middle of something. */
export const busy = (p: Pick<Person, "live">): boolean => !["asleep", "idle"].includes(p.live.status);
/** What the user should know before they write to them in another conversation than that. */
export const elsewhere = (p: Pick<Person, "name">): string => `${p.name} is busy in another conversation. Writing here stops that.`;

/** For how long it's been at its turn. */
const since = (p: Pick<Other, "live">): HTMLElement | null => (p.live.since ? h("span.since", { data: { since: String(p.live.since) } }, lasted(Date.now() - p.live.since)) : null);
setInterval(() => { for (const el of document.querySelectorAll<HTMLElement>(".since")) el.textContent = lasted(Date.now() - Number(el.dataset.since)); }, 1000);

/** Only what's different is put in the place of what was there: the rest stays, with what's selected in it. */
function more(el: HTMLElement, html: string): void {
    const was = [...el.childNodes], now = [...h("div", { html }).childNodes];
    let same = 0;
    while (same < was.length && same < now.length && was[same]!.isEqualNode(now[same]!)) same++;
    was.slice(same).forEach((x) => x.remove());
    now.slice(same).forEach((x, i) => { if (same + i >= was.length && x instanceof HTMLElement) x.classList.add("comes"); el.append(x); });
}

export class Talk {
    readonly el: HTMLElement;
    readonly box: Box;
    private id: string;
    /** Which of an assistant's conversations. Null: it isn't one of those. */
    chapter: string | null;
    private log: HTMLElement;
    private lines: HTMLElement;
    private tail: HTMLElement;
    private words: HTMLElement;
    private chip: HTMLElement | null = null;
    /** What it runs on. */
    private runs: HTMLElement | null = null;
    private ring: Ring | null = null;
    /** What it's writing now. */
    private now: HTMLElement | null = null;
    /** What it has done since it last said something, and whether the user has that open. given: what has gone to what it said, till
     *  that's known here. */
    private going: HTMLElement | null = null;
    private open = false;
    private given = "";
    /** The user wants to see all of what it's doing now, however long that is. */
    private whole = false;
    private to: string | null = null;
    private prev: Line | null = null;
    private missed: number;
    private first: Line | undefined;
    private more = true;
    /** Where it says that nobody's awake to read what you say. */
    private nobody: HTMLElement | null = null;
    /** Not the end of it, but something from long ago with what's around it. */
    private past: Part | null = null;
    /** The room as a place, when that's how it's shown; whether it's night there; and whether the last turn was one of the darker ones. */
    private place: Place | null = null;
    private night: boolean | undefined;
    private odd = false;
    /** The way down to what was said last, for whoever is further up, or has found something from long ago. */
    private down = button("Jump to the latest", "end", () => { if (this.past) this.toNow(); else this.bottom(); this.focus(); }, "to-end");
    private offs: (() => void)[];

    constructor(id: string, chapter: string | null = people.get(id)?.live.chapter ?? null) {
        this.id = id;
        this.chapter = chapter;
        this.missed = unread.get(this.where) ?? 0;
        this.first = this.all ? firstNew() : undefined;
        this.tail = h("div.talk-tail");
        this.log = h("div.talk-log", { role: "log", tabindex: "-1" }, this.lines = h("div.talk-lines", this.tail));
        this.words = h("div.talk-now");
        if (this.room && !this.all) this.chip = h("button.chip.to", { type: "button", title: "To", onclick: (e: MouseEvent) => this.aim(e) });
        else { this.runs = h("span.runs-on"); this.ring = new Ring(); }
        // (what's begun for the next one is the same as on their page)
        this.box = composer({ id: chapter === null || this.blank ? id : chapterKey(id, chapter), placeholder: this.chat ? "Reply" : this.person ? `Write to ${this.person.name}` : "Write to everyone", chips: [this.chip, this.runs].filter((x) => x !== null), beside: this.ring?.el, send: (text, files) => this.sends(text, files) });
        if (this.person) this.perch = new Perch(id, this.box.text, this.words);
        this.above = this.mute ? null : home.above?.((change) => { const { near } = this; change(); if (near) this.bottom(); }) ?? null;
        this.el = h("div.talk", { class: this.all ? "agora" : "", data: { kind: this.room || this.between ? "channel" : this.chat ? "chat" : "agent", mode: "chat" } }, this.log, h("div.talk-foot", h("div.talk-col", this.down, this.words, this.perch?.el, this.above?.el, this.mute ? null : this.box.el)));
        if (!this.mute) drops(this.el, this.box.tray);
        if (this.chip) this.address(this.box.to);
        // (each of those leads to where it was said)
        if (this.all) this.lines.addEventListener("click", ({ target }) => { const el = (target as Element).closest<HTMLElement>("[data-in]"); if (el && !(target as Element).closest("a, button, .tile, .picture") && !getSelection()?.toString()) home.goTo?.(el.dataset.in!, Number(el.dataset.at)); });
        if (this.chat) this.end = home.end?.(this.chat.id, (change) => { const { near } = this; change(); if (near) this.bottom(); }) ?? null;
        this.shape();
        this.redraw();
        this.offs = [
            on("person", (x) => { if (x === this.id) this.end?.refresh(); }),
            on("line", (where, l) => { if (where === this.where && l) this.add(l, true); }),
            on("saying", (where) => { if (where === this.id) this.writes(saying.get(where)); }),
            on("cleared", (where) => { if (where === this.id) { this.missed = 0; this.redraw(); } }),
            on("chapter chapters", (who) => { if (who === this.id) { this.update(); void this.weighs(); } }),
            on("person", (who) => { if (who === this.id || this.room?.members.includes(who)) this.update(); }),
            on("cast", () => { if (this.only && !people.has(this.only)) this.sees(null); if (this.shape()) this.redraw(); else if (this.room || this.person || this.chat) this.update(); }),
            on("look", () => { this.asks = null; this.inPlace(); }),
            on("day", () => this.days()),
            (() => { const sized = new ResizeObserver(() => this.cuts()); sized.observe(this.words); return () => sized.disconnect(); })(),
            // (there's less room for it: the window is made smaller, or what's typed makes the box grow)
            (() => { const sized = new ResizeObserver(() => { if (this.follow) this.bottom(); this.ends(); }); sized.observe(this.log); return () => sized.disconnect(); })(),
            // (nobody has scrolled, and there's more of it, or less: something in there was opened or closed)
            (() => { const sized = new ResizeObserver(() => this.ends()); sized.observe(this.lines); return () => sized.disconnect(); })(),
            on("extensions", () => { const { near } = this; if (this.shape()) this.redraw(); this.shown?.refresh(); this.above?.refresh(); for (const o of [...this.offers, ...this.drawn]) o.refresh(); if (near) this.bottom(); }),
        ];
        // (when somebody goes back up to what was said long ago)
        this.log.addEventListener("scroll", () => { const { top } = this; this.top = this.log.scrollTop; if (this.near && !this.past) this.follow = true; else if (this.top < top) this.follow = false; this.ends(); if (this.log.scrollTop < 60) void this.earlier(); else if (this.past && this.near) void this.later(); });
        requestAnimationFrame(() => { if (this.follow) this.bottom(); });
        // (what was said in a chat of another day isn't here yet, nor in any conversation that somebody isn't in. That one may be gone)
        if (!lines.has(this.where) && !this.blank) void ask.earlier(this.where, 0).then((all) => { if (!lines.has(this.where)) lines.set(this.where, all); if (!this.past) this.redraw(); if (this.wanted) this.at(this.wanted); }, (err: unknown) => { failed(err); home.show(id); });
        void this.weighs();
    }
    /** What it's called on the other side. (By somebody's id alone, it's the one that they're in) */
    get where(): string { return this.here ? this.id : chapterKey(this.id, this.chapter!); }
    /** Whether that's the one that somebody is in, or was in last. */
    private get here(): boolean { return this.chapter === null || this.chapter === people.get(this.id)?.live.chapter; }
    private get blank(): boolean { return this.chapter === NEW; }
    private sends(text: string, files: string[]): void {
        const { id, blank } = this;
        if (this.past) this.toNow();
        if (this.room) return ask.speak(this.room.id, text, this.to, files);
        // (that's this one, also when they've fallen asleep since, or are somewhere else by now)
        const sent = ask.write(this.chapter === null || blank ? id : chapterKey(id, this.chapter), text, files, blank);
        if (blank) void sent.then(() => { if (this.blank) { this.chapter = this.person?.live.chapter ?? null; this.redraw(); } });
    }
    get person(): Person | null { return people.get(this.id) ?? null; }
    get room(): RoomInfo | null { return this.all ? agora() : roomAt(this.id); }
    get chat(): Asked | null { return chatAt(this.id); }
    private get between(): boolean { return this.id === BETWEEN; }
    private get all(): boolean { return this.id === AGORA; }
    /** There's nobody to write to. */
    private get mute(): boolean { return this.between || this.all; }
    /** Of what they write to each other: only what that one wrote or got. */
    only: string | null = null;
    sees(who: string | null): void { this.only = who; this.past = null; this.redraw(); if (who) void this.fills(who); }
    /** What's here may have little of that one in it: more of what was said before, until what's in sight is full. */
    private async fills(who: string): Promise<void> {
        while (this.more && this.only === who && this.log.isConnected && this.log.scrollHeight <= this.log.clientHeight + 60) await this.earlier();
        if (this.only !== who) return;
        if (!this.lines.querySelector(".named, .none")) this.tail.before(h("div.msg.note.none", "Nothing yet"));
        this.bottom();
    }
    private get other(): Other | null {
        const { id, person: p, chat: c } = this;
        return p ? { id, name: p.name, live: this.here ? p.live : { ...p.live, ...NOBODY }, harness: p.harness, rests: !p.always } : c ? { id, name: "it", live: c.live, harness: c.harness, rests: false } : null;
    }
    /** What it takes to go on with this one, as nobody's in it: how full its context was, and about how many tokens of it are told to another
     *  program, when it isn't the one that it was with. */
    private was: { context: Context | null; tokens: number } = { context: null, tokens: 0 };
    private on = "";
    private async weighs(): Promise<void> {
        const { id, chapter, person: p } = this;
        this.on = p?.harness ?? "";
        if (!p || chapter === null || this.blank || (this.here && awake(p))) return;
        const [all, told] = await Promise.all([ask.chaptersOf(id), ask.handover(chapterKey(id, chapter))]).catch(() => [[], null] as const);
        this.was = { context: all.find((c) => c.id === chapter)?.context ?? null, tokens: told?.tokens ?? 0 };
        if (this.el.isConnected) this.update();
    }
    private offers: (Piece & { id: string })[] = [];
    private drawn: Piece[] = [];
    /** Of a chat: what it could become. */
    private end: Piece | null = null;
    /** Who stands on it: the assistant that's written to there. */
    private perch: Perch | null = null;
    /** What extensions say above the box. */
    private above: Piece | null;
    /** How the room is shown; and what shows it, when that's an extension. */
    private as = "chat";
    private shown: Piece | null = null;
    dispose(): void { this.perch?.dispose(); this.end?.dispose(); this.above?.dispose(); this.shown?.dispose(); this.place?.dispose(); CSS.highlights.delete("found"); this.offs.forEach((f) => f()); [...this.offers, ...this.drawn].forEach((o) => o.dispose()); this.el.remove(); }

    // ---------- as a chat, as a place, or the way an extension shows it ----------
    /** True: it wasn't shown that way before. */
    private shape(): boolean {
        const as = this.room?.view ?? "chat", make = (this.room && home.shown?.(this.room)) || null, now = as === "place" || make ? as : "chat";
        if (now === this.as) return false;
        this.as = now;
        this.el.dataset.mode = make ? "beside" : now;
        this.shown?.el.parentElement?.remove();
        this.shown?.dispose();
        this.shown = make?.() ?? null;
        if (this.shown) this.el.prepend(h("div.talk-shown", this.shown.el));
        if (now === "place") {
            this.place = new Place(this.id, {
                el: this.el, log: this.log, foot: this.words.closest<HTMLElement>(".talk-foot")!, text: this.box.text, bottom: () => this.bottom(), reach: (l) => { if (this.all) home.goTo?.(l.in!, l.at); else this.shows(l.at); }, light: (night) => this.light(night), asked: () => this.update(),
                to: (who) => { if (this.all) return home.show(who); this.address(this.to === who ? null : who); this.box.focus(); },
            });
            this.el.prepend(this.place.el);
            this.log.after(this.place.edge, this.down);
        } else if (this.place) { this.place.dispose(); this.place = null; this.light(undefined); this.words.before(this.down); }
        return true;
    }
    /** What's said is in the light of the place: it's dark at night, whatever the rest of the window looks like. */
    private light(night: boolean | undefined): void {
        if (this.night === night) return;
        this.night = night;
        for (const el of [this.log, this.place?.edge]) if (el) { if (night === undefined) { delete el.dataset.look; el.removeAttribute("style"); } else el.dataset.look = night ? "dark" : "light"; }
        if (this.lines.childElementCount > 1) this.inPlace();
    }
    private wanted = 0;
    /** What was said then, for whoever comes from somewhere else. (It may not be here yet) */
    at(when: number): void { this.wanted = when; if (this.shows(when, "nearest")) { this.wanted = 0; this.follow = this.near; } }
    /** From its first word. */
    private shows(at: number, block: ScrollLogicalPosition = "start"): boolean {
        const el = this.lines.querySelector<HTMLElement>(`[data-at="${at}"]`);
        if (!el) return false;
        el.scrollIntoView({ block });
        el.classList.remove("reached");
        requestAnimationFrame(() => el.classList.add("reached"));
        return true;
    }

    // (a picture has no size before it's there, and pushes the end away once it has)
    private follow = true;
    private top = 0;
    bottom(): void { this.follow = true; this.log.scrollTop = this.log.scrollHeight; }
    focus(): void { if (this.mute) this.log.focus({ preventScroll: true }); else this.box.focus(); }
    private get near(): boolean { return this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 80; }
    private ends(): void { this.down.hidden = this.near && !this.past; }
    private redraw(): void {
        const color = this.room?.color ?? (this.person ? accentOf(this.person.species, this.person.coat) : null), all = inOrder(this.past?.lines ?? lines.get(this.where) ?? []);
        if (color) paint(this.el, color);
        if (color && this.place) paint(this.log, color, this.night);
        this.odd = false;
        fill(this.lines, this.tail, this.past ? null : this.end?.el);
        this.now = this.nobody = this.going = null;
        [...this.offers, ...this.drawn].forEach((o) => o.dispose());
        this.offers = [];
        this.drawn = [];
        this.prev = null;
        // (what isn't news may have come after it)
        let first = this.first ? all.indexOf(this.first) : -1;
        for (let i = all.length, left = this.past ? 0 : this.missed; left && i--;) if (isNews(this.id, all[i]!) && !--left) first = i;
        all.forEach((l, i) => { if (i && i === first) { this.tail.before(h("div.msg.new-mark", h("span", "New"))); this.prev = null; } this.add(l); });
        if (!this.past) this.writes(saying.get(this.id));
        this.update();
        this.bottom();
        this.ends();
    }

    /** Drawn again, in other colours. Whoever's reading further up stays there. */
    private inPlace(): void {
        const { near } = this, up = this.log.scrollHeight - this.log.scrollTop;
        this.redraw();
        if (!near) { this.follow = false; this.log.scrollTop = this.log.scrollHeight - up; }
    }

    // ---------- long ago ----------
    /** Goes to something that was said, wherever that is. */
    async reach(hit: Hit, words: string): Promise<void> {
        // (it may be from somebody else)
        if (this.only) { this.only = null; this.redraw(); }
        this.follow = false;
        if (this.past || !lines.get(this.where)?.some((l) => l.at === hit.at)) {
            const past = lines.get(this.where)?.some((l) => l.at === hit.at) ? null : await ask.part(this.where, hit.pos, "around").catch(() => null);
            this.past = past;
            this.redraw();
            this.follow = false;
        }
        const q = query(words), there = [...this.lines.querySelectorAll<HTMLElement>(`[data-at="${hit.at}"]`)], el = there.find((x) => q?.all.every((r) => r.test(x.textContent ?? ""))) ?? there[0];
        if (!el) return;
        el.closest("details")?.setAttribute("open", "");
        el.querySelector("details.letter, .letter details")?.setAttribute("open", "");
        el.scrollIntoView({ block: "center" });
        el.classList.add("reached");
        const ranges: Range[] = [];
        for (const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); q && walk.nextNode();) for (const r of q.all) for (const m of (walk.currentNode.nodeValue ?? "").matchAll(new RegExp(r.source, "giu"))) { const x = new Range(); x.setStart(walk.currentNode, m.index); x.setEnd(walk.currentNode, m.index + m[0].length); ranges.push(x); }
        CSS.highlights.set("found", new Highlight(...ranges));
    }
    private toNow(): void { this.past = null; CSS.highlights.delete("found"); this.redraw(); }
    private async later(): Promise<void> {
        const p = this.past;
        if (!this.more || !p) return;
        // (that was the end of it: what's shown now is the same, and goes on)
        if (p.last) return this.toNow();
        this.more = false;
        const next = await ask.part(this.where, p.to, "after");
        this.more = true;
        if (this.past !== p) return;
        this.past = { ...p, lines: [...p.lines, ...next.lines], to: next.to, last: next.last };
        for (const l of next.lines) this.add(l);
    }
    private async earlier(): Promise<void> {
        const p = this.past;
        if (p) {
            if (!this.more || p.first) return;
            this.more = false;
            const older = await ask.part(this.where, p.from, "before");
            this.more = true;
            if (this.past !== p) return;
            this.past = { ...p, lines: [...older.lines, ...p.lines], from: older.from, first: older.first };
            this.inFront(older.lines, p.lines);
            return;
        }
        const all = lines.get(this.where);
        if (!this.more || !all?.length) return;
        this.more = false;
        const older = await ask.earlier(this.where, all.length);
        // (something may have been said while that was on its way)
        while (older.length && older.at(-1)!.at === all[0]!.at && older.at(-1)!.text === all[0]!.text) older.pop();
        if (!older.length) return;
        this.inFront(older, [...all]);
        all.unshift(...older);
        this.more = true;
    }
    /** What came before goes in front of what's there: with thousands of lines, drawing all of them again takes seconds. */
    private inFront(older: Line[], those: Line[]): void {
        const { lines: all, tail, prev, now, nobody, odd, mood } = this, up = this.log.scrollHeight - this.log.scrollTop, next = those.find((l) => all.querySelector(`:scope > [data-at="${l.at}"]`)), top = next && all.querySelector<HTMLElement>(`:scope > [data-at="${next.at}"]`), box = h("div", h("i"));
        Object.assign(this, { lines: box, tail: box.lastElementChild, prev: null, now: null, nobody: null, odd: false });
        for (const l of inOrder(older)) this.add(l);
        this.tail.remove();
        if (next && top) {
            const goes = this.goesOn(next), day = top.previousElementSibling?.matches(".msg.day") ? top.previousElementSibling : null, same = !!this.prev && sameDay(this.prev.at, next.at);
            if (same) day?.remove(); else if (!day) top.before(this.day(next.at));
            // (it's the same turn, which began further up)
            if (goes && !next.shown) { this.odd = top.classList.contains("odd"); const el = this.place ? this.tiny(next) : this.said(next); el.dataset.at = String(next.at); top.replaceWith(el); }
            // (one turn out of two is darker, all the way up)
            const turns = [...box.querySelectorAll(":scope > .tiny")], under = all.querySelector(":scope > .tiny"), dark = (x: Element): boolean => x.classList.contains("odd");
            if (turns.length && under && (dark(turns.at(-1)!) === dark(under)) !== goes) for (const x of turns) x.classList.toggle("odd");
            if (those.some((l) => l.from === "you")) for (const b of box.querySelectorAll(".wake")) b.remove();
        }
        Object.assign(this, { lines: all, tail, prev, now, nobody, odd, mood });
        if (box.childElementCount) all.querySelector(":scope > .none")?.remove();
        all.prepend(...box.childNodes);
        this.follow = false;
        this.log.scrollTop = this.log.scrollHeight - up;
    }
    private day(at: number): HTMLElement { return h("div.msg.day", { data: { of: String(at) } }, h("span", when(at, false))); }
    /** Another day has begun since those were drawn. */
    private days(): void {
        for (const d of this.lines.querySelectorAll<HTMLElement>(":scope > .day")) d.replaceWith(this.day(Number(d.dataset.of)));
        const top = this.lines.querySelector<HTMLElement>(":scope > [data-at]"), at = Number(top?.dataset.at);
        if (top && !sameDay(at, Date.now()) && !top.previousElementSibling?.matches(".day")) top.before(this.day(at));
    }

    /** Some more of what a chat is writing. */
    private writes(s?: Saying): void {
        const { near } = this, text = this.now?.dataset.line === s?.id ? this.now?.querySelector(".msg-text") : null;
        if (!s || this.past) return;
        if (text) more(text as HTMLElement, md(s.text));
        else {
            this.now?.remove();
            this.now = this.said({ at: s.at, from: "it", id: s.id, text: s.text, did: s.did });
            this.now.classList.add("writing");
            ([...this.lines.children].find((x) => x instanceof HTMLElement && Number(x.dataset.at) > s.at) ?? this.tail).before(this.now);
            if (s.did.length) this.goes(this.now);
            this.update();
        }
        if (near) this.bottom();
    }

    // ---------- a line ----------
    private add(l: Line, fresh = false): void {
        if (this.only && ![this.only, "app"].includes(l.from) && l.to !== this.only) return;
        this.lines.querySelector(".none")?.remove();
        if (fresh) this.place?.said(l);
        if (fresh && l.from === this.id) this.perch?.said(l);
        if (fresh && this.past) return;
        // (where the end is has to be measured, which takes long with hundreds of lines: only for those that come one by one)
        // (what it was writing is all there now, and stays where it is: something else may have come after it)
        const { prev } = this, near = fresh && this.near, written = this.now?.dataset.line === l.id ? this.now : null;
        if (written) this.now = null;
        // (the one before gives way to it)
        if (fresh && l.offer && this.offers.some((o) => o.id === l.offer)) return this.redraw();
        if (prev ? !sameDay(prev.at, l.at) : !sameDay(l.at, Date.now())) { if (fresh) this.days(); (written ?? this.tail).before(this.day(l.at)); this.prev = null; }
        // (somebody can be woken up for the last thing you said, not for an older one)
        if (l.from === "you") this.lines.querySelectorAll(".wake").forEach((b) => b.remove());
        const el = l.from === "app" ? this.aside(l) : this.place ? this.tiny(l) : this.said(l);
        this.prev = l;
        if (!el) return;
        // (said once is enough, whatever else you go on to say to nobody)
        if (l.wake) this.nobody?.remove();
        if (l.wake || l.from !== "you") this.nobody = l.wake ? el : null;
        el.dataset.at = String(l.began ?? l.at);
        if (l.in) el.dataset.in = l.in;
        if (fresh && !written) el.classList.add("new");
        if (written) written.replaceWith(el); else this.tail.before(el);
        if (fresh) this.goes(l.did?.length ? el : null);
        if (fresh && (near || l.from === "you")) this.bottom();
    }
    private aside(l: Line): HTMLElement | null {
        if (l.asked?.answer === "blocked") {
            const { what, detail } = l.asked;
            return h("div.msg.note.blocked", icon("warn", 14), h("span", { title: l.text }, "Blocked: ", low(what), " ", h("code", flat(detail, 160))),
                h("button.inline.wake", { onclick: () => this.box.add(`You may do this, once: ${what.toLowerCase()}, \`${detail}\``) }, "Allow it"));
        }
        if (l.asked?.chose !== undefined) return h("div.msg.note", icon("check", 13), h("span", "You picked: ", l.asked.chose));
        if (l.asked?.here) {
            const { what, detail, answer } = l.asked, more = plain(detail.replaceAll("\n", ", "));
            return h("div.msg.note", icon(answer === "no" ? "close" : "check", 13), h("span", { title: detail }, answer === "unasked" ? "Done: " : answer === "no" ? "You said no: " : "You said yes: ", low(what), more ? `. ${more.length > 140 ? `${more.slice(0, 140).replace(/\s\S*$/, "")}…` : more}` : null));
        }
        if (l.asked) { const { what, detail, answer } = l.asked; return h("div.msg.note", icon(answer === "no" ? "close" : "check", 13), h("span", answer === "no" ? "You said no: " : answer === "always" ? "You said yes, always: " : "You said yes: ", low(what), " ", h("code", flat(detail, 120)))); }
        if (l.letter) return h("div.msg.note.letter", icon("letter", 14), h("details", h("summary", h("b", l.letter), " wrote to it", h("span.preview", ": ", plain(l.text).slice(0, 110))), words(l.text), l.files ? attached(l.files, () => {}) : null));
        if (l.offer && lines.get(this.where)?.findLast((x) => x.offer === l.offer) !== l) return null;
        if (l.offer && home.offer) { const o = home.offer(l.offer); this.offers.push(o); return o.el; }
        if (l.offer) return h("div.msg.note", icon("puzzle", 14), h("span", l.text), h("button.inline.wake", { onclick: () => home.show(this.where) }, "Open"));
        if (l.hatched) return h("div.msg.note", icon("hatch", 14), h("span", l.text), people.has(l.hatched) ? h("button.inline.wake", { onclick: () => home.show(l.hatched!) }, "Open") : null);
        // (that stays, whatever is said after it)
        if (l.kept) return h("div.msg.note", h("span", l.text), h("button.inline", { type: "button", onclick: () => ask.bringBack(this.id) }, "Bring it back"), h("button.inline", { type: "button", onclick: () => home.dropCleared?.(this.id) }, "Delete…"));
        if (l.time) return h("div.msg.note.on-time", icon("clock", 14), h("span", h("b", hour(l.time)), " ", l.text));
        if (l.turn) return h("div.msg.note", icon(l.turn === "up" ? "sun" : "moon", 14), h("span", l.text));
        const off = l.starts && sources.find((s) => s.id === l.starts && !s.on);
        if (off) return h("div.msg.note", icon("warn", 14), h("span", l.text), starter(off, ".inline.wake"));
        // (they can be woken up for it, once)
        const room = this.room, wake = room ? (l.wake ?? []).flatMap((id) => people.get(id) ?? []).filter((p) => !awake(p)) : [];
        return h("div.msg.note", l.wake ? icon("moon", 14) : null, h("span", l.text), wake.map((p) => h("button.inline.wake", { onclick: (e: MouseEvent) => { (e.currentTarget as HTMLElement).remove(); ask.callIn(room!.id, p.id); } }, wake.length > 1 ? `Wake ${p.name}` : "Wake up")));
    }
    /** Whether that's the same one, who goes on. */
    private goesOn(l: Line): boolean { const p = this.prev; return !!p && p.from === l.from && p.to === l.to && p.in === l.in && l.at - p.at < 12 * MINUTE && sameDay(p.at, l.at); }
    /** One line up in the sky of a place: who, always as wide, for all the words to begin at the same distance; the words; and the
     *  time. One turn out of two is darker, all the way across. */
    private tiny(l: Line): HTMLElement {
        const you = l.from === "you", who = you ? undefined : people.get(l.from), goes = this.goesOn(l);
        if (!goes) this.odd = !this.odd;
        const el = h("div.msg.tiny", { class: `${you ? "from-you" : ""}${goes ? " more" : ""}${this.odd ? " odd" : ""}` },
            h("span.tiny-who", goes ? null : [who ? face(who, 20, l.mood) : h("i.nobody", l.from.startsWith("program:") ? icon("prompt", 14) : null), h("b.msg-name", { title: you ? "" : nameOf(l.from, l) }, you ? "You" : nameOf(l.from, l))]),
            h("div.tiny-said", l.to ? h("small.msg-to", icon("reply", 12), `to ${nameOf(l.to)}`) : null, l.text ? wordsOf(l) : null, l.files?.length ? attached(l.files, () => { if (this.near || this.follow) this.bottom(); }, l.text) : null),
            h("time", { title: when(l.at) === time(l.at) ? "" : when(l.at, false) }, time(l.at)));
        paint(el, who ? accentOf(who.species, who.coat) : "#8A8296", this.night);
        return el;
    }
    private said(l: Line): HTMLElement {
        const goes = this.goesOn(l), text = [l.shown ? this.draws(l) : l.text ? wordsOf(l) : null, l.files?.length ? attached(l.files, () => { if (this.near || this.follow) this.bottom(); }, l.text) : null];
        if (l.from === "you") return h("div.msg.you", { title: when(l.at) === time(l.at) ? time(l.at) : `${when(l.at)}, ${time(l.at)}`, data: { line: l.id ?? (l.n ? `${this.id.slice(5)}:${l.n}` : "") } }, l.to ? h("small.msg-to", icon("reply", 12), `to ${nameOf(l.to)}`) : null, text);
        const did = !l.did?.length ? null : l.did.length === 1 ? h("div.did", { html: inline(l.did[0]!) }) : h("details.did", h("summary", icon("right", 12), `Did ${l.did.length} things`), h("ul", l.did.map((d) => h("li", { html: inline(d) }))));
        if (l.from === "it") return h("div.msg.it", { class: l.onTheWay ? "on-the-way" : "", title: time(l.at), data: { line: l.id ?? "" } }, did, text, l.onTheWay ? null : h("div.msg-acts", button("Copy", "copy", (e) => { void navigator.clipboard.writeText(l.text); const b = e.currentTarget as HTMLElement; fill(b, icon("check")); setTimeout(() => fill(b, icon("copy")), 1400); })));
        const who = people.get(l.from), name = nameOf(l.from, l), to = l.to ? people.get(l.to) : undefined;
        const whom = this.between && l.to ? h("button.msg-whom", { type: "button", disabled: !to, onclick: () => home.show(l.to!) }, icon("right", 12), h("b.msg-name", to?.name ?? l.whom ?? nameOf(l.to))) : null;
        if (whom && to) paint(whom, accentOf(to.species, to.coat));
        const el = h("div.msg.it.named", { class: goes ? "more" : "" }, goes && (!who || !l.mood || l.mood === this.mood) ? null : who ? this.portrait(who, this.mood = l.mood) : h("span.tile.nobody", { style: { width: "36px", height: "36px" }, title: l.from.startsWith("program:") ? "A program on this computer" : "" }, l.from.startsWith("program:") ? icon("prompt", 17) : l.from.startsWith("chat:") ? icon("chat", 17) : null),
            h("div.msg-main", goes ? null : h("div.msg-who", h("b.msg-name", name), whom, h("time", time(l.at)), l.quiet ? h("span.quietly", { title: "In its terminal" }, "wrote") : null),
                did, text));
        paint(el, who ? accentOf(who.species, who.coat) : "#8A8296");
        return el;
    }
    /** Something to see, that an extension draws. In the small window there's only room for what it is. */
    private draws(l: Line): HTMLElement {
        if (!home.drawn) return h("p.msg-text", l.text, " ", h("button.inline", { onclick: () => home.show(this.where) }, "Open"));
        const d = home.drawn(l, (change) => { const { near } = this; change(); if (near || this.follow) this.bottom(); });
        this.drawn.push(d);
        return d.el;
    }
    /** The face that was drawn last next to what's said. Somebody who goes on only has another one there when that's not the same. */
    private mood: string | undefined;
    private portrait(p: Person, mood?: string): HTMLElement {
        const el = tile(p, 36, mood);
        el.title = `${p.name}${p.job ? `: ${p.job}` : ""}`;
        el.addEventListener("click", () => (home.view() === p.id ? home.card?.() : home.show(p.id)));
        el.addEventListener("contextmenu", (e) => { e.preventDefault(); if (home.personMenu) menu(home.personMenu(p), { x: e.clientX, y: e.clientY }); });
        home.lifts?.(el, p.id, () => people.get(p.id) ?? p);
        return el;
    }

    // ---------- what goes on now, just above the box ----------
    private update(): void {
        const { near, other: p, room, chat: c, person: who } = this;
        if (c) { const all = this.lines.querySelectorAll(".msg.it:not(.going)"); all.forEach((el, i) => el.classList.toggle("last", i === all.length - 1)); }
        redraws(this.el, () => {
            if (this.runs) fill(this.runs, ...(c ? runChips(c, picks(this.id), { live: c.live }) : who ? runChips(who, picks(this.id, this.chapter), { live: who.live, follows: true }) : []));
            fill(this.words, room ? this.inRoom(room) : p ? this.alone(p) : null);
        });
        this.cuts();
        this.goes();
        this.ring?.shows(p?.live.context ?? (p?.live.status === "asleep" ? this.was.context : null));
        if (this.perch) this.log.style.setProperty("--clear", `${this.perch.refresh()}px`);
        this.asked(p);
        for (const el of this.lines.querySelectorAll<HTMLElement>(".msg.you[data-line]")) {
            const id = el.dataset.line!;
            el.classList.toggle("waits", !!id && !!p?.live.waiting.includes(id));
        }
        if (this.chip && this.to && !room?.members.includes(this.to)) this.address(null);
        // (it may have another name since)
        const whom = who ?? (this.to ? people.get(this.to) : null);
        if (whom) this.reads(whom.name);
        // (somebody has given it another program, or it has fallen asleep)
        if (who && (who.harness !== this.on || (!awake(who) && this.up))) void this.weighs();
        this.up = !!who && awake(who);
        if (near) this.bottom();
    }
    private up = false;
    /** What it's doing now can only be clicked when there's more of it than what fits on its line. */
    private cuts(): void {
        const el = this.words.querySelector<HTMLButtonElement>(".now-what");
        if (el) el.disabled = !(this.whole ? el.offsetHeight > 1.5 * parseFloat(getComputedStyle(el).lineHeight) : el.scrollWidth > el.clientWidth);
    }
    /** What it has done so far, at the end of what's said, the way it's there afterwards. then: what it says now, which has all of
     *  that from here on. */
    private goes(then: HTMLElement | null = null): void {
        const { going: had, mood, prev } = this, did = this.past || this.place ? [] : this.other?.live.did ?? [], is = JSON.stringify(did);
        if (then) {
            const all = then.querySelector<HTMLDetailsElement>("details.did");
            if (all && this.open) all.open = true;
            this.open = false;
            this.given = is;
        } else if (this.given !== is) this.given = "";
        if (!did.length || this.given === is) { had?.remove(); this.going = null; return; }
        const last = `${is} ${prev?.at}`, ends = had && this.tail.previousElementSibling === had;
        if (ends && had.dataset.is === last) return;
        const el = this.said({ at: Date.now(), from: this.chat ? "it" : this.id, text: "", did }), all = el.querySelector<HTMLDetailsElement>("details.did"), was = had?.querySelector("details.did");
        this.mood = mood;
        // (where there are only more of them, it's still the same list: open, and with the focus, if it was)
        if (ends && all && was && had.dataset.is!.endsWith(`] ${prev?.at}`)) { for (const part of ["summary", "ul"]) was.querySelector(part)!.replaceChildren(...all.querySelector(part)!.childNodes); had.dataset.is = last; return; }
        had?.remove();
        el.classList.add("going");
        el.dataset.is = last;
        if (all) { all.open = this.open; all.addEventListener("toggle", () => { if (this.going === el) this.open = all.open; }); }
        this.tail.before(this.going = el);
    }
    /** What it asks, for as long as it asks that: it's only drawn once, however much goes on meanwhile. */
    private asks: { id: string; el: HTMLElement } | null = null;
    private asked(p: Other | null): void {
        const q = p?.live.ask;
        if (q?.id === this.asks?.id) return;
        const had = !!this.asks?.el.contains(document.activeElement);
        this.asks = p && q ? { id: q.id, el: this.question(p, q) } : null;
        fill(this.tail, this.asks?.el);
        // (whoever has just answered goes on writing: the next question isn't for the same key)
        if (had) this.box.focus();
    }
    private question(p: Other, q: Ask): HTMLElement {
        const say = (label: string, a: "yes" | "no" | "always", cls = "", title?: string): HTMLButtonElement => h("button.btn", { type: "button", class: cls, title, onclick: () => ask.answer(p.id, q.id, a) }, label) as HTMLButtonElement;
        const trust = q.kind === "trust", unchecked = q.kind === "unchecked", no = say("No", "no"), bare = (...all: HTMLButtonElement[]): HTMLElement => { ripens(q.id, all); return h("div.ask-buttons", all); };
        const row = (boxes: HTMLElement[], go: HTMLButtonElement, ...others: HTMLButtonElement[]): HTMLElement => { const el = bare(no); el.prepend(go, ...others); readFirst(q.id, boxes, go, others); return el; };
        if (q.kind === "choice") { const screen = h("div.ask-screen", q.detail); return h("div.msg.ask-card", h("p", h("b", q.what)), screen, choices(p.id, q, screen)); }
        const lines = (s: string, cls: string): HTMLElement[] => (s ? s.split("\n").map((l) => h("div", { class: cls }, l || " ")) : []);
        if (unchecked) return h("div.msg.ask-card", h("p", h("b", "Never ask? "), "Nothing will be checked."),
            bare(no, say("Never ask", "yes", "danger")));
        const diff = q.change ? h("div.ask-change", lines(q.change.before, "out"), lines(q.change.after, "in")) : null, said = q.detail ? h("div.ask-said", q.detail) : null, code = h("code", q.detail), those = (...all: (HTMLElement | null)[]): HTMLElement[] => all.filter((x) => x !== null);
        if (q.kind === "change") return h("div.msg.ask-card.to-change", h("p", h("b", `${q.what}?`)), q.picture ? sight(q.picture.drawing, q.picture.color) : null, said, diff,
            row(those(said, diff), say("Allow", "yes", "main")));
        return h("div.msg.ask-card",
            h("p", h("b", trust ? "Trust this folder? " : `${q.what}?`), trust ? "Files in it can run code." : null),
            h("div.ask-cmd", code), diff,
            row(those(code, diff), say(trust ? "Trust" : "Allow", "yes", "main"), ...(q.always ? [say(q.says ?? "Always", "always")] : [])));
    }
    private alone(p: Other): HTMLElement {
        const { status, line: doing, stuck, waiting, needs } = p.live, program = programOf(p.harness, "the program it runs on"), who = this.person;
        if (who && status === "asleep") return this.rests(who);
        // (its terminal comes up by itself: this is for whoever went back)
        if (needs === "terminal") return h("div.now-line.warn", icon("warn", 14), h("b", `${program} needs an answer`), h("span.grow"), h("button.btn.small.main", { onclick: () => home.terminal(p.id) }, "Show"));
        if (needs === "look") return h("div.now-line.warn", icon("warn", 14), h("b", `${program} may need an answer`), h("span.grow"), h("button.btn.small.main", { onclick: () => home.terminal(p.id) }, "Show"), this.stop(p));
        if (needs === "browser") return h("div.now-line.warn", icon("warn", 14), h("b", `Sign in to ${program} in your browser`), h("span.grow"), h("button.btn.small", { onclick: () => ask.signIn(p.id) }, "Open again"));
        // (it's being asked how, right above)
        if (p.live.ask?.kind === "choice") return h("div.now-line");
        if (needs === "sign-in") return h("div.now-line.warn", icon("warn", 14), h("b", `Not signed in to ${program}`), h("span.grow"), h("button.btn.small.main.sign-in", { onclick: () => ask.signIn(p.id) }, "Sign in"));
        // It should have got something by now, or have started. The reason is on its screen.
        if (stuck) return h("div.now-line.warn", icon("warn", 14), h("b", status === "starting" ? `${capital(p.name)} ${p.live.terminal ? "doesn't start" : "takes long to start"}` : `${capital(p.name)} hasn't got ${waiting.length > 1 ? "your messages" : "your message"}`), h("span.grow"),
            status === "starting" ? null : h("button.btn.small", { onclick: () => ask.again(p.id) }, "Send again"), p.live.terminal ? h("button.btn.small", { onclick: () => home.terminal(p.id) }, "Terminal") : null);
        if (status === "thinking" || status === "starting") return h("div.now-line", h("i.dots3"), this.now ? "Writing" : this.chat && status === "starting" ? "Starting" : doing, since(p), h("span.grow"), status === "thinking" ? this.stop(p) : null);
        if (status === "working") return h("div.now-line", h("i.dots3"), h("button.now-what", { type: "button", class: this.whole ? "whole" : "", title: uncoded(doing), html: inline(doing), onclick: (e: MouseEvent) => { const { near } = this; (e.currentTarget as HTMLElement).classList.toggle("whole", this.whole = !this.whole); if (near) this.bottom(); } }), since(p), h("span.grow"), this.stop(p));
        // (it may be waiting for that itself, and nothing else would show it)
        const enough = status === "idle" && p.rests, behind = status === "idle" ? p.live.behind : [], named = behind.filter(Boolean), more = behind.length - Math.min(2, named.length);
        return h("div.now-line", behind.length ? [icon("clock", 14), h("span.now-behind", { html: inline(named.length ? `In the background: ${[...named.slice(0, 2), ...(more > 0 ? [`${more} more`] : [])].join(" · ")}` : "Working in the background"), title: named.join("\n") })] : null, enough ? [h("span.grow"), h("button.chip.enough", { onclick: () => ask.rest(p.id) }, icon("moon", 13), "Put to sleep")] : null);
    }
    /** Nobody's in this one: what comes of it when they go on with it here, and the way to another one. */
    private rests(p: Person): HTMLElement {
        const { tokens } = this.was, says = !this.here && busy(p) ? elsewhere(p) : tokens ? `Carrying this over to ${programOf(p.harness)} will cost about ${inTokens(tokens)} tokens.` : null;
        return h("div.now-line", says ? h("span.now-cost", says) : null, h("span.grow"), this.blank || !home.anew ? null : h("button.chip.enough", { onclick: () => home.anew!(p.id) }, icon("plus", 13), "New conversation"));
    }
    private stop(p: Other): HTMLElement { return h("button.btn.small", { onclick: () => ask.interrupt(p.id) }, icon("stop", 14), "Stop"); }
    private inRoom(r: RoomInfo): (HTMLElement | null)[] {
        const there = members(r), busy = this.place ? [] : there.filter((p) => ["thinking", "working"].includes(p.live.status)), late = this.all ? [] : there.filter((p) => p.live.stuck);
        // (in a place, it asks in person. When there's no room for that, one at a time: they're standing right above)
        const asking = there.filter((p) => p.live.ask && !this.place?.shows(p.id)).slice(0, this.place ? 1 : undefined);
        return [
            !there.length && this.all ? h("div.now-line", icon("moon", 14), "Everybody's asleep") : !there.length && people.size ? h("div.now-line", "Nobody here", h("span.grow"), h("button.btn.small", { onclick: () => home.room?.(r) }, "Add…")) : null,
            ...asking.map((p, i) => { const q = p.live.ask!, first = ["unchecked", "choice"].includes(q.kind), says = (label: string, a: "yes" | "no", cls = ""): HTMLButtonElement => h("button.btn.small", { class: cls, onclick: () => ask.answer(p.id, q.id, a) }, label) as HTMLButtonElement, may = isShort(q) ? [says("Allow", "yes", "main"), says("No", "no")] : [];
                // (one that moves up when another one goes is under the mouse all of a sudden)
                if (may.length) ripens(`${q.id} ${i} of ${asking.length}`, may);
                return h("div.ask-bar", { data: { id: q.id } }, face(p, 22, "asking"), h("span", h("b", p.name), first ? " needs your OK" : [" asks: ", low(q.what), " ", brief(q)]),
                // (what goes with that one has to be read first)
                may.length ? may : h("button.btn.small", { onclick: () => home.show(p.id) }, "See")); }),
            late.length ? h("div.now-line.warn", icon("warn", 14), h("b", `${list(late.map((p) => p.name))} ${late.length > 1 ? "haven't" : "hasn't"} read this yet`), h("span.grow"), h("button.btn.small", { onclick: () => late.forEach((p) => ask.again(p.id)) }, "Send again"))
                : this.place ? null : this.all ? h("div.now-all", busy.map((p) => h("button.now-line", { type: "button", onclick: () => home.show(p.id) }, face(p, 18, "working"), h("b", p.name), h("span.now-one", { title: uncoded(p.live.line), html: inline(p.live.line) }), since(p))))
                : h("div.now-line", busy.length ? [h("i.dots3"), h("span.now-one", { title: busy.length > 1 ? "" : uncoded(busy[0]!.live.line), html: inline(busy.length > 1 ? `${list(busy.map((p) => p.name))} are busy` : `${busy[0]!.name}: ${busy[0]!.live.line.toLowerCase()}`) }), busy.length > 1 ? null : since(busy[0]!)] : null),
        ];
    }

    // ---------- who a message in a room is for ----------
    /** What the box says while it's empty: who reads what's written there. */
    private reads(who: string): void { const { text } = this.box, goes = this.other?.live.status === "asleep" && !this.chat && lines.get(this.where)?.some(isSaid), says = goes ? "Go on with this" : `Write to ${who}`; if (text.placeholder !== says) text.placeholder = text.ariaLabel = says; }
    private address(to: string | null): void {
        const p = to ? people.get(to) : null;
        this.to = p ? to : null;
        this.box.aim(this.to);
        fill(this.chip!, p ? [face(p, 18), h("span", p.name)] : [icon("everyone", 15), h("span", "Everyone")], icon("down", 12));
        this.reads(p ? p.name : "everyone");
        this.box.el.classList.toggle("aimed", !!p);
        if (p) paint(this.box.el, accentOf(p.species, p.coat)); else this.box.el.removeAttribute("style");
    }
    private aim(e: MouseEvent): void {
        const there = this.room ? members(this.room) : [], go = (id: string | null) => () => { this.address(id); this.box.focus(); };
        menu([{ label: "Everyone", icon: "everyone", act: go(null) }, "-",
            ...there.map((p) => ({ label: p.name, note: awake(p) ? null : "Asleep", face: face(p, 20, p.live.status), act: go(p.id) }))], near(e, { up: true }));
    }
}
