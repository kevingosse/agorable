// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The few forms: somebody new, or another name and body; a room and its settings; letting somebody go; and the settings.

import { ahead, fill, h, icon, list, menu, near, paint, redraws } from "./dom.ts";
import type { Items } from "./dom.ts";
import * as easel from "./easel.ts";
import * as extensions from "./extensions.ts";
import { around } from "./frames.ts";
import * as home from "./home.ts";
import { TONES, WHAT, ideas as unused, ideaTile } from "./ideas.ts";
import type { Idea } from "./ideas.ts";
import { freshColor } from "../shared/looks.ts";
import { OWLS } from "../shared/owl.ts";
import { accentOf, anyBody, brought as places, choices, know, owl, scenes, standing, still, tile, view } from "./look.ts";
import { infoOf, installed, installedNames, missingNames, modelChip, programOf, starter, toGet, usual } from "./runs.ts";
import { sourceSheet } from "./source.ts";
import { ask, awake, bridge, harnesses, home as root, mac, on, people, rooms, settings, sources } from "./state.ts";
import type { Person } from "./state.ts";
import type { Assistant, Brought, Chat, ExtensionInfo, Permissions, RoomInfo, Settings, SourceInfo, Time } from "../shared/types.ts";
import { pressed, written } from "../shared/keys.ts";
import type { Drawing } from "../shared/scene.ts";
import { DAYS, isTime, nextDue } from "../shared/times.ts";
import { checks, lentOf, roomKey } from "../shared/types.ts";

// ---------- a dialog ----------

let sheet: { wrap: HTMLElement; from: Element | null; off?: () => void } | null = null;
export function open(title: string, body: HTMLElement, buttons: (HTMLElement | null)[], { width = 560, cls = "" } = {}): HTMLElement {
    close();
    const el = h("div.sheet", { class: cls, role: "dialog", "aria-modal": "true", "aria-label": title, style: { width: `${width}px` } }, h("h2", title), body, h("footer.sheet-foot", buttons));
    // (a click that just misses it doesn't throw away what was typed)
    let typed = false;
    const wrap = h("div.sheet-wrap", { oninput: () => { typed = true; }, onpointerdown: (e: Event) => { const out = el.querySelector(".cancels"); if (e.target !== wrap) return; if (!typed || !out) return close(); out.classList.remove("here-it-is"); requestAnimationFrame(() => out.classList.add("here-it-is")); } }, el);
    sheet = { wrap, from: document.activeElement };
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
export function close(): void {
    if (!sheet) return;
    const { wrap, from, off } = sheet;
    sheet = null;
    off?.();
    wrap.remove();
    document.querySelector<HTMLElement>(".window")!.inert = false;
    if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet) { e.stopPropagation(); close(); } });

