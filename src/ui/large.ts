// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A picture as large as there's room for, in front of everything else in its window. A click on it makes it twice as large, and then
// it's moved with the mouse or the wheel. From there it opens in the program that's for it, too.

import { button, h } from "./dom.ts";
import { bridge } from "./state.ts";

/** Where there's room for it in a window that isn't filled: that's only as far as it may reach. up: it stands on the bottom of that. */
export interface Reach { left: number; top: number; right: number; bottom: number; up: boolean }
let open: { place(): void; end(): void } | null = null;
export const close = (): void => open?.end();
/** There's room for it somewhere else now. */
export const place = (): void => open?.place();

/** all: those it came with. The arrows at its sides go from one to the next, and so do those on the keyboard. */
export function large(file: string, all: string[] = [file], reach: (() => Reach) | null = null): void {
    close();
    // (from a picture that was clicked, one goes on writing. With the keyboard, one goes on from there)
    const on = document.activeElement as HTMLElement | null, from = on?.matches(":focus-visible") ? on : document.querySelector<HTMLElement>(".composer textarea") ?? on, behind = document.querySelector<HTMLElement>(".window"), was = !!behind?.inert;
    let at = Math.max(0, all.indexOf(file)), img: HTMLImageElement | null = null, twice = false, moved = false;
    const turns = all.length > 1 ? [button("Previous", "left", () => go(-1)), button("Next", "right", () => go(1))] : [], nth = h("span.large-nth");
    // (where there's no room at its sides, they're below it with the others)
    const room = h("div.large-room"), does = h("div.large-does", reach ? turns : null, turns.length ? nth : null, button("Open outside of Agorable", "out", out), button("Close", "close", end));
    const card = h("div.large-card", room, does), el = h("div.large", { class: [reach ? "beside" : "", turns.length ? "many" : ""].join(" ").trim(), role: "dialog", "aria-modal": String(!reach), tabindex: "-1", onclick: (e: Event) => { if (!(e.target as Element).closest("img, .large-does, .icon-btn")) end(); } }, reach ? null : turns[0], card, reach ? null : turns[1]);

    /** As large as it fits, but no larger than it is by itself (a drawing made of lines has no size of its own). */
    function fit(): void {
        if (!img) return;
        const around = (...of: string[]): number => [el, card].reduce((n, x) => of.reduce((n, p) => n + (parseFloat(getComputedStyle(x).getPropertyValue(p)) || 0), n), 0);
        const wide = el.clientWidth - around("padding-left", "padding-right"), high = el.clientHeight - around("padding-top", "padding-bottom", "row-gap") - (reach ? does.offsetHeight : 0);
        const w = img.naturalWidth || 800, hh = img.naturalHeight || 600, lines = /\.svg$/i.test(all[at]!), k = Math.min(wide / w, high / hh, lines ? Infinity : 1), now = !twice ? k : lines ? k * 2 : Math.max(1, k * 2);
        Object.assign(img.style, { width: `${Math.max(1, Math.floor(w * now))}px`, height: `${Math.max(1, Math.floor(hh * now))}px` });
    }
    /** Twice as large, or as it was. What was clicked stays under the mouse. */
    function turn(e: MouseEvent | null): void {
        const a = img!.getBoundingClientRect(), x = e ? e.clientX : a.left + a.width / 2, y = e ? e.clientY : a.top + a.height / 2;
        twice = !twice;
        el.classList.toggle("twice", twice);
        fit();
        const b = img!.getBoundingClientRect();
        room.scrollLeft += b.left + ((x - a.left) / a.width) * b.width - x;
        room.scrollTop += b.top + ((y - a.top) / a.height) * b.height - y;
    }
    /** Once it can be drawn it's there at once, in its size: until then, there's the one before. */
    function draw(): void {
        const is = all[at]!, name = is.split(/[\\/]/).pop()!, next = h("img", { role: "button", tabindex: "0", draggable: "false", alt: name, src: `/picture?path=${encodeURIComponent(is)}` }) as HTMLImageElement, still = (): boolean => open === mine && all[at] === is;
        el.setAttribute("aria-label", all.length > 1 ? `${name}, ${at + 1} of ${all.length}` : name);
        nth.textContent = `${at + 1} / ${all.length}`;
        next.decode().then(() => {
            if (!still()) return;
            const keys = !document.activeElement?.closest(".large .icon-btn");
            twice = false;
            el.classList.remove("twice");
            room.replaceChildren(img = next);
            fit();
            if (keys) img.focus({ preventScroll: true });
        // (it's gone, or that's not what it is: then it says so, or something else can show it)
        }, () => { if (still()) out(); });
    }
    function go(by: number): void { at = (at + by + all.length) % all.length; draw(); }
    function out(): void { const f = all[at]!; end(); bridge.openPath(f); }
    function end(): void {
        if (open !== mine) return;
        open = null;
        sized.disconnect();
        document.removeEventListener("keydown", key, true);
        el.remove();
        if (behind) behind.inert = was;
        if (from?.isConnected) from.focus({ preventScroll: true });
    }
    /** Before anybody else hears of it: what's behind has a use for these as well. */
    function key(e: KeyboardEvent): void {
        const by = ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[e.key];
        if (e.key === "Escape") end(); else if (by && all.length > 1) go(by); else if (img && e.target === img && ["Enter", " "].includes(e.key)) turn(null); else return;
        e.preventDefault();
        e.stopPropagation();
    }

    room.addEventListener("click", (e) => { if (e.target === img && !moved) turn(e); });
    room.addEventListener("pointerdown", (e) => {
        moved = false;
        if (!twice || e.button || e.target !== img) return;
        const held = img!, x = e.clientX + room.scrollLeft, y = e.clientY + room.scrollTop;
        const move = (m: PointerEvent): void => { moved ||= Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 4; if (moved) room.scrollTo(x - m.clientX, y - m.clientY); };
        held.setPointerCapture(e.pointerId);
        held.addEventListener("pointermove", move);
        held.addEventListener("lostpointercapture", () => held.removeEventListener("pointermove", move), { once: true });
    });

    const sized = new ResizeObserver(fit), mine = open = {
        end,
        place: () => { const r = reach?.(); if (r) { el.classList.toggle("up", r.up); Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` }); } },
    };
    mine.place();
    document.body.append(el);
    if (behind) behind.inert = true;
    document.addEventListener("keydown", key, true);
    el.focus({ preventScroll: true });
    sized.observe(el);
    draw();
}
