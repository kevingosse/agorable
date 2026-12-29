// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where something begins: a box for something new; somebody who's asleep; and everybody there is.

import { Body, caretOf } from "./bodies.ts";
import type { Doing, Who } from "./bodies.ts";
import { ahead, button, fill, h, icon, list, menu, near, paint, plain, redraws, when } from "./dom.ts";
import { lifts } from "./drag.ts";
import { composer, draft, drops } from "./composer.ts";
import type { Box } from "./composer.ts";
import * as home from "./home.ts";
import type { Page } from "./home.ts";
import { WHAT, ideas, ideaTile } from "./ideas.ts";
import { accentOf, face, tile } from "./look.ts";
import * as sheets from "./sheets.ts";
import { modelChip } from "./sheets.ts";
import { ask, awake, bridge, chats, failed, harnesses, lines, on, out, people, settings } from "./state.ts";
import type { Person } from "./state.ts";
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

/** Nothing's there to run on. */
function nothing(): Page {
    const again = h("button.btn.main", { onclick: () => { again.textContent = "Looking…"; void ask.look(); } }, "Look again");
    const el = h("div.begin.welcome", h("div.begin-in", nest(EGG, "attentive").stage, h("h2", "Something to run on"), h("p.dim.lead", "Agorable is free. It runs on a program of yours, with your own plan, and none was found on this computer."),
        harnesses.map((x) => h("p.lead", h("b", x.program), " ", h("a", { href: x.site, target: "_blank" }, "Where to get it"))), h("p.dim.lead", "Install it, and come back."), again));
    paint(el, accentOf(EGG.species, EGG.coat));
    return { el };
}
/** What a chat runs on when nobody says. Null: nothing's there to run on. */
function usual(): { harness: string; model: string } | null {
    const there = harnesses.filter((x) => x.version !== null), mine = there.find((x) => x.id === settings.chatsOn);
    return there.length ? { harness: (mine ?? there[0]!).id, model: mine || !settings.chatsOn ? settings.chatsModel : "default" } : null;
}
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
    if (!run) return nothing();
    const chip = (): void => fill(runs, modelChip(run, (x) => { Object.assign(run, x); ask.set({ chatsOn: x.harness, chatsModel: x.model }); chip(); ready(true); }));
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
            fill(hint, p ? h("button", { type: "button", onclick: () => { const text = box.text.value.trim(), files = box.tray.take(); box.text.value = ""; box.text.dispatchEvent(new Event("input")); ask.write(p.id, text, files); home.show(p.id); } }, face(p, 22, p.live.status), h("span", `That sounds like one for ${p.name}`), h("b", `Ask ${p.name}`)) : null);
        }).catch(() => {}), 150);
    };
    const box = composer({ id: "new", placeholder: "Ask anything", chips: [runs], send });
    const { stage, body } = nest(EGG, "attentive");
    box.text.addEventListener("input", () => { ready(); suggest(); reads(body, box); });
    const el = h("div.begin", h("div.begin-in", stage, h("h2", "What do you need?"), box.el, hint, under));
    const refresh = (): void => {
        const before = [...chats.values()].sort((a, b) => b.at - a.at);
        if (before.length) return fill(under, h("div.lately", h("h3", "Lately"), before.slice(0, all ? undefined : 5).map((c) => { const el = h("button", { onclick: () => home.show(chatKey(c.id)) }, h("span", c.title), h("time", when(c.at))); lifts(el, chatKey(c.id), () => ({ species: "egg", coat: c.shell })); return el; }),
            !all && before.length > 5 ? h("button.more-of", { onclick: () => { all = true; refresh(); } }, `${before.length - 5} more`) : null));
        fill(under, people.size ? null : h("section.first-ideas", h("h3", "Or have an assistant"), h("p.dim", WHAT), h("div.ideas", ideas().slice(0, 4).map((x) => ideaTile(x, (i) => sheets.agent(null, i)))),
            h("div.other-ways", h("button.inline.more-ideas", { onclick: () => sheets.ideas() }, "More ideas"), h("button.inline.something", { onclick: () => sheets.agent() }, "Something else"), h("button.inline.brings", { onclick: sheets.brings }, "One that you have already"))));
    };
    paint(el, accentOf(EGG.species, EGG.coat));
    drops(el, box.tray);
    chip();
    refresh();
    return { el, refresh, focus: box.focus };
}
/** The box goes down to where it will stay, from where it was typed in. */
function comeDown(from: DOMRect): void {
    const box = document.querySelector<HTMLElement>(".talk .composer"), to = box?.getBoundingClientRect();
    if (to?.width) box!.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.3,1)" });
}

