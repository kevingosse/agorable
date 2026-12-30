// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Somebody's card: what makes it who it is, to read and to change. Its memory is its own business: the card only says where
// it is.

import { Body } from "./bodies.ts";
import { arrows, button, capital, fill, h, hour, icon, menu, near, paint, redraws, when } from "./dom.ts";
import { lifts } from "./drag.ts";
import { onCard } from "./extensions.ts";
import { accentOf, face } from "./look.ts";
import * as memory from "./memory.ts";
import { infoOf, programOf } from "./runs.ts";
import * as sheets from "./sheets.ts";
import { ask, awake, on, people, rooms, settings, sources } from "./state.ts";
import type { Person } from "./state.ts";
import { which } from "../shared/times.ts";
import { checks, lentOf } from "../shared/types.ts";

export class Card {
    /** Who it is; what extensions have about it; and how it's set. Those of the middle would begin again if they were drawn again. */
    private top = h("div.card-part");
    private theirs: ReturnType<typeof onCard>;
    private rest = h("div.card-body");
    readonly el: HTMLElement;
    readonly id: string;
    private close: () => void;
    private shown = "";
    private off: () => void;
    private memory = { files: 0, at: 0 };
    private body: Body;

    constructor(id: string, close: () => void) {
        this.id = id;
        this.close = close;
        this.body = new Body(people.get(id)!);
        this.theirs = onCard(id);
        this.el = h("aside.card", this.top, this.theirs.el, this.rest);
        lifts(this.body.grab, this.id, () => people.get(this.id) ?? { species: "egg", coat: "cream" }, () => this.body);
        const offs = [on("person cast look", () => this.refresh()), on("extensions", () => this.theirs.refresh())];
        this.off = () => offs.forEach((f) => f());
        this.draw();
        void this.remember();
    }
    dispose(): void { this.off(); this.theirs.dispose(); this.el.remove(); }

    private async remember(): Promise<void> { this.memory = await ask.memory(this.id); this.refresh(); }
    // Only when something on it has changed, and not while somebody's writing in it.
    private refresh(): void {
        const p = people.get(this.id);
        if (!p) return;
        this.body.is(p.live.status);
        const is = JSON.stringify([{ ...p, live: [p.live.status, p.live.permissions] }, settings.permissions, sources, infoOf(p.harness) ?? null, this.memory, [...rooms.values()], people.size, document.documentElement.dataset.look]), at = document.activeElement;
        if (is === this.shown || (at instanceof HTMLTextAreaElement && this.el.contains(at))) return;
        if (JSON.stringify(p.live.status) !== this.status) { this.status = JSON.stringify(p.live.status); void this.remember(); }
        this.shown = is;
        const y = this.el.scrollTop;
        redraws(this.el, () => this.draw());
        this.el.scrollTop = y;
    }
    private status = "";

