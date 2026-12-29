// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The left side: the rooms, and the assistants. Whoever's pinned or awake is in the list. The others are asleep, behind its
// last line. Folded, it's a rail of pictures and numbers.

import { button, fill, h, icon, menu, near, paint } from "./dom.ts";
import type { Icon } from "./dom.ts";
import { accentOf, owl, stamp, tile } from "./look.ts";
import * as home from "./home.ts";
import * as sheets from "./sheets.ts";
import { ask, awake, cmd, on, people, read, rooms, settings, unread } from "./state.ts";
import type { Person } from "./state.ts";
import type { RoomInfo } from "../shared/types.ts";
import { roomKey } from "../shared/types.ts";

let side: HTMLElement, list: HTMLElement;

export function build(): HTMLElement {
    side = h("aside.side");
    dress();
    on("cast unread look", dress);
    on("person", (id) => { const p = people.get(id), row = list.querySelector<HTMLElement>(`.row[data-id="${CSS.escape(id)}"]`); if (p && row) row.replaceWith(personRow(p)); });
    return side;
}
export const fold = (): void => ask.set({ side: settings.side === "rail" ? "wide" : "rail" });

export function dress(): void {
    const rail = settings.side === "rail", at = list?.scrollTop ?? 0, arrow = button(`${rail ? "Unfold" : "Fold"} the list (${cmd("B")})`, "sidebar", fold, "fold");
    side.classList.toggle("rail", rail);
    fill(side,
        h("header.side-top", { data: { drag: "" } }, h("div.app-mark", owl(), h("b", settings.title || "Agorable")), rail ? null : arrow),
        rail ? h("div.starters", arrow) : null,
        list = h("div.side-list", sections()),
        h("footer.side-foot", rail ? button("Settings", "gear", () => sheets.settingsSheet()) : h("button.side-link", { onclick: () => sheets.settingsSheet() }, icon("gear"), "Settings")));
    list.scrollTop = at;
}

function sections(): HTMLElement[] {
    const all = [...people.values()].sort((a, b) => Number(b.always) - Number(a.always) || a.name.localeCompare(b.name));
    const pinned = all.filter((p) => p.pinned), up = all.filter((p) => !p.pinned && awake(p)), rest = all.length - pinned.length - up.length;
    const title = (name: string, add: string, i: Icon, act: () => void): HTMLElement => h("h3", h("span", name), button(add, settings.side === "rail" ? "plus" : i, act));
    const out: HTMLElement[] = [];
    // (a room is for several: there's no word about them before there are two to put in one)
    if (all.length > 1 || rooms.size) {
        const mine = [...rooms.values()].sort((a, b) => a.name.localeCompare(b.name));
        out.push(h("section.sec", { data: { sec: "channels" } }, title("Rooms", "New room", "plus", () => sheets.room()), mine.map(roomRow), mine.length ? null : h("p.none-yet", "None yet. That's where several of them talk, and you with them.")));
    }
    out.push(h("section.sec", { data: { sec: "agents" } }, title("Assistants", "New assistant", "plus", () => sheets.ideas()),
        pinned.map(personRow), pinned.length && up.length ? h("hr", { title: "Below: not pinned, but awake" }) : null, up.map(personRow),
        rest ? h("button.row.others", { class: home.view() === "all" ? "here" : "", title: "All your assistants", onclick: () => home.show("all") }, icon("moon", 14), h("span", settings.side === "rail" ? String(rest) : `${rest}${pinned.length + up.length ? " more" : ""}, asleep`)) : null,
        all.length ? null : h("p.none-yet", "Nobody yet.")));
    return out;
}

function row(id: string, cls: string, act: () => void, more: (e: MouseEvent) => void, ...inside: Parameters<typeof h>[2][]): HTMLElement {
    const el = h(`div.row.${cls}`, { role: "button", tabindex: "0", class: `${home.view() === id ? "here" : ""}${unread.has(id) ? " news" : ""}`, data: { id }, onclick: act, oncontextmenu: (e: MouseEvent) => { e.preventDefault(); more(e); } }, inside);
    el.addEventListener("keydown", (e) => { if (e.target === el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); act(); } });
    return el;
}
const count = (id: string): HTMLElement => h("i.unread", unread.has(id) ? String(unread.get(id)) : "");

function personRow(p: Person): HTMLElement {
    const items = (e: MouseEvent): void => menu(home.personMenu(p), e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : near(e));
    const el = row(p.id, "agent", () => home.show(p.id), items,
        h("span.row-pic", tile(p, 26, p.live.status)), h("span.row-words", h("b.row-name", p.name), h("span.row-line", awake(p) ? p.live.line : p.job)),
        h("span.row-end", count(p.id)), h("span.row-more", button("More", "dots", items)));
    el.dataset.is = p.live.status;
    el.title = settings.side === "rail" ? `${p.name}: ${awake(p) ? p.live.line : p.job}` : p.job;
    paint(el, accentOf(p.species, p.coat));
    return el;
}
function roomRow(r: RoomInfo): HTMLElement {
    const id = roomKey(r.id), el = row(id, "channel", () => home.show(id), (e) => menu([{ label: "Settings…", icon: "gear", act: () => sheets.room(r) }, unread.has(id) ? { label: "Mark as read", icon: "check", act: () => read(id) } : null, { label: "Clear what was said…", icon: "close", act: () => sheets.clear(id, r.name) }], { x: e.clientX, y: e.clientY }), h("span.row-mark", stamp(r.scene, r.color)), h("b.row-name", r.name), h("span.grow"), count(id));
    el.title = settings.side === "rail" ? r.name : r.about;
    paint(el, r.color);
    return el;
}
