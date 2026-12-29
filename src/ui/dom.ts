// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Small helpers for the window: elements, icons, menus, the Markdown that assistants write in, and colours.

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

// ---------- icons: 16 x 16 line drawings ----------
const ICONS: Record<string, string> = {
    plus: "M8 3v10M3 8h10",
    close: "M4 4l8 8M12 4l-8 8",
    out: "M9.5 2.5h4v4M13.5 2.5l-6 6M11.5 9.2v4.3h-9v-9h4.3",
    gear: "M8 5.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2",
    dots: "M3.4 8h.01M8 8h.01M12.6 8h.01",
    up: "M8 13V3.4M3.9 7.4L8 3.3l4.1 4.1",
    down: "M4 6.2l4 4 4-4",
    right: "M6.2 4l4 4-4 4",
    stop: "M5 5h6v6H5z",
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
    globe: "M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zM2.2 8h11.6M8 2.2c3.2 3.4 3.2 8.2 0 11.6M8 2.2c-3.2 3.4-3.2 8.2 0 11.6",
    heart: "M8 13.2C4.4 10.6 2.4 8.6 2.4 6.2a2.8 2.8 0 0 1 5.6-.8 2.8 2.8 0 0 1 5.6.8c0 2.4-2 4.4-5.6 7z",
    star: "M8 2.4l1.7 3.6 3.9.5-2.9 2.7.8 3.9L8 11.2l-3.5 1.9.8-3.9-2.9-2.7 3.9-.5z",
    list: "M5.8 4.2h7.6M5.8 8h7.6M5.8 11.8h7.6M2.8 4.2h.01M2.8 8h.01M2.8 11.8h.01",
    puzzle: "M3 5.6h2.6a1.7 1.7 0 1 1 3.2 0H11v2.6a1.7 1.7 0 1 1 0 3.2V13H3z",
    card: "M2.2 3.4h11.6v9.2H2.2zM5.8 6.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM3.8 11c.2-1 .9-1.5 2-1.5s1.8.5 2 1.5M10 6.7h2M10 9.2h2",
};
export type Icon = keyof typeof ICONS & string;
export const hasIcon = (name: string): boolean => Object.hasOwn(ICONS, name);
export function icon(name: Icon, size = 16): SVGSVGElement {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 16 16", width: size, height: size, class: `icon${name === "dots" || name === "dice" ? " fat" : ""}`, "aria-hidden": "true" })) el.setAttribute(k, String(v));
    el.innerHTML = `<path d="${ICONS[name] ?? ""}"/>`;
    return el;
}
export const button = (name: string, i: Icon, act: (e: MouseEvent) => void, cls = ""): HTMLElement => h("button.icon-btn", { class: cls, title: name, "aria-label": name, onclick: (e: MouseEvent) => { e.stopPropagation(); act(e); } }, icon(i));

// ---------- words ----------

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
// Where a file is, written in full. (Not one of another computer: only looking for it would tell that computer who's here.)
const PATH = String.raw`(?:[A-Za-z]:[\\/]|/(?:Users|home|tmp|var|opt|etc|mnt|media|srv|Volumes|private)/)`;
export const isPath = (s: string): boolean => new RegExp(`^${PATH}[^\n<>"|?*]*$`).test(s);
const toPath = (s: string, shown = s): string => `<a class="path" role="button" tabindex="0" data-path="${s.replace(/:\d+(?:[:-]\d+)?$/, "")}" title="Open it">${shown}</a>`;
const LOOSE = new RegExp(`(^|[\\s(])(${PATH}(?:[^\\s<>"|?*&]|&amp;|&#39;)*[^\\s<>"|?*&.,;:!)])`, "g");

// Everything is escaped first, so a message can't bring markup of its own; and only web addresses and files become links.
const words = (s: string): string => s
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<]*[^\s<.,;:!?)])/g, '$1<a href="$2" target="_blank">$2</a>')
    .replace(LOOSE, (_, before: string, file: string) => `${before}${toPath(file)}`)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*)[*_](?=$|[\s).,;:!?])/g, "$1<i>$2</i>");
