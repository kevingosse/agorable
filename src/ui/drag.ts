// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's in the list can be picked up. Wherever dropping it would mean something, that's said before it's dropped.

import { fill, h } from "./dom.ts";

/** Somewhere it can be dropped, and what happens then. */
export interface Spot { el: Element | null; says: string; act(): void }
/** what: which conversation is carried. at: what's under the pointer, or null outside of the window. */
type Takes = (what: string, at: Element | null, e: PointerEvent) => Spot | null;
const all: Takes[] = [];
export const takes = (fn: Takes): void => { all.push(fn); };

const FAR = 6;   // px before a click becomes a carry

/** pic: what's carried, as it looks in the hand. */
export function lifts(el: HTMLElement, what: string, pic: () => Node): void {
    el.addEventListener("pointerdown", (down) => {
        if (down.button !== 0 || (down.target as Element).closest("button")) return;
        let hand: HTMLElement | null = null, spot: Spot | null = null;
        const says = h("span"), aim = (to: Spot | null): void => {
            if (to?.el !== spot?.el) { spot?.el?.classList.remove("takes"); to?.el?.classList.add("takes"); }
            if (to?.says !== spot?.says) fill(says, to?.says ?? "");
            spot = to;
        };
        const move = (e: PointerEvent): void => {
            if (!hand) {
                if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < FAR) return;
                document.body.append(hand = h("div.hand", pic(), says));
                document.body.classList.add("carrying");
            }
            hand.style.translate = `${e.clientX}px ${e.clientY}px`;
            const inside = e.clientX >= 0 && e.clientY >= 0 && e.clientX < innerWidth && e.clientY < innerHeight, at = inside ? document.elementFromPoint(e.clientX, e.clientY) : null;
            let to: Spot | null = null;
            for (const fn of all) if ((to = fn(what, at, e))) break;
            aim(to);
        };
        const over = (drop: boolean): void => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", cancel);
            window.removeEventListener("keydown", key, true);
            if (!hand) return;
            const to = spot;
            aim(null);
            hand.remove();
            document.body.classList.remove("carrying");
            // (letting go of it isn't a click on it)
            const none = (e: Event): void => { e.stopPropagation(); e.preventDefault(); };
            window.addEventListener("click", none, { capture: true, once: true });
            setTimeout(() => window.removeEventListener("click", none, true));
            if (drop) to?.act();
        };
        const up = (e: PointerEvent): void => { move(e); over(true); }, cancel = (): void => over(false), key = (e: KeyboardEvent): void => { if (e.key === "Escape" && hand) { e.preventDefault(); e.stopPropagation(); over(false); } };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
        window.addEventListener("keydown", key, true);
    });
}
