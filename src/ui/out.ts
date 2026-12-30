// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Somebody who's out on the desktop: the page of its small window, that can be seen through (app/desktop.ts has the other side of
// it). It stays exactly where it was put, and says over its head what it has to say. The rest is done with the mouse: pointing
// at it tells who it is, a click opens a small conversation, and it can be picked up.

import "./css/base.css";
import "./css/app.css";
import "./css/desktop.css";
import { may } from "./asks.ts";
import { Body, now } from "./bodies.ts";
import type { Who } from "./bodies.ts";
import { Bubble } from "./bubbles.ts";
import type { Offer } from "./bubbles.ts";
import { capital, closeMenus, fill, h, icon, md, menu, plain } from "./dom.ts";
import type { Icon } from "./dom.ts";
import { Tray } from "./files.ts";
import { accentOf } from "./look.ts";
import { programOf } from "./runs.ts";
import { ask, awake, begin, bridge, chatAt, lines, on, out, people, read, settings, unread } from "./state.ts";
import type { Asked, Person } from "./state.ts";
import { isNews } from "../shared/types.ts";
import type { Line } from "../shared/types.ts";

interface Area { x: number; y: number; width: number; height: number }
const who = new URLSearchParams(location.search).get("who")!, desk = bridge.desk;
const clamp = (v: number, from: number, to: number): number => Math.max(from, Math.min(v, to)), wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
await begin();

const one = (): Person | Asked | null => people.get(who) ?? chatAt(who), isChat = who.startsWith("chat:");
const look = (): Who => people.get(who) ?? { species: "egg", coat: chatAt(who)?.shell ?? "cream" };
const called = (): string => people.get(who)?.name ?? chatAt(who)?.title ?? "";
/** What there is of its screen in this window: what it says stays in there. */
const room = h("div.out-room"), body = new Body(look());
document.body.classList.add("out");
document.body.append(room);
// (desktop.ts puts the window where its feet have to be: in the middle, and that far from the bottom)
body.stand(document.body, "50%", "calc(100% - 26px)", settings.size);

// ---------- how it is ----------

/** The small conversation is open: what's said is read there. */
let talking = false, carried = false, sized = "";
function dress(): void {
    const x = one();
    if (!x) return;
    const { status } = x.live, news = unread.has(who) && !bubble && !talking;
    body.dress(look());
    if (body.k !== Math.max(1, Math.round(settings.size * devicePixelRatio)) / devicePixelRatio) body.scaleTo(settings.size);
    // (pleased with what it did, till somebody looks at it)
    body.is(news && status === "idle" ? "done" : status);
    if (status === "asleep") body.setSign(news ? "news" : null);
    tag?.tell();
    const is = JSON.stringify({ half: body.half, tall: body.tall });
    if (is !== sized) { sized = is; desk("size", JSON.parse(is)); }
    hot();
}

// ---------- what it says ----------

