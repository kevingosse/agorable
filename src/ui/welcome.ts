// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The very first time: it has nothing to run on yet, or it could run on more than one thing. That's the only question it asks,
// and it's about what people have already.
//
// Whether somebody's signed in there is only known once that program has started. So it's started at once, and it says so
// itself if there's something to do first, in its own terminal, right here.

import { choices } from "./asks.ts";
import { fill, h, icon, list } from "./dom.ts";
import type { Page } from "./home.ts";
import { about, installed, programOf, starter, WORKERS } from "./runs.ts";
import type { Run } from "./runs.ts";
import { ahead, ask, chats, harnesses, on, people, settings, sources } from "./state.ts";
import { Shell } from "./term.ts";
import { there } from "./there.ts";
import { AHEAD, lentOf } from "../shared/types.ts";
import type { LentModel, SourceInfo } from "../shared/types.ts";

/** Whether that has to be asked: with one that's there, there's nothing to choose. */
export const asksFirst = (): boolean => !installed().length || (!settings.chatsOn && !people.size && !chats.size && installed().length > 1);
/** It was answered just now. */
let answered = false;
export const justAnswered = (): boolean => { const was = answered; answered = false; return was; };

/** nest: whoever stands over the question. next: it's answered. */
export function welcome(nest: HTMLElement, next: () => void): Page {
    const runs = h("div.runs"), missing = h("div.run-missing", { role: "status" });
    let want: string | null = null, looking = false;
    const take = (id: string, model = "default"): void => { answered = true; ask.set({ chatsOn: id, chatsModel: model, chatsEffort: null }); };
    // (some have models of their own, that cost nothing and that nobody else hears. One of the programs does the work for those too)
    const HERE = "here", own = (): SourceInfo[] => sources.filter((s) => s.here && !s.added && (s.on ? s.models.some((m) => m.tools && !m.away) : s.starts));
    const all = (): { s: SourceInfo; m: LentModel }[] => own().flatMap((s) => (s.on ? s.models.filter((m) => m.tools && !m.away).map((m) => ({ s, m })) : [])), takeThat = ({ s, m }: { s: SourceInfo; m: LentModel }): void => take(s.by[0]!, `${m.id}@${s.id}`);
    const lookAgain = (): HTMLElement => h("button.btn.small", { disabled: looking, onclick: () => void again() }, looking ? "Looking…" : "Look again");
    const ownModels = (): (Node | null)[] => {
        const off = own().filter((s) => !s.on).map((s) => starter(s)), can = all(), workers = harnesses.filter((x) => WORKERS.includes(x.id));
        if (!own().some((s) => s.by.length)) return [h("p", "One of these is needed too:"), h("div.chips", workers.map((x) => h("a.btn.small", { href: x.site, target: "_blank" }, `Get ${x.program}`)), lookAgain())];
        return [h("p", can.length ? "Which model?" : `${list(own().map((s) => s.name))} isn't running.`), h("div.chips", can.map((x) => h("button.btn.small", { title: `${x.s.name}${about(x.m) ? `, ${about(x.m)}` : ""}`, onclick: () => takeThat(x) }, x.m.name)), off)];
    };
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
        // (with one of the programs there by now, which model is still to be said)
        if (want === HERE ? lentOf(settings.chatsModel) : !asksFirst()) return next();
        const [only, more] = all();
        if (want === HERE && only?.s.by.length && !more && !answered) takeThat(only);
        const x = harnesses.find((y) => y.id === want);
        // (it has come since)
        if (x && x.version !== null && !answered) take(x.id);
        fill(runs, harnesses.map((y) => h("button.run", { type: "button", class: y.id === want ? "on" : "", "aria-pressed": String(y.id === want), data: { id: y.id }, onclick: () => pick(y.id) }, h("b", y.name))), own().length ? h("button.run", { type: "button", class: want === HERE ? "on" : "", "aria-pressed": String(want === HERE), data: { id: HERE }, onclick: () => pick(HERE) }, h("b", list(own().map((s) => s.name)))) : null,
            there.program ? h("button.run", { type: "button", onclick: () => there.program!((id) => { take(id); refresh(); }) }, h("b", "Another…")) : null);
        fill(missing, want === HERE ? ownModels() : x && x.version === null ? [h("p", `${x.program} isn't installed.`), h("div.chips", h("a.btn.small.main", { href: x.site, target: "_blank" }, `Get ${x.program}`), lookAgain())] : null);
    };
    const el = h("div.begin.welcome", h("div.begin-in", nest, h("h2", "Which one do you use?"), runs, missing));
    // (they went to get it, and here they are again)
    const back = (): void => void again();
    window.addEventListener("focus", back);
    refresh();
    return { el, refresh, dispose: () => window.removeEventListener("focus", back) };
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
