// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The programs that extensions bring for assistants and chats to run on ("runsOn" in resources/extension/GUIDE.md).
//
// There are more of those than anybody could write a file for in here, and new ones all the time. But many of them can be used
// from an editor, and they all speak the same way then: the Agent Client Protocol (https://agentclientprotocol.com). So an
// extension only says what starts one, and how it's told what it has to ask about.
//
// One that runs like this has no terminal. It's started with nothing but its input and its output, and each line there is a
// message: what it does, what it writes and what it asks is all told. A few things aren't, and they shape what's in here:
//
//   - it takes one message, and nothing more until its turn is over. What another one would do then is left open there, and Gemini
//     drops what it was at. So the others wait (see Link.oneByOne);
//   - it has several answers for "always", and only their names say how much they're about. So the user reads that name;
//   - most have no place for what an assistant is told about itself. Then it's in front of the first message;
//   - it says what a tool does in its own words, and asks about Agorable's own tools like about any other. Those are recognized,
//     and only when there's nothing else in what it says (see isOurs).

import type { ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { inOrder } from "../shared/runs.ts";
import type { Level, Model, Permissions, Started } from "../shared/types.ts";
import { readJson, writeJson } from "./files.ts";
import type { Harness, Has, Launch, Link, On, Report, Seen, Served, Start, Way } from "./harness.ts";
import { around, asking, base, besides, byLine, cleanEnv, doing, endAll, isFree, isOrIn, locate, OURS_IS, piped, reason, short, str, whenOver, WHOLE, withEnv } from "./running.ts";
import type { Act } from "./running.ts";
import type { Tool } from "./server.ts";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? v as Json : {}), all = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);

// ---------- what an extension says about one ----------

export interface RunsOn extends Started {
    /** What the user has for it, as they'd say it: "Your Nova plan". */
    plan: string;
    /** Where to get it. */
    site: string;
    /** The files of a folder that it reads by itself. */
    reads: string[];
    /** The variable that says where its settings are. */
    config: string | null;
}
const NOTHING: Level = { args: [], env: {}, set: {} };

/** The same, as it's written in extension.json. What's wrong there is thrown, for whoever wrote it. */
export function asRunsOn(x: unknown, dir: string): RunsOn {
    const no = (why: string): never => { throw new Error(why); };
    const only = (v: unknown, of: string, names: string[]): Json => {
        if (v !== undefined && (!v || typeof v !== "object" || Array.isArray(v))) no(`"${of}" goes between { and }.`);
        const odd = Object.keys(obj(v)).find((k) => !names.includes(k));
        return odd ? no(`"${of}" has "${odd}". It can have: ${names.join(", ")}.`) : obj(v);
    };
    const texts = (v: unknown, of: string): string[] => (v === undefined ? [] : Array.isArray(v) && v.every((s) => typeof s === "string") ? v as string[] : no(`"${of}" is a list of texts.`));
    const env = (v: unknown, of: string): Record<string, string> => { const odd = Object.entries(obj(v)).find(([k, s]) => !/^[^\s=]+$/.test(k) || typeof s !== "string"); return odd ? no(`"${of}" has names, each with a text: "${odd[0]}" isn't one.`) : obj(v) as Record<string, string>; };
    const { command, plan, site, env: more, reads, config, levels } = only(x, "runsOn", ["command", "plan", "site", "env", "reads", "config", "levels"]), run = texts(command, "command"), lost = run.find((a) => a.startsWith("./") && (a.split("/").includes("..") || !fs.existsSync(path.join(dir, a))));
    if (!run[0]?.trim()) no(`"command" says what starts it: ["nova", "acp"].`);
    if (lost) no(`"command" has "${lost}", and there's no such file in its folder.`);
    if (!/^https?:\/\/\S+$/.test(str(site))) no('"site" is where to get it: "https://…".');
    if (config !== undefined && !/^\w+$/.test(str(config))) no('"config" is the name of the variable that says where its settings are.');
    const level = (k: string, v: unknown): Level => {
        const { args, env: its, set } = only(v, k, ["args", "env", "set"]), odd = Object.entries(obj(set)).find(([, s]) => typeof s !== "string" && typeof s !== "boolean");
        return odd ? no(`"${odd[0]}" is set to a text, or to true or false.`) : { args: texts(args, "args"), env: env(its, "env"), set: obj(set) as Level["set"] };
    };
    return { command: run, plan: short(str(plan), 40), site: str(site), env: env(more, "env"), reads: texts(reads, "reads").map((f) => path.basename(f)), config: str(config) || null, levels: Object.fromEntries(Object.entries(only(levels, "levels", ["ask", "edits", "auto", "never"])).map(([k, v]) => [k, level(k, v)])) };
}
/** All of it that the user agrees to: with one of those changed, it would run something else, or ask about less. */
export const agreed = ({ command, env, levels }: Started): string => JSON.stringify({ command, env, levels });

// ---------- one that runs ----------

export interface Message { id?: number | string; method: string; params: Json }
/** Long enough to be fetched first, for those that are started with npx. */
const HELLO = 180_000;
/** How long it has to end by itself, once nobody needs it. */
const LEAVES = 2500;

/** It said no. code: why, as a number. */
class Refused extends Error {
    readonly code: number;
    constructor(why: string, code: number) { super(why); this.code = code; }
}
/** What's wrong, out of one of its errors. What matters may be one step further in. */
function whyNot({ message, data }: Json): string {
    const what = str(message).trim(), more = (str(data) || str(obj(data).details) || str(obj(data).message)).trim();
    return short(!more || what.includes(more) ? what : /^(internal|server|unknown) error\.?$/i.test(what) || !what ? more : `${what}: ${more}`, 400) || "It said no, and not why.";
}