const field = (label: string, ...inside: (HTMLElement | null)[]): HTMLElement => h("div.field", h("span.field-label", label), inside);
const cancel = (): HTMLElement => h("button.btn.cancels", { onclick: close }, "Cancel");
/** One of a few: with the arrow keys too, as any choice of that kind. */
function choice<T>(options: [T, string][], value: T, change: (v: T) => void): HTMLElement {
    const all = options.map(([v, name]) => h("button", { type: "button", role: "radio", onclick: () => take(v) }, name));
    const mark = (): void => { const at = options.findIndex(([v]) => v === value); all.forEach((b, i) => { b.classList.toggle("on", i === at); b.setAttribute("aria-checked", String(i === at)); b.tabIndex = i === Math.max(at, 0) ? 0 : -1; }); };
    const take = (v: T): void => { value = v; mark(); change(v); };
    mark();
    return h("div.seg", { role: "radiogroup", onkeydown: (e: KeyboardEvent) => {
        const by = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
        if (!by) return;
        e.preventDefault();
        const i = (all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length;
        all[i]!.focus();
        take(options[i]![0]);
    } }, all);
}

/** A path that fits on one line: how it begins, and above all how it ends. */
function inShort(folder: string, long = 46): string {
    const all = folder.split(/(?<=[\\/])/);
    let out = 0;
    while (all.length - out > 2 && folder.length - all.slice(1, 1 + out).join("").length > long) out++;
    return out ? `${all[0]}…${all[0]!.slice(-1)}${all.slice(1 + out).join("")}` : folder;
}
/** The folder it works on, to change with a click. long: how many letters there's room for. */
export function folderChip(folder: string | null, change: (folder: string | null) => void, long?: number): HTMLElement {
    const others = [...new Set([...people.values()].flatMap((p) => p.folder ?? []))].filter((f) => f !== folder).slice(0, 6);
    const items = (): Items => [{ label: "Nothing in particular", note: "It has a folder of its own anyway", icon: "close", act: () => change(null) }, others.length ? "-" : null, ...others.map((f) => ({ label: inShort(f), icon: "folder" as const, act: () => change(f) })), "-",
        { label: "Another folder…", icon: "plus", act: () => { void bridge.pickFolder().then((f) => { if (f) change(f); }); } }];
    return h("button.chip.folder", { type: "button", title: folder ?? "", onclick: (e: MouseEvent) => menu(items(), near(e, { up: (e.currentTarget as HTMLElement).getBoundingClientRect().top > innerHeight * 0.6 })) }, icon("folder", 14), h("span", folder ? inShort(folder, long) : "Nothing in particular"), icon("down", 12));
}
export { modelChip };

/** Its own options and environment, and another place for what the program has set up. For few people. */
export function startedWith(p: Person): void {
    const runs = infoOf(p.harness), program = programOf(p.harness, p.harness), wrong = h("p.wrong", { role: "alert" });
    const area = (label: string, value: string, placeholder: string): HTMLTextAreaElement => { const el = h("textarea.code", { rows: "4", spellcheck: "false", "aria-label": label, placeholder, oninput: () => { wrong.textContent = ""; } }) as HTMLTextAreaElement; el.value = value; return el; };
    const options = area("Options", p.options, "--effort high"), env = area("Environment", Object.entries(p.env).map(([k, v]) => `${k}=${v}`).join("\n"), "NAME=value");
    let config = p.config;
    const others = [...new Set([...people.values()].flatMap((x) => (x.harness === p.harness && x.config) || []))], where = h("div"), draw = (): void => fill(where, h("button.chip.folder.config", { type: "button", title: config ?? "", onclick: (e: MouseEvent) => menu([
        { label: "The usual one", check: !config, act: () => { config = null; draw(); } }, ...others.map((f) => ({ label: inShort(f), icon: "folder" as const, check: f === config, act: () => { config = f; draw(); } })), "-",
        { label: "Another folder…", icon: "plus", act: () => { void bridge.pickFolder().then((f) => { if (f) { config = f; draw(); } }); } }], near(e)) }, icon("folder", 14), h("span", config ? inShort(config) : "The usual one"), icon("down", 12)));
    draw();
    const save = async (): Promise<void> => {
        const all: Record<string, string> = {};
        for (const line of env.value.split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.trim())) {
            const i = line.indexOf("=");
            if (i < 1) { wrong.textContent = `“${line.trim()}” has no =. For one that's there and empty, that's ${line.trim()}=`; return; }
            all[line.slice(0, i).trim()] = line.slice(i + 1);
        }
        try { await ask.changing(p.id, { options: options.value.replace(/\s*\n\s*/g, " ").trim(), env: all, config }); close(); } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
    };
    open(`What ${p.name} is started with`, h("div", field("Options", options, h("p.dim", `Added to those that Agorable gives ${program}, as in a terminal.`)), field("Environment", env, h("p.dim", "One on each line. With nothing after =, it's there and empty.")), runs?.config ? field("Config folder", where, h("p.dim", `Where ${program} has its settings and its sign-in, as ${runs.config} says.`)) : null, wrong), [cancel(), h("button.btn.main", { onclick: () => void save() }, "Save")]);
}

