// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// All that there is to run on: what the user has set up, and under that, what else there could be. It's a sheet, and also the very first
// page: with nothing set up yet, one click there is all it takes. Where nobody's signed in, that's done right there, in the terminal of
// that program.

import { fill, h, icon, menu, near, next, redraws } from "./dom.ts";
import type { Icon, Items } from "./dom.ts";
import { listedSheet } from "./listed.ts";
import { emblem, sign, starter, without, WORKERS } from "./runs.ts";
import { close, inShort, open, removeExtension, sure, turnOn, whenClosed } from "./sheets.ts";
import { ails, itsMenu } from "./slot.ts";
import { sourceSheet } from "./source.ts";
import { ask, bridge, extensions, harnesses, known, on, settings, sources } from "./state.ts";
import { Shell } from "./term.ts";
import { isLocal, LOCAL, LOCALS } from "../shared/runs.ts";
import { signInKey } from "../shared/types.ts";
import type { ExtensionInfo, HarnessInfo, SourceInfo } from "../shared/types.ts";

/** Whether the rest was looked for already: until then, nobody knows that one isn't here. more: how many the public list has. */
let looked = false, more = 0;
async function look(): Promise<void> {
    await Promise.all([ask.look(), ask.lookAround(true), ask.listed().then((all) => { more = all.filter((x) => !x.added).length; }).catch(() => {})]);
    looked = true;
}

/** What's in there from now on, in that order. Whatever stays isn't moved: a terminal in there keeps the keyboard. */
function settle(el: HTMLElement, all: HTMLElement[]): void {
    for (const x of [...el.children]) if (!all.includes(x as HTMLElement)) x.remove();
    for (const [i, x] of all.entries()) if (el.children[i] !== x) el.insertBefore(x, el.children[i] ?? null);
}

