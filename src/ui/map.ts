// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The places where something can be added, drawn over the window as it is. To see what's possible without having to know a word
// for any of it: the user points at where they'd like something, and says what.

import { closeMenus, fill, h, icon, low } from "./dom.ts";
import type { Icon } from "./dom.ts";
import * as home from "./home.ts";
import * as sheets from "./sheets.ts";
import { tell } from "./slot.ts";
import { mac, roomAt, rooms } from "./state.ts";
import { roomKey } from "../shared/types.ts";

interface Box { x: number; y: number; w: number; h: number }
/** what: once it's pointed at. ask: how a request for it begins. tag: where its name would rather be. */
interface Place { name: string; what: string; like: string; ask: string; tag?: string; at(): Box | null }

const $ = (what: string): HTMLElement | null => document.querySelector<HTMLElement>(what);
const box = (el: HTMLElement | null, pad = 3): Box | null => { const r = el?.getBoundingClientRect(); return r?.width && r.height ? { x: r.x - pad, y: r.y - pad, w: r.width + pad * 2, h: r.height + pad * 2 } : null; };
/** Only so much of it, at its right or at its foot. */
const end = (r: Box | null, w: number): Box | null => r && { ...r, x: Math.max(r.x, r.x + r.w - w), w: Math.min(w, r.w) };
const foot = (r: Box | null, hh: number): Box | null => r && { ...r, y: Math.max(r.y, r.y + r.h - hh), h: Math.min(hh, r.h) };

const PLACES: Record<string, Place> = {
    page: { name: "A page", what: "A tab, with a number if it counts something, and the whole window. It can be about anything, and can have a window of its own.", like: "What people report about a project, the garden month by month", ask: "I'd like a page in Agorable that shows ", tag: "below", at: () => box($(".top-tabs"), 0) },
    glance: { name: "At a glance", what: "Something small that's always there. A click can open the rest.", like: "How much is left of your plans, the next appointment", ask: "At the top of the window, always show me ", tag: "before", at: () => { const r = box($(".topbar"), 0), to = $(".top-end")?.getBoundingClientRect().right; return r && to ? { x: to - 74, y: r.y + r.h / 2 - 16, w: 74, h: 32 } : null; } },
    finds: { name: "The search", what: "More that it finds, for what you type.", like: "Your notes, a recipe", ask: "In the search box, I'd like to find ", tag: "after", at: () => box($(".side .starters .box")) ?? box($('.side .starters [title^="Search"]')) },
    rows: { name: "The list", what: "Rows of its own, among the others. They lead to a page, or to a conversation.", like: "What runs and what doesn't, your projects", ask: "In the list at the left, I'd like ", tag: "inside", at: () => foot(box($(".side-list"), -6), 92) },
    view: { name: "A room, seen another way", what: "Next to Chat and Place. What's said there stays beside it.", like: "A board of who does what, a map", ask: "Next to Chat and Place, I'd like to see a room as ", tag: "before", at: () => box($(".head .shown-as")) },
    answer: { name: "In what's said", what: "What comes back, drawn instead of written: something to look at, or to click.", like: "Three flights to choose from, a chart", ask: "When you give me a list of things to choose from, show it as ", at: () => { const log = box($(".talk-log"), -14), all = [...document.querySelectorAll<HTMLElement>(".talk-log .msg:not(.you, .note)")], last = box(all.at(-1) ?? null, 4); return log && last && last.y > log.y + 20 && last.y + last.h < log.y + log.h ? { ...last, w: Math.min(last.w, 520) } : log && { x: log.x, y: log.y + log.h * 0.62, w: Math.min(log.w * 0.6, 420), h: 84 }; } },
    line: { name: "Above the box", what: "A line about what's going on, while it's going on.", like: "The tests, one by one", ask: "Above the box, while somebody works, show me ", tag: "above", at: () => { const r = box($(".talk-foot .composer"), 0); return r && { ...r, y: r.y - 36, h: 29 }; } },
    attach: { name: "Behind the paperclip", what: "Something more to send along with what you say.", like: "A page of your notes, the last picture you took", ask: "Behind the paperclip of the box, I'd like ", tag: "after", at: () => box($(".pane .add-file"), 2) },
    panel: { name: "A panel beside it", what: "Next to the conversation, where somebody's card goes.", like: "What has changed in a project, file by file", ask: "Next to what's said, I'd like a panel with ", tag: "inside", at: () => { const r = end(box($(".pane"), 0), 210), f = box($(".talk-foot"), 0); return r && f && innerWidth - f.x > 620 ? { x: r.x, y: r.y + 74, w: r.w - 12, h: Math.min(420, f.y - r.y - 112) } : null; } },
};
/** What has no place in this window, or none that can be seen now. */
const MORE: [Icon, string, string][] = [
    ["clock", mac ? "In the menu bar" : "Next to the clock", `${mac ? "In the menu bar" : "Next to the clock"}, also when the window is closed, show me `], ["card", "On their cards", "On the card of each assistant, show me "], ["bolt", "Something they can do", "I'd like my assistants to be able to "],
    ["bell", "When something happens", "Each time that "], ["brush", "Colours, and how it all looks", "I'd like Agorable to look "], ["heart", "Mascots and places", "I'd like a mascot that looks like "],
    ["prompt", "Another program to run on", "I'd like assistants to be able to run on "],
];