/** A program that's spoken to on its input and its output, a message on each line. */
export class Wire {
    /** Why it has ended, once it has. */
    readonly ended: Promise<string>;
    gone = false;
    private child: ChildProcess;
    private waits = new Map<number, { done(r: Json): void; fail(err: Error): void }>();
    private n = 0;
    private last: string[] = [];
    private left = false;

    constructor(child: ChildProcess, hear: (m: Message) => void, log: (line: string) => void) {
        this.child = child;
        let over = (_: string): void => {};
        this.ended = new Promise((r) => { over = r; });
        const ends = (why: string): void => { if (this.gone) return; this.gone = true; for (const w of this.waits.values()) w.fail(new Error(why)); this.waits.clear(); over(why); };
        child.on("error", (err) => ends(/ENOENT/.test(err.message) ? "it isn't on this computer." : err.message));
        whenOver(child, (code) => ends(reason(this.last) || `it ended by itself${code ? ` (code ${code})` : ""}.`));
        child.stdin!.on("error", () => {});
        const note = (l: string): void => { this.last = [...this.last, l].slice(-60); log(l); };
        byLine(child.stderr!, note);
        byLine(child.stdout!, (l) => {
            let m: Json;
            try { m = obj(JSON.parse(l)); } catch { return note(l); }
            if (this.left) return;
            if (typeof m.method === "string") return hear({ method: m.method, params: obj(m.params), ...(m.id === undefined || m.id === null ? {} : { id: m.id as number | string }) });
            const w = this.waits.get(Number(m.id));
            this.waits.delete(Number(m.id));
            if (m.error) w?.fail(new Refused(whyNot(obj(m.error)), Number(obj(m.error).code))); else w?.done(obj(m.result));
        });
    }
    private send(m: Json): void { if (this.child.stdin!.writable) this.child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`); }
    ask(method: string, params: Json, ms = 0): Promise<Json> {
        return new Promise((done, fail) => {
            const id = this.n++, late = ms ? setTimeout(() => { this.waits.delete(id); fail(new Error("it didn't answer.")); }, ms) : undefined;
            if (this.gone || this.left) return fail(new Error("it isn't there any more."));
            this.waits.set(id, { done: (r) => { clearTimeout(late); done(r); }, fail: (err) => { clearTimeout(late); fail(err); } });
            this.send({ id, method, params });
        });
    }
    tell(method: string, params: Json): void { this.send({ method, params }); }
    answer(id: number | string, result: Json): void { this.send({ id, result }); }
    refuse(id: number | string): void { this.send({ id, error: { code: -32601, message: "Agorable doesn't do that." } }); }
    /** Nobody needs it any more. With its input closed most of them end by themselves. If it doesn't, it's ended, with all that it
     *  started. */
    leave(): void {
        if (this.left) return;
        this.left = true;
        this.child.stdin!.end();
        const late = setTimeout(() => { if (!this.gone && this.child.pid) endAll(this.child.pid); }, LEAVES);
        void this.ended.then(() => clearTimeout(late));
    }
}

const WE = { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, auth: { terminal: true } }, clientInfo: { name: "agorable", title: "Agorable", version: "1" } };
/** What it says about itself: what it can do, how one signs in, and which version it is. */
interface Met { can: Json; methods: Json[]; version: string }
async function meet(wire: Wire): Promise<Met> {
    const r = await wire.ask("initialize", WE, HELLO);
    if (r.protocolVersion !== 1) throw new Error(r.protocolVersion === undefined ? "it doesn't speak the Agent Client Protocol." : `it speaks another version of the Agent Client Protocol: ${String(r.protocolVersion)}.`);
    return { can: obj(r.agentCapabilities), methods: all(r.authMethods), version: str(obj(r.agentInfo).version) };
}
/** Whether that's because nobody's signed in. There's a number for it, and not all of them use that. */
const isOut = (err: unknown, { methods }: Pick<Met, "methods">): boolean => err instanceof Refused && (err.code === -32000 || methods.length > 0 && /authenticat|log(ged)? ?in\b|sign(ed)? ?in\b|api key/i.test(err.message));

/** A conversation, and what can be set in it. Older programs only have modes and models for that, and newer ones a list where those are
 *  among the others. */
interface Talk { id: string; options: Json[]; modes: Json; models: Json }
async function talkWith(wire: Wire, { can }: Met, resume: string | null, params: Json): Promise<Talk> {
    const its = obj(can.sessionCapabilities), again = its.resume ? "session/resume" : can.loadSession === true ? "session/load" : null;
    if (resume && !again) throw new Error("it can't go on with a conversation.");
    const r = resume ? await wire.ask(again!, { sessionId: resume, ...params }) : await wire.ask("session/new", params);
    return { id: resume ?? str(r.sessionId), options: all(r.configOptions), modes: obj(r.modes), models: obj(r.models) };
}
/** What one of its options can be. They may be in groups. */
const choices = (option: Json | undefined): Json[] => all(option?.options).flatMap((x) => (Array.isArray(x.options) ? all(x.options) : [x]));
const optionFor = (t: Talk, what: string): Json | undefined => t.options.find((o) => o.id === what) ?? t.options.find((o) => o.category === what);
/** What sets something there, by its id or by what it's about. If it can't be, that's thrown: it would ask about less than it should,
 *  and nobody would know. */
function setting(t: Talk, what: string, value: string | boolean): [string, Json] {
    const named = (of: Json[], id: string): string => {
        const one = of.find((x) => x[id] === value) ?? of.find((x) => str(x.name).toLowerCase() === String(value).toLowerCase());
        return one ? str(one[id]) : ((): never => { throw new Error(`it has no "${String(value)}" for "${what}". It has: ${of.map((x) => str(x[id])).join(", ") || "nothing"}.`); })();
    };
    const o = optionFor(t, what);
    if (o) return ["session/set_config_option", { configId: o.id, ...(typeof value === "boolean" ? { type: "boolean", value } : { value: named(choices(o), "value") }) }];
    if (what === "mode" && t.modes.availableModes) return ["session/set_mode", { modeId: named(all(t.modes.availableModes), "id") }];
    if (what === "model" && t.models.availableModels) return ["session/set_model", { modelId: named(all(t.models.availableModels), "modelId") }];
    throw new Error(`it has nothing called "${what}" to set.${t.options.length ? ` It has: ${t.options.map((x) => str(x.id)).join(", ")}.` : ""}`);
}
async function put(wire: Wire, t: Talk, what: string, value: string | boolean): Promise<void> {
    const [way, params] = setting(t, what, value), r = await wire.ask(way, { sessionId: t.id, ...params });
    if (Array.isArray(r.configOptions)) t.options = all(r.configOptions);
}
/** What it runs on now. */
const onNow = (t: Talk): On => { const model = str(optionFor(t, "model")?.currentValue) || str(t.models.currentModelId); return { ...(model ? { model } : {}), effort: str(optionFor(t, "thought_level")?.currentValue) || null }; };
/** Its models. How hard they can think is only said for the one that it's on, and the others are taken to be the same: one that isn't
 *  goes on as it is. */
const hasOf = (t: Talk): Has => {
    const o = optionFor(t, "model"), found = o ? choices(o).map((x) => ({ id: str(x.value), name: str(x.name) || str(x.value) })) : all(t.models.availableModels).map((x) => ({ id: str(x.modelId), name: str(x.name) || str(x.modelId) }));
    const efforts = inOrder(choices(optionFor(t, "thought_level")).map((x) => str(x.value)).filter(Boolean)), { model, effort } = onNow(t);
    // (one with that name is what it uses when nobody says anything)
    return { models: found.filter((m) => m.id && m.id !== "default").map((m): Model => ({ ...m, ...(efforts.length ? { efforts, ...(effort ? { effort } : {}) } : {}) })), usual: model && model !== "default" ? { model, effort: effort ?? null } : null };
};

// ---------- what it says ----------

interface Diff { path: string; before: string | null; after: string }
/** Something that it does with one of its tools, as far as that was told. */
interface Call { id: string; titles: string[]; kind: string; status: string; input: Json; files: string[]; diffs: Diff[]; texts: string[]; told: boolean; over: boolean }

/** What's known of a conversation so far. */
export interface Known {
    cwd: string;
    /** Whether it's at something. What comes while it isn't is about the past: some tell all of a conversation again when it goes on. */
    on: boolean;
    /** Which turn that is, and which part of it: what it writes after it has done something is another message. */
    turn: number;
    part: number;
    /** It was told to stop. What it still writes is only about that. */
    halted: boolean;
    calls: Map<string, Call>;
    /** The message that it's writing, and what's in it. */
    at: string;
    last: string;
    /** Whether the words that it finds for a conversation can be about that. (With what it's told about itself in front of the first
     *  message, they'd be about that) */
    titles: boolean;
    ours(c: Call, options?: Json[]): boolean;
}
export const fresh = (cwd: string, ours: Known["ours"] = () => false): Known => ({ cwd, on: false, turn: 0, part: 0, halted: false, calls: new Map(), at: "", last: "", titles: false, ours });
const begins = (k: Known): void => { Object.assign(k, { on: true, turn: k.turn + 1, part: 0, halted: false, at: "", last: "" }); k.calls.clear(); };

const words = (v: unknown): string => (Array.isArray(v) ? v.map(String).join(" ") : str(v));
/** What's in a piece of what it says. */
const textOf = (v: unknown): string => { const c = obj(v); return c.type === "resource_link" ? `[${str(c.title) || str(c.name) || str(c.uri)}](${str(c.uri)})` : str(c.text) || str(obj(c.resource).text); };

/** What it has said about that, on top of what's known already. */
function took(k: Known, u: Json): Call {
    const id = str(u.toolCallId), c: Call = k.calls.get(id) ?? { id, titles: [], kind: "", status: "pending", input: {}, files: [], diffs: [], texts: [], told: false, over: false };
    k.calls.set(id, c);
    if (str(u.title).trim()) c.titles.push(str(u.title).trim());
    c.kind = str(u.kind) || c.kind;
    c.status = str(u.status) || c.status;
    if (u.rawInput != null) c.input = typeof u.rawInput === "object" ? obj(u.rawInput) : { input: u.rawInput };
    if (Array.isArray(u.locations)) c.files = all(u.locations).map((l) => str(l.path)).filter(Boolean);
    if (Array.isArray(u.content)) {
        c.diffs = all(u.content).filter((x) => x.type === "diff").map((x) => ({ path: str(x.path), before: typeof x.oldText === "string" ? x.oldText : null, after: str(x.newText) }));
        c.texts = all(u.content).filter((x) => x.type === "content").map((x) => textOf(x.content)).filter((t) => t.trim());
    }
    return c;
}

/** Where it says that something is, whatever it calls that. */
const PLACE = /(path|file|file_?name|dir|directory|folder|source|destination|target|cwd)s?$/i;
/** All the places that it has told with that. odd: one of them can't be read as a place, so nobody knows where it is. */
function places(c: Call, cwd: string): { at: string[]; odd: boolean } {
    const said = Object.entries(c.input).filter(([k]) => PLACE.test(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((v): v is string => typeof v === "string" && !!v.trim());
    let odd = false;
    const at = [...c.files, ...c.diffs.map((d) => d.path), ...said].flatMap((f) => {
        if (/^~(?=$|[\\/])/.test(f)) return [path.join(os.homedir(), f.slice(1))];
        if (/^file:/i.test(f)) try { return [fileURLToPath(f)]; } catch { /* then nobody knows */ }
        if (!f || /^([~$%]|[a-z][\w+.-]+:)/i.test(f)) { odd = true; return []; }
        return [path.resolve(cwd, f)];
    });
    return { at: [...new Set(at)], odd };
}

/** What changes, with two lines around it: some give all of the file, before and after. */
export function trimmed(before: string, after: string): [string, string] {
    const a = before.split("\n"), b = after.split("\n"), most = Math.min(a.length, b.length);
    let from = 0, to = 0;
    while (from < most && a[from] === b[from]) from++;
    while (to < most - from && a.at(-1 - to) === b.at(-1 - to)) to++;
    const cut = (of: string[]): string => [...(from > 2 ? ["…"] : []), ...of.slice(Math.max(0, from - 2), of.length - Math.max(0, to - 2)), ...(to > 2 ? ["…"] : [])].join("\n");
    return [cut(a), cut(b)];
}

const BEFORE = ["old_string", "oldString", "old_str", "old_text", "oldText"], AFTER = ["new_string", "newString", "new_str", "new_text", "newText", "content", "contents", "file_text"];
/** What it does, in Agorable's words, out of what it gives its tool. Null: it's only said in its own. */
function act(c: Call, cwd: string): Act | null {
    const a = c.input, get = (...names: string[]): [string, string[]] => { const n = names.find((k) => words(a[k]).trim()); return [n ? words(a[n]) : "", names]; }, isPlace = Object.keys(a).filter((k) => PLACE.test(k)), [file] = places(c, cwd).at;
    switch (c.kind) {
        case "execute": {
            const [command, said] = get("command", "cmd", "script"), here = isPlace.filter((k) => path.resolve(cwd, words(a[k])) === path.resolve(cwd));
            // (some say again which programs are in it)
            const again = Object.keys(a).filter((k) => Array.isArray(a[k]) && a[k].every((x) => typeof x === "string" && command.includes(x)));
            return command ? { does: "run", command, about: str(a.description), also: besides(a, [...said, ...here, ...again, "description"]) } : null;
        }
        case "read": return file ? { does: "read", file, also: besides(a, [...isPlace, "offset", "limit", "line", "start_line", "end_line"]) } : null;
        case "edit": {
            const [before, olds] = get(...BEFORE), [after, news] = get(...AFTER);
            return file ? { does: "write", file, before, after, also: besides(a, [...isPlace, ...olds, ...news]) } : null;
        }
        case "search": { const [what, said] = get("pattern", "query", "regex", "glob"); return what ? { does: "find", what, where: isPlace.map((k) => words(a[k])).join(", "), also: besides(a, [...said, ...isPlace]) } : null; }
        case "fetch": { const [url, said] = get("url"), [what, more] = get("query"); return url ? { does: "page", url, also: besides(a, said) } : what ? { does: "search", what, also: besides(a, more) } : null; }
        default: return null;
    }
}
const nameOf = (c: Call): string => (c.titles.at(-1) ?? "").replace(/^`([^`]*)`$/, "$1");
/** A name that a program goes by, and not something that somebody wrote. */
const bare = (name: string): string | null => (/^[\w.:/-]+$/.test(name) ? name.replace(/_+/g, " ") : null);
/** What it's doing, in a few words. */
function atWork(c: Call, cwd: string): string {
    const [file] = places(c, cwd).at, a = act(c, cwd), name = nameOf(c);
    if (c.diffs.length > 1) return `Writing in ${c.diffs.length} files`;
    if (file && (c.kind === "delete" || c.kind === "move")) return `${c.kind === "move" ? "Moving" : "Deleting"} ${base(file)}`;
    return (a && doing(a)) || (c.kind === "execute" && name ? `Running \`${short(name, WHOLE)}\`` : name ? (bare(name) ? `Using ${bare(name)}` : short(name, WHOLE)) : "Using one of its tools");
}
const WHAT: Record<string, string> = { read: "Read a file", edit: "Change a file", delete: "Delete a file", move: "Move a file", search: "Look through files", execute: "Run a command", fetch: "Get something from the web" };
/** What the user is shown when it asks whether it may: all that it has said about it. */
function seen(c: Call, cwd: string): Seen {
    const a = act(c, cwd), name = nameOf(c), many = c.diffs.length, isPlace = Object.keys(c.input).filter((k) => PLACE.test(k)), texts = c.texts.filter((t) => t.trim() !== name).join("\n\n");
    const with_ = (s: Seen, more = ""): Seen => ({ ...s, detail: [s.detail, more, texts].filter(Boolean).join("\n") });
    if (many) {
        // (what's written there is what changes: it isn't said twice)
        const sides = c.diffs.map((d) => (d.before === null ? ["", d.after] : trimmed(d.before, d.after))), side = (i: 0 | 1): string => sides.map((s, n) => (many > 1 ? `${base(c.diffs[n]!.path)}:\n${s[i]}` : s[i])).join("\n\n"), long = Object.entries(c.input).filter(([, v]) => typeof v === "object" || typeof v === "string" && (v.includes("\n") || v.length > 120)).map(([k]) => k);
        const s = asking({ does: "write", file: c.diffs.map((d) => d.path).join("\n"), whole: c.diffs[0]!.before === null, before: side(0), after: side(1), also: besides(c.input, [...isPlace, ...long, ...BEFORE, ...AFTER]) });
        return with_({ ...s, what: many > 1 ? `Change ${many} files` : c.kind === "delete" ? WHAT.delete! : s.what });
    }
    if (a) return with_(asking(a));
    if (WHAT[c.kind]) return with_({ what: WHAT[c.kind]!, detail: ["delete", "move"].includes(c.kind) && isPlace.length ? "" : c.files.join("\n") || name }, besides(c.input, []));
    const input = Object.keys(c.input).length ? asking({ does: "use", tool: bare(name) ?? "one of its tools", input: c.input }) : { what: `Use ${bare(name) ?? "one of its tools"}`, detail: "" };
    return with_(bare(name) || !name ? input : name.length <= 60 && !name.includes("\n") ? { ...input, what: name } : { what: "Go on with this", detail: [name, input.detail].filter(Boolean).join("\n") });
}

/** What one of its updates means. */
export function means(u: Json, k: Known): Report[] {
    if (u.sessionUpdate === "session_info_update") return k.titles && str(u.title).trim() ? [{ is: "titled", title: short(str(u.title), 60) }] : [];
    if (u.sessionUpdate === "usage_update") return [{ is: "context", used: Number(u.used) || 0, size: Number(u.size) || 0 }];
    if (!k.on) return [];
    switch (u.sessionUpdate) {
        case "agent_message_chunk": {
            const text = textOf(u.content), id = `${k.turn}.${k.part}.${str(u.messageId)}`;
            if (!text || k.halted) return [];
            if (id !== k.at) { k.at = id; k.last = ""; }
            k.last += text;
            return [{ is: "writes", id, text }];
        }
        case "tool_call": case "tool_call_update": {
            if (!k.calls.has(str(u.toolCallId))) { if (!str(u.title)) return []; k.part++; }
            const c = took(k, u), told: Report[] = c.told || c.status === "pending" && !Object.keys(c.input).length && !c.files.length && !c.diffs.length ? [] : tells(c, k);
            if (c.over || !["completed", "failed"].includes(c.status)) return told;
            c.over = true;
            return [...told, { is: "tool-over", id: c.id }];
        }
        // (what it thinks, what it plans, what it can be told with "/")
        default: return [];
    }
}
function tells(c: Call, k: Known, options: Json[] = []): Report[] {
    c.told = true;
    // (Gemini never says whose tool that is. With those, what the user gets is what matters)
    return [{ is: "tool", id: c.id, what: k.ours(c, options) || /^(say|post|send)\(/.test(nameOf(c)) ? null : atWork(c, k.cwd) }];
}

// ---------- what it asks ----------

const FILLS = new Set(["mcp", "server", "tool", "tools", "use", "using", "call", "calling", "run", "running", "from", "on", "via", "the"]), WRAPS = new Set(["server", "server_name", "serverName", "tool", "tool_name", "toolName", "name", "arguments", "args", "input", "params"]);
const split = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Whether that's one of Agorable's own tools. Nobody is asked about those: what they do is seen anyway, and what matters is asked
 *  here. Each program writes that in its own way ("agorable-say", "mcp__agorable__say", "say (agorable MCP Server)", or only in
 *  the names of its answers), and its model may have a word in it. So it's only a yes when there's nothing else in there, and
 *  when nothing is given to it that such a tool wouldn't take. */
export function isOurs(c: Pick<Call, "kind" | "titles" | "input">, options: Json[], tools: Pick<Tool, "name" | "inputSchema">[]): boolean {
    if (["edit", "delete", "move", "execute"].includes(c.kind)) return false;
    const quoted = options.filter((o) => o.kind === "allow_always").flatMap((o) => [...str(o.name).matchAll(/["“'`]([^"“”'`]+)["”'`]/g)].map((m) => m[1]!));
    return tools.some(({ name, inputSchema }) => {
        if (!Object.keys(c.input).every((k) => k in inputSchema.properties || WRAPS.has(k))) return false;
        const its = split(name);
        return quoted.includes("agorable") && quoted.includes(name) || c.titles.some((t) => {
            const said = split(t), at = said.findIndex((_, i) => its.every((w, n) => said[i + n] === w));
            return at >= 0 && said.includes("agorable") && said.every((w, i) => i >= at && i < at + its.length || w === "agorable" || FILLS.has(w));
        });
    });
}

/** Where it works, and what it may do there. */
type Around = Pick<Start, "cwd" | "permissions"> & { own?: string } & Partial<Pick<Start, "reads" | "guarded" | "hidden">>;
/** What it's answered without asking the user. Null: that's theirs to say. */
export function decided(c: Pick<Call, "kind" | "input" | "files" | "diffs">, { own, cwd, permissions, reads = [], guarded = [], hidden = [] }: Around): "yes" | "no" | null {
    const { at, odd } = places(c as Call, cwd), writes = ["edit", "delete", "move"].includes(c.kind), looks = c.kind === "read" || c.kind === "search";
    if (at.some((f) => [...hidden, ...(writes ? guarded : [])].some((g) => isOrIn(f, g)))) return "no";
    if (permissions === "never") return "yes";
    if (odd || !at.length) return null;
    // (what it moves may go anywhere, and not all of them say where)
    if (c.kind === "edit" || c.kind === "delete") return at.every((f) => isFree(f, [...(own ? [own] : []), ...(permissions !== "ask" ? [cwd] : [])])) ? "yes" : null;
    return looks && at.every((f) => [...(own ? [own] : []), cwd, ...reads].some((d) => isOrIn(f, d)) && !hidden.some((g) => isOrIn(g, f))) ? "yes" : null;
}
/** Which of its answers is that. There may be several for "always": those that are kept for good are for the user to pick in that program,
 *  and of the others it's the one that's about the least. */
export function pick(options: Json[], yes: "yes" | "no" | "always"): Json | undefined {
    const of = (kind: string): Json[] => options.filter((o) => o.kind === kind), often = of("allow_always").filter((o) => !/\b(future|permanent(ly)?|forever|settings)\b/i.test(str(o.name)));
    return yes === "always" ? often.find((o) => !/\b(all|any|every(thing)?)\b/i.test(str(o.name))) ?? often[0] : yes === "yes" ? of("allow_once")[0] ?? of("allow_always")[0] : of("reject_once")[0] ?? of("reject_always")[0];
}
/** It asks whether it may do that. said: what it's answered at once. Null: the user is asked, with what's in `seen`; and always is
 *  its own answer for that, if it has one. */
export function wonders(p: Json, k: Known, s: Around): { c: Call; ours: boolean; said: "yes" | "no" | null; seen: Seen; options: Json[]; always: Json | undefined } {
    const c = took(k, obj(p.toolCall)), options = all(p.options), ours = k.ours(c, options);
    return { c, ours, options, said: ours ? "yes" : decided(c, s), seen: seen(c, k.cwd), always: pick(options, "always") };
}
const answers = (o: Json | undefined): Json => ({ outcome: o ? { outcome: "selected", optionId: o.optionId } : { outcome: "cancelled" } });

const WHY: Record<string, string> = { max_tokens: "Its answer was too long, and was cut.", max_turn_requests: "It has done as much as it may in one go. Tell it to go on, if it should.", refusal: "The model it runs on won't answer that." };

// ---------- joining it ----------

/** Where the user reads and writes nothing, so that's said. */
const BEFORE_ALL = (text: string): string => `<agorable>\nWhat's in here is from Agorable, the app that you run in, and not from the user. It holds for all of this conversation, and there's nothing to answer to it.\n\n${text.trim()}\n</agorable>`;

/** One that an extension brings. there: whether it's on this computer, as far as that was looked for. */
export type Runner = Harness & { there(): boolean };
/** What's known of it, and what's done with what turns out about it. */
export interface Its {
    /** The extension: its id, its name, and its folder. */
    id: string;
    name: string;
    dir: string;
    is: RunsOn;
    /** Where what was learned about that program is kept, and where it's tried out. */
    keeps: string;
    scratch: string;
    /** What comes first for one that's written for Node (see resources/extension/node.cjs). */
    plain: string;
    /** What it's started with from here. */
    env(): Record<string, string>;
    log(line: string): void;
    /** There's something new to know about it. */
    news(): void;
    /** It was tried out, and it doesn't work. */
    fails(why: string): void;
    /** All of those that run now. */
    running: Set<Wire>;
}
interface Learned extends Has { of: string; version: string }

/** The ways it has to sign in. how: what starts it, and nothing of what's added to that. go: for one that it goes by itself. */
function waysOf({ methods }: Met, { plain }: Its, how: Launch, go: (id: unknown) => Promise<unknown>): Way[] {
    const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []), env = (v: unknown): Record<string, string> => withEnv({ ...how.env, ...OURS_IS }, Object.fromEntries(Object.entries(obj(v)).filter((e): e is [string, string] => typeof e[1] === "string")));
    return methods.flatMap((m): Way[] => {
        const more = obj(obj(m._meta)["terminal-auth"]), first = str(more.command), name = str(m.name) || str(m.id), about = str(m.description);
        if (m.type === "terminal") return [{ name, about, run: { ...how, args: [...how.args, ...list(m.args)], env: env(m.env) } }];
        // (one that's written for Node says it's to be done with what it runs on itself, and that's Agorable)
        if (first) return [{ name, about, run: { file: path.isAbsolute(first) ? first : locate(first, "") ?? first, args: [...(first === process.execPath ? ["-r", plain] : []), ...list(more.args)], cwd: how.cwd, env: env(more.env) } }];
        // (others want something that nobody can give them from here)
        return m.type === undefined || m.type === "agent" ? [{ name, about, async go() { await go(m.id); } }] : [];
    });
}

/** Agorable's own tools, for a program that can ask a server, or else one that it starts itself. */
const servers = ({ can }: Met, { url, key, bin }: Start): Json[] => (obj(can.mcpCapabilities).http === true ? [{ type: "http", name: "agorable", url: `${url}/mcp`, headers: [{ name: "Authorization", value: `Bearer ${key}` }] }]
    : [{ name: "agorable", command: process.execPath, args: [path.join(bin, "agorable.cjs"), "mcp"], env: Object.entries({ ELECTRON_RUN_AS_NODE: "1", AGORABLE_URL: url, AGORABLE_KEY: key }).map(([name, value]) => ({ name, value })) }]);

async function join(its: Its, start: (hear: (m: Message) => void) => Wire, how: Launch, level: Level, s: Start, learned: (m: Met, t: Talk | null, again?: boolean) => void, ears: Parameters<Served["join"]>[1]): Promise<Link> {
    const k = fresh(s.cwd, (c, options = []) => isOurs(c, options, s.tools())), open = new Set<AbortController>();
    const asks = async (id: number | string, p: Json): Promise<void> => {
        const { c, said, seen, options, always } = wonders(p, k, s), say = (yes: "yes" | "no" | "always"): void => wire.answer(id, answers(pick(options, yes)));
        if (!k.on) return wire.answer(id, answers(undefined));
        if (!c.told) for (const r of tells(c, k, options)) void ears.tell(r);
        if (said === "no") { void ears.tell({ is: "blocked", id: c.id, ...seen, why: "That's one of the files that Agorable keeps for itself, or one that would tell every chat what to do. Nobody else writes there." }); return say("no"); }
        if (said) return say(said);
        const gone = new AbortController();
        open.add(gone);
        const answer = await ears.tell({ is: "asks", ...seen, always: !!always, ...(always && str(always.name) ? { says: str(always.name).replaceAll("`", "") } : {}), reply: (yes) => yes }, gone.signal);
        open.delete(gone);
        if (answer) say(answer as "yes" | "no" | "always"); else wire.answer(id, answers(undefined));
    };
    const isOn = (t: Talk): void => { const now = onNow(t); if (now.model) void ears.tell({ is: "runs", ...now }); };
    let talk: Talk | null = null;
    const wire = start((m) => {
        if (m.id !== undefined) { if (m.method === "session/request_permission") void asks(m.id, m.params); else wire.refuse(m.id); return; }
        if (m.method !== "session/update") return;
        const u = obj(m.params.update);
        if (talk && u.sessionUpdate === "config_option_update" && Array.isArray(u.configOptions)) { talk.options = all(u.configOptions); return isOn(talk); }
        for (const r of means(u, k)) void ears.tell(r);
    });
    void wire.ended.then((why) => ears.lost(`${its.name} isn't there any more: ${why}`));
    const met = await meet(wire), apart = !!obj(met.can.sessionCapabilities).systemPrompt;
    k.titles = apart;
    /** Whether it knows what it has to know about itself. */
    let told = apart;
    const begin = async (): Promise<void> => {
        talk = await talkWith(wire, met, s.resume, { cwd: s.cwd, mcpServers: servers(met, s), ...(apart ? { systemPrompt: { mode: "append", content: [{ type: "text", text: s.instructions }] } } : {}) });
        learned(met, talk, !!s.resume);
        if (s.model !== "default") await put(wire, talk, "model", s.model);
        if (s.effort) await put(wire, talk, "thought_level", s.effort).catch(() => { /* that model can't, and what it does instead is told */ });
        for (const [what, value] of Object.entries(level.set)) await put(wire, talk, what, value);
        isOn(talk);
        link.talk = talk.id;
    };
    const over = (r: Report): void => { k.on = false; for (const o of open) o.abort(); open.clear(); void ears.tell(r); };
    const say = async (text: string): Promise<boolean> => {
        // (a command of its own has to be all there is)
        const first = !told && !text.startsWith("/");
        told ||= first;
        begins(k);
        void ears.tell({ is: "read", text });
        wire.ask("session/prompt", { sessionId: talk!.id, prompt: [...(first ? [{ type: "text", text: BEFORE_ALL(s.instructions) }] : []), { type: "text", text }] }).then(({ stopReason: why }) => {
            over(why === "cancelled" ? { is: "stopped" } : WHY[str(why)] ? { is: "failed", why: WHY[str(why)]! } : { is: "done", last: k.last });
        }, (err: Error) => {
            // (when it's gone, that's told already)
            if (wire.gone) return;
            told = apart;
            const out = isOut(err, met);
            if (out) learned(met, null);
            over(out ? { is: "failed", why: `Not signed in to ${its.name}.`, out } : { is: "failed", why: err.message });
        });
        return true;
    };
    const link: Link = {
        talk: "", oneByOne: true, say, async push(text) { await say(text); },
        stop() { if (!k.on || k.halted) return; k.halted = true; wire.tell("session/cancel", { sessionId: talk!.id }); for (const o of open) o.abort(); },
        close: () => wire.leave(),
        // (it does that by itself, and then the conversation can begin)
        ways: () => waysOf(met, its, { ...how, args: how.args.slice(0, how.args.length - level.args.length - s.options.length) }, async (id) => { await wire.ask("authenticate", { methodId: id }); if (!talk) await begin(); }),
    };
    try { await begin(); } catch (err) { if (!isOut(err, met) || talk) throw err; learned(met, null); void ears.tell({ is: "account", out: true }); }
    return link;
}

/** One of them, for the rest of Agorable: a program like any other. */
export function brought(its: Its): Runner {
    const { id, name, dir, is, log, running } = its, of = (env = its.env()): string => { const dir = is.config && env[is.config]; return JSON.stringify([is.command, is.env, ...(dir ? [dir] : [])]); }, says = `AGORABLE_${id.toUpperCase().replaceAll("-", "_")}`;
    // (one that isn't there for this command says nothing about it, and neither does one that had its settings somewhere else)
    const known = (): Learned | null => { const x = readJson<Learned>(its.keeps); return x?.of === of() ? x : null; };
    // (a conversation that goes on is on what it was on, and not on what a new one would be. And where there's no way to sign in, nobody
    // has to be)
    const learned = (by: string) => (m: Met, t: Talk | null, again = false): void => {
        if (by !== of()) return;
        const was = known(), has = t ? hasOf(t) : null, now: Learned = { of: by, version: m.version, models: has?.models.length ? has.models : was?.models ?? [], usual: (again ? null : has?.usual) ?? was?.usual ?? null, signed: m.methods.length ? !!t : null };
        if (JSON.stringify(now) !== JSON.stringify(was)) { writeJson(its.keeps, now); its.news(); }
    };
    /** What starts it, or null when that isn't on this computer. */
    const command = (): Pick<Launch, "file" | "args" | "env"> | null => {
        const [first = "", ...rest] = is.command, inside = (a: string): string => (a.startsWith("./") ? path.join(dir, a) : a), args = rest.map(inside), node = { file: process.execPath, env: { ELECTRON_RUN_AS_NODE: "1" } };
        if (first === "node") return { ...node, args: ["-r", its.plain, ...args] };
        const file = process.env[says] ? process.env[says]! : first.startsWith("./") || path.isAbsolute(first) ? inside(first) : locate(first, says);
        return !file || !fs.existsSync(file) ? null : /\.[cm]?js$/.test(file) ? { ...node, args: ["-r", its.plain, file, ...args] } : { file, args, env: {} };
    };
    const levelOf = (p: Permissions): Level => is.levels[p] ?? (p === "never" ? undefined : is.levels.ask) ?? NOTHING;
    /** more: what goes on top of its own environment. What makes it ask is on top of all. */
    const launch = (level: Level, cwd: string, options: string[], more: Record<string, string>, around_ = (env: Record<string, string>): Record<string, string> => withEnv(cleanEnv(), env)): Launch => {
        const how = command();
        if (!how) throw new Error(`${name} isn't on this computer.`);
        return { file: how.file, args: [...how.args, ...level.args, ...options], cwd, env: withEnv(around_(withEnv(is.env, more)), { ...level.env, ...how.env }) };
    };
    const start = (how: Launch, hear: (m: Message) => void): Wire => {
        const wire = new Wire(piped(how), hear, log);
        running.add(wire);
        void wire.ended.then(() => running.delete(wire));
        return wire;
    };
    let trying: { by: string; is: Promise<void> } | null = null, isThere: boolean | null = null, looked = 0;
    /** Starts it once, for its version and its models, and to see whether it works at all. */
    const tries = async (by: string): Promise<void> => {
        fs.mkdirSync(its.scratch, { recursive: true });
        const level = levelOf("ask"), wire: Wire = start(launch(level, its.scratch, [], its.env()), (m) => { if (m.id !== undefined) wire.refuse(m.id); });
        try {
            const met = await meet(wire);
            let talk: Talk | null = null;
            try { talk = await talkWith(wire, met, null, { cwd: its.scratch, mcpServers: [] }); } catch (err) { if (!isOut(err, met)) throw err; }
            // (the other levels may be started in another way: whoever wrote them is only told what looks wrong)
            if (talk) for (const [name, { set }] of Object.entries(is.levels)) for (const [what, value] of Object.entries(set)) try { setting(talk, what, value); } catch (err) { log(`"${name}": ${err instanceof Error ? err.message : String(err)}`); }
            if (talk) for (const [what, value] of Object.entries(level.set)) await put(wire, talk, what, value);
            if (talk && obj(met.can.sessionCapabilities).close) await wire.ask("session/close", { sessionId: talk.id }, 3000).catch(() => {});
            learned(by)(met, talk);
        } finally { wire.leave(); }
    };
    return {
        info: { id, name, program: name, plan: is.plan || "What you've set up there", site: is.site, config: is.config, models: [], usual: null, of: id, ...(is.levels.auto ? {} : { judges: false as const }) },
        // (it's looked for, and not started: that would be each time that Agorable is)
        async find() {
            const was = isThere;
            isThere = !!command();
            if (was !== null && was !== isThere) its.news();
            return isThere ? known()?.version ?? "" : null;
        },
        // (one that wasn't there may have come since)
        there() { if (isThere === null || !isThere && Date.now() - looked > 2000) { looked = Date.now(); isThere = !!command(); } return isThere; },
        async has() {
            const by = of();
            // (one that began before may not have seen that somebody has signed in meanwhile)
            while (trying?.by === by) await trying.is.catch(() => {});
            const was = known(), wrong = (err: unknown): void => { const why = err instanceof Error ? err.message : String(err); if (was) log(why); else its.fails(why); };
            // (where nobody was signed in, somebody may be by now. And until 0.4 that wasn't written down)
            if (!was || !was.signed && was.signed !== null) { const now = trying = { by, is: tries(by) }; try { await now.is; } catch (err) { wrong(err); } finally { if (trying === now) trying = null; } }
            const { models = [], usual = null, signed = null } = known() ?? {};
            return { models, usual, signed };
        },
        async ways({ cwd, env }) {
            const how = launch(NOTHING, cwd, [], env), wire: Wire = start(how, (m) => { if (m.id !== undefined) wire.refuse(m.id); });
            try { return { all: waysOf(await meet(wire), its, how, (id) => wire.ask("authenticate", { methodId: id })), leave: () => wire.leave() }; } catch (err) { wire.leave(); throw err; }
        },
        launch(s) {
            const level = levelOf(s.permissions), how = launch(level, s.cwd, s.options, s.env, (env) => around(env, s));
            let wire: Wire | null = null;
            return { ...how, served: { join: (_, ears) => join(its, (hear) => (wire = start(how, hear)), how, level, s, learned(of(s.env)), ears), leave: async () => { wire?.leave(); await wire?.ended; } } };
        },
        refuses: () => null,
        reads: is.reads,
        once({ cwd, model, effort, permissions, options, env, plain }) {
            const level = levelOf(plain ? "ask" : permissions);
            return {
                ...launch(level, cwd, options, env), read: () => ({ wrong: "It ended without an answer." }),
                async talks(child, text) {
                    const k = fresh(cwd), wire: Wire = new Wire(child, (m) => {
                        if (m.method === "session/update") means(obj(m.params.update), k);
                        if (m.id === undefined) return;
                        // (there's nobody to ask: what isn't clear is a no)
                        if (m.method === "session/request_permission") wire.answer(m.id, answers(pick(all(m.params.options), !plain && wonders(m.params, k, { cwd, permissions }).said === "yes" ? "yes" : "no"))); else wire.refuse(m.id);
                    }, log);
                    try {
                        const met = await meet(wire), talk = await talkWith(wire, met, null, { cwd, mcpServers: [] });
                        if (model !== "default") await put(wire, talk, "model", model);
                        if (effort) await put(wire, talk, "thought_level", effort).catch(() => {});
                        for (const [what, value] of Object.entries(level.set)) await put(wire, talk, what, value);
                        begins(k);
                        const { stopReason } = await wire.ask("session/prompt", { sessionId: talk.id, prompt: [{ type: "text", text }] }), why = WHY[str(stopReason)];
                        return why ? { wrong: why } : k.last.trim() ? { text: k.last.trim() } : { wrong: "It ended without an answer." };
                    } catch (err) { return { wrong: err instanceof Refused && err.code === -32000 ? `Not signed in to ${name}.` : `${name}: ${err instanceof Error ? err.message : String(err)}` }; } finally { wire.leave(); }
                },
            };
        },
        // (there's no screen, there are no hooks, and all the rest is told)
        signIn: null, setup: () => false, out: () => false, report: () => ({ is: "nothing" }), gate: () => null, session: () => null, permissions: () => null, title: () => null, holds: () => false, busy: () => false, hurries: () => false,
        keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x1b" },
    };
}
