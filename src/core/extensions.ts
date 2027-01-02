// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's added to Agorable: one folder for each, that an assistant or the user made. resources/extension/GUIDE.md is the
// guide they have for it, and says what everything here means.
//
//   extensions/<id>/extension.json   its name, what it adds, and what it needs
//   extension-data/<id>/             what it keeps, and log.txt, with what went wrong
//   extensions.json                  which ones are on, and what the user agreed to
//
// Its pages run in the window, each in a frame of its own (ui/frames.ts). Its program, if it has one, runs here. Neither does
// more than what the user has agreed to, and when that isn't enough any more, the user is asked again. What it brings for
// assistants to run on is only described there: acp.ts makes a program like any other of that.

import type { ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { bare, isMeant } from "../shared/names.ts";
import { isSaid, SPOTS, whoseIs } from "../shared/types.ts";
import type { ExtensionInfo, Found, Looks, Row, Shows, Spot } from "../shared/types.ts";
import type { Bodies } from "../shared/looks.ts";
import type { Drawing } from "../shared/scene.ts";
import { agreed, asRunsOn, brought } from "./acp.ts";
import type { Runner, RunsOn, Wire } from "./acp.ts";
import type { Agora } from "./agora.ts";
import { guide } from "./drawing.ts";
import { readJson, writeJson } from "./files.ts";
import { configOf, insideOf } from "./listed.ts";
import { mascot, place } from "./mascots.ts";
import type { Programs } from "./programs.ts";
import { byLine, endAll, locate, piped, reason, whenOver } from "./running.ts";
import type { Tool } from "./server.ts";

/** What it can need, one word each. (ui/extensions.ts has what the user reads about them.) */
const NEEDS = ["people", "read", "talks", "post", "rooms", "write", "wake", "tasks", "notify"];
/** What each of its calls takes. */
const TAKES: Record<string, string | null> = { ready: null, people: "people", rooms: "read", read: "read", talk: "talks", post: "post", room: "rooms", send: "write", wake: "wake", sleep: "wake", stop: "wake", notify: "notify" };
const WAIT = 10 * 60_000, LOG = 512 * 1024, SHOWN = 200_000;
/** Of what it finds: that many, and only if it's there by then. The user is still typing. */
const FOUND = 8, SOON = 4000;
/** Mascots, and places: that many files of each. */
const MANY = 24;

interface Manifest extends Partial<Record<Spot, string>> { name: string; icon: string; what: string; style?: string; rows?: string; finds?: string; program?: string[]; tools: Tool[]; needs: string[]; sites: string[]; mascots: string[]; places: string[]; runsOn?: RunsOn }
interface Kept { on: boolean; agreed: string[]; by: string | null; no?: boolean; apart?: boolean; rooms?: string[] }
interface One {
    id: string;
    is: Manifest | null;
    looks: Pick<Looks, "mascots" | "places">;
    /** When what was read of it was saved. */
    saved: string;
    /** What it's called, also while its first file can't be read. */
    name: string;
    /** What's wrong with it, if anything is. */
    wrong: string | null;
    /** Another one each time it's loaded again. */
    version: number;
    count: number;
    rows: Row[];
    /** What it has found lately, that the user may click: which rows those were. */
    found: string[];
    shows: Shows | null;
    busy: string | null;
    program: Program | null;
    /** What it brings for assistants and chats to run on. */
    brings: Runner | null;
    /** When it was loaded, and when its program fell over: some do that all the time. */
    loads: number[];
    fell: number;
}

/** What its folder can be called: that's also its address in the window. */
const isId = (id: string): boolean => /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) && id.length <= 40;

