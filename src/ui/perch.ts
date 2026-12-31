// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Whoever you write to stands on the box where you do that, for as long as it's in the window and the user wants it there. It's in
// the column of the portraits, so it's never in front of what's said. A click pets it. Dropped on the box, it hides behind that,
// with only its eyes over the edge, and doesn't move any more; a click there, or dragging it out, and it's back.

import { Body, caretOf } from "./bodies.ts";
import { h, icon, menu } from "./dom.ts";
import { ask, awake, out, people, settings } from "./state.ts";
import { there } from "./there.ts";
import type { Line } from "../shared/types.ts";

const SCALE = 2, LEFT = 30, GAP = 8, SIDE = 20, LINE = 32;

export class Perch {
    /** What it stands on is right under this. */
    readonly el = h("div.perch");
    private body: Body | null = null;
    /** While it's in the hand: how it would peek. */
    private ghost: Body | null = null;
    private hint = h("div.hide-here", icon("mascot", 15), "Hide here");
    private box: HTMLElement;
    private who: string;
    private text: HTMLTextAreaElement;
    private beside: HTMLElement;
    private typed = (): void => { const p = people.get(this.who); if (this.body && p && awake(p)) { const { x, y } = caretOf(this.text); this.body.look(x, y); } };

    /** text: where it's written to, and it reads along. beside: what's at its side, and has to make room for it. */
    constructor(who: string, text: HTMLTextAreaElement, beside: HTMLElement) {
        this.who = who;
        this.text = text;
        this.box = text.closest<HTMLElement>(".composer")!;
        this.beside = beside;
        text.addEventListener("input", this.typed);
    }
    /** As it is now, if it's there: when it's out on the desktop, nobody stands on the box. How high what's said has to end above
     *  the line at its side, in px, to stay clear of it. */
    refresh(perch = settings.perch): number {
        const p = people.get(this.who);
        if (!p || perch === "off" || !there.lifts || this.who in out) {
            this.body?.leave();
            this.body = null;
            this.beside.style.paddingLeft = "";
            return 0;
        }
        const body = this.body ??= this.comes(), peeks = body.acting.calm = perch === "peeks";
        this.el.classList.toggle("peeks", peeks || !!this.ghost);
        body.dress(p);
        body.is(p.live.status);
        // (what it asks is right over its head, with buttons that a sign would be in front of)
        body.speaking = !!p.live.ask || peeks;
        body.grab.setAttribute("aria-label", peeks ? "Show mascot" : `Pet ${p.name}`);
        const at = Math.max(LEFT, body.half);
        body.stand(this.el, at, peeks ? body.high - body.brow : 1, SCALE);
        this.beside.style.paddingLeft = `${Math.ceil(at + body.half + SIDE)}px`;
        return Math.ceil(peeks ? body.brow : body.high) - LINE + GAP;
    }
    private comes(): Body {
        const body = new Body(people.get(this.who)!), g = body.grab;
        for (const [k, v] of Object.entries({ role: "button", tabindex: "0" })) g.setAttribute(k, v);
        const click = (): void => { if (settings.perch === "peeks") this.turns("up"); else body.pet(); };
        g.addEventListener("click", () => { click(); this.text.focus(); });
        g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); click(); } });
        g.addEventListener("contextmenu", (e) => { e.preventDefault(); const p = people.get(this.who), items = p && there.personMenu?.(p); if (items) menu(items, { x: e.clientX, y: e.clientY }); });
        there.lifts!(g, this.who, () => people.get(this.who) ?? { species: "egg", coat: "cream" }, () => body, {
            held: (is) => this.held(is),
            spot: (_, at) => {
                const box = !!at && this.box.contains(at);
                if (settings.perch === "up") return box ? { el: this.box, says: "", act: () => this.turns("peeks") } : null;
                return at && !box ? { el: null, says: "", act: () => this.turns("up") } : null;
            },
        });
        return body;
    }
    private turns(perch: "up" | "peeks"): void { this.refresh(perch); void ask.set({ perch }); }
    /** It's in the hand, or not any more. The box says what it's good for, and behind it is what that would look like. */
    private held(is: boolean): void {
        const p = people.get(this.who), offers = is && !!p && settings.perch === "up", body = this.body;
        this.box.classList.toggle("may-hide", offers);
        if (is) this.el.classList.add("held");
        if (offers && body) {
            const g = this.ghost = new Body(p);
            g.acting.calm = g.speaking = true;
            g.is(p.live.status);
            g.el.classList.add("ghost");
            g.stand(this.el, Math.max(LEFT, g.half), g.high - g.brow, SCALE);
            this.box.append(this.hint);
            this.el.classList.add("peeks");
        }
        if (is) return;
        this.ghost?.leave();
        this.ghost = null;
        this.hint.remove();
        // (it's there at once, and doesn't come from where it stood before)
        void this.el.offsetTop;
        this.el.classList.remove("held");
        this.el.classList.toggle("peeks", !!body?.acting.calm);
    }
    /** It said that just now. */
    said(l: Line): void {
        if (l.mood) this.body?.feels(l.mood);
        this.body?.talk(Math.min(4, 0.6 + l.text.length / 60));
    }
    dispose(): void { this.held(false); this.text.removeEventListener("input", this.typed); this.body?.leave(); this.body = null; }
}
