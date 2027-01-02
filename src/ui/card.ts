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
import { effortChip, modelChip, permissionsChip } from "./chips.ts";
import { infoOf, programOf } from "./runs.ts";
import { ailing, serversSheet } from "./servers.ts";
import * as sheets from "./sheets.ts";
import { ask, awake, failed, on, people, rooms, servers, settings, sources } from "./state.ts";
import type { Person } from "./state.ts";
import { picks } from "./switching.ts";
import { which } from "../shared/times.ts";
import { lentOf } from "../shared/types.ts";
import type { Brought, McpThere } from "../shared/types.ts";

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
    /** The servers that come with its folder. */
    private there: McpThere[] = [];
    /** What there is in that folder, and the user hasn't said yet whether they want it: see foundFor. */
    private found: Pick<Brought, "known" | "renames"> = { known: [], renames: null };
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

    private async remember(): Promise<void> { [this.memory, this.there, this.found] = await Promise.all([ask.memory(this.id), this.comes(), ask.foundFor(this.id)]); this.refresh(); }
    private comes(): Promise<McpThere[]> { const { folder } = people.get(this.id) ?? {}; return folder ? ask.serversThere(folder).catch(() => []) : Promise.resolve([]); }
    // Only when something on it has changed, and not while somebody's writing in it.
    private refresh(): void {
        const p = people.get(this.id);
        if (!p) return;
        this.body.is(p.live.status);
        const is = JSON.stringify([{ ...p, live: [p.live.status, p.live.model, p.live.effort, p.live.permissions] }, settings.permissions, sources, infoOf(p.harness) ?? null, this.memory, this.there, this.found, servers.map((s) => [s.id, s.name, ailing(s)]), [...rooms.values()], people.size, document.documentElement.dataset.look]), at = document.activeElement;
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
        const vars = Object.keys(p.env).length, own = [p.options ? "Options" : "", vars ? `${vars} ${vars > 1 ? "variables" : "variable"}` : ""].filter(Boolean);
        const { files, at } = this.memory, others = [...people.values()].filter((x) => x.id !== p.id), set = (patch: Partial<Person>): void => ask.change(p.id, patch);
        const seg = h("div.seg", { role: "radiogroup", "aria-label": "Awake", onkeydown: arrows }, ([[false, "When needed"], [true, "Always"]] as const).map(([v, name]) => h("button", { role: "radio", "aria-checked": String(p.always === v), tabindex: p.always === v ? "0" : "-1", class: p.always === v ? "on" : "", onclick: () => { set({ always: v }); if (v && !awake(p)) ask.wake(p.id); } }, name)));
        paint(this.el, accentOf(p.species, p.coat));
        this.el.ariaLabel = p.name;
        const pic = h("div.card-pic");
        this.body.dress(p);
        this.body.is(p.live.status);
        this.body.stand(pic, "50%", "calc(100% - 13px)", this.body.fits(126, 3));
        fill(this.top,
            h("header", pic, button("Close", "close", () => this.close())),
            h("div.card-body",
                h("div.card-name", h("b", p.name), button("Edit", "pencil", () => sheets.agent(p))),
                this.area(p, "job", "Role", { maxlength: "60", class: "card-job", placeholder: "Role" }),
                h("section", h("h3", "Instructions"), this.area(p, "role", "Instructions", { placeholder: "None" })),
                h("section", h("h3", "Personality"), this.area(p, "personality", "Personality", { placeholder: "None" })),
                p.ownMemory ? [h("section.card-line", h("h3", "Memory"), this.keeper(p)), this.comesAlong(p)] :
                h("section", h("h3", "Memory"), h("button.its-memory", { onclick: () => void memory.inside(p) }, icon("folder", 16), h("span", h("b", files ? `${files} ${files > 1 ? "files" : "file"}` : "Empty"), files ? h("small", when(at)) : null), icon("right", 12)), this.comesAlong(p), p.folder ? this.keeper(p) : null)));
        const runs = picks(p.id), how = { live: p.live, follows: true };
        fill(this.rest,
            h("section.card-line", h("h3", "Model"), h("div.chips", modelChip(p, runs, how), effortChip(p, runs, how))),
            h("section.card-line", h("h3", "Permissions"), permissionsChip(p, runs, how)),
            h("section", h("h3", "Awake"), seg,
                p.always || p.first ? [h("h4", "On start"), this.area(p, "first", "On start", { placeholder: "Nothing" })] : null),
            h("section.times-set", h("h3", "Schedule"), p.times.length ? h("div.time-rows", [...p.times].sort((a, b) => a.at.localeCompare(b.at)).map((t) => h("button.time-row", { onclick: () => sheets.atTime(p, t) }, h("b", hour(t.at)), h("span", h("span.time-what", t.what), h("small", capital(which(t))))))) : null,
                h("div.chips", h("button.chip.add-time", { onclick: () => sheets.atTime(p) }, icon("plus", 12), "Add…"))),
            others.length ? this.wakes(p, others) : null,
            rooms.size ? h("section", h("h3", "Rooms"), h("div.chips", [...rooms.values()].map((r) => { const in_ = r.members.includes(p.id); return h("button.chip", { class: in_ ? "on" : "", "aria-pressed": String(in_), onclick: () => (in_ ? ask.leave : ask.join)(r.id, p.id) }, r.name); }))) : null,
            this.has(p, set),
            h("section.card-line", h("h3", "Folder"), sheets.folderChip(p.folder, (folder) => { set({ folder }); setTimeout(() => void this.remember(), 300); }, 22)),
            this.found.renames ? h("div.prov-offer", h("span", `Rename ${this.found.renames} to AGENTS.md? Other programs read that too.`), h("button.btn.small.quiet", { onclick: () => this.says(ask.rename(p.id, false)) }, "No"), h("button.btn.small", { onclick: () => this.says(ask.rename(p.id, true)) }, "Rename")) : null,
            h("section.card-line", h("h3", "After a restart"), h("button.chip.resumes", { onclick: (e: MouseEvent) => menu([
                { label: "Goes on", check: p.resumes, act: () => set({ resumes: true }) }, { label: "Begins again", check: !p.resumes, act: () => set({ resumes: false }) }], near(e, { up: true, right: true })) }, p.resumes ? "Goes on" : "Begins again", icon("down", 12))),
            h("section.card-line", h("h3", "In the list"), h("button.chip", { "aria-pressed": String(p.pinned), onclick: () => set({ pinned: !p.pinned }) }, icon("pin", 14), p.pinned ? "Always" : "When awake")),
            h("section.card-line", h("h3", "Launch options"), h("button.chip.started", { onclick: () => sheets.startedWith(p) }, own.length ? own.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(", ") : "None")));
    }
    private says(done: Promise<unknown>): void { void done.catch(failed).then(() => this.remember()); }
    /** What programs know about its folder, until the user has said whether it should know that too. */
    private comesAlong(p: Person): HTMLElement | null {
        const { known } = this.found;
        return !known.length ? null : memory.offer(known, () => memory.imports(known, { into: p, folder: p.folder, takes: known.map((n) => n.dir), then: async (from) => { await ask.bringNotes(p.id, from.map((n) => n.dir)); sheets.close(); void this.remember(); } }), () => this.says(ask.bringNotes(p.id, [])));
    }
    /** The servers of the library, on or off, and those that come with its folder. */
    private has(p: Person, set: (patch: Partial<Person>) => void): HTMLElement {
        const brings = infoOf(p.harness)?.brings;
        return h("section.its-servers", h("h3", "MCP servers"), h("div.chips", servers.map((s) => {
            const is = p.servers.includes(s.id), ails = ailing(s);
            return h("button.chip", { class: [is ? "on" : "", ails ? "ails" : ""].join(" "), title: ails ?? (s.at || s.runs), "aria-pressed": String(is), onclick: () => set({ servers: is ? p.servers.filter((x) => x !== s.id) : [...p.servers, s.id] }) }, ails ? icon("warn", 12) : null, s.name);
        }), brings && !lentOf(p.model) ? h("button.chip", { class: p.connectors ? "on" : "", title: `What you've connected there. Only on ${programOf(p.harness)}`, "aria-pressed": String(p.connectors), onclick: () => set({ connectors: !p.connectors }) }, `${brings} connectors`) : null,
            h("button.chip", { onclick: () => serversSheet(sheets.close, p.id) }, icon("plus", 12), "Add…")),
            this.there.length ? h("span.chip.still", { title: `Comes with the folder:\n${this.there.map((x) => `${x.name}: ${x.at || x.runs}`).join("\n")}` }, icon("folder", 14), h("span", this.there.map((x) => x.name).join(", "))) : null);
    }
    private keeper(p: Person): HTMLElement {
        return h("button.chip.keeper", { onclick: (e: MouseEvent) => menu([
            { label: "Agorable's", check: !p.ownMemory, act: () => ask.change(p.id, { ownMemory: false }) },
            { label: "Its own", check: p.ownMemory, act: () => ask.change(p.id, { ownMemory: true }) }], near(e)) }, p.ownMemory ? "Its own" : "Agorable's", icon("down", 12));
    }
    // Whom it may wake up without asking.
    private wakes(p: Person, others: Person[]): HTMLElement {
        const any = p.wakes === "anybody", chosen = p.wakes === "anybody" ? [] : p.wakes.flatMap((id) => people.get(id) ?? []), left = others.filter((x) => !chosen.includes(x)), allow = (wakes: Person["wakes"]): void => ask.change(p.id, { wakes });
        const out = (pic: Node, name: string, wakes: Person["wakes"]): HTMLElement => h("button.chip.who-chip", { title: "Remove", onclick: () => allow(wakes) }, pic, name, icon("close", 11));
        return h("section.wakes", h("h3", "Can wake"), h("div.chips", any ? out(icon("everyone", 14), "Anybody", []) : null, chosen.map((x) => out(face(x, 18), x.name, chosen.filter((c) => c !== x).map((c) => c.id))),
            any || !left.length ? null : h("button.chip", { "aria-label": "Add", onclick: (e: MouseEvent) => menu([{ label: "Anybody", icon: "everyone", act: () => allow("anybody") }, "-", ...left.map((x) => ({ label: x.name, face: face(x, 20), act: () => allow([...chosen.map((c) => c.id), x.id]) }))], near(e, { up: true })) }, icon("plus", 12), "Add…")));
    }
}
