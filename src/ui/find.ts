// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The box that finds or asks (Ctrl+K). Assistants, rooms, pages and chats are found by what they're called and by what goes with
// it, then what extensions have for those words, and all that was ever said; and what isn't found is asked. With a conversation,
// it only looks in there (Ctrl+F).

import { capital, fill, h, hasIcon, icon, when } from "./dom.ts";
import type { Icon } from "./dom.ts";
import { follow, tabs } from "./extensions.ts";
import * as home from "./home.ts";
import { stamp, tile } from "./look.ts";
import { askNew } from "./pages.ts";
import { ask, awake, chatAt, chats, cmd, extensions, failed, isThere, nameOf, people, roomAt, rooms } from "./state.ts";
import { pieces, query, rank } from "../shared/find.ts";
import { BETWEEN, chapterKey, chatKey, roomKey, whoseIs } from "../shared/types.ts";
import type { Hit } from "../shared/types.ts";

interface Row { kind: "agent" | "channel" | "chat" | "page" | "ask" | "theirs" | "said" | "more"; pic: Node | null; name: string | HTMLElement; what?: string | HTMLElement; end?: string; where?: string; /** What's written above those that go together. */ under?: string; act: () => void }

let wrap: HTMLElement | null = null, before: Element | null = null;
export const isOpen = (): boolean => !!wrap;
export function close(): void {
    if (!wrap) return;
    wrap.remove();
    wrap = null;
    if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
}

/** How a conversation is called, in the middle of a sentence. */
const placed = (where: string): string => { const r = roomAt(where), c = chatAt(where); return r ? r.name : c ? `“${c.title}”` : where === BETWEEN ? "the private messages" : nameOf(whoseIs(where)); };

