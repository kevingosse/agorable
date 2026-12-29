// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The few forms: somebody new, or another name and body; a room and its settings; letting somebody go; and the settings.

import { ahead, fill, h, icon, list, menu, near, paint } from "./dom.ts";
import type { Items } from "./dom.ts";
import * as extensions from "./extensions.ts";
import * as home from "./home.ts";
import { TONES, WHAT, ideas as unused, ideaTile } from "./ideas.ts";
import type { Idea } from "./ideas.ts";
import { OWLS } from "../shared/owl.ts";
import { accentOf, choices, owl, scenes, standing, still, tile, view } from "./look.ts";
import { ask, awake, bridge, harnesses, home as root, mac, on, people, rooms, settings, signed } from "./state.ts";
import type { Person } from "./state.ts";
import type { Assistant, Brought, ExtensionInfo, Permissions, RoomInfo, Settings, Time } from "../shared/types.ts";
import { DAYS, isTime, nextDue } from "../shared/times.ts";
import { roomKey } from "../shared/types.ts";

// ---------- a dialog ----------

let sheet: { wrap: HTMLElement; from: Element | null; off?: () => void } | null = null;
function open(title: string, body: HTMLElement, buttons: (HTMLElement | null)[], { width = 560, cls = "" } = {}): HTMLElement {
    close();
    const el = h("div.sheet", { class: cls, role: "dialog", "aria-modal": "true", "aria-label": title, style: { width: `${width}px` } }, h("h2", title), body, h("footer.sheet-foot", buttons));
    const wrap = h("div.sheet-wrap", { onpointerdown: (e: Event) => { if (e.target === wrap) close(); } }, el);
    sheet = { wrap, from: document.activeElement };
    document.body.append(wrap);
    // (Tab stays in the dialog)
    document.querySelector<HTMLElement>(".window")!.inert = true;
    const first = el.querySelector<HTMLElement>("[data-first]") ?? el.querySelector<HTMLElement>("input");
    first?.focus({ preventScroll: true });
    if (first instanceof HTMLInputElement) first.select();
    return el;
}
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
const cancel = (): HTMLElement => h("button.btn", { onclick: close }, "Cancel");
function choice<T>(options: [T, string][], value: T, change: (v: T) => void): HTMLElement {
    const el = h("div.seg", { role: "radiogroup" }), draw = (): void => fill(el, options.map(([v, name]) => h("button", { type: "button", role: "radio", "aria-checked": String(v === value), class: v === value ? "on" : "", onclick: () => { value = v; draw(); change(v); } }, name)));
    draw();
    return el;
}

/** The folder it works on, to change with a click. */
export function folderChip(folder: string | null, change: (folder: string | null) => void): HTMLElement {
    const others = [...new Set([...people.values()].flatMap((p) => p.folder ?? []))].filter((f) => f !== folder).slice(0, 6);
    const items = (): Items => [{ label: "Nothing in particular", note: "It has a folder of its own anyway", icon: "close", act: () => change(null) }, others.length ? "-" : null, ...others.map((f) => ({ label: f, icon: "folder" as const, act: () => change(f) })), "-",
        { label: "Another folder…", icon: "plus", act: () => { void bridge.pickFolder().then((f) => { if (f) change(f); }); } }];
    return h("button.chip.folder", { type: "button", title: folder ?? "", onclick: (e: MouseEvent) => menu(items(), near(e, { up: (e.currentTarget as HTMLElement).getBoundingClientRect().top > innerHeight * 0.6 })) }, icon("folder", 14), h("span", folder ?? "Nothing in particular"), icon("down", 12));
}
/** What it runs on. */
export function modelChip(d: { harness: string; model: string }, change: (x: { harness: string; model: string }) => void): HTMLElement {
    const x = harnesses.find((y) => y.id === d.harness), model = x?.models.find((m) => m.id === d.model)?.name ?? d.model;
    return h("button.chip", { type: "button", title: x?.version ? `${x.program} ${x.version}` : `${x?.program ?? d.harness} isn't on this computer`, onclick: (e: MouseEvent) => menu(harnesses.flatMap((y) => [{ title: y.version === null ? `${y.program}: not on this computer` : y.program }, ...y.models.map((m) => ({ label: m.name, check: y.id === d.harness && m.id === d.model, act: () => change({ harness: y.id, model: m.id }) }))]), near(e, { up: true })) },
        `${x?.name ?? d.harness}, ${model.toLowerCase() === "your usual model" ? "your usual model" : model}`, icon("down", 12));
}

