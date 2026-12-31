// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// All that there is to run on: what the user has set up, and under that, what else there could be. It's a sheet, and also the very first
// page: with nothing set up yet, one click there is all it takes.

import { fill, h, icon, menu, near, next, redraws } from "./dom.ts";
import type { Icon, Items } from "./dom.ts";
import { listedSheet } from "./listed.ts";
import { emblem, sign, starter, without, WORKERS } from "./runs.ts";
import { close, inShort, open, removeExtension, sure, turnOn, whenClosed } from "./sheets.ts";
import { ails, itsMenu } from "./slot.ts";
import { sourceSheet } from "./source.ts";
import { ask, bridge, extensions, harnesses, known, on, settings, sources } from "./state.ts";
import { isLocal, LOCAL, LOCALS } from "../shared/runs.ts";
import type { ExtensionInfo, HarnessInfo, SourceInfo } from "../shared/types.ts";

/** Whether the rest was looked for already: until then, nobody knows that one isn't here. more: how many the public list has. */
let looked = false, more = 0;
async function look(): Promise<void> {
    await Promise.all([ask.look(), ask.lookAround(true), ask.listed().then((all) => { more = all.filter((x) => !x.added).length; }).catch(() => {})]);
    looked = true;
}

/** back: how one comes back to it from another sheet. */
export function providers(back: () => void): { el: HTMLElement; draw(): void; dispose(): void } {
    const rows = h("div.provs"), cards = h("div.prov-add"), title = h("h3.prov-title", "Add"), wrong = h("p.wrong", { role: "alert" }), el = h("div.providers", rows, title, cards, wrong);
    let busy = "";

    async function add(id: string): Promise<void> {
        if (busy) return;
        busy = id;
        wrong.textContent = "";
        draw();
        try { await ask.addProvider(id); } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
        busy = "";
        draw();
    }
    const remove = (name: string, id: string, does: () => void): void => { const who = without(id); if (who) sure(`Remove ${name}?`, who, "Remove", does, back); else does(); };

    // ---------- what's set up ----------

    /** is: what's wrong with it, or missing. button: what to do about that. */
    const row = (id: string, face: string | SourceInfo, name: string, about: string, { is = "", button = null, items }: { is?: string; button?: HTMLElement | null; items: Items }): HTMLElement => h("div.prov", { data: { id } }, h("div.prov-head", emblem(face, 20), h("span", h("b", name), about ? h("small", about) : null),
        is ? h("span.prov-is", is) : null, button, h("button.icon-btn", { "aria-label": `More about ${name}`, onclick: (e: MouseEvent) => menu(items, near(e, { right: true })) }, icon("dots", 16))));
    const gets = (site: string): HTMLElement => h("a.btn.small", { href: site, target: "_blank" }, icon("out", 13), "Get it"), GONE = "Not on this computer";
    const bin = (act: () => void): Items => ["-", { label: "Remove", icon: "trash", danger: true, act }];
    function config(x: HarnessInfo): Items {
        const { [x.id]: at, ...others } = settings.configs, put = (to?: string): void => ask.set({ configs: to ? { ...others, [x.id]: to } : others });
        return !x.config ? [] : [{ label: "Config folder", icon: "folder", more: true, act: () => next([{ title: "Config folder" }, { label: "Default", check: !at, act: () => put() }, at ? { label: inShort(at, 30), tip: at, check: true } : null, "-",
            { label: "Another folder…", icon: "plus", act: () => { void bridge.pickFolder().then((f) => { if (f) put(f); }); } }]) }];
    }
    function program(x: HarnessInfo): HTMLElement {
        const e = extensions.find((y) => y.id === x.id), at = settings.configs[x.id];
        return row(x.id, x.id, x.program, [x.version, at && inShort(at, 34)].filter(Boolean).join(", "), { ...(x.version === null ? { is: GONE, button: gets(x.site) } : {}), items: [...config(x), ...bin(() => (e ? removeExtension(e, back) : remove(x.program, x.id, () => ask.dropProvider(x.id))))] });
    }
    /** One that an extension brings, and that nothing can run on now. */
    const off = (x: ExtensionInfo): HTMLElement => row(x.id, x.id, x.name, "", { is: ails(x) ? (x.wrong ? "Stopped working" : "Wants more") : "Off", button: x.on ? null : h("button.btn.small", { onclick: () => turnOn(x, back) }, "Turn on"), items: itsMenu(x, () => removeExtension(x, back)) });
    function source(s: SourceInfo): HTMLElement {
        const can = s.models.filter((m) => m.tools).length, many = `${can || "No"} model${can === 1 ? "" : "s"}`, start = !s.on && s.starts, key = s.on && !s.speaks.length;
        return row(`@${s.id}`, s, s.name, s.on ? many : start ? "" : "Not running", {
            is: key ? "No key" : s.on && !s.by.length ? `Needs ${WORKERS}` : "", button: start ? starter(s) : key ? h("button.btn.small", { onclick: () => sourceSheet(s, back) }, "Add a key…") : null,
            items: s.added ? [{ label: "Edit…", icon: "gear", act: () => sourceSheet(s, back) }, ...bin(() => remove(s.name, `@${s.id}`, () => ask.dropSource(s.id)))] : bin(() => remove(s.name, `@${s.id}`, () => ask.dropProvider(s.id))),
        });
    }

    // ---------- what there could be ----------

    const card = (id: string, face: Element, name: string, about: string, pic: Icon, act: (e: MouseEvent) => void): HTMLElement => h("button.prov-new", { type: "button", data: { id }, disabled: !!busy, onclick: act }, face, h("span", h("b", name), h("small", busy === id ? "One moment…" : about)), icon(pic, 14));
    /** One that Agorable knows. It takes a click when it's here, and otherwise it's somewhere to be had. */
    const one = (id: string, name: string, about: string, here: boolean, site: string): HTMLElement => { const there = here || !looked; return card(id, emblem(isLocal(id) ? { is: id } as SourceInfo : id, 20), name, there ? about : GONE, there ? "plus" : "out", () => { if (there) void add(id); else window.open(site, "_blank"); }); };

    function draw(): void {
        const own = harnesses.filter((x) => !extensions.some((y) => y.id === x.id)), added = harnesses.filter((x) => !own.includes(x)), rest = extensions.filter((x) => x.runsOn && !harnesses.some((y) => y.id === x.id));
        const local = LOCALS.filter((id) => settings.providers.includes(id)).map((id) => { const s = sources.find((x) => x.id === id); return s ? source(s) : row(`@${id}`, { is: id } as SourceInfo, LOCAL[id].name, "", { is: GONE, button: gets(LOCAL[id].site), items: bin(() => remove(LOCAL[id].name, `@${id}`, () => ask.dropProvider(id))) }); });
        redraws(el, () => {
            fill(rows, own.filter((x) => x.used).map(program), added.map(program), rest.map(off), local, sources.filter((s) => s.added).map(source));
            title.hidden = !rows.firstChild;
            fill(cards, own.filter((x) => !x.used).map((x) => one(x.id, x.program, x.plan, x.version !== null, x.site)),
                LOCALS.filter((id) => !settings.providers.includes(id)).map((id) => one(id, LOCAL[id].name, "Models on this computer", known.some((s) => s.id === id), LOCAL[id].site)),
                card("listed", sign("list", 20), "Another program…", more ? `${more} more, over ACP` : "Over ACP", "right", () => listedSheet(back, back)),
                card("service", sign("key", 20), "A service…", "OpenRouter, or any with a key", "right", () => sourceSheet(null, back)));
        });
    }
    // (they went to get it, and here they are again)
    const again = (): void => void look().then(() => { if (el.isConnected) draw(); }).catch(() => {});
    window.addEventListener("focus", again);
    draw();
    again();
    return { el, draw, dispose: () => window.removeEventListener("focus", again) };
}

/** from: where it was asked for, when that's a sheet too. */
export function providersSheet(from: () => void = close): void {
    const all = providers(() => providersSheet(from));
    open("Providers", all.el, [h("button.btn.main", { onclick: from, data: { first: "" } }, "Done")], { width: 580 });
    const off = on("cast extensions", (what) => { if (!what) all.draw(); });
    whenClosed(() => { off(); all.dispose(); });
}