export function find(where: string | null = null, text = ""): void {
    close();
    let only = where && (isThere(where) || where === BETWEEN) ? where : null, i = 0, rows: Row[] = [], named: Row[] = [], theirs: Row[] = [], hits: Hit[] = [], more = false, asked = 0, looked = 0, who: string | null = null, timer: ReturnType<typeof setTimeout> | undefined;
    const input = h("input", { type: "text", "aria-label": "Search or ask", spellcheck: "false", value: text }) as HTMLInputElement, scope = h("span.find-in"), list = h("div.find-list", { role: "listbox" });
    const mine = wrap = h("div.find-wrap", { onpointerdown: (e: PointerEvent) => { if (e.target === mine) close(); } }, h("div.find", { role: "dialog", "aria-label": "Search" }, h("label.find-line", icon("search", 16), scope, input), list));
    const typed = (): string => input.value.trim(), everywhere = (): void => { only = null; look(); input.focus(); }, go = (id: string) => () => { close(); home.show(id); };

    // ---------- what's known by its name ----------
    const byName = (q: string): Row[] => {
        const all: { n: number; at: number; row: Row }[] = [
            ...[...people.values()].map((p) => ({ n: rank(q, p.name, p.job, p.folder ?? ""), at: home.lastSaid(p.id)?.at ?? 0, row: { kind: "agent" as const, pic: tile(p, 28, p.live.status), name: p.name, what: [p.job, p.folder].filter(Boolean).join(" · "), end: awake(p) ? "awake" : home.lastSaid(p.id) ? when(home.lastSaid(p.id)!.at) : "", act: go(p.id) } })),
            ...[...rooms.values()].map((r) => ({ n: rank(q, r.name, r.about), at: 0, row: { kind: "channel" as const, pic: stamp(r.scene, r.color), name: r.name, what: r.about, act: go(roomKey(r.id)) } })),
            ...tabs().map((x) => ({ n: rank(q, x.name, x.what), at: 0, row: { kind: "page" as const, pic: icon("puzzle", 15), name: x.name, what: x.what, act: () => { close(); home.tab(x.id); } } })),
            ...[...chats.values()].map((c) => ({ n: rank(q, c.title) + 0.5, at: c.at, row: { kind: "chat" as const, pic: icon("chat", 15), name: c.title, end: when(c.at), where: chatKey(c.id), act: go(chatKey(c.id)) } })),
        ];
        return all.filter((x) => x.n < 9).sort((a, b) => a.n - b.n || b.at - a.at).slice(0, 8).map((x) => x.row);
    };
    /** Before anything's typed: those that aren't in the list. */
    const hidden = (): Row[] => {
        const away = [...people.values()].filter((p) => !awake(p) && !p.pinned).sort((a, b) => (home.lastSaid(b.id)?.at ?? 0) - (home.lastSaid(a.id)?.at ?? 0)), old = [...chats.values()].sort((a, b) => b.at - a.at);
        return [
            ...away.slice(0, 5).map((p): Row => ({ kind: "agent", pic: tile(p, 28, p.live.status), name: p.name, what: p.job, end: home.lastSaid(p.id) ? when(home.lastSaid(p.id)!.at) : "", act: go(p.id) })),
            ...old.slice(0, Math.max(3, 7 - away.length)).map((c): Row => ({ kind: "chat", pic: icon("chat", 15), name: c.title, end: when(c.at), act: go(chatKey(c.id)) })),
            { kind: "ask", pic: icon("pencil", 15), name: "New chat", end: cmd("N"), act: go("new") },
        ];
    };
    const asks = (q: string): Row[] => {
        const p = who ? people.get(who) : null;
        return [
            { kind: "ask", pic: icon("pencil", 15), name: h("b", `Ask “${q}”`), act: () => { close(); askNew(q); } },
            ...(p ? [{ kind: "ask" as const, pic: tile(p, 28, p.live.status), name: h("b", `Ask ${p.name}`), what: p.job, act: () => { close(); void ask.write(p.id, q, []).then(() => home.show(chapterKey(p.id, people.get(p.id)?.live.chapter ?? ""))); } }] : []),
        ];
    };

    // ---------- what was said ----------
    const said = (hit: Hit): Row => {
        const p = people.get(hit.from), r = roomAt(hit.where), whom = hit.from === "you" ? "You" : hit.from === "it" ? "" : p?.name ?? hit.name ?? nameOf(hit.from), q = query(typed()), its = hit.from === whoseIs(hit.where);
        const there = only ? "" : r || hit.where === BETWEEN ? `in ${placed(hit.where)}` : chatAt(hit.where) ? placed(hit.where) : its ? "" : `with ${placed(hit.where)}`;
        return {
            kind: "said", pic: p ? tile(p, 28) : hit.from === "you" ? null : icon(hit.from === "it" || its ? "chat" : "prompt", 15),
            name: h("span.said-in", whom ? h("b", whom) : null, whom && there ? " " : null, there ? h("span.dim", whom ? there : capital(there)) : null, h("small", when(hit.at))),
            what: h("span.said-words", q ? pieces(q, hit.text).map((x) => (x.found ? h("mark", x.text) : x.text)) : hit.text),
            act: () => { close(); home.reach(hit, typed()); },
        };
    };
    const search = async (): Promise<void> => {
        const q = typed(), turn = ++asked, last = hits.at(-1)?.at;
        if (!query(q)) return;
        const [found, suits] = await Promise.all([ask.search(q, { ...(only ? { where: only } : {}), ...(last ? { before: last } : {}) }), only || last ? who : ask.suits(q)]).catch((err: unknown): [Hit[], null] => { failed(err); return [[], null]; });
        if (turn !== asked || wrap !== mine) return;
        hits.push(...found);
        more = found.length >= 30;
        who = suits;
        draw(i);
    };

    /** What extensions have. The slowest of them is waited for, but nothing else waits for that. */
    const others = async (): Promise<void> => {
        const turn = ++looked, all = await ask.finds(typed()).catch(() => []);
        if (turn !== looked || wrap !== mine || only) return;
        theirs = all.flatMap((x) => x.all.map((r): Row => ({ kind: "theirs", under: x.title, pic: icon((hasIcon(r.icon) ? r.icon : "puzzle") as Icon, 15), name: r.text, what: r.note, end: r.count ? String(r.count) : "", act: () => { close(); follow(x.id, r); } })));
        // (what was chosen further down stays chosen)
        const before = rows.findIndex((r) => r.kind === "said" || r.kind === "more");
        if (theirs.length) draw(before >= 0 && i >= before ? i + theirs.length : i);
    };

    // ---------- the list ----------
    const draw = (at = 0): void => {
        const q = typed(), some = !!query(q);
        // (a chat is called by its first words: one that's there by its name isn't there a second time for those)
        const words = hits.filter((x) => !(x.from === "you" && !only && named.some((n) => n.kind === "chat" && n.where === x.where && x.text.startsWith(String(n.name).replace(/…$/, "")))));
        rows = [
            ...(only ? [] : q ? [...named, ...asks(q), ...theirs] : hidden()), ...words.map((x) => ({ ...said(x), ...(only ? {} : { under: "Messages" }) })),
            ...(more ? [{ kind: "more" as const, pic: null, name: "More", act: () => { more = false; void search(); } }] : []),
            ...(only && some ? [{ kind: "ask" as const, pic: icon("search", 15), name: "Look everywhere", act: everywhere }] : []),
        ];
        const els = rows.map((x, k) => h("button.found", { role: "option", type: "button", tabindex: "-1", data: { kind: x.kind }, onclick: x.act, onpointermove: () => { if (i !== k) move(k, false); } }, h("span.found-pic", x.pic), x.kind === "said" ? h("span.found-said", x.name, x.what) : [typeof x.name === "string" ? h("b", x.name) : x.name, h("span.dim", x.what ?? ""), x.end ? h("small", x.end) : null]));
        const down = list.scrollTop;
        fill(list, els.map((el, k) => [rows[k]!.under && rows[k]!.under !== rows[k - 1]?.under ? h("h4", rows[k]!.under) : null, el]), only && some && !hits.length && !timer ? h("p.dim.find-none", "No match") : null);
        list.scrollTop = at ? down : 0;
        move(at, false);
    };
    const move = (to: number, shown = true): void => {
        if (!rows.length) return;
        i = (to + rows.length) % rows.length;
        [...list.querySelectorAll(".found")].forEach((el, k) => { el.classList.toggle("on", k === i); el.setAttribute("aria-selected", String(k === i)); if (k === i && shown) el.scrollIntoView({ block: "nearest" }); });
    };
    const look = (): void => {
        const q = typed();
        fill(scope, only ? [h("span", `in ${placed(only)}`), h("button.icon-btn", { type: "button", title: "Look everywhere", onclick: everywhere }, icon("close", 11))] : null);
        input.placeholder = only ? "Search" : "Search or ask";
        named = q && !only ? byName(q) : [];
        hits = [];
        theirs = [];
        more = false;
        asked++;
        looked++;
        if (!q) who = null;
        clearTimeout(timer);
        timer = q ? setTimeout(() => { timer = undefined; if (!only && extensions.some((x) => x.on && x.finds)) void others(); void search().then(() => { if (wrap === mine && only) draw(i); }); }, 110) : undefined;
        draw();
    };
    input.addEventListener("input", look);
    input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Tab") { e.preventDefault(); move(i + (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey) ? -1 : 1)); }
        else if (e.key === "PageDown" || e.key === "PageUp") { e.preventDefault(); move(Math.max(0, Math.min(rows.length - 1, i + (e.key === "PageDown" ? 8 : -8)))); }
        else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); rows[i]?.act(); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
        else if (e.key === "Backspace" && !input.value && only) { only = null; look(); }
    });
    before = document.activeElement;
    document.body.append(mine);
    look();
    input.focus({ preventScroll: true });
    input.select();
}