/** How much it asks. */
export const PERMISSIONS: Record<Permissions, { name: string; note: string }> = {
    auto: { name: "Decides by itself", note: "Each action is checked, and what looks risky is blocked" },
    edits: { name: "Asks, except for files", note: "It changes files where it works, and asks for the rest" },
    ask: { name: "Asks first", note: "Before it changes a file or runs a command" },
    never: { name: "Never asks", note: "Nothing is checked. What it breaks stays broken" },
};
export function permissionsChip(now: Permissions | null, change: (p: Permissions | null) => void, usual: Permissions | null = null, model = "", harness = ""): HTMLElement {
    const on_ = infoOf(harness), is = checks(now ?? usual ?? "auto", model, on_);
    return h("button.chip.permissions", { type: "button", title: PERMISSIONS[is].note, onclick: (e: MouseEvent) => menu([
        usual ? { label: "As in the settings", note: PERMISSIONS[checks(usual, model, on_)].name, check: now === null, act: () => change(null) } : null, usual ? "-" : null,
        ...(Object.keys(PERMISSIONS) as Permissions[]).filter((p) => checks(p, model, on_) === p).map((p) => ({ label: PERMISSIONS[p].name, note: PERMISSIONS[p].note, check: now === p || now !== null && is === p, danger: p === "never", act: () => change(p) }))], near(e, { up: (e.currentTarget as HTMLElement).getBoundingClientRect().top > innerHeight * 0.5, right: true })) },
        PERMISSIONS[is].name, icon("down", 12));
}

// ---------- somebody new; or another name and body for somebody who's there ----------

/** What one could be for. For most people that's the whole question. */
export function ideas(): void {
    open(people.size ? "New assistant" : "Your first assistant", h("div", h("p.dim.lead", WHAT), h("div.ideas", unused().map((x) => ideaTile(x, (i) => agent(null, i))),
        h("button.idea.own-idea", { type: "button", data: { first: "" }, onclick: () => agent() }, h("span.idea-mark", icon("plus", 18)), h("span", h("b", "Something else"), h("small", "Say what it's for, the rest can come later"))), bringTile())), [cancel()], { width: 720 });
}

/** For those who had assistants before Agorable. */
export const brings = (): void => { void bridge.pickFolder().then(async (f) => { if (f) agent(null, null, await ask.movesIn(f)); }); };
const bringTile = (): HTMLElement => h("button.idea.own-idea.brings", { type: "button", onclick: brings }, h("span.idea-mark", icon("folder", 18)), h("span", h("b", "One that you have already"), h("small", "It has a folder with its instructions. It moves in as it is")));

