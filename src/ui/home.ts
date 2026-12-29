// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The right side of the window: a conversation, somebody who's asleep, everybody there is, or where it all begins; and
// somebody's card next to it, if it's asked for.

import { button, closeMenus, fill, h, hasIcon, icon, list, menu, near } from "./dom.ts";
import type { Icon, Items } from "./dom.ts";
import { stamp, tile } from "./look.ts";
import { draft } from "./composer.ts";
import { asleep, beginning, everybody } from "./pages.ts";
import { Card } from "./card.ts";
import { Bar, get, Slot, tabs } from "./extensions.ts";
import { around, moved } from "./frames.ts";
import * as sheets from "./sheets.ts";
import * as side from "./side.ts";
import { ask, awake, bridge, extensions, guests, harnesses, lines, mac, members, on, people, read, rooms, unread, whatIsRead } from "./state.ts";
import type { Person } from "./state.ts";
import { Talk } from "./talk.ts";
import { Shell } from "./term.ts";

/** What fills the right side, under its head. */
export interface Page { el: HTMLElement; focus?(): void; refresh?(): void; dispose?(): void }

let app: HTMLElement, main: HTMLElement, head: HTMLElement, bar: Bar;
let at = "new", kind: "talk" | "asleep" | "terminal" | "other" = "other", page: Page | null = null, about: Card | null = null, wantsCard = false;
/** The tab that's in front, when it isn't Agorable itself; and the pages that have been opened, which go on out of sight. */
let front: string | null = null;
/** Whose terminal came up by itself, because the program has something for the user to do there. It goes away by itself too. */
let shown: string | null = null;
const pages = h("div.x-pages", { hidden: true }), opened = new Map<string, Slot>();
/** A panel of an extension, beside the conversation. */
let beside: { slot: Slot; el: HTMLElement } | null = null;

export const view = (): string => at;
const person = (): Person | null => people.get(at) ?? null;
const room = () => (at.startsWith("room:") ? rooms.get(at.slice(5)) ?? null : null);

export function build(root: HTMLElement): void {
    head = h("header.head", { data: { drag: "" } });
    main = h("main.pane");
    app = h("div.app", side.build(), main);
    bar = new Bar(() => front);
    root.append(h("div.window", bar.el, app, pages));
    around.where = () => (person() || room() ? at : null);
    around.go = (where) => { if (!people.has(where) && !rooms.has(where.slice(5))) throw new Error(`There's no conversation called "${where}".`); show(where); };
    around.draft = (to, text) => { if (!people.has(to) && !rooms.has(to.slice(5))) throw new Error(`There's no conversation called "${to}".`); draftTo(to, text); };
    on("extensions", follow);
    whatIsRead((where) => where === at && !front && kind === "talk" && document.hasFocus());
    window.addEventListener("focus", () => { if (kind === "talk" && !front) read(at); });
    on("cast", () => {
        // (whoever was shown may be gone, and the first one may just have come)
        if ((at !== "new" && at !== "all" && !person() && !room()) || (at === "new" && people.size)) return open(first());
        dressHead();
        page?.refresh?.();
    });
    on("person", (id) => {
        if (id !== at) return room()?.members.includes(id) ? dressHead() : undefined;
        const p = person();
        if (!p) return;
        // Its page gives way to the conversation when it wakes up. The other way round, what it said last stays there to be read.
        if ((kind === "asleep" && awake(p)) || (kind === "terminal" && !p.live.terminal)) return open(at, "talk");
        if (p.live.needs === "terminal" && shown !== id) { shown = id; if (kind !== "terminal") return open(id, "terminal"); }
        if (p.live.needs !== "terminal" && shown === id) { shown = null; if (kind === "terminal") return open(id, "talk"); }
        dressHead();
    });
    on("look", () => { if (kind === "asleep" || kind === "other") open(at); else dressHead(); });
    on("error", (text) => toast(text));
    bridge.problem(toast);
    bridge.go((where, begun) => {
        const to = where !== null && (people.has(where) || rooms.has(where.slice(5))) ? where : at;
        if (begun && (begun.text || begun.files.length) && (people.has(to) || rooms.has(to.slice(5)))) { tab(null); draft(to, begun.text, begun.files); open(to); } else if (to === where) show(to);
    });
    window.addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "b" && (mac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && kind !== "terminal") { e.preventDefault(); side.fold(); } });
    const last = localStorage.getItem("at") ?? "";
    open(people.has(last) || rooms.has(last.slice(5)) ? last : first());
    follow();
    tab(localStorage.getItem("tab") || null);
}
const first = (): string => [...people.values()].find(awake)?.id ?? [...people.values()].find((p) => p.pinned)?.id ?? (people.size ? "all" : "new");

