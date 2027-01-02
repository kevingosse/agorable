// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the tests share: Agorable without its window, in a folder of its own, with a stand-in for Claude Code.

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { Agora } from "../src/core/agora.ts";
import { noted } from "../src/core/chapters.ts";
import type { KeptChapter } from "../src/core/chapters.ts";
import { claude } from "../src/core/claude.ts";
import { guide } from "../src/core/drawing.ts";
import { doorIn, keeper, started } from "../src/core/keeper.ts";
import { Terminals } from "../src/core/terminals.ts";
import type { Port } from "../src/core/terminals.ts";
import type { Harness } from "../src/core/harness.ts";
import type { Keys } from "../src/core/sources.ts";
import type { Line, News } from "../src/shared/types.ts";

const ROOT = path.join(import.meta.dirname, "..");
/** Nothing on this computer runs models: no test asks what whoever runs this has, or starts it. Nor does any look at the public list of
 *  programs, or download one of them. */
export const nobody = { AGORABLE_LIST_AT: "http://127.0.0.1:9/registry.json", AGORABLE_NPM_AT: "http://127.0.0.1:9", AGORABLE_OLLAMA_AT: "http://127.0.0.1:9", AGORABLE_LMSTUDIO_AT: "http://127.0.0.1:9", AGORABLE_OLLAMA: path.join(ROOT, "no-such-program"), AGORABLE_LMS: path.join(ROOT, "no-such-program") };
Object.assign(process.env, nobody);
// (as when it's started from the desktop: whatever terminal the tests run in doesn't count)
for (const k of Object.keys(process.env)) if (/^(TERM|COLORTERM|TERM_PROGRAM|WT_SESSION|WAVETERM|VSCODE_|CLAUDE_CONFIG_DIR|ANTHROPIC_)/i.test(k)) delete process.env[k];

/** The process that holds the terminals. home: which Agorable it's for; without it, it's for one that has no folder. stays: how long it
 *  does when nobody's there, in ms. electron: that process as it is in the app, run by Electron. Its memory isn't managed in the same
 *  way as Node's, so what breaks there isn't the same. script: where that one is, if it's another. here: what's told which process it is. */
export function port({ home = folder(), stays = 30_000, electron, script = path.join(ROOT, electron ? "dist/host/keeper.cjs" : "src/host/keeper.ts"), made = "test", here }: { home?: string; stays?: number; electron?: string; script?: string; made?: string; here?: (pid: number) => void } = {}): Port & { pid(): number } {
    const file = path.join(home, "keeper.json");
    return { ...keeper({ file, made, here, start: (f) => started(electron ?? process.execPath, [script, f, String(stays)], ROOT), trouble: (what) => console.error(what) }), pid: () => doorIn(file)?.pid ?? 0 };
}

/** That process as another version of Agorable may bring it: with something else in what it's made of. */
export function keeperWith(from: string, to: string): string {
    const file = path.join(folder(), "keeper.mjs"), real = JSON.stringify(pathToFileURL(path.join(ROOT, "src/host/keeper.ts")).href);
    if (!fs.readFileSync(path.join(ROOT, "src/host/keeper.ts"), "utf8").includes(from)) throw new Error(`There's no ${from} in there.`);
    fs.writeFileSync(file, `import { registerHooks } from "node:module";
registerHooks({ load(url, context, next) { const r = next(url, context); return url === ${real} ? { ...r, source: String(r.source).replace(${JSON.stringify(from)}, ${JSON.stringify(to)}) } : r; } });
await import(${real});`);
    return file;
}

const LONG = 25_000;
/** A small program in a terminal. */
export function run(t: Terminals, id: string, js: string) {
    const it = {
        ended: false, why: "",
        at: t.start(id, { file: process.execPath, args: ["-e", js], cwd: ROOT, env: process.env as Record<string, string> }, { data: () => {}, title: () => {}, exit: (_, why) => { it.ended = true; it.why = why ?? ""; } }),
        async shows(what: string): Promise<void> { for (const end = Date.now() + LONG; !(await it.at.look()).includes(what); await new Promise((r) => setTimeout(r, 25))) if (Date.now() > end) throw new Error(`It never shows ${what}`); },
    };
    return it;
}
/** All the ways to end that could take the others along, next to one that nobody touches. */
export async function manyEnds(make: () => Port): Promise<void> {
    let made = 0;
    const t = new Terminals(() => { made++; return make(); }), STAYS = "console.log('here'); setInterval(() => {}, 1000)", wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
    try {
        const other = run(t, "other", "console.log('here'); process.stdin.on('data', (d) => console.log('got ' + d))");
        await other.shows("here");
        const sizes = async (x: ReturnType<typeof run>, ms: number): Promise<void> => { for (let i = 0; i < ms / 10; i++) { x.at.size(80 + (i % 9), 30); await wait(10); } };
        const all = [run(t, "twice", STAYS), run(t, "pulled", STAYS), run(t, "by itself", "console.log('here'); setTimeout(() => process.exit(0), 300)"), run(t, "at once", "console.log('No such option'); process.exit(2)"), run(t, "early", STAYS)] as const;
        const [twice, pulled, itself, atOnce, early] = all;
        early.at.kill(); early.at.kill();
        await Promise.all([
            (async () => { await twice.shows("here"); twice.at.kill(); twice.at.kill(); await wait(20); twice.at.kill(); })(),
            (async () => { await pulled.shows("here"); pulled.at.kill(); await sizes(pulled, 400); pulled.at.kill(); })(),
            sizes(itself, 2500),
            sizes(atOnce, 2500),
        ]);
        await until(() => all.every((x) => x.ended));
        other.at.write("cake\r");
        await other.shows("got cake");
        if (made > 1) throw new Error("They were all lost");
    } finally { await t.close(); }
}

