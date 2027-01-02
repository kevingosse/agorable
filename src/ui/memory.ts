// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Somebody's memory, to look inside. It's plain files, organized however it likes: what's shown is what's there, as it is, and
// what it wrote since the last time stands out. When something in there is wrong, the user says so, and it does the correcting.

import { button, fill, h, icon, md, paint, time, when } from "./dom.ts";
import * as home from "./home.ts";
import { accentOf } from "./look.ts";
import { emblem, programOf } from "./runs.ts";
import * as sheets from "./sheets.ts";
import { ask, awake, bridge, failed, home as root, mac, on, people } from "./state.ts";
import type { Person } from "./state.ts";
import { aboutOf, howMany, knows } from "../shared/notes.ts";
import type { Leaf, LeafText, Notes } from "../shared/types.ts";

/** "at 20:41", "yesterday", "on 27 October". */
function written(at: number): string {
    const day = when(at, false);
    return day === "Today" ? `at ${time(at)}` : day === "Yesterday" ? "yesterday" : `on ${day}`;
}
const name = (at: string): string => at.split("/").pop()!, dirOf = (at: string): string => at.replace(/[^/]*$/, "");

// ---------- a file ----------

// Put after a line that's new, as a letter that nobody sees: it goes through the Markdown with it, and says where it came out.
const HERE = "\uE002", SPLITS = /^\s*(`{3,}|~{3,}|([-*_])( *\2){2,}\s*$|\|?( *:?-+:? *\|)+)/;
const marked = (l: string): string => (!l.trim() || SPLITS.test(l) ? l : l.replace(/[\s|]*$/, (end) => ` ${HERE}${end}`));

/** Lines as they are. */
const raw = (lines: string[], fresh: Set<number>, cls = "", from = 0): HTMLElement => h("div.leaf.raw", { class: cls }, lines.map((l, i) => h("div", { class: fresh.has(i + from) ? "just-in" : "" }, l || " ")));

function page(text: string, fresh: Set<number>, to: (at: string) => (() => void) | null): HTMLElement {
    const lines = text.split("\n"), el = h("div.leaf.msg-text");
    // (what a file says about itself, for programs: it's shown, but not as if it were a text)
    const end = lines[0]?.trim() === "---" ? lines.findIndex((l, i) => i && i < 60 && l.trim() === "---") : -1, from = end > 0 ? end + 1 : 0;
    const said = lines.slice(from).map((l, i) => (fresh.has(i + from) ? marked(l) : l)).join("\n").replace(/\[\[([^[\]\n|]+)\]\]/g, (all, n: string) => (to(`${n}.md`) ? `[${n}](${n.replace(/[^\w./#-]/g, "-")}.md)` : all));
    el.innerHTML = md(said);
    // (a file that's named in another one leads to it)
    for (const a of el.querySelectorAll<HTMLElement>("span[title], code")) {
        const go = to(a.title || a.textContent!.replaceAll(HERE, "").trim());
        if (go && !a.closest("pre")) a.replaceWith(h("button.inline", { onclick: go }, ...(a.localName === "code" ? [a.cloneNode(true)] : a.childNodes)));
    }
    const all = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), found: Text[] = [];
    while (all.nextNode()) if (all.currentNode.nodeValue!.includes(HERE)) found.push(all.currentNode as Text);
    for (const t of found) {
        const code = t.parentElement!.closest("pre"), clean = (s: string): string => s.replaceAll(` ${HERE}`, "").replaceAll(HERE, "");
        if (code) { t.replaceWith(...t.nodeValue!.split("\n").flatMap((l, i) => [i ? "\n" : "", l.includes(HERE) ? h("span.just-in", clean(l)) : l])); continue; }
        const around = t.parentElement!.closest<HTMLElement>("li, tr, p, blockquote") ?? el;
        t.nodeValue = clean(t.nodeValue!);
        const inner = around.matches("li") ? [...around.children].find((c) => c.matches("ul, ol, pre, p, blockquote, .table")) : null;
        // (what's under an item isn't new because the item is)
        if (inner) { const own = h("span.just-in"), its: Node[] = []; for (let n = around.firstChild; n && n !== inner; n = n.nextSibling) its.push(n); if (its.length) { inner.before(own); own.append(...its); } } else around.classList.add("just-in");
    }
    if (from) el.prepend(raw(lines.slice(1, end), fresh, "front", 1));
    return el;
}

/** Something in Agorable's folder. */
const ours = (...at: string[]): string => [root, ...at].join(root.includes("\\") ? "\\" : "/");

// ---------- its files, and one of them ----------

interface Shelf { el: HTMLElement; body: HTMLElement; /** The one that's shown. */ now(): string; draw(): void; go(to: string, again?: boolean): Promise<void> }
/** Files in folders, next to the one that's looked at. heads: what stands for a folder at the top, when that's more than its name. state: what else
 *  they're drawn from. */
function shelf(o: { all(): Leaf[]; reads(at: string): Promise<LeafText>; buttons(at: string, f: LeafText): HTMLElement[]; heads?(dir: string): HTMLElement; state?(): unknown }): Shelf {
    let now = "", was = "", turn = 0;
    const tree = h("nav.tree", { "aria-label": "Files" }), head = h("div.leaf-head"), body = h("div.leaf-body", { tabindex: "0" }), el = h("div.shelf", tree, h("div.sheet-of", head, body));

    function draw(): void {
        const all = o.all(), is = JSON.stringify([all, now, o.state?.()]);
        if (is === was) return;
        was = is;
        // (the files of a folder first, then the folders in it)
        const branch = (dir: string, deep: number): HTMLElement[] => {
            const its = all.filter((f) => f.path.startsWith(dir)).map((f) => ({ f, rest: f.path.slice(dir.length).split("/") })), dirs = [...new Set(its.filter((x) => x.rest.length > 1).map((x) => x.rest[0]!))];
            return [
                ...its.filter((x) => x.rest.length === 1).map(({ f, rest }) => h("button", { class: f.path === now ? "on" : "", "aria-current": f.path === now ? "true" : null, style: { "--deep": String(deep) }, title: rest[0], onclick: () => void go(f.path) }, icon("file", 14), h("span", rest[0]), f.fresh ? h("i.new-dot", { title: "New" }) : null)),
                ...dirs.flatMap((d) => [!dir && o.heads ? o.heads(d) : h("b", { style: { "--deep": String(deep) } }, icon("folder", 14), h("span", d)), ...branch(`${dir}${d}/`, deep + 1)]),
            ];
        };
        const { scrollTop } = tree, at = [...tree.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement);
        fill(tree, all.length ? branch("", 0) : h("p.dim", "Empty"));
        tree.scrollTop = scrollTop;
        if (at >= 0) (o.heads ? tree.querySelectorAll<HTMLElement>("button")[at] : tree.querySelector<HTMLElement>(".on"))?.focus({ preventScroll: true });
    }
    async function go(to: string, again = false): Promise<void> {
        const mine = ++turn;
        let f: LeafText;
        try { f = await o.reads(to); } catch (err) { if (!again) failed(err); return; }
        if (mine !== turn || !el.isConnected) return;
        now = to;
        draw();
        const fresh = new Set(f.fresh), isMd = /\.(md|markdown)$/i.test(to), y = body.scrollTop;
        fill(head, h("b", name(to)), h("span.dim", { title: new Date(f.at).toLocaleString("en-GB") }, written(f.at)), h("span.grow"), o.buttons(to, f), button("Open", "file", () => bridge.openPath(f.file)));
        fill(body, f.picture ? h("button.picture.leaf-picture", { type: "button", title: name(to), data: { path: f.file } }, h("img", { src: `/picture?path=${encodeURIComponent(f.file)}`, alt: name(to) })) : f.text === null ? h("p.dim", "Not a text file") : !f.text.trim() ? h("p.dim", "Empty") : isMd ? page(f.text, fresh, (at) => leads(to, at)) : raw(f.text.split("\n"), fresh),
            f.more ? h("button.inline", { onclick: () => bridge.openPath(f.file) }, "Open the rest") : null);
        body.scrollTop = again ? y : 0;
        if (!again) body.querySelector(".just-in")?.scrollIntoView({ block: "center" });
    }
    /** Where a name leads, from that file: next to it, or from the top. */
    function leads(from: string, at: string): (() => void) | null {
        const all = o.all(), to = at.replace(/#.*$/, ""), near = `${dirOf(from)}${to}`.split("/").reduce<string[]>((x, s) => (s === ".." ? x.slice(0, -1) : s === "." || !s ? x : [...x, s]), []).join("/");
        const f = all.find((x) => x.path === near) ?? all.find((x) => x.path === to) ?? all.find((x) => x.path === to.replace(/^memory\//, ""));
        return f && f.path !== from ? () => void go(f.path) : null;
    }
    return { el, body, now: () => now, draw, go };
}

// ---------- all of it ----------

/** path: the file to begin with. If it isn't given, the last one that was written. */
export async function inside(p: Person, path: string | null = null): Promise<void> {
    let all = await ask.leaves(p.id), shown = 0;
    const its = shelf({
        all: () => all,
        reads: async (at) => { const f = await ask.leaf(p.id, at); shown = f.at; all = all.map((x) => (x.path === at ? { ...x, fresh: false } : x)); return f; },
        buttons: (at) => [h("button.btn.small", { onpointerdown: (e: Event) => e.preventDefault(), onclick: () => correct(at) }, icon("pencil", 13), "Correct…")],
    });
    function correct(at: string): void {
        // (what was picked in there is what's wrong)
        const s = getSelection(), words = s && !s.isCollapsed && its.body.contains(s.anchorNode) && its.body.contains(s.focusNode) ? s.toString().replace(/\s+/g, " ").trim() : "";
        sheets.close();
        home.draftTo(p.id, words && words.length <= 300 ? `In ${at}, where it says “${words}”: ` : `In ${at}: `);
    }
    async function look(): Promise<void> {
        const old = shown;
        try { all = await ask.leaves(p.id); } catch { return sheets.close(); }
        if (!el.isConnected) return;
        const f = all.find((x) => x.path === its.now());
        if (!f && all.length) return its.go(all[0]!.path);
        if (f && f.at !== old) return its.go(f.path, !!old);
        its.draw();
    }
    /** More of them, from somewhere else. What its programs know is there to be had at any time, also when that was a no. */
    async function more(): Promise<void> {
        const [{ known: fresh }, known] = await Promise.all([ask.foundFor(p.id), p.folder ? ask.movesIn(p.folder).then((b) => b.known) : []]), one = known.length ? null : await picked(p.folder);
        if (!known.length && !one || !el.isConnected) return;
        sheets.leave();
        imports(one ? [one] : known, { into: p, folder: p.folder, takes: one ? [one.dir] : fresh.map((n) => n.dir), then: async (from) => { await ask.bringNotes(p.id, from.map((n) => n.dir)); sheets.close(); void look(); } });
    }

    its.draw();
    const dir = ours("assistants", p.id, "memory");
    const el = sheets.open(`${p.name}'s memory`, h("div.its-files", its.el), [
        h("button.btn", { onclick: () => bridge.openFolder("memory", p.id) }, icon("folder", 14), mac ? "Show in Finder" : "Show in Explorer"), h("code.dim", { title: dir }, dir), h("span.grow"), h("button.btn", { onclick: () => void more().catch(failed) }, "Import…"), h("button.btn.main", { onclick: sheets.close }, "Done")], { width: 800 });
    // (it may be writing right now)
    const again = (): void => void look(), off = on("person", (id) => { if (id === p.id) if (people.has(id)) again(); else sheets.close(); });
    addEventListener("focus", again);
    sheets.whenClosed(() => { off(); removeEventListener("focus", again); });
    paint(el, accentOf(p.species, p.coat));
    const first = path ?? all.reduce<Leaf | null>((x, f) => (!x || f.at > x.at ? f : x), null)?.path ?? "";
    if (first) await its.go(first);
    its.el.querySelector<HTMLElement>(".tree .on")?.focus({ preventScroll: true });
}

// ---------- notes that are somewhere else ----------

/** That something is known about somebody's folder. no: they don't want it. It's only asked once, so where it's asked again anyway there's none. */
export const offer = (known: Notes[], looks: () => void, no: (() => void) | null): HTMLElement =>
    h("div.prov-offer", h("span", knows(known, programOf)), no ? h("button.btn.small.quiet", { type: "button", onclick: no }, "No") : null, h("button.btn.small", { type: "button", onclick: looks }, "Import…"));
/** A folder with notes that they pick. Null: none. */
async function picked(folder: string | null): Promise<Notes | null> { const dir = await bridge.pickFolder("notes"); return dir ? ask.notesThere(dir, folder) : null; }

/** All of them to look through, before a copy of those that they want goes into a memory. into: whose that is, if they're there already. folder: what
 *  that one works on. takes: those that are on from the start. */
export function imports(known: Notes[], { into = null, folder, takes, then }: { into?: Person | null; folder: string | null; takes: string[]; then(from: Notes[]): Promise<void> | void }): void {
    const all = [...known], chosen = new Set(takes), wrong = h("p.wrong", { role: "alert" }), those = (): Notes[] => all.filter((n) => chosen.has(n.dir));
    const go = h("button.btn.main", { onclick: () => void says(() => then(those())) }) as HTMLButtonElement;
    const its = shelf({
        all: () => all.flatMap((n, i) => n.files.map((f) => ({ ...f, path: `${i}/${f.path}` }))),
        reads: (at) => { const i = at.indexOf("/"); return ask.noteThere(all[Number(at.slice(0, i))]!.dir, at.slice(i + 1)); },
        buttons: () => [], state: () => [...chosen],
        heads: (i) => {
            const n = all[Number(i)]!, is = chosen.has(n.dir);
            return h("button.from", { type: "button", role: "checkbox", "aria-checked": String(is), title: n.dir, onclick: () => { if (!chosen.delete(n.dir)) chosen.add(n.dir); draw(); } }, h("i.tick", { "aria-checked": String(is) }, icon("check", 12)), n.from ? emblem(n.from, 16) : icon("folder", 14), h("span", n.from ? programOf(n.from, n.from) : aboutOf(n), n.dir.startsWith(ours("installed", "")) ? h("small", " in Agorable") : null));
        },
    });
    const draw = (): void => { its.draw(); const some = those(); go.textContent = some.length ? `Import ${howMany(some)}` : "Import"; go.disabled = !some.length; };
    const says = async (does: () => Promise<void> | void): Promise<void> => { wrong.textContent = ""; try { await does(); } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); } };
    const other = (): Promise<void> => says(async () => {
        const n = await picked(folder);
        if (!n) return;
        if (!all.some((x) => x.dir === n.dir)) all.push(n);
        chosen.add(n.dir);
        draw();
        await its.go(`${all.findIndex((x) => x.dir === n.dir)}/${n.files[0]!.path}`);
    });
    const el = sheets.open(into ? `Import into ${into.name}'s memory` : "Import memories", h("div.its-files", into && awake(into) ? h("p.dim", "Known from the next time it wakes up") : null, its.el, wrong),
        [h("button.btn.quiet", { onclick: () => void other() }, icon("folder", 14), "Another folder…"), h("span.grow"), h("button.btn.cancels", { onclick: sheets.close }, "Cancel"), go], { width: 800 });
    if (into) paint(el, accentOf(into.species, into.coat));
    draw();
    void its.go(`0/${all[0]!.files[0]!.path}`);
}