/** What's in extension.json, or what's wrong with it, for whoever wrote it. */
export function manifest(dir: string): Manifest {
    let x: Record<string, unknown>;
    try { x = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8")) as Record<string, unknown>; } catch (err) { throw new Error(`extension.json can't be read: ${err instanceof Error ? err.message : String(err)}`); }
    const say = (what: string): never => { throw new Error(`extension.json: ${what}`); }, all = (key: string): string[] => { const v = x[key] ?? []; return Array.isArray(v) && v.every((s) => typeof s === "string") ? v as string[] : say(`"${key}" is a list of texts.`); };
    const its = (key: string, v: string): string => (path.isAbsolute(v) || v.split(/[\\/]/).includes("..") ? say(`"${key}" is the name of a file in its own folder.`) : fs.existsSync(path.join(dir, v)) ? v : say(`"${key}" is "${v}", and there's no such file.`));
    const file = (key: string): Record<string, string> => { const v = x[key]; return v === undefined ? {} : { [key]: its(key, typeof v === "string" ? v : "..") }; };
    const files = (key: string): string[] => { const v = [...new Set(all(key))]; return v.length > MANY ? say(`"${key}" has ${v.length} files, and there's room for ${MANY}.`) : v.map((f) => its(key, f)); };
    const name = typeof x.name === "string" ? x.name.trim() : "";
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,39}$/u.test(name)) say('"name" is letters, digits and spaces, 40 at most.');
    const needs = all("needs"), sites = all("sites"), program = all("program"), odd = needs.find((n) => !NEEDS.includes(n)), site = sites.find((s) => !/^(https?|wss?):\/\/[\w*.-]+(:\d+)?$/.test(s));
    if (odd) say(`"needs" has "${odd}". It can have: ${NEEDS.join(", ")}.`);
    if (site) say(`"sites" has "${site}". One looks like "https://api.example.com".`);
    const tools = (Array.isArray(x.tools) ? x.tools : []).map((t: Partial<Tool>) => (/^[a-z][a-z0-9_]{0,39}$/.test(t.name ?? "") && t.description ? { name: t.name!, description: t.description, inputSchema: t.inputSchema ?? { type: "object" as const, properties: {} } } : say(`each of "tools" has a name (small letters, digits and _) and a description.`)));
    if (tools.length && !program.length) say('"tools" are answered by its "program", and it has none.');
    const title = (key: string): string => { const s = String(x[key] ?? "").replace(/\s+/g, " ").trim(); return s.length > 30 ? say(`"${key}" is what's written above them: 30 letters at most.`) : s; }, rows = title("rows"), finds = title("finds");
    if (rows && !program.length && x.page === undefined && x.glance === undefined) say('"rows" are said by its "program" or by a page, and it has none.');
    if (finds && !program.length) say('what it "finds" is said by its "program", and it has none.');
    let runsOn: RunsOn | undefined;
    if (x.runsOn !== undefined) try { runsOn = asRunsOn(x.runsOn, dir); } catch (err) { say(`"runsOn": ${err instanceof Error ? err.message : String(err)}`); }
    const adds = [...SPOTS, "style"], mascots = files("mascots"), places = files("places"), it = { name, icon: String(x.icon ?? "puzzle"), what: String(x.what ?? ""), ...Object.assign({}, ...adds.map(file)) as Partial<Record<Spot | "style", string>>, ...(rows ? { rows } : {}), ...(finds ? { finds } : {}), ...(program.length ? { program } : {}), ...(runsOn ? { runsOn } : {}), tools, needs, sites, mascots, places };
    return [...adds, "program", "runsOn"].some((k) => k in it) || mascots.length || places.length ? it : say(`it adds nothing. It has one of these: ${[...adds, "program", "mascots", "places", "runsOn"].join(", ")}.`);
}
/** (Windows has a look at what was just downloaded, and nobody can move it meanwhile) */
async function moved(from: string, to: string): Promise<void> {
    for (const end = Date.now() + 10_000; ;) try { return fs.renameSync(from, to); } catch (err) { if (Date.now() > end || !/^(EPERM|EACCES|EBUSY)$/.test((err as NodeJS.ErrnoException).code ?? "")) throw err; await new Promise((r) => { setTimeout(r, 200); }); }
}
/** When the files that are read as soon as they're saved were saved. The others are only read when they're needed. */
function saved(dir: string): string {
    let its: unknown[] = [];
    try { const x = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8")) as Record<string, unknown>; its = [x.mascots, x.places].flat().filter((f) => typeof f === "string"); } catch { /* there's none, or it can't be read: that's said when it's loaded */ }
    return ["extension.json", ...its as string[]].map((f) => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } }).join();
}
/** What it says next to the clock, or why there's no room for that. */
function asShown({ text = "", level = null, tone = "", tip = "", image = "" }: Record<string, unknown>): Shows {
    const said = String(text ?? "").trim(), is = level === null ? null : Number(level);
    if ([...said].length > 3) throw new Error(`"${said}" is too long for an icon: there's room for 3 characters. The rest goes in "tip".`);
    if (is !== null && !Number.isFinite(is)) throw new Error('"level" is a number from 0 to 1.');
    if (!["", "good", "warn", "bad"].includes(String(tone ?? ""))) throw new Error('"tone" is "good", "warn" or "bad".');
    if (image && !(typeof image === "string" && /^data:image\/(png|svg\+xml|webp|jpeg)[;,]/.test(image) && image.length < 40_000)) throw new Error('"image" is a small picture as a data: address, as canvas.toDataURL() makes one.');
    return { text: said, level: is === null ? null : Math.max(0, Math.min(1, is)), tone: String(tone ?? "") as Shows["tone"], tip: String(tip ?? "").replace(/\s+/g, " ").trim().slice(0, 100), image: String(image ?? "") };
}
const ROWS = 40;
/** The rows it wants in the list, as they can be shown, or what's wrong with them. */
function asRows(all: unknown): Row[] {
    if (!Array.isArray(all)) throw new Error("The rows are a list: [{ id, text }].");
    if (all.length > ROWS) throw new Error(`That's ${all.length} rows, and there's room for ${ROWS}. Put the rest on a page.`);
    const short = (v: unknown, most: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, most), ids = new Set<string>();
    return (all as Partial<Record<keyof Row, unknown>>[]).map((r) => {
        const id = String(r?.id ?? "").slice(0, 200), text = short(r?.text, 80);
        if (!id || !text) throw new Error('Each row has an "id" and a "text".');
        if (ids.has(id)) throw new Error(`There are two rows with the id "${id}".`);
        ids.add(id);
        return { id, text, note: short(r.note, 120), icon: String(r.icon ?? ""), count: Math.max(0, Math.floor(Number(r.count) || 0)), busy: r.busy === true, go: typeof r.go === "string" ? r.go : null };
    });
}
/** Everything the user has to agree to. */
const wants = (m: Manifest): string[] => [...m.needs, ...m.sites.map((s) => `site:${s}`), ...m.tools.map((t) => `tool:${t.name}`), ...(m.finds ? ["finds"] : []), ...(m.program ? ["program"] : []), ...(m.runsOn ? [`runs:${agreed(m.runsOn)}`] : []), ...(m.style ? ["style"] : [])];
/** It has a page somewhere, that can be told something. */
const hasPages = (m: Manifest): boolean => SPOTS.some((s) => m[s] !== undefined);

