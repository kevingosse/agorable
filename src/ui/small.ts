// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The one small window on the desktop that takes the keyboard (app/desktop.ts has the other side of it). It shows one of two
// things, and nothing at all most of the time: the line that asks something from any program, and the conversation with somebody
// who's out, next to them.

import "./css/base.css";
import "./css/app.css";
import "./css/desktop.css";
import { Body, caretOf } from "./bodies.ts";
import { chapters } from "./chapters.ts";
import { button, fill, h, icon, menusFit, near as nextTo, paint } from "./dom.ts";
import { Tray } from "./files.ts";
import { close as closePicture, large, place as placePicture } from "./large.ts";
import { accentOf, face, stamp } from "./look.ts";
import { runChips } from "./chips.ts";
import { keepUsual, usual } from "./runs.ts";
import type { Reach } from "./large.ts";
import { ask, awake, begin, bridge, chatAt, chats, mac, on, people, read, rooms, settings, whatIsRead } from "./state.ts";
import type { Person } from "./state.ts";
import { NEW } from "./switching.ts";
import { Talk } from "./talk.ts";
import { is } from "./there.ts";
import { written } from "../shared/keys.ts";
import { freshShell } from "../shared/looks.ts";
import { chapterKey, chatKey, roomKey, whoseIs } from "../shared/types.ts";
import type { RoomInfo } from "../shared/types.ts";