const LONG = 280;
let bubble: Bubble | null = null, about: "ask" | "said" | "needs" = "said", asked = "", missed = false, needed: string | null = null, frame: { others: Area[]; taken: Area[] } = { others: [], taken: [] };
function say(words: HTMLElement, is: typeof about, { offers = [], ask: asks, seconds }: { offers?: Offer[]; ask?: string; seconds?: number } = {}): void {
    const from = now(), then = (act: () => void) => () => { seen = true; b.close(); act(); }, was = bubble;
    let seen = false;
    // (nobody had the time to read that one to its end: it's still to be read, whatever comes after it)
    if (was && about === "said") missed = true;
    bubble = null;
    was?.close(true);
    untag();
    closeMenus();
    const b: Bubble = new Bubble(body, {
        host: room, words, offers: offers.map((o) => ({ ...o, act: then(o.act) })), ask: asks, seconds,
        others: () => frame.others.map((o) => ({ here: true, half: o.width / 2, tall: o.height, feet: () => ({ x: o.x + o.width / 2, y: o.y + o.height }) }) as Body),
        closed: () => {
            if (bubble !== b) return;
            bubble = null;
            desk("says", { area: null });
            // (if it went away by itself, the other side knows better whether anybody was there to see it)
            // (and nobody was waiting for one that came by itself)
            if (about === "said" && !missed) { if (seen) read(who); else if (!visits()) desk("unread", { seconds: now() - from }); }
            dress();
        },
    });
    bubble = b;
    about = is;
    b.el.append(h("button.bubble-close", { title: "Close", "aria-label": "Close", onclick: (e: Event) => { e.stopPropagation(); seen = true; b.close(); } }, icon("close", 12)));
    b.el.addEventListener("click", (e) => { if (!(e.target as Element).closest("button, a") && !getSelection()?.toString()) { seen = true; b.close(); talk(); } });
    place();
    dress();
}
function place(): void {
    if (!bubble) return hot();
    const r = room.getBoundingClientRect(), at = bubble.place(frame.taken.map((a) => ({ x: a.x - r.left, y: a.y - r.top, w: a.width, h: a.height })));
    // (with no room for what it says, there's still the sign over its head)
    body.speaking = !!at;
    if (!at && about === "said") missed = true;
    desk("says", { area: at && { x: at.x + r.left, y: at.y + r.top, width: at.w, height: at.h } });
    hot();
}

/** What it was told to say, or a part of it. last: when it said the last of it. */
let last = 0;
function said(l: Line): void {
    last = l.at;
    const text = l.text.trim(), flat = plain(text), long = flat.length > LONG || !!l.files?.length || !!l.shown;
    const words = flat.length > LONG ? h("div", h("p", `${flat.slice(0, LONG).replace(/\s\S*$/, "")}…`)) : h("div", { html: md(text) });
    if (l.files?.length) words.append(h("p.with-files", icon("file", 14), l.files.length > 1 ? `${l.files.length} files` : "A file"));
    const rest: Offer[] = long ? [{ label: l.files?.length || l.shown ? "Look" : "Read the rest", main: !isChat, act: l.shown ? () => desk("show", { where: who }) : talk }] : [];
    // (a chat is only there for an answer: it can go once that's read)
    say(words, "said", isChat ? { offers: [...rest, ...(long ? [] : [{ label: "Reply", act: talk }]), { label: "Done", main: !long, act: leave }], seconds: 60 } : { offers: rest, seconds: clamp(5 + 0.06 * Math.min(flat.length, LONG), 6, 24) });
}
/** What it waits for: an answer, or something that the program it runs on wants first. */
function waits(): void {
    const x = one();
    if (!x) return;
    const { ask: q, needs } = x.live, quiet = talking || carried || settings.tell === "nothing";
    if (!q) { asked = ""; if (about === "ask") bubble?.close(); }
    if (!needs) { needed = null; if (about === "needs") bubble?.close(); }
    if (quiet) return;
    if (q && q.id !== asked) { asked = q.id; const { words, ...its } = may(who, q, talk); say(words, "ask", its); }
    else if (!q && needs && needs !== needed) {
        needed = needs;
        const program = programOf(x.harness, "The program I run on");
        say(h("p", needs === "sign-in" ? `Nobody's signed in to ${program}. I can answer once you are.` : needs === "browser" ? `Sign in on the page that ${program} has opened, and I can answer.` : needs === "look" ? `Nothing moves in ${program} any more. It may be asking you something.` : `${program} has something for you to do before I can go on.`), "needs", { offers: [{ label: "Show me", main: true, act: () => desk("show", { where: who }) }] });
    }
}
on("line", (where, l) => {
    if (where !== who || !l || l.quiet || !isNews(who, l) || talking || settings.tell === "nothing") return;
    // (somebody may be reading that right now, in the window. And what it waits for isn't hidden by what it says)
    setTimeout(() => { if (unread.has(who) && !talking && !(bubble && about !== "said")) said(l); }, 150);
});
on("person", (id) => { if (id === who) { waits(); dress(); } });
// (somebody who only came to say that has nothing more to do there, once it's read in the window)
on("cast unread look", () => { if (!unread.has(who)) { missed = false; if (visits() && about === "said") bubble?.close(); } waits(); dress(); });