export class Extensions {
    readonly dir: string;
    private a: Agora;
    private programs: Programs;
    private bin: string;
    private all = new Map<string, One>();
    private kept: Record<string, Kept>;
    private watcher: fs.FSWatcher | null = null;
    private soon = new Map<string, NodeJS.Timeout>();
    private closing = false;

    /** resources: where the files are that come with Agorable. */
    constructor(a: Agora, programs: Programs, resources: string) {
        this.a = a;
        this.programs = programs;
        this.bin = path.join(resources, "extension");
        this.dir = path.join(a.home.root, "extensions");
        fs.mkdirSync(this.dir, { recursive: true });
        this.kept = readJson<Record<string, Kept>>(this.file) ?? {};
        a.on((n) => {
            if (n.type === "line" && n.line.n && n.where.startsWith("room:")) this.hears("read", "message", () => programs.message(n.where.slice(5), n.line), n.line.from);
            // (what's said in a chat isn't said to an assistant: nobody agreed to that)
            if (n.type === "line" && !n.where.includes(":") && isSaid(n.line)) this.hears("talks", "said", () => programs.told(whoseIs(n.where), n.line));
            if (n.type === "assistant") { const { id, name, live } = n.assistant; this.hears("people", "assistant", () => ({ id, name, status: live.status, line: live.line })); }
        });
    }
    /** Something happened, for those that may know. from: who did it, and doesn't have to be told. */
    private hears(need: string, event: string, what: () => unknown, from = ""): void {
        const all = [...this.all.values()].filter((x) => from !== `program:${x.id}` && this.may(x, need));
        if (!all.length) return;
        const data = what();
        for (const x of all) {
            x.program?.send({ event, data });
            if (hasPages(x.is!)) this.a.tell({ type: "extension-says", id: x.id, what: event, data });
        }
    }
    private get file(): string { return path.join(this.a.home.root, "extensions.json"); }
    dataOf(id: string): string { return path.join(this.a.home.root, "extension-data", id); }

    /** Reads them all. They bring some of what assistants run on, so that's before anybody is woken up; and nothing of theirs runs
     *  yet. */
    read(): void {
        for (const f of ["GUIDE.md", "MASCOTS.md"]) if (fs.existsSync(path.join(this.bin, f))) fs.copyFileSync(path.join(this.bin, f), path.join(this.dir, f));
        // (this one is made of what's told to whoever draws a room's picture: there's one text for both)
        fs.writeFileSync(path.join(this.dir, "PLACES.md"), guide());
        for (const d of fs.readdirSync(this.dir, { withFileTypes: true })) if (d.isDirectory() && !d.name.startsWith(".")) this.load(d.name);
    }
    private begun = false;
    start(): void {
        this.begun = true;
        for (const x of this.all.values()) this.run(x);
        this.changed();
        this.watcher = fs.watch(this.dir, { recursive: true }, (_, name) => {
            const [id, ...rest] = (name ?? "").split(/[\\/]/);
            if (!id || id.startsWith(".") || /^(GUIDE|MASCOTS|PLACES)\.md/.test(id) || rest.some((r) => r === "node_modules" || r.startsWith(".")) || /(~|\.tmp|\.swp|\.log)$/.test(rest.at(-1) ?? "")) return;
            // (the folder itself says that something in it has changed, and what that was says so too. One that was just added is loaded, and
            // so is one that was written from here)
            if (["", "extension.json"].includes(rest.join("/")) && this.all.get(id)?.saved === saved(path.join(this.dir, id))) return;
            // (several files are often saved one after the other)
            clearTimeout(this.soon.get(id));
            this.soon.set(id, setTimeout(() => { this.soon.delete(id); if (!this.closing) this.load(id); }, 350));
        });
        this.watcher.on("error", () => { /* its folder is gone: nothing to follow any more */ });
    }
    async close(): Promise<void> {
        this.closing = true;
        this.watcher?.close();
        for (const t of this.soon.values()) clearTimeout(t);
        for (const x of this.all.values()) void this.end(x);
        for (const w of this.running) w.leave();
        await Promise.all([...this.ending.values(), ...[...this.running].map((w) => w.ended)]);
    }
    /** Those that assistants, chats and tasks run on now. */
    private running = new Set<Wire>();
    /** Programs that were told to stop, and are finishing, by the id of their extension. */
    private ending = new Map<string, Promise<void>>();
    /** The only way that a program ends from here: it's waited for, before another one starts and before Agorable is closed. */
    private end(x: One): Promise<void> {
        const p = x.program, before = this.ending.get(x.id);
        if (!p) return before ?? Promise.resolve();
        x.program = null;
        x.busy = null;
        const done: Promise<void> = Promise.all([before, p.stop()]).then(() => { if (this.ending.get(x.id) === done) this.ending.delete(x.id); });
        this.ending.set(x.id, done);
        return done;
    }

    // ---------- from its folder to something that's on ----------

    /** Until what was saved a moment ago is read. Whoever makes one often looks at it right after they've saved it. */
    async settled(id: string): Promise<void> {
        const dir = path.join(this.dir, id);
        for (const end = Date.now() + 2000; Date.now() < end && isId(id) && fs.existsSync(path.join(dir, "extension.json")) && (this.soon.has(id) || this.all.get(id)?.saved !== saved(dir));) await new Promise((r) => setTimeout(r, 40));
    }

