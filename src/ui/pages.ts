// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where something begins: a box for something new; somebody's own page; and everybody there is.

import { Body, caretOf } from "./bodies.ts";
import type { Doing, Who } from "./bodies.ts";
import { ahead, button, fill, h, icon, list, menu, near, paint, redraws, when } from "./dom.ts";
import { earlier } from "./chapters.ts";
import { lifts } from "./drag.ts";
import { composer, draft, drops } from "./composer.ts";
import type { Box } from "./composer.ts";
import * as home from "./home.ts";
import type { Page } from "./home.ts";
import { ideas, ideaTile } from "./ideas.ts";
import { accentOf, face, tile } from "./look.ts";
import * as sheets from "./sheets.ts";
import { runChips } from "./chips.ts";
import { keepUsual, usual } from "./runs.ts";
import { ask, awake, chats, failed, on, out, people } from "./state.ts";
import type { Person } from "./state.ts";
import { NEW, picks } from "./switching.ts";
import { busy, elsewhere } from "./talk.ts";
import { asksFirst, justAnswered, needs, welcome } from "./welcome.ts";
import { uncoded } from "../shared/md.ts";
import { nextDue } from "../shared/times.ts";
import { chatKey } from "../shared/types.ts";

const EGG = { species: "egg", coat: "cream" };
/** Somebody in the middle of a page, as big as it can be and still be whole. */
function nest(who: Who, doing: Doing): { stage: HTMLElement; body: Body; dress(who: Who): void } {
    const stage = h("div.nest"), body = new Body(who), dress = (now: Who): void => { body.dress(now); body.stand(stage, "50%", "calc(100% - 6px)", body.fits(168)); };
    body.is(doing);
    dress(who);
    return { stage, body, dress };
}
const reads = (body: Body, box: Box): void => { const at = caretOf(box.text); body.look(at.x, at.y); };

/** Asks something, in a chat of its own. */
export function askNew(text: string, files: string[] = [], run = usual(), done: (id: string) => void = (id) => home.show(chatKey(id))): void {
    // (what can't be asked is still there, to be sent another way)
    const back = (): void => { draft("new", text, files); if (home.view() === "new") home.again(); else home.show("new"); };
    if (run) ask.begins(text, files, run).then(done, (err: unknown) => { failed(err); back(); }); else back();
}
/** A box, for something new: what's sent from there makes a chat. And with nobody around yet, what an assistant is, and what one
 *  could be for. */
