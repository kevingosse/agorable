// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Somebody gets another program in the middle of a conversation. That one only knows what it's told of it, and that isn't for free. So
// the user sees first how much that is, and what gets lost: they may think better of it.

import { again, closeMenus, h } from "./dom.ts";
import { called, infoOf, keepUsual, lentTo, programOf } from "./runs.ts";
import type { Run } from "./runs.ts";
import { ask, chatAt, failed, people } from "./state.ts";
import { there } from "./there.ts";
import { switching } from "../shared/context.ts";
import { comesTo } from "../shared/runs.ts";
import { chapterKey } from "../shared/types.ts";

/** What that model is called, by what was picked. */
function named({ harness, model }: Pick<Run, "harness" | "model">): string {
    const is = comesTo(infoOf(harness), { model, effort: null }).model;
    return lentTo(model)?.name ?? (is ? called(is).name : programOf(harness, harness));
}

/** In the place of one of an assistant's conversations: the next one, that begins with what's written there. */
export const NEW = "new";
/** What was picked for an assistant or for a chat counts at once. Another program only does when there's nothing to lose, or once the
 *  user has seen what. chapter: in which of an assistant's conversations. */
export const picks = (where: string, chapter: string | null = null) => (x: Partial<Run>): void => {
    const chat = chatAt(where), who = people.get(where), is = (chat ?? who)?.harness;
    const does = (anew = false): void => { if (chat) ask.changeChat(chat.id, x); else ask.change(where, x, { anew }); };
    if (x.harness === undefined || x.harness === is) return does();
    // (what begins there has nothing to lose, and the one they're in now is over anyway)
    if (chapter === NEW) return does(true);
    const to = { harness: x.harness, model: x.model ?? "default" }, name = named(to);
    void ask.handover(who && chapter !== null ? chapterKey(where, chapter) : where, to).then((is) => {
        if (!is) return does();
        let close = closeMenus;
        const button = (text: string, act: () => void, more: Record<string, unknown> = {}): HTMLElement => h("button.btn", { type: "button", onclick: () => { close(); act(); }, ...more }, text), [first, ...rest] = switching(is);
        const title = who ? `Switch ${who.name} to ${name}?` : `Switch to ${name}?`, says = h("div.switching", h("p", first!.split(/(about .+ tokens)/).map((t, i) => (i % 2 ? h("b", t) : t))), rest.map((t) => h("p.dim", t)));
        const buttons = [
            button("Switch and carry the conversation over", () => does(), { class: "main", data: { first: "" } }),
            // (an assistant begins again from its memory. A chat has none: that's another one, and this one stays as it is)
            button("Switch and start a new conversation", () => { if (who) { does(true); return there.anew?.(where); } keepUsual({ ...to, effort: x.effort ?? null }); there.show("new"); }),
            button("Cancel", () => {}, { class: "cancels" })];
        if (there.asks) close = there.asks(title, says, buttons); else again(h("div.menu.switches", { role: "dialog", "aria-label": title }, h("h2", title), says, h("footer", buttons)));
    }).catch(failed);
};
