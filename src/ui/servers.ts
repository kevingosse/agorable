// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The library of servers with tools (MCP): what's in there and how it is, who has it, and a box for another one. Whatever one has in
// their hands then goes into that box: an address, a command, or a piece of the settings of some program, as its website shows it. The
// next sheet has what was in there, field by field. Those that the user has in their programs already are found there, and brought over.

import { button as round, fill, h, icon, list, menu, near, redraws } from "./dom.ts";
import { tile } from "./look.ts";
import { emblem, programOf } from "./runs.ts";
import { close, inShort, open, sure, whenClosed } from "./sheets.ts";
import { ask, bridge, on, people, servers, settings, theirs } from "./state.ts";
import type { Person } from "./state.ts";
import { apart, BACK, gaps, isKey } from "../shared/mcp.ts";
import { serversIn } from "../shared/pasted.ts";
import type { Said } from "../shared/mcp.ts";
import type { McpFound, McpInfo } from "../shared/types.ts";

export const has = (p: Pick<Person, "servers">, id: string): boolean => p.servers.includes(id);
const who = (id: string): Person[] => [...people.values()].filter((p) => has(p, id));
/** Why it's of no use just now, in a few words. Null: it is, or nobody knows yet. */
export const ailing = (s: McpInfo): string | null => (s.busy ? null : s.wrong?.key ? (s.app ? "Needs a client ID" : "Needs a key") : s.signed === false ? "Not signed in" : s.wrong && !s.wrong.sign ? "Doesn't work" : null);
/** Where it is, in short. (Where a key goes, there's no need to read what that's called) */
function place(s: Pick<McpInfo, "at" | "runs">): string {
    if (!s.at) return s.runs.replace(/\$\{[^}]*\}/g, "…");
    const { host, pathname } = new URL(s.at);
    return `${host}${/^\/((mcp|sse)\/?)?$/.test(pathname) ? "" : pathname.replace(/\$%7B.*?%7D/gi, "…")}`;
}
const mark = (s: Pick<McpInfo, "at">): HTMLElement => h("span.mcp-mark", icon(s.at ? "globe" : "prompt", 18));
/** What those are called, as far as they fit on a line. */
export const some = (all: Pick<McpFound, "name">[]): string => { const many = all.length > 3 ? 2 : 3; return list([...all.slice(0, many).map((x) => x.name), ...(all.length > many ? [`${all.length - many} more`] : [])]); };
/** Who's to have it: each of them on or off. Whoever draws it again has them as they are then. */
function whom(chosen: Set<string>, is: { fresh: boolean; chats: boolean }): HTMLElement {
    const el = h("div.chips"), chip = (on: boolean, pic: Node, name: string, act: () => void): HTMLElement => h("button.chip", { type: "button", class: on ? "on" : "", "aria-pressed": String(on), onclick: () => { act(); draw(); } }, pic, name);
    const draw = (): void => redraws(el, () => fill(el, [...people.values()].map((p) => chip(chosen.has(p.id), tile(p, 18), p.name, () => { if (!chosen.delete(p.id)) chosen.add(p.id); })),
        chip(is.fresh, icon("hatch", 14), "New assistants", () => { is.fresh = !is.fresh; }), chip(is.chats, icon("chat", 14), "Chats", () => { is.chats = !is.chats; })));
    draw();
    return el;
}
const small = (name: string, act: () => void, main = false): HTMLElement => h("button.btn.small", { class: main ? "main" : "", onclick: act }, name);

/** All of them. back: how one comes back to them from one. whose: the one that it was asked for, on their page: another one is for them. busy:
 *  there's something in the box that they haven't gone on with. */