// ---------- it only came to say something ----------

/** With nothing more to say, and nobody who does anything with it, it goes back in. arrived: it stands there. */
const visits = (): boolean => !!out[who]?.visit;
let arrived = false, off = 0;
function rests(): void {
    clearTimeout(off);
    if (arrived && visits() && !bubble && !talking && !carried && !tag && !document.querySelector(".menu")) off = window.setTimeout(() => desk("leaves", { where: who }), 1200);
}

const talk = (): void => desk("talk"), leave = (): void => { read(who); desk("home", { where: who }); };

// ---------- who it is, when it's pointed at ----------

let tag: { el: HTMLElement; tell(): void } | null = null, soon = 0, late = 0;
const line = (): string => { const { status, line: doing } = one()!.live; return status === "idle" ? (isChat ? "" : "hanging out") : status === "asleep" ? "asleep" : status === "asking" ? "has a question" : doing.toLowerCase().slice(0, 40); };
function show(): void {
    if (tag || bubble || talking || carried || !one() || document.querySelector(".menu")) return;
    const small = (name: string, i: Icon, act: () => void): HTMLElement => h("button", { title: name, "aria-label": name, onclick: () => { untag(); act(); } }, icon(i, 15)), doing = h("span.tag-line"), tell = (): void => { doing.textContent = line(); doing.hidden = !doing.textContent; };
    const el = h("div.tag", h("span.tag-name", called().length > 34 ? `${called().slice(0, 33)}…` : called()), doing, h("span.tag-buttons", small("Open in Agorable", "sidebar", () => desk("show", { where: who })), isChat ? small("Done with it", "check", leave) : small("Send home", "home", leave)));
    tell();
    room.append(el);
    tag = { el, tell };
    const r = room.getBoundingClientRect(), f = body.feet(), sign = ["asking", "failed"].includes(one()!.live.status) || unread.has(who);
    el.style.left = `${Math.round(clamp(f.x - r.left - el.offsetWidth / 2, 8, r.width - el.offsetWidth - 8))}px`;
    const over = f.y - r.top - body.tall - el.offsetHeight - (sign ? 24 : 12);
    el.style.top = `${Math.round(over > 4 ? over : Math.min(f.y - r.top + 6, r.height - el.offsetHeight - 2))}px`;
    hot();
}
function untag(): void { clearTimeout(soon); clearTimeout(late); soon = late = 0; if (!tag) return; tag.el.remove(); tag = null; hot(); }

function options(): void {
    const p = people.get(who), f = body.feet();
    untag();
    menu([
        { label: isChat ? "Reply" : "Talk", icon: "chat", hint: "Click", act: talk },
        { label: "Open in Agorable", icon: "sidebar", hint: "Double-click", act: () => desk("show", { where: who }) },
        "-",
        p ? (awake(p) ? { label: "That's all for now", icon: "moon", act: () => ask.rest(who) } : { label: "Wake it up", icon: "sun", act: () => ask.wake(who) }) : null,
        visits() ? { label: "Stay out here", icon: "out", act: () => ask.takeOut(who) } : null,
        isChat ? { label: "Done with it", icon: "check", act: leave } : { label: "Send home", icon: "home", act: leave },
    ], { x: f.x + body.half + 14, y: f.y, up: true });
    hot();
}

// ---------- the mouse ----------

