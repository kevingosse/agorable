// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The few forms: somebody new, or another name and body; a room and its settings; and letting somebody go.

import { ahead, arrows, fill, h, icon, list, menu, paint, redraws, under } from "./dom.ts";
import type { Items } from "./dom.ts";
import { runChips } from "./chips.ts";
import * as easel from "./easel.ts";
import * as extensions from "./extensions.ts";
import { around } from "./frames.ts";
import * as home from "./home.ts";
import { close as closePicture } from "./large.ts";
import { imports, offer } from "./memory.ts";
import { TONES, ideas as unused, ideaTile } from "./ideas.ts";
import type { Idea } from "./ideas.ts";
import { freshColor } from "../shared/looks.ts";
import { accentOf, anyBody, brought as places, choices, know, scenes, standing, still, tile, view } from "./look.ts";
import { canRun, infoOf, programOf, usual, without } from "./runs.ts";
import { undress } from "./slot.ts";
import { ask, awake, bridge, harnesses, mac, on, people, rooms } from "./state.ts";
import type { Person } from "./state.ts";
import type { Assistant, Brought, Chapter, Chat, ExtensionInfo, Notes, RoomInfo, Time } from "../shared/types.ts";
import type { Drawing } from "../shared/scene.ts";
import { howMany } from "../shared/notes.ts";
import { leaves } from "../shared/runs.ts";
import { DAYS, isTime, nextDue } from "../shared/times.ts";
import { chapterKey, lentOf, roomKey } from "../shared/types.ts";

// ---------- a dialog ----------

interface Sheet { wrap: HTMLElement; from: Element | null; off?: () => void }
let sheet: Sheet | null = null;
/** One that was left for another: it comes back after that, as it was. */
let left: { sheet: Sheet; top: number; at: Element | null } | null = null;
/** What's opened next doesn't take its place for good. */
export function leave(): void {
    if (!sheet || left) return;
    left = { sheet, top: sheet.wrap.firstElementChild!.scrollTop, at: document.activeElement };
    sheet.wrap.remove();
    sheet = null;
}
function ends(): void { const was = sheet; sheet = null; was?.off?.(); was?.wrap.remove(); }

/** A page where one goes a step further in the page itself, and back: the settings. name: what one goes back to. */
export interface Stage { name(): string; shows(step: HTMLElement | null): void }
let stage: Stage | null = null, step: { el: HTMLElement; from: Element | null; off?: () => void } | null = null;
const inPage = (): boolean => !!stage && !sheet && !left;
/** That page is there; or none is. */
export function onStage(on: Stage | null): void { stepBack(); stage = on; }
function stepBack(): void {
    if (!step) return;
    const { el, from, off } = step;
    step = null;
    off?.();
    el.remove();
    stage?.shows(null);
    if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
}
/** steps: what's in there belongs to the settings. So it's a step further in them when that's where it's asked for. */
export function open(title: string, body: HTMLElement, buttons: (HTMLElement | null)[], { width = 560, cls = "", steps = false } = {}): HTMLElement {
    closePicture();
    if (steps && inPage()) {
        const from = step ? step.from : document.activeElement;
        step?.off?.();
        step?.el.remove();
        const el = h("section.sheet.step", { class: cls, "aria-label": title }, h("button.step-back", { type: "button", onclick: close }, icon("left", 14), stage!.name()), h("h2", title), body, h("footer.sheet-foot", buttons));
        step = { el, from };
        stage!.shows(el);
        begins(el);
        return el;
    }
    const from = sheet ? sheet.from : document.activeElement;
    ends();
    const el = h("div.sheet", { class: cls, role: "dialog", "aria-modal": "true", "aria-label": title, style: { width: `${width}px` } }, h("h2", title), body, h("footer.sheet-foot", buttons));
    // (a click that just misses it doesn't throw away what was typed)
    let typed = false;
    const wrap = h("div.sheet-wrap", { oninput: () => { typed = true; }, onpointerdown: (e: Event) => { const out = el.querySelector(".cancels"); if (e.target !== wrap) return; if (!typed || !out) return close(); out.classList.remove("here-it-is"); requestAnimationFrame(() => out.classList.add("here-it-is")); } }, el);
    sheet = { wrap, from };
    document.body.append(wrap);
    // (Tab stays in the dialog)
    document.querySelector<HTMLElement>(".window")!.inert = true;
    begins(el);
    return el;
}
function begins(el: HTMLElement): void {
    const first = el.querySelector<HTMLElement>("[data-first]") ?? el.querySelector<HTMLElement>("input");
    first?.focus({ preventScroll: true });
    if (first instanceof HTMLInputElement) first.select();
}
/** Does that once the one that's open is closed. */
export const whenClosed = (fn: () => void): void => { (sheet ?? step)!.off = fn; };
export const isOpen = (): boolean => !!sheet;
const behind = new Set<() => void>();
/** Does that each time that there's none left in front of the page, until what it gives is called. */
export function whenClear(fn: () => void): () => void { behind.add(fn); return () => { behind.delete(fn); }; }
export function close(): void {
    if (!sheet) return stepBack();
    const { from } = sheet;
    ends();
    if (left) {
        const { top, at } = left;
        sheet = left.sheet;
        left = null;
        document.body.append(sheet.wrap);
        const el = sheet.wrap.firstElementChild!;
        el.scrollTop = top;
        (at?.isConnected ? at as HTMLElement : el.querySelector<HTMLElement>("[data-first]"))?.focus({ preventScroll: true });
        return;
    }
    document.querySelector<HTMLElement>(".window")!.inert = false;
    if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    for (const fn of [...behind]) fn();
}
/** What comes now is somewhere else in the window. */
export function closeAll(): void { left?.sheet.off?.(); left = null; if (sheet) close(); stepBack(); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && (sheet || step)) { e.stopPropagation(); close(); } });

