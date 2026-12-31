// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How full the context is of whoever's written to: a ring next to the button, that fills up. What it stands for is above it for as
// long as the mouse is there, or the keyboard.

import { fill, h } from "./dom.ts";
import { inWords, share } from "../shared/context.ts";
import type { Context } from "../shared/types.ts";

/** From here on it's nearly full. */
const NEARLY = 0.85;

export class Ring {
    readonly el = h("span.ring", { role: "img", tabindex: "0", hidden: true });
    private is = "";
    shows(c: Context | null): void {
        const is = JSON.stringify(c);
        if (is === this.is) return;
        this.is = is;
        this.el.hidden = !c;
        if (!c) return;
        const words = inWords(c), part = share(c);
        this.el.classList.toggle("nearly", part >= NEARLY);
        this.el.setAttribute("aria-label", `Context: ${words.join(". ")}`);
        const tip = h("span.ring-tip", h("b", "Context"), words.map((w) => h("span", w)));
        fill(this.el, tip);
        this.el.insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="6.5"/><circle class="part" cx="9" cy="9" r="6.5" pathLength="100" stroke-dasharray="${(100 * part).toFixed(1)} 100"/></svg>`);
    }
}