const folders: string[] = [];
export function folder(): string { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agorable-test-")); folders.push(dir); return dir; }
/** What's in the files of a home, all of it. (Some may be gone by the time that they're read, or belong to somebody who's still writing) */
export function inFiles(dir: string, but = /^$/): string {
    const all = (at: string): string[] => { try { return fs.readdirSync(at, { withFileTypes: true }).flatMap((f) => { const file = path.join(at, f.name); if (but.test(f.name)) return []; if (f.isDirectory()) return all(file); try { return f.isFile() ? [fs.readFileSync(file, "latin1")] : []; } catch { return []; } }); } catch { return []; } };
    return all(dir).join("\n");
}
// (what whoever runs these tests has set up is nobody's business. And one that's started by a test, to crash, has the same: it
// wouldn't get to clear away its own)
process.env.HOME = process.env.USERPROFILE = process.env.TESTS_HOME ??= folder();
// (nothing stays behind, also of a test that failed half-way)
process.on("exit", () => { for (const dir of folders) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }); } catch { /* somebody's still in there */ } });
/** Windows keeps a folder for a moment after the last program that was in there has ended. */
export async function remove(dir: string): Promise<void> {
    for (const end = Date.now() + 8000; ;) {
        try { return fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { if (Date.now() > end) throw e; }
        await new Promise((r) => setTimeout(r, 100));
    }
}

/** The examples of the guides, as an assistant would copy them. */
export function fromGuide(home: string, id: string): void {
    const text = [...["GUIDE.md", "MASCOTS.md"].map((f) => fs.readFileSync(path.join(ROOT, "resources/extension", f), "utf8")), guide()].join("\n"), all = [...text.matchAll(/^`([a-z-]+)\/([\w.]+)`:\n\n```\w+\n([\s\S]*?)\n```$/gm)].filter((m) => m[1] === id);
    if (!all.length) throw new Error(`The guide has no example called ${id}`);
    extension(home, id, Object.fromEntries(all.map((m) => [m[2]!, m[3]!])));
}
/** What a folder of Agorable's had in it before it's started: who's there, rooms, and what was said (where: "boo", "room:garden"). */
export function before(home: string, { people = [], rooms = [], lines = {} }: { people?: { id: string; name: string; [k: string]: unknown }[]; rooms?: { id: string; name: string; members: string[] }[]; lines?: Record<string, object[]> }): void {
    const put = (file: string, text: string): void => { const at = path.join(home, file); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); };
    for (const { id, ...p } of people) put(`assistants/${id}/assistant.json`, JSON.stringify({ job: "", species: "boo", coat: "mint", pinned: true, ...p }));
    for (const { id, ...r } of rooms) put(`rooms/${id}/room.json`, JSON.stringify({ about: "", color: "#4E73D2", scene: "square", ...r }));
    const text = (all: object[]): string => all.map((l) => `${JSON.stringify(l)}\n`).join("");
    for (const [where, all] of Object.entries(lines)) {
        if (where.startsWith("room:")) { put(`rooms/${where.slice(5)}/log.jsonl`, text(all)); continue; }
        // (whoever has gone to sleep begins another conversation after that)
        const each = all.reduce<object[][]>((to, l, i) => { if (!i || (all[i - 1] as { turn?: string }).turn === "down") to.push([]); to.at(-1)!.push(l); return to; }, []).map((its, i) => ({ id: `2020-01-01-${String(100_000 + i)}`, its }));
        for (const { id, its } of each) {
            const { id: _, ...c } = (its as Line[]).reduce(noted, { id, title: "", began: 0, at: 0, worth: 0, woke: false, up: null } as KeptChapter);
            put(`assistants/${where}/chapters/${id}/talk.jsonl`, text(its));
            put(`assistants/${where}/chapters/${id}/chapter.json`, JSON.stringify(c));
        }
        put(`assistants/${where}/chapters/now.json`, JSON.stringify({ now: each.at(-1)?.id }));
    }
}
/** Files of an extension, saved one after the other as an editor does. */
export function extension(home: string, id: string, files: Record<string, unknown>): void {
    const dir = path.join(home, "extensions", id);
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, what] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), typeof what === "string" ? what : JSON.stringify(what));
}