export const field = (label: string, ...inside: (HTMLElement | null)[]): HTMLElement => h("div.field", h("span.field-label", label), inside);
/** Where it says why something can't be made like that. It goes away with the next change. */
class Why {
    readonly el = h("p.wrong", { role: "alert" });
    is(err: unknown): void { this.el.textContent = err instanceof Error ? err.message : String(err); this.el.scrollIntoView({ block: "nearest" }); }
    gone(): void { this.el.textContent = ""; }
}
const cancel = (): HTMLElement => h("button.btn.cancels", { onclick: close }, "Cancel");
/** One of a few. */
export function choice<T>(options: [T, string][], value: T, change: (v: T) => void): HTMLElement {
    const all = options.map(([v, name]) => h("button", { type: "button", role: "radio", onclick: () => take(v) }, name));
    const mark = (): void => { const at = options.findIndex(([v]) => v === value); all.forEach((b, i) => { b.classList.toggle("on", i === at); b.setAttribute("aria-checked", String(i === at)); b.tabIndex = i === Math.max(at, 0) ? 0 : -1; }); };
    const take = (v: T): void => { value = v; mark(); change(v); };
    mark();
    return h("div.seg", { role: "radiogroup", onkeydown: arrows }, all);
}

/** On or off. */
export const toggle = (name: string, is: boolean, change: (is: boolean) => void): HTMLElement => h("button.switch", { type: "button", role: "switch", "aria-checked": String(is), "aria-label": name, onclick: () => change(!is) }, h("i"));
export const BIN = mac ? "Trash" : "recycle bin";
/** Something that's gone after that. back: where that was asked for, when it's a sheet too. */
export function sure(title: string, words: string, yes: string, act: () => void, back: () => void = close): void {
    // (over a page, what's behind it stays there. In front of everything there's only one at a time: the next one takes its place)
    const over = inPage() || back === close;
    open(title, h("p", words), [h("button.btn", { onclick: over ? close : back, data: { first: "" } }, "Cancel"), h("button.btn.danger", { onclick: () => { if (over) close(); act(); if (back !== close) back(); } }, yes)], { width: 400 });
}

/** A path that fits on one line: how it begins, and above all how it ends. */
export function inShort(folder: string, long = 46): string {
    const all = folder.split(/(?<=[\\/])/);
    let out = 0;
    while (all.length - out > 2 && folder.length - all.slice(1, 1 + out).join("").length > long) out++;
    return out ? `${all[0]}…${all[0]!.slice(-1)}${all.slice(1 + out).join("")}` : folder;
}
/** The folder it works on, to change with a click. long: how many letters there's room for. */
export function folderChip(folder: string | null, change: (folder: string | null) => void, long?: number): HTMLElement {
    const others = [...new Set([...people.values()].flatMap((p) => p.folder ?? []))].filter((f) => f !== folder).slice(0, 6);
    const items = (): Items => [{ label: "None", icon: "close", act: () => change(null) }, others.length ? "-" : null, ...others.map((f) => ({ label: inShort(f), icon: "folder" as const, act: () => change(f) })), "-",
        { label: "Another folder…", icon: "plus", act: () => { void bridge.pickFolder().then((f) => { if (f) change(f); }); } }];
    return h("button.chip.folder", { type: "button", title: folder ?? "", onclick: (e: MouseEvent) => menu(items(), under(e, 0.6)) }, icon("folder", 14), h("span", folder ? inShort(folder, long) : "None"), icon("down", 12));
}

