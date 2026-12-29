// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What was added to Agorable, where it's shown: tabs over the window, with what's to be seen at a glance at their end; a room
// seen another way, a line above the box, a part of a card, something to send along; an offer in a conversation, that says
// what it is and what it wants; its row in the settings. There's no bar as long as there's nothing to put in it: one tab isn't
// a choice.

import { button, fill, h, hasIcon, icon, list, menu, near } from "./dom.ts";
import type { Icon, Items } from "./dom.ts";
import type { Box } from "./composer.ts";
import { around, Frame, picked } from "./frames.ts";
import { owl } from "./look.ts";
import * as home from "./home.ts";
import * as sheets from "./sheets.ts";
import { ask, bridge, extensions, isThere, on, people, settings, unread } from "./state.ts";
import { partOf } from "../shared/parts.ts";
import { isPath } from "../shared/md.ts";
import type { ExtensionInfo, Line, Row, Spot } from "../shared/types.ts";

const WIDE = 320;
export const get = (id: string | null): ExtensionInfo | null => extensions.find((x) => x.id === id) ?? null;
const mark = (x: ExtensionInfo, size = 16): SVGSVGElement => icon((hasIcon(x.icon) ? x.icon : "puzzle") as Icon, size);
/** Something's the matter with it, and the user has to know. */
const ails = (x: ExtensionInfo): boolean => (x.on && !!x.wrong) || x.more.length > 0;
/** Those with a tab: a page, or something to say. */
export const tabs = (): ExtensionInfo[] => extensions.filter((x) => (x.on && x.page) || ails(x));

// ---------- in words ----------

const NEEDS: Record<string, string> = {
    people: "See who's there, and what they're doing", read: "Read what's said in the rooms", talks: "Read what's said in private, between you and your assistants", post: "Speak in the rooms, under its own name", rooms: "Make rooms, and change who's in them",
    write: "Write to your assistants", wake: "Wake them up, and put them to sleep", tasks: "Have tasks done by assistants of its own, on your plan", notify: "Tell you something when you're looking elsewhere",
    finds: "See what you look for in the search box, and add what it finds", program: "Run a program on this computer, that can do all that you can", style: "Change how Agorable looks",
};
/** What it wants, the way the user reads it. */
function wants(all: string[]): HTMLElement {
    const tools = all.filter((w) => w.startsWith("tool:")).map((w) => w.slice(5).replaceAll("_", " ")), sites = all.filter((w) => w.startsWith("site:")).map((w) => w.slice(5).replace(/^(https|wss):\/\//, ""));
    const said = [...all.flatMap((w) => NEEDS[w] ?? []), ...(sites.length ? [`Load things from ${list(sites)}`] : []), ...(tools.length ? [`Give your assistants something more they can do: ${list(tools)}`] : [])];
    return said.length ? h("ul.x-wants", said.map((s) => h("li", { class: s === NEEDS.program ? "much" : "" }, s))) : h("p.dim", "It can't see anything of yours.");
}

// ---------- having one made, or changed ----------

/** Puts something in the box of whoever made it. When nobody did, or they're gone, the user says who. */
function tell(e: Event | HTMLElement, by: string | null, text: string): void {
    const go = (id: string): void => { sheets.close(); home.draftTo(id, text); };
    if (by && people.has(by)) return go(by);
    if (people.size === 1) return go([...people.keys()][0]!);
    menu([{ title: "Ask" }, ...[...people.values()].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ label: p.name, note: p.job, act: () => go(p.id) }))], near(e));
}
export const create = (e: Event | HTMLElement): void => tell(e, null, "I'd like a page in Agorable that shows ");
const maker = (x: ExtensionInfo): string | null => (x.by ? people.get(x.by)?.name ?? null : null);
const fix = (x: ExtensionInfo, why: string, cls = ""): HTMLElement => h("button.btn.small", { class: cls, onclick: (e: MouseEvent) => tell(e, x.by, `“${x.name}” has stopped working. This is what it says:\n${why}`) }, maker(x) ? `Ask ${maker(x)} to fix it` : "Have it fixed");
export function itsMenu(x: ExtensionInfo): Items {
    return [
        { label: "Ask for a change…", note: maker(x) ? `${maker(x)} made it` : "Any of your assistants can do it", icon: "pencil", act: () => tell(document.querySelector<HTMLElement>(`[data-tab="${x.id}"]`) ?? document.body, x.by, `About “${x.name}”: `) },
        { label: "Load it again", icon: "again", act: () => ask.againExtension(x.id) },
        { label: "Look inside", note: "Its files", icon: "folder", act: () => bridge.openFolder("extension", x.id) },
        "-",
        x.on || x.more.length ? { label: "Turn it off", icon: "close", act: () => ask.turnExtension(x.id, false) } : null,
        { label: "Remove it…", icon: "trash", danger: true, act: () => sheets.removeExtension(x) },
    ];
}

