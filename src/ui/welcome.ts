// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The very first time: it has nothing to run on yet, or it could run on more than one thing. That's the only question it asks,
// and it's about what people have already.
//
// Whether somebody's signed in there is only known once that program has started. So it's started at once, and it says so
// itself if there's something to do first, in its own terminal, right here.

import { fill, h, icon } from "./dom.ts";
import type { Page } from "./home.ts";
import { installed, programOf } from "./runs.ts";
import type { Run } from "./runs.ts";
import { ahead, ask, chats, harnesses, on, people, settings } from "./state.ts";
import { Shell } from "./term.ts";
import { AHEAD } from "../shared/types.ts";

/** Whether that has to be asked: with one that's there, there's nothing to choose. */
export const asksFirst = (): boolean => !installed().length || (!settings.chatsOn && !people.size && !chats.size && installed().length > 1);
/** It was answered just now. */
let answered = false;
export const justAnswered = (): boolean => { const was = answered; answered = false; return was; };

/** nest: whoever stands over the question. next: it's answered. */
export function welcome(nest: HTMLElement, next: () => void): Page {
    const runs = h("div.runs"), missing = h("div.run-missing", { role: "status" });
    let want: string | null = null, looking = false;
    const take = (id: string): void => { answered = true; ask.set({ chatsOn: id, chatsModel: "default" }); };
    const pick = (id: string): void => { want = id; if (installed().some((x) => x.id === id)) take(id); else refresh(); };
    const again = async (): Promise<void> => {
        if (looking || !want) return;
        looking = true;
        refresh();
        await ask.look().catch(() => {});
        looking = false;
        if (el.isConnected) refresh();
    };
    const refresh = (): void => {
        if (!asksFirst()) return next();
        const x = harnesses.find((y) => y.id === want);
        // (it has come since)
        if (x && x.version !== null && !answered) take(x.id);
        fill(runs, harnesses.map((y) => h("button.run", { type: "button", class: y.id === want ? "on" : "", "aria-pressed": String(y.id === want), data: { id: y.id }, onclick: () => pick(y.id) }, h("b", y.name), h("small", y.plan))));
        fill(missing, x && x.version === null ? [h("p", `That goes through ${x.program}, and it isn't on this computer yet.`), h("div.chips", h("a.btn.small.main", { href: x.site, target: "_blank" }, `Get ${x.program}`), h("button.btn.small", { disabled: looking, onclick: () => void again() }, looking ? "Looking…" : "Look again"))] : null);
    };
    const el = h("div.begin.welcome", h("div.begin-in", nest, h("h2", "Which one do you already use?"), runs, missing, h("p.dim", "Agorable is free. It runs on what you already pay for.")));
    // (they went to get it, and here they are again)
    const back = (): void => void again();
    window.addEventListener("focus", back);
    refresh();
    return { el, refresh, dispose: () => window.removeEventListener("focus", back) };
}

/** Whether what will answer can: if not, that's said under the box, and done in its terminal, in the place of the page. */
export function needs(page: HTMLElement, run: () => Run, back: () => void): { el: HTMLElement; dispose(): void } {
    const el = h("div.needs-first", { role: "status" }), why = h("p.shell-why");
    let shell: Shell | null = null;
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
        if (shell && !live?.needs && !live?.stuck) { shut(); back(); }
        fill(why, h("b", `${program} has something for you to do first.`), " Answer it right here. After that, you can ask anything.");
        const line = (words: string, button: string, act: () => void): Element[] => [icon("warn", 14), h("b", words), h("button.btn.small.main", { onclick: act }, button)];
        fill(el, live?.needs === "sign-in" ? line(`Nobody's signed in to ${program}`, "Sign in", () => { ask.signIn(AHEAD); open(); }) : live?.needs ? line(`${program} has something for you to do first`, "Show me", open)
            : live?.stuck ? line(`${program} doesn't start`, "See why", open) : ended ? line(ended, "Try again", () => ask.getReady(run())) : null);
    };
    const off = on("ahead", draw);
    draw();
    return { el, dispose: () => { off(); shut(); } };
}