    async settle(): Promise<void> { await Promise.all(fs.readdirSync(this.dir).map((id) => this.settled(id))); }
    private load(id: string): void {
        const dir = path.join(this.dir, id), was = this.all.get(id);
        if (!fs.existsSync(path.join(dir, "extension.json"))) {
            // (begun, and without its first file yet; or gone)
            if (was) { void this.end(was); this.all.delete(id); void this.a.without(id); this.changed(); }
            return;
        }
        const now = Date.now(), x: One = { id, is: null, looks: { mascots: [], places: [] }, name: was?.name ?? id, wrong: null, version: (was?.version ?? 0) + 1, saved: saved(dir), count: 0, rows: [], found: [], shows: null, busy: null, program: null, brings: null, loads: [...(was?.loads ?? []).filter((t) => now - t < 20_000), now], fell: 0 };
        try {
            if (!isId(id)) throw new Error(`Its folder is called "${id}". It has to be small letters, digits and dashes, 40 at most, and begin with a letter.`);
            x.is = manifest(dir);
            x.name = x.is.name;
            if (isMeant(x.name)) throw new Error(`extension.json: "${x.name}" is somebody else here.`);
            if (this.a.people().some((p) => bare(p.name) === bare(x.name))) throw new Error(`extension.json: an assistant is called "${x.is.name}" already.`);
            if (x.is.program && x.loads.length > 12) throw new Error("It changes the files in its own folder all the time, and is loaded again each time. What it keeps goes in its data folder.");
            const { mascots, places } = x.is, bodies = mascots.map((f) => mascot(dir, id, f)), twice = bodies.find((m, i) => bodies.findIndex((o) => o.id === m.id) !== i);
            if (twice) throw new Error(`extension.json: two of "mascots" are called "${path.basename(twice.file)}".`);
            x.looks = { mascots: bodies, places: places.map((f) => place(dir, f)) };
            if (x.is.runsOn) {
                if (this.a.isOwn(id)) throw new Error(`extension.json: Agorable knows "${id}" by itself already. For another one to run on, its folder needs another name.`);
                const config = x.is.runsOn.config ??= configOf(id);
                x.brings = brought({
                    id, name: x.name, dir, is: x.is.runsOn, ...(config && config === configOf(id) ? { inside: insideOf(id)! } : {}), keeps: path.join(this.dataOf(id), "runs-on.json"), scratch: this.a.home.scratch, plain: path.join(this.bin, "node.cjs"), env: () => this.a.startedWith({ id, config }), running: this.running, log: (l) => this.log(id, l),
                    news: () => { if (this.closing || this.all.get(id) !== x) return; void this.a.look(this.harnesses.filter((h) => h === x.brings)); this.changed(); },
                    fails: (why) => { if (this.closing || this.all.get(id) !== x) return; x.wrong = why; this.log(id, why); this.changed(); },
                });
            }
        } catch (err) { x.wrong = err instanceof Error ? err.message : String(err); this.log(id, x.wrong); }
        this.all.set(id, x);
        if (was) void this.end(was);
        this.run(x);
        this.changed();
    }
    /** Starts its program, if it has to run and doesn't yet. There's never more than one of it: they'd have the same data. */
    private run(x: One): void {
        if (!this.begun || this.closing || this.all.get(x.id) !== x || x.program || !this.isOn(x) || !x.is?.program || x.wrong) return;
        const before = this.ending.get(x.id);
        if (before) { void before.then(() => { this.run(x); this.changed(); }); return; }
        const dir = path.join(this.dir, x.id), data = this.dataOf(x.id);
        fs.mkdirSync(data, { recursive: true });
        const p = x.program = new Program(x.is.program, dir, { ...this.a.around, AGORABLE_DATA: data, AGORABLE_LIB: path.join(this.bin, "program.cjs"), AGORABLE_HOME: this.a.home.root, AGORABLE_EXTENSION: x.id }, {
            says: (m) => this.heard(x, m, p),
            log: (text) => this.log(x.id, text),
            over: (why) => {
                if (x.program !== p) return;
                x.program = null;
                x.busy = null;
                if (this.closing || this.all.get(x.id) !== x || !this.isOn(x)) return;
                this.log(x.id, `Its program ended by itself: ${why}`);
                // (once can happen. Twice in a minute, it isn't going to work)
                if (Date.now() - x.fell > 60_000) { x.fell = Date.now(); setTimeout(() => { this.run(x); this.changed(); }, 1000); } else { x.wrong = `Its program ended by itself: ${why}`; }
                this.changed();
            },
        });
    }
    private looked = "";
    private ranOn = "";
    private were = "";
    /** Somebody has looked for programs again. What one of these needs may be there by now, also of one that isn't on yet. */
    looksAgain(): void {
        const now = JSON.stringify([...this.all.values()].flatMap((x) => (x.brings ? [[x.id, x.brings.there()]] : [])));
        if (now === this.were) return;
        this.were = now;
        this.changed();
    }
    private changed(): void {
        const on = JSON.stringify(this.harnesses.map((h) => [h.info.id, this.all.get(h.info.id)!.version]));
        if (this.begun && !this.closing && on !== this.ranOn) void this.a.look(this.harnesses);
        this.ranOn = on;
        // (those are long, and rarely change. They're there before what's said about them)
        const looks = this.looks, now = JSON.stringify(looks.map(({ of, on }) => [of, on, this.all.get(of)!.version]));
        if (now !== this.looked) { this.looked = now; this.a.tell({ type: "looks", looks }); }
        this.a.tell({ type: "extensions", extensions: this.list() });
    }
    /** What they bring for assistants and rooms to look like. */
    get looks(): Looks[] { return [...this.all.values()].filter((x) => x.looks.mascots.length || x.looks.places.length).sort((a, b) => a.id.localeCompare(b.id)).map((x) => ({ of: x.id, on: this.isOn(x), ...x.looks })); }
    get bodies(): Bodies { return Object.fromEntries(this.looks.flatMap((l) => (l.on ? l.mascots.map((m) => [m.id, { name: m.name, coats: Object.keys(m.coats) }]) : []))); }
    get places(): Drawing[] { return this.looks.flatMap((l) => (l.on ? l.places.map((p) => p.drawing) : [])); }
    /** What they bring for assistants and chats to run on. */
    get harnesses(): Runner[] { return [...this.all.values()].flatMap((x) => (x.brings && !x.wrong && this.isOn(x) ? [x.brings] : [])); }
    private isOn(x: One): boolean { const k = this.kept[x.id]; return !!k?.on && !!x.is && wants(x.is).every((w) => k.agreed.includes(w)); }
    private may(x: One, what: string): boolean { return this.isOn(x) && !!x.is?.needs.includes(what); }

