// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The left side: the rooms, the assistants, and the chats. Whoever's pinned or awake is in the list, and the others are asleep,
// behind its last line. Chats are there for the day. Folded, it's a rail of pictures and numbers.

import { button, fill, h, hasIcon, icon, menu, near, paint, redraws } from "./dom.ts";
import type { Icon } from "./dom.ts";
import { Body } from "./bodies.ts";
import { accentOf, footing, owl, stamp, tile } from "./look.ts";
import { lifts, takes } from "./drag.ts";
import { follow, its } from "./extensions.ts";
import { find } from "./find.ts";
import { start } from "./hatch.ts";
import * as home from "./home.ts";
import { peeks } from "./peek.ts";
import { SETTINGS } from "./settings.ts";
import * as sheets from "./sheets.ts";
import { get } from "./slot.ts";
import { agora, ask, awake, chatAt, chats, cmd, extensions, on, out, people, read, roomAt, rooms, settings, toRead, unread } from "./state.ts";
import type { Asked, Person } from "./state.ts";
import { uncoded } from "../shared/md.ts";
import { arranged, partOf } from "../shared/parts.ts";
import type { ExtensionInfo, RoomInfo, Row } from "../shared/types.ts";
import { AGORA, BETWEEN, chatKey, isRecent, roomKey } from "../shared/types.ts";

let side: HTMLElement, list: HTMLElement;

export function build(): HTMLElement {
    side = h("aside.side");
    dress();
    peeks(side);
    on("cast unread look", dress);
    on("person", (id) => { tidy(); const p = people.get(id), c = chatAt(id), row = list.querySelector<HTMLElement>(`.row[data-id="${CSS.escape(id)}"]`); if (row && (p || c)) redraws(list, () => row.replaceWith(p ? personRow(p) : chatRow(c!))); });
    // (they tell each time that anything about them changes: most of that isn't in here)
    on("extensions", () => { if (JSON.stringify(theirs()) !== rowsWere) dress(); });
    // (those of yesterday go away by themselves)
    setInterval(() => { const now = recent().map((c) => c.id).join(); if (now !== listed) dress(); }, 60_000);
    return side;
}
export const fold = (): void => ask.set({ side: settings.side === "rail" ? "wide" : "rail" });

export function dress(): void { redraws(side, draw); }
function draw(): void {
    tidy();
    const rail = settings.side === "rail", here = home.view() === SETTINGS, at = list?.scrollTop ?? 0, arrow = button(`${rail ? "Unfold" : "Fold"} the list (${cmd("B")})`, "sidebar", fold, "fold");
    side.classList.toggle("rail", rail);
    fill(side,
        h("header.side-top", { data: { drag: "" } }, h("div.app-mark", owl(), h("b", settings.title || "Agorable")), rail ? null : arrow),
        h("div.starters", rail ? [arrow, button(`Search or ask (${cmd("K")})`, "search", () => find())] : h("button.box", { onclick: () => find() }, icon("search", 15), h("span", "Search or ask"), h("kbd", cmd("K")))),
        list = h("div.side-list", sections()),
        h("footer.side-foot", rail ? button("Settings", "gear", () => home.setUp(), here ? "here" : "") : h("button.side-link", { class: here ? "here" : "", onclick: () => home.setUp() }, icon("gear"), "Settings")));
    list.scrollTop = at;
}