/** Its own options and environment. For few people. */
export function startedWith(p: Person): void {
    const program = programOf(p.harness, p.harness), wrong = h("p.wrong", { role: "alert" });
    const area = (label: string, value: string, placeholder: string): HTMLTextAreaElement => { const el = h("textarea.code", { rows: "4", spellcheck: "false", "aria-label": label, placeholder, oninput: () => { wrong.textContent = ""; } }) as HTMLTextAreaElement; el.value = value; return el; };
    const options = area("Options", p.options, "--verbose"), env = area("Environment", Object.entries(p.env).map(([k, v]) => `${k}=${v}`).join("\n"), "NAME=value");
    const save = async (): Promise<void> => {
        const all: Record<string, string> = {};
        for (const line of env.value.split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.trim())) {
            const i = line.indexOf("=");
            if (i < 1) { wrong.textContent = `“${line.trim()}” needs an =`; return; }
            all[line.slice(0, i).trim()] = line.slice(i + 1);
        }
        try { await ask.changing(p.id, { options: options.value.replace(/\s*\n\s*/g, " ").trim(), env: all }); close(); } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
    };
    open(`${p.name}: launch options`, h("div", field(program, options), field("Environment", env), wrong), [cancel(), h("button.btn.main", { onclick: () => void save() }, "Save")]);
}

// ---------- somebody new; or another name and body for somebody who's there ----------

/** What one could be for. For most people that's the whole question. */
export function ideas(): void {
    open("New assistant", h("div", h("div.ideas", unused().map((x) => ideaTile(x, (i) => agent(null, i))),
        h("button.idea.own-idea", { type: "button", data: { first: "" }, onclick: () => agent() }, h("span.idea-mark", icon("plus", 18)), h("b", "Something else")), bringTile())), [cancel()], { width: 720 });
}

/** For those who had assistants before Agorable. */
export const brings = (): void => { void bridge.pickFolder().then(async (f) => { if (f) agent(null, null, await ask.movesIn(f)); }); };
const bringTile = (): HTMLElement => h("button.idea.own-idea.brings", { type: "button", onclick: brings }, h("span.idea-mark", icon("folder", 18)), h("b", "From a folder…"));