    private area(p: Person, key: "job" | "role" | "personality" | "first", label: string, more: Record<string, unknown> = {}): HTMLElement {
        const box = h("textarea", { rows: "1", spellcheck: "false", "aria-label": label, ...more }) as HTMLTextAreaElement, fit = (): void => { box.style.height = "auto"; box.style.height = `${box.scrollHeight}px`; };
        box.value = p[key];
        box.addEventListener("input", fit);
        box.addEventListener("change", () => ask.change(this.id, { [key]: box.value.trim() }));
        box.addEventListener("blur", () => setTimeout(() => this.refresh()));
        requestAnimationFrame(fit);
        return box;
    }
    private draw(): void {
        const p = people.get(this.id);
        if (!p) return;
        const vars = Object.keys(p.env).length, own = [p.config ? "Another config folder" : "", p.options ? "Its own options" : "", vars ? `${vars} ${vars > 1 ? "variables" : "variable"}` : ""].filter(Boolean);
        const { files, at } = this.memory, others = [...people.values()].filter((x) => x.id !== p.id), set = (patch: Partial<Person>): void => ask.change(p.id, patch);
        const seg = h("div.seg", { role: "radiogroup", "aria-label": "Awake", onkeydown: arrows }, ([[false, "When needed"], [true, "All the time"]] as const).map(([v, name]) => h("button", { role: "radio", "aria-checked": String(p.always === v), tabindex: p.always === v ? "0" : "-1", class: p.always === v ? "on" : "", onclick: () => { set({ always: v }); if (v && !awake(p)) ask.wake(p.id); } }, name)));
        paint(this.el, accentOf(p.species, p.coat));
        this.el.ariaLabel = p.name;
        const pic = h("div.card-pic");
        this.body.dress(p);
        this.body.is(p.live.status);
        this.body.stand(pic, "50%", "calc(100% - 13px)", this.body.fits(126, 3));
        fill(this.top,
            h("header", pic, button("Close", "close", () => this.close())),
            h("div.card-body",
                h("div.card-name", h("b", p.name), button("Another name, or another body", "pencil", () => sheets.agent(p))),
                this.area(p, "job", "Its job, in a few words", { maxlength: "60", class: "card-job", placeholder: "Its job, in a few words" }),
                h("section", h("h3", "Role"), this.area(p, "role", "Role", { placeholder: "What it does, and what it never does" })),
                h("section", h("h3", "Personality"), this.area(p, "personality", "Personality", { placeholder: "However it likes" })),
                p.ownMemory ? h("section", h("h3", "Memory"), h("p.dim", "It remembers in its own way, as it did before it came here."), this.keeper(p)) :
                h("section", h("h3", "Memory"), h("button.its-memory", { title: "Look inside", onclick: () => void memory.inside(p) }, icon("folder", 16), h("span", h("b", files ? `${files} ${files > 1 ? "files" : "file"}` : "Nothing yet"), files ? h("small", `Last written ${when(at)}`) : null), icon("right", 12)), p.folder ? this.keeper(p) : null)));
        const asks = checks(p.permissions ?? settings.permissions, p.model, infoOf(p.harness));
        fill(this.rest,
            h("section", h("h3", "Awake"), seg, h("p.dim", p.always ? "It starts with Agorable, and follows what goes on." : "It costs nothing the rest of the time, and hears nothing. When it's done, it goes back to sleep by itself."),
                p.always || p.first ? [h("h4", "When it starts by itself"), this.area(p, "first", "What it has to do when it starts by itself", { placeholder: "Nothing: it waits until somebody writes to it" })] : null),
            h("section.times-set", h("h3", "At set times"), p.times.length ? h("div.time-rows", [...p.times].sort((a, b) => a.at.localeCompare(b.at)).map((t) => h("button.time-row", { title: "Change it", onclick: () => sheets.atTime(p, t) }, h("b", hour(t.at)), h("span", h("span.time-what", t.what), h("small", capital(which(t))))))) : null,
                h("div.chips", h("button.chip.add-time", { onclick: () => sheets.atTime(p) }, icon("plus", 12), p.times.length ? "Another time" : "Something to do")),
                p.times.length ? null : h("p.dim", "Every morning, or on some days. It wakes up for that if it's asleep.")),
            others.length ? this.wakes(p, others) : null,
            rooms.size ? h("section", h("h3", "Rooms"), h("div.chips", [...rooms.values()].map((r) => { const in_ = r.members.includes(p.id); return h("button.chip", { class: in_ ? "on" : "", "aria-pressed": String(in_), onclick: () => (in_ ? ask.leave : ask.join)(r.id, p.id) }, r.name); }))) : null,
            h("section.card-line", h("h3", "Permissions"), sheets.permissionsChip(p.permissions, (permissions) => set({ permissions }), settings.permissions, p.model, p.harness)),
            p.live.permissions && p.live.permissions !== asks ? h("p.dim.for-now", `Until it goes to sleep, it runs with “${sheets.PERMISSIONS[p.live.permissions].name}”.`)
                : asks !== (p.permissions ?? settings.permissions) ? h("p.dim.for-now", `It can't decide by itself ${lentOf(p.model) ? "with this model" : `on ${programOf(p.harness)}`}: nobody could check what looks risky.`) : null,
            h("section.card-line", h("h3", "Works on"), sheets.folderChip(p.folder, (folder) => set({ folder }), 22)),
            h("section.card-line", h("h3", "Runs on"), sheets.modelChip(p, (x) => set(x))),
            h("section.card-line", h("h3", "After a restart"), h("button.chip.resumes", { title: "When Agorable is closed while it's awake, and opened again", onclick: (e: MouseEvent) => menu([
                { label: "Goes on where it was", note: "With all that was said since it woke up", check: p.resumes, act: () => set({ resumes: true }) }, { label: "Begins again", note: "From its memory only", check: !p.resumes, act: () => set({ resumes: false }) }], near(e, { up: true, right: true })) }, p.resumes ? "Goes on where it was" : "Begins again", icon("down", 12))),
            h("section.card-line", h("h3", "In the list"), h("button.chip", { "aria-pressed": String(p.pinned), onclick: () => set({ pinned: !p.pinned }) }, icon("pin", 14), p.pinned ? "Always" : "While it's awake")),
            h("section.card-line", h("h3", "Started with"), h("button.chip.started", { title: "Options and environment of its own", onclick: () => sheets.startedWith(p) }, own.length ? own.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(", ") : "Nothing special")),
            awake(p) ? h("p.dim", "A new role, folder or model counts from the next time it wakes up.") : null);
    }
    private keeper(p: Person): HTMLElement {
        return h("button.chip.keeper", { onclick: (e: MouseEvent) => menu([
            { label: "Agorable keeps it", note: "In a folder of its own, whatever it runs on", check: !p.ownMemory, act: () => ask.change(p.id, { ownMemory: false }) },
            { label: "Its own way", note: "For one that had a memory before, and instructions for it", check: p.ownMemory, act: () => ask.change(p.id, { ownMemory: true }) }], near(e)) }, p.ownMemory ? "Its own way" : "Agorable keeps it", icon("down", 12));
    }
    // Whom it may wake up without asking.
    private wakes(p: Person, others: Person[]): HTMLElement {
        const any = p.wakes === "anybody", chosen = p.wakes === "anybody" ? [] : p.wakes.flatMap((id) => people.get(id) ?? []), left = others.filter((x) => !chosen.includes(x)), allow = (wakes: Person["wakes"]): void => ask.change(p.id, { wakes });
        const out = (pic: Node, name: string, wakes: Person["wakes"]): HTMLElement => h("button.chip.who-chip", { title: `${name}: take it off the list`, onclick: () => allow(wakes) }, pic, name, icon("close", 11));
        return h("section.wakes", h("h3", "Can wake up"), h("div.chips", any ? out(icon("everyone", 14), "Anybody", []) : null, chosen.map((x) => out(face(x, 18), x.name, chosen.filter((c) => c !== x).map((c) => c.id))),
            any || !left.length ? null : h("button.chip", { "aria-label": "Add somebody", onclick: (e: MouseEvent) => menu([{ label: "Anybody", note: "Those to come too", icon: "everyone", act: () => allow("anybody") }, "-", ...left.map((x) => ({ label: x.name, note: x.job, face: face(x, 20), act: () => allow([...chosen.map((c) => c.id), x.id]) }))], near(e, { up: true })) }, icon("plus", 12), chosen.length ? "Add" : "Add somebody")),
            h("p.dim", any ? "Whenever it needs them, without asking you." : chosen.length ? "Whenever it needs them. For anybody else, it asks you first." : "It asks you first, each time."));
    }
}