const NAMES = ["Juniper", "Biscuit", "Olive", "Pip", "Saffron", "Noodle", "Pebble", "Sorrel", "Tofu", "Waffle", "Clementine", "Pixel", "Fig", "Marlow", "Bean", "Clover"];
const any = <T>(from: T[]): T => from[Math.floor(Math.random() * from.length)]!;
export const freshName = (): string => { const left = NAMES.filter((n) => ![...people.values()].some((p) => p.name === n)); return left.length ? any(left) : `${any(NAMES)} ${people.size + 1}`; };
/** How it talks: one of a few ways, or the user's own words. */
export function toneField(is: () => string, set: (to: string) => void, enter: () => void = () => {}): HTMLElement[] {
    const own = h("input", { type: "text", spellcheck: "false", value: is(), maxlength: "160", "aria-label": "Its personality", placeholder: "Or in your own words", oninput: () => { set(own.value.trim()); mark(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); enter(); } } }) as HTMLInputElement, tones = h("div.chips");
    const mark = (): void => fill(tones, Object.values(TONES).map((x) => h("button.chip", { type: "button", class: x.text === is() ? "on" : "", "aria-pressed": String(x.text === is()), onclick: () => { set(own.value = x.text); mark(); } }, x.name)));
    mark();
    return [tones, own];
}
export function agent(who: Person | null = null, idea: Idea | null = null, brought: Brought | null = null): void {
    const runs = usual() ?? { harness: harnesses[0]!.id, model: "default" }, program = brought?.harness ?? runs.harness;
    const taken = idea && [...people.values()].some((p) => p.species === idea.body[0] && p.coat === idea.body[1]), look = who ?? (idea && !taken ? { species: idea.body[0], coat: idea.body[1] } : anyBody(program));
    const d = { species: look.species, coat: look.coat, name: who?.name ?? (brought?.name || freshName()), harness: who?.harness ?? program, model: who?.model ?? (!brought?.harness && lentOf(runs.model) ? runs.model : "default"), job: idea && !idea.project ? idea.job : "", personality: idea ? TONES[idea.tone].text : "", always: !!idea?.always, folder: brought?.folder ?? null as string | null, ownMemory: !!brought };
    const into = new Set<string>();

    const go = h("button.btn.main", { onclick: () => (who ? save() : void create()) }) as HTMLButtonElement;
    const label = (): void => { go.textContent = who ? "Save" : `Say hello to ${d.name || "it"}`; go.disabled = !d.name || (!who && !brought && !d.job); go.title = go.disabled ? "What's its role?" : ""; };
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
            h("button.dress.another", { type: "button", title: "Have another one drawn…", "aria-label": "Have another one drawn", onclick: () => (who ? around.draft(who.id, "I'd like you to look like ") : around.draft("new", "Draw me a mascot that looks like ")) }, icon("brush", 19)));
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
    const drawAlong = (): void => { along.hidden = !known || !d.folder || d.ownMemory; if (known) along.textContent = `${known.from} has worked there. ${known.many ? `The ${known.many === 1 ? "thing" : `${known.many} things`} it remembers` : "What it remembers"} will be copied into its memory.`; };
    const drawFolder = (): void => { fill(folder, folderChip(d.folder, (f) => { d.folder = f; known = null; if (f) void ask.movesIn(f).then((b) => { if (d.folder === f) { known = b.known; drawAlong(); } }); if (f && !d.job) { d.job = job.value = f.split(/[\\/]/).filter(Boolean).pop() ?? ""; label(); } drawFolder(); })); drawAlong(); };
    const drawModel = (): void => fill(model, modelChip(d, (x) => { Object.assign(d, x); dress(); drawModel(); }));
    const drawRooms = (): void => fill(where, [...rooms.values()].map((r) => h("button.chip", { type: "button", class: into.has(r.id) ? "on" : "", "aria-pressed": String(into.has(r.id)), onclick: () => { if (!into.delete(r.id)) into.add(r.id); drawRooms(); } }, r.name)));
    dress(); drawFolder(); drawModel(); drawRooms(); label();

    const works = field("Works on", folder, along);
    fill(form, h("div.dress-side", h("div.dress-frame", stage, surprise), species, coats),
        h("div.dress-main", field("Name", name), who ? h("p.dim", "Its role, its personality and its memory stay as they are.") : [
            brought ? field("Its folder", h("p.its-folder", d.folder), h("p.dim", brought.says.length ? `It reads ${list(brought.says)} there each time it wakes up, as it did before. Nothing in there is changed.` : "There's nothing there that it would read by itself when it wakes up. Is it the right one?", brought.there.length ? ` ${list(brought.there)} ${brought.there.length > 1 ? "work" : "works"} there already.` : "")) : null,
            idea?.project ? works : null, field(brought ? "In a few words, for the others" : "Role", job), brought ? field("Memory", choice<boolean>([[true, "Its own way, as before"], [false, "Agorable keeps it"]], d.ownMemory, (v) => { d.ownMemory = v; drawAlong(); }), along) : field("Personality", ...tones),
            field("Awake", choice<boolean>([[false, "When needed"], [true, "All the time"]], d.always, (v) => { d.always = v; })),
            idea?.project || brought ? null : works, rooms.size ? field("Rooms", where) : null, field("Runs on", model)]));
    open(who ? `Another ${who.name}` : brought ? "One that moves in" : people.size ? "New assistant" : "Your first assistant", form, [who || !people.size ? null : h("button.btn.to-ideas", { onclick: ideas }, icon("reply", 14), "Ideas"), h("span.grow"), cancel(), go], { width: 660, cls: "wide" });

    function save(): void { ask.change(who!.id, { name: d.name, species: d.species, coat: d.coat }); close(); }
    async function create(): Promise<void> {
        go.disabled = true;
        const id = await ask.hatch({ ...d, role: idea?.brief ?? "" });
        for (const r of into) ask.join(r, id);
        if (d.always) ask.wake(id);
        close();
        home.show(id);
    }
}

