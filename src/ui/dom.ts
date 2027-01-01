// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Small helpers for the window: elements, icons, menus, and colours.

export { isPath, line, md, plain } from "../shared/md.ts";

type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown>;

/** h("button.btn.small", { title, onclick, data: { x: 1 }, style: { left: "3px" } }, ...children). Strings among the
 *  children are text, never markup. */
export function h(tag: string, props?: Props | Child, ...children: Child[]): HTMLElement {
    const [name, ...classes] = tag.split("."), el = document.createElement(name || "div");
    if (classes.length) el.className = classes.join(" ");
    if (props !== undefined && (props === null || typeof props !== "object" || props instanceof Node || Array.isArray(props))) { children.unshift(props as Child); props = undefined; }
    for (const [k, v] of Object.entries((props ?? {}) as Props)) {
        if (v == null || v === false) continue;
        if (k === "data") Object.assign(el.dataset, v);
        else if (k === "style") for (const [p, x] of Object.entries(v as Record<string, string>)) el.style.setProperty(p.startsWith("--") ? p : p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), x);
        else if (k === "class") el.classList.add(...String(v).split(/\s+/).filter(Boolean));
        else if (k === "html") el.innerHTML = String(v);   // (only what md() or icon() made)
        else if (k.startsWith("on")) el.addEventListener(k.slice(2), v as EventListener);
        else if (k in el && typeof v !== "string") (el as unknown as Props)[k] = v;
        else el.setAttribute(k, v === true ? "" : String(v));
    }
    if (children.length) fill(el, ...children);
    return el;
}
/** In the middle of a sentence: only the first letter is made small, because of the names. */
export const low = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** The children of an element, replaced. What's null or false among the new ones is passed over. */
export function fill(el: HTMLElement, ...children: Child[]): void {
    el.replaceChildren(...(children.flat(Infinity as 1) as Child[]).filter((c) => c != null && c !== false).map((c) => (c instanceof Node ? c : String(c))));
}

/** One of a few (a "radiogroup"): the arrow keys take the next one. Only the one that's taken is on the way of Tab. */
export const arrows = (e: KeyboardEvent): void => {
    const by = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key], all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[role=radio]")], at = all.indexOf(document.activeElement as HTMLElement);
    if (!by || at < 0) return;
    e.preventDefault();
    const next = all[(at + by + all.length) % all.length]!;
    next.focus();
    next.click();
};

/** Draws something in there again, and what had the keyboard has it still: the same row, or the same button. When what it belonged
 *  to is gone (data-id), nobody gets it: what looks the same may be the answer to something else. */