    list(): ExtensionInfo[] {
        return [...this.all.values()].sort((a, b) => a.id.localeCompare(b.id)).map((x) => {
            const k = this.kept[x.id], { icon = "puzzle", what = "", rows, needs = [] } = x.is ?? {}, files = Object.fromEntries(([...SPOTS, "style", "finds"] as const).flatMap((s) => (x.is?.[s] ? [[s, x.is[s]]] : []))), more = k?.on && x.is ? wants(x.is).filter((w) => !k.agreed.includes(w)) : [];
            // (one that's on and can't be read any more is still there, to say so)
            return { id: x.id, name: x.name, icon, what, by: k?.by ?? null, on: !!k?.on && !more.length, more, no: !!k?.no, wants: x.is ? wants(x.is) : [], needs, ...files, ...(rows ? { rows: { title: rows, all: x.rows } } : {}), ...(x.brings ? { runsOn: { command: x.is!.runsOn!.command.join(" "), there: x.brings.there(), site: x.is!.runsOn!.site } } : {}), wrong: x.wrong, version: x.version, count: x.count, apart: !!k?.apart, rooms: x.is?.page && !x.is.view ? k?.rooms ?? [] : [], shows: x.shows, runs: !!x.program };
        });
    }
    has(id: string): boolean { return this.all.has(id); }
    /** For the window: where its files are, and which sites its pages may use. */
    folder(id: string): { dir: string; sites: string[] } | null { const x = this.all.get(id); return x ? { dir: path.join(this.dir, id), sites: this.isOn(x) ? x.is!.sites : [] } : null; }

