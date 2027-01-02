// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// All that there is to run on: what the user has set up, and under that, what else there could be. It's a sheet, and also the very first
// page: with nothing set up yet, one click there is all it takes. A program that isn't on this computer is downloaded, for Agorable only.
// Where nobody's signed in, that's done right there, in the terminal of that program.

import { bar, fill, fills, h, icon, menu, near, redraws } from "./dom.ts";
import type { Icon, Items } from "./dom.ts";
import { listedSheet } from "./listed.ts";
import { emblem, sign, starter, without, WORKERS, works, WORKS } from "./runs.ts";
import { BIN, close, open, removeExtension, sure, turnOn, whenClosed } from "./sheets.ts";
import { foundSheet } from "./servers.ts";
import { ails, itsMenu } from "./slot.ts";
import { sourceSheet } from "./source.ts";
import { ask, bridge, coming, extensions, harnesses, known, on, settings, sources, theirs } from "./state.ts";
import { Shell } from "./term.ts";
import { few } from "../shared/names.ts";
import { LOCAL, LOCALS } from "../shared/runs.ts";
import type { Local } from "../shared/runs.ts";
import { signInKey } from "../shared/types.ts";
import type { ExtensionInfo, HarnessInfo, Listed, SourceInfo } from "../shared/types.ts";

/** Whether the rest was looked for already: until then, nobody knows that one isn't here. more: how many the public list has. newer: those
 *  from there that have another version in it by now. */
let looked = false, more = 0, newer: Listed[] = [];
async function look(): Promise<void> {
    await Promise.all([ask.look(), ask.lookAround(true), ask.listed().then((all) => { more = all.filter((x) => !x.added).length; newer = all.filter((x) => x.newer); }).catch(() => {}), ask.lookForServers().catch(() => {})]);
    looked = true;
}

/** What's in there from now on, in that order. Whatever stays isn't moved: a terminal in there keeps the keyboard. */
function settle(el: HTMLElement, all: HTMLElement[]): void {
    for (const x of [...el.children]) if (!all.includes(x as HTMLElement)) x.remove();
    for (const [i, x] of all.entries()) if (el.children[i] !== x) el.insertBefore(x, el.children[i] ?? null);
}

/** back: how one comes back to it from another sheet. added: one more is there, and it's known whether somebody's signed in. busy: they're in
 *  the middle of something there. comes: something is on its way, and that takes a while. */