const NAMES = ["Juniper", "Biscuit", "Olive", "Pip", "Saffron", "Noodle", "Pebble", "Sorrel", "Tofu", "Waffle", "Clementine", "Pixel", "Fig", "Marlow", "Bean", "Clover"];
const any = <T>(from: T[]): T => from[Math.floor(Math.random() * from.length)]!;
export const freshName = (): string => { const left = NAMES.filter((n) => ![...people.values()].some((p) => p.name === n)); return left.length ? any(left) : `${any(NAMES)} ${people.size + 1}`; };
/** How it talks: as its model does by itself, in one of a few ways, or in the user's own words. */
export function toneField(is: () => string, set: (to: string) => void, enter: () => void = () => {}): HTMLElement[] {
    const own = h("input", { type: "text", spellcheck: "false", value: is(), maxlength: "160", "aria-label": "Its personality", placeholder: "Your own words", oninput: () => { set(own.value.trim()); mark(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); enter(); } } }) as HTMLInputElement, tones = h("div.chips");
    const mark = (): void => fill(tones, [{ name: "None", text: "" }, ...Object.values(TONES)].map((x) => h("button.chip", { type: "button", class: x.text === is() ? "on" : "", "aria-pressed": String(x.text === is()), onclick: () => { set(own.value = x.text); mark(); } }, x.name)));
    mark();
    return [tones, own];
}
export function agent(who: Person | null = null, idea: Idea | null = null, brought: Brought | null = null): void {
    const runs = usual() ?? { harness: harnesses[0]!.id, model: "default", effort: null, permissions: null }, program = brought?.harness ?? runs.harness;
    const taken = idea && [...people.values()].some((p) => p.species === idea.body[0] && p.coat === idea.body[1]), look = who ?? (idea && !taken ? { species: idea.body[0], coat: idea.body[1] } : anyBody(program));
    const d = { species: look.species, coat: look.coat, name: who?.name ?? (brought?.name || freshName()), harness: who?.harness ?? program, model: who?.model ?? (!brought?.harness && lentOf(runs.model) ? runs.model : "default"), effort: who?.effort ?? null, permissions: who?.permissions ?? null, job: idea && !idea.project ? idea.job : "", personality: idea ? TONES[idea.tone].text : "", always: !!idea?.always, folder: brought?.folder ?? null as string | null, ownMemory: !!brought };
    const into = new Set<string>(), why = new Why();

    const go = h("button.btn.main", { onclick: () => (who ? save() : void create()) }) as HTMLButtonElement;
    const label = (): void => { why.gone(); go.textContent = who ? "Save" : "Create"; go.disabled = !d.name; go.title = d.name ? "" : "It needs a name"; };
    const text = (key: "name" | "job" | "personality", props: Record<string, unknown>): HTMLInputElement => h("input", { type: "text", spellcheck: "false", value: d[key], oninput: (e: Event) => { d[key] = (e.target as HTMLInputElement).value.trim(); label(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing) go.click(); }, ...props }) as HTMLInputElement;

    // its body
    const stage = h("div.dress-stage"), species = h("div.dress-row"), coats = h("div.dress-row.coats"), form = h("div.new-agent");
    const dress = (): void => {
        const all = choices(d.harness);
        let mine = all.find((s) => s.id === d.species);
        // (one that came with an extension that's off is still its own, unless another one is chosen)
        if (!mine && !d.species.includes(":")) { mine = all[0]!; Object.assign(d, { species: mine.id, coat: mine.coats[0]!.id }); }
        fill(species, all.map((s) => h("button.dress", { type: "button", class: d.species === s.id ? "on" : "", title: s.label, "aria-label": s.label, onclick: () => { d.species = s.id; d.coat = s.coats[0]!.id; dress(); } }, h("img.face", { src: still(s.id, d.species === s.id ? d.coat : s.coats[0]!.id).url, alt: "", width: "34", height: "34" }))),
            // (whoever's asked draws it, and it's offered like all that's added)
            h("button.dress.another", { type: "button", title: "Draw another…", "aria-label": "Draw another", onclick: () => (who ? around.draft(who.id, "I'd like you to look like ") : around.draft("new", "Draw me a mascot that looks like ")) }, icon("brush", 19)));
        fill(coats, (mine?.coats ?? []).map((c) => h("button.coat", { type: "button", class: d.coat === c.id ? "on" : "", title: c.id, "aria-label": c.id, style: { "--c": c.accent }, onclick: () => { d.coat = c.id; dress(); } })));
        fill(stage, standing(d, "idle", 5));
        paint(form, accentOf(d.species, d.coat));
    };
    const name = text("name", { maxlength: "18", "aria-label": "Name", data: who ? { first: "" } : {} });
    const surprise = h("button.icon-btn.surprise", { type: "button", title: "Surprise me", "aria-label": "Surprise me", onclick: () => { Object.assign(d, anyBody(d.harness)); if (!who && !brought) { d.name = name.value = freshName(); label(); } dress(); } }, icon("dice", 17));

    // its role first: everything else has a sensible answer already
    const job = text("job", { maxlength: "60", "aria-label": "Its role", placeholder: idea?.project ? "The tide tables" : "Taxes and papers", data: who ? {} : { first: "" } });
    const tones = toneField(() => d.personality, (x) => { d.personality = x; }, () => go.click());
    const folder = h("div"), model = h("div.chips"), where = h("div.chips"), along = h("div.along");
    /** What there is in its folder, and what the user wants of that: the notes of its programs, and another name for a file. Without a word from
     *  them, nothing is copied and nothing is renamed. */
    let there = brought, brings: Notes[] = [], renames = false;
    const looks = (): void => { const known = [...there!.known, ...brings.filter((n) => !there!.known.some((k) => k.dir === n.dir))]; leave(); imports(known, { folder: d.folder, takes: (brings.length ? brings : known).map((n) => n.dir), then: (from) => { brings = from; close(); drawAlong(); } }); };
    const takes = (): boolean => !d.ownMemory || !!infoOf(d.harness)?.knows;
    const drawAlong = (): void => fill(along,
        !there?.known.length || !takes() ? null : brings.length ? h("div.prov-offer", h("span", icon("check", 13), `Imports ${howMany(brings)}`), h("button.btn.small", { type: "button", onclick: looks }, "Change…")) : offer(there.known, looks, null),
        there?.renames ? h("div.prov-offer", h("span", `Rename ${there.renames} to AGENTS.md, which other programs read too`), toggle("Rename it", renames, (is) => { renames = is; drawAlong(); })) : null);
    const drawFolder = (): void => { fill(folder, folderChip(d.folder, (f) => { d.folder = f; there = null; brings = []; renames = false; if (f) void ask.movesIn(f).then((b) => { if (d.folder === f) { there = b; drawAlong(); } }); if (f && !d.job) { d.job = job.value = f.split(/[\\/]/).filter(Boolean).pop() ?? ""; label(); } drawFolder(); })); drawAlong(); };
    const drawModel = (): void => { const now = h("div", runChips(d, (x) => { Object.assign(d, x); dress(); drawModel(); drawAlong(); label(); }, { follows: true })); if (now.innerHTML !== model.innerHTML) fill(model, ...now.childNodes); };
    const drawRooms = (): void => fill(where, [...rooms.values()].map((r) => h("button.chip", { type: "button", class: into.has(r.id) ? "on" : "", "aria-pressed": String(into.has(r.id)), onclick: () => { if (!into.delete(r.id)) into.add(r.id); drawRooms(); } }, r.name)));
    dress(); drawFolder(); drawModel(); drawRooms(); label();

    const works = field("Folder", folder, along);
    fill(form, h("div.dress-side", h("div.dress-frame", stage, surprise), species, coats),
        h("div.dress-main", field("Name", name), who ? null : [
            brought ? field("Folder", h("p.its-folder", d.folder), h("p.dim", brought.says.length ? `Reads ${list(brought.says)}` : "No instructions found", brought.there.length ? ` · ${list(brought.there)} ${brought.there.length > 1 ? "work" : "works"} there already` : "")) : null,
            idea?.project ? works : null, field("Role", job), brought ? field("Memory", choice<boolean>([[true, "Its own"], [false, "Agorable's"]], d.ownMemory, (v) => { d.ownMemory = v; drawAlong(); }), along) : field("Personality", ...tones),
            field("Awake", choice<boolean>([[false, "When needed"], [true, "Always"]], d.always, (v) => { d.always = v; })),
            idea?.project || brought ? null : works, rooms.size ? field("Rooms", where) : null, field("Model", model), why.el]));
    open(who ? who.name : "New assistant", form, [who || !people.size ? null : h("button.btn.to-ideas", { onclick: ideas }, icon("reply", 14), "Ideas"), h("span.grow"), cancel(), go], { width: 660, cls: "wide" });
    // (it may be left for a moment, to set up something to run on, or to remove what this one was going to run on)
    whenClosed(on("cast", (what) => {
        if (what || who) return;
        const now = canRun(d) ? null : usual();
        if (now) { Object.assign(d, { harness: now.harness, model: lentOf(now.model) ? now.model : "default", effort: null }); dress(); label(); }
        drawModel();
    }));

    function save(): void { ask.change(who!.id, { name: d.name, species: d.species, coat: d.coat }); close(); }
    async function create(): Promise<void> {
        go.disabled = true;
        let id: string;
        try { id = await ask.hatch({ ...d, role: idea?.brief ?? "" }, { ...(there?.known.length ? { brings: takes() ? brings.map((n) => n.dir) : [] } : {}), ...(there?.renames ? { renames } : {}) }); } catch (err) { label(); return why.is(err); }
        for (const r of into) ask.join(r, id);
        if (d.always) ask.wake(id);
        close();
        home.show(id);
    }
}

