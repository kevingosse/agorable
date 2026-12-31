// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The very first time: it has nothing to run on yet. That's the only question it asks, and it's about what people have already. Where
// nobody's signed in yet, that comes first.
//
// Whether all's well there is only known once that program has started. So it's started at once, and it says so itself if there's
// something to do first, in its own terminal, right here.

import { choices } from "./asks.ts";
import { fill, h, icon } from "./dom.ts";
import type { Page } from "./home.ts";
import { providers } from "./providers.ts";
import { programOf, usual } from "./runs.ts";
import type { Run } from "./runs.ts";
import { close, isOpen, whenClear } from "./sheets.ts";
import { ahead, ask, harnesses, on } from "./state.ts";
import { Shell } from "./term.ts";
import { AHEAD, lentOf } from "../shared/types.ts";

/** They were asked, and that isn't over yet. (They may go and look at something else in the middle of it) */
let asking = false;
/** Whether that has to be asked. */
export function asksFirst(): boolean {
    const run = usual();
    asking &&= harnesses.some((x) => x.signing && x.signing.is !== "wrong" || !!run && !lentOf(run.model) && x.id === run.harness && x.signed === false);
    return !run || asking;
}
/** It was answered just now. */
let answered = false;
export const justAnswered = (): boolean => { const was = answered; answered = false; return was; };

/** nest: whoever stands over the question. next: it's answered. */
export function welcome(nest: HTMLElement, next: () => void): Page {
    // (they may have picked the wrong one, and what it says about itself may be wrong too: so there's a way on without signing in)
    const goes = (): void => { asking = false; answered = true; next(); }, on = h("div.welcome-on", { hidden: "" }, h("button.btn.main", { onclick: goes }, "Done")), all = providers(close, () => refresh());
    const refresh = (): void => {
        if (usual()) asking = true;
        // (nothing goes on behind a sheet, where they may be in the middle of adding something. And whatever is still being downloaded
        // comes without them too: so there's a way on then, but it's for them to say)
        if (!asksFirst() && !all.busy() && !all.comes() && !isOpen()) return goes();
        all.draw();
        on.hidden = !usual() || all.busy();
    }, off = whenClear(() => refresh());
    return { el: h("div.begin.welcome", h("div.begin-in", nest, h("h2", "What do you use?"), all.el, on)), refresh, dispose: () => { off(); all.dispose(); } };
}

/** Whether what will answer can: if not, that's said under the box, and done in its terminal, in the place of the page. */
export function needs(page: HTMLElement, run: () => Run, back: () => void): { el: HTMLElement; dispose(): void } {
    const el = h("div.needs-first", { role: "status" }), why = h("p.shell-why");
    let shell: Shell | null = null, signs = false;
    const shut = (): void => { shell?.dispose(); shell = null; page.parentElement?.querySelector(".first-shell")?.remove(); page.hidden = false; };
    const open = (): void => {
        const box = h("div.first-shell", h("div.shell-top", why, h("button.btn.small", { onclick: () => { shut(); back(); } }, icon("reply", 14), "Back")));
        shell = new Shell(AHEAD);
        box.append(shell.el);
        page.hidden = true;
        page.after(box);
        shell.begin();
    };
    const draw = (ended = ""): void => {
        const { harness } = run(), live = ahead?.harness === harness ? ahead.live : null, program = programOf(harness);
        if (shell && (!live?.terminal || !live.needs && !live.stuck)) { shut(); back(); }
        // (some only have a terminal for that, and only once it's known how. They've asked for it by then)
        if (signs && live?.needs === "terminal") { signs = false; open(); }
        fill(why, h("b", `${program} needs an answer`));
        const line = (words: string, button: string, act: () => void): Element[] => [icon("warn", 14), h("b", words), h("button.btn.small.main", { onclick: act }, button)];
        const q = live?.ask?.kind === "choice" ? live.ask : null, signIn = (): void => { signs = !live!.terminal; ask.signIn(AHEAD); if (!signs) open(); };
        fill(el, q ? [h("div.which", h("b", q.what), choices(AHEAD, q))]
            : live?.needs === "sign-in" ? line(ended || `Not signed in to ${program}`, "Sign in", signIn) : live?.needs === "browser" ? line(`Sign in to ${program} in your browser`, "Open again", signIn)
            : live?.needs ? line(`${program} needs an answer`, "Show", open) : live?.stuck ? (live.terminal ? line(`${program} doesn't start`, "Terminal", open) : [h("b", `${program} takes long to start`)]) : ended ? line(ended, "Try again", () => ask.getReady(run())) : null);
    };
    const off = on("ahead", draw);
    draw();
    return { el, dispose: () => { off(); shut(); } };
}