/** Which account it runs on. */
export function accountChip(p: Person, change: (account: string | null) => void): HTMLElement {
    const mine = settings.accounts.filter((x) => x.harness === p.harness), who = (id: string): string => (signed[id] === null ? "Nobody's signed in" : signed[id] ?? "");
    return h("button.chip.account", { type: "button", onclick: (e: MouseEvent) => menu([{ label: "The usual one", note: who(p.harness), check: p.account === null, act: () => change(null) }, "-", ...mine.map((x) => ({ label: x.name, note: who(x.id), check: p.account === x.id, act: () => change(x.id) }))], near(e, { up: true, right: true })) },
        mine.find((x) => x.id === p.account)?.name ?? "The usual one", icon("down", 12));
}
/** Options and environment of its own. */
export function startedWith(p: Person): void {
    const program = harnesses.find((x) => x.id === p.harness)?.program ?? p.harness, wrong = h("p.wrong", { role: "alert" });
    const area = (label: string, value: string, placeholder: string): HTMLTextAreaElement => { const el = h("textarea.code", { rows: "4", spellcheck: "false", "aria-label": label, placeholder, oninput: () => { wrong.textContent = ""; } }) as HTMLTextAreaElement; el.value = value; return el; };
    const options = area("Options", p.options, "--effort high"), env = area("Environment", Object.entries(p.env).map(([k, v]) => `${k}=${v}`).join("\n"), "NAME=value");
    const save = async (): Promise<void> => {
        const all: Record<string, string> = {};
        for (const line of env.value.split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.trim())) {
            const i = line.indexOf("=");
            if (i < 1) { wrong.textContent = `“${line.trim()}” has no =. For one that's there and empty, that's ${line.trim()}=`; return; }
            all[line.slice(0, i).trim()] = line.slice(i + 1);
        }
        try { await ask.changing(p.id, { options: options.value.replace(/\s*\n\s*/g, " ").trim(), env: all }); close(); } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
    };
    open(`What ${p.name} is started with`, h("div", field("Options", options, h("p.dim", `Added to those that Agorable gives ${program}, as in a terminal.`)), field("Environment", env, h("p.dim", "One on each line. With nothing after =, it's there and empty.")), wrong), [cancel(), h("button.btn.main", { onclick: () => void save() }, "Save")]);
}

/** How much it asks. */
export const PERMISSIONS: Record<Permissions, { name: string; note: string }> = {
    auto: { name: "Decides by itself", note: "Each action is checked, and what looks risky is blocked" },
    edits: { name: "Asks, except for files", note: "It changes files where it works, and asks for the rest" },
    ask: { name: "Asks first", note: "Before it changes a file or runs a command" },
    never: { name: "Never asks", note: "Nothing is checked. What it breaks stays broken" },
};
export function permissionsChip(now: Permissions | null, change: (p: Permissions | null) => void, usual: Permissions | null = null): HTMLElement {
    return h("button.chip.permissions", { type: "button", title: PERMISSIONS[now ?? usual ?? "auto"].note, onclick: (e: MouseEvent) => menu([
        usual ? { label: "As in the settings", note: PERMISSIONS[usual].name, check: now === null, act: () => change(null) } : null, usual ? "-" : null,
        ...(Object.keys(PERMISSIONS) as Permissions[]).map((p) => ({ label: PERMISSIONS[p].name, note: PERMISSIONS[p].note, check: now === p, danger: p === "never", act: () => change(p) }))], near(e, { up: (e.currentTarget as HTMLElement).getBoundingClientRect().top > innerHeight * 0.5, right: true })) },
        PERMISSIONS[now ?? usual ?? "auto"].name, icon("down", 12));
}