    /** The user says yes to what it wants, or turns it off. shown: what they saw that it wants, beyond what they've agreed to before.
     *  Its files may have changed since then, and nobody says yes to what they haven't seen. */
    turn(id: string, on: boolean, shown: string[] = []): void {
        const x = this.all.get(id), seen = [...(this.kept[id]?.agreed ?? []), ...shown];
        if (!x || (on && !x.is)) return;
        if (on && !wants(x.is!).every((w) => seen.includes(w))) throw new Error(`${x.name} wants more now than what you were shown. Have another look at it.`);
        this.keep(id, { on, no: !on, ...(on ? { agreed: wants(x.is!) } : {}) });
        if (on) { if (x.wrong && !this.closing) return this.load(id); this.run(x); } else { void this.end(x); x.count = 0; x.rows = []; x.shows = null; x.busy = null; void this.a.without(id); }
        this.changed();
    }
    /** Its page: in a window of its own, or back among the tabs. */
    apart(id: string, is: boolean): void {
        const x = this.all.get(id);
        if (!x) return;
        if (is && !x.is?.page) throw new Error(`${x.name} has no page.`);
        this.keep(id, { apart: is });
        this.changed();
    }
    /** Its page: next to Chat and Place in that room too, or not any more. (One that has a way of its own to show rooms is in all of
     *  them already.) */
    inRoom(id: string, room: string, is: boolean): void {
        const x = this.all.get(id), was = this.kept[id]?.rooms ?? [];
        if (!x || was.includes(room) === is || (is && x.is?.view)) return;
        if (is && !x.is?.page) throw new Error(`${x.name} has no page.`);
        this.keep(id, { rooms: is ? [...was, room] : was.filter((r) => r !== room) });
        this.changed();
    }
    /** That room is gone, and the next one that's called that is another one. */
    outOf(room: string): void { for (const id of Object.keys(this.kept)) this.inRoom(id, room, false); }
    private keep(id: string, what: Partial<Kept>): void {
        this.kept = { ...this.kept, [id]: { ...(this.kept[id] ?? { on: false, agreed: [], by: null }), ...what } };
        writeJson(this.file, this.kept);
    }
    /** One that's nothing but a program from the public list. The user has seen what it runs, and said yes to that. dir: where all of it
     *  is ready. */
    async add(id: string, dir: string): Promise<void> {
        const to = path.join(this.dir, id);
        await moved(dir, to);
        this.keep(id, { on: true, no: false, by: null, agreed: wants(manifest(to)) });
        this.load(id);
        const { wrong = null } = this.all.get(id) ?? {};
        if (!wrong) return;
        fs.rmSync(to, { recursive: true, force: true });
        this.load(id);
        throw new Error(wrong.replace(/^extension\.json: /, ""));
    }
    /** What those start that bring something to run on, and the folder that it's in. */
    runs(): Record<string, { command: string[]; dir: string }> { return Object.fromEntries([...this.all.values()].flatMap((x) => (x.is?.runsOn ? [[x.id, { command: x.is.runsOn.command, dir: path.join(this.dir, x.id) }]] : []))); }
    /** Another version of such a program takes the place of the one that's there. The user has seen what it runs, and said yes to that.
     *  Whatever else somebody has made of that extension stays. If it doesn't work, that one is back. dir: where all of it is ready. */
    async renew(id: string, dir: string, signal: AbortSignal): Promise<void> {
        const to = path.join(this.dir, id), file = path.join(to, "extension.json"), was = fs.readFileSync(file, "utf8"), agreed = this.kept[id]?.agreed ?? [];
        const x = JSON.parse(was) as { runsOn: Partial<RunsOn> }, { levels, env, ...runs } = readJson<{ runsOn: RunsOn }>(path.join(dir, "extension.json"))!.runsOn;
        for (const name of fs.readdirSync(dir)) if (name !== "extension.json") { fs.rmSync(path.join(to, name), { recursive: true, force: true }); await moved(path.join(dir, name), path.join(to, name)); }
        try {
            writeJson(file, { ...x, runsOn: { ...x.runsOn, ...runs, env: { ...x.runsOn.env, ...env }, ...(Object.keys(levels).length ? { levels } : {}) } });
            this.keep(id, { agreed: wants(manifest(to)) });
            this.load(id);
            const at = { cwd: this.a.home.scratch, env: this.a.startedWith({ id, config: runs.config ?? null }) };
            // (it's loaded again when somebody changes it meanwhile, and then that one is asked)
            for (let now = this.all.get(id), asked: typeof now; now !== asked || now?.wrong; now = this.all.get(id)) {
                signal.throwIfAborted();
                if (now?.wrong) throw new Error(now.wrong);
                asked = now;
                await Promise.race([now?.brings?.has?.(at), new Promise((_, no) => { signal.addEventListener("abort", no, { once: true }); })]);
            }
        } catch (err) {
            fs.writeFileSync(file, was);
            this.keep(id, { agreed });
            this.load(id);
            throw new Error(`The new one doesn't work here, and the one before is back: ${(err instanceof Error ? err.message : String(err)).replace(/^extension\.json: /, "")}`);
        }
    }
    /** Loads it again: after it failed. */
    again(id: string): void { const x = this.all.get(id); if (x) { x.fell = 0; x.loads = []; this.load(id); } }
    async remove(id: string, discard: (dir: string) => Promise<void>): Promise<void> {
        const x = this.all.get(id);
        if (!x) return;
        // (what still runs can't be moved)
        await Promise.all([this.a.without(id), this.end(x)]);
        await discard(path.join(this.dir, id));
        await discard(this.dataOf(id));
        this.all.delete(id);
        const { [id]: _, ...others } = this.kept;
        this.kept = others;
        writeJson(this.file, this.kept);
        this.changed();
    }
    /** An assistant made it, or changed it, and thinks it's ready to be seen. */
    offer(id: string, by: string): ExtensionInfo {
        const x = this.all.get(id);
        if (!x) throw new Error(`There's no extension "${id}" in ${this.dir}. It's a folder with an extension.json in it.`);
        if (x.wrong) throw new Error(x.wrong);
        this.keep(id, { by, no: false });
        this.changed();
        return this.list().find((e) => e.id === id)!;
    }
    /** What the ones that are in the middle of something are doing. */
    busy(): string[] { return [...this.all.values()].filter((x) => x.busy).map((x) => x.name); }

    // ---------- what it asks for ----------