export function library(back: (at?: string | null) => void, whose: string | null = null, busy: (is: boolean) => void = () => {}): { el: HTMLElement; box: HTMLElement; points(at: string): void; dispose(): void } {
    const edit = (s: McpInfo): void => serverSheet(s, null, whose, back);
    const rows = h("div.provs"), title = h("h3.prov-title", "Add"), found = h("div.prov-add"), wrong = h("p.wrong", { role: "alert" });
    const box = h("textarea.code.mcp-box", { rows: "2", spellcheck: "false", "aria-label": "Another server", placeholder: "An address, a command, or the piece of settings from its website",
        oninput: () => { wrong.textContent = ""; fill(found); next(!!box.value.trim()); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); take(); } },
        // (there's nothing else to do with what was pasted)
        onpaste: () => { if (!box.value.trim()) setTimeout(() => { if (box.value.trim()) take(); }); } }) as HTMLTextAreaElement;
    const go = h("button.btn.small.main", { hidden: true, onclick: () => take() }, "Next");
    /** (what comes next is one thing at a time) */
    const next = (is: boolean): void => { go.hidden = !is; busy(is); };
    function take(): void {
        wrong.textContent = "";
        try {
            const all = serversIn(box.value), to = (x: Said): void => serverSheet(null, x, whose, back);
            if (all.length === 1) return to(all[0]!);
            next(false);
            fill(found, all.map((x) => h("button.prov-new", { type: "button", onclick: () => to(x) }, mark(x), h("span", h("b", x.name), h("small", place(x))), icon("plus", 14))));
            found.querySelector("button")?.focus();
        } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
    }

    function row(s: McpInfo): HTMLElement {
        const ails = ailing(s), those = who(s.id), goes = s.busy === "signing" ? "Go on in your browser" : s.busy ? "Trying it…" : "", many = s.tools?.length ?? 0;
        const does = goes ? small("Cancel", () => ask.stopServer(s.id)) : s.wrong?.key ? small(s.app ? "Add it…" : "Add a key…", () => edit(s), true) : s.signed === false || s.wrong?.sign ? small(s.signed ? "Sign in again" : "Sign in", () => ask.signInServer(s.id), true) : s.wrong ? small("Try again", () => ask.askServer(s.id)) : null;
        const more = [...those.slice(0, those.length > 4 ? 3 : 4).map((p) => tile(p, 22)), those.length > 4 ? h("small", `+${those.length - 3}`) : null, s.chats ? h("small", "Chats") : null].filter((x) => x !== null), names = [...those.map((p) => p.name), ...(s.chats ? ["chats"] : [])];
        return h("div.prov", { data: { id: s.id } }, h("div.prov-head", mark(s), h("span", h("b", s.name), h("small", { title: s.at || s.runs }, place(s))),
            goes ? h("span.prov-is.goes", goes) : ails ? h("span.prov-is", ails) : s.tools ? h("span.prov-is.fine", { title: s.tools.join(", ") }, icon("check", 13), s.signed ? "Signed in" : `${many} tool${many === 1 ? "" : "s"}`) : null, does,
            h("button.mcp-who", { title: names.length ? `${list(names)} ${names.length > 1 || s.chats ? "have" : "has"} it` : "Nobody has it", "aria-label": `Who has ${s.name}`, onclick: () => edit(s) }, more.length ? more : h("small", "Nobody")),
            h("button.icon-btn", { "aria-label": `More about ${s.name}`, onclick: (e: MouseEvent) => menu([{ label: "Edit…", icon: "gear", act: () => edit(s) }, s.busy || ails ? null : { label: "Try it", icon: "again", act: () => ask.askServer(s.id) }, s.signed ? { label: "Sign out", icon: "key", act: () => ask.signOutServer(s.id) } : s.wrong?.key && s.app && !s.busy ? { label: "Sign in", icon: "key", act: () => ask.signInServer(s.id) } : null,
                "-", { label: "Remove", icon: "trash", danger: true, act: () => remove(s, back) }], near(e, { right: true })) }, icon("dots", 16))),
            // (which one is missing is there to be seen once they add it)
            s.wrong && !s.busy && !(s.wrong.key && s.lacks.length) ? h("div.prov-more", h("p", { class: s.wrong.key || s.wrong.sign ? "dim" : "wrong", role: "alert" }, s.wrong.why)) : null);
    }
    const other = h("small"), from = h("div.prov-add", h("button.prov-new.mcp-theirs", { type: "button", onclick: () => foundSheet(back, whose) }, h("span.mcp-mark", icon("load", 18)), h("span", h("b", "From your programs…"), other), icon("right", 14)));
    const draw = (): void => { redraws(rows, () => { fill(rows, servers.map(row)); title.hidden = !servers.length; }); other.textContent = theirs?.length ? some(theirs) : theirs ? "Nothing new in there" : ""; };
    draw();
    void ask.lookForServers().catch(() => {});
    const off = on("cast", draw);
    return { el: h("div.providers.mcp", rows, title, box, h("div.mcp-go", wrong, go), found, from), box, dispose: off, points: (at) => {
        // (what was in the box is there now)
        box.value = "";
        fill(found);
        next(false);
        const its = rows.querySelector<HTMLElement>(`[data-id="${CSS.escape(at)}"]`);
        its?.scrollIntoView({ block: "nearest" });
        its?.querySelector<HTMLElement>(".btn.main")?.focus({ preventScroll: true });
    } };
}
/** The same in front of whatever is there. from: where it was asked for, when that's a sheet too. at: the one that it's about. */
export function serversSheet(from: () => void = close, whose: string | null = null, at: string | null = null): void {
    const done = h("button.btn.main", { onclick: from }, "Done"), all = library((at = null) => serversSheet(from, whose, at), whose, (is) => done.classList.toggle("main", !is));
    (at ? done : all.box).dataset.first = "";
    open("MCP servers", all.el, [done], { width: 620 });
    whenClosed(all.dispose);
    if (at) all.points(at);
}