export function letGo(p: Assistant): void {
    sure(`Delete ${p.name}?`, `Its memory and conversation go to the ${BIN}.`, "Delete", () => ask.letGo(p.id));
}

// ---------- a room, new or not ----------

export function room(r: RoomInfo | null = null): void {
    const d = { name: r?.name ?? "", about: r?.about ?? "", scene: r?.scene ?? any(Object.keys(scenes)), color: r?.color ?? freshColor([...rooms.values()]) }, inside = new Set(r?.members), room = r?.id ?? "", why = new Why();
    // (those it has, and those that were drawn since and that it may get)
    const drawn = (): Drawing[] => (rooms.get(room) ?? r)?.drawn ?? [], pictures = (): Drawing[] => [...new Map([...places(), ...drawn(), ...easel.tried(room, d.scene)].map((x) => [x.id, x])).values()];
    const go = h("button.btn.main", { onclick: () => void done() }, r ? "Save" : "Create") as HTMLButtonElement;
    const text = (key: "name" | "about", props: Record<string, unknown>): HTMLElement => h("input", { type: "text", spellcheck: "false", value: d[key], oninput: (e: Event) => { d[key] = (e.target as HTMLInputElement).value.trim(); why.gone(); go.disabled = !d.name; }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing && d.name) void done(); }, ...props });
    const row = h("div.pick-row"), views = h("div.views");
    const drawPeople = (): void => fill(row, [...people.values()].sort((a, b) => Number(r?.members.includes(b.id)) - Number(r?.members.includes(a.id)) || a.name.localeCompare(b.name)).map((p) => h("button.pick", { type: "button", title: `${p.job}${awake(p) ? "" : " (asleep)"}`, class: inside.has(p.id) ? "on" : "", "aria-pressed": String(inside.has(p.id)), onclick: () => { if (!inside.delete(p.id)) inside.add(p.id); drawPeople(); } }, tile(p, 38, awake(p) ? "idle" : "asleep"), p.name)));
    const mark = (): void => { for (const b of views.querySelectorAll<HTMLElement>("[data-id]")) { const on = b.dataset.id === d.scene; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); } };
    const pick = (id: string, name: string, title: string): HTMLElement => h("button.view-pick", { type: "button", title, data: { id }, onclick: () => { d.scene = id; mark(); } }, view(id, d.color), h("span", name));
    const drawViews = (): void => { redraws(views, () => fill(views, Object.entries(scenes).map(([id, s]) => pick(id, s.name, s.about ?? s.name)), pictures().map((x) => pick(know(x), x.name, x.words || x.name)),
        h("button.view-pick.draws", { type: "button", onclick: () => turn(true) }, h("span.view", easel.busy(room) ? h("i.dots3") : icon("brush", 22)), h("span", easel.busy(room) ? "Drawing…" : "Draw one…")))); mark(); };
    drawPeople();
    drawViews();
    go.disabled = !d.name;
    const title = r ? r.name : "New room", form = h("div.room", h("div.room-top", field("Name", text("name", { maxlength: "30", "aria-label": "Name" })), field("Topic", text("about", { maxlength: "120", "aria-label": "Topic" }))),
        people.size ? field("Members", row) : null, field("Background", views), why.el);
    const pages = h("div", form), foot = [r ? h("button.btn.quiet-danger", { onclick: () => remove(r) }, icon("trash", 14), "Delete") : null, h("span.grow"), cancel(), go], el = open(title, pages, foot, { width: 660 }), off = easel.follow(room, () => { if (!paper) drawViews(); });
    sheet!.off = () => { off(); paper?.dispose(); };
    paint(el, d.color);

    /** The easel, or back to the rest. */
    let paper: easel.Easel | null = null;
    function turn(to: boolean): void {
        const says = to ? "New background" : title;
        paper?.dispose();
        paper = to ? new easel.Easel(room, d.color, pictures().find((x) => x.id === d.scene) ?? null, () => turn(false), (x) => { d.scene = x.id; turn(false); }) : null;
        fill(pages, paper?.el ?? form);
        fill(el.querySelector<HTMLElement>(".sheet-foot")!, paper?.foot ?? foot);
        el.querySelector("h2")!.textContent = says;
        el.setAttribute("aria-label", says);
        if (!paper) drawViews();
        (paper?.box ?? views.querySelector<HTMLElement>(".on"))?.focus({ preventScroll: true });
    }

    async function done(): Promise<void> {
        go.disabled = true;
        const now = { ...d, drawn: [...drawn(), ...easel.tried(room, d.scene).filter((x) => x.id === d.scene)] };
        let id: string;
        try { id = r?.id ?? await ask.open({ ...now, members: [...inside] }); } catch (err) { go.disabled = !d.name; return why.is(err); }
        if (!r) easel.made(id);
        if (r) {
            ask.changeRoom(id, now);
            for (const p of people.keys()) if (inside.has(p) !== r.members.includes(p)) (inside.has(p) ? ask.join : ask.leave)(id, p);
        }
        close();
        home.show(roomKey(id));
    }
}
/** What was there before a room was cleared. */
export function dropCleared(where: string): void {
    sure("Delete what was cleared?", `It goes to the ${BIN}.`, "Delete", () => ask.dropCleared(where));
}
/** One of somebody's conversations. */
export function dropChapter(who: string, c: Pick<Chapter, "id" | "title">): void {
    sure("Delete this conversation?", `“${c.title}” goes to the ${BIN}. Restored from there, it's back in the list.`, "Delete", () => ask.dropChapter(chapterKey(who, c.id)));
}
export function dropChat(c: Chat): void {
    sure("Delete this chat?", `“${c.title}” goes to the ${BIN}.`, "Delete", () => ask.dropChat(c.id));
}
function remove(r: RoomInfo): void {
    sure(`Delete ${r.name}?`, `The conversation goes to the ${BIN}.`, "Delete", () => ask.closeRoom(r.id));
}

