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
import { button, fill, h, icon, paint } from "./dom.ts";
import { Tray } from "./files.ts";
import { accentOf, face, stamp } from "./look.ts";
import { keepUsual, runChips, usual } from "./runs.ts";
import { ask, awake, begin, bridge, chatAt, chats, mac, on, people, read, rooms, settings, whatIsRead } from "./state.ts";
import type { Person } from "./state.ts";
import { Talk } from "./talk.ts";
import { is } from "./there.ts";
import { written } from "../shared/keys.ts";
import { freshShell } from "../shared/looks.ts";
import { chatKey, roomKey } from "../shared/types.ts";
import type { RoomInfo } from "../shared/types.ts";

const desk = bridge.desk;
/** What's shown now. */
let shown: { where: string | null; focus(): void; dispose(): void } | null = null;
is({ view: () => shown?.where ?? "", show: (where) => desk("show", { where }), terminal: (where) => desk("show", { where }) });
whatIsRead((where) => where === shown?.where);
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
    const tray = new Tray(() => { typed(); }, text), run = usual() ?? undefined, runs = h("span.runs-on");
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
        if (to) { ask.write(to.id, words, files); return out(to.id); }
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

type Side = "top" | "bottom" | "left" | "right";
/** Where it is in its window, which reaches as far as it can be pulled. fixed: it's as tall as that, whatever is in it. free: the edges
 *  that can be pulled. */
interface Near { where: string; grows: "up" | "down"; files?: string[]; size: { left: number; width: number; height: number; fixed: boolean }; free: Side[]; least: { width: number; height: number }; most: { width: number; height: number; left: number; right: number } }
const clamp = (v: number, from: number, to: number): number => Math.max(from, Math.min(v, to));

function talk({ where, grows, files = [], size, free, least, most }: Near): void {
    const t = new Talk(where), title = h("b"), job = h("span.dim"), chat = !!chatAt(where);
    shown = { where, focus: () => t.focus(), dispose: () => { off(); t.dispose(); } };
    const dress = (): void => { const p = people.get(where), c = chatAt(where); if (!p && !c) return desk("shut"); fill(title, p?.name ?? c!.title); fill(job, p?.job ?? ""); if (p) paint(el, accentOf(p.species, p.coat)); };
    const el = h("section.small-talk", { class: grows }, h("header.small-head", title, job, h("span.grow"),
        h("button.btn.small", { onclick: () => desk("home", { where }) }, chat ? "Done" : "Back to the window"),
        button("Open in Agorable", "sidebar", () => desk("show", { where })), button("Close", "close", () => desk("shut"))), t.el);
    const place = (): void => { Object.assign(el.style, { left: `${size.left}px`, width: `${size.width}px`, height: size.fixed ? `${size.height}px` : "", maxHeight: `${size.height}px` }); };
    /** The edge that's pulled follows the mouse, and the others stay where they are. */
    const pull = (e: PointerEvent, sides: Side[]): void => {
        if (e.button) return;
        e.preventDefault();
        const edge = e.currentTarget as HTMLElement, { left, width } = size, tall = el.offsetHeight, right = left + width, has = (x: Side): boolean => sides.includes(x);
        const move = (m: PointerEvent): void => {
            const dx = m.clientX - e.clientX, dy = m.clientY - e.clientY;
            if (has("right")) size.width = clamp(width + dx, least.width, Math.min(most.width, most.right - left));
            if (has("left")) { size.width = clamp(width - dx, least.width, Math.min(most.width, right - most.left)); size.left = right - size.width; }
            if (has("top") || has("bottom")) { size.height = clamp(tall + (has("top") ? -dy : dy), least.height, most.height); size.fixed = true; }
            place();
        };
        const over = (): void => { edge.removeEventListener("pointermove", move); edge.removeEventListener("lostpointercapture", over); if (size.width !== width || el.offsetHeight !== tall) desk("sized", { width: size.width, height: size.fixed ? size.height : 0 }); };
        edge.setPointerCapture(e.pointerId);
        edge.addEventListener("pointermove", move);
        edge.addEventListener("lostpointercapture", over);
    };
    const across = free.filter((x) => x === "left" || x === "right"), along = free.filter((x) => x === "top" || x === "bottom");
    // (twice: as big as it was at first)
    for (const sides of [...free.map((x) => [x]), ...along.flatMap((x) => across.map((y) => [x, y]))]) el.append(h("div.small-edge", { class: sides.join(" "), onpointerdown: (e: PointerEvent) => pull(e, sides), ondblclick: () => desk("sized", {}) }));
    place();
    const off = on("cast person", (id) => { if (id === where) dress(); });
    dress();
    fill(document.body, el);
    if (files.length) t.box.tray.add(files);
    t.bottom();
    read(where);
}

// ---------- the other side ----------

/** Where there's something to click: the mouse goes through the rest. */
let told = "";
function hot(): void {
    const areas = [...document.querySelectorAll(".small-talk, .small-edge, .ask-line, .ask-list, .ask-why, .ask > .tray, .menu")].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => ({ x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) })), now = JSON.stringify(areas);
    if (now !== told) { told = now; desk("hot", { areas }); }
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
    if (what === "clear" || what === "ask" || what === "talk") {
        shown?.dispose();
        shown = null;
        document.body.replaceChildren();
        if (what === "ask") line(); else if (what === "talk") talk(d as Near);
        (shown as { focus(): void } | null)?.focus();
        hot();
        void drawn().then(() => desk("done", { n: d.n }));
    }
    // (over what's there, the mouse is for this window)
    if (what === "mouse" && data) { const p = data as { x: number; y: number; takes: boolean }, is = !!document.elementFromPoint(p.x, p.y)?.closest(".small-talk, .ask-line, .ask-list, .ask-why, .ask > .tray, .menu"); if (is !== p.takes) desk("takes", { is }); }
});
await document.fonts.ready;
desk("ready");