function remove(s: McpInfo, back: () => void): void {
    const names = [...who(s.id).map((p) => p.name), ...(s.chats ? ["chats"] : [])], does = (): void => ask.dropServer(s.id);
    if (names.length) sure(`Remove ${s.name}?`, `${list(names).replace(/^c/, "C")} won't have it any more.`, "Remove", does, back); else { does(); back(); }
}

/** What goes with it, by name. there: it's locked up already, and nobody is shown what it is. */
interface With { name: string; value: string; locked: boolean; there: boolean; /** The user has said so themselves. */ said?: true }

/** s: the one to change. said: what's known of another one. whose: who that's for. */
function serverSheet(s: McpInfo | null, said: Said | null, whose: string | null, back: (at?: string | null) => void): void {
    const is = (s ?? said)!, far = !!is.at, wants = !!s?.wrong?.key, app = !!s?.app;
    const all: With[] = s ? Object.entries(s.with).map(([name, v]) => ({ name, value: v ?? "", locked: v === null, there: v === null && !s.lacks.includes(name) })) : Object.entries(said!.with).map(([name, value]) => ({ name, value, locked: isKey(name, value), there: false }));
    // (it has said that it wants one, and not what that's called)
    if (wants && !app && !all.length) all.push({ name: far ? "Authorization" : "", value: "", locked: true, there: false });
    // (where it is, or what starts it, as it was when what only they may see was taken out of it)
    let text = { at: is.at, runs: is.runs };
    const only = [...people.values()], chosen = new Set(s ? who(s.id).map((p) => p.id) : whose ? [whose] : only.length === 1 ? [only[0]!.id] : []);
    const more = { fresh: !!s?.fresh, chats: !!s?.chats };

    const input = (label: string, value: string, more: Record<string, unknown> = {}): HTMLInputElement => h("input", { type: "text", spellcheck: "false", autocomplete: "off", "aria-label": label, value, oninput: () => mark_(), onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (!go.disabled) void save(); } }, ...more }) as HTMLInputElement;
    const first = { data: { first: "" } }, name = input("Name", is.name, { maxlength: "40", ...(s || !app && all.some((w) => !w.value && !w.there) ? {} : first) }), at = input("Address", is.at, { onchange: () => sorts() }), keys = h("div"), wrong = h("p.wrong", { role: "alert" });
    const runs = h("textarea.code.mcp-runs", { rows: "1", spellcheck: "false", "aria-label": "Runs", oninput: () => { fit(); mark_(); }, onchange: () => sorts() }) as HTMLTextAreaElement, fit = (): void => { runs.style.height = "auto"; if (runs.scrollHeight) runs.style.height = `${runs.scrollHeight}px`; };
    runs.value = is.runs;
    const mine = { id: input("Client ID", "", wants ? first : {}), secret: input("Client secret", "", { type: "password", placeholder: "If it has one" }) };
    const go = h("button.btn.main", { onclick: () => void save() }, s ? "Save" : "Add") as HTMLButtonElement, mark_ = (): void => { wrong.textContent = ""; go.disabled = !(far ? at : runs).value.trim(); };

    /** A key that's typed right into the address, or into the command, is one of those below then. And one that isn't in there any more goes. */
    function sorts(): void {
        const now = { at: far ? at.value.trim() : "", runs: far ? "" : runs.value.trim() }, stay = all.filter((w) => !gaps(text).includes(w.name) || gaps(now).includes(w.name)), out = apart({ name: "", ...now, with: Object.fromEntries(stay.map((w) => [w.name, w.value])) });
        all.splice(0, all.length, ...stay, ...Object.entries(out.with).filter(([k]) => !stay.some((w) => w.name === k)).map(([name, value]) => ({ name, value, locked: isKey(name, value), there: false })));
        text = { at: at.value = out.at, runs: runs.value = out.runs };
        drawKeys();
        fit();
        mark_();
    }
    function drawKeys(focus: With | null = null): void {
        const row = (w: With): HTMLElement => {
            // (one that's in the address, or in the command, is called what it's called there)
            const inside = gaps(text).includes(w.name);
            const value = input(w.name || "Value", w.value, { type: w.locked ? "password" : "text", placeholder: w.there ? "••••••••" : "Needed", oninput: () => { w.value = value.value; mark_(); },
                // (one that looks like a key is locked up, unless they've said that it isn't one)
                onchange: () => { if (!w.locked && !w.said && isKey(w.name, w.value)) { w.locked = true; drawKeys(); } } });
            const called = input("Name", w.name, { class: "code", readOnly: inside, placeholder: far ? "Authorization" : "API_KEY", oninput: () => { w.name = called.value.trim(); mark_(); }, onchange: () => { if (!w.said && isKey(w.name, w.value) !== w.locked && !w.there) { w.locked = !w.locked; drawKeys(); } } });
            const el = h("div.mcp-with", called, value, round(w.locked ? "Locked up: it's never shown again" : "Anybody may read it", w.locked ? "lock" : "unlock", () => { w.locked = !w.locked; w.said = true; if (w.there) { w.there = false; w.value = ""; } drawKeys(w); }), inside ? null : round("Remove", "close", () => { all.splice(all.indexOf(w), 1); drawKeys(); mark_(); }));
            if (w === focus) setTimeout(() => (w.name ? value : called).focus());
            return el;
        };
        redraws(keys, () => fill(keys, all.map(row), h("button.chip", { type: "button", onclick: () => { const w: With = { name: "", value: "", locked: true, there: false }; all.push(w); drawKeys(w); } }, icon("plus", 12), "Add…")));
    }
    async function save(): Promise<void> {
        // (they may be done before they've left it)
        if (far ? at.value.trim() !== text.at : runs.value.trim() !== text.runs) sorts();
        const with_: Record<string, string | null> = {}, given: Record<string, string> = {};
        for (const w of all) { if (!w.name) { if (!w.value.trim()) continue; wrong.textContent = "What's that key called?"; return; } with_[w.name] = w.locked ? null : w.value; if (w.locked && w.value.trim()) given[w.name] = w.value; }
        go.disabled = true;
        let id: string;
        try { id = await ask.keepServer({ id: s?.id ?? null, name: name.value, at: far ? at.value : "", runs: far ? "" : runs.value, with: with_, ...more }, given, mine.id.value.trim() ? { id: mine.id.value.trim(), secret: mine.secret.value.trim() } : null); } catch (err) { mark_(); wrong.textContent = err instanceof Error ? err.message : String(err); return; }
        for (const p of people.values()) if (chosen.has(p.id) !== has(p, id)) ask.change(p.id, { servers: chosen.has(p.id) ? [...p.servers, id] : p.servers.filter((x) => x !== id) });
        back(id);
    }

    const field = (label: string, ...inside: (HTMLElement | null)[]): HTMLElement => h("div.field", h("span.field-label", label), inside);
    drawKeys();
    const el = open(s ? s.name : "New MCP server", h("div.mcp-one", field("Name", name), far ? field("Address", at) : field("Runs", runs),
        // (those are the words that one finds there)
        app ? [h("p.dim.mcp-app", "It only lets in apps that it knows. Make one there, with this redirect URL. Or add a key, if it gives you one."), h("div.field.mcp-back", h("span.field-label", "Redirect URL"), h("div", h("code", BACK), round("Copy", "copy", () => void navigator.clipboard.writeText(BACK)))), field("Client ID", mine.id), field("Client secret", mine.secret)] : null,
        field("Keys", keys), field("For", whom(chosen, more)), wrong),
        [s ? h("button.btn.quiet-danger", { onclick: () => remove(s, back) }, icon("trash", 14), "Remove") : null, h("span.grow"), h("button.btn.cancels", { onclick: () => back(s?.id) }, "Cancel"), go], { width: 560, steps: true });
    fit();
    mark_();
    // (what it's waiting for comes first)
    const needed = app ? null : all.find((w) => !w.value && !w.there);
    if (needed) el.querySelectorAll<HTMLElement>(".mcp-with")[all.indexOf(needed)]?.querySelectorAll("input")[needed.name ? 1 : 0]?.focus({ preventScroll: true });
}