let open: { el: HTMLElement } | null = null;
export function close(): void { if (!open) return; open.el.remove(); open = null; home.whole(false); }

/** Over a room if there's one: that's what has the most of them in it. */
export async function show(): Promise<void> {
    close();
    closeMenus();
    sheets.close();
    const all = [...rooms.values()], r = roomAt(home.view()) ?? all.find((x) => x.view === "chat") ?? all[0];
    if (r) home.show(roomKey(r.id)); else home.tab(null);
    home.whole(true);
    await new Promise((done) => setTimeout(done, 90));
    draw();
}
function draw(): void {
    const all = Object.entries(PLACES).flatMap(([k, p]) => { const at = p.at(); return at ? [{ k, p, at }] : []; }), hidden: [Icon, string, string][] = [...Object.entries(PLACES).filter(([k]) => !all.some((x) => x.k === k)).map(([, p]): [Icon, string, string] => ["puzzle", p.name, p.ask]), ...MORE];
    const about = h("div.map-about"), marks = new Map<string, HTMLElement>(), asks = (e: MouseEvent, words: string): void => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); close(); tell({ x: r.left, y: r.bottom + 5 }, null, words); };
    const point = ({ k, p }: { k: string; p: Place }): void => {
        for (const [is, m] of marks) m.classList.toggle("on", is === k);
        fill(about, h("b", p.name), h("p", p.what), h("p.dim", `Such as: ${low(p.like)}`), h("button.btn.small.main", { onclick: (e: MouseEvent) => asks(e, p.ask) }, "Ask for something there…"),
            h("div.map-more", h("small", "And what isn't seen here"), h("div.chips", hidden.map(([i, name, words]) => h("button.chip", { onclick: (e: MouseEvent) => asks(e, words) }, icon(i, 13), name)))));
    };
    // (the window goes darker, except where the places are)
    const path = ({ x, y, w, h: hh }: Box): string => `M${x} ${y}h${w}v${hh}h${-w}z`, whole = path({ x: 0, y: 0, w: innerWidth, h: innerHeight }), shade = h("div.map-shade");
    shade.innerHTML = `<svg width="${innerWidth}" height="${innerHeight}" aria-hidden="true"><mask id="map-holes"><path fill="#fff" d="${whole}"/><path fill="#000" d="${all.map(({ at }) => path(at)).join("")}"/></mask><path mask="url(#map-holes)" d="${whole}"/></svg>`;
    const el = h("div.map", { role: "dialog", "aria-label": "The places where something can be added", onpointerdown: (e: Event) => { if (e.target === el || shade.contains(e.target as Node)) close(); } }, shade);
    for (const x of all) {
        const m = h("button.map-place", { style: { left: `${x.at.x}px`, top: `${x.at.y}px`, width: `${x.at.w}px`, height: `${x.at.h}px` }, data: { place: x.k }, "aria-label": x.p.name, onpointerenter: () => point(x), onfocus: () => point(x), onclick: (e: MouseEvent) => asks(e, x.p.ask) }, h("b", x.p.name));
        marks.set(x.k, m);
        el.append(m);
    }
    el.append(about);
    document.body.append(el);
    open = { el };
    // (each name takes the first spot that's in the window, and not over another one, or over another place)
    const taken: { of: string | null; r: Box }[] = all.map(({ k, at }) => ({ of: k, r: at })), rect = (x: HTMLElement): Box => box(x, 0)!;
    const shared = (a: Box, b: Box): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    for (const { k, p, at } of all) {
        const b = marks.get(k)!.firstElementChild as HTMLElement, spots = [p.tag, at.h > 60 ? "inside" : "", "above", "above-end", "below", "below-end", "after", "before"].filter(Boolean) as string[];
        const put = (spot: string): Box => { b.className = spot; return rect(b); };
        const free = (r: Box): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= innerWidth && r.y + r.h <= innerHeight && !taken.some((o) => o.of !== k && shared(o.r, r));
        taken.push({ of: null, r: put(spots.find((s) => free(put(s))) ?? spots[0]!) });
    }
    if (all[0]) { point(all[0]); marks.get(all[0].k)!.focus({ preventScroll: true }); }
    // (what it says goes on what's shown at the right, over as little as it can of what's marked: in a small window, wider and less high)
    const pane = rect($(".pane")!), within = (v: number, size: number, room: number): number => Math.max(10, Math.min(v, room - size - 10));
    const around = (middle: number): number[] => Array.from({ length: 31 }, (_, i) => middle + 0.02 * Math.ceil(i / 2) * (i % 2 ? 1 : -1));
    let best = { x: 0, y: 0, over: Infinity, wide: false };
    for (const wide of [false, true]) {
        if (!best.over) break;
        about.classList.toggle("wide", wide);
        const { offsetWidth: w, offsetHeight: hh } = about;
        for (const y of around(0.42)) for (const x of around(0.5)) {
            const at = { x: within(pane.x + pane.w * x - w / 2, w, innerWidth), y: within(pane.y + pane.h * y - hh / 2, hh, innerHeight) }, over = taken.reduce((n, o) => n + shared(o.r, { ...at, w, h: hh }), 0);
            if (over < best.over) best = { ...at, over, wide };
        }
    }
    about.classList.toggle("wide", best.wide);
    Object.assign(about.style, { left: `${best.x}px`, top: `${best.y}px` });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) { e.stopPropagation(); close(); } }, true);
window.addEventListener("resize", close);