/** It wakes up when it's written to, and begins with its memory. */
export function asleep(p: Person, { read }: { read: () => void }): Page {
    // (or a letter, when so many came since that nothing else is at hand)
    const id = p.id, last = home.lastSaid(id) ?? lines.get(id)?.findLast((l) => l.letter) ?? null, name = h("h2"), job = h("p.job"), own = h("p.dim"), { stage, body, dress } = nest(p, "asleep");
    const box = composer({ id, placeholder: "", send: (text, files) => { ask.write(id, text, files); read(); } });
    const times = last ? h("section.times", h("h3", "Last time"), h("button", { title: "Read what was said", onclick: read }, h("span", `${last.letter ? `${last.letter}: ` : last.from === "you" ? "You: " : ""}${plain(last.text)}`), h("time", when(last.at)))) : null;
    const mail = h("p.dim.mail");
    lifts(body.grab, id, () => people.get(id) ?? p, () => body);
    const el = h("div.begin.asleep", h("div.begin-in", stage, name, job, box.el, mail, times, own));
    // One eye open while something's typed, and back to sleep if it isn't sent.
    let back: ReturnType<typeof setTimeout>;
    box.text.addEventListener("input", () => {
        clearTimeout(back);
        back = setTimeout(() => { if (!box.text.value) body.is("asleep"); }, 1800);
        if (box.text.value) { body.is("attentive"); reads(body, box); }
    });
    // (what others wrote to it since it went to sleep)
    const letters = (): void => {
        const all = lines.get(id) ?? [], since = all.slice(all.findLastIndex((l) => l.turn) + 1).flatMap((l) => l.letter ?? []);
        fill(mail, since.length ? [icon("letter", 14), " ", h("button.inline", { onclick: read }, `${since.length > 1 ? `${since.length} messages` : "A message"} from ${list([...new Set(since)])}`), ": it'll read that when it wakes up."] : null);
    };
    const refresh = (): void => {
        const now = people.get(id);
        if (!now) return;
        paint(el, accentOf(now.species, now.coat));
        // (there's only one of it: it isn't here while it's out there)
        if (id in out) { body.leave(); fill(stage, h("p.is-away", "On your desktop", h("button.inline", { onclick: () => ask.callBack(id) }, "Call it back"))); } else { stage.querySelector(".is-away")?.remove(); dress(now); }
        name.textContent = now.name;
        box.text.placeholder = box.text.ariaLabel = `Write to ${now.name}, and it wakes up`;
        fill(job, now.job, now.folder ? h("span.where", { title: "What it works on" }, icon("folder", 13), now.folder) : null,
            now.times.length ? h("span.where.when-next", { title: "What it does at set times is on its card" }, icon("clock", 13), `Wakes up ${ahead(Math.min(...now.times.map((t) => nextDue(t, Date.now()))))}`) : null);
    };
    drops(el, box.tray);
    refresh();
    letters();
    void ask.memory(id).then((m) => { if (m.files) fill(own, "It starts from ", h("button.inline", { onclick: () => bridge.openFolder("memory", id) }, "its memory"), "."); });
    return { el, refresh, focus: box.focus, dispose: on("line", (where) => { if (where === id) letters(); }) };
}

export function everybody(): Page {
    const groups = h("div.everybody"), search = h("input", { type: "search", placeholder: "A name, a job, a folder", "aria-label": "Search", oninput: () => draw() }) as HTMLInputElement;
    const el = h("div.all", h("div.all-top", h("label.search", icon("search", 14), search), h("button.btn", { onclick: () => sheets.ideas() }, icon("plus", 14), "New assistant")), groups);
    const touched = (p: Person): number => home.lastSaid(p.id)?.at ?? 0;
    function draw(): void {
        const q = search.value.trim().toLowerCase(), all = [...people.values()].filter((p) => !q || [p.name, p.job, p.folder ?? ""].join(" ").toLowerCase().includes(q)).sort((a, b) => touched(b) - touched(a));
        const group = (name: string, of: Person[]) => (of.length ? [h("h3", name), h("div.people", of.map(one))] : null);
        redraws(groups, () => fill(groups, group("Awake", all.filter(awake)), group("Asleep", all.filter((p) => !awake(p))), all.length ? null : h("p.dim", q ? "Nobody like that." : "Nobody yet.")));
    }
    function one(p: Person): HTMLElement {
        const said = touched(p), more = (e: MouseEvent): void => menu(home.personMenu(p), e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : near(e, { right: true }));
        const el = h("div.person", { role: "button", tabindex: "0", data: { id: p.id }, onclick: () => home.show(p.id), oncontextmenu: (e: MouseEvent) => { e.preventDefault(); more(e); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && e.target === el) home.show(p.id); } },
            tile(p, 46, p.live.status), h("span", h("b", p.name), h("span", p.job), h("small", [p.folder, awake(p) ? p.live.line : said ? when(said) : null].filter(Boolean).join(" · "))), button(p.pinned ? "Unpin" : "Pin", "pin", () => ask.change(p.id, { pinned: !p.pinned }), `pin${p.pinned ? " on" : ""}`));
        paint(el, accentOf(p.species, p.coat));
        lifts(el, p.id, () => people.get(p.id) ?? p);
        return el;
    }
    draw();
    return { el, refresh: draw, dispose: on("person", draw), focus: () => search.focus({ preventScroll: true }) };
}