    /** Its pages and its program ask for the same things. What they may not do is refused, and says what's missing. */
    async does(id: string, method: string, args: Record<string, unknown> = {}): Promise<unknown> {
        const x = this.all.get(id);
        // (also before it's on: that's when most goes wrong)
        if (method === "log" && x) { this.log(id, String(args.text).slice(0, 4000)); return null; }
        if (!x?.is || !this.isOn(x)) throw new Error(`"${id}" isn't on.`);
        switch (method) {
            case "store.get": return (this.store(id)[String(args.key)] ?? null);
            case "store.set": {
                const key = String(args.key), value = args.value ?? null, { [key]: was = null, ...all } = this.store(id);
                writeJson(path.join(this.dataOf(id), "store.json"), value === null ? all : { ...all, [key]: value });
                if (JSON.stringify(was) === JSON.stringify(value)) return null;
                // (it can be shown in several places, the same page in two of them, and each goes by what's kept. by: which one of
                // them that was, if it's a page. hand: whether the user had just clicked something there)
                if (args.by) x.program?.send({ event: "stored", data: { key, value } });
                if (hasPages(x.is)) this.a.tell({ type: "extension-says", id, what: "stored", data: { key, value, by: args.by ?? null, hand: !!args.hand } });
                return null;
            }
            case "count": x.count = Math.max(0, Math.floor(Number(args.n) || 0)); this.changed(); return null;
            case "rows": {
                if (!x.is.rows) throw new Error('That takes "rows" in extension.json: what\'s written above them in the list.');
                const rows = asRows(args.all);
                if (JSON.stringify(rows) !== JSON.stringify(x.rows)) { x.rows = rows; this.changed(); }
                return null;
            }
            case "clock": {
                if (!x.is.clock) throw new Error('That takes "clock" in extension.json: the page that opens over the icon.');
                const shows = asShown(args);
                if (JSON.stringify(shows) !== JSON.stringify(x.shows)) { x.shows = shows; this.changed(); }
                return null;
            }
            case "busy": x.busy = args.what ? String(args.what) : null; return null;
            case "task": if (!this.may(x, "tasks")) throw new Error('That takes "tasks" in "needs".'); return this.a.task({ name: x.is.name, id }, args);
        }
        const need = TAKES[method];
        if (need === undefined) throw new Error(`There's nothing called "${method}".`);
        if (need && !this.may(x, need)) throw new Error(`That takes "${need}" in "needs".`);
        const r = await this.programs.do(method, args, { id: `program:${id}`, name: x.is.name });
        if (r.failed) throw new Error(r.text);
        return r.data ?? null;
    }
    private store(id: string): Record<string, unknown> { return readJson<Record<string, unknown>>(path.join(this.dataOf(id), "store.json")) ?? {}; }

    /** One of its pages asks its program something. */
    async ask(id: string, what: string, data: unknown): Promise<unknown> {
        const x = this.all.get(id);
        if (!x?.is?.program) throw new Error("It has no program to ask.");
        return (await this.up(x)).ask({ ask: what, data: data ?? null });
    }
    /** Its program. It may only be starting, or starting again, and that's waited for. */
    private async up(x: One): Promise<Program> {
        for (let left = 120; left && !x.program && !x.wrong && this.isOn(x) && this.all.get(x.id) === x; left--) await new Promise((r) => setTimeout(r, 50));
        if (!x.program) throw new Error(x.wrong ?? `The program of "${x.name}" isn't running.`);
        return x.program;
    }
    /** What each of them has for what the user looks for. */
    async finds(words: string): Promise<Found[]> {
        const q = words.trim();
        const all = await Promise.all([...this.all.values()].map(async (x): Promise<Found[]> => {
            if (!q || !this.isOn(x) || !x.is?.finds || !x.program) return [];
            try {
                const said = await x.program.ask({ find: q }, SOON), rows = asRows(Array.isArray(said) ? said.slice(0, FOUND) : said);
                x.found = [...x.found, ...rows.map((r) => r.id)].slice(-200);
                return rows.length ? [{ id: x.id, title: x.is.finds, all: rows }] : [];
            } catch (err) { this.log(x.id, `What it finds: ${err instanceof Error ? err.message : String(err)}`); return []; }
        }));
        return all.flat();
    }
    /** The user clicked one of its rows, or something it has found. */
    row(id: string, row: string): void {
        const x = this.all.get(id);
        if (!x || !this.isOn(x) || !(x.rows.some((r) => r.id === row) || x.found.includes(row))) return;
        x.program?.send({ event: "row", data: row });
        this.a.tell({ type: "extension-says", id, what: "row", data: row });
    }
    private heard(x: One, m: Record<string, unknown>, p: Program): void {
        if (!this.all.has(x.id)) return;
        // (one that's finishing may still save something, and that's all)
        if (x.program !== p) m = { id: m.id, call: m.call, args: m.args, ..."log" in m ? { log: m.log } : {} };
        if (typeof m.tell === "string") this.a.tell({ type: "extension-says", id: x.id, what: m.tell, data: m.data ?? null });
        if ("count" in m) void this.does(x.id, "count", { n: m.count }).catch(() => {});
        if ("rows" in m) void this.does(x.id, "rows", { all: m.rows }).catch((err: Error) => this.log(x.id, err.message));
        if ("clock" in m) void this.does(x.id, "clock", (m.clock ?? {}) as Record<string, unknown>).catch((err: Error) => this.log(x.id, err.message));
        if ("busy" in m) void this.does(x.id, "busy", { what: m.busy }).catch(() => {});
        if ("log" in m) this.log(x.id, String(m.log));
        if (typeof m.call === "string") {
            const reply = (r: Record<string, unknown>): void => { if (m.id !== undefined) p.send({ id: m.id, ...r }); };
            this.does(x.id, m.call, (m.args ?? {}) as Record<string, unknown>).then((answer) => reply({ answer }), (err: unknown) => reply({ error: err instanceof Error ? err.message : String(err) }));
        }
    }

    // ---------- tools for assistants ----------

    get tools(): Tool[] { return [...this.all.values()].filter((x) => this.isOn(x)).flatMap((x) => x.is!.tools.map((t) => ({ ...t, name: `${x.id.replaceAll("-", "_")}_${t.name}`, description: `${t.description} (From "${x.is!.name}", that was added to Agorable.)` }))); }
    /** Null when there's no such tool. */
    tool(name: string, args: Record<string, unknown>, who: { id: string; name: string }): Promise<string> | null {
        for (const x of this.all.values()) {
            const t = this.isOn(x) ? x.is!.tools.find((o) => `${x.id.replaceAll("-", "_")}_${o.name}` === name) : undefined;
            if (!t) continue;
            return this.up(x).then((p) => p.ask({ tool: t.name, args, who })).then((r) => this.answered(x, r, who));
        }
        return null;
    }

