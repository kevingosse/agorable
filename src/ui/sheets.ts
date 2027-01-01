// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The few forms: somebody new, or another name and body; a room and its settings; letting somebody go; and the settings.

import { ahead, arrows, fill, h, icon, list, menu, paint, redraws, under } from "./dom.ts";
import type { Items } from "./dom.ts";
import { effortChip, modelChip, permissionsChip, runChips } from "./chips.ts";
import * as easel from "./easel.ts";
import * as extensions from "./extensions.ts";
import { around } from "./frames.ts";
import * as home from "./home.ts";
import { close as closePicture } from "./large.ts";
import { TONES, ideas as unused, ideaTile } from "./ideas.ts";
import type { Idea } from "./ideas.ts";
import { freshColor } from "../shared/looks.ts";
import { OWLS } from "../shared/owl.ts";
import { accentOf, anyBody, brought as places, choices, know, owl, scenes, standing, still, tile, view } from "./look.ts";
import { providersSheet } from "./providers.ts";
import { ailing, serversSheet } from "./servers.ts";
import { canRun, emblem, keepUsual, programOf, usual, without } from "./runs.ts";
import type { Run } from "./runs.ts";
import { undress } from "./slot.ts";
import { ask, awake, bridge, harnesses, home as root, mac, on, people, rooms, servers, settings, sources } from "./state.ts";
import type { Person } from "./state.ts";
import type { Assistant, Brought, Chapter, Chat, ExtensionInfo, RoomInfo, Settings, Time } from "../shared/types.ts";
import { pressed, written } from "../shared/keys.ts";
import type { Drawing } from "../shared/scene.ts";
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
export function open(title: string, body: HTMLElement, buttons: (HTMLElement | null)[], { width = 560, cls = "" } = {}): HTMLElement {
    closePicture();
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
    const first = el.querySelector<HTMLElement>("[data-first]") ?? el.querySelector<HTMLElement>("input");
    first?.focus({ preventScroll: true });
    if (first instanceof HTMLInputElement) first.select();
    return el;
}
/** Does that once the one that's open is closed. */
export const whenClosed = (fn: () => void): void => { sheet!.off = fn; };
export const isOpen = (): boolean => !!sheet;
const behind = new Set<() => void>();
/** Does that each time that there's none left in front of the page, until what it gives is called. */
export function whenClear(fn: () => void): () => void { behind.add(fn); return () => { behind.delete(fn); }; }
export function close(): void {
    if (!sheet) return;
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
export function closeAll(): void { left?.sheet.off?.(); left = null; close(); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet) { e.stopPropagation(); close(); } });

const field = (label: string, ...inside: (HTMLElement | null)[]): HTMLElement => h("div.field", h("span.field-label", label), inside);
/** Where it says why something can't be made like that. It goes away with the next change. */
class Why {
    readonly el = h("p.wrong", { role: "alert" });
    is(err: unknown): void { this.el.textContent = err instanceof Error ? err.message : String(err); this.el.scrollIntoView({ block: "nearest" }); }
    gone(): void { this.el.textContent = ""; }
}
const cancel = (): HTMLElement => h("button.btn.cancels", { onclick: close }, "Cancel");
/** One of a few. */
function choice<T>(options: [T, string][], value: T, change: (v: T) => void): HTMLElement {
    const all = options.map(([v, name]) => h("button", { type: "button", role: "radio", onclick: () => take(v) }, name));
    const mark = (): void => { const at = options.findIndex(([v]) => v === value); all.forEach((b, i) => { b.classList.toggle("on", i === at); b.setAttribute("aria-checked", String(i === at)); b.tabIndex = i === Math.max(at, 0) ? 0 : -1; }); };
    const take = (v: T): void => { value = v; mark(); change(v); };
    mark();
    return h("div.seg", { role: "radiogroup", onkeydown: arrows }, all);
}

