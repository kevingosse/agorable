// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The right side of the window: a conversation, somebody who's asleep, everybody there is, or where it all begins; and
// somebody's card next to it, if it's asked for.

import { button, closeMenus, fill, h, icon, list, menu, near } from "./dom.ts";
import type { Items } from "./dom.ts";
import { stamp, tile } from "./look.ts";
import { draft } from "./composer.ts";
import { asleep, beginning, everybody } from "./pages.ts";
import { Card } from "./card.ts";
import * as sheets from "./sheets.ts";
import * as side from "./side.ts";
import { ask, awake, bridge, guests, lines, mac, members, on, people, read, rooms, unread, whatIsRead } from "./state.ts";
import type { Person } from "./state.ts";
import { Talk } from "./talk.ts";
import { Shell } from "./term.ts";

/** What fills the right side, under its head. */
export interface Page { el: HTMLElement; focus?(): void; refresh?(): void; dispose?(): void }

let app: HTMLElement, main: HTMLElement, head: HTMLElement;
let at = "new", kind: "talk" | "asleep" | "terminal" | "other" = "other", page: Page | null = null, about: Card | null = null, wantsCard = false;

export const view = (): string => at;
const person = (): Person | null => people.get(at) ?? null;
const room = () => (at.startsWith("room:") ? rooms.get(at.slice(5)) ?? null : null);

export function build(root: HTMLElement): void {
    head = h("header.head", { data: { drag: "" } });
    main = h("main.pane");
    app = h("div.app", side.build(), main);
    root.append(app);
    whatIsRead((where) => where === at && kind === "talk" && document.hasFocus());
    window.addEventListener("focus", () => { if (kind === "talk") read(at); });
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
        dressHead();
    });
    on("look", () => { if (kind === "asleep" || kind === "other") open(at); else dressHead(); });
    on("error", (text) => toast(text));
    bridge.problem(toast);
    bridge.go((where, begun) => {
        const to = where !== null && (people.has(where) || rooms.has(where.slice(5))) ? where : at;
        if (begun && (begun.text || begun.files.length) && (people.has(to) || rooms.has(to.slice(5)))) { draft(to, begun.text, begun.files); open(to); } else if (to === where) show(to);
    });
    window.addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "b" && (mac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && kind !== "terminal") { e.preventDefault(); side.fold(); } });
    const last = localStorage.getItem("at") ?? "";
    open(people.has(last) || rooms.has(last.slice(5)) ? last : first());
}
const first = (): string => [...people.values()].find(awake)?.id ?? [...people.values()].find((p) => p.pinned)?.id ?? (people.size ? "all" : "new");

export function show(id: string): void {
    closeMenus();
    if (id !== at) open(id); else page?.focus?.();
}
/** Another terminal was shown for a while: only one can be at a time. */
export function terminalAgain(): void { if (kind === "terminal") open(at, "terminal"); }
/** Its terminal instead of its conversation, or the other way round. */
export const terminal = (id: string, shown = true): void => open(id, shown ? "terminal" : "talk");

function open(id: string, as?: "talk" | "terminal"): void {
    page?.dispose?.();
    at = id;
    // (the window opens again where it was: anywhere else, something would be marked as read that nobody looked at)
    localStorage.setItem("at", id);
    const p = person(), r = room();
    if (p && as === "terminal" && p.live.terminal) kind = "terminal";
    else if (p && as !== "talk" && !awake(p) && !unread.has(id)) kind = "asleep";
    else if (p || r) kind = "talk";
    else { kind = "other"; if (at !== "all") at = people.size ? "all" : "new"; }
    const shell = kind === "terminal" ? new Shell(id) : null;
    page = shell ?? (kind === "talk" ? new Talk(id) : kind === "asleep" ? asleep(p!, { read: () => open(id, "talk") }) : at === "all" ? everybody() : beginning());
    dressHead();
    fill(main, head, page.el);
    shell?.begin();
    if (page instanceof Talk) page.bottom();
    if (kind === "talk" && document.hasFocus()) read(id);
    card(wantsCard);
    side.dress();
    page.focus?.();
}

/** The card of whoever's open, for as long as it's wanted there. */
export function card(shown = !about): void {
    const p = person();
    wantsCard = shown;
    if (about && about.id === p?.id && shown) return;
    about?.dispose();
    about = shown && p ? new Card(p.id, () => card(false)) : null;
    if (about) app.append(about.el);
    app.classList.toggle("has-card", !!about);
    dressHead();
}

function dressHead(): void {
    const p = person(), r = room();
    if (r) {
        const there = members(r), up = there.filter(awake).length, listening = guests.filter((g) => g.rooms === "all" || g.rooms.includes(r.id));
        fill(head, h("button.title", { title: "Its settings", onclick: () => sheets.room(r) }, stamp(r.scene, r.color, 30), r.name), h("span.dim.about", r.about), h("span.grow"),
            h("button.who", { title: there.length ? `${up} of ${there.length} awake` : "Nobody's here", onclick: () => sheets.room(r) }, h("span.faces", there.slice(0, 7).map((x) => h("span", { title: `${x.name}${awake(x) ? "" : ", asleep"}`, class: awake(x) ? "" : "is-asleep" }, tile(x, 24, awake(x) ? "idle" : "asleep")))), there.length > 7 ? `+${there.length - 7}` : null, listening.length ? h("span.guests", { title: `${list(listening.map((g) => g.name))} ${listening.length > 1 ? "are" : "is"} listening` }, icon("prompt", 13), String(listening.length)) : null),
            button("Settings: its name, who's here, its background", "gear", () => sheets.room(r)));
    } else if (p) {
        fill(head, kind === "asleep" ? null : h("button.whose", { title: "Its role, its personality, its memory", onclick: () => card() }, tile(p, 30, awake(p) ? "idle" : "asleep"), h("b", p.name), h("span.dim", p.job)), h("span.grow"),
            kind === "terminal" ? h("button.btn.small.main", { onclick: () => terminal(p.id, false) }, icon("chat", 14), h("span.label", "Conversation")) : null,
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
