// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Somebody's memory, to look inside. It's plain files, organized however it likes: what's shown is what's there, as it is, and
// what it wrote since the last time stands out. When something in there is wrong, the user says so, and it does the correcting.

import { button, fill, h, icon, md, paint, time, when } from "./dom.ts";
import * as home from "./home.ts";
import { accentOf } from "./look.ts";
import * as sheets from "./sheets.ts";
import { ask, bridge, failed, home as root, mac, on, people } from "./state.ts";
import type { Person } from "./state.ts";
import type { Leaf, LeafText } from "../shared/types.ts";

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

// ---------- all of it ----------

/** path: the file to begin with. If it isn't given, the last one that was written. */
export async function inside(p: Person, path: string | null = null): Promise<void> {
    let all = await ask.leaves(p.id), now = path ?? all.reduce<Leaf | null>((x, f) => (!x || f.at > x.at ? f : x), null)?.path ?? "", shown: LeafText | null = null, was = "", turn = 0;
    const tree = h("nav.tree", { "aria-label": "Files" }), head = h("div.leaf-head"), body = h("div.leaf-body", { tabindex: "0" });

    function draw(): void {
        const is = JSON.stringify([all, now]);
        if (is === was) return;
        was = is;
        // (the files of a folder first, then the folders in it)
        const branch = (dir: string, deep: number): HTMLElement[] => {
            const its = all.filter((f) => f.path.startsWith(dir)).map((f) => ({ f, rest: f.path.slice(dir.length).split("/") })), dirs = [...new Set(its.filter((x) => x.rest.length > 1).map((x) => x.rest[0]!))];
            return [
                ...its.filter((x) => x.rest.length === 1).map(({ f, rest }) => h("button", { class: f.path === now ? "on" : "", "aria-current": f.path === now ? "true" : null, style: { "--deep": String(deep) }, title: rest[0], onclick: () => void go(f.path) }, icon("file", 14), h("span", rest[0]), f.fresh ? h("i.new-dot", { title: "Written since you last looked" }) : null)),
                ...dirs.flatMap((d) => [h("b", { style: { "--deep": String(deep) } }, icon("folder", 14), h("span", d)), ...branch(`${dir}${d}/`, deep + 1)]),
            ];
        };
        const { scrollTop } = tree, had = tree.contains(document.activeElement);
        fill(tree, all.length ? branch("", 0) : h("p.dim", "Nothing yet. It writes there what it learns."));
        tree.scrollTop = scrollTop;
        if (had) tree.querySelector<HTMLElement>(".on")?.focus({ preventScroll: true });
    }
    async function go(to: string, again = false): Promise<void> {
        const mine = ++turn;
        let f: LeafText;
        try { f = await ask.leaf(p.id, to); } catch (err) { if (!again) failed(err); return; }
        if (mine !== turn || !el.isConnected) return;
        shown = f;
        now = to;
        all = all.map((x) => (x.path === to ? { ...x, fresh: false } : x));
        draw();
        const fresh = new Set(f.fresh), isMd = /\.(md|markdown)$/i.test(to), y = body.scrollTop;
        fill(head, h("b", name(to)), h("span.dim", { title: new Date(f.at).toLocaleString("en-GB") }, `Written ${written(f.at)}`), h("span.grow"),
            h("button.btn.small", { title: `You tell ${p.name} what's wrong, and it does the writing`, onpointerdown: (e: Event) => e.preventDefault(), onclick: () => correct(to) }, icon("pencil", 13), "Correct it…"),
            button("Open it", "file", () => bridge.openPath(f.file)));
        fill(body, f.picture ? h("img.leaf-picture", { src: `/picture?path=${encodeURIComponent(f.file)}`, alt: name(to) }) : f.text === null ? h("p.dim", "It isn't text, so there's nothing to read here.") : !f.text.trim() ? h("p.dim", "There's nothing in it.") : isMd ? page(f.text, fresh, (at) => leads(to, at)) : raw(f.text.split("\n"), fresh),
            f.more ? h("p.dim", "It goes on after that. Open it to see the rest.") : null);
        body.scrollTop = again ? y : 0;
        if (!again) body.querySelector(".just-in")?.scrollIntoView({ block: "center" });
    }
    /** Where a name leads, from that file: next to it, or from the top. */
    function leads(from: string, at: string): (() => void) | null {
        const to = at.replace(/#.*$/, ""), near = `${dirOf(from)}${to}`.split("/").reduce<string[]>((x, s) => (s === ".." ? x.slice(0, -1) : s === "." || !s ? x : [...x, s]), []).join("/");
        const f = all.find((x) => x.path === near) ?? all.find((x) => x.path === to) ?? all.find((x) => x.path === to.replace(/^memory\//, ""));
        return f && f.path !== from ? () => void go(f.path) : null;
    }
    function correct(at: string): void {
        // (what was picked in there is what's wrong)
        const s = getSelection(), words = s && !s.isCollapsed && body.contains(s.anchorNode) && body.contains(s.focusNode) ? s.toString().replace(/\s+/g, " ").trim() : "";
        sheets.close();
        home.draftTo(p.id, words && words.length <= 300 ? `In ${at}, where it says “${words}”: ` : `In ${at}: `);
    }
    async function look(): Promise<void> {
        const old = shown;
        try { all = await ask.leaves(p.id); } catch { return sheets.close(); }
        if (!el.isConnected) return;
        const f = all.find((x) => x.path === now);
        if (!f && all.length) return go(all[0]!.path);
        if (f && f.at !== old?.at) return go(now, !!old);
        draw();
    }

    draw();
    const dir = `${root}${root.includes("\\") ? "\\" : "/"}${["assistants", p.id, "memory"].join(root.includes("\\") ? "\\" : "/")}`;
    const el = sheets.open(`${p.name}'s memory`, h("div.its-files", h("p.dim", `Kept by Agorable, whatever ${p.name} runs on${p.folder ? `, and whatever happens to ${p.folder}` : ""}. How it's organized is up to ${p.name}.`), h("div.shelf", tree, h("div.sheet-of", head, body))), [
        h("button.btn", { onclick: () => bridge.openFolder("memory", p.id) }, icon("folder", 14), mac ? "Show in Finder" : "Show in Explorer"), h("code.dim", { title: dir }, dir), h("span.grow"), h("button.btn.main", { onclick: sheets.close }, "Done")], { width: 800 });
    // (it may be writing right now)
    const again = (): void => void look(), off = on("person", (id) => { if (id === p.id) if (people.has(id)) again(); else sheets.close(); });
    addEventListener("focus", again);
    sheets.whenClosed(() => { off(); removeEventListener("focus", again); });
    paint(el, accentOf(p.species, p.coat));
    if (now) await go(now); else fill(body, h("p.dim", `When ${p.name} learns something that it will need another day, it writes it down here.`));
    tree.querySelector<HTMLElement>(".on")?.focus({ preventScroll: true });
}