// ---------- somebody new; or another name and body for somebody who's there ----------

/** What one could be for. For most people that's the whole question. */
export function ideas(): void {
    if (!people.size) return home.show("new");
    open("New assistant", h("div", h("p.dim.lead", WHAT), h("div.ideas", unused().map((x) => ideaTile(x, (i) => agent(null, i))),
        h("button.idea.own-idea", { type: "button", data: { first: "" }, onclick: () => agent() }, h("span.idea-mark", icon("plus", 18)), h("span", h("b", "Something else"), h("small", "Say what it's for, the rest can come later"))), bringTile())), [cancel()], { width: 720 });
}

/** For those who had assistants before Agorable. */
export const brings = (): void => { void bridge.pickFolder().then(async (f) => { if (f) agent(null, null, await ask.movesIn(f)); }); };
const bringTile = (): HTMLElement => h("button.idea.own-idea.brings", { type: "button", onclick: brings }, h("span.idea-mark", icon("folder", 18)), h("span", h("b", "One that you have already"), h("small", "It has a folder with its instructions. It moves in as it is")));

const NAMES = ["Juniper", "Biscuit", "Olive", "Pip", "Saffron", "Noodle", "Pebble", "Sorrel", "Tofu", "Waffle", "Clementine", "Pixel", "Fig", "Marlow", "Bean", "Clover"];
const any = <T>(from: T[]): T => from[Math.floor(Math.random() * from.length)]!;
const freshName = (): string => { const left = NAMES.filter((n) => ![...people.values()].some((p) => p.name === n)); return left.length ? any(left) : `${any(NAMES)} ${people.size + 1}`; };
function freshBody(harness: string): { species: string; coat: string } {
    const all = choices(harness).flatMap((s) => s.coats.map((c) => ({ species: s.id, coat: c.id }))), left = all.filter((b) => ![...people.values()].some((p) => p.species === b.species && p.coat === b.coat));
    return any(left.length ? left : all);
}

