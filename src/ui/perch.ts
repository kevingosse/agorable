// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Whoever you write to stands on the box where you do that, for as long as it's in the window and the user wants it there. It's in
// the column of the portraits, so it's never in front of what's said. A click, and it's behind the box, with only its eyes over
// the edge, and doesn't move any more; another one, and it's back.

import { Body, caretOf } from "./bodies.ts";
import { h, menu } from "./dom.ts";
import { ask, awake, out, people, settings } from "./state.ts";
import { there } from "./there.ts";
import type { Line } from "../shared/types.ts";

const SCALE = 2, LEFT = 30, GAP = 8, LINE = 32;

export class Perch {
    /** What it stands on is right under this. */
    readonly el = h("div.perch");
    private body: Body | null = null;
    private who: string;
    private text: HTMLTextAreaElement;
    private beside: HTMLElement;
    private typed = (): void => { const p = people.get(this.who); if (this.body && p && awake(p)) { const { x, y } = caretOf(this.text); this.body.look(x, y); } };

    /** text: where it's written to, and it reads along. beside: what's at its side, and has to make room for it. */
    constructor(who: string, text: HTMLTextAreaElement, beside: HTMLElement) {
        this.who = who;
        this.text = text;
        this.beside = beside;
        text.addEventListener("input", this.typed);
    }
    /** As it is now, if it's there: when it's out on the desktop, nobody stands on the box. How high what's said has to end above
     *  the line at its side, in px, to stay clear of it. */
    refresh(): number {
        const p = people.get(this.who);
        if (!p || settings.perch === "off" || !there.lifts || this.who in out) {
            this.body?.leave();
            this.body = null;
            this.beside.style.paddingLeft = "";
            return 0;
        }
        const body = this.body ??= this.comes(), peeks = body.acting.calm = settings.perch === "peeks";
        this.el.classList.toggle("peeks", peeks);
        body.dress(p);
        body.is(p.live.status);
        // (what it asks is right over its head, with buttons that a sign would be in front of)
        body.speaking = !!p.live.ask || peeks;
        body.grab.setAttribute("aria-label", peeks ? "Show mascot" : "Hide mascot");
        const at = Math.max(LEFT, body.half);
        body.stand(this.el, at, peeks ? body.high - body.brow : 1, SCALE);
        this.beside.style.paddingLeft = `${Math.ceil(at + body.half + GAP)}px`;
        return Math.ceil(peeks ? body.brow : body.high) - LINE + GAP;
    }
    private comes(): Body {
        const body = new Body(people.get(this.who)!), g = body.grab;
        for (const [k, v] of Object.entries({ role: "button", tabindex: "0" })) g.setAttribute(k, v);
        const turns = (): void => void ask.set({ perch: settings.perch === "up" ? "peeks" : "up" });
        g.addEventListener("click", () => { turns(); this.text.focus(); });
        g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); turns(); } });
        g.addEventListener("contextmenu", (e) => { e.preventDefault(); const p = people.get(this.who), items = p && there.personMenu?.(p); if (items) menu(items, { x: e.clientX, y: e.clientY }); });
        there.lifts!(g, this.who, () => people.get(this.who) ?? { species: "egg", coat: "cream" }, () => body);
        return body;
    }
    /** It said that just now. */
    said(l: Line): void {
        if (l.mood) this.body?.feels(l.mood);
        this.body?.talk(Math.min(4, 0.6 + l.text.length / 60));
    }
    dispose(): void { this.text.removeEventListener("input", this.typed); this.body?.leave(); this.body = null; }
}
