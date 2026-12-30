// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an extension has next to the clock (app/clock.ts has the other side of it): the page that opens over its icon, and the
// icon itself, drawn from what the extension says it shows. As large as it's there, so that it's sharp.

import "./css/base.css";
import "./css/extensions.css";
import { fill, h } from "./dom.ts";
import { around, Frame } from "./frames.ts";
import { get, mark } from "./slot.ts";
import { begin, bridge, isThere, on } from "./state.ts";
import type { ExtensionInfo, Shows } from "../shared/types.ts";

const id = new URLSearchParams(location.search).get("id")!, { desk } = bridge, FONT = '"Segoe UI Variable Text", "Segoe UI", -apple-system, "Inter", sans-serif';
const there = (where: string): string => { if (!isThere(where)) throw new Error(`There's no conversation called "${where}".`); return where; };
around.go = (where) => bridge.front({ where: there(where) });
around.draft = (to, text, by) => bridge.front({ where: to === "new" ? to : there(to), text, by });

let frame: Frame | null = null, version = 0, look = { size: 16, dark: true }, drawn = "";
const INK = { dark: { "": "#FFFFFF", good: "#6CCB8F", warn: "#F2C766", bad: "#FF8A99" }, light: { "": "#1F1A24", good: "#1F7A45", warn: "#9A5B00", bad: "#C42B45" } };
const picture = (src: string): Promise<HTMLImageElement> => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => fail(new Error("That isn't a picture.")); i.src = src; });

/** Words as large as they fit, a level under them; or the level alone, all around. */
function draws(c: CanvasRenderingContext2D, { text, level, tone }: Shows, size: number, dark: boolean): void {
    const inks = INK[dark ? "dark" : "light"], ink = inks[tone], rest = dark ? "rgba(255, 255, 255, .28)" : "rgba(31, 26, 36, .22)", bar = text && level !== null ? Math.max(2, Math.round(size * 0.17)) : 0;
    if (text) {
        const room = size - (bar ? bar + Math.max(1, Math.round(size / 16)) : 0), font = (px: number): string => `600 ${px}px ${FONT}`;
        let px = Math.round(room * 1.3);
        c.font = font(px);
        // (what's tall is a digit or a capital: there's nothing under the line)
        const { width, actualBoundingBoxAscent: high } = c.measureText(text), k = Math.min(size / width, room / high, 1);
        px = Math.floor(px * k * 2) / 2;
        c.font = font(px);
        const m = c.measureText(text), up = m.actualBoundingBoxAscent;
        c.fillStyle = bar ? inks[""] : ink;
        c.textAlign = "center";
        c.fillText(text, size / 2, Math.round((room + up) / 2));
    }
    if (level === null) return;
    if (bar) {
        for (const [part, color] of [[1, rest], [level, ink]] as const) { if (!part) continue; c.fillStyle = color; c.beginPath(); c.roundRect(0, size - bar, Math.max(bar, size * part), bar, bar / 2); c.fill(); }
        return;
    }
    const wide = size * 0.2, from = -Math.PI / 2;
    c.lineWidth = wide;
    for (const [part, color] of [[1, rest], [level, ink]] as const) { if (!part) continue; c.strokeStyle = color; c.beginPath(); c.arc(size / 2, size / 2, (size - wide) / 2, from, from + 2 * Math.PI * part); c.stroke(); }
}
async function icon(x: ExtensionInfo): Promise<void> {
    const s = x.shows, is = JSON.stringify([s, look, x.icon, x.name]);
    if (is === drawn) return;
    drawn = is;
    const { size, dark } = look, canvas = h("canvas", { width: String(size), height: String(size) }) as HTMLCanvasElement, c = canvas.getContext("2d")!;
    if (s && !s.image && (s.text || s.level !== null)) draws(c, s, size, dark);
    else {
        // (nothing said yet: that's its own mark. As a picture it's on its own, without the styles of this page)
        const own = mark(x, size);
        for (const [k, v] of Object.entries({ xmlns: "http://www.w3.org/2000/svg", fill: "none", stroke: INK[dark ? "dark" : "light"][s?.tone ?? ""], "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" })) own.setAttribute(k, v);
        const src = s?.image || `data:image/svg+xml,${encodeURIComponent(own.outerHTML)}`, all = await picture(src).catch(() => null);
        // (something newer may be there by now)
        if (is !== drawn) return;
        if (all) { const k = Math.min(size / all.width, size / all.height); c.drawImage(all, (size - all.width * k) / 2, (size - all.height * k) / 2, all.width * k, all.height * k); }
    }
    desk("icon", { png: canvas.toDataURL(), tip: s?.tip ? `${x.name}: ${s.tip}` : x.name });
}
function dress(): void {
    const x = get(id);
    if (!x?.on || !x.clock || x.wrong) return;
    if (!frame || version !== x.version) {
        frame?.dispose();
        version = x.version;
        const f = frame = new Frame(id, "clock"), i = f.el.firstElementChild as HTMLElement;
        f.onfit = (_, high) => { i.style.height = `${high}px`; desk("high", { high }); };
        f.onclose = () => desk("shut");
        // (the next time that somebody wants to see it, it begins again)
        f.onstuck = () => { f.dispose(); frame = null; desk("shut"); };
        fill(document.body, f.el);
    }
    void icon(x);
}
bridge.onDesk((what, data) => { if (what === "look") { look = data as typeof look; dress(); } });
await begin();
on("extensions", dress);
window.addEventListener("focus", () => frame?.el.querySelector("iframe")?.focus());
desk("ready");