/** Where there's something to click. The mouse goes through the window, and only the other side knows where it is. */
let told = "";
function hot(): void {
    const areas = [body.grab, ...document.querySelectorAll(".bubble:not(.nowhere, .closing), .tag, .menu")].map((el) => el.getBoundingClientRect()).filter((r) => r.width).map((r) => ({ x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) })), now_ = JSON.stringify(areas);
    if (now_ !== told) { told = now_; desk("hot", { areas }); }
    rests();
}
let left = 0;
/** takes: the window gets what the mouse does. It's the other side that knows: it stops that by itself too. */
function mouse(at: { x: number; y: number; takes: boolean } | null): void {
    if (at && !at.takes) window.dispatchEvent(new PointerEvent("pointermove", { clientX: at.x, clientY: at.y }));   // (its eyes follow)
    const self = !!at && !carried && body.holds(at.x, at.y), el = at && document.elementFromPoint(at.x, at.y), over = self || !!el?.closest(".bubble, .tag, .menu");
    if (at && over !== at.takes) desk("takes", { is: over });
    if (self) { clearTimeout(late); late = 0; soon ||= window.setTimeout(() => { soon = 0; show(); }, 170); }
    else {
        clearTimeout(soon);
        soon = 0;
        if (tag && !el?.closest(".tag")) late ||= window.setTimeout(untag, 260); else { clearTimeout(late); late = 0; }
    }
    // (nothing says when somebody clicks elsewhere: the menu goes away once the mouse has. And from far away it isn't heard of again)
    if (over || !document.querySelector(".menu")) { clearTimeout(left); left = 0; } else left ||= window.setTimeout(() => { left = 0; closeMenus(); hot(); }, 900);
}
document.addEventListener("click", () => setTimeout(hot));
body.grab.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!carried) options(); });
document.addEventListener("contextmenu", (e) => e.preventDefault());

let clicked = -9;
body.grab.addEventListener("pointerdown", (down) => {
    if (down.button !== 0) return;
    down.preventDefault();
    body.grab.setPointerCapture(down.pointerId);
    const at = (e: PointerEvent): { x: number; y: number } => ({ x: e.clientX, y: e.clientY });
    const move = (e: PointerEvent): void => {
        if (!carried) {
            if (Math.hypot(e.screenX - down.screenX, e.screenY - down.screenY) < 5) return;
            carried = true;
            untag();
            closeMenus();
            desk("carry", at(down));
        }
        desk("moved", at(e));
    };
    const over = (e: PointerEvent): void => {
        body.grab.removeEventListener("pointermove", move);
        body.grab.removeEventListener("pointerup", over);
        body.grab.removeEventListener("pointercancel", over);
        if (carried) { carried = false; return desk(e.type === "pointerup" ? "drop" : "cancel", at(e)); }
        if (e.type !== "pointerup") return;
        // Once for the small conversation, twice for Agorable.
        const twice = now() - clicked < 0.4;
        clicked = twice ? -9 : now();
        body.boop();
        untag();
        if (twice) desk("show", { where: who }); else { if (about === "said") bubble?.close(); talk(); }
    };
    body.grab.addEventListener("pointermove", move);
    body.grab.addEventListener("pointerup", over);
    body.grab.addEventListener("pointercancel", over);
});

// A file that's dropped on it goes in what's said to it next.
const tray = new Tray(() => {});
document.addEventListener("dragover", (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = e.dataTransfer.types.includes("Files") ? "copy" : "none"; });
document.addEventListener("drop", (e) => { e.preventDefault(); if (e.dataTransfer?.files.length) void tray.from(e.dataTransfer).then(() => { const files = tray.take(); if (files.length) desk("talk", { files }); }); });

// ---------- coming, going, and in the hand ----------