// ---------- a page, and what's there instead ----------

/** One place of one extension: its page, or what's wrong with it. It follows what happens to it. */
export class Slot {
    readonly el = h("div.x-slot");
    readonly id: string;
    private place: "page" | "panel" | "view";
    private frame: Frame | null = null;
    private is = "";
    private stuck = 0;
    constructor(id: string, place: "page" | "panel" | "view") { this.id = id; this.place = place; this.refresh(); }
    refresh(): void {
        const x = get(this.id);
        if (!x) return;
        const is = JSON.stringify([x.version, x.on, x.more, x.wrong, x[this.place], this.stuck === x.version]);
        if (is === this.is) return;
        this.is = is;
        this.frame?.dispose();
        this.frame = null;
        if (x.more.length) return fill(this.el, this.changed(x));
        if (x.wrong) return fill(this.el, this.wreck(x, `${x.name} has stopped working`, x.wrong));
        if (this.stuck === x.version) return fill(this.el, this.wreck(x, `${x.name} doesn't answer any more`, "Its page is in the middle of something that never ends."));
        const f = this.frame = new Frame(x.id, this.place);
        f.onstuck = () => { this.stuck = x.version; this.refresh(); };
        fill(this.el, f.el);
    }
    dispose(): void { this.frame?.dispose(); this.el.remove(); }
    private wreck(x: ExtensionInfo, title: string, why: string): HTMLElement {
        return h("div.x-wreck", icon("warn", 24), h("b", title), h("p", "Everything else is fine. This is what it ran into:"), h("pre", h("code", why)),
            h("div.offers", fix(x, why, "main"), h("button.btn.small", { onclick: () => { this.stuck = 0; ask.againExtension(x.id); } }, "Load it again"), h("button.btn.small", { onclick: () => ask.turnExtension(x.id, false) }, "Turn it off")));
    }
    private changed(x: ExtensionInfo): HTMLElement {
        return h("div.x-wreck.x-more", mark(x, 24), h("b", `${x.name} has changed`), h("p", "It wants something more than before. It's off until you've said what you think of that."), wants(x.more),
            h("div.offers", h("button.btn.small.main", { onclick: () => ask.turnExtension(x.id, true) }, "All right"), h("button.btn.small", { onclick: () => bridge.openFolder("extension", x.id) }, "Look inside"), h("button.btn.small", { onclick: () => ask.turnExtension(x.id, false) }, "No, leave it off")));
    }
}

/** How a room can be seen, besides the ways there always are. */
export const ways = (): ExtensionInfo[] => extensions.filter((x) => x.view && (x.on || x.more.length));
export const shown = (as: string): (() => Slot) | null => { const x = ways().find((w) => partOf(w.id) === as); return x ? () => new Slot(x.id, "view") : null; };

// ---------- small ones, one after the other ----------