/** Whether that process is still there. */
export const runs = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

type Truthy<T> = Exclude<T, false | null | undefined | 0 | "">;
/** (when a lot goes on at once, Windows holds up whole programs for up to ten seconds) */
export async function until<T>(what: () => T, ms = LONG): Promise<Truthy<Awaited<T>>> {
    for (const end = Date.now() + ms; Date.now() < end;) { const r = await what(); if (r) return r as Truthy<Awaited<T>>; await new Promise((r) => setTimeout(r, 25)); }
    throw new Error(`That never happened: ${what.toString()}`);
}

export interface Entry { who: string; pid?: number; comes?: string; during?: boolean; got?: string; given?: string; tool?: string; text?: string; failed?: boolean; ran?: string; by?: string; behavior?: string; updatedPermissions?: unknown; trust?: string; lost?: string; wide?: number; odd?: string; refused?: string; unchecked?: string; went?: boolean; typedInDialog?: string; chose?: string; sh?: string; code?: number; out?: string; err?: string; args?: string[]; alwaysLoad?: boolean; cwd?: string; instructions?: string; config?: string | null; signed?: boolean; env?: Record<string, string>; used?: string }

/** Where a program has its settings in there. */
export function settingsOf(home: string, id = "claude"): string { const dir = path.join(home, "installed", "settings", id); fs.mkdirSync(dir, { recursive: true }); return dir; }
/** Where Claude Code has what it has learned about a folder. config: where it's set up. */
export const learnedAt = (config: string, about: string): string => path.join(config, "projects", about.replace(/[^A-Za-z0-9]/g, "-"), "memory");
export const learns = (config: string, about: string, files: Record<string, string>): void => { for (const [name, text] of Object.entries(files)) { const f = path.join(learnedAt(config, about), name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, 1_780_000_000, 1_780_000_000); } };
/** What the user has set up to run on, unless something says so in there already: all that there is in a test. */
export function setUp(home: string, providers: string[]): void {
    const file = path.join(home, "agorable.json"), is = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as object : {};
    if (!("providers" in is)) fs.writeFileSync(file, JSON.stringify({ ...is, providers }));
}

/** providers: what's set up, all that there is if that isn't said. null: nobody has said that yet. */
export async function agora(o: { trust?: "known" | "asks"; home?: string; env?: Record<string, string>; on?: Harness[]; keys?: Keys; stays?: number; keeper?: Parameters<typeof port>[0]; providers?: string[] | null } = {}) {
    const home = o.home ?? folder(), journal = path.join(home, "journal.jsonl");
    if (o.providers !== null) setUp(home, o.providers ?? [...(o.on ?? [claude]).map((h) => h.info.id), "ollama", "lmstudio"]);
    process.env.AGORABLE_CLAUDE = path.join(ROOT, "test/pretend-claude.mjs");
    const a = new Agora({ home, keys: o.keys, harnesses: o.on ?? [claude], terminals: new Terminals(() => port({ home, stays: o.stays, ...o.keeper })), resources: path.join(ROOT, "resources"), env: { PRETEND_JOURNAL: journal, PRETEND_TRUST: o.trust ?? "known", ...o.env } }), news: News[] = [];
    a.on((n) => news.push(n));
    await a.start();
    const entries = (who?: string): Entry[] => (fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Entry).filter((e) => !who || e.who === who) : []);
    return {
        a, home, news, entries,
        lines: (where: string) => a.snapshot().lines[where] ?? [],
        /** The user has seen what that extension wants, and turns it on. */
        turnOn: (id: string) => a.turnExtension(id, true, a.extensions.list().find((x) => x.id === id)?.wants),
        idle: (id: string) => until(() => a.live(id).status === "idle" && !a.live(id).waiting.length),
        /** Closed as when the app quits, and opened again in the same folder. */
        async again(more: { env?: Record<string, string> } = {}) { await a.close(); return agora({ ...o, ...more, home }); },
        /** As when there's a newer version of it: whoever's awake goes on by themselves. between: until the next one is there. more: in what
         *  that one is different. */
        async next(between: () => unknown = () => {}, by: string | null = null, more: { on?: Harness[] } = {}) { await a.handOver(by); await between(); return agora({ ...o, ...more, home }); },
        /** The process that they all run in. */
        keeper: () => doorIn(path.join(home, "keeper.json"))?.pid ?? 0,
        async [Symbol.asyncDispose]() { await a.close(); await remove(home); },
    };
}