export function beginning(): Page {
    const run = usual(), runs = h("span.runs-on"), hint = h("div.hint"), under = h("div.under");
    if (!run || asksFirst()) { const first = welcome(nest(EGG, "attentive").stage, home.again); paint(first.el, accentOf(EGG.species, EGG.coat)); return first; }
    const chip = (): void => fill(runs, ...runChips(run, (x) => { Object.assign(run, x); if (!("permissions" in x)) keepUsual(run); chip(); ready(true); }));
    // (what will answer is started with the first letter: it's there by the time the question is)
    let told = 0, all = false;
    const ready = (anew = false): void => { if (box.text.value.trim() && (anew || Date.now() - told > 60_000)) { told = Date.now(); ask.getReady(run); } };
    const send = (text: string, files: string[]): void => {
        const from = box.el.getBoundingClientRect();
        askNew(text, files, run, (id) => { if (home.view() === "new") { home.show(chatKey(id)); comeDown(from); } });
    };
    // Somebody may be there for that already.
    let known: string | null = null, wait: ReturnType<typeof setTimeout> | undefined;
    const suggest = (): void => {
        clearTimeout(wait);
        wait = setTimeout(() => void ask.suits(box.text.value).then((id) => {
            const p = id ? people.get(id) : null;
            if ((p?.id ?? null) === known) return;
            known = p?.id ?? null;
            fill(hint, p ? h("button", { type: "button", onclick: () => { const text = box.text.value.trim(), files = box.tray.take(); box.text.value = ""; box.text.dispatchEvent(new Event("input")); void ask.write(p.id, text, files).then(() => home.talk(p.id, "new")); } }, face(p, 22, p.live.status), h("b", `Ask ${p.name} instead`)) : null);
        }).catch(() => {}), 150);
    };
    const box = composer({ id: "new", placeholder: "Ask anything", chips: [runs], send });
    const { stage, body } = nest(EGG, "attentive");
    box.text.addEventListener("input", () => { ready(); suggest(); reads(body, box); });
    const el = h("div.begin", h("div.begin-in", stage, box.el, hint, under)), first = needs(el, () => run, box.focus);
    box.el.after(first.el);
    if (justAnswered()) ask.getReady(run);
    const refresh = (): void => {
        // (it may have been changed elsewhere since: in the settings, or by an assistant. And the last one may be gone)
        const now = usual();
        if (!now) return home.again();
        Object.assign(run, now, { permissions: run.permissions });
        chip();
        const before = [...chats.values()].sort((a, b) => b.at - a.at);
        if (before.length) return fill(under, h("div.lately", h("h3", "Recent"), before.slice(0, all ? undefined : 5).map((c) => { const el = h("button", { onclick: () => home.show(chatKey(c.id)) }, h("span", { dir: "auto" }, c.title), h("time", when(c.at))); lifts(el, chatKey(c.id), () => ({ species: "egg", coat: c.shell })); return el; }),
            !all && before.length > 5 ? h("button.more-of", { onclick: () => { all = true; refresh(); } }, `${before.length - 5} more`) : null));
        fill(under, people.size ? null : h("section.first-ideas", h("h3", "Assistants"), h("div.ideas", ideas().slice(0, 4).map((x) => ideaTile(x, (i) => sheets.agent(null, i)))),
            h("div.other-ways", h("button.inline.more-ideas", { onclick: () => sheets.ideas() }, "More"), h("button.inline.something", { onclick: () => sheets.agent() }, "Something else"), h("button.inline.brings", { onclick: sheets.brings }, "From a folder…"))));
    };
    paint(el, accentOf(EGG.species, EGG.coat));
    drops(el, box.tray);
    refresh();
    return { el, refresh, focus: box.focus, dispose: first.dispose };
}
/** The box goes down to where it will stay, from where it was typed in. */
function comeDown(from: DOMRect): void {
    const box = document.querySelector<HTMLElement>(".talk .composer"), to = box?.getBoundingClientRect();
    if (to?.width) box!.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.3,1)" });
}

/** Somebody's own page, for whoever's asleep and for a new conversation with those who aren't. What's written there begins one, with
 *  nothing but their memory. The ones they've had before are under it. all: the user wants to see each of those. */
