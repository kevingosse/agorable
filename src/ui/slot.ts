// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The page of an extension with all that there is around it: what's there instead when something is wrong, what it wants, in
// words, and what can be done with it. It's in Agorable's window (extensions.ts), and in the one that a page can have for
// itself (apart.ts).

import { fill, h, hasIcon, icon, list, menu, near, next } from "./dom.ts";
import type { Icon, Items, Where } from "./dom.ts";
import { around, Frame } from "./frames.ts";
import { ask, bridge, chatAt, extensions, isThere, people, rooms } from "./state.ts";
import { roomKey } from "../shared/types.ts";
import type { ExtensionInfo, Permissions, Started } from "../shared/types.ts";

export const get = (id: string | null): ExtensionInfo | null => extensions.find((x) => x.id === id) ?? null;
export const mark = (x: ExtensionInfo, size = 16): SVGSVGElement => icon((hasIcon(x.icon) ? x.icon : "puzzle") as Icon, size);
/** Something's the matter with it, and the user has to know. */
export const ails = (x: ExtensionInfo): boolean => (x.on && !!x.wrong) || x.more.length > 0;

// ---------- in words ----------

const NEEDS: Record<string, string> = {
    people: "See who's there, and what they're doing", read: "Read the rooms", talks: "Read your private conversations", post: "Write in the rooms", rooms: "Create and change rooms",
    write: "Write to your assistants", wake: "Wake them, and put them to sleep", tasks: "Run tasks on your plan", notify: "Notify you",
    finds: "See what you search for", program: "Run a program that can do anything you can", style: "Change how everything looks, questions too",
};
const WHEN: Record<Permissions, string> = { ask: "for Ask first", edits: "for Accept edits", auto: "for Auto", never: "for Never ask" };
/** The program it brings to run on, and all that it's started with: that's what decides whether it asks about anything. */
function runs(json: string): HTMLElement {
    const { command, env, levels } = JSON.parse(json) as Started, pairs = (x: Record<string, string | boolean>, is: string): string[] => Object.entries(x).map(([k, v]) => `${k}${is}${v}`);
    const how = [pairs(env, "=").join(" "), ...(Object.keys(WHEN) as Permissions[]).map((p) => { const l = levels[p], its = l ? [...l.args, ...pairs(l.env, "="), ...pairs(l.set, ": ")].join(" ") : ""; return its && `${its} ${WHEN[p]}`; })].filter(Boolean);
    return h("li.much", "Run ", h("code", command.join(" ")), ", which can do anything you can, and asks only when it wants to", how.length ? h("small", `With ${list(how)}`) : null);
}
/** What it wants, the way the user reads it. */
export function wants(all: string[]): HTMLElement {
    const tools = all.filter((w) => w.startsWith("tool:")).map((w) => w.slice(5).replaceAll("_", " ")), sites = all.filter((w) => w.startsWith("site:")).map((w) => w.slice(5).replace(/^(https|wss):\/\//, ""));
    const brings = all.filter((w) => w.startsWith("runs:")).map((w) => runs(w.slice(5))), said = [...all.flatMap((w) => NEEDS[w] ?? []), ...(sites.length ? [`Load from ${list(sites)}`] : []), ...(tools.length ? [`Give your assistants tools: ${list(tools)}`] : [])];
    return said.length || brings.length ? h("ul.x-wants", brings, said.map((s) => h("li", { class: s === NEEDS.program ? "much" : "" }, s))) : h("p.dim", "Nothing");
}

// ---------- having one made, or changed ----------

/** Puts something in the box of whoever made it. When nobody did, or they're gone, the user says who: anybody can, and so can
 *  somebody new, in a chat. */
export function tell(e: Event | HTMLElement | Where, by: string | null, text: string): void {
    const go = (id: string): void => around.draft(id, text);
    if (by && isThere(by)) return go(by);
    if (!people.size) return go("new");
    menu([{ title: "Ask" }, ...[...people.values()].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ label: p.name, act: () => go(p.id) })), "-", { label: "New chat", icon: "chat", act: () => go("new") }], "x" in e ? e : near(e));
}
/** One of them is asked to make Agorable run on something more. */
export const another = (at: Where): void => tell(at, null, "I'd like assistants to be able to run on ");
/** What it brings to run on isn't there: where to get it. Null: it is, or it brings nothing like that. */
export const lacking = (x: ExtensionInfo): HTMLElement | null => (x.runsOn && !x.runsOn.there ? h("button.inline", { type: "button", title: x.runsOn.site, onclick: () => { window.open(x.runsOn!.site, "_blank"); } }, "Get it") : null);
const maker = (x: ExtensionInfo): string | null => { const c = x.by && chatAt(x.by); return c ? `“${c.title}”` : x.by ? people.get(x.by)?.name ?? null : null; };
const fix = (x: ExtensionInfo, why: string, cls = ""): HTMLElement => h("button.btn.small", { class: cls, onclick: (e: MouseEvent) => tell(e, x.by, `“${x.name}” has stopped working. This is what it says:\n${why}`) }, maker(x) ? `Ask ${maker(x)} to fix it` : "Have it fixed…");
/** Where its page is as well: in some rooms, beside what's said there. Picking one leads there, and it's shown with that page. */
const itsRooms = (x: ExtensionInfo): Items => [{ title: "Rooms" }, ...[...rooms.values()].sort((a, b) => a.name.localeCompare(b.name)).map((r) => { const is = x.rooms.includes(r.id); return { label: r.name, check: is, act: () => { ask.pageInRoom(x.id, r.id, !is); if (!is) around.go(roomKey(r.id)); } }; })];
/** remove: asks whether it should be removed, where that can be asked. */
export function itsMenu(x: ExtensionInfo, remove?: () => void): Items {
    return [
        { label: "Ask for a change…", icon: "pencil", act: () => tell(document.querySelector<HTMLElement>(`[data-tab="${x.id}"]`) ?? document.body, x.by, `About “${x.name}”: `) },
        x.page ? { label: x.apart ? "Back to the tabs" : "Open in a window", icon: x.apart ? "home" : "out", act: () => ask.apartExtension(x.id, !x.apart) } : null,
        x.page && !x.view && x.on && rooms.size ? { label: "Show in rooms", icon: "place", more: true, act: () => next(itsRooms(x)) } : null,
        { label: "Reload", icon: "again", act: () => ask.againExtension(x.id) },
        { label: "Files", icon: "folder", act: () => bridge.openFolder("extension", x.id) },
        "-",
        x.on || x.more.length ? { label: "Turn off", icon: "close", act: () => ask.turnExtension(x.id, false) } : null,
        remove ? { label: "Remove…", icon: "trash", danger: true, act: remove } : null,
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
    private asks = false;
    // (it's also told when it's shown, or put away behind something else)
    private sight = new ResizeObserver(() => this.bare());
    constructor(id: string, place: "page" | "panel" | "view") { this.id = id; this.place = place; this.refresh(); this.sight.observe(this.el); }
    private bare(): void { undress(this, this.asks && this.el.checkVisibility()); }
    refresh(): void {
        const x = get(this.id);
        if (!x) return;
        // (without a way of its own to show a room, that's its page)
        const file = x[this.place] ?? x.page, is = JSON.stringify([x.version, x.on, x.more, x.wrong, file, this.stuck === x.version]);
        if (is === this.is) return;
        this.is = is;
        this.frame?.dispose();
        this.frame = null;
        this.asks = x.more.length > 0;
        this.bare();
        if (x.more.length) return fill(this.el, this.changed(x));
        if (x.wrong) return fill(this.el, this.wreck(x, `${x.name} has stopped working`, x.wrong));
        if (this.stuck === x.version) return fill(this.el, this.wreck(x, `${x.name} doesn't answer any more`, "Its page hangs."));
        const f = this.frame = new Frame(x.id, this.place, { file });
        f.onstuck = () => { this.stuck = x.version; this.refresh(); };
        fill(this.el, f.el);
    }
    dispose(): void { this.sight.disconnect(); undress(this, false); this.frame?.dispose(); this.el.remove(); }
    private wreck(x: ExtensionInfo, title: string, why: string): HTMLElement {
        return h("div.x-wreck", icon("warn", 24), h("b", title), h("pre", h("code", why)),
            h("div.offers", fix(x, why, "main"), h("button.btn.small", { onclick: () => { this.stuck = 0; ask.againExtension(x.id); } }, "Reload"), h("button.btn.small", { onclick: () => ask.turnExtension(x.id, false) }, "Turn off")));
    }
    private changed(x: ExtensionInfo): HTMLElement {
        return h("div.x-wreck.x-more", mark(x, 24), h("b", `${x.name} wants more`), wants(x.more), undressed(),
            h("div.offers", h("button.btn.small.main", { onclick: () => ask.turnExtension(x.id, true, x.more) }, "Allow"), h("button.btn.small", { onclick: () => bridge.openFolder("extension", x.id) }, "Files"), h("button.btn.small", { onclick: () => ask.turnExtension(x.id, false) }, "Turn off")));
    }
}

// ---------- what they change in the look of a window ----------

const asking = new Set<object>(), dressing = (): ExtensionInfo[] => extensions.filter((x) => x.on && x.style && !x.wrong);
/** Whether any look is on that isn't Agorable's own. */
export const dressed = (): boolean => dressing().length > 0;
/** No look is on while somebody's asked what an extension may do: one could hide some of that, or write something else in its
 *  place, and what's agreed to there may be able to do anything. who: what asks. */
export function undress(who: object, is: boolean): void {
    if (is) asking.add(who); else asking.delete(who);
    for (const el of document.head.querySelectorAll<HTMLLinkElement>("link[data-look-of]")) el.disabled = asking.size > 0;
}
/** Why the window looks different for a moment. */
export const undressed = (): HTMLElement | null => (dressed() ? h("p.dim", `Shown without the look of ${list(dressing().map((x) => x.name))}`) : null);
/** Puts that on, or takes it off again, as they come, go, and change. */
export function looks(): void {
    for (const x of extensions) look(x.id, x.on && x.style && !x.wrong ? x.version : null);
    for (const el of document.head.querySelectorAll<HTMLElement>("link[data-look-of]")) if (!get(el.dataset.lookOf!)) el.remove();
}
function look(id: string, version: number | null): void {
    const was = document.head.querySelector<HTMLLinkElement>(`link[data-look-of="${id}"]`);
    if (was?.dataset.version === String(version ?? "")) return;
    if (version === null) return was?.remove();
    // (the one before stays until this one is there, so that nothing blinks)
    document.head.append(h("link", { rel: "stylesheet", href: `/extension-style?id=${id}&v=${version}`, data: { lookOf: id, version: String(version) }, disabled: asking.size > 0, onload: () => was?.remove(), onerror: () => was?.remove() }));
}