/** back: how one comes back to it from another sheet. added: one more is there, and it's known whether somebody's signed in. */
export function providers(back: () => void, added: () => void = () => {}): { el: HTMLElement; draw(): void; busy(): boolean; dispose(): void } {
    const rows = h("div.provs"), cards = h("div.prov-add"), title = h("h3.prov-title", "Add"), wrong = h("p.wrong", { role: "alert" }), el = h("div.providers", rows, title, cards, wrong);
    /** The rows, and the terminals that are open in some of them. */
    const kept = new Map<string, HTMLElement>(), terms = new Map<string, Shell>();
    let busy = "";

    async function add(id: string): Promise<void> {
        if (busy) return;
        busy = id;
        wrong.textContent = "";
        draw();
        try { await ask.addProvider(id); } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
        busy = "";
        // (they've gone somewhere else, and that would open their browser)
        if (!el.isConnected) return;
        first(id);
        draw();
        added();
    }
    /** One that they've just added: there's nothing else to do with it before somebody's signed in. */
    const first = (id: string): void => { if (harnesses.find((x) => x.id === id)?.signed === false) ask.signsIn(id); };
    const remove = (name: string, id: string, does: () => void): void => { const who = without(id); if (who) sure(`Remove ${name}?`, who, "Remove", does, back); else does(); };

    // ---------- what's set up ----------

    /** is: what's wrong with it, or missing. fine: what isn't. button: what to do about that. more: what's under it, to do or to know. */
    function row(id: string, face: string | SourceInfo, name: string, about: string, { is = "", fine = "", button = null, more = null, items }: { is?: string; fine?: string; button?: HTMLElement | null; more?: HTMLElement | null; items: Items }): HTMLElement {
        const el = kept.get(id) ?? h("div.prov", { data: { id } }), head = h("div.prov-head", emblem(face, 20), h("span", h("b", name), about ? h("small", about) : null),
            is ? h("span.prov-is", is) : fine ? h("span.prov-is.fine", icon("check", 13), fine) : null, button, h("button.icon-btn", { "aria-label": `More about ${name}`, onclick: (e: MouseEvent) => menu(items, near(e, { right: true })) }, icon("dots", 16)));
        el.querySelector(".prov-head")?.remove();
        el.querySelector(".prov-more")?.remove();
        el.prepend(head, ...(more ? [h("div.prov-more", more)] : []));
        kept.set(id, el);
        return el;
    }
    const gets = (site: string): HTMLElement => h("a.btn.small", { href: site, target: "_blank" }, icon("out", 13), "Get it"), GONE = "Not on this computer";
    const bin = (act: () => void): Items => ["-", { label: "Remove", icon: "trash", danger: true, act }];
    function config(x: HarnessInfo): Items {
        const { [x.id]: at, ...others } = settings.configs, put = (to?: string): void => ask.set({ configs: to ? { ...others, [x.id]: to } : others });
        return !x.config ? [] : [{ label: "Config folder", icon: "folder", more: true, act: () => next([{ title: "Config folder" }, { label: "Default", check: !at, act: () => put() }, at ? { label: inShort(at, 30), tip: at, check: true } : null, "-",
            { label: "Another folder…", icon: "plus", act: () => { void bridge.pickFolder().then((f) => { if (f) put(f); }); } }]) }];
    }
    /** Whether somebody's signed in there, and what it takes. */
    function signedIn({ id, signed, signing }: HarnessInfo): Pick<Parameters<typeof row>[4], "is" | "fine" | "button" | "more"> {
        const OUT = "Not signed in", at = signing?.is, cancel = (): HTMLElement => h("button.btn.small", { onclick: () => ask.stopsSigning(id) }, "Cancel");
        if (signing?.is === "which") return { is: OUT, button: cancel(), more: h("div.ask-options", signing.ways.map((w, i) => h("button.btn", { onclick: () => ask.signsIn(id, i) }, w.name, w.about ? h("small", w.about) : null))) };
        if (at && at !== "wrong") return { is: at === "begins" ? "One moment…" : at === "browser" ? "Go on in your browser" : OUT, button: cancel() };
        if (signed === false) return { is: OUT, button: h("button.btn.small.main", { onclick: () => ask.signsIn(id) }, "Sign in"), more: signing?.is === "wrong" ? h("p.wrong", { role: "alert" }, signing.why) : null };
        return signed ? { fine: "Signed in" } : {};
    }
    function program(x: HarnessInfo): HTMLElement {
        const e = extensions.find((y) => y.id === x.id), at = settings.configs[x.id], here = x.version !== null;
        const others: Items = here && x.signed === false ? (x.accounts ?? []).map((name, i) => ({ label: `Sign in with ${name}`, icon: "key", act: () => ask.signsIn(x.id, i + 1) })) : [];
        return row(x.id, x.id, x.program, [x.version, at && inShort(at, 34)].filter(Boolean).join(", "), { ...(here ? signedIn(x) : { is: GONE, button: gets(x.site) }), items: [...others, ...config(x), ...bin(() => (e ? removeExtension(e, back) : remove(x.program, x.id, () => ask.dropProvider(x.id))))] });
    }
    /** There's a terminal under each of those where the user signs in just now, until that's over. */
    function terminals(): void {
        for (const [id, t] of terms) if (harnesses.find((x) => x.id === id)?.signing?.is !== "terminal" || !kept.get(id)?.isConnected) { t.el.parentElement?.remove(); t.dispose(); terms.delete(id); }
        for (const { id, signing } of harnesses) {
            const at = kept.get(id);
            if (signing?.is !== "terminal" || terms.has(id) || !at?.isConnected) continue;
            // (those that Agorable knows write a few lines there. Nobody knows what another one does: it may take all of the screen for that)
            const tall = extensions.some((x) => x.id === id), t = new Shell(signInKey(id), { cols: 64, rows: tall ? 20 : 8 });
            terms.set(id, t);
            at.append(h("div.prov-shell", { class: tall ? "tall" : "" }, t.el));
            t.begin();
            at.scrollIntoView({ block: "nearest" });
        }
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
            settle(rows, [...own.filter((x) => x.used).map(program), ...added.map(program), ...rest.map(off), ...local, ...sources.filter((s) => s.added).map(source)]);
            title.hidden = !rows.firstChild;
            fill(cards, own.filter((x) => !x.used).map((x) => one(x.id, x.program, x.plan, x.version !== null, x.site)),
                LOCALS.filter((id) => !settings.providers.includes(id)).map((id) => one(id, LOCAL[id].name, "Models on this computer", known.some((s) => s.id === id), LOCAL[id].site)),
                card("listed", sign("list", 20), "Another program…", more ? `${more} more, over ACP` : "Over ACP", "right", () => listedSheet((id) => { first(id); back(); }, back)),
                card("service", sign("key", 20), "A service…", "OpenRouter, or any with a key", "right", () => sourceSheet(null, back)));
        });
        terminals();
    }
    // (they went to get it, and here they are again)
    const again = (): void => void look().then(() => { if (el.isConnected) draw(); }).catch(() => {});
    window.addEventListener("focus", again);
    draw();
    again();
    return { el, draw, busy: () => !!busy || harnesses.some((x) => x.signing && x.signing.is !== "wrong"), dispose: () => { window.removeEventListener("focus", again); for (const t of terms.values()) t.dispose(); terms.clear(); } };
}

/** from: where it was asked for, when that's a sheet too. */
export function providersSheet(from: () => void = close): void {
    const all = providers(() => providersSheet(from));
    open("Providers", all.el, [h("button.btn.main", { onclick: from, data: { first: "" } }, "Done")], { width: 580 });
    const off = on("cast extensions", (what) => { if (!what) all.draw(); });
    whenClosed(() => { off(); all.dispose(); });
    all.draw();
}