/** On or off. */
const toggle = (name: string, is: boolean, change: (is: boolean) => void): HTMLElement => h("button.switch", { type: "button", role: "switch", "aria-checked": String(is), "aria-label": name, onclick: () => change(!is) }, h("i"));
export const BIN = mac ? "Trash" : "recycle bin";
/** Something that's gone after that. back: where that was asked for, when it's a sheet too. */
export function sure(title: string, words: string, yes: string, act: () => void, back: () => void = close): void {
    open(title, h("p", words), [h("button.btn", { onclick: back, data: { first: "" } }, "Cancel"), h("button.btn.danger", { onclick: () => { close(); act(); if (back !== close) back(); } }, yes)], { width: 400 });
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
    const folder = h("div"), model = h("div.chips"), where = h("div.chips"), along = h("p.dim.along");
    let known = brought?.known ?? null;
    const drawAlong = (): void => { along.hidden = !known || !d.folder || d.ownMemory; if (known) along.textContent = `Copies ${known.many ? `${known.many} ${known.many === 1 ? "memory" : "memories"}` : "the memory"} of ${known.from}`; };
    const drawFolder = (): void => { fill(folder, folderChip(d.folder, (f) => { d.folder = f; known = null; if (f) void ask.movesIn(f).then((b) => { if (d.folder === f) { known = b.known; drawAlong(); } }); if (f && !d.job) { d.job = job.value = f.split(/[\\/]/).filter(Boolean).pop() ?? ""; label(); } drawFolder(); })); drawAlong(); };
    const drawModel = (): void => { const now = h("div", runChips(d, (x) => { Object.assign(d, x); dress(); drawModel(); label(); }, { follows: true })); if (now.innerHTML !== model.innerHTML) fill(model, ...now.childNodes); };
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
        try { id = await ask.hatch({ ...d, role: idea?.brief ?? "" }); } catch (err) { label(); return why.is(err); }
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
    open(`Turn on ${x.name}?`, extensions.agrees(x), [h("button.btn", { onclick: over }, back ? "Back" : "Cancel"), h("button.btn", { onclick: () => bridge.openFolder("extension", x.id) }, "Files"), h("button.btn.main", { data: { first: "" }, onclick: () => { ask.turnExtension(x.id, true, x.wants); over(); } }, "Turn on")], { width: 460 });
    undress(turnOn, true);
    whenClosed(() => undress(turnOn, false));
}
export function removeExtension(x: ExtensionInfo, back?: () => void): void {
    sure(`Remove ${x.name}?`, [x.runsOn && without(x.id), `Its folder goes to the ${BIN}.`].filter(Boolean).join(" "), "Remove", () => ask.removeExtension(x.id), back);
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

// ---------- the settings ----------

/** Another one next to this one; or another name and owl for this one. */
function agorable(self: boolean): void {
    let coat = self ? settings.owl : Object.keys(OWLS).find((c) => c !== settings.owl)!;
    const name = h("input", { type: "text", maxlength: "24", spellcheck: "false", placeholder: self ? "Agorable" : "Work", value: self ? settings.title : "", data: { first: "" }, oninput: () => { go.disabled = !self && !name.value.trim(); wrong.textContent = ""; }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing && !go.disabled) go.click(); } }) as HTMLInputElement;
    const wrong = h("p.wrong", { role: "alert" }), row = h("div.dress-row"), draw = (): void => fill(row, Object.keys(OWLS).map((c) => h("button.dress.of-owl", { type: "button", class: c === coat ? "on" : "", title: c, "aria-label": c, "aria-pressed": String(c === coat), onclick: () => { coat = c; draw(); } }, owl(c))));
    const go = h("button.btn.main", { disabled: !self, onclick: async () => {
        if (self) { ask.set({ title: name.value.trim(), owl: coat }); return settingsSheet(); }
        const no = await bridge.another(name.value.trim(), coat);
        if (no) wrong.textContent = no; else settingsSheet();
    } }, self ? "Save" : "Create") as HTMLButtonElement;
    draw();
    open(self ? "This Agorable" : "New Agorable", h("div", field("Name", name), field("Owl", row), wrong), [h("button.btn", { onclick: settingsSheet }, "Back"), go], { width: 440 });
}

/** The keys that ask something from any program: what they are, and others. */
let bound: "none" | "ours" | "taken" = "ours";
function keysField(): HTMLElement {
    const { askKeys } = settings, el = h("button.btn.small.keys", { type: "button", onclick: () => record() }, askKeys ? written(askKeys, mac) : "None") as HTMLButtonElement;
    function record(): void {
        el.classList.add("on");
        fill(el, "Press keys, or Del for none");
        void bridge.keys(true);
        const over = (keys?: string): void => {
            window.removeEventListener("keydown", press, true);
            el.removeEventListener("blur", none);
            el.classList.remove("on");
            void bridge.keys(false);
            if (keys !== undefined && keys !== askKeys) ask.set({ askKeys: keys }); else fill(el, askKeys ? written(askKeys, mac) : "None");
        };
        const none = (): void => over(), press = (e: KeyboardEvent): void => {
            e.preventDefault();
            e.stopPropagation();
            const alone = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey, keys = pressed(e);
            if (alone && e.key === "Escape") over(); else if (alone && ["Delete", "Backspace"].includes(e.key)) over(""); else if (keys) over(keys);
        };
        window.addEventListener("keydown", press, true);
        el.addEventListener("blur", none);
        el.focus();
    }
    return el;
}