export function providers(back: () => void, added: () => void = () => {}): { el: HTMLElement; draw(): void; busy(): boolean; comes(): boolean; dispose(): void } {
    const rows = h("div.provs"), cards = h("div.prov-add"), title = h("h3.prov-title", "Add"), wrong = h("p.wrong", { role: "alert" }), el = h("div.providers", rows, title, cards, wrong);
    /** The rows, and the terminals that are open in some of them. */
    const kept = new Map<string, HTMLElement>(), terms = new Map<string, Shell>();
    /** What they wait for, and whose download they've stopped. */
    const waits = new Set<string>(), stopped = new Set<string>();

    async function add(id: string, does: (id: string) => Promise<void> = ask.addProvider): Promise<void> {
        if (waits.has(id)) return;
        waits.add(id);
        wrong.textContent = "";
        draw();
        // (what went wrong with a download is said where that was)
        try { await does(id); } catch (err) { if (!stopped.delete(id) && !harnesses.some((x) => x.id === id && x.getting)) wrong.textContent = err instanceof Error ? err.message : String(err); }
        waits.delete(id);
        // (they've gone somewhere else, and that would open their browser)
        if (!el.isConnected) return;
        first(id);
        draw();
        added();
    }
    /** One that they've just added: there's nothing else to do with it before somebody's signed in. */
    const first = (id: string): void => { if (harnesses.find((x) => x.id === id && x.used)?.signed === false) ask.signsIn(id); };
    /** One out of the public list is there, or another version of it. */
    const gotten = (id: string): void => { newer = newer.filter((n) => n.id !== id); back(); if (el.isConnected) again(); };
    /** goes: what else becomes of it. */
    const remove = (name: string, id: string, does: () => void, goes = ""): void => { const says = [without(id), goes].filter(Boolean).join(" "); if (says) sure(`Remove ${name}?`, says, "Remove", does, back); else does(); };

    // ---------- what's set up ----------

    /** is: what's wrong with it, or missing. fine: what isn't. goes: what it's busy with. button: what to do about that. more: what's under it, to do or to know. */
    function row(id: string, face: string | SourceInfo, name: string, about: string, { is = "", fine = "", goes = "", button = null, more = null, items }: { is?: string; fine?: string; goes?: string; button?: HTMLElement | null; more?: HTMLElement | null; items: Items }): HTMLElement {
        const el = kept.get(id) ?? h("div.prov", { data: { id } }), head = h("div.prov-head", emblem(face, 20), h("span", h("b", name), about ? h("small", about) : null),
            goes ? h("span.prov-is.goes", goes) : is ? h("span.prov-is", is) : fine ? h("span.prov-is.fine", icon("check", 13), fine) : null, button, items.length ? h("button.icon-btn", { "aria-label": `More about ${name}`, onclick: (e: MouseEvent) => menu(items, near(e, { right: true })) }, icon("dots", 16)) : null);
        el.querySelector(".prov-head")?.remove();
        el.querySelector(".prov-more")?.remove();
        el.prepend(head, ...(more ? [h("div.prov-more", more)] : []));
        kept.set(id, el);
        return el;
    }
    const gets = (site: string): HTMLElement => h("a.btn.small", { href: site, target: "_blank" }, icon("out", 13), "Get it"), GONE = "Not on this computer";
    const bin = (act: () => void): Items => ["-", { label: "Remove", icon: "trash", danger: true, act }];
    /** Whether somebody's signed in there, and what it takes. */
    function signedIn({ id, signed, signing }: HarnessInfo): Pick<Parameters<typeof row>[4], "is" | "fine" | "button" | "more"> {
        const OUT = "Not signed in", at = signing?.is, cancel = (): HTMLElement => h("button.btn.small", { onclick: () => ask.stopsSigning(id) }, "Cancel");
        if (signing?.is === "which") return { is: OUT, button: cancel(), more: h("div.ask-options", signing.ways.map((w, i) => h("button.btn", { onclick: () => ask.signsIn(id, i) }, w.name, w.about ? h("small", w.about) : null))) };
        if (at && at !== "wrong") return { is: at === "begins" ? "One moment…" : at === "browser" ? "Go on in your browser" : OUT, button: cancel() };
        if (signed === false) return { is: OUT, button: h("button.btn.small.main", { onclick: () => ask.signsIn(id) }, "Sign in"), more: signing?.is === "wrong" ? h("p.wrong", { role: "alert" }, signing.why) : null };
        return signed ? { fine: "Signed in" } : {};
    }
    const share = (id: string): number | null => coming.get(id) ?? null, soFar = (is: number | null): string => (is === null ? "Downloading…" : is === 1 ? "Getting it ready…" : `Downloading… ${Math.floor(is * 100)}%`);
    /** Agorable gets that one for itself, or it has tried to. */
    function getting({ id, program, getting: g }: HarnessInfo): Pick<Parameters<typeof row>[4], "is" | "goes" | "button" | "more"> {
        const stop = (): void => { if (waits.has(id)) stopped.add(id); ask.stopsGetting(id); }, is = share(id);
        return g!.is === "wrong" ? { is: "Not downloaded", button: h("button.btn.small.main", { onclick: () => void add(id) }, "Try again"), more: h("p.wrong", { role: "alert" }, g!.why) }
            : { goes: soFar(is), button: h("button.btn.small", { onclick: stop }, "Cancel"), more: bar(`Downloading ${program}`, is === 1 ? null : is) };
    }
    /** (it's told several times in a second: whatever they're about to click on stays where it is) */
    const comes = (id: string): void => {
        const el = harnesses.find((x) => x.id === id)?.getting?.is === "comes" ? kept.get(id) : undefined, at = el?.querySelector(".coming"), is = share(id);
        if (!at) return;
        fills(at, is === 1 ? null : is);
        el!.querySelector(".prov-is")!.textContent = soFar(is);
    };
    /** Another version of one from the public list, if there is one. */
    function updates(id: string): (() => void) | null { const to = newer.find((n) => n.id === id); return to ? () => listedSheet(gotten, back, to) : null; }
    /** What they have in there for themselves doesn't count here. So they're asked about that, once: as soon as somebody's signed in, and until
     *  they've said something. */
    function offer(x: HarnessInfo): HTMLElement | null {
        // (one that's in several of them is said once)
        const its = x.used && x.version !== null && x.signed !== false ? (theirs ?? []).filter((s) => !s.folders.length && !settings.declined.includes(s.id) && s.from.find((id) => harnesses.some((y) => y.id === id && y.used)) === x.id) : [];
        if (!its.length) return null;
        return h("div.prov-offer", h("span", `Your own ${x.program} has ${its.length > 1 ? `${its.length} MCP servers` : "an MCP server"}: ${few(its.map((s) => s.name))}`),
            h("button.btn.small", { onclick: () => { ask.set({ declined: [...settings.declined, ...its.map((s) => s.id)] }); } }, "No"), h("button.btn.small.main", { onclick: () => foundSheet(back) }, "Add…"));
    }
    function program(x: HarnessInfo): HTMLElement {
        const e = extensions.find((y) => y.id === x.id), here = x.version !== null;
        const others: Items = here && x.signed === false ? (x.accounts ?? []).map((name, i) => ({ label: `Sign in with ${name}`, icon: "key", act: () => ask.signsIn(x.id, i + 1) })) : [];
        // (what it has in here goes with it. Where nobody was ever signed in, that's nothing)
        const its = x.config && x.signed !== false ? `ts settings in Agorable go to the ${BIN}.` : "";
        const goes = works(x.id) ? (x.own ? "The program stays, for models that run on it." : "") : x.own ? `The program is deleted${its ? `, and i${its}` : "."}` : its && `I${its}`;
        // (one that isn't set up is only there as long as it comes, or until they've seen why it doesn't)
        const is = x.getting ? getting(x) : here ? signedIn(x) : { is: GONE, button: e ? gets(x.site) : h("button.btn.small", { onclick: () => void add(x.id) }, icon("load", 13), "Download") };
        // (there's one button at most: what has to be done comes first)
        const update = here && e ? updates(x.id) : null;
        if (update && !is.button) is.button = h("button.btn.small", { onclick: update }, "Update"); else if (update) others.unshift({ label: "Update…", icon: "load", act: update });
        const items: Items = x.used ? [...others, ...(x.config ? [{ label: "Config folder", icon: "folder" as const, act: () => bridge.openFolder("settings", x.id) }] : []), ...bin(() => (e ? removeExtension(e, back) : remove(x.program, x.id, () => ask.dropProvider(x.id), goes)))] : x.getting?.is === "wrong" ? [{ label: "Remove", icon: "trash", danger: true, act: () => ask.stopsGetting(x.id) }] : [];
        is.more ??= offer(x);
        return row(x.id, x.id, x.program, [x.version, x.own && "Agorable's own", x.used && here && !x.config && "with your own settings"].filter(Boolean).join(", "), {
            ...is, items,
        });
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
    /** One that an extension brings, and that nothing can run on now. (Another version may be all that it takes) */
    function off(x: ExtensionInfo): HTMLElement {
        const update = x.on ? updates(x.id) : null;
        return row(x.id, x.id, x.name, "", { is: ails(x) ? (x.wrong ? "Stopped working" : "Wants more") : "Off", button: update ? h("button.btn.small", { onclick: update }, "Update") : x.on ? null : h("button.btn.small", { onclick: () => turnOn(x, back) }, "Turn on"), items: itsMenu(x, () => removeExtension(x, back)) });
    }
    function source(s: SourceInfo): HTMLElement {
        const can = s.models.filter((m) => m.tools).length, many = `${can || "No"} model${can === 1 ? "" : "s"}`, start = !s.on && s.starts, key = s.on && !s.speaks.length, alone = s.on && !key && !s.by.length;
        const could = harnesses.filter((x) => WORKS.includes(x.id)), get = (e: MouseEvent): void => menu(could.map((x) => ({ label: x.program, icon: "load", act: () => void add(x.id, ask.getProgram) })), near(e, { right: true }));
        return row(`@${s.id}`, s, s.name, s.on ? many : start ? "" : "Not running", {
            is: key ? "No key" : alone ? `Needs ${WORKERS}` : "", button: start ? starter(s) : key ? h("button.btn.small", { onclick: () => sourceSheet(s, back) }, "Add a key…") : alone && !could.some((x) => x.getting || waits.has(x.id)) ? h("button.btn.small", { onclick: get }, "Get one") : null,
            items: s.added ? [{ label: "Edit…", icon: "gear", act: () => sourceSheet(s, back) }, ...bin(() => remove(s.name, `@${s.id}`, () => ask.dropSource(s.id)))] : bin(() => remove(s.name, `@${s.id}`, () => ask.dropProvider(s.id))),
        });
    }

    // ---------- what there could be ----------

    const card = (id: string, face: Element, name: string, about: string, pic: Icon, act: (e: MouseEvent) => void, title = ""): HTMLElement => h("button.prov-new", { type: "button", data: { id }, title, disabled: waits.has(id), onclick: act }, face, h("span", h("b", name), h("small", waits.has(id) ? "One moment…" : about)), icon(pic, 14));
    /** One that Agorable knows. If it isn't here, it can be had all the same. */
    const one = ({ id, program, plan, version }: HarnessInfo): HTMLElement => { const there = version !== null || !looked; return card(id, emblem(id, 20), program, plan, there ? "plus" : "load", () => void add(id), there ? "" : "Downloads it, for Agorable only"); };
    /** What runs models on this computer is only theirs to get. */
    const local = (id: Local): HTMLElement => { const there = !looked || known.some((s) => s.id === id), { name, site } = LOCAL[id]; return card(id, emblem({ is: id } as SourceInfo, 20), name, there ? "Models on this computer" : GONE, there ? "plus" : "out", () => { if (there) void add(id); else window.open(site, "_blank"); }); };

    function draw(): void {
        const own = harnesses.filter((x) => !extensions.some((y) => y.id === x.id)), added = harnesses.filter((x) => !own.includes(x)), rest = extensions.filter((x) => x.runsOn && !harnesses.some((y) => y.id === x.id));
        const locals = LOCALS.filter((id) => settings.providers.includes(id)).map((id) => { const s = sources.find((x) => x.id === id); return s ? source(s) : row(`@${id}`, { is: id } as SourceInfo, LOCAL[id].name, "", { is: GONE, button: gets(LOCAL[id].site), items: bin(() => remove(LOCAL[id].name, `@${id}`, () => ask.dropProvider(id))) }); });
        redraws(el, () => {
            settle(rows, [...own.filter((x) => x.used || x.getting).map(program), ...added.map(program), ...rest.map(off), ...locals, ...sources.filter((s) => s.added).map(source)]);
            title.hidden = !rows.firstChild;
            fill(cards, own.filter((x) => !x.used && !x.getting).map(one), LOCALS.filter((id) => !settings.providers.includes(id)).map(local),
                card("listed", sign("list", 20), "Another program…", more ? `${more} more, over ACP` : "Over ACP", "right", () => listedSheet((id) => { first(id); gotten(id); }, back)),
                card("service", sign("key", 20), "A service…", "OpenRouter, or any with a key", "right", () => sourceSheet(null, back)));
        });
        terminals();
    }
    // (they went to get it, and here they are again)
    const again = (): void => void look().then(() => { if (el.isConnected) draw(); }).catch(() => {}), deaf = on("coming", comes);
    window.addEventListener("focus", again);
    draw();
    again();
    const isComing = (x: HarnessInfo): boolean => x.getting?.is === "comes";
    return {
        el, draw, busy: () => [...waits].some((id) => !harnesses.some((x) => x.id === id && isComing(x))) || harnesses.some((x) => x.signing && x.signing.is !== "wrong"), comes: () => harnesses.some(isComing),
        dispose: () => { deaf(); window.removeEventListener("focus", again); for (const t of terms.values()) t.dispose(); terms.clear(); },
    };
}

/** from: where it was asked for, when that's a sheet too. */
export function providersSheet(from: () => void = close): void {
    const all = providers(() => providersSheet(from));
    open("Providers", all.el, [h("button.btn.main", { onclick: from, data: { first: "" } }, "Done")], { width: 580 });
    const off = on("cast extensions", (what) => { if (!what) all.draw(); });
    whenClosed(() => { off(); all.dispose(); });
    all.draw();
}
