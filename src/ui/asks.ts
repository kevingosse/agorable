// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody asks, where there's only room for a few words: over its head, or in a line above the box of a room. What can't be
// shown whole there is read in its own conversation first: nobody should say yes to what they can't see.

import { h, icon } from "./dom.ts";
import { still } from "./bodies.ts";
import { ask } from "./state.ts";
import type { Offer } from "./bubbles.ts";
import type { Ask } from "../shared/types.ts";

// ---------- an answer only counts once what it's for could have been read ----------
// A question comes up where somebody may just be about to click on something else, or to press a key.

const MOMENT = 600, came = new Map<string, number>(), ended = new Set<string>();
/** Those buttons only work once that question has been there for a moment. id: the question; and its place too, when there are
 *  several, because one that moves up is under the mouse all of a sudden. read: whether all of it is there to be read. */
export function ripens(id: string, buttons: HTMLButtonElement[], read = (): boolean => true): void {
    let was = false;
    const look = (): void => {
        const here = !!buttons[0]?.isConnected;
        if (was && !here) return;
        was ||= here;
        if (document.hidden) { came.delete(id); return document.addEventListener("visibilitychange", look, { once: true }); }
        if (!read()) { came.delete(id); return void setTimeout(look, 60); }
        const now = performance.now(), at = came.get(id) ?? now, left = at + MOMENT - now;
        came.set(id, at);
        if (left > 0) return void setTimeout(look, left);
        for (const b of buttons) b.disabled = false;
    };
    // (a key that's held down has been held since before)
    for (const b of buttons) { b.disabled = true; b.addEventListener("keydown", (e) => { if (e.repeat) e.preventDefault(); }); }
    look();
}
/** When there's more to read than its boxes show at once: until their end has been in sight, there's a button to read on where the
 *  yes would be. */
export function readFirst(id: string, boxes: HTMLElement[], go: HTMLButtonElement | null, others: HTMLButtonElement[]): void {
    const yes = [...(go ? [go] : []), ...others], more = h("button.btn.main.reads-on", { type: "button", onclick: () => left[0]?.scrollBy({ top: left[0].clientHeight * 0.85, behavior: still() ? "auto" : "smooth" }) }, "Read on", icon("down", 13));
    let left = ended.has(id) ? [] : boxes.filter((b) => b.textContent);
    const look = (): void => {
        left = left.filter((b) => !b.clientHeight || b.scrollHeight - b.scrollTop - b.clientHeight > 5);
        if (left.length) { if (left[0]!.clientHeight && !more.isConnected) { if (go) go.replaceWith(more); else others[0]?.before(more); } return; }
        sizes.disconnect();
        ended.add(id);
        // (the keyboard goes back to what was read, and not on to the yes: one more Enter would be one)
        if (document.activeElement === more) boxes.findLast((b) => b.tabIndex === 0)?.focus({ preventScroll: true });
        if (go) more.replaceWith(go); else more.remove();
        came.delete(id);
        ripens(id, yes);
    };
    const sizes = new ResizeObserver(look);
    for (const b of yes) b.disabled = true;
    if (!left.length) return ripens(id, yes);
    for (const b of left) { b.tabIndex = 0; sizes.observe(b); b.addEventListener("scroll", look); }
}

// ---------- in a few words ----------

const SHORT = 160;
/** Whether all that a yes is about can be read in a few words: what's written in a file can't, nor can several commands, nor a
 *  picture. */
export const isShort = (q: Ask): boolean => !["unchecked", "choice"].includes(q.kind) && !q.change && !q.picture && q.detail.length <= SHORT && q.detail.trim().split("\n").length <= (q.kind === "change" ? 3 : 1);
/** A command, a path or an address on one line. It's as it is: nothing in there is markdown. */
export const flat = (detail: string, long: number): string => { const all = detail.trim().replace(/\s+/g, " "); return all.length > long + 5 ? `${all.slice(0, long)}…` : all; };
/** The rest of what it asks, as it is; or its beginning, when that isn't short. */
export function brief(q: Ask): HTMLElement | null {
    const text = isShort(q) ? q.detail.trim() : flat(q.detail, 60);
    return text ? h(q.kind === "change" ? "span.its-lines" : "code", text) : null;
}

/** The answers of a question that has its own, as they are or with more about each on a second line. text: what it says before. */
export function choices(who: string, q: Ask, text?: HTMLElement): HTMLElement {
    const all = (q.options ?? []).map((o, i) => { const [name, more] = o.split("\n"); return h("button.btn", { type: "button", onclick: () => ask.answer(who, q.id, i) }, name, more ? h("small", more) : null) as HTMLButtonElement; });
    readFirst(q.id, text ? [text] : [], null, all);
    return h("div.ask-options", all);
}

/** As it says it, with the buttons to answer. see: goes to where it can be read. ask: which question that answers. */
export function may(who: string, q: Ask, see: () => void): { words: HTMLElement; offers: Offer[]; ask?: string } {
    if (!isShort(q)) return { words: h("p", "I need your OK for something."), offers: [{ label: "See", main: true, act: see }] };
    return {
        ask: q.id,
        words: h("p", h("b", "May I? "), `${q.what}${q.detail ? ": " : "?"}`, brief(q)),
        offers: [{ label: q.kind === "trust" ? "I trust it" : "Go ahead", main: true, act: () => ask.answer(who, q.id, "yes") }, { label: "No", act: () => ask.answer(who, q.id, "no") }],
    };
}
