// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody asks, where there's only room for a few words: over its head, or in a line above the box of a room. What can't be
// shown whole there is read in its own conversation first: nobody should say yes to what they can't see.

import { h } from "./dom.ts";
import { ask } from "./state.ts";
import type { Offer } from "./bubbles.ts";
import type { Ask } from "../shared/types.ts";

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

/** The answers of a question that has its own, as they are or with more about each on a second line. */
export const choices = (who: string, q: Ask): HTMLElement => h("div.ask-options", (q.options ?? []).map((o, i) => { const [name, more] = o.split("\n"); return h("button.btn", { type: "button", onclick: () => ask.answer(who, q.id, i) }, name, more ? h("small", more) : null); }));

/** As it says it, with the buttons to answer. see: goes to where it can be read. */
export function may(who: string, q: Ask, see: () => void): { words: HTMLElement; offers: Offer[] } {
    if (!isShort(q)) return { words: h("p", "I need your OK for something."), offers: [{ label: "See", main: true, act: see }] };
    return {
        words: h("p", h("b", "May I? "), `${q.what}${q.detail ? ": " : "?"}`, brief(q)),
        offers: [{ label: q.kind === "trust" ? "I trust it" : "Go ahead", main: true, act: () => ask.answer(who, q.id, "yes") }, { label: "No", act: () => ask.answer(who, q.id, "no") }],
    };
}