declare const VERSION: string, HOMEPAGE: string;   // (see build.mjs)
let next: { home: string; title: string; owl: string }[] = [];
let starts: boolean | null = null, within: boolean | null = null;
/** note: only what's wrong, or what can't be seen otherwise. */
type Row = (name: string, end: Node | null, note?: string | null) => HTMLElement;
export function settingsSheet(): void {
    const body = h("div.set-main"), row: Row = (name, end, note = null) => h("div.set-row", { data: { id: name } }, h("span", h("b", name), note ? h("small", note) : null), end), switched = (name: string, is: boolean, change: (is: boolean) => void): HTMLElement => row(name, toggle(name, is, change));
    const chats = (x: Partial<Run>): void => keepUsual({ ...usual()!, ...x });
    const draw = (): void => redraws(body, () => fill(body,
        row("Look", choice<Settings["look"]>([["system", "System"], ["light", "Light"], ["dark", "Dark"]], settings.look, (look) => ask.set({ look }))),
        row("Providers", h("div.chips", harnesses.filter((x) => x.used).map((x) => h("span.prov-small", { title: x.program }, emblem(x.id, 17))), sources.map((s) => h("span.prov-small", { title: s.name }, emblem(s, 17))), h("button.btn.small", { onclick: () => providersSheet(settingsSheet) }, "Manage…"))),
        row("MCP servers", h("div.chips", servers.filter(ailing).map((s) => h("span.prov-small.ails", { title: `${s.name}: ${ailing(s)}` }, icon("warn", 15))).slice(0, 1), h("button.btn.small", { onclick: () => serversSheet(settingsSheet) }, servers.length ? "Manage…" : "Add…"))),
        sources.some((s) => s.here && !s.added && s.models.length) ? row("Context of local models", choice<number>([[16_384, "16k"], [32_768, "32k"], [65_536, "64k"], [131_072, "128k"]], settings.room, (room) => ask.set({ room }))) : null,
        usual() ? row("New chats", h("div.chips", modelChip(usual()!, chats, { follows: true }), effortChip(usual()!, chats, { follows: true }))) : null,
        row("Permissions", permissionsChip({ harness: "", model: "", permissions: settings.permissions }, ({ permissions }) => ask.set({ permissions: permissions ?? "auto" }))),
        switched("Chats offer to become assistants", settings.offers, (offers) => ask.set({ offers })),
        row("Notifications", choice<Settings["tell"]>([["mine", "For me"], ["all", "All"], ["nothing", "None"]], settings.tell, (tell) => ask.set({ tell }))),
        settings.tell === "nothing" ? null : row("Shown by", choice<boolean>([[false, "The system"], [true, "The mascots"]], settings.visits, (visits) => ask.set({ visits }))),
        settings.tell === "nothing" ? null : switched("Sound", settings.sound, (sound) => ask.set({ sound })),
        row("Quick question", keysField(), bound === "taken" ? "Another program has those keys" : null),
        row("Mascots on the desktop", choice<number>([[2, "Small"], [3, "Medium"], [4, "Big"]], settings.size, (size) => ask.set({ size }))),
        row("Mascot in the conversation", choice<Settings["perch"]>([["up", "Standing"], ["peeks", "Peeking"], ["off", "Hidden"]], settings.perch, (perch) => ask.set({ perch }))),
        switched("Keep running when closed", settings.stays, (stays) => ask.set({ stays })),
        starts === null ? null : switched("Start with the computer", starts, (is) => { starts = is; void bridge.starts(is); draw(); }),
        within === null ? null : switched("“agorable” command", within, (yes) => { within = yes; draw(); bridge.within(yes).catch(() => { within = !yes; draw(); }); }),
        row("Data folder", h("button.btn.small", { title: root, onclick: () => bridge.openFolder("home") }, icon("folder", 14), "Open")),
        row("Other Agorables", h("div.chips", next.map((o) => h("button.btn.small.other", { title: o.home, onclick: () => void bridge.openOther(o.home) }, owl(o.owl), o.title || "Agorable")), h("button.btn.small", { onclick: () => agorable(false) }, icon("plus", 13), "New…"))),
        settings.title || next.length ? row("This Agorable", h("button.btn.small", { onclick: () => agorable(true) }, owl(), settings.title || "Agorable")) : null,
        ...extensions.rows(),
        h("p.version", `Agorable ${VERSION} · `, h("a", { href: HOMEPAGE, target: "_blank" }, "Source code"))));
    draw();
    void ask.lookAround().catch(() => {});
    void bridge.starts().then((is) => { starts = is; draw(); });
    void bridge.others().then((all) => { next = all; draw(); });
    void bridge.within().then((is) => { within = is; draw(); }, () => {});
    const bind = (): void => void bridge.keys().then((is) => { if (is !== bound) { bound = is; draw(); } });
    bind();
    open("Settings", body, [h("button.btn.main", { onclick: close, data: { first: "" } }, "Done")], { width: 560 });
    sheet!.off = on("cast extensions", (what) => { if (!what) { draw(); bind(); } });
}