export const line = (s: string): string => esc(s).split(/(`[^`]+`)/).map((p) => (/^`.+`$/.test(p) ? `<code>${isPath(p.slice(1, -1)) ? toPath(p.slice(1, -1)) : p.slice(1, -1)}</code>` : words(p))).join("");
/** The Markdown that assistants write in, as far as a chat needs it: paragraphs, lists, titles, bold and code. */
export function md(text: string): string {
    return text.split(/(```[\s\S]*?(?:```|$))/).map((part) => {
        const block = /^```[^\n]*\n?([\s\S]*?)\n?(?:```)?$/.exec(part);
        if (part.startsWith("```") && block) return `<pre><button class="copy" type="button">Copy</button><code>${esc(block[1]!)}</code></pre>`;
        const out: string[] = [];
        let list: string[] = [], kind = "", para: string[] = [];
        const flush = (): void => {
            if (para.length) out.push(`<p>${para.join("<br>")}</p>`);
            if (list.length) out.push(`<${kind}>${list.map((l) => `<li>${l}</li>`).join("")}</${kind}>`);
            para = []; list = [];
        };
        for (const l of part.split("\n")) {
            const item = /^\s*(?:([-*])|\d+[.)])\s+(.*)$/.exec(l), title = /^#{1,6}\s+(.*)$/.exec(l);
            if (item) { const k = item[1] ? "ul" : "ol"; if (para.length || k !== kind) flush(); kind = k; list.push(line(item[2]!)); }
            else if (!l.trim()) { if (para.length) flush(); }
            else if (title) { flush(); out.push(`<p><b>${line(title[1]!)}</b></p>`); }
            else if (list.length && /^\s/.test(l)) list[list.length - 1] += `<br>${line(l.trim())}`;
            else { if (list.length) flush(); para.push(line(l)); }
        }
        flush();
        return out.join("");
    }).join("");
}
export const plain = (text: string): string => text.replace(/```[^\n]*\n?/g, "").replace(/[`*]/g, "").replace(/\s+/g, " ").trim();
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
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const list = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

// ---------- menus ----------

export interface Item { label: string; note?: string | null; icon?: Icon; face?: Node; check?: boolean; hint?: string; danger?: boolean; act?: () => void }
export type Items = (Item | "-" | { title: string } | null | false)[];
export interface Where { x: number; y: number; up?: boolean; right?: boolean }

const layer = h("div.menus");
export const closeMenus = (): void => layer.replaceChildren();
document.addEventListener("pointerdown", (e) => { if (!layer.contains(e.target as Node)) closeMenus(); }, true);
document.addEventListener("keydown", (e) => {
    if (!layer.firstChild) return;
    const all = [...layer.querySelectorAll<HTMLElement>(".menu-item")], at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") closeMenus();
    else if (e.key === "ArrowDown") all[(at + 1) % all.length]?.focus();
    else if (e.key === "ArrowUp") all[(at - 1 + all.length) % all.length]?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
}, true);
window.addEventListener("blur", closeMenus);

export function menu(items: Items, { x, y, up = false, right = false }: Where): void {
    const box = h("div.menu.scrolls", { role: "menu" }, items.map((it) => {
        if (!it) return null;
        if (it === "-") return h("hr");
        if ("title" in it) return h("div.menu-title", it.title);
        return h("button.menu-item", { role: "menuitem", class: `${it.danger ? "danger" : ""}${it.check ? " on" : ""}`, onclick: () => { closeMenus(); it.act?.(); } },
            h("span.menu-mark", it.face ?? (it.check !== undefined ? (it.check ? icon("check", 14) : "") : it.icon ? icon(it.icon, 15) : "")),
            h("span.menu-label", it.label, it.note ? h("small", it.note) : null), it.hint ? h("kbd", it.hint) : null);
    }));
    if (!layer.isConnected) document.body.append(layer);
    layer.replaceChildren(box);
    const fit = (v: number, size: number, all: number): number => Math.max(6, Math.min(v, all - size - 6));
    box.style.left = `${fit(right ? x - box.offsetWidth : x, box.offsetWidth, innerWidth)}px`;
    box.style.top = `${fit(up ? y - box.offsetHeight : y, box.offsetHeight, innerHeight)}px`;
}
/** Next to what was clicked. */
export function near(e: Event | HTMLElement, { up = false, right = false } = {}): Where {
    const r = ((e instanceof HTMLElement ? e : e.currentTarget) as HTMLElement).getBoundingClientRect();
    return { x: right ? r.right : r.left, y: up ? r.top - 6 : r.bottom + 5, up, right };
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
export function shades(color: string): Record<string, string> {
    const night = dark(), c = parse(/^#[0-9a-f]{6}$/i.test(color) ? color : "#8A8296"), page = parse(night ? "#211B28" : "#FFFFFF"), away = night ? WHITE : BLACK;
    const on = contrast(c, INK) >= 4.5 || contrast(c, INK) > contrast(c, CREAM) ? INK : CREAM;
    return {
        "--a": hex(reach(c, on === INK ? WHITE : BLACK, on, 4.5)), "--on-a": hex(on),
        "--a-text": hex(reach(c, away, page, 4.5)), "--a-line": hex(reach(c, away, page, night ? 2.6 : 2)),
        "--a-soft": hex(mix(page, c, night ? 0.2 : 0.16)), "--a-softer": hex(mix(page, c, night ? 0.1 : 0.08)),
    };
}
export const paint = (el: HTMLElement, color: string): void => { for (const [k, v] of Object.entries(shades(color))) el.style.setProperty(k, v); };