/** Those that they have in their programs for themselves: which of them they want here too, and who has them then. */
export function foundSheet(back: (at?: string | null) => void, whose: string | null = null): void {
    const same = (a: string): string => a.replace(/[\\/]+$/, "").replaceAll("\\", "/").toLowerCase(), its = whose && people.get(whose)?.folder;
    /** (as it was there: what was for everything is for everybody, and what was only for one folder isn't) */
    const near = (x: McpFound): boolean => !x.folders.length || !!its && x.folders.some((f) => same(f) === same(its));
    const seen = new Set<string>(), picked = new Set<string>(), chosen = new Set(whose ? [whose] : people.keys()), more = { fresh: !whose, chats: !whose };
    const rows = h("div.mcp-found"), wrong = h("p.wrong", { role: "alert" }), none = h("p.dim", "There's nothing in there that isn't here already."), who = h("div.field", h("span.field-label", "For"), whom(chosen, more));
    const go = h("button.btn.main", { onclick: () => void brings() }) as HTMLButtonElement;
    const draw = (): void => redraws(rows, () => {
        const all = theirs ?? [];
        for (const x of all) if (!seen.has(x.id)) { seen.add(x.id); if (near(x)) picked.add(x.id); }
        for (const id of picked) if (!all.some((x) => x.id === id)) picked.delete(id);
        fill(rows, all.map((x) => h("button.mcp-one-found", { type: "button", role: "checkbox", "aria-checked": String(picked.has(x.id)), title: x.at || x.runs, onclick: () => { if (!picked.delete(x.id)) picked.add(x.id); wrong.textContent = ""; draw(); } },
            h("i.tick", { "aria-checked": String(picked.has(x.id)) }, icon("check", 12)), mark(x), h("span", h("b", x.name), h("small", place(x))),
            x.folders.length ? h("span.mcp-only", { title: x.folders.join("\n") }, icon("folder", 13), h("span", inShort(x.folders[0]!, 24)), x.folders.length > 1 ? `+${x.folders.length - 1}` : null) : null, h("span.mcp-from", { title: list(x.from.map((id) => programOf(id, id))) }, x.from.map((id) => emblem(id, 16))))));
        none.hidden = all.length > 0;
        rows.hidden = who.hidden = !all.length;
        go.textContent = picked.size ? `Add ${picked.size}` : "Add";
        go.disabled = busy || !picked.size;
    });
    let busy = false;
    const says = async (does: () => Promise<void>): Promise<void> => {
        busy = true;
        wrong.textContent = "";
        draw();
        try { await does(); } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
        busy = false;
        draw();
    };
    const brings = (): Promise<void> => says(async () => {
        // (they've seen the others, and went on without them)
        const left = (theirs ?? []).filter((x) => !x.folders.length && !picked.has(x.id) && !settings.declined.includes(x.id)).map((x) => x.id);
        if (left.length) ask.set({ declined: [...settings.declined, ...left] });
        const [first] = await ask.bringServers([...picked], { to: [...chosen], ...more });
        back(first ?? null);
    });
    const other = async (): Promise<void> => { const folder = await bridge.pickFolder(true); if (folder) await says(async () => { await ask.looksInto(folder); await ask.lookForServers(); }); };
    draw();
    open("From your programs", h("div.mcp", rows, none, who, wrong), [h("button.btn.quiet", { onclick: () => void other() }, icon("folder", 14), "Another folder…"), h("span.grow"), h("button.btn.cancels", { onclick: () => back() }, "Cancel"), go], { width: 560, steps: true });
    whenClosed(on("cast", draw));
}