/** Brings a tab in front: the page of an extension, or Agorable itself. */
export function tab(id: string | null): void {
    front = tabs().some((x) => x.id === id) ? id : null;
    localStorage.setItem("tab", front ?? "");
    if (front && !opened.has(front)) { const s = new Slot(front, "page"); opened.set(front, s); pages.append(s.el); }
    app.hidden = !!front;
    pages.hidden = !front;
    for (const [is, s] of opened) s.el.hidden = is !== front;
    bar.dress();
    if (front) return;
    if (kind === "talk" && document.hasFocus()) read(at);
    page?.focus?.();
}
/** Some of them came, went, or changed. */
function follow(): void {
    // (one that's off is gone, with what it was doing)
    for (const [id, s] of opened) if (tabs().some((x) => x.id === id)) s.refresh(); else { s.dispose(); opened.delete(id); }
    if (front && !opened.has(front)) tab(null);
    if (beside) { const x = get(beside.slot.id); if (x?.panel && (x.on || x.more.length)) beside.slot.refresh(); else panel(null); }
    dressHead();
    for (const x of extensions) look(x.id, x.on && x.style && !x.wrong ? x.version : null);
    for (const el of document.head.querySelectorAll<HTMLElement>("link[data-look-of]")) if (!get(el.dataset.lookOf!)) el.remove();
}
/** What one of them changes in the look of the window. */
function look(id: string, version: number | null): void {
    const was = document.head.querySelector<HTMLLinkElement>(`link[data-look-of="${id}"]`);
    if (was?.dataset.version === String(version ?? "")) return;
    if (version === null) return was?.remove();
    // (the one before stays until this one is there, so that nothing blinks)
    document.head.append(h("link", { rel: "stylesheet", href: `/extension-style?id=${id}&v=${version}`, data: { lookOf: id, version: String(version) }, onload: () => was?.remove(), onerror: () => was?.remove() }));
}
/** Opens a panel beside the conversation, or closes the one that's there. */
function panel(id: string | null): void {
    const was = beside?.slot.id;
    beside?.slot.dispose();
    beside?.el.remove();
    beside = null;
    const x = id !== was ? get(id) : null;
    if (x) {
        card(false);
        const slot = new Slot(x.id, "panel");
        app.append((beside = { slot, el: h("aside.card.x-panel", { "aria-label": x.name }, h("header", h("b", x.name), button("Close", "close", () => panel(null))), slot.el) }).el);
    }
    app.classList.toggle("has-card", !!about || !!beside);
    dressHead();
}
/** Puts something in the box of a conversation, for the user to go on with. */
export function draftTo(id: string, text: string): void { draft(id, text, []); tab(null); open(id, people.has(id) ? "write" : "talk"); }

export function show(id: string): void {
    if (front) tab(null);
    closeMenus();
    if (id !== at) open(id); else page?.focus?.();
}
/** Its terminal instead of its conversation, or the other way round. */
export const terminal = (id: string, shown = true): void => open(id, shown ? "terminal" : "talk");

function open(id: string, as?: "talk" | "terminal" | "write"): void {
    page?.dispose?.();
    at = id;
    // (the window opens again where it was: anywhere else, something would be marked as read that nobody looked at)
    localStorage.setItem("at", id);
    const p = person(), r = room();
    if (p && !as && p.live.needs === "terminal") { as = "terminal"; shown = id; }
    if (p && as === "terminal" && p.live.terminal) kind = "terminal";
    else if (p && as !== "talk" && !awake(p) && (as === "write" || !unread.has(id))) kind = "asleep";
    else if (p || r) kind = "talk";
    else { kind = "other"; if (at !== "all") at = people.size ? "all" : "new"; }
    const shell = kind === "terminal" ? new Shell(id) : null;
    page = shell ?? (kind === "talk" ? new Talk(id) : kind === "asleep" ? asleep(p!, { read: () => open(id, "talk") }) : at === "all" ? everybody() : beginning());
    dressHead();
    fill(main, head, shell && p!.live.needs === "terminal" ? h("p.shell-why", h("b", `${harnesses.find((x) => x.id === p!.harness)?.program ?? "The program it runs on"} has something for you to do before ${p!.name} can go on.`), " Answer it right here. Your conversation comes back by itself.") : null, page.el);
    shell?.begin();
    if (page instanceof Talk) page.bottom();
    if (kind === "talk" && !front && document.hasFocus()) read(id);
    if (beside && !person() && !room()) panel(null);
    card(wantsCard);
    moved();
    side.dress();
    if (!front) page.focus?.();
}

