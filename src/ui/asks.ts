// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody asks, where there's only room for a few words: over its head, or in a line above the box of a room. What can't be
// shown whole there is read in its own conversation first: nobody should say yes to what they can't see.

import { h, plain } from "./dom.ts";
import { ask } from "./state.ts";
import type { Offer } from "./bubbles.ts";
import type { Ask } from "../shared/types.ts";

const SHORT = 160;
/** Whether all that a yes is about can be read in a few words. */
export const isShort = (q: Ask): boolean => !["unchecked", "choice"].includes(q.kind) && !(q.kind === "change" && q.change) && plain(q.detail).length <= SHORT;

/** As it says it, with the buttons to answer. see: goes to where it can be read. */
export function may(who: string, q: Ask, see: () => void): { words: HTMLElement; offers: Offer[] } {
    if (!isShort(q)) return { words: h("p", "I need your OK for something."), offers: [{ label: "See", main: true, act: see }] };
    return {
        words: h("p", h("b", "May I? "), `${q.what}${q.detail ? ": " : "?"}`, q.detail ? h("code", plain(q.detail)) : null),
        offers: [{ label: q.kind === "trust" ? "I trust it" : "Go ahead", main: true, act: () => ask.answer(who, q.id, "yes") }, { label: "No", act: () => ask.answer(who, q.id, "no") }],
    };
}