/** What all of them have for one place. Each stays as it is until its own files change: a frame that's moved begins again. */
class Each {
    readonly el: HTMLElement;
    private spot: Spot;
    private who: string | undefined;
    private around: (x: ExtensionInfo, f: Frame) => HTMLElement;
    private there = new Map<string, { version: number; frame: Frame; el: HTMLElement }>();
    /** around: what its frame goes in. who: whose card it's on. */
    constructor(el: HTMLElement, spot: Spot, around: (x: ExtensionInfo, f: Frame) => HTMLElement, who?: string) { this.el = el; this.spot = spot; this.around = around; this.who = who; this.refresh(); }
    refresh(): void {
        const now = extensions.filter((x) => x.on && x[this.spot] && !x.wrong);
        for (const [id, g] of this.there) if (!now.some((x) => x.id === id && x.version === g.version)) { g.frame.dispose(); g.el.remove(); this.there.delete(id); }
        for (const x of now) {
            if (this.there.has(x.id)) continue;
            const frame = new Frame(x.id, this.spot, this.who ? { who: this.who } : {}), el = this.around(x, frame);
            frame.onstuck = () => fill(frame.el, h("button.icon-btn", { type: "button", title: `${x.name} doesn't answer any more. Click to load it again`, onclick: () => ask.againExtension(x.id) }, icon("warn", 15)));
            frame.el.addEventListener("contextmenu", (e) => { e.preventDefault(); menu(itsMenu(x), { x: e.clientX, y: e.clientY }); });
            this.there.set(x.id, { version: x.version, frame, el });
            this.el.append(el);
        }
    }
    dispose(): void { for (const g of this.there.values()) g.frame.dispose(); this.there.clear(); this.el.remove(); }
}
/** As high as what's in it, and gone when that's nothing. */
function asHigh(f: Frame, el: HTMLElement, most: number, grows = (change: () => void): void => change()): HTMLElement {
    const i = f.el.firstElementChild as HTMLElement;
    const is = (high: number): void => { i.style.height = `${Math.min(most, high)}px`; el.classList.toggle("x-none", !high); el.inert = !high; };
    is(0);
    f.onfit = (_, high) => grows(() => is(high));
    return el;
}
/** What they say above the box, about what goes on in that conversation. */
export const above = (grows: (change: () => void) => void): Each => new Each(h("div.x-lines"), "line", (_, f) => asHigh(f, f.el, 160, grows));
/** Their parts of somebody's card. */
export const onCard = (who: string): Each => new Each(h("div.card-body.x-parts"), "card", (x, f) => asHigh(f, h("section", h("h3", x.name), f.el), 640), who);

/** One of its rows was clicked, in the list or in what was found: that leads to a conversation, or to its page. */
export function follow(ext: string, r: Row): void {
    picked.set(ext, r.id);
    ask.extensionRow(ext, r.id);
    if (r.go && isThere(r.go)) home.show(r.go); else if (get(ext)?.page) home.tab(ext);
}

// ---------- the tabs ----------

export class Bar {
    readonly el = h("header.topbar", { data: { drag: "" }, hidden: true });
    private tabs = h("div.top-tabs", { role: "tablist" });
    private glances = new Each(h("div.top-end"), "glance", (_, f) => {
        const i = f.el.firstElementChild as HTMLElement;
        i.style.width = `${WIDE}px`;
        f.onfit = (w) => { i.style.width = `${Math.max(16, Math.min(WIDE, w))}px`; f.el.classList.add("fits"); };
        return f.el;
    });
    private was = "";
    private at: () => string | null;

    /** at: which tab is shown. */
    constructor(at: () => string | null) {
        this.at = at;
        this.el.append(this.tabs, this.glances.el);
        on("extensions unread cast look", () => this.dress());
        this.dress();
    }
    dress(): void {
        const all = tabs(), shown = all.length > 0 || extensions.some((x) => x.on && x.glance && !x.wrong);
        if (this.el.hidden === shown) this.el.hidden = !shown;
        document.documentElement.toggleAttribute("data-tabs", shown);
        if (!shown) this.was = "";
        this.glances.refresh();
        if (!shown) return;
        const n = [...unread.values()].reduce((a, b) => a + b, 0), at = this.at(), is = JSON.stringify([at, n, settings.title, settings.owl, all.map((x) => [x.id, x.name, x.icon, x.count, ails(x)])]);
        // (drawn again only if it isn't the same: a click that began on a tab still ends on it)
        if (is === this.was) return;
        this.was = is;
        const tab = (id: string | null, pic: Node, name: string, count: number, more: Items | null): HTMLElement => h("button.top-tab", { role: "tab", "aria-selected": String(at === id), class: at === id ? "on" : "", data: { tab: id ?? "" }, onclick: () => home.tab(id), oncontextmenu: (e: MouseEvent) => { e.preventDefault(); if (more) menu(more, { x: e.clientX, y: e.clientY }); } }, pic, h("span", name), count ? h("i.unread", String(count)) : null);
        fill(this.tabs, tab(null, owl(), settings.title || "Agorable", n, null), all.map((x) => tab(x.id, ails(x) ? icon("warn", 15) : mark(x), x.name, x.wrong ? 0 : x.count, itsMenu(x))),
            button("Something more", "plus", create));
    }
}