const says = h("div.out-says");
function crumbs(n: number, x: number, y: number): void {
    const { species, coat } = look(), colors = [accentOf(species, coat), "#FFF5E2"];
    for (let i = 0; i < n; i++) {
        const c = h("i.crumb", { style: { left: `${x}px`, top: `${y}px`, background: colors[i % 3 ? 0 : 1]! } }), a = (i / n) * Math.PI * 2 + Math.random() * 0.4, d = 22 + Math.random() * 36;
        document.body.append(c);
        c.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d - 14}px)`, opacity: 0 }], { duration: 360 + Math.random() * 260, easing: "cubic-bezier(.2,.7,.5,1)" }).onfinish = () => c.remove();
    }
}
/** Once what's changed is on the screen. (With the window hidden, nothing is drawn: then it's at once) */
const drawn = (): Promise<unknown> => (document.hidden ? Promise.resolve() : Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), wait(200)]));
async function goes(how: string): Promise<void> {
    bubble?.close(true);
    untag();
    closeMenus();
    const f = body.feet(), end = (to: Keyframe, ms: number): Promise<unknown> => body.el.animate([{ transform: "none" }, { transform: "scale(1.12, .86)", offset: 0.4 }, { ...to, opacity: 0 }], { duration: ms, easing: "steps(5, end)", fill: "forwards" }).finished.catch(() => {});
    if (how === "here") return void await end({ transform: "scale(.5, .5)" }, 150);
    const p = people.get(who);
    if (!p || awake(p)) { body.play("wave"); await wait(620); }
    await end({ transform: "scale(.1, 1.3)" }, 240);
    crumbs(16, f.x, f.y - body.tall / 2);
    await wait(520);
}
bridge.onDesk((what, data) => {
    const d = (data ?? {}) as Record<string, any>, done = (): void => desk("done", { n: d.n });
    switch (what) {
        case "dress": dress(); void document.fonts.ready.then(drawn).then(done); break;
        case "stand": {
            const a = d.area as Area, x = clamp(a.x, 0, innerWidth), y = clamp(a.y, 0, innerHeight);
            Object.assign(room.style, { left: `${x}px`, top: `${y}px`, width: `${clamp(a.x + a.width, 0, innerWidth) - x}px`, height: `${clamp(a.y + a.height, 0, innerHeight) - y}px` });
            frame = d as unknown as typeof frame;
            untag();
            place();
            waits();
            break;
        }
        case "scale": { const to = (k?: number): string => `scale(${(k ?? body.k) / body.k})`; body.el.animate([{ transform: to(d.from) }, { transform: to(d.to) }], { duration: d.ms, easing: "ease-in-out", fill: d.to ? "forwards" : "none" }); break; }
        case "lands": body.boop(); break;
        // It stands there. What it came for, or what it said while this page was being made, hasn't been said over its head.
        case "arrives": {
            arrived = true;
            const from = (data as Line | null)?.at ?? Date.now() - 6000, news = (lines.get(who) ?? []).filter((l) => l.at >= from && l.at > last && !l.quiet && isNews(who, l));
            if (news.length && unread.has(who) && settings.tell !== "nothing") { if (!bubble) said(news.pop()!); if (news.length) missed = true; }
            hot();
            break;
        }
        case "pop": body.acting.popOut(now()); crumbs(8, body.feet().x, body.feet().y - body.tall / 2); break;
        case "leave": void goes(d.how).then(done); break;
        case "hand":
            if (!d.up) { carried = false; body.acting.dragEnd(now()); says.remove(); document.body.classList.remove("carried"); waits(); dress(); }
            else if (d.vx === undefined) { carried = true; untag(); body.acting.dragStart(now()); document.body.classList.add("carried"); if (d.pops) { body.acting.popOut(now()); crumbs(10, body.feet().x, body.feet().y - body.tall / 2); } }
            else body.acting.dragMove(now(), d.vx, d.vy);
            break;
        case "says": if (data) { fill(says, capital(String(data))); document.body.append(says); says.style.bottom = `${26 + body.tall + 12}px`; } else says.remove(); break;
        case "mouse": mouse(data as { x: number; y: number; takes: boolean } | null); break;
        case "talks":
            talking = !!data;
            untag();
            if (talking) { if (bubble) bubble.close(true); asked = ""; needed = null; } else waits();
            dress();
            break;
    }
});
dress();
waits();
desk("ready");
