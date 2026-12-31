// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Somebody can be picked up wherever they're shown, and a chat in the lists. Wherever dropping it would mean something, that's said before it's dropped. And it can be
// carried out of the window: the edge holds it back for a while, and lets go. From there on it's in a window of its own, that
// follows the mouse on any screen (app/desktop.ts).

import { Body, now } from "./bodies.ts";
import type { Who } from "./bodies.ts";
import { fill, h } from "./dom.ts";
import { bridge, settings } from "./state.ts";

/** Somewhere it can be dropped, and what happens then. */
export interface Spot { el: Element | null; says: string; act(): void }
/** what: which conversation is carried. at: what's under the pointer, or null outside of the window. */
type Takes = (what: string, at: Element | null, e: { clientX: number; clientY: number }) => Spot | null;
/** What dropping it means to whoever is picked up there, where it means nothing else. held: whether it's in the hand, over this window. */
export interface Own { spot: Takes; held(is: boolean): void }
const all: Takes[] = [];
export const takes = (fn: Takes): void => { all.push(fn); };

const FAR = 6;         // px before a click becomes a carry
const LETS_GO = 72;    // px past the edge of the window before it lets go
const clamp = (v: number, from: number, to: number): number => Math.max(from, Math.min(v, to));

let spot: Spot | null = null;
function aim(to: Spot | null): void {
    if (to?.el !== spot?.el) { spot?.el?.classList.remove("takes"); to?.el?.classList.add("takes"); }
    spot = to;
}
const under = (x: number, y: number): Element | null => (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : null);
/** What it would mean to drop it there. */
function over(what: string, x: number, y: number): Spot | null {
    const at = under(x, y);
    for (const fn of all) { const to = fn(what, at, { clientX: x, clientY: y }); if (to) return to; }
    return null;
}

/** who: what it looks like. shown: its body, when that's what is picked up. It isn't there while it's in the hand. */
export function lifts(el: HTMLElement, what: string, who: () => Who, shown?: () => Body, own?: Own): void {
    el.addEventListener("pointerdown", (down) => {
        const b = (down.target as Element).closest("button");
        if (down.button !== 0 || (b && b !== el)) return;
        const its = shown?.().el;
        let hand: HTMLElement | null = null, body: Body | null = null, out = false, last = { x: down.clientX, y: down.clientY, t: now() }, strain = "";
        const says = h("span");
        const move = (e: PointerEvent): void => {
            const { clientX: x, clientY: y } = e, t = now();
            if (out) return bridge.desk("moved", { x, y });
            if (!hand) {
                if (Math.hypot(x - down.clientX, y - down.clientY) < FAR) return;
                document.body.append(hand = h("div.hand", says));
                document.body.classList.add("carrying");
                body = new Body(who());
                body.stand(hand, 0, 0, settings.size);
                body.acting.dragStart(t);
                if (its) its.style.visibility = "hidden";
                own?.held(true);
                bridge.desk("lift", { who: what });
            }
            const b = body!, feet = { x, y: y + b.tall * 0.55 }, x0 = b.half + 6, x1 = innerWidth - x0, y0 = b.tall + 6, y1 = innerHeight - 4;
            const [sx, sy, past] = ([[-1, 0, x0 - feet.x], [1, 0, feet.x - x1], [0, -1, y0 - feet.y], [0, 1, feet.y - y1]] as const).toSorted((p, q) => q[2] - p[2])[0]!;
            if (past > LETS_GO) {
                out = true;
                aim(null);
                own?.held(false);
                b.leave();
                hand.remove();
                document.body.animate([{ transform: `translate(${-sx * 4}px, ${-sy * 4}px)` }, { transform: `translate(${sx * 2}px, ${sy * 2}px)` }, { transform: "none" }], { duration: 240, easing: "ease-out" });
                return bridge.desk("carry", { who: what, x, y });
            }
            // (it goes as far as the edge, and strains against it)
            const cx = clamp(feet.x, x0, x1), cy = clamp(feet.y, y0, y1), pulls = past > 5 ? `${sx},${sy}` : "";
            if (pulls !== strain) { strain = pulls; b.acting.squeeze(pulls ? { x: sx, y: sy, edge: (sx < 0 ? cx : sx > 0 ? innerWidth - cx : sy < 0 ? cy : innerHeight - cy) / b.k } : null, t); }
            if (t > last.t) b.acting.dragMove(t, (x - last.x) / (t - last.t), (y - last.y) / (t - last.t));
            last = { x, y, t };
            hand.style.translate = `${cx}px ${cy}px`;
            // (where it's already, there's nothing to say)
            const here = pulls ? null : over(what, x, y), to = pulls ? { el: null, says: "Out on the desktop", act: () => {} } : (here?.el || !its ? here : null) ?? own?.spot(what, under(x, y), e) ?? null;
            if (to?.says !== spot?.says) fill(says, to?.says ?? "");
            aim(to);
            // (over its head, that's higher while it strains, or under its feet when that would be out of the window; never past its sides)
            const half = says.offsetWidth / 2 + 6, head = Math.round(b.tall * (pulls ? 1.45 : 1)) + 14;
            says.style.translate = `calc(-50% + ${Math.round(clamp(cx, half, Math.max(half, innerWidth - half)) - cx)}px) ${cy - head - says.offsetHeight > 4 ? `calc(-100% - ${head}px)` : "12px"}`;
        };
        const end = (drop: boolean, at?: PointerEvent): void => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", cancel);
            window.removeEventListener("keydown", key, true);
            if (!hand) return;
            const to = spot;
            document.body.classList.remove("carrying");
            // (letting go of it isn't a click on it)
            const none = (e: Event): void => { e.stopPropagation(); e.preventDefault(); };
            window.addEventListener("click", none, { capture: true, once: true });
            setTimeout(() => window.removeEventListener("click", none, true));
            // (once it's out there, that one is gone. It takes a moment to be told so)
            if (its) setTimeout(() => { its.style.visibility = ""; }, out ? 500 : 0);
            if (out) return bridge.desk(drop ? "drop" : "cancel", { who: what, x: at?.clientX ?? last.x, y: at?.clientY ?? last.y });
            aim(null);
            body!.leave();
            hand.remove();
            bridge.desk("cancel", { who: what });
            if (drop) to?.act();
            own?.held(false);
        };
        const up = (e: PointerEvent): void => { move(e); end(true, e); }, cancel = (): void => end(false), key = (e: KeyboardEvent): void => { if (e.key === "Escape" && hand) { e.preventDefault(); e.stopPropagation(); end(false); } };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
        window.addEventListener("keydown", key, true);
    });
}

/** Somebody's carried over the window from outside of it. Null: not any more. */
export function comesOver(at: { who: string; x: number; y: number } | null): void {
    aim(at ? over(at.who, at.x, at.y) : null);
    if (at) bridge.desk("spot", { says: spot?.says ?? (at.who.startsWith("chat:") ? "Back into the window" : "Goes home") });
}
/** And that's where it was let go. */
export function isDropped(): void { const to = spot; aim(null); to?.act(); }