// ---------- more of a glance, under it; and what they have for the box, over it ----------

let popped: { el: HTMLElement; frame: Frame; from: Frame | HTMLElement; file: string; at: number } | null = null, last = { from: null as Frame | HTMLElement | null, at: 0 };
export function unpop(): void { if (!popped) return; last = { from: popped.from, at: Date.now() }; popped.frame.dispose(); popped.el.remove(); popped = null; }
around.popover = (from, file, width) => {
    // (asked for again, it goes away. And the click that asks for it may have closed it already)
    if (last.from === from && Date.now() - last.at < 400) return;
    const again = popped?.from === from && popped.file === file;
    unpop();
    if (again) return;
    const x = get(from.id);
    if (!x || from.place !== "glance") throw new Error("A popover is only for a glance.");
    pop(new Frame(from.id, "popover", { file }), from, file, width || 320);
};
/** Next to what it was asked for from: under it, or over it when that's far down. */
function pop(f: Frame, from: Frame | HTMLElement, file: string, width: number): void {
    const r = (from instanceof Frame ? from.el : from).getBoundingClientRect(), up = r.top > innerHeight / 2, wide = Math.max(160, Math.min(innerWidth - 20, width)), i = f.el.firstElementChild as HTMLElement;
    const el = h("div.x-bubble", { style: { width: `${wide}px`, ...(up ? { bottom: `${innerHeight - r.top + 7}px` } : { top: `${r.bottom + 7}px` }), left: `${Math.max(8, Math.min(up ? r.left : r.right - wide, innerWidth - wide - 8))}px` } }, f.el);
    f.onfit = (_, high) => { i.style.height = `${Math.min(high, (up ? r.top : innerHeight - r.bottom) - 24)}px`; el.classList.add("fits"); };
    f.onclose = f.onstuck = unpop;
    popped = { el, frame: f, from, file, at: Date.now() };
    document.body.append(el);
    i.focus();
}
/** What they have to send along: each opens a page over the box, where the user picks that. at: the button it was asked for with. */
export const brings = (at: HTMLElement, box: Box): Items => extensions.filter((x) => x.on && x.attach && !x.wrong).map((x) => ({
    label: `${x.name}…`, note: x.what, icon: (hasIcon(x.icon) ? x.icon : "puzzle") as Icon, act: () => {
        unpop();
        const f = new Frame(x.id, "attach");
        f.onattach = async ({ text, files }) => {
            // (what it has made has no place on the disk yet)
            const all = await Promise.all((Array.isArray(files) ? files : files ? [files] : []).map((it: unknown) => {
                const { name, text: words, data } = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
                if (typeof it === "string") { if (!isPath(it)) throw new Error(`"${it}" isn't a full path.`); return it; }
                if (typeof words !== "string" && typeof data !== "string") throw new Error('Each of "files" is a full path, or { name, text }, or { name, data } with data in base 64.');
                return ask.keepFile(String(name || "file.txt"), typeof data === "string" ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : new TextEncoder().encode(words as string));
            }));
            box.tray.add(all);
            if (typeof text === "string" && text) { box.text.value = [box.text.value, text].filter(Boolean).join("\n"); box.text.dispatchEvent(new Event("input")); }
            unpop();
            box.focus();
        };
        pop(f, at, "", 340);
    },
}));
document.addEventListener("pointerdown", (e) => { if (popped && !popped.el.contains(e.target as Node)) unpop(); }, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") unpop(); });
// (a click in another frame never gets here: the window only sees that something else has the keyboard. And it can see that of the
// click that has just opened it once it's open: then the keyboard is for what was opened)
window.addEventListener("blur", () => setTimeout(() => { if (popped && !popped.el.contains(document.activeElement)) if (Date.now() - popped.at < 300) popped.el.querySelector("iframe")!.focus(); else unpop(); }));
on("extensions", () => { if (popped && (get(popped.frame.id)?.version !== popped.frame.version || !get(popped.frame.id)?.on)) unpop(); });

// ---------- an offer, in the conversation with whoever made it ----------

/** What it can add, in words. The first of those that it has is what's shown of it. */
const ADDS: [Spot, string][] = [["page", "a tab at the top"], ["view", "another way to see a room"], ["glance", "something at the end of the tabs"], ["panel", "a panel beside a conversation"], ["line", "a line above the box"], ["card", "a part on each card"], ["attach", "something more to send along"]];
export class Offer {
    readonly el = h("section.msg.x-offer");
    readonly id: string;
    private frame: Frame | null = null;
    private is = "";
    constructor(id: string) { this.id = id; this.refresh(); }
    dispose(): void { this.frame?.dispose(); }
    refresh(): void {
        const x = get(this.id), is = JSON.stringify(x && { ...x, count: 0, runs: false });
        if (is === this.is) return;
        this.is = is;
        this.frame?.dispose();
        this.frame = null;
        const settled = !x || x.no || x.on;
        this.el.classList.toggle("settled", settled);
        if (!x) return fill(this.el, icon("close", 13), h("span", "It isn't there any more"));
        if (x.on) return fill(this.el, icon("check", 13), h("span", `${x.name} is on`), x.page ? h("button.inline", { onclick: () => home.tab(x.id) }, "Show it") : null, h("button.inline", { onclick: () => ask.turnExtension(x.id, false) }, "Turn it off"));
        if (x.no) return fill(this.el, icon("close", 13), h("span", `${x.name} is off`), h("button.inline", { onclick: () => ask.turnExtension(x.id, true) }, "Turn it on"));
        const adds = ADDS.filter(([spot]) => x[spot]), shows = adds[0]?.[0] ?? null, where = [...adds.map(([, words]) => words), x.rows ? `“${x.rows.title}” in the list` : "", x.finds ? `“${x.finds}” in the search` : "", x.style ? "another look" : ""].filter(Boolean);
        if (shows && !x.wrong) {
            const f = this.frame = new Frame(x.id, shows), i = f.el.firstElementChild as HTMLElement;
            f.el.inert = true;
            if (shows === "glance") { i.style.width = `${WIDE}px`; f.onfit = (w) => { i.style.width = `${Math.min(WIDE, w)}px`; }; }
            if (["line", "card", "attach"].includes(shows)) f.onfit = (_, high) => { i.style.height = `${Math.max(24, Math.min(270, high))}px`; };
        }
        fill(this.el, h("header", mark(x, 18), h("b", x.name), where.length ? h("span.dim", `Adds ${list(where)}`) : null), x.what ? h("p", x.what) : null, this.frame ? h("div.x-preview", { data: { place: shows! } }, this.frame.el) : null,
            x.wrong ? h("p.wrong", x.wrong) : [h("h4", x.more.length ? "It wants more than before" : "What it wants"), wants(x.more.length ? x.more : x.wants)],
            h("div.offers", h("button.btn.small.main", { disabled: !!x.wrong, onclick: () => ask.turnExtension(x.id, true) }, "Add it"), h("button.btn.small", { onclick: () => bridge.openFolder("extension", x.id) }, "Look inside"), h("button.btn.small", { onclick: () => ask.turnExtension(x.id, false) }, "No")));
    }
}

// ---------- something it has drawn, in a conversation ----------

const HIGH = 640, heights = new Map<string, number>();
/** What a tool has answered, drawn by one of its pages. A long conversation can have many of those: each is only there while it's
 *  about to be seen, and leaves its room behind when it goes. */
export class Drawn {
    readonly el = h("figure.x-drawn");
    private what: NonNullable<Line["shown"]>;
    private text: string;
    private key: string;
    private grows: (change: () => void) => void;
    private room = h("div.x-drawing");
    private frame: Frame | null = null;
    private near = false;
    private is = "";
    private high = 0;
    private begun = 0;
    /** How long it has before that: it's very likely to be as big again as it was, however busy the computer is. */
    private time = 700;
    private later: ReturnType<typeof setTimeout> | undefined;
    private seen: IntersectionObserver;
    constructor(l: Line, grows: (change: () => void) => void) {
        this.what = l.shown!;
        this.text = l.text;
        this.key = `${l.at}/${l.from}`;
        this.grows = grows;
        this.tall(heights.get(this.key) ?? 120);
        this.seen = new IntersectionObserver(([e]) => { this.near = !!e?.isIntersecting; this.refresh(); }, { scrollMargin: "900px" } as IntersectionObserverInit);
        this.refresh();
        this.seen.observe(this.el);
    }
    dispose(): void { clearTimeout(this.later); this.seen.disconnect(); this.frame?.dispose(); }
    private tall(high: number): void { this.high = high; this.room.style.height = `${high}px`; }
    /** (a page has nothing in it yet when it begins, and what's below would jump up and down again: it only gets smaller once it
     *  has had the time to draw itself) */
    private fits(high: number): void {
        clearTimeout(this.later);
        this.begun ||= Date.now();
        const left = this.begun + this.time - Date.now();
        if (high < this.high && left > 0) { this.later = setTimeout(() => this.fits(high), left); return; }
        heights.set(this.key, high);
        if (high !== this.high) this.grows(() => this.tall(high));
    }
    refresh(): void {
        const x = get(this.what.ext), there = !!x?.on && !x.wrong, is = JSON.stringify([there, x?.version, this.near]);
        if (is === this.is) return;
        this.is = is;
        clearTimeout(this.later);
        this.frame?.dispose();
        this.frame = null;
        if (!there) return this.grows(() => fill(this.el, h("p.x-gone", icon("puzzle", 14), h("b", this.text), h("span.dim", `${this.what.name} drew that, and it isn't on.`))));
        if (this.near) {
            const f = this.frame = new Frame(this.what.ext, "answer", { file: this.what.file, data: this.what.data });
            this.begun = 0;
            this.time = heights.has(this.key) ? 4000 : 700;
            f.onfit = (_, high) => this.fits(Math.max(24, Math.min(HIGH, high)));
            f.onstuck = () => fill(this.room, h("p.x-gone", icon("warn", 14), "It doesn't answer any more.", h("button.inline", { onclick: () => ask.againExtension(this.what.ext) }, "Load it again")));
            fill(this.room, f.el);
        } else fill(this.room);
        this.el.ariaLabel = this.text;
        if (this.room.parentElement !== this.el) fill(this.el, this.room);
    }
}

// ---------- in the settings ----------

export function rows(): HTMLElement[] {
    return [
        h("h3.set-title", "Added to Agorable"),
        ...extensions.map((x) => h("div.set-row.ext", { data: { ext: x.id } }, h("span.x-mark", mark(x)), h("span", h("b", x.name), h("small", { class: ails(x) ? "bad" : "" }, x.wrong ? "It has stopped working" : x.more.length ? "It wants more than before" : x.what || "It doesn't say what it's for")),
            h("button.switch", { role: "switch", "aria-checked": String(x.on), "aria-label": x.name, onclick: () => (x.on ? ask.turnExtension(x.id, false) : sheets.turnOn(x)) }, h("i")),
            h("button.icon-btn", { "aria-label": `More about ${x.name}`, onclick: (e: MouseEvent) => menu(itsMenu(x), near(e, { right: true })) }, icon("dots", 16)))),
        h("div.set-row", h("span", h("b", extensions.length ? "Something more" : "A page of your own, another look…"), h("small", "Say what you'd like, and one of your assistants makes it")), h("button.btn.small", { disabled: !people.size, onclick: create }, "Ask")),
    ];
}
/** What the user agrees to, when it's turned on from there. */
export const agrees = (x: ExtensionInfo): HTMLElement => h("div", x.what ? h("p", x.what) : null, h("h4", "What it wants"), wants(x.wants));