export function letGo(p: Assistant): void {
    open(`Let ${p.name} go?`, h("p", `Its folder goes to the ${mac ? "Trash" : "recycle bin"}, with its instructions, its memory and what you said to each other. ${p.folder ? `Nothing in ${p.folder} is touched. ` : ""}If it's only in the way, unpin it: it stays asleep, and out of the list.`),
        [h("button.btn", { onclick: close, data: { first: "" } }, "Keep it"), h("button.btn.danger", { onclick: () => { close(); ask.letGo(p.id); } }, `Let ${p.name} go`)], { width: 430 });
}

// ---------- a room, new or not ----------

export function room(r: RoomInfo | null = null): void {
    const d = { name: r?.name ?? "", about: r?.about ?? "", scene: r?.scene ?? any(Object.keys(scenes)), color: r?.color ?? freshColor([...rooms.values()]) }, inside = new Set(r?.members), room = r?.id ?? "";
    // (those it has, and those that were drawn since and that it may get)
    const drawn = (): Drawing[] => (rooms.get(room) ?? r)?.drawn ?? [], pictures = (): Drawing[] => [...new Map([...places(), ...drawn(), ...easel.tried(room, d.scene)].map((x) => [x.id, x])).values()];
    const go = h("button.btn.main", { onclick: () => void done() }, r ? "Save" : "Create") as HTMLButtonElement;
    const text = (key: "name" | "about", props: Record<string, unknown>): HTMLElement => h("input", { type: "text", spellcheck: "false", value: d[key], oninput: (e: Event) => { d[key] = (e.target as HTMLInputElement).value.trim(); go.disabled = !d.name; }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing && d.name) void done(); }, ...props });
    const row = h("div.pick-row"), views = h("div.views");
    const drawPeople = (): void => fill(row, [...people.values()].sort((a, b) => Number(r?.members.includes(b.id)) - Number(r?.members.includes(a.id)) || a.name.localeCompare(b.name)).map((p) => h("button.pick", { type: "button", title: `${p.job}${awake(p) ? "" : " (asleep)"}`, class: inside.has(p.id) ? "on" : "", "aria-pressed": String(inside.has(p.id)), onclick: () => { if (!inside.delete(p.id)) inside.add(p.id); drawPeople(); } }, tile(p, 38, awake(p) ? "idle" : "asleep"), p.name)));
    const mark = (): void => { for (const b of views.querySelectorAll<HTMLElement>("[data-id]")) { const on = b.dataset.id === d.scene; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); } };
    const pick = (id: string, name: string, title: string): HTMLElement => h("button.view-pick", { type: "button", title, data: { id }, onclick: () => { d.scene = id; mark(); } }, view(id, d.color), h("span", name));
    const drawViews = (): void => { redraws(views, () => fill(views, Object.entries(scenes).map(([id, s]) => pick(id, s.name, s.about ?? s.name)), pictures().map((x) => pick(know(x), x.name, x.words || x.name)),
        h("button.view-pick.draws", { type: "button", onclick: () => turn(true) }, h("span.view", easel.busy(room) ? h("i.dots3") : icon("brush", 22)), h("span", easel.busy(room) ? "Being drawn…" : "Draw me one…")))); mark(); };
    drawPeople();
    drawViews();
    go.disabled = !d.name;
    const title = r ? r.name : "A new room", form = h("div.room", h("div.room-top", field("Name", text("name", { placeholder: "Garden", maxlength: "30", "aria-label": "Name" })), field("What it's about", text("about", { placeholder: "Who does what, and when it rains", maxlength: "120", "aria-label": "What it's about" }))),
        people.size ? field("Who's in it", row, h("p.dim", "Those who are awake read all that's said here. The others don't, until somebody wakes them up.")) : null, field("Its picture", views));
    const pages = h("div", form), foot = [r ? h("button.btn.quiet-danger", { onclick: () => remove(r) }, icon("trash", 14), "Delete the room") : null, h("span.grow"), cancel(), go], el = open(title, pages, foot, { width: 660 }), off = easel.follow(room, () => { if (!paper) drawViews(); });
    sheet!.off = () => { off(); paper?.dispose(); };
    paint(el, d.color);

    /** The easel, or back to the rest. */
    let paper: easel.Easel | null = null;
    function turn(to: boolean): void {
        const says = to ? "Draw me a background" : title;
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
        const now = { ...d, drawn: [...drawn(), ...easel.tried(room, d.scene).filter((x) => x.id === d.scene)] }, id = r?.id ?? await ask.open({ ...now, members: [...inside] });
        if (!r) easel.made(id);
        if (r) {
            ask.changeRoom(id, now);
            for (const p of people.keys()) if (inside.has(p) !== r.members.includes(p)) (inside.has(p) ? ask.join : ask.leave)(id, p);
        }
        close();
        home.show(roomKey(id));
    }
}
export function clear(where: string, name: string): void {
    open(`Clear ${name}?`, h("p", `What was said there goes to the ${mac ? "Trash" : "recycle bin"}. ${where.startsWith("room:") ? "Those who are awake still know what they've read." : "What it wrote in its memory stays."}`),
        [h("button.btn", { onclick: close, data: { first: "" } }, "Keep it"), h("button.btn.danger", { onclick: () => { close(); ask.clear(where); } }, "Clear it")], { width: 420 });
}
export function dropChat(c: Chat): void {
    open("Delete this chat?", h("p", `“${c.title}” goes to the ${mac ? "Trash" : "recycle bin"}, with all that was said in it.`),
        [h("button.btn", { onclick: close, data: { first: "" } }, "Keep it"), h("button.btn.danger", { onclick: () => { close(); ask.dropChat(c.id); } }, "Delete it")], { width: 420 });
}
function remove(r: RoomInfo): void {
    open(`Delete ${r.name}?`, h("p", `What was said there goes to the ${mac ? "Trash" : "recycle bin"}. Those who were in it stay, with what they remember.`),
        [h("button.btn", { onclick: close, data: { first: "" } }, "Keep it"), h("button.btn.danger", { onclick: () => { close(); ask.closeRoom(r.id); } }, "Delete it")], { width: 420 });
}