export function whose(p: Person, all = false): Page {
    const id = p.id, name = h("h2"), job = h("p.job"), { stage, body, dress } = nest(p, p.live.status);
    const runs = h("span.runs-on"), box = composer({ id, placeholder: "", chips: [runs], send: (text, files) => void ask.write(id, text, files, true).then(() => home.talk(id)) });
    const before = earlier(id, (c, rename) => (e) => menu([{ label: "Rename…", icon: "pencil", act: rename }, { label: "Delete…", icon: "trash", danger: true, act: () => sheets.dropChapter(id, c) }], e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : near(e, { right: true })), all);
    const under = h("p.dim.mail");
    lifts(body.grab, id, () => people.get(id) ?? p, () => body);
    const el = h("div.begin.somebody", h("div.begin-in", stage, name, job, box.el, under, before.el));
    // One eye open while something's typed, and back to sleep if it isn't sent.
    let back: ReturnType<typeof setTimeout>;
    const is = (): void => { const now = people.get(id); if (now) body.is(box.text.value ? "attentive" : now.live.status); };
    box.text.addEventListener("input", () => {
        clearTimeout(back);
        back = setTimeout(is, 1800);
        if (box.text.value) { is(); reads(body, box); }
    });
    const refresh = (): void => {
        const now = people.get(id);
        if (!now) return;
        const { letters = [] } = now.live;
        el.classList.toggle("asleep", !awake(now));
        is();
        // (what others wrote to it since it went to sleep, and that it reads when it wakes up)
        fill(under, letters.length ? [icon("letter", 14), " ", h("button.inline", { onclick: () => home.between(id) }, `${letters.length > 1 ? `${letters.length} messages` : "A message"} from ${list([...new Set(letters)])}`)] : busy(now) ? elsewhere(now) : null);
        paint(el, accentOf(now.species, now.coat));
        // (there's only one of it: it isn't here while it's out there)
        if (id in out) { body.leave(); fill(stage, h("p.is-away", "On your desktop", h("button.inline", { onclick: () => ask.callBack(id) }, "Back to the window"))); } else { stage.querySelector(".is-away")?.remove(); dress(now); }
        name.textContent = now.name;
        redraws(runs, () => fill(runs, ...runChips(now, picks(id, NEW), { live: now.live, follows: true })));
        box.text.placeholder = box.text.ariaLabel = `Write to ${now.name}`;
        fill(job, now.job, now.folder ? h("span.where", { title: "Folder" }, icon("folder", 13), now.folder) : null,
            now.times.length ? h("span.where.when-next", { title: "Schedule" }, icon("clock", 13), `Wakes up ${ahead(Math.min(...now.times.map((t) => nextDue(t, Date.now()))))}`) : null);
    };
    drops(el, box.tray);
    refresh();
    const off = on("person", (x) => { if (x === id) refresh(); });
    return { el, refresh: () => { refresh(); before.refresh(); }, focus: box.focus, dispose: () => { off(); before.dispose(); clearTimeout(back); } };
}

export function everybody(): Page {
    const groups = h("div.everybody"), search = h("input", { type: "search", placeholder: "Search", "aria-label": "Search", oninput: () => draw() }) as HTMLInputElement;
    const el = h("div.all", h("div.all-top", h("label.search", icon("search", 14), search), h("button.btn", { onclick: () => sheets.ideas() }, icon("plus", 14), "New assistant")), groups);
    const touched = (p: Person): number => home.lastSaid(p.id)?.at ?? 0;
    function draw(): void {
        const q = search.value.trim().toLowerCase(), all = [...people.values()].filter((p) => !q || [p.name, p.job, p.folder ?? ""].join(" ").toLowerCase().includes(q)).sort((a, b) => touched(b) - touched(a));
        const group = (name: string, of: Person[]) => (of.length ? [h("h3", name), h("div.people", of.map(one))] : null);
        redraws(groups, () => fill(groups, group("Awake", all.filter(awake)), group("Asleep", all.filter((p) => !awake(p))), all.length ? null : h("p.dim", q ? "No match" : "None")));
    }
    function one(p: Person): HTMLElement {
        const said = touched(p), more = (e: MouseEvent): void => menu(home.personMenu(p), e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : near(e, { right: true }));
        const el = h("div.person", { role: "button", tabindex: "0", data: { id: p.id }, onclick: () => home.show(p.id), oncontextmenu: (e: MouseEvent) => { e.preventDefault(); more(e); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && e.target === el) home.show(p.id); } },
            tile(p, 46, p.live.status), h("span", h("b", p.name), h("span", p.job), h("small", [p.folder, awake(p) ? uncoded(p.live.line) : said ? when(said) : null].filter(Boolean).join(" · "))), button(p.pinned ? "Unpin" : "Pin", "pin", () => ask.change(p.id, { pinned: !p.pinned }), `pin${p.pinned ? " on" : ""}`));
        paint(el, accentOf(p.species, p.coat));
        lifts(el, p.id, () => people.get(p.id) ?? p);
        return el;
    }
    draw();
    return { el, refresh: draw, dispose: on("person", draw), focus: () => search.focus({ preventScroll: true }) };
}
