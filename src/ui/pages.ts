// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where something begins: the very first assistant; somebody who's asleep; and everybody there is.

import { ahead, button, fill, h, icon, list, menu, near, paint, plain, when } from "./dom.ts";
import { composer, drops } from "./composer.ts";
import * as home from "./home.ts";
import type { Page } from "./home.ts";
import { WHAT, ideas, ideaTile } from "./ideas.ts";
import { accentOf, standing, tile } from "./look.ts";
import * as sheets from "./sheets.ts";
import { ask, awake, bridge, harnesses, lines, on, people } from "./state.ts";
import type { Person } from "./state.ts";
import { nextDue } from "../shared/times.ts";

const EGG = { species: "egg", coat: "cream" };

/** Nobody's there yet. And there may be nothing for them to run on either: that comes first. */
export function beginning(): Page {
    const inside = h("div.begin-in"), el = h("div.begin.welcome", inside);
    paint(el, accentOf(EGG.species, EGG.coat));
    const refresh = (): void => {
        const nest = h("div.nest", standing(EGG, "idle", 4));
        if (harnesses.some((x) => x.version !== null)) return fill(inside, nest, h("h2", "Your first assistant"), h("p.dim.lead", WHAT),
            h("div.ideas", ideas().slice(0, 6).map((x) => ideaTile(x, (i) => sheets.agent(null, i)))), h("div.other-ways", h("button.inline.something", { onclick: () => sheets.agent() }, "Something else"), h("button.inline.brings", { onclick: sheets.brings }, "One that you have already")));
        const again = h("button.btn.main", { onclick: () => { again.textContent = "Looking…"; void ask.look(); } }, "Look again");
        fill(inside, nest, h("h2", "Something to run on"), h("p.dim.lead", "Agorable is free. Assistants run on a program of yours, with your own plan, and none was found on this computer."),
            harnesses.map((x) => h("p.lead", h("b", x.program), " ", h("a", { href: x.site, target: "_blank" }, "Where to get it"))), h("p.dim.lead", "Install it, sign in once in a terminal, and come back."), again);
    };
    refresh();
    return { el, refresh };
}

/** It wakes up when it's written to, and begins with its memory. */
export function asleep(p: Person, { read }: { read: () => void }): Page {
    // (or a letter, when so many came since that nothing else is at hand)
    const id = p.id, last = home.lastSaid(id) ?? lines.get(id)?.findLast((l) => l.letter) ?? null, name = h("h2"), job = h("p.job"), own = h("p.dim"), nest = h("div.nest.sleeps");
    const box = composer({ id, placeholder: "", send: (text, files) => { ask.write(id, text, files); read(); } });
    const times = last ? h("section.times", h("h3", "Last time"), h("button", { title: "Read what was said", onclick: read }, h("span", `${last.letter ? `${last.letter}: ` : last.from === "you" ? "You: " : ""}${plain(last.text)}`), h("time", when(last.at)))) : null;
    const mail = h("p.dim.mail");
    const el = h("div.begin.asleep", h("div.begin-in", nest, name, job, box.el, mail, times, own));
    // (what others wrote to it since it went to sleep)
    const letters = (): void => {
        const all = lines.get(id) ?? [], since = all.slice(all.findLastIndex((l) => l.turn) + 1).flatMap((l) => l.letter ?? []);
        fill(mail, since.length ? [icon("letter", 14), " ", h("button.inline", { onclick: read }, `${since.length > 1 ? `${since.length} messages` : "A message"} from ${list([...new Set(since)])}`), ": it'll read that when it wakes up."] : null);
    };
    const refresh = (): void => {
        const now = people.get(id);
        if (!now) return;
        paint(el, accentOf(now.species, now.coat));
        fill(nest, standing(now, "asleep", 4));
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
        fill(groups, group("Awake", all.filter(awake)), group("Asleep", all.filter((p) => !awake(p))), all.length ? null : h("p.dim", q ? "Nobody like that." : "Nobody yet."));
    }
    function one(p: Person): HTMLElement {
        const said = touched(p), more = (e: MouseEvent): void => menu(home.personMenu(p), e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : near(e, { right: true }));
        const el = h("div.person", { role: "button", tabindex: "0", onclick: () => home.show(p.id), oncontextmenu: (e: MouseEvent) => { e.preventDefault(); more(e); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && e.target === el) home.show(p.id); } },
            tile(p, 46, p.live.status), h("span", h("b", p.name), h("span", p.job), h("small", [p.folder, awake(p) ? p.live.line : said ? when(said) : null].filter(Boolean).join(" · "))), button(p.pinned ? "Unpin" : "Pin", "pin", () => ask.change(p.id, { pinned: !p.pinned }), `pin${p.pinned ? " on" : ""}`));
        paint(el, accentOf(p.species, p.coat));
        return el;
    }
    draw();
    return { el, refresh: draw, dispose: on("person", draw), focus: () => search.focus({ preventScroll: true }) };
}