export function redraws(el: HTMLElement, draw: () => void): void {
    const on = document.activeElement as HTMLElement | null, was = on && on !== el && el.contains(on) ? on : null;
    const id = was?.closest<HTMLElement>("[data-id]")?.dataset.id, same = (x: HTMLElement): boolean => (was!.dataset.id !== undefined ? x.dataset.id === id : [x.tagName, x.title, x.textContent].join() === [was!.tagName, was!.title, was!.textContent].join());
    const all = (): HTMLElement[] => [...el.querySelectorAll<HTMLElement>("button, input, textarea, [tabindex]")], before = was ? all() : [];
    draw();
    if (!was || was.isConnected) return;
    const at = id === undefined ? el : el.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`), now = all(), there = now[before.indexOf(was)];
    // (one that says what was chosen says something else now: it's still the one in that place, when nothing came or went)
    const it = at && ([at, ...at.querySelectorAll<HTMLElement>("*")].find((x) => x !== el && same(x)) ?? (id === undefined && now.length === before.length && there?.className === was.className ? there : null));
    it?.focus({ preventScroll: true });
}

/** How much of something has come, from 0 to 1. Null: nobody knows how much there is. */
export function bar(label: string, share: number | null): HTMLElement { const el = h("div.coming", { role: "progressbar", "aria-label": label, "aria-valuemin": "0", "aria-valuemax": "100" }, h("i")); fills(el, share); return el; }
export function fills(el: Element, share: number | null): void {
    const i = el.firstElementChild as HTMLElement;
    i.classList.toggle("some", share === null);
    i.style.width = share === null ? "" : `${share * 100}%`;
    if (share === null) el.removeAttribute("aria-valuenow"); else el.setAttribute("aria-valuenow", String(Math.round(share * 100)));
}

// ---------- icons: 16 x 16 line drawings ----------
const ICONS: Record<string, string> = {
    brush: "M13.3 2.7L7.4 8.8M7.6 8.6c-1.5-1-3.4 0-3.6 1.8-.1 1.1-.6 1.8-1.5 2.2 2.2.9 5.2.4 5.7-1.8.2-.8-.1-1.6-.6-2.2z",
    plus: "M8 3v10M3 8h10",
    mascot: "M3 13V6.6A3.6 3.6 0 016.6 3h2.8A3.6 3.6 0 0113 6.6V13l-1.7-1.3L9.7 13 8 11.7 6.3 13l-1.6-1.3zM6.2 7v1.5M9.8 7v1.5",
    close: "M4 4l8 8M12 4l-8 8",
    out: "M9.5 2.5h4v4M13.5 2.5l-6 6M11.5 9.2v4.3h-9v-9h4.3",
    load: "M8 2.6v7.2M4.9 6.9L8 10l3.1-3.1M3 13.2h10",
    home: "M2.6 7.7L8 2.9l5.4 4.8M4.2 6.5v6.4h7.6V6.5M6.9 12.9V9.6h2.2v3.3",
    gear: "M8 5.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2",
    dots: "M3.4 8h.01M8 8h.01M12.6 8h.01",
    up: "M8 13V3.4M3.9 7.4L8 3.3l4.1 4.1",
    down: "M4 6.2l4 4 4-4",
    end: "M8 3v9.6M3.9 8.6L8 12.7l4.1-4.1",
    right: "M6.2 4l4 4-4 4",
    left: "M9.8 4l-4 4 4 4",
    stop: "M3.8 3.8h8.4v8.4H3.8z",
    hatch: "M8 2.1c2.5 0 4.4 3.5 4.4 6.6A4.4 4.4 0 0 1 8 13.4a4.4 4.4 0 0 1-4.4-4.7C3.6 5.6 5.5 2.1 8 2.1zM3.7 8.6l1.9-1.5 1.6 1.7 1.7-1.7 1.6 1.6 1.8-1.4",
    search: "M7 2.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4zM10.2 10.2l3.2 3.2",
    check: "M3 8.4l3.3 3.3L13 4.8",
    folder: "M2 4.2h4.2l1.4 1.6H14v6.9H2z",
    chat: "M2.5 3.5h11v7.4H7.4L4.6 13.4v-2.5H2.5z",
    prompt: "M3 4.4l3.4 3.4L3 11.2M8.2 11.6h4.8",
    dice: "M3 3h10v10H3zM5.6 5.6h.01M10.4 5.6h.01M8 8h.01M5.6 10.4h.01M10.4 10.4h.01",
    trash: "M3 4.5h10M6 4.5V2.8h4v1.7M4.4 4.5l.6 8.7h6l.6-8.7",
    moon: "M12.8 9.6A5.4 5.4 0 0 1 6.4 3.2a5.4 5.4 0 1 0 6.4 6.4z",
    sun: "M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M12.5 3.5l-1 1M4.5 11.5l-1 1",
    sidebar: "M2 3h12v10H2zM6 3v10",
    place: "M2 13h12M3.4 13V7.2M6.5 13V7.2M9.5 13V7.2M12.6 13V7.2M2.2 7.2h11.6L8 3.2z",
    everyone: "M5.8 7.4a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2zM2 12.9c.1-2.2 1.7-3.6 3.8-3.6s3.7 1.4 3.8 3.6M10.6 7.3a2 2 0 0 0 0-4M11.6 9.5c1.5.4 2.4 1.6 2.5 3.4",
    pencil: "M3 13l.7-3 7-7 2.3 2.3-7 7z",
    reply: "M6.5 4L2.8 7.7l3.7 3.7M3 7.7h6.2a4 4 0 0 1 4 4v.6",
    pin: "M6 2.4h4l-.5 4 2.1 2.2H4.4l2.1-2.2zM8 8.6v5",
    again: "M13.2 8a5.2 5.2 0 1 1-1.6-3.8M13.4 2.4v2.9h-2.9",
    warn: "M8 2.7l6 10.4H2zM8 6.7v2.9M8 11.4h.01",
    clip: "M12.6 7.6l-4.9 4.9a2.9 2.9 0 0 1-4.1-4.1l5.5-5.5a1.9 1.9 0 0 1 2.7 2.7l-5.4 5.4a.9.9 0 0 1-1.3-1.3l4.6-4.6",
    file: "M4 2.4h5l3 3v8.2H4zM9 2.4v3h3",
    letter: "M2.4 4h11.2v8.2H2.4zM2.6 4.4L8 8.7l5.4-4.3",
    clock: "M8 2.4a5.6 5.6 0 1 0 0 11.2A5.6 5.6 0 0 0 8 2.4zM8 4.9V8l2.2 1.5",
    calendar: "M2.6 4h10.8v9.2H2.6zM2.6 7h10.8M5.4 2.5v2.7M10.6 2.5v2.7",
    chart: "M2.4 13.4h11.2M4.6 10.8V7.6M8 10.8V3.2M11.4 10.8V5.6",
    gauge: "M3.2 12.2a5.9 5.9 0 1 1 9.6 0M8 9.2l2.7-3.3M8 9.2h.01",
    book: "M8 4.2C6.6 3.2 4.6 2.9 2.4 3.2v9.2c2.2-.3 4.2 0 5.6 1 1.4-1 3.4-1.3 5.6-1V3.2C11.4 2.9 9.4 3.2 8 4.2zM8 4.2v9.2",
    bell: "M4.2 11V7.2a3.8 3.8 0 0 1 7.6 0V11l1.2 1.3H3zM6.8 14h2.4M8 3.4V2.2",
    bolt: "M9 2L3.8 9.2h3.8L7 14l5.2-7.2H8.4z",
    chip: "M4.5 4.5h7v7h-7zM6.3 1.8v2.7M9.7 1.8v2.7M6.3 11.5v2.7M9.7 11.5v2.7M1.8 6.3h2.7M1.8 9.7h2.7M11.5 6.3h2.7M11.5 9.7h2.7",
    key: "M10 2.5a3.5 3.5 0 1 0-2.9 5.5L3 12v1.5h2.2V12h1.5v-1.5h1.6L9 9.4A3.5 3.5 0 0 0 10 2.5zM11 5h.01",
    lock: "M3.9 7.3h8.2v6.1H3.9zM5.6 7.1V5.2a2.4 2.4 0 0 1 4.8 0v1.9",
    unlock: "M3.9 7.3h8.2v6.1H3.9zM5.6 7.1V4.6a2.4 2.4 0 0 1 4.6-1",
    globe: "M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zM2.2 8h11.6M8 2.2c3.2 3.4 3.2 8.2 0 11.6M8 2.2c-3.2 3.4-3.2 8.2 0 11.6",
    heart: "M8 13.2C4.4 10.6 2.4 8.6 2.4 6.2a2.8 2.8 0 0 1 5.6-.8 2.8 2.8 0 0 1 5.6.8c0 2.4-2 4.4-5.6 7z",
    star: "M8 2.4l1.7 3.6 3.9.5-2.9 2.7.8 3.9L8 11.2l-3.5 1.9.8-3.9-2.9-2.7 3.9-.5z",
    list: "M5.8 4.2h7.6M5.8 8h7.6M5.8 11.8h7.6M2.8 4.2h.01M2.8 8h.01M2.8 11.8h.01",
    puzzle: "M3 5.6h2.6a1.7 1.7 0 1 1 3.2 0H11v2.6a1.7 1.7 0 1 1 0 3.2V13H3z",
    copy: "M5.6 5.6h7.6v7.6H5.6zM10.4 5.4V2.8H2.8v7.6h2.6",
    card: "M2.2 3.4h11.6v9.2H2.2zM5.8 6.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM3.8 11c.2-1 .9-1.5 2-1.5s1.8.5 2 1.5M10 6.7h2M10 9.2h2",
};
export type Icon = keyof typeof ICONS & string;
export const hasIcon = (name: string): boolean => Object.hasOwn(ICONS, name);
export function icon(name: Icon, size = 16): SVGSVGElement {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 16 16", width: size, height: size, class: `icon${name === "dots" || name === "dice" ? " fat" : name === "stop" ? " solid" : ""}`, "aria-hidden": "true" })) el.setAttribute(k, String(v));
    el.innerHTML = `<path d="${ICONS[name] ?? ""}"/>`;
    return el;
}
export const button = (name: string, i: Icon, act: (e: MouseEvent) => void, cls = ""): HTMLElement => h("button.icon-btn", { class: cls, title: name, "aria-label": name, onclick: (e: MouseEvent) => { e.stopPropagation(); act(e); } }, icon(i));

// ---------- words ----------

document.addEventListener("click", (e) => {
    const b = (e.target as Element).closest?.<HTMLElement>("pre > .copy");
    if (!b) return;
    void navigator.clipboard.writeText(b.nextElementSibling?.textContent ?? "");
    b.textContent = "Copied";
    setTimeout(() => { b.textContent = "Copy"; }, 1400);
});

const DAY = 86_400_000, midnight = (at = Date.now()): number => new Date(at).setHours(0, 0, 0, 0);
// (hours the way that the system writes them, and not the way that its language does: many have it in English with 24 of them)
const hours = ((): Intl.DateTimeFormat => { const how = { hour: "2-digit", minute: "2-digit" } as const; try { return new Intl.DateTimeFormat((window as { agorable?: { region?: string } }).agorable?.region || [], how); } catch { return new Intl.DateTimeFormat([], how); } })();
export const time = (at: number): string => hours.format(at);
export const sameDay = (a: number, b: number): boolean => midnight(a) === midnight(b);
/** "08:00", the way this computer writes it. */
export const hour = (at: string): string => time(new Date(2000, 0, 1, ...(at.split(":").map(Number) as [number, number])).getTime());
/** 14:02 today, then Yesterday, Friday, 9 December. */
export function when(at: number, short = true): string {
    const today = midnight(), d = new Date(at);
    if (at >= today) return short ? time(at) : "Today";
    if (at >= today - DAY) return "Yesterday";
    if (at >= today - 6 * DAY) return d.toLocaleDateString("en", { weekday: short ? "short" : "long" });
    return d.toLocaleDateString("en-GB", { day: "numeric", month: short ? "short" : "long", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
}
/** The same for what's to come, within a week: "tomorrow at 08:00". */
export const ahead = (at: number): string => `${sameDay(at, Date.now()) ? "today" : sameDay(at, Date.now() + DAY) ? "tomorrow" : `on ${new Date(at).toLocaleDateString("en", { weekday: "long" })}`} at ${time(at)}`;
/** The letter that's pressed along with Ctrl or ⌘. Where the keys write others (Russian, Greek), it's the one at that place. */
export const letter = (e: KeyboardEvent): string => (/^Key[A-Z]$/.test(e.code) && !/^[ -~]$/.test(e.key) ? e.code.slice(3) : e.key).toLowerCase();
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const list = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

// ---------- menus ----------

/** more: it leads to another menu. note: a fact to choose by, on the same line. tip: once it's pointed at. */
export interface Item { label: string; note?: string | null; tip?: string; icon?: Icon; face?: Node; check?: boolean; hint?: string; more?: boolean; danger?: boolean; act?: () => void }
export type Items = (Item | "-" | { title: string } | null | false)[];
export interface Where { x: number; y: number; up?: boolean; right?: boolean }

const layer = h("div.menus");
/** What the keys do first in what's open. True: that one was for it. */
let keys: ((e: KeyboardEvent) => boolean) | null = null;
/** Who gets the keyboard back after that. */
let had: HTMLElement | null = null;
export function closeMenus(): void {
    const back = layer.contains(document.activeElement) ? had : null;
    layer.replaceChildren();
    keys = had = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
}
document.addEventListener("pointerdown", (e) => { if (!layer.contains(e.target as Node)) closeMenus(); }, true);
document.addEventListener("keydown", (e) => {
    if (!layer.firstChild) return;
    if (keys?.(e)) { e.preventDefault(); e.stopPropagation(); return; }
    const all = [...layer.querySelectorAll<HTMLElement>(".menu-item")], at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") closeMenus();
    else if (e.key === "ArrowDown") all[(at + 1) % all.length]?.focus();
    else if (e.key === "ArrowUp") all[(at - 1 + all.length) % all.length]?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
}, true);
window.addEventListener("blur", closeMenus);

/** The part of the window where there's room for that: all of it, unless some of it is past the edge of the screen. */
interface Room { left: number; top: number; right: number; bottom: number }
let inside = (): Room => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });
export const menusFit = (where: () => Room): void => { inside = where; };
export const roomFor = (): Room => inside();
let spot: Where = { x: 0, y: 0 };
/** Something that's there until one clicks elsewhere, or presses Escape. its: what the keys do in there. */
export function popup(box: HTMLElement, where: Where, its: typeof keys = null): void {
    const { x, y, up = false, right = false } = spot = where, focused = document.activeElement as HTMLElement | null, { left, top, right: end, bottom } = inside();
    // (from one of the buttons under a box to write in, one goes on writing)
    if (!layer.contains(focused)) had = focused?.closest(".composer, .ask-line")?.querySelector("textarea") ?? focused;
    keys = its;
    if (!layer.isConnected) document.body.append(layer);
    layer.style.setProperty("--room", `${bottom - top}px`);
    layer.replaceChildren(box);
    const fit = (v: number, size: number, from: number, to: number): number => Math.max(from + 6, Math.min(v, to - size - 6));
    box.style.left = `${fit(right ? x - box.offsetWidth : x, box.offsetWidth, left, end)}px`;
    box.style.top = `${fit(up ? y - box.offsetHeight : y, box.offsetHeight, top, bottom)}px`;
}
/** Another one where the last one was: for what has more to choose from, or more to say. */
export const next = (items: Items): void => menu(items, spot), again = (box: HTMLElement): void => { popup(box, spot); box.querySelector("button")?.focus({ preventScroll: true }); };
export function menu(items: Items, where: Where): void {
    popup(h("div.menu.scrolls", { role: "menu" }, items.map((it) => {
        if (!it) return null;
        if (it === "-") return h("hr");
        if ("title" in it) return h("div.menu-title", it.title);
        return h("button.menu-item", { ...(it.check === undefined ? { role: "menuitem" } : { role: "menuitemradio", "aria-checked": String(it.check) }), title: it.tip, class: `${it.danger ? "danger" : ""}${it.check ? " on" : ""}`, onclick: () => { closeMenus(); it.act?.(); } },
            h("span.menu-mark", it.face ?? (it.check !== undefined ? (it.check ? icon("check", 14) : "") : it.icon ? icon(it.icon, 15) : "")),
            h("span.menu-label", it.label), it.note ? h("small", it.note) : null, it.hint ? h("kbd", it.hint) : it.more ? h("span.menu-mark", icon("right", 12)) : null);
    })), where);
}
/** Next to what was clicked. */
export function near(e: Event | HTMLElement, { up = false, right = false } = {}): Where {
    const r = ((e instanceof HTMLElement ? e : e.currentTarget) as HTMLElement).getBoundingClientRect();
    return { x: right ? r.right : r.left, y: up ? r.top - 6 : r.bottom + 5, up, right };
}
/** The same, over it when it's further down than that. */
export function under(e: Event, much = 0.4): Where {
    const { top, bottom } = inside();
    return near(e, { up: (e.currentTarget as HTMLElement).getBoundingClientRect().top - top > (bottom - top) * much });
}

// ---------- colours ----------
// Somebody's colour, in the shades that keep words readable on it, or in it.

type Rgb = [number, number, number];
const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: Rgb): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: Rgb, b: Rgb, k: number): Rgb => a.map((v, i) => v + (b[i]! - v) * k) as Rgb;
const linear = (v: number): number => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const light = (c: Rgb): number => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);
const contrast = (a: Rgb, b: Rgb): number => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
function reach(c: Rgb, to: Rgb, against: Rgb, ratio: number): Rgb {
    for (let k = 0; k <= 1; k += 0.05) { const m = mix(c, to, k); if (contrast(m, against) >= ratio) return m; }
    return to;
}
const INK = parse("#2B2233"), CREAM = parse("#FFF5E2"), WHITE: Rgb = [255, 255, 255], BLACK: Rgb = [0, 0, 0];

export const dark = (): boolean => document.documentElement.dataset.look === "dark";
/** night: what they're on is dark, whatever the rest of the window looks like. */
export function shades(color: string, night = dark()): Record<string, string> {
    const c = parse(/^#[0-9a-f]{6}$/i.test(color) ? color : "#8A8296"), page = parse(night ? "#211B28" : "#FFFFFF"), away = night ? WHITE : BLACK;
    const on = contrast(c, INK) >= 4.5 || contrast(c, INK) > contrast(c, CREAM) ? INK : CREAM;
    return {
        "--a": hex(reach(c, on === INK ? WHITE : BLACK, on, 4.5)), "--on-a": hex(on),
        "--a-text": hex(reach(c, away, page, 4.5)), "--a-line": hex(reach(c, away, page, night ? 2.6 : 2)),
        "--a-soft": hex(mix(page, c, night ? 0.2 : 0.16)), "--a-softer": hex(mix(page, c, night ? 0.1 : 0.08)),
    };
}
export const paint = (el: HTMLElement, color: string, night = dark()): void => { for (const [k, v] of Object.entries(shades(color, night))) el.style.setProperty(k, v); };