export function agent(who: Person | null = null, idea: Idea | null = null, brought: Brought | null = null): void {
    const runs = harnesses.find((x) => x.version !== null) ?? harnesses[0]!;
    const taken = idea && [...people.values()].some((p) => p.species === idea.body[0] && p.coat === idea.body[1]), look = who ?? (idea && !taken ? { species: idea.body[0], coat: idea.body[1] } : freshBody(runs.id));
    const d = { species: look.species, coat: look.coat, name: who?.name ?? (brought?.name || freshName()), harness: who?.harness ?? runs.id, model: who?.model ?? "default", job: idea && !idea.project ? idea.job : "", personality: idea ? TONES[idea.tone].text : "", always: !!idea?.always, folder: brought?.folder ?? null as string | null, ownMemory: !!brought };
    const into = new Set<string>();

    const go = h("button.btn.main", { onclick: () => (who ? save() : void create()) }) as HTMLButtonElement;
    const label = (): void => { go.textContent = who ? "Save" : `Say hello to ${d.name || "it"}`; go.disabled = !d.name || (!who && !brought && !d.job); go.title = go.disabled ? "What's its role?" : ""; };
    const text = (key: "name" | "job" | "personality", props: Record<string, unknown>): HTMLInputElement => h("input", { type: "text", spellcheck: "false", value: d[key], oninput: (e: Event) => { d[key] = (e.target as HTMLInputElement).value.trim(); label(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing) go.click(); }, ...props }) as HTMLInputElement;

    // its body
    const stage = h("div.dress-stage"), species = h("div.dress-row"), coats = h("div.dress-row.coats"), form = h("div.new-agent");
    const dress = (): void => {
        const all = choices(d.harness), mine = all.find((s) => s.id === d.species) ?? all[0]!;
        if (mine.id !== d.species) Object.assign(d, { species: mine.id, coat: mine.coats[0]!.id });
        fill(species, all.map((s) => h("button.dress", { type: "button", class: d.species === s.id ? "on" : "", title: s.label, "aria-label": s.label, onclick: () => { d.species = s.id; d.coat = s.coats[0]!.id; dress(); } }, h("img.face", { src: still(s.id, d.species === s.id ? d.coat : s.coats[0]!.id).url, alt: "", width: "34", height: "34" }))));
        fill(coats, mine.coats.map((c) => h("button.coat", { type: "button", class: d.coat === c.id ? "on" : "", title: c.id, "aria-label": c.id, style: { "--c": c.accent }, onclick: () => { d.coat = c.id; dress(); } })));
        fill(stage, standing(d, "idle", 5));
        paint(form, accentOf(d.species, d.coat));
    };
    const name = text("name", { maxlength: "18", "aria-label": "Name", data: who ? { first: "" } : {} });
    const surprise = h("button.icon-btn.surprise", { type: "button", title: "Surprise me", "aria-label": "Surprise me", onclick: () => { Object.assign(d, freshBody(d.harness)); if (!who && !brought) { d.name = name.value = freshName(); label(); } dress(); } }, icon("dice", 17));

    // its role first: everything else has a sensible answer already
    const job = text("job", { maxlength: "60", "aria-label": "Its role", placeholder: idea?.project ? "The tide tables" : "Taxes and papers", data: who ? {} : { first: "" } });
    const own = text("personality", { maxlength: "160", "aria-label": "Its personality", placeholder: "Or in your own words" }), tones = h("div.chips");
    const mark = (): void => fill(tones, Object.values(TONES).map((x) => h("button.chip", { type: "button", class: x.text === d.personality ? "on" : "", "aria-pressed": String(x.text === d.personality), onclick: () => { d.personality = own.value = x.text; mark(); } }, x.name)));
    own.addEventListener("input", mark);
    const folder = h("div"), model = h("div.chips"), where = h("div.chips");
    const drawFolder = (): void => fill(folder, folderChip(d.folder, (f) => { d.folder = f; if (f && !d.job) { d.job = job.value = f.split(/[\\/]/).filter(Boolean).pop() ?? ""; label(); } drawFolder(); }));
    const drawModel = (): void => fill(model, modelChip(d, (x) => { Object.assign(d, x); dress(); drawModel(); }));
    const drawRooms = (): void => fill(where, [...rooms.values()].map((r) => h("button.chip", { type: "button", class: into.has(r.id) ? "on" : "", "aria-pressed": String(into.has(r.id)), onclick: () => { if (!into.delete(r.id)) into.add(r.id); drawRooms(); } }, r.name)));
    dress(); mark(); drawFolder(); drawModel(); drawRooms(); label();

    const works = field("Works on", folder);
    fill(form, h("div.dress-side", h("div.dress-frame", stage, surprise), species, coats),
        h("div.dress-main", field("Name", name), who ? h("p.dim", "Its role, its personality and its memory stay as they are.") : [
            brought ? field("Its folder", h("p.its-folder", d.folder), h("p.dim", brought.says.length ? `It reads ${list(brought.says)} there each time it wakes up, as it did before. Nothing in there is changed.` : "There's nothing there that it would read by itself when it wakes up. Is it the right one?", brought.there.length ? ` ${list(brought.there)} ${brought.there.length > 1 ? "work" : "works"} there already.` : "")) : null,
            idea?.project ? works : null, field(brought ? "In a few words, for the others" : "Role", job), brought ? field("Memory", choice<boolean>([[true, "Its own way, as before"], [false, "Agorable keeps it"]], d.ownMemory, (v) => { d.ownMemory = v; })) : field("Personality", tones, own),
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

const COLORS = ["#4E73D2", "#A889CE", "#E59572", "#6DB594", "#C99A3C", "#D4506A"];

export function room(r: RoomInfo | null = null): void {
    const d = { name: r?.name ?? "", about: r?.about ?? "", scene: r?.scene ?? any(Object.keys(scenes)), color: r?.color ?? COLORS.find((c) => ![...rooms.values()].some((x) => x.color === c)) ?? any(COLORS) }, inside = new Set(r?.members);
    const go = h("button.btn.main", { onclick: () => void done() }, r ? "Save" : "Create") as HTMLButtonElement;
    const text = (key: "name" | "about", props: Record<string, unknown>): HTMLElement => h("input", { type: "text", spellcheck: "false", value: d[key], oninput: (e: Event) => { d[key] = (e.target as HTMLInputElement).value.trim(); go.disabled = !d.name; }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing && d.name) void done(); }, ...props });
    const row = h("div.pick-row"), views = h("div.views");
    const drawPeople = (): void => fill(row, [...people.values()].sort((a, b) => Number(r?.members.includes(b.id)) - Number(r?.members.includes(a.id)) || a.name.localeCompare(b.name)).map((p) => h("button.pick", { type: "button", title: `${p.job}${awake(p) ? "" : " (asleep)"}`, class: inside.has(p.id) ? "on" : "", "aria-pressed": String(inside.has(p.id)), onclick: () => { if (!inside.delete(p.id)) inside.add(p.id); drawPeople(); } }, tile(p, 38, awake(p) ? "idle" : "asleep"), p.name)));
    const drawViews = (): void => fill(views, Object.entries(scenes).map(([id, s]) => h("button.view-pick", { type: "button", title: s.about ?? s.name, class: id === d.scene ? "on" : "", "aria-pressed": String(id === d.scene), onclick: () => { d.scene = id; for (const b of views.children) { const on = b === views.children[Object.keys(scenes).indexOf(id)]; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); } } }, view(id, d.color), h("span", s.name))));
    drawPeople();
    drawViews();
    go.disabled = !d.name;
    const el = open(r ? r.name : "A new room", h("div.room", h("div.room-top", field("Name", text("name", { placeholder: "Garden", maxlength: "30", "aria-label": "Name" })), field("What it's about", text("about", { placeholder: "Who does what, and when it rains", maxlength: "120", "aria-label": "What it's about" }))),
        people.size ? field("Who's in it", row, h("p.dim", "Those who are awake read all that's said here. The others don't, until somebody wakes them up.")) : null, field("Its picture", views)),
        [r ? h("button.btn.quiet-danger", { onclick: () => remove(r) }, icon("trash", 14), "Delete the room") : null, h("span.grow"), cancel(), go], { width: 660 });
    paint(el, d.color);

    async function done(): Promise<void> {
        go.disabled = true;
        const id = r?.id ?? await ask.open({ ...d, members: [...inside] });
        if (r) {
            ask.changeRoom(id, d);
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
function remove(r: RoomInfo): void {
    open(`Delete ${r.name}?`, h("p", `What was said there goes to the ${mac ? "Trash" : "recycle bin"}. Those who were in it stay, with what they remember.`),
        [h("button.btn", { onclick: close, data: { first: "" } }, "Keep it"), h("button.btn.danger", { onclick: () => { close(); ask.closeRoom(r.id); } }, "Delete it")], { width: 420 });
}

// ---------- what was added ----------

export function turnOn(x: ExtensionInfo): void {
    if (x.wrong) { ask.againExtension(x.id); return; }
    open(`Turn ${x.name} on?`, extensions.agrees(x), [h("button.btn", { onclick: settingsSheet }, "Back"), h("button.btn", { onclick: () => bridge.openFolder("extension", x.id) }, "Look inside"), h("button.btn.main", { data: { first: "" }, onclick: () => { ask.turnExtension(x.id, true); settingsSheet(); } }, "Turn it on")], { width: 460 });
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

// The usual account, and the others there may be.
function accounts(harness: string): HTMLElement[] {
    const mine = settings.accounts.filter((x) => x.harness === harness), who = (id: string): string => (signed[id] === null ? "Nobody's signed in" : signed[id] ?? "");
    const one = (id: string, name: string, more: Items): HTMLElement => h("div.set-row.account-row", h("span", h("b", name), h("small", who(id))), signed[id] === null ? h("button.btn.small.main", { onclick: () => signIn(id, name) }, "Sign in") : null,
        h("button.icon-btn", { "aria-label": `More about ${name}`, onclick: (e: MouseEvent) => menu([{ label: signed[id] === null ? "Sign in…" : "Sign in again…", icon: "reply", act: () => signIn(id, name) }, ...more], near(e, { right: true })) }, icon("dots", 16)));
    return [
        ...(mine.length ? [one(harness, "The usual account", [])] : signed[harness] === null ? [one(harness, "Your account", [])] : []),
        ...mine.map((x) => one(x.id, x.name, [
            { label: "Another name…", icon: "pencil", act: () => account(harness, x) },
            { label: "Take it off the list", icon: "close", danger: true, act: () => ask.removeAccount(x.id) }])),
        h("div.set-row", h("span", h("b", mine.length ? "One more account" : "Another account"), h("small", "Each assistant can run on its own")), h("button.btn.small", { onclick: () => account(harness) }, icon("plus", 13), "Add")),
    ];
}
function account(harness: string, was: Settings["accounts"][number] | null = null): void {
    let folder: string | null = null;
    const name = h("input", { type: "text", maxlength: "30", spellcheck: "false", placeholder: "Work", value: was?.name ?? "", data: { first: "" }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing) go.click(); }, oninput: () => label() }) as HTMLInputElement;
    const go = h("button.btn.main", { onclick: () => void save() }) as HTMLButtonElement, label = (): void => { go.textContent = was ? "Save" : folder ? "Add it" : "Go on to sign in"; go.disabled = !name.value.trim(); };
    const where = h("div"), draw = (): void => { label(); fill(where, h("button.chip.folder", { type: "button", title: folder ?? "", onclick: (e: MouseEvent) => menu([{ label: "A new one", note: "You sign in next", act: () => { folder = null; draw(); } }, { label: "One that's on this computer…", note: "The folder that CLAUDE_CONFIG_DIR says", act: () => { void bridge.pickFolder().then((f) => { if (f) { folder = f; draw(); } }); } }], near(e)) }, h("span", folder ?? "A new one"), icon("down", 12))); };
    const save = async (): Promise<void> => {
        if (was) { ask.set({ accounts: settings.accounts.map((x) => (x.id === was.id ? { ...x, name: name.value.trim() } : x)) }); return settingsSheet(); }
        const id = await ask.addAccount({ harness, name: name.value.trim(), folder });
        if (folder) settingsSheet(); else signIn(id, name.value.trim());
    };
    draw();
    open(was ? "Another name" : "Another account", h("div", field("Name", name), was ? null : field("Account", where)), [h("button.btn", { onclick: settingsSheet }, "Back"), go]);
}
/** Signing in is between the user and the program, in a terminal of theirs. Here is what to type there. */
function signIn(id: string, name: string): void {
    const line = h("code.to-type"), said = h("p.dim.lead", { role: "status" }), again = !!signed[id];
    let looked = false;
    const look = (): void => { looked = true; said.textContent = ""; ask.whoIs(); };
    const copy = h("button.btn.small", { onclick: () => { void navigator.clipboard.writeText(line.textContent!); copy.textContent = "Copied"; } }, "Copy") as HTMLButtonElement;
    void ask.howToSignIn(id).then((what) => { line.textContent = what; });
    open(`Sign in: ${name}`, h("div", h("p.lead", "Open a terminal, and type this:"), h("div.type-this", line, copy), h("p.dim.lead", "Answer what it asks. Once it says that you're signed in, come back here."), said), [h("button.btn", { onclick: settingsSheet }, "Back"), h("button.btn.main", { onclick: look, data: { first: "" } }, "I've done that")]);
    const off = on("signed", () => {
        // (what isn't there isn't known: that's no yes)
        const who = signed[id];
        if (who && !again) settingsSheet(); else if (looked) said.textContent = who ? `Signed in: ${who}.` : who === null ? "Nobody's signed in there yet." : "The program doesn't say whether that worked.";
    });
    // (coming back from the terminal is enough)
    window.addEventListener("focus", look);
    sheet!.off = () => { off(); window.removeEventListener("focus", look); };
}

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

let next: { home: string; title: string; owl: string }[] = [];
let starts: boolean | null = null, within: boolean | null = null;
export function settingsSheet(): void {
    const body = h("div.set-main"), row = (name: string, note: string | null, end: Node | null): HTMLElement => h("div.set-row", h("span", h("b", name), note ? h("small", note) : null), end);
    const draw = (): void => fill(body,
        row("Look", null, choice<Settings["look"]>([["system", "As the system"], ["light", "Light"], ["dark", "Dark"]], settings.look, (look) => ask.set({ look }))),
        harnesses.map((x) => row(x.program, x.version === null ? "What assistants run on. It isn't on this computer" : `What assistants run on, with your own plan. Version ${x.version}`, x.version === null ? h("button.btn.small", { onclick: () => void ask.look() }, "Look again") : h("span.ok", icon("check", 14), "Ready"))),
        ...harnesses.filter((x) => x.accounts && x.version !== null).flatMap((x) => accounts(x.id)),
        row("Before they do something", "For the assistants that have nothing else on their card", permissionsChip(settings.permissions, (p) => ask.set({ permissions: p ?? "auto" }))),
        row("Tell me", "When the window isn't in front", choice<Settings["tell"]>([["mine", "What's for me"], ["all", "Everything"], ["nothing", "Nothing"]], settings.tell, (tell) => ask.set({ tell }))),
        settings.tell === "nothing" ? null : row("With a sound", null, choice<boolean>([[true, "Yes"], [false, "No"]], settings.sound, (sound) => ask.set({ sound }))),
        row("When I close the window", mac ? null : "Agorable stays next to the clock, or not", choice<boolean>([[true, "Everybody stays at work"], [false, "Quit"]], settings.stays, (stays) => ask.set({ stays }))),
        starts === null ? null : row("Start with the computer", "Without opening its window", choice<boolean>([[true, "Yes"], [false, "No"]], starts, (on_) => { starts = on_; void bridge.starts(on_); })),
        within === null ? null : row("The “agorable” command", "For your scripts, in any terminal", choice<boolean>([[true, "Yes"], [false, "No"]], within, (yes) => { within = yes; bridge.within(yes).catch(() => { within = !yes; draw(); }); })),
        row("Where everything is", root, h("button.btn.small", { onclick: () => bridge.openFolder("home") }, icon("folder", 14), "Open")),
        row("Another Agorable", next.length ? null : "For work, or to try things in. With a folder and assistants of its own", h("div.chips", next.map((o) => h("button.btn.small.other", { title: o.home, onclick: () => void bridge.openOther(o.home) }, owl(o.owl), o.title || "Agorable")), h("button.btn.small", { onclick: () => agorable(false) }, icon("plus", 13), "New"))),
        settings.title || next.length ? row("This one", "Its name, and the colour of its owl", h("button.btn.small", { onclick: () => agorable(true) }, owl(), settings.title || "Agorable")) : null,
        ...extensions.rows());
    draw();
    void bridge.starts().then((is) => { starts = is; draw(); });
    void bridge.others().then((all) => { next = all; draw(); });
    void bridge.within().then((is) => { within = is; draw(); }, () => {});
    open("Settings", body, [h("button.btn.main", { onclick: close, data: { first: "" } }, "Done")], { width: 560 });
    sheet!.off = on("cast signed extensions", (what) => { if (!what) draw(); });
    ask.whoIs();
}