/** The card of whoever's open, for as long as it's wanted there. */
export function card(shown = !about): void {
    const p = person();
    wantsCard = shown;
    if (about && about.id === p?.id && shown) return;
    about?.dispose();
    about = shown && p ? new Card(p.id, () => card(false)) : null;
    if (about && beside) { wantsCard = true; panel(null); }
    if (about) app.append(about.el);
    app.classList.toggle("has-card", !!about || !!beside);
    dressHead();
}

function dressHead(): void {
    const p = person(), r = room(), panels = extensions.filter((x) => x.on && x.panel && !x.wrong).map((x) => { const on_ = beside?.slot.id === x.id; return h("button.icon-btn.to-panel", { title: x.name, "aria-label": x.name, "aria-pressed": String(on_), class: on_ ? "on" : "", onclick: () => panel(x.id) }, icon((hasIcon(x.icon) ? x.icon : "puzzle") as Icon, 16)); });
    if (r) {
        const there = members(r), up = there.filter(awake).length, listening = guests.filter((g) => g.rooms === "all" || g.rooms.includes(r.id));
        fill(head, h("button.title", { title: "Its settings", onclick: () => sheets.room(r) }, stamp(r.scene, r.color, 30), r.name), h("span.dim.about", r.about), h("span.grow"),
            h("button.who", { title: there.length ? `${up} of ${there.length} awake` : "Nobody's here", onclick: () => sheets.room(r) }, h("span.faces", there.slice(0, 7).map((x) => h("span", { title: `${x.name}${awake(x) ? "" : ", asleep"}`, class: awake(x) ? "" : "is-asleep" }, tile(x, 24, awake(x) ? "idle" : "asleep")))), there.length > 7 ? `+${there.length - 7}` : null, listening.length ? h("span.guests", { title: `${list(listening.map((g) => g.name))} ${listening.length > 1 ? "are" : "is"} listening` }, icon("prompt", 13), String(listening.length)) : null), panels,
            button("Settings: its name, who's here, its background", "gear", () => sheets.room(r)));
    } else if (p) {
        fill(head, kind === "asleep" ? null : h("button.whose", { title: "Its role, its personality, its memory", onclick: () => card() }, tile(p, 30, awake(p) ? "idle" : "asleep"), h("b", p.name), h("span.dim", p.job)), h("span.grow"),
            kind === "terminal" ? h("button.btn.small.main", { onclick: () => terminal(p.id, false) }, icon("chat", 14), h("span.label", "Conversation")) : null,
            panels,
            h("button.btn.small", { class: about ? "on" : "", "aria-pressed": String(!!about), title: "Its role, its personality, its memory", onclick: () => card() }, icon("card", 15), h("span.label", "About")),
            button("More", "dots", (e) => menu(personMenu(p), near(e, { right: true }))));
    } else fill(head, at === "all" ? h("b.title", "All your assistants") : null);
}

export function personMenu(p: Person): Items {
    const up = awake(p), here = at === p.id;
    return [
        here ? null : { label: "Open", icon: "chat", act: () => show(p.id) },
        { label: "About it", icon: "card", act: () => { show(p.id); card(true); } },
        { label: "Its folder", icon: "folder", act: () => bridge.openFolder("assistant", p.id) },
        p.live.terminal && !(here && kind === "terminal") ? { label: "Its terminal", note: "What it runs on, as it is", icon: "prompt", act: () => terminal(p.id) } : null,
        here && kind === "terminal" ? { label: "Back to the conversation", icon: "chat", act: () => terminal(p.id, false) } : null,
        "-",
        up ? { label: "That's all for now", note: "It writes down what it'll need, and goes to sleep", icon: "moon", act: () => ask.rest(p.id) } : { label: "Wake it up", icon: "sun", act: () => ask.wake(p.id) },
        up ? { label: "Stop it now", note: "Whatever it's doing", icon: "stop", act: () => ask.stop(p.id) } : null,
        { label: p.pinned ? "Unpin" : "Pin", note: p.pinned ? "It's only in the list while it's awake" : "It stays in the list, awake or not", icon: "pin", act: () => ask.change(p.id, { pinned: !p.pinned }) },
        lines.get(p.id)?.some((l) => !l.cleared) ? { label: "Clear what was said…", icon: "close", act: () => sheets.clear(p.id, p.name) } : null,
        "-",
        { label: "Let it go…", icon: "trash", danger: true, act: () => sheets.letGo(p) },
    ];
}
export const lastSaid = (id: string) => lines.get(id)?.findLast((l) => l.from === "you" || l.from === id) ?? null;

let toasted: HTMLElement | null = null;
function toast(text: string): void {
    toasted?.remove();
    const el = toasted = h("div.toast", { role: "status" }, text);
    main.append(el);
    setTimeout(() => el.remove(), 7000);
}