const desk = bridge.desk;
/** What's shown now. */
let shown: { readonly where: string | null; focus(): void; dispose(): void; anew?(): void; near?(n: object): void; large?(file: string, all: string[]): void } | null = null;
is({ view: () => whoseIs(shown?.where ?? ""), anew: () => shown?.anew?.(), show: (where) => desk("show", { where }), terminal: (where) => desk("show", { where }), providers: () => desk("providers"), large: (file, all) => { if (shown?.large) shown.large(file, all); else bridge.openPath(file); } });
whatIsRead((where) => where === shown?.where);
/** What of this window is on the screen. */
let room: Edges | null = null;
menusFit(() => room ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
await begin();

// ---------- the line ----------

type To = Person | RoomInfo;
const isRoom = (x: To): x is RoomInfo => "members" in x;
/** What was begun and not sent: a look at something else closes the line. */
let left: { text: string; files: string[]; to: To | null } | null = null;

function line(): void {
    let to: To | null = null, pick: { found: To[]; i: number; cut: number; soft: boolean } | null = null, wait = 0, sent = false;
    const shell = freshShell([...chats.values()]), egg = new Body({ species: "egg", coat: shell }), perch = h("div.ask-perch"), list = h("div.ask-list"), why = h("div.ask-why", { hidden: true, role: "status" });
    const text = h("textarea", { rows: "1", "aria-label": "Ask anything", spellcheck: "false" }) as HTMLTextAreaElement, go = h("button.send", { type: "submit", title: "Send", "aria-label": "Send" }, icon("up")) as HTMLButtonElement;
    const whom = h("button.chip.whom", { type: "button", title: "Remove", onclick: () => { aim(null); text.focus(); } }), hint = h("span.ask-hint", people.size ? [h("kbd", "@"), "somebody"] : null, rooms.size ? [h("kbd", "#"), "a room"] : null);
    const tray = new Tray(() => { typed(); }, text, false), run = usual() ?? undefined, runs = h("span.runs-on");
    const chip = (): void => { if (run) fill(runs, ...runChips(run, (x) => { Object.assign(run, x); if (!("permissions" in x)) keepUsual(run); chip(); text.focus(); }, { brief: true })); };
    const el = h("div.ask", { role: "dialog", "aria-label": "Ask anything" }, perch, h("form.ask-line", { onsubmit: (e: Event) => { e.preventDefault(); void send(); } }, whom, text, hint, runs, go), tray.el, list, why);

    /** For somebody in particular: the egg isn't needed, it goes back down. */
    function aim(x: To | null): void {
        to = x;
        whom.hidden = !x;
        if (x) fill(whom, isRoom(x) ? stamp(x.scene, x.color, 20) : face(x, 20, x.live.status), h("b", x.name), icon("close", 11));
        runs.hidden = !!x;
        perch.classList.toggle("down", !!x);
        paint(el, x ? (isRoom(x) ? x.color : accentOf(x.species, x.coat)) : accentOf("egg", shell));
        text.placeholder = !x ? "Ask anything" : isRoom(x) ? `Write in ${x.name}` : `Ask ${x.name}`;
        typed();
    }
    function typed(): void {
        text.style.height = "auto";
        text.style.height = `${Math.min(text.scrollHeight, 180)}px`;
        go.disabled = !text.value.trim() && !tray.files.length;
        hint.hidden = !!to || !!text.value;
        if (text.value) { const at = caretOf(text); egg.look(at.x, at.y); }
        suggest();
    }
    const option = (x: To, line: string, end: string | null, on: boolean): HTMLElement => h("button.ask-option", { type: "button", class: on ? "on" : "", onclick: () => take(x) }, isRoom(x) ? stamp(x.scene, x.color, 24) : face(x, 24, x.live.status), h("b", x.name), h("span.dim", line), end ? h("kbd", end) : null);
    function suggest(): void {
        clearTimeout(wait);
        const m = /(?:^|\s)([@#])([\p{L}\p{N}_-]*)$/u.exec(text.value.slice(0, text.selectionStart));
        if (!m) {
            if (!pick?.soft) { pick = null; fill(list); }
            if (to || !text.value.trim()) { pick = null; return fill(list); }
            // (somebody may be there for that already)
            wait = window.setTimeout(() => void ask.suits(text.value).then((id) => {
                const p = id && !to ? people.get(id) : null;
                pick = p ? { found: [p], i: 0, cut: 0, soft: true } : null;
                fill(list, p ? option(p, p.job, "Tab", false) : null);
            }).catch(() => {}), 150);
            return;
        }
        const starts = (x: To): boolean => `${x.name} ${x.id}`.toLowerCase().split(/[\s-]+/).some((w) => w.startsWith(m[2]!.toLowerCase()));
        const all: To[] = m[1] === "#" ? [...rooms.values()].sort((a, b) => a.name.localeCompare(b.name)) : [...people.values()].sort((a, b) => Number(awake(b)) - Number(awake(a)) || Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name));
        const found = all.filter(starts).slice(0, 7);
        pick = found.length ? { found, i: 0, cut: m[2]!.length + 1, soft: false } : null;
        fill(list, found.map((x, i) => option(x, isRoom(x) ? x.about : x.job, !isRoom(x) && !awake(x) ? "asleep" : null, i === 0)));
    }
    function take(x: To): void {
        const at = text.selectionStart;
        if (pick?.cut) text.value = (text.value.slice(0, at - pick.cut) + text.value.slice(at)).trimStart();
        pick = null;
        fill(list);
        aim(x);
        text.focus();
    }
    async function send(): Promise<void> {
        const words = text.value.trim(), files = [...tray.files], f = egg.feet(), out = (where: string): void => { left = null; desk("sent", { where, x: f.x, y: f.y }); };
        if (sent || (!words && !files.length)) return;
        sent = true;
        if (to && isRoom(to)) { ask.speak(to.id, words, null, files); return out(roomKey(to.id)); }
        if (to) { void ask.write(to.id, words, files); return out(to.id); }
        try { out(chatKey(await ask.begins(words, files, { shell, ...run }))); } catch (err) { sent = false; tell(err instanceof Error ? err.message : String(err), true); }
    }
    function tell(words: string, wrong: boolean, more: HTMLElement | null = null): void { why.hidden = false; why.classList.toggle("wrong", wrong); fill(why, words, more); }

    text.addEventListener("input", () => { ask.getReady({ ...run }); typed(); });
    text.addEventListener("keydown", (e) => {
        const move = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (pick && !pick.soft && move) { pick.i = (pick.i + move + pick.found.length) % pick.found.length; [...list.children].forEach((c, i) => c.classList.toggle("on", i === pick!.i)); }
        else if (pick && ((e.key === "Enter" && !pick.soft) || e.key === "Tab")) take(pick.found[pick.i]!);
        else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) void send();
        else if (e.key === "Backspace" && !text.value && to) aim(null);
        else return;
        e.preventDefault();
    });
    el.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "copy"; } });
    el.addEventListener("drop", (e) => { if (e.dataTransfer?.files.length) { e.preventDefault(); e.stopPropagation(); void tray.from(e.dataTransfer); } });

    chip();
    fill(document.body, el);
    egg.is("attentive");
    // (whole, down to its shadow)
    egg.stand(perch, 52, 98, 3);
    egg.el.animate([{ transform: `translateY(${Math.round(egg.tall) + 14}px)` }, { transform: "translateY(-10px)", offset: 0.7 }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(.2,.8,.4,1)" });
    if (left) { text.value = left.text; tray.add(left.files); }
    aim(left?.to ?? null);
    text.select();
    // (whoever has pressed those keys for something else has to know where that comes from)
    const times = Number(localStorage.getItem("asked") ?? 0);
    if (settings.askKeys && times < 4) { localStorage.setItem("asked", String(times + 1)); tell(`Opened with ${written(settings.askKeys, mac)}`, false, h("button.inline", { onclick: () => desk("settings") }, "Change…")); }
    shown = { where: null, focus: () => text.focus(), dispose: () => { clearTimeout(wait); if (!sent) left = text.value.trim() || tray.files.length ? { text: text.value, files: tray.take(), to } : null; egg.leave(); } };
}

// ---------- the small conversation ----------

type Edges = Record<"left" | "top" | "right" | "bottom", number>;
interface Area { x: number; y: number; width: number; height: number }
/** Where it is in its window, as tall as it can get, and how far its edges can be pulled there. fixed: it's as tall as that, whatever is in
 *  it. Otherwise it's as tall as what was said, and grows from its bottom or from its top. on: on which side of them. */
interface Near { box: Area; limits: Edges; grows: "up" | "down"; fixed: boolean; on: "over" | "after" | "before" }
interface Opened extends Near { where: string; files?: string[]; least: { width: number; height: number }; widest: number }
const clamp = (v: number, from: number, to: number): number => Math.max(from, Math.min(v, to));

function talk({ where, files = [], least, widest, ...near }: Opened): void {
    let t = new Talk(where);
    const title = h("b"), job = h("span.dim"), chat = !!chatAt(where);
    const dress = (): void => { const p = people.get(where), c = chatAt(where); if (!p && !c) return desk("shut"); fill(title, p?.name ?? c!.title); fill(job, p?.job ?? ""); if (p) paint(el, accentOf(p.species, p.coat)); };
    /** Another one of those they've had, or the next one. */
    const turns = (to: string): void => { const was = t; t = new Talk(where, to); was.el.replaceWith(t.el); was.dispose(); t.bottom(); t.focus(); read(t.where); };
    const el = h("section.small-talk", h("header.small-head", title, job, h("span.grow"),
        h("button.btn.small", { onclick: () => desk("home", { where }) }, chat ? "Done" : "Back to the window"),
        chat ? null : button("Conversations", "clock", (e) => chapters(where, nextTo(e, { right: true }), t.chapter, (c) => turns(c ?? NEW), Infinity)),
        button("Open in Agorable", "sidebar", () => desk("show", { where: t.where === chapterKey(where, NEW) ? where : t.where })), button("Close", "close", () => desk("shut"))), t.el);
    const place = (): void => {
        const { box: { x, y, width, height }, grows, fixed } = near;
        Object.assign(el.style, { left: `${x}px`, width: `${width}px`, height: fixed ? `${height}px` : "", maxHeight: `${height}px`, ...(grows === "up" ? { top: "auto", bottom: `calc(100% - ${y + height}px)` } : { top: `${y}px`, bottom: "auto" }) });
    };
    /** A picture may be larger than that: as far as there's something on the screen to the left and above, but not over whoever stands there. */
    const across = (): Reach => {
        const { box: { x, y, width, height }, limits, grows, on } = near, up = grows === "up";
        return { left: on === "after" ? x : Math.max(limits.left, room?.left ?? 0), top: up ? Math.max(limits.top, room?.top ?? 0) : y, right: x + width, bottom: y + height, up };
    };
    /** The edge that's pulled follows the mouse, and the one across from it stays where it is. (Whoever stands there goes along: Desktop.pulls) */
    const pull = (e: PointerEvent, sides: (keyof Edges)[]): void => {
        if (e.button) return;
        e.preventDefault();
        const edge = e.currentTarget as HTMLElement, { x, y, width, height } = real(el), was: Edges = { left: x, top: y, right: x + width, bottom: y + height }, now = { ...was }, { limits, box: { y: top, height: tall }, fixed } = near;
        const box = (): Area => ({ x: now.left, y: now.top, width: now.right - now.left, height: now.bottom - now.top }), changed = (a: keyof Edges, b: keyof Edges): boolean => now[a] !== was[a] || now[b] !== was[b];
        const move = (m: PointerEvent): void => {
            const dx = Math.round(m.clientX - e.clientX), dy = Math.round(m.clientY - e.clientY);
            for (const side of sides) now[side] = Math.round({
                left: () => clamp(was.left + dx, Math.max(limits.left, was.right - widest), was.right - least.width),
                right: () => clamp(was.right + dx, was.left + least.width, Math.min(limits.right, was.left + widest)),
                top: () => clamp(was.top + dy, limits.top, was.bottom - least.height),
                bottom: () => clamp(was.bottom + dy, was.top + least.height, limits.bottom),
            }[side]());
            // (only wider or narrower, it's still as tall as what's in it)
            near.fixed = fixed || changed("top", "bottom");
            near.box = near.fixed ? box() : { ...box(), y: top, height: tall };
            place();
            desk("pulls", { box: near.box });
        };
        const over = (): void => { edge.removeEventListener("pointermove", move); edge.removeEventListener("lostpointercapture", over); desk("pulled", { box: real(el), wide: changed("left", "right"), tall: changed("top", "bottom") }); };
        edge.setPointerCapture(e.pointerId);
        edge.addEventListener("pointermove", move);
        edge.addEventListener("lostpointercapture", over);
        desk("pull", { box: box() });
    };
    // (twice: as big as it was at first)
    for (const x of ["", "left", "right"]) for (const y of ["", "top", "bottom"]) { const sides = [y, x].filter(Boolean) as (keyof Edges)[]; if (sides.length) el.append(h("div.small-edge", { class: sides.join(" "), onpointerdown: (e: PointerEvent) => pull(e, sides), ondblclick: () => desk("usual") })); }
    const off = on("cast person", (id) => { if (id === where) dress(); }), grown = new ResizeObserver(() => hot());
    shown = { get where() { return t.where; }, anew: () => turns(NEW), focus: () => t.focus(), dispose: () => { off(); closePicture(); grown.disconnect(); t.dispose(); }, near: (n) => { Object.assign(near, n); place(); placePicture(); }, large: (file, all) => large(file, all, across) };
    place();
    dress();
    fill(document.body, el);
    grown.observe(el);
    if (files.length) t.box.tray.add(files);
    t.bottom();
    read(where);
}

// ---------- the other side ----------

/** Where the small conversation is in its window. (Not what it looks like for an instant, while it appears) */
const real = (el: HTMLElement): Area => ({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
/** Where there's something to click: the mouse goes through the rest. */
let told = "";
function hot(): void {
    const talks = document.querySelector<HTMLElement>(".small-talk"), box = talks && real(talks), areas = [...document.querySelectorAll(".small-talk, .small-edge, .ask-line, .ask-list, .ask-why, .ask > .tray, .menu, .large-card")].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => ({ x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) })), now = JSON.stringify([areas, box]);
    if (now !== told) { told = now; desk("hot", { areas, box }); }
}
new MutationObserver(() => requestAnimationFrame(hot)).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "style", "class"] });
document.addEventListener("click", () => setTimeout(hot));
document.addEventListener("pointerdown", (e) => { if (e.target === document.body || e.target === document.documentElement || (e.target as Element).matches(".ask, .ask-perch")) desk("shut"); else desk("held", { is: true }); });
for (const end of ["pointerup", "pointercancel"]) window.addEventListener(end, () => desk("held", { is: false }));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented) desk("shut"); });
window.addEventListener("focus", () => shown?.focus());
on("error", (text) => { const el = h("div.toast", { role: "status" }, text); document.querySelector(".small-talk")?.append(el); setTimeout(() => el.remove(), 7000); });

const drawn = (): Promise<unknown> => (document.hidden ? Promise.resolve() : Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 200))]));
bridge.onDesk((what, data) => {
    const d = (data ?? {}) as Record<string, any>;
    if (d.room) room = d.room as Edges;
    if (what === "clear" || what === "ask" || what === "talk") {
        shown?.dispose();
        shown = null;
        document.body.replaceChildren();
        if (what === "ask") line(); else if (what === "talk") talk(d as Opened);
        (shown as { focus(): void } | null)?.focus();
        hot();
        void drawn().then(() => desk("done", { n: d.n }));
    }
    if (what === "near") { shown?.near?.(d); hot(); }
    if (what === "faint") document.querySelector(".small-talk")?.classList.toggle("faint", !!data);
    // (over what's there, the mouse is for this window)
    if (what === "mouse" && data) { const p = data as { x: number; y: number; takes: boolean }, is = !!document.elementFromPoint(p.x, p.y)?.closest(".small-talk, .ask-line, .ask-list, .ask-why, .ask > .tray, .menu, .large-card"); if (is !== p.takes) desk("takes", { is }); }
});
await document.fonts.ready;
desk("ready");
