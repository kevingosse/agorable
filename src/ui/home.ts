// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The right side of the window: a conversation, somebody's own page, everybody there is, or a box for something new; and somebody's card
// next to it, if it's asked for.

import { arrows, button, closeMenus, fill, h, hasIcon, icon, letter, list, menu, near, redraws } from "./dom.ts";
import type { Icon, Items } from "./dom.ts";
import { face, stamp, tile } from "./look.ts";
import { chapters } from "./chapters.ts";
import { draft, moves, tidy } from "./composer.ts";
import { beginning, everybody, whose } from "./pages.ts";
import { Card } from "./card.ts";
import { above, Bar, brings, Drawn, Offer, shown as asShown, tabs, ways } from "./extensions.ts";
import { find, isOpen } from "./find.ts";
import { around, moved } from "./frames.ts";
import * as hatch from "./hatch.ts";
import { close as closePicture, large } from "./large.ts";
import { programOf } from "./runs.ts";
import * as sheets from "./sheets.ts";
import { sourceSheet } from "./source.ts";
import { ailing, serversSheet } from "./servers.ts";
import * as side from "./side.ts";
import { providersSheet } from "./providers.ts";
import { SETTINGS, SettingsPage } from "./settings.ts";
import type { Tab } from "./settings.ts";
import { get, looks, Slot } from "./slot.ts";
import { agora, ask, awake, bridge, chatAt, cmd, extensions, guests, isThere, lines, mac, members, on, out, people, read, roomAt, servers, settings, sources, toRead, unread, whatIsRead } from "./state.ts";
import type { Asked, Person } from "./state.ts";
import { partOf } from "../shared/parts.ts";
import { AGORA, BETWEEN, chapterKey, chatKey, whoseIs } from "../shared/types.ts";
import type { Hit, Settings } from "../shared/types.ts";
import { Talk } from "./talk.ts";
import { Shell } from "./term.ts";
import * as there from "./there.ts";
import { comesOver, isDropped, lifts } from "./drag.ts";

/** What fills the right side, under its head. */
export interface Page { el: HTMLElement; focus?(): void; refresh?(): void; dispose?(): void }

let app: HTMLElement, main: HTMLElement, head: HTMLElement, bar: Bar;
let at = "new", kind: "talk" | "whose" | "terminal" | "settings" | "other" = "other", page: Page | null = null, about: Card | null = null, wantsCard = false;
/** Their page is there although they're awake: the user wants another conversation with them. */
let anew = false;
/** The tab that's in front, when it isn't Agorable itself; and the pages that have been opened, which go on out of sight. */
let front: string | null = null;
/** Whose terminal came up by itself, because the program has something for the user to do there. It goes away by itself too, unless they
 *  were in it already. */
let shown: string | null = null, stays = false;
const pages = h("div.x-pages", { hidden: true }), opened = new Map<string, Slot>();
/** A panel of an extension, beside the conversation. */
let beside: { slot: Slot; el: HTMLElement } | null = null;

export const view = (): string => at;
/** Which conversation is shown, if it's one: with somebody, it's one of those they've had. */
const conversation = (): string | null => (page instanceof Talk ? page.where : null);
const person = (): Person | null => people.get(at) ?? null;
const room = () => roomAt(at);
const chat = () => chatAt(at);