// ---------- what was added ----------

/** back: where that was asked for, when it's a sheet too. */
export function turnOn(x: ExtensionInfo, back?: () => void): void {
    if (x.wrong) { ask.againExtension(x.id); return; }
    const over = back ?? close;
    open(`Turn ${x.name} on?`, extensions.agrees(x), [h("button.btn", { onclick: over }, back ? "Back" : "Not now"), h("button.btn", { onclick: () => bridge.openFolder("extension", x.id) }, "Look inside"), h("button.btn.main", { data: { first: "" }, onclick: () => { ask.turnExtension(x.id, true, x.wants); over(); } }, "Turn it on")], { width: 460 });
}
export function removeExtension(x: ExtensionInfo): void {
    open(`Remove ${x.name}?`, h("p", `Its folder goes to the ${mac ? "Trash" : "recycle bin"}, with all that it kept. If it's only in the way, turn it off.`),
        [h("button.btn", { onclick: close, data: { first: "" } }, "Keep it"), h("button.btn.danger", { onclick: () => { close(); ask.removeExtension(x.id); } }, "Remove it")], { width: 420 });
}

// ---------- at set times ----------

const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** What it has to do at some time of the day, and on which days. */
export function atTime(p: Person, was: Time | null = null): void {
    const id = was?.id ?? crypto.randomUUID(), others = p.times.filter((t) => t.id !== id);
    let days = was?.days.length ? [...was.days] : [...WEEK];
    const at = h("input", { type: "time", required: "true", value: was?.at ?? "08:00", "aria-label": "Time", oninput: () => check() }) as HTMLInputElement;
    const what = h("textarea", { rows: "3", "aria-label": "What it has to do", placeholder: "Look at what's due this week, and tell me if there's anything.", data: { first: "" }, oninput: () => check() }) as HTMLTextAreaElement;
    const row = h("div.week", { role: "group", "aria-label": "Days" }), said = h("p.dim.time-said"), go = h("button.btn.main", { onclick: () => { ask.change(p.id, { times: [...others, now()] }); close(); } }, was ? "Save" : "Set it") as HTMLButtonElement;
    const now = (): Time => ({ id, at: at.value, days: days.length === 7 ? [] : [...days].sort(), what: what.value.trim() });
    const draw = (): void => fill(row, WEEK.map((d) => h("button.day", { type: "button", "aria-label": DAYS[d], "aria-pressed": String(days.includes(d)), class: days.includes(d) ? "on" : "", onclick: () => { days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]; draw(); check(); } }, DAYS[d]!.slice(0, 2))));
    const check = (): void => {
        const t = now(), next = at.value && days.length ? nextDue(t, Date.now()) : null;
        go.disabled = !isTime(t) || !days.length;
        said.textContent = next ? `The next one is ${ahead(next)}. If Agorable isn't running then, it's done as soon as it is.` : days.length ? "" : "Pick a day at least.";
    };
    what.value = was?.what ?? "";
    draw();
    check();
    open(`At a set time: ${p.name}`, h("div", field("What it has to do", what), h("div.time-line", field("At", at), field("On", row)), said),
        [was ? h("button.btn.take-away", { onclick: () => { ask.change(p.id, { times: others }); close(); } }, "Remove it") : null, cancel(), go], { width: 480 });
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
    } }, self ? "Save" : "Open it") as HTMLButtonElement;
    draw();
    open(self ? "This Agorable" : "Another Agorable", h("div", self ? null : h("p.dim.lead", "It runs next to this one, with a folder, assistants, rooms and settings of its own. Neither knows about the other."), field("Name", name), field("Owl", row), wrong), [h("button.btn", { onclick: settingsSheet }, "Back"), go], { width: 440 });
}