// ---------- what was added ----------

/** back: where that was asked for, when it's a sheet too. */
export function turnOn(x: ExtensionInfo, back?: () => void): void {
    if (x.wrong) { ask.againExtension(x.id); return; }
    const over = back ?? close;
    open(`Turn on ${x.name}?`, extensions.agrees(x), [h("button.btn", { onclick: over }, back ? "Back" : "Cancel"), h("button.btn", { onclick: () => bridge.openFolder("extension", x.id) }, "Files"), h("button.btn.main", { data: { first: "" }, onclick: () => { ask.turnExtension(x.id, true, x.wants); over(); } }, "Turn on")], { width: 460, steps: true });
    undress(turnOn, true);
    whenClosed(() => undress(turnOn, false));
}
export function removeExtension(x: ExtensionInfo, back?: () => void): void {
    const on = infoOf(x.id), goes = on ? leaves(on, false, [...people.values()], BIN) : "";
    sure(`Remove ${x.name}?`, [x.runsOn && without(x.id), `Its folder goes to the ${BIN}.`, goes && `${goes}.`].filter(Boolean).join(" "), "Remove", () => ask.removeExtension(x.id), back);
}

// ---------- at set times ----------

const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** What it has to do at some time of the day, and on which days. */
export function atTime(p: Person, was: Time | null = null): void {
    const id = was?.id ?? crypto.randomUUID(), others = p.times.filter((t) => t.id !== id);
    let days = was?.days.length ? [...was.days] : [...WEEK];
    const at = h("input", { type: "time", required: "true", value: was?.at ?? "08:00", "aria-label": "Time", oninput: () => check() }) as HTMLInputElement;
    const what = h("textarea", { rows: "3", "aria-label": "Task", data: { first: "" }, oninput: () => check() }) as HTMLTextAreaElement;
    const row = h("div.week", { role: "group", "aria-label": "Days" }), said = h("p.dim.time-said"), go = h("button.btn.main", { onclick: () => { ask.change(p.id, { times: [...others, now()] }); close(); } }, was ? "Save" : "Add") as HTMLButtonElement;
    const now = (): Time => ({ id, at: at.value, days: days.length === 7 ? [] : [...days].sort(), what: what.value.trim() });
    const draw = (): void => fill(row, WEEK.map((d) => h("button.day", { type: "button", "aria-label": DAYS[d], "aria-pressed": String(days.includes(d)), class: days.includes(d) ? "on" : "", onclick: () => { days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]; draw(); check(); } }, DAYS[d]!.slice(0, 2))));
    const check = (): void => {
        const t = now(), next = at.value && days.length ? nextDue(t, Date.now()) : null;
        go.disabled = !isTime(t) || !days.length;
        said.textContent = next ? `Next: ${ahead(next)}` : days.length ? "" : "Pick a day";
    };
    what.value = was?.what ?? "";
    draw();
    check();
    open(`${p.name}: schedule`, h("div", field("Task", what), h("div.time-line", field("Time", at), field("Days", row)), said),
        [was ? h("button.btn.take-away", { onclick: () => { ask.change(p.id, { times: others }); close(); } }, "Delete") : null, cancel(), go], { width: 480 });
}
