// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Another program to run on, out of the public list of them: one looks for it, sees what it is and what it would run, and has it. Or
// another version of one that's there. What isn't in the list is something to ask an assistant for.

import { bar, fill, fills, h, icon, near } from "./dom.ts";
import { close, closeAll, open, turnOn, whenClosed } from "./sheets.ts";
import { another, get, wants } from "./slot.ts";
import { ask, coming, harnesses, on } from "./state.ts";
import type { Listed } from "../shared/types.ts";

/** Its picture, in the colour of the text around it. */
const face = (x: Listed): HTMLElement => (x.icon ? h("i.program-mark", { style: { "--is": `url("${x.icon}")` } }) : h("i.program-mark.none", icon("prompt", 16)));
const NOTE: Partial<Record<Listed["how"], string>> = { here: "On this computer" };

/** then: what's done with the one that they've added. back: what comes back when they haven't. only: it's about that one. */
export function listedSheet(then: (id: string) => void = close, back: () => void = close, only: Listed | null = null): void {
    let all: Listed[] | null = null, one = only, words = "", busy = false, stopped = false, share: number | null = null, why = "";
    const search = h("input.program-search", { type: "search", "aria-label": "Search programs", placeholder: "Search", spellcheck: "false", autocomplete: "off", data: { first: "" }, oninput: () => { words = search.value.trim().toLowerCase(); rows(); } }) as HTMLInputElement;
    const list = h("div.its-models.listed", { role: "group", "aria-label": "Programs" }), body = h("div.source"), foot = h("footer.sheet-foot"), wrong = h("p.wrong", { role: "alert" });

    const load = async (): Promise<void> => {
        why = "";
        rows();
        try { all = await ask.listed(); } catch (err) { why = err instanceof Error ? err.message : String(err); }
        // (they went to get it, and here they are again)
        one &&= all?.find((x) => x.id === one!.id) ?? null;
        if (one) draw(); else rows();
    };
    /** Those that are here come first: they only have to be picked. */
    function rows(): void {
        const those = (all ?? []).filter((x) => !words || `${x.name} ${x.by} ${x.id}`.toLowerCase().includes(words)), first = those.filter((x) => x.how === "here" && !x.added);
        fill(list, all ? [...first, ...those.filter((x) => !first.includes(x))].map((x) => h("button.its-model", { type: "button", disabled: x.added && !x.newer && !!harnesses.find((y) => y.id === x.id), data: { id: x.id }, title: x.what, onclick: () => pick(x) }, face(x), h("span", h("b", x.name), h("small", x.by)), h("span.grow"), h("small", x.newer ? "Update" : x.added ? "Added" : NOTE[x.how] ?? "")))
            : why ? null : h("p.dim", "Loading…"), all && !those.length ? h("p.dim", "Not in the list") : null);
        wrong.textContent = why;
    }
    // (one that was turned off is there still)
    const pick = (x: Listed): void => { const off = x.added && !harnesses.some((y) => y.id === x.id) ? get(x.id) : null; if (off && !(off.on && x.newer)) return turnOn(off, () => listedSheet(then, back)); one = x; why = ""; draw(); };
    async function add(x: Listed): Promise<void> {
        busy = true;
        stopped = false;
        share = null;
        why = "";
        draw();
        try { await ask.addListed(x.id, x.runs); busy = false; if (body.isConnected) then(x.id); } catch (err) { busy = false; if (!body.isConnected) return; await load(); why ||= stopped ? "" : err instanceof Error ? err.message : String(err); draw(); }
    }
    function draw(): void {
        const x = one, title = !x ? "Add a program" : x.newer ? `Update ${x.name}` : x.name;
        wrong.textContent = why;
        el.querySelector("h2")!.textContent = title;
        el.setAttribute("aria-label", title);
        if (!x) {
            fill(body, search, list, wrong);
            fill(foot, h("button.btn", { onclick: (e: MouseEvent) => { const at = near(e, { up: true }); closeAll(); another(at); } }, "Something else…"), h("span.grow"), h("button.btn", { onclick: back }, "Cancel"));
            rows();
            search.focus();
            return;
        }
        const gets = x.needs ?? (x.how === "site" ? { name: x.name, site: x.site } : null), again = (): void => { if (only) return back(); one = null; why = ""; draw(); };
        fill(body, h("p", x.what), h("p.dim.program-by", face(x), h("span", [x.by, x.license, x.version].filter(Boolean).join(", ")), h("a.inline", { href: x.site, target: "_blank" }, "Website")),
            gets ? h("p.x-lacks", icon("warn", 14), `${gets.name} isn't on this computer.`)
            : [h("h4", "It wants to"), wants([`runs:${JSON.stringify(x.runs)}`]), h("p.dim.program-from", x.how === "here" ? `Uses yours: ${x.from}` : x.how === "download" ? `Downloads it from ${x.from}` : "Downloads it the first time")],
            busy ? bar(`${x.newer ? "Updating" : "Adding"} ${x.name}`, share) : null, wrong);
        fill(foot, h("button.btn", { onclick: () => { if (busy) { stopped = true; ask.stopListed(x.id); } else again(); } }, busy ? "Stop" : "Back"), gets ? h("a.btn.main", { href: gets.site, target: "_blank" }, `Get ${gets.name}`) : h("button.btn.main", { disabled: busy, onclick: () => void add(x) }, x.newer ? (busy ? "Updating…" : "Update") : busy ? "Adding…" : "Add"));
        foot.querySelector<HTMLElement>(".main:not(:disabled)")?.focus();
    }
    const el = open("Add a program", body, [], { width: 460, steps: true });
    el.querySelector(".sheet-foot")!.replaceWith(foot);
    const off = on("coming", (id) => { if (busy && id === one?.id) { share = coming.get(id) ?? null; const el = body.querySelector(".coming"); if (el) fills(el, share); } });
    const came = (): void => { if (one && !busy && (one.needs || one.how === "site")) void load(); };
    window.addEventListener("focus", came);
    whenClosed(() => { off(); window.removeEventListener("focus", came); if (busy) ask.stopListed(one!.id); });
    draw();
    void load();
}