const recent = (): Asked[] => [...chats.values()].filter((c) => isRecent(c)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
let listed = "", rowsWere = "";
const MOVES = "Drag to move";
/** The extensions that have rows here, and those. */
const theirs = (): [string, string, Row[]][] => extensions.flatMap((x) => (x.on && !x.wrong && x.rows?.all.length ? [[x.id, x.rows.title, x.rows.all]] : []));

function sections(): HTMLElement[] {
    const all = [...people.values()].sort((a, b) => Number(b.always) - Number(a.always) || a.name.localeCompare(b.name));
    const pinned = all.filter((p) => p.pinned), up = all.filter((p) => !p.pinned && awake(p)), rest = all.length - pinned.length - up.length;
    const title = (name: string, add: string, i: Icon, act: () => void): HTMLElement => h("h3", h("span", { title: MOVES }, name), button(add, settings.side === "rail" ? "plus" : i, act));
    const parts: Record<string, HTMLElement> = {}, added = theirs(), mine = [...rooms.values()].sort((a, b) => a.name.localeCompare(b.name));
    // (always there, even with nobody to put in one yet: how else would anybody know that there are rooms?)
    parts.rooms = h("section.sec", { data: { sec: "channels" } }, title("Rooms", "New room", "plus", () => sheets.room()), people.size > 1 || home.view() === AGORA ? agoraRow() : null, mine.map(roomRow), home.wrote() || home.view() === BETWEEN ? betweenRow() : null);
    parts.assistants = h("section.sec", { data: { sec: "agents" } }, title("Assistants", "New assistant", "plus", () => sheets.ideas()),
        pinned.map(personRow), pinned.length && up.length ? h("hr") : null, up.map(personRow),
        rest ? h("button.row.others", { class: home.view() === "all" ? "here" : "", title: "All assistants", onclick: () => home.show("all") }, icon("moon", 14), h("span", settings.side === "rail" ? String(rest) : `${rest} asleep`)) : null);
    const now = recent();
    listed = now.map((c) => c.id).join();
    parts.chats = h("section.sec", { data: { sec: "chats" } }, title("Chats", `New chat (${cmd("N")})`, "plus", () => home.show("new")), now.map(chatRow));
    rowsWere = JSON.stringify(added);
    for (const [id, name, its] of added) parts[partOf(id)] = h("section.sec", { data: { sec: "added", ext: id } }, h("h3", h("span", { title: MOVES }, name)), its.map((r) => addedRow(id, r)));
    const order = arranged(settings.order, added.map(([id]) => partOf(id)));
    return order.map((id, i) => { const el = parts[id]!; el.dataset.part = id; moves(el, order, i); return el; });
}
/** A part of the list goes somewhere else in it, by its title. */
function moves(sec: HTMLElement, order: string[], at: number): void {
    const title = sec.querySelector<HTMLElement>("h3")!, swap = (to: number): void => ask.set({ order: order.map((x, i) => (i === at ? order[to]! : i === to ? order[at]! : x)) });
    title.addEventListener("contextmenu", (e) => { e.preventDefault(); const x = get(sec.dataset.ext ?? null); menu([at ? { label: "Move up", icon: "up", act: () => swap(at - 1) } : null, at < order.length - 1 ? { label: "Move down", icon: "down", act: () => swap(at + 1) } : null, ...(x ? ["-" as const, ...its(x)] : [])], { x: e.clientX, y: e.clientY }); });
    title.addEventListener("pointerdown", (down) => {
        if (down.button !== 0 || (down.target as Element).closest("button")) return;
        let held = false;
        const move = (e: PointerEvent): void => {
            if (!held && Math.abs(e.clientY - down.clientY) < 6) return;
            if (!sec.isConnected) return end();
            held = true;
            list.classList.add("sorting");
            sec.classList.add("held");
            // (by where the title is: what's under it can be long)
            const next = [...list.children].find((o) => { const r = o.getBoundingClientRect(); return o !== sec && e.clientY < r.top + Math.min(r.height / 2, 60); }) ?? null;
            if (sec.nextElementSibling !== next) list.insertBefore(sec, next);
        };
        const end = (): void => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", key, true); list.classList.remove("sorting"); sec.classList.remove("held"); };
        const up = (): void => { end(); const now = [...list.children].map((s) => (s as HTMLElement).dataset.part!); if (held && now.join() !== order.join()) ask.set({ order: now }); };
        const key = (e: KeyboardEvent): void => { if (e.key !== "Escape" || !held) return; e.preventDefault(); e.stopPropagation(); end(); dress(); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("keydown", key, true);
    });
}

function row(id: string, cls: string, act: () => void, more: (e: MouseEvent) => void, ...inside: Parameters<typeof h>[2][]): HTMLElement {
    const el = h(`div.row.${cls}`, { role: "button", tabindex: "0", class: `${home.view() === id ? "here" : ""}${toRead(id) ? " news" : ""}`, data: { id }, onclick: act, oncontextmenu: (e: MouseEvent) => { e.preventDefault(); more(e); } }, inside);
    el.addEventListener("keydown", (e) => { if (e.target === el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); act(); } });
    return el;
}
// A chat that's dropped on the assistants becomes one; and an assistant is in a room once it's dropped there.
takes((what, at) => { const c = chatAt(what), el = at?.closest('.side [data-sec="agents"]'); return c && el ? { el, says: "Hatch an assistant", act: () => start(c.id) } : null; });
takes((what, at) => {
    const p = people.get(what), el = at?.closest<HTMLElement>('.row.channel, .talk[data-kind="channel"]'), r = p && el ? roomAt(el.dataset.id ?? home.view()) : null;
    return p && el && r ? r.members.includes(p.id) ? { el: null, says: `Already in ${r.name}`, act: () => {} } : { el, says: `Joins ${r.name}`, act: () => ask.join(r.id, p.id) } : null;
});
const outside = (id: string): SVGSVGElement | null => { if (!(id in out)) return null; const i = icon("out", 12); i.classList.add("is-out"); return i; };
const count = (id: string): HTMLElement => h("i.unread", toRead(id) ? String(toRead(id)) : "");

/** Those who are at work, and it shows: they move. They're kept, as a row is made anew each time something about it changes. */
const busy = new Map<string, Body>();
const atWork = (p?: Pick<Person, "live"> | null): boolean => p?.live.status === "working" || p?.live.status === "thinking";
function portrait(p: Pick<Person, "id" | "species" | "coat" | "live">): HTMLElement {
    const el = tile(p, 26, p.live.status);
    if (!atWork(p)) return el;
    // (folded, each has a little more room, and is as large)
    const body = busy.get(p.id) ?? new Body(p), { x, y, k } = footing(p, 26), more = settings.side === "rail" ? 3 : 0;
    busy.set(p.id, body);
    body.small = true;
    body.dress(p);
    body.is("working");
    body.stand(el, x + more, y + more, k);
    el.classList.add("moves");
    return el;
}
/** Nobody is kept who has nothing to do any more, or who's gone. */
const tidy = (): void => { for (const [id, body] of busy) if (!atWork(people.get(id) ?? chatAt(id))) { body.leave(); busy.delete(id); } };

function personRow(p: Person): HTMLElement {
    const items = (e: MouseEvent): void => menu(home.personMenu(p), e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : near(e));
    const el = row(p.id, "agent", () => home.meet(p.id), items,
        h("span.row-pic", portrait(p)), h("span.row-words", h("b.row-name", { dir: "auto" }, p.name), h("span.row-line", { dir: "auto" }, awake(p) ? uncoded(p.live.line) : p.job || p.live.line)),
        h("span.row-end", outside(p.id), count(p.id)), h("span.row-more", button("More", "dots", items)));
    el.dataset.is = p.live.status;
    el.title = settings.side === "rail" ? `${p.name}: ${awake(p) ? uncoded(p.live.line) : p.job}` : toRead(p.id) ? "" : p.job;
    paint(el, accentOf(p.species, p.coat));
    lifts(el, p.id, () => people.get(p.id) ?? p);
    return el;
}
function chatRow(c: Asked): HTMLElement {
    const id = chatKey(c.id), { status, line } = c.live, egg = { species: "egg", coat: c.shell }, items = (e: MouseEvent): void => menu(home.chatMenu(c), e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : near(e));
    // (one whose program has ended only needs to be written to: it isn't shown asleep)
    const el = row(id, "chat", () => home.show(id), items,
        h("span.row-pic", portrait({ ...egg, id, live: { ...c.live, status: status === "asleep" ? "idle" : status } })), h("b.row-name", { dir: "auto" }, c.title), status === "asking" ? h("span.row-line", { dir: "auto" }, line) : null, h("span.row-end", outside(id), c.pinned ? icon("pin", 12) : null, count(id)), h("span.row-more", button("More", "dots", items)));
    el.dataset.is = status;
    el.title = settings.side === "rail" && status === "asking" ? `${c.title}: ${line}` : c.title;
    paint(el, accentOf(egg.species, egg.coat));
    lifts(el, id, () => egg);
    return el;
}
/** One that an extension has there. It leads to a conversation, or to its own page. */
function addedRow(ext: string, r: Row): HTMLElement {
    const x = get(ext)!, act = (): void => follow(ext, r);
    const el = row(`${partOf(ext)}/${r.id}`, "added", act, (e) => menu(its(x), { x: e.clientX, y: e.clientY }),
        h("span.row-mark", icon((hasIcon(r.icon) ? r.icon : hasIcon(x.icon) ? x.icon : "puzzle") as Icon, 16)), h("span.row-words", h("b.row-name", { dir: "auto" }, r.text), h("span.row-line", { dir: "auto" }, r.note)), h("span.row-end", r.busy ? h("i.dots3") : null, h("i.unread", r.count ? String(r.count) : "")));
    el.title = settings.side === "rail" && r.note ? `${r.text}: ${r.note}` : r.note || r.text;
    return el;
}
/** What all of them say, in one place. (How much of it is new is said next to each of them) */
function agoraRow(): HTMLElement {
    const { name, scene, color } = agora(), el = row(AGORA, "square", () => home.show(AGORA), (e) => menu(home.agoraMenu(), { x: e.clientX, y: e.clientY }), h("span.row-mark", stamp(scene, color)), h("b.row-name", name), h("span.grow"));
    el.title = settings.side === "rail" ? name : "What all assistants say";
    return el;
}
/** What they write to each other in private. It's there once they do. */
function betweenRow(): HTMLElement {
    const el = row(BETWEEN, "channel", () => home.show(BETWEEN), (e) => menu(home.betweenMenu(), { x: e.clientX, y: e.clientY }), h("span.row-mark", icon("letter", 16)), h("b.row-name", "Private messages"), h("span.grow"), count(BETWEEN));
    el.classList.add("letters");
    el.title = settings.side === "rail" ? "Private messages" : "What assistants write to each other";
    return el;
}
function roomRow(r: RoomInfo): HTMLElement {
    const id = roomKey(r.id), el = row(id, "channel", () => home.show(id), (e) => menu([{ label: "Settings…", icon: "gear", act: () => sheets.room(r) }, unread.has(id) ? { label: "Mark as read", icon: "check", act: () => read(id) } : null, { label: "Find…", icon: "search", act: () => find(id) }, { label: "Clear", icon: "close", act: () => ask.clear(id) }], { x: e.clientX, y: e.clientY }), h("span.row-mark", stamp(r.scene, r.color)), h("b.row-name", { dir: "auto" }, r.name), h("span.grow"), count(id));
    el.title = settings.side === "rail" ? r.name : r.about;
    paint(el, r.color);
    return el;
}