export function build(root: HTMLElement): void {
    // (what was begun in front of the page is there again after that)
    const manage = (): void => { if (sheets.isOpen()) { sheets.leave(); providersSheet(); } else setUp("providers"); };
    there.is({ view, show, goTo, anew: (id) => open(id, "anew"), terminal, card, personMenu, lifts, large, room: sheets.room, dropCleared: sheets.dropCleared, source: (s) => { sheets.leave(); sourceSheet(s); }, providers: manage, turnsOn: (x) => { sheets.leave(); sheets.turnOn(x); }, asks: (title, says, buttons) => { sheets.open(title, says, buttons, { width: 430, cls: "decides" }); return sheets.close; }, offer: (id) => new Offer(id), drawn: (l, grows) => new Drawn(l, grows), above, brings, shown: asShown, end: (id, grows) => new hatch.End(id, grows) });
    head = h("header.head", { data: { drag: "" } });
    main = h("main.pane");
    app = h("div.app", side.build(), main);
    bar = new Bar(() => front);
    root.append(h("div.window", bar.el, app, pages));
    around.where = () => (isThere(at) ? at : null);
    around.go = (where) => { if (!isThere(where)) throw new Error(`There's no conversation called "${where}".`); sheets.closeAll(); show(where); };
    around.draft = (to, text, by) => { if (to !== "new" && !isThere(to)) throw new Error(`There's no conversation called "${to}".`); sheets.closeAll(); draftTo(to, text, by); };
    on("extensions", follow);
    whatIsRead((where) => (where === conversation() || (conversation() === AGORA && people.has(whoseIs(where)))) && !front && document.hasFocus());
    window.addEventListener("focus", reads);
    on("chapters", (id) => { if (id === at && page instanceof Talk) void isGone(page); });
    on("cast", () => {
        // (whoever was shown may be gone)
        if (!["new", "all", BETWEEN, AGORA, SETTINGS].includes(at) && !isThere(at)) return open(first(), undefined, false);
        dressHead();
        page?.refresh?.();
    });
    on("person", (id) => {
        if (id !== at) return room()?.members.includes(id) ? dressHead() : undefined;
        const p = person() ?? chat();
        if (!p) return;
        // Its page gives way to the conversation when it wakes up. The other way round, what it said last stays there to be read.
        if ((kind === "whose" && awake(p) && !anew) || (kind === "terminal" && !p.live.terminal)) return open(at, "talk", false);
        if (!awake(p)) anew = false;
        if (p.live.needs === "terminal" && shown !== id) { shown = id; stays = kind === "terminal"; if (!stays) return open(id, "terminal", false); }
        if (p.live.needs !== "terminal" && shown === id) { shown = null; if (kind === "terminal" && !stays) return open(id, "talk", false); }
        dressHead();
    });
    on("look", () => { if (kind === "whose" || kind === "other") open(at, anew ? "anew" : undefined, false); else dressHead(); });
    on("error", (text) => toast(text));
    // (an assistant has added it, and the key is between that service and the user)
    on("wants-key", (id) => { const s = sources.find((x) => x.id === id); if (!s) return; if (document.querySelector(".sheet-wrap")) toast(`${s.name} needs a key: Settings, Providers`); else { if (at === SETTINGS) setUp("providers"); sourceSheet(s); } });
    on("wants-server", (id) => { const s = servers.find((x) => x.id === id); if (!s) return; if (document.querySelector(".sheet-wrap")) toast(`${s.name}: ${ailing(s) ?? "It needs you"}. Settings, MCP servers`); else if (at === SETTINGS) setUp("servers"); else serversSheet(undefined, null, id); });
    on("day", () => page?.refresh?.());
    bridge.problem(toast);
    bridge.onDesk((what, data) => {
        if (what === "over") comesOver(data as Parameters<typeof comesOver>[0]);
        else if (what === "dropped") isDropped();
        else if (what === "picture") bridge.desk("picture", { who: data as string, at: pictureOf(data as string) });
        else if (what === "settings") setUp();
        else if (what === "providers") { tab(null); manage(); }
    });
    bridge.go((where, begun) => {
        const to = where !== null && (where === "new" || isThere(where)) ? where : at;
        if (begun && (begun.text || begun.files.length) && (to === "new" || isThere(to))) { tab(null); draft(boxOf(to), begun.text, begun.files, begun.by); open(to); } else if (to === where) show(to);
    });
    const keys: Record<string, () => void> = { b: side.fold, n: () => show("new"), k: () => find(), f: () => { if (!isOpen()) find(front ? null : at); } };
    around.key = (key) => keys[key]?.();
    window.addEventListener("keydown", (e) => { const act = keys[letter(e)]; if (act && (mac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && kind !== "terminal" && !document.querySelector(".sheet-wrap")) { e.preventDefault(); closePicture(); act(); } });
    // (a menu, a question, a step further in there and a button that waits for keys have it first; and what's being written isn't left by mistake)
    window.addEventListener("keydown", (e) => { const in_ = e.target; if (e.key === "Escape" && at === SETTINGS && !front && !e.defaultPrevented && !e.isComposing && !document.querySelector(".sheet-wrap") && !((in_ instanceof HTMLInputElement || in_ instanceof HTMLTextAreaElement) && in_.value)) leaves(); });
    tidy(isThere);
    const last = localStorage.getItem("at") ?? "";
    open(isThere(last) || last === "new" || (last === BETWEEN && wrote()) || (last === AGORA && people.size > 1) ? last : first());
    follow();
    tab(localStorage.getItem("tab") || null);
}
/** Where somebody's picture is, and how big: that's where they come out of, and go back to. */
function pictureOf(who: string): { x: number; y: number; k: number } | null {
    const nest = at === who ? main.querySelector(".begin.somebody .nest") : null, row = app.querySelector<HTMLElement>(`.side .row[data-id="${CSS.escape(who)}"]`), el = nest ?? row?.querySelector(".tile") ?? row, r = el?.getBoundingClientRect(), list = app.querySelector(".side-list")!.getBoundingClientRect();
    if (!r?.width || (!nest && (r.bottom < list.top || r.top > list.bottom))) return null;
    return nest ? { x: r.left + r.width / 2, y: r.bottom - 6, k: 4 } : { x: el === row ? r.left + 18 : r.left + r.width / 2, y: r.bottom - 2, k: r.height / 32 };
}
const first = (): string => [...people.values()].find(awake)?.id ?? [...people.values()].find((p) => p.pinned)?.id ?? (people.size ? "all" : "new");

/** Which pages are here, and not in a window of their own. */
const here = (id: string | null): boolean => tabs().some((x) => x.id === id && !x.apart);
/** Brings a tab in front: the page of an extension, or Agorable itself. */
export function tab(id: string | null): void {
    closePicture();
    if (id && get(id)?.apart) return bridge.front({ page: id });
    front = here(id) ? id : null;
    localStorage.setItem("tab", front ?? "");
    if (front && !opened.has(front)) { const s = new Slot(front, "page"); opened.set(front, s); pages.append(s.el); }
    app.hidden = !!front;
    pages.hidden = !front;
    for (const [is, s] of opened) s.el.hidden = is !== front;
    bar.dress();
    if (front) return;
    reads();
    page?.focus?.();
}
/** Some of them came, went, or changed. */
function follow(): void {
    // (one that's off is gone, with what it was doing)
    for (const [id, s] of opened) if (here(id)) s.refresh(); else { s.dispose(); opened.delete(id); }
    if (front && !opened.has(front)) tab(null);
    if (beside) { const x = get(beside.slot.id); if (x?.panel && (x.on || x.more.length)) beside.slot.refresh(); else panel(null); }
    dressHead();
    looks();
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
/** With the tabs, also when there are none: that's where one would be. */
export function whole(is: boolean): void { bar.always = is; bar.dress(); }
/** Where that's written: somebody who's awake has a box in the conversation that they're in, and who's asleep has the one on their page. */
const boxOf = (where: string): string => { const p = people.get(where); return p && awake(p) ? chapterKey(p.id, p.live.chapter ?? "") : where; };
/** Puts something in the box of a conversation, for the user to go on with. by: who does that, when it isn't the user. */
export function draftTo(id: string, text: string, by: string | null = null): void { draft(boxOf(id), text, [], by); tab(null); open(id, people.has(id) ? "write" : "talk"); }

/** What that is for this window: the conversation that somebody is in, or was in last, goes by their id alone. */
const known = (where: string): string => { const p = people.get(whoseIs(where)); return p && where === chapterKey(p.id, p.live.chapter ?? "") ? p.id : where; };
/** where: an assistant, in the conversation they're in, or on their own page when they're asleep; or one of their conversations. */
export function show(where: string): void {
    if (front) tab(null);
    closeMenus();
    const is = known(where), asks = is !== where;
    if (kind === "talk" ? is !== conversation() : where !== at || asks || anew) open(is, asks ? "talk" : undefined); else page?.focus?.();
}
/** The settings, there or where they were left. */
let setting: Tab | undefined, before = "new";
export function setUp(to?: Tab): void {
    if (front) tab(null);
    closeMenus();
    sheets.closeAll();
    setting = to;
    if (at !== SETTINGS) before = at;
    if (!(page instanceof SettingsPage)) open(SETTINGS); else if (to) page.goes(to);
}
/** Back to what was there before them. */
export const leaves = (): void => open(isThere(before) || ["new", "all", BETWEEN, AGORA].includes(before) ? before : first());
/** To what was said then, in that conversation. */
export function goTo(where: string, then: number): void { show(where); if (page instanceof Talk) page.at(then); }
/** Somebody was clicked in the list: that leads to what they've said and nobody has read, also when they're in another conversation by now.
 *  And from their last one to their page, when they're asleep. */
export function meet(id: string): void {
    const p = people.get(id), late = unread.has(id) ? undefined : [...unread.keys()].filter((w) => whoseIs(w) === id).sort().at(-1);
    if (late) show(late); else if (id === conversation() && p && !awake(p)) open(id); else show(id);
}
/** The conversation that somebody is in, for whoever has just written to them. from: where that was. (The user may have gone somewhere else
 *  since) */
export function talk(id: string, from = id): void { if (at === from && conversation() !== id) open(id, "talk"); }
/** Goes to something that was said, however long ago. */
export function reach(hit: Hit, words: string): void {
    if (front) tab(null);
    const is = known(hit.where);
    if (is !== conversation()) open(is, "talk");
    if (page instanceof Talk) { void page.reach(hit, words); dressHead(); }
}
/** What's in front of the user is read. */
function reads(): void {
    const where = conversation();
    if (where === null || front || !document.hasFocus()) return;
    if (where === AGORA) readAll(); else read(where);
}
const theirs = (): string[] => [...unread.keys()].filter((w) => people.has(whoseIs(w)));
const readAll = (): void => theirs().forEach(read);
/** The conversation that's shown may have been deleted. */
async function isGone(was: Talk): Promise<void> {
    const all = await ask.chaptersOf(at).catch(() => null);
    if (all && page === was && was.where !== at && !all.some((c) => chapterKey(at, c.id) === was.where)) open(at);
}
/** What's shown, from the beginning. */
export const again = (): void => open(at);
/** Its terminal instead of its conversation, or the other way round. */
export const terminal = (id: string, shown = true): void => open(id, shown ? "terminal" : "talk");

/** mine: the user has asked for it. Otherwise it only gets the keyboard if what it takes the place of had it: they may be typing in
 *  the list, or in a sheet. */
function open(where: string, as?: "talk" | "terminal" | "write" | "anew", mine = true, all = false): void {
    closePicture();
    // (of a room or a chat, there's only one)
    const id = whoseIs(where), chapter = where === id ? undefined : where.slice(id.length + 1), gives = kind === "whose" && id === at && as === "talk" && chapter === undefined;
    const had = main.contains(document.activeElement) ? document.activeElement : null, caret = had instanceof HTMLTextAreaElement && id === at ? [had.selectionStart, had.selectionEnd] as const : null;
    page?.dispose?.();
    at = id;
    // (the window opens again where it was: anywhere else, something would be marked as read that nobody looked at)
    if (id !== SETTINGS) localStorage.setItem("at", id);
    const p = person(), c = chat(), r = room(), one = p ?? c;
    if (one && !as && one.live.needs === "terminal") { as = "terminal"; shown = id; stays = false; }
    anew = as === "anew" && !!p && awake(p);
    if (one && as === "terminal" && one.live.terminal) kind = "terminal";
    else if (p && chapter === undefined && as !== "talk" && (anew || (!awake(p) && (as !== undefined || !unread.has(id))))) kind = "whose";
    else if (one || r || at === BETWEEN || at === AGORA) kind = "talk";
    else if (at === "all" || at === "new") kind = "other";
    else if (at === SETTINGS) kind = "settings";
    else return open(first());
    // (what was begun on their page goes along, when it's they who have woken up)
    if (gives && kind === "talk") moves(id, boxOf(id));
    const shell = kind === "terminal" ? new Shell(id) : null;
    page = shell ?? (kind === "talk" ? new Talk(id, chapter) : kind === "whose" ? whose(p!, all) : kind === "settings" ? new SettingsPage(setting) : at === "all" ? everybody() : beginning());
    dressHead();
    fill(main, head, shell && one!.live.needs === "terminal" ? h("p.shell-why", h("b", `${programOf(one!.harness)} needs an answer`)) : null, page.el);
    shell?.begin();
    if (page instanceof Talk) page.bottom();
    reads();
    if (beside && !isThere(at)) panel(null);
    card(wantsCard);
    moved();
    side.dress();
    // (a program's own terminal never gets it by itself: the next Enter would be an answer to what it asks)
    if (front || (!mine && (!had || kind === "terminal"))) return;
    page.focus?.();
    const now = document.activeElement;
    if (caret && now instanceof HTMLTextAreaElement && now.value === (had as HTMLTextAreaElement).value) now.setSelectionRange(...caret);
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

type View = [id: string, name: string, icon: Icon];
const VIEWS: View[] = [["chat", "Chat", "chat"], ["place", "Place", "place"]];
/** Chat, place, or what else there is to see it as. */
const shownAs = (views: View[], as: string, pick: (view: string) => void): HTMLElement => h("div.seg.shown-as", { role: "radiogroup", "aria-label": "Show it as", onkeydown: arrows }, views.map(([v, name, pic]) => h("button", { type: "button", role: "radio", "aria-checked": String(as === v), tabindex: as === v ? "0" : "-1", class: as === v ? "on" : "", title: name, onclick: (e: MouseEvent) => { pick(v); if (e.detail) page?.focus?.(); } }, icon(pic, 15), h("span.label", name))));
function dressHead(): void { redraws(head, drawHead); }
function drawHead(): void {
    main.classList.toggle("in-place", kind === "talk" && (at === AGORA ? settings.agora : room()?.view) === "place");
    const p = person(), r = room(), c = chat(), panels = extensions.filter((x) => x.on && x.panel && !x.wrong).map((x) => { const on_ = beside?.slot.id === x.id; return h("button.icon-btn.to-panel", { title: x.name, "aria-label": x.name, "aria-pressed": String(on_), class: on_ ? "on" : "", onclick: () => panel(x.id) }, icon((hasIcon(x.icon) ? x.icon : "puzzle") as Icon, 16)); });
    if (r) {
        const views: View[] = [...VIEWS, ...ways(r).map((x): View => [partOf(x.id), x.name, (hasIcon(x.icon) ? x.icon : "puzzle") as Icon])], as = views.some(([v]) => v === r.view) ? r.view : "chat";
        const there = members(r), up = there.filter(awake).length, listening = guests.filter((g) => g.rooms === "all" || g.rooms.includes(r.id));
        fill(head, h("button.title", { title: "Settings", onclick: () => sheets.room(r) }, stamp(r.scene, r.color, 30), r.name), h("span.dim.about", h("small", r.about)), h("span.grow"),
            h("button.who", { title: `${up} of ${there.length} awake`, onclick: () => sheets.room(r) }, h("span.faces", there.slice(0, 7).map((x) => h("span", { title: `${x.name}${awake(x) ? "" : ", asleep"}`, class: awake(x) ? "" : "is-asleep" }, tile(x, 24, awake(x) ? "idle" : "asleep")))), there.length > 7 ? `+${there.length - 7}` : null, listening.length ? h("span.guests", { title: `${list(listening.map((g) => g.name))} ${listening.length > 1 ? "are" : "is"} listening` }, icon("prompt", 13), String(listening.length)) : null),
            shownAs(views, as, (view) => ask.changeRoom(r.id, { view })), panels,
            button("Settings", "gear", () => sheets.room(r)));
    } else if (c) {
        // (not while another title is being written there)
        if (head.querySelector("input.title")) return;
        fill(head, h("button.title", { title: "Rename", dir: "auto", onclick: () => rename(c) }, c.title), h("span.grow"),
            kind === "terminal" ? h("button.btn.small.main", { onclick: () => terminal(at, false) }, icon("chat", 14), h("span.label", "Conversation")) : null, outOrBack(at),
            button("More", "dots", (e) => menu(chatMenu(c), near(e, { right: true }))));
    } else if (p) {
        const its = h("button.whose", { title: "About", onclick: () => card() }, tile(p, 30, awake(p) ? "idle" : "asleep"), h("b", p.name), h("span.dim", h("small", p.job)));
        lifts(its, p.id, () => people.get(p.id) ?? p);
        fill(head, kind === "whose" ? null : its, h("span.grow"),
            kind === "terminal" ? h("button.btn.small.main", { onclick: () => terminal(p.id, false) }, icon("chat", 14), h("span.label", "Conversation")) : null,
            panels, outOrBack(p.id),
            // (on their page, these are right there)
            kind === "whose" ? null : button("Conversations", "clock", (e) => chapters(p.id, near(e, { right: true }), page instanceof Talk ? page.chapter : null, (c, all) => (c === null ? open(p.id, "anew", true, all) : show(chapterKey(p.id, c)))), `to-chapters${toRead(p.id) > (unread.get(conversation() ?? "") ?? 0) ? " news" : ""}`),
            h("button.btn.small", { class: about ? "on" : "", "aria-pressed": String(!!about), title: "About", onclick: () => card() }, icon("card", 15), h("span.label", "About")),
            button("More", "dots", (e) => menu(personMenu(p), near(e, { right: true }))));
    } else if (at === AGORA) {
        const { name, scene, color, view } = agora(), up = members(agora());
        fill(head, h("b.title", stamp(scene, color, 30), name), h("span.grow"),
            h("span.who", h("span.faces", up.slice(0, 7).map((x) => h("span", { title: x.name }, tile(x, 24)))), up.length > 7 ? `+${up.length - 7}` : null),
            shownAs(VIEWS, view, (v) => ask.set({ agora: v as Settings["agora"] })));
    } else if (at === BETWEEN && page instanceof Talk) {
        const { only } = page, who = only ? people.get(only) : null, sees = (id: string | null) => () => between(id);
        // (all of them: what one of them wrote long ago may not be here yet)
        const those = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
        fill(head, h("b.title", "Private messages"), h("span.grow"),
            h("button.chip.to", { type: "button", title: "Show", onclick: (e: MouseEvent) => menu([{ label: "Everyone", icon: "everyone", check: !who, act: sees(null) }, "-", ...those.map((x) => ({ label: x.name, face: face(x, 20, awake(x) ? "idle" : "asleep"), check: x === who, act: sees(x.id) }))], near(e, { right: true })) },
                who ? [face(who, 18), h("span", who.name)] : [icon("everyone", 15), h("span", "Everyone")], icon("down", 12)),
            button("More", "dots", (e) => menu(betweenMenu(), near(e, { right: true }))));
    } else fill(head, at === "all" ? h("b.title", "Assistants") : at === SETTINGS ? [h("b.title", "Settings"), h("span.grow"), h("button.btn.small", { title: "Back to where you were (Esc)", onclick: leaves }, "Done")] : null);
}

/** Whether they have written to each other in private; or whether that one has, or was written to. */
export const wrote = (id?: string): boolean => !!lines.get(BETWEEN)?.some((l) => !l.cleared && (id === undefined || l.from === id || l.to === id));
/** What they've written to each other, or only what one of them wrote and got. */
export function between(only: string | null = null): void {
    show(BETWEEN);
    if (page instanceof Talk && page.only !== only) page.sees(only);
    dressHead();
}
export const agoraMenu = (): Items => [theirs().length ? { label: "Mark all as read", icon: "check", act: readAll } : { label: "Open", icon: "chat", act: () => show(AGORA) }];
export const betweenMenu = (): Items => [
    unread.has(BETWEEN) ? { label: "Mark as read", icon: "check", act: () => read(BETWEEN) } : null,
    { label: "Find…", icon: "search", hint: at === BETWEEN ? cmd("F") : undefined, act: () => find(BETWEEN) },
    { label: "Clear", icon: "close", act: () => ask.clear(BETWEEN) },
];

/** Out on the desktop, or back. */
const outOrBack = (who: string): HTMLElement => (who in out ? button("Back to the window", "home", () => ask.callBack(who), "to-out on") : button("Put on the desktop", "out", () => ask.takeOut(who), "to-out"));
const outItem = (who: string): Items[number] => (who in out ? { label: "Back to the window", icon: "home", act: () => ask.callBack(who) } : { label: "Put on the desktop", icon: "out", act: () => ask.takeOut(who) });
const seenItem = (who: string): Items[number] => (toRead(who) ? { label: "Mark as read", icon: "check", act: () => [...unread.keys()].filter((w) => whoseIs(w) === who).forEach(read) } : null);
export function personMenu(p: Person): Items {
    const up = awake(p), here = at === p.id;
    return [
        here ? null : { label: "Open", icon: "chat", act: () => show(p.id) },
        // (whoever's asleep begins another one on their page, and that's where the one above leads)
        (here ? kind !== "whose" : up) ? { label: "New conversation", icon: "plus", act: () => open(p.id, "anew") } : null,
        { label: "About", icon: "card", act: () => { if (!here) show(p.id); card(true); } },
        { label: "Open folder", icon: "folder", act: () => bridge.openFolder("assistant", p.id) },
        wrote(p.id) ? { label: "Private messages", icon: "letter", act: () => between(p.id) } : null,
        p.live.terminal && !(here && kind === "terminal") ? { label: "Terminal", icon: "prompt", act: () => terminal(p.id) } : null,
        here && kind === "terminal" ? { label: "Conversation", icon: "chat", act: () => terminal(p.id, false) } : null,
        outItem(p.id),
        here && kind === "talk" && !(p.id in out) ? { label: settings.perch === "up" ? "Hide mascot" : "Show mascot", icon: "mascot", act: () => ask.set({ perch: settings.perch === "up" ? "peeks" : "up" }) } : null,
        "-",
        up ? { label: "Put to sleep", icon: "moon", act: () => ask.rest(p.id) } : { label: "Wake up", icon: "sun", act: () => ask.wake(p.id) },
        up ? { label: "Stop now", icon: "stop", act: () => ask.stop(p.id) } : null,
        seenItem(p.id),
        { label: p.pinned ? "Unpin" : "Pin", icon: "pin", act: () => ask.change(p.id, { pinned: !p.pinned }) },
        lines.get(p.id)?.length ? { label: "Find…", icon: "search", hint: here ? cmd("F") : undefined, act: () => find(p.id) } : null,
        "-",
        here && page instanceof Talk ? { label: "Delete conversation…", icon: "trash", act: () => drops(p.id, page as Talk) } : null,
        { label: `Delete ${p.name}…`, icon: "trash", danger: true, act: () => sheets.letGo(p) },
    ];
}
/** The conversation that's shown. (With nothing said in it, there's none yet) */
async function drops(id: string, { chapter }: Talk): Promise<void> {
    const c = (await ask.chaptersOf(id).catch(() => [])).find((x) => x.id === chapter);
    if (c) sheets.dropChapter(id, c); else open(id, "anew");
}
export function chatMenu(c: Asked): Items {
    const id = chatKey(c.id), here = at === id;
    return [
        here ? null : { label: "Open", icon: "chat", act: () => show(id) },
        { label: "Hatch an assistant…", icon: "hatch", act: () => hatch.start(c.id) },
        outItem(id),
        { label: "Rename…", icon: "pencil", act: () => { show(id); rename(c); } },
        seenItem(id),
        { label: c.pinned ? "Unpin" : "Pin", icon: "pin", act: () => ask.changeChat(c.id, { pinned: !c.pinned }) },
        { label: "Find…", icon: "search", hint: here ? cmd("F") : undefined, act: () => find(id) },
        c.live.terminal && !(here && kind === "terminal") ? { label: "Terminal", icon: "prompt", act: () => terminal(id) } : null,
        here && kind === "terminal" ? { label: "Conversation", icon: "chat", act: () => terminal(id, false) } : null,
        "-",
        { label: "Delete…", icon: "trash", danger: true, act: () => sheets.dropChat(c) },
    ];
}
/** Another title for a chat, right where it is. */
function rename(c: Asked): void {
    const was = head.querySelector(".title"), input = h("input.title", { type: "text", value: c.title, maxlength: "60", "aria-label": "Title", spellcheck: "false" }) as HTMLInputElement;
    if (!was || at !== chatKey(c.id)) return;
    let over = false;
    const end = (save: boolean): void => { if (over) return; over = true; const title = input.value.trim(); input.remove(); if (save && title && title !== c.title) ask.changeChat(c.id, { title }); dressHead(); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(e.key === "Enter"); page?.focus?.(); } });
    input.addEventListener("blur", () => end(true));
    was.replaceWith(input);
    input.focus();
    input.select();
}
export const lastSaid = (id: string) => lines.get(id)?.findLast((l) => l.from === "you" || l.from === id) ?? null;

let toasted: HTMLElement | null = null;
export function toast(text: string): void {
    toasted?.remove();
    const el = toasted = h("div.toast", { role: "status" }, text);
    main.append(el);
    setTimeout(() => el.remove(), 7000);
}