    /** What a tool answers: words for whoever called it, and maybe something for the user to see, that one of its pages draws in
     *  that conversation. */
    private answered(x: One, r: unknown, who: { id: string }): string {
        const { show, text, title, data = null } = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        if (typeof show !== "string") return typeof r === "string" ? r : JSON.stringify(r, null, 1) ?? "Done.";
        const file = path.normalize(show), wrong = (why: string): never => { this.log(x.id, `What it answered couldn't be shown: ${why}`); throw new Error(`Its answer couldn't be shown: ${why}`); };
        if (path.isAbsolute(file) || file.startsWith("..") || !fs.existsSync(path.join(this.dir, x.id, file))) wrong(`it has no file "${show}".`);
        if ((JSON.stringify(data)?.length ?? 0) > SHOWN) wrong(`what's in "data" is longer than ${SHOWN} characters.`);
        if (!this.a.shown(who.id, String(title ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || x.name, { ext: x.id, name: x.name, file: show, data })) return `${typeof text === "string" ? text : JSON.stringify(data)} (There's no conversation here to draw it in.)`;
        return `${typeof text === "string" && text.trim() ? text : "It's done."} (The user sees it, drawn, in your conversation with them.)`;
    }

    // ---------- what went wrong ----------

    log(id: string, text: string): void {
        const file = path.join(this.dataOf(id), "log.txt");
        try {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            if (fs.existsSync(file) && fs.statSync(file).size > LOG) fs.renameSync(file, `${file}.old`);
            fs.appendFileSync(file, `${new Date().toISOString().slice(0, 19).replace("T", " ")}  ${text.trimEnd()}\n`);
        } catch { /* it isn't worth more than that */ }
    }
    logged(id: string): string { try { return fs.readFileSync(path.join(this.dataOf(id), "log.txt"), "utf8").trimEnd().split("\n").slice(-60).join("\n"); } catch { return ""; } }
}

/** Its program: lines of JSON on its input and output. It starts and ends with Agorable. */
class Program {
    private child: ChildProcess;
    private waiting = new Map<string, { done: (x: unknown) => void; fail: (e: Error) => void; late: NodeJS.Timeout }>();
    private n = 0;
    private ended: Promise<void>;
    private last: string[] = [];

    constructor([file, ...args]: string[], cwd: string, env: Record<string, string>, on: { says(m: Record<string, unknown>): void; log(text: string): void; over(why: string): void }) {
        // (Agorable is a Node too: nobody needs to have another one)
        const node = file === "node";
        this.child = piped({ file: node ? process.execPath : /[\\/]/.test(file!) ? file! : locate(file!, "") ?? file!, args, cwd, env: { ...env, ...(node ? { ELECTRON_RUN_AS_NODE: "1" } : {}) } });
        let over = (): void => {};
        this.ended = new Promise((r) => { over = r; });
        const end = (why: string): void => { over(); for (const w of this.waiting.values()) { clearTimeout(w.late); w.fail(new Error("Its program ended.")); } this.waiting.clear(); on.over(why); };
        this.child.on("error", (err) => end(/ENOENT/.test(err.message) ? `there's no program called "${file}" on this computer` : err.message));
        whenOver(this.child, (code) => end(reason(this.last) || `code ${code}`));
        this.child.stdin!.on("error", () => {});
        const note = (l: string): void => { this.last = [...this.last, l].slice(-60); on.log(l); };
        byLine(this.child.stderr!, note);
        byLine(this.child.stdout!, (l) => {
            let m: unknown;
            try { m = JSON.parse(l); } catch { return note(l); }
            if (!m || typeof m !== "object" || Array.isArray(m)) return note(l);
            const { id, answer, error, call } = m as Record<string, unknown>, w = call === undefined ? this.waiting.get(String(id)) : undefined;
            if (!w) return on.says(m as Record<string, unknown>);
            this.waiting.delete(String(id));
            clearTimeout(w.late);
            if (error !== undefined) w.fail(new Error(String(error))); else w.done(answer ?? null);
        });
    }
    send(m: unknown): void { if (this.child.stdin!.writable) this.child.stdin!.write(`${JSON.stringify(m)}\n`); }
    ask(m: Record<string, unknown>, wait = WAIT): Promise<unknown> {
        const id = `a${++this.n}`;
        return new Promise((done, fail) => {
            const late = setTimeout(() => { this.waiting.delete(id); fail(new Error("Its program didn't answer.")); }, wait);
            this.waiting.set(id, { done, fail, late });
            this.send({ id, ...m });
        });
    }
    private stopping: Promise<void> | null = null;
    /** It's asked to finish first, and has a few seconds for it. Then it ends, with all that it started. */
    stop(): Promise<void> {
        return this.stopping ??= (async () => {
            this.send({ stop: true });
            this.child.stdin!.end();
            const late = await Promise.race([this.ended.then(() => false), new Promise<boolean>((r) => { setTimeout(() => r(true), 4000).unref(); })]);
            if (!late || this.child.pid === undefined) return;
            endAll(this.child.pid);
            await Promise.race([this.ended, new Promise((r) => { setTimeout(r, 2000).unref(); })]);
        })();
    }
}