/** The keys that ask something from any program: what they are, and others. */
let bound: "none" | "ours" | "taken" = "ours";
function keysField(): HTMLElement {
    const { askKeys } = settings, el = h("button.btn.small.keys", { type: "button", title: "Others, or none", onclick: () => record() }, askKeys ? written(askKeys, mac) : "None") as HTMLButtonElement;
    function record(): void {
        el.classList.add("on");
        fill(el, "Press them, or Delete for none");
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

/** Models that don't come with one of those programs. */
function models(row: (name: string, note: string | null, end: Node | null) => HTMLElement): (HTMLElement | null)[] {
    const here = sources.filter((s) => s.here && !s.added), added = sources.filter((s) => s.added), many = (s: SourceInfo): string => { const n = s.models.filter((m) => m.tools && !m.away).length; return `${s.name} ${s.on ? `has ${n || "no"} model${n === 1 ? "" : "s"} that can use tools` : "isn't running"}`; };
    return [
        here.length ? row("On this computer", `${list(here.map(many))}. What's said to those goes nowhere else`, h("div.chips", here.filter((s) => !s.on && s.starts).map((s) => starter(s)))) : null,
        here.some((s) => s.models.length) ? row("What those keep in mind", "Of a conversation, in tokens. More takes more memory, and is slower", choice<number>([[16_384, "16,000"], [32_768, "32,000"], [65_536, "64,000"], [131_072, "128,000"]], settings.room, (room) => ask.set({ room }))) : null,
        row("Other services", added.length ? null : "With an address and a key: models that are paid by the word, or on another computer", h("div.chips", added.map((s) => h("button.btn.small", { title: s.at, onclick: () => sourceSheet(s, settingsSheet) }, s.speaks.length ? null : icon("warn", 13), s.name)), h("button.btn.small", { onclick: () => sourceSheet(null, settingsSheet) }, icon("plus", 13), "Add"))),
    ];
}

declare const VERSION: string, HOMEPAGE: string;   // (see build.mjs)
let next: { home: string; title: string; owl: string }[] = [];
let starts: boolean | null = null, within: boolean | null = null;
export function settingsSheet(): void {
    const body = h("div.set-main"), row = (name: string, note: string | null, end: Node | null): HTMLElement => h("div.set-row", { data: { id: name } }, h("span", h("b", name), note ? h("small", note) : null), end);
    const draw = (): void => redraws(body, () => fill(body,
        row("Look", null, choice<Settings["look"]>([["system", "As the system"], ["light", "Light"], ["dark", "Dark"]], settings.look, (look) => ask.set({ look }))),
        row(installed().length ? "Assistants and chats run on" : "Something to run on", installedNames() || missingNames(), h("button.btn.small", { onclick: (e: MouseEvent) => toGet(near(e, { right: true })) }, installed().length ? "Something else" : "Where to get it")),
        ...models(row),
        installed().length > 1 || sources.some((s) => s.by.length) ? row("New chats run on", "New assistants run on the same program. Each one can have another", modelChip(usual()!, (x) => ask.set({ chatsOn: x.harness, chatsModel: x.model }))) : null,
        row("Before they do something", "For the assistants that have nothing else on their card", permissionsChip(settings.permissions, (p) => ask.set({ permissions: p ?? "auto" }))),
        row("A chat can offer to become an assistant", "Once, when you've told it things that you'd have to say again", choice<boolean>([[true, "Yes"], [false, "No"]], settings.offers, (offers) => ask.set({ offers }))),
        row("Tell me", "When the window isn't in front", choice<Settings["tell"]>([["mine", "What's for me"], ["all", "Everything"], ["nothing", "Nothing"]], settings.tell, (tell) => ask.set({ tell }))),
        settings.tell === "nothing" ? null : row("How I'm told", settings.visits ? `They come out near the clock, say it, and go back in. “Do not disturb” doesn't stop them${settings.tell === "all" ? ", and what's said in a room is still a notification" : ""}` : null, choice<boolean>([[false, "With a notification"], [true, "In person"]], settings.visits, (visits) => ask.set({ visits }))),
        settings.tell === "nothing" ? null : row("With a sound", null, choice<boolean>([[true, "Yes"], [false, "No"]], settings.sound, (sound) => ask.set({ sound }))),
        row("Ask something from any program", bound === "taken" ? "Another program has those keys: choose others" : "In a line of its own, over whatever you're doing", keysField()),
        row("On the desktop", "How big they are, once they're out of the window", choice<number>([[2, "Small"], [3, "Medium"], [4, "Big"]], settings.size, (size) => ask.set({ size }))),
        row("When I close the window", mac ? null : "Agorable stays next to the clock, or not", choice<boolean>([[true, "Everybody stays at work"], [false, "Quit"]], settings.stays, (stays) => ask.set({ stays }))),
        starts === null ? null : row("Start with the computer", "Without opening its window", choice<boolean>([[true, "Yes"], [false, "No"]], starts, (on_) => { starts = on_; void bridge.starts(on_); })),
        within === null ? null : row("The “agorable” command", "For your scripts, in any terminal", choice<boolean>([[true, "Yes"], [false, "No"]], within, (yes) => { within = yes; bridge.within(yes).catch(() => { within = !yes; draw(); }); })),
        row("Where everything is", root, h("button.btn.small", { onclick: () => bridge.openFolder("home") }, icon("folder", 14), "Open")),
        row("Another Agorable", next.length ? null : "For work, or to try things in. With a folder and assistants of its own", h("div.chips", next.map((o) => h("button.btn.small.other", { title: o.home, onclick: () => void bridge.openOther(o.home) }, owl(o.owl), o.title || "Agorable")), h("button.btn.small", { onclick: () => agorable(false) }, icon("plus", 13), "New"))),
        settings.title || next.length ? row("This one", "Its name, and the colour of its owl", h("button.btn.small", { onclick: () => agorable(true) }, owl(), settings.title || "Agorable")) : null,
        ...extensions.rows(),
        h("p.version", `Agorable ${VERSION}. It's free, and so is its `, h("a", { href: HOMEPAGE, target: "_blank" }, "source code"), ".")));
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
