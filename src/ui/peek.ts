// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What nobody has read yet, next to its row in the list, for as long as the mouse is on one of the two: to know what it's about
// without leaving the conversation that's open. Having looked at it doesn't make it read, "Seen" does.

import { fill, h, icon, md, time } from "./dom.ts";
import { attached } from "./files.ts";
import * as home from "./home.ts";
import { accentOf, stamp, tile } from "./look.ts";
import { ask, chatAt, lines, nameOf, on, people, read, roomAt, toRead, unread } from "./state.ts";
import { isNews, whoseIs } from "../shared/types.ts";
import type { Line } from "../shared/types.ts";

/** In milliseconds. Whoever only passes by on their way to another row isn't shown anything, and the way from the row to it isn't straight. */
const AFTER = 280, LEAVES = 260;
/** Between it and the list, and the edges of the window. */
const GAP = 13, EDGE = 10;

let of: string | null = null, el: HTMLElement | null = null, drawn = 0;
let opens: ReturnType<typeof setTimeout> | undefined, closes: ReturnType<typeof setTimeout> | undefined, next: string | null = null;

const rowOf = (id: string): HTMLElement | null => document.querySelector(`.side .row[data-id="${CSS.escape(id)}"]`);
const stays = (): void => clearTimeout(closes);
const leaves = (): void => { clearTimeout(opens); next = null; stays(); closes = setTimeout(close, LEAVES); };
export function close(): void { clearTimeout(opens); stays(); next = of = null; el?.remove(); el = null; }

/** Where that is, each with what's new there. (Somebody may have said something in a conversation that they aren't in any more) */
async function news(id: string): Promise<[string, Line[]][]> {
    const all = [...unread].filter(([w]) => w === id || whoseIs(w) === id).sort(([a], [b]) => Number(a === id) - Number(b === id) || a.localeCompare(b));
    return Promise.all(all.map(async ([w, n]): Promise<[string, Line[]]> => [w, (lines.get(w) ?? await ask.earlier(w, 0).catch(() => [])).filter((l) => isNews(w, l)).slice(-n)]));
}

async function show(id: string): Promise<void> {
    const turn = ++drawn, all = await news(id), row = rowOf(id);
    if (turn !== drawn || (el ? of !== id : next !== id)) return;
    if (!row || !all.some(([, those]) => those.length)) return close();
    const p = people.get(id), c = chatAt(id), r = roomAt(id), who = p ?? (c ? { species: "egg", coat: c.shell } : null), those = all.flatMap(([where, x]) => x.map((l) => ({ where, l }))), at = el?.querySelector(".peek-all")?.scrollTop ?? 0;
    // (who said it is only said where that could be several)
    const says = ({ where, l }: (typeof those)[number], i: number): HTMLElement => h("div.peek-msg", { onclick: (e: Event) => { if ((e.target as Element).closest("a, button") || getSelection()?.toString()) return; close(); home.goTo(where, l.at); } },
        p || c ? i && time(l.at) !== time(those[i - 1]!.l.at) ? h("time", time(l.at)) : null : h("small", h("b", nameOf(l.from, l)), h("time", time(l.at))), l.text ? h("div.msg-text", { dir: "auto", html: md(l.text) }) : null, l.files?.length ? attached(l.files, place, l.text) : null);
    const made = h("div.peek", { role: "group", "aria-label": p?.name ?? r?.name ?? c?.title ?? "", onpointerenter: stays, onpointerleave: leaves },
        h("header", who ? tile(who, 24) : r ? stamp(r.scene, r.color, 22) : icon("letter", 16), h("b", { dir: "auto" }, p?.name ?? r?.name ?? c?.title ?? "Private messages"), p || c ? h("time", time(those[0]!.l.at)) : null, h("span.grow"),
            h("button.btn.small", { type: "button", onclick: () => { close(); for (const [w] of all) read(w); } }, icon("check", 13), "Seen")),
        h("div.peek-all", those.map(says)));
    made.style.cssText = row.style.cssText;
    if (who) made.style.setProperty("--who", accentOf(who.species, who.coat));
    if (el) el.replaceWith(made); else document.body.append(made);
    el = made;
    of = id;
    place();
    made.querySelector(".peek-all")!.scrollTop = at;
}
/** Beside its row, with all of it in the window. */
function place(): void {
    const row = of && rowOf(of);
    if (!el || !row) return;
    const r = row.getBoundingClientRect(), list = row.closest(".side")!.getBoundingClientRect(), middle = r.top + r.height / 2, top = Math.max(EDGE, Math.min(middle - 27, innerHeight - el.offsetHeight - EDGE));
    Object.assign(el.style, { left: `${Math.round(list.right + GAP)}px`, top: `${Math.round(top)}px` });
    el.style.setProperty("--tip", `${Math.round(middle - top)}px`);
}

/** side: the list. */
export function peeks(side: HTMLElement): void {
    side.addEventListener("pointerover", (e) => {
        const id = (e.target as Element).closest<HTMLElement>(".row[data-id]")?.dataset.id ?? null;
        if (e.pointerType !== "mouse" || e.buttons) return;
        // (a row is made anew each time that something about it changes: it's still the same one)
        if (id && id === of) { clearTimeout(opens); next = null; return stays(); }
        if (!id || !toRead(id)) return leaves();
        if (id === next) return;
        // (the one that's there gives way to the next)
        clearTimeout(opens);
        stays();
        next = id;
        opens = setTimeout(() => { of = null; el?.remove(); el = null; void show(id); }, AFTER);
    });
    side.addEventListener("pointerleave", leaves);
    for (const k of ["pointerdown", "contextmenu", "wheel"]) side.addEventListener(k, close, { passive: true });
    window.addEventListener("keydown", (e) => { if (el && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }, true);
    window.addEventListener("resize", close);
    on("line unread cleared chapter cast", () => { if (of) { if (toRead(of)) void show(of); else close(); } });
}
