// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The user's library of servers with tools (MCP). Who has which of them is up to the user, whatever program they run on.
//
// What's somewhere else is asked by Agorable: a program only knows an address here, with the key that it has for Agorable anyway, and
// what it asks goes there as it is, with what opens the door in it. So the user signs in once for all of them, no key is where an
// assistant works, and what goes wrong is said in plain words. What's a program on this computer is started by the one that it's for,
// through a helper (see "mcp" in resources/bin/agorable.cjs) that asks here what to start, and with which keys. So it ends with that
// one, and goes on while Agorable is being replaced.

import * as fs from "node:fs";
import * as http from "node:http";
import * as https from "node:https";
import * as path from "node:path";
import { isAddress, joined, serversIn, split } from "../shared/mcp.ts";
import type { McpInfo, McpServer, McpThere } from "../shared/types.ts";
import { slug } from "./files.ts";
import type { Given } from "./harness.ts";
import { challenge, enters, gatekeeper, Over, renewed, Unknown } from "./oauth.ts";
import type { Grant } from "./oauth.ts";
import { all as list, byLine, cleanEnv, endAll, locate, NODE, obj, pipedAs, reason as lastly, runWith, short, str, whenOver, WINDOWS, withEnv } from "./running.ts";
import type { Json } from "./running.ts";
import { isHere, origin, outside, reason, Shut, whole } from "./sources.ts";
import type { Keys } from "./sources.ts";

/** What's locked up of one. for: where that was given for, and it goes nowhere else. mine: an app that the user has made by hand, for a
 *  service that only lets in those that it knows. */
interface Locked { for: string; with: Record<string, string>; mine?: { id: string; secret: string }; grant?: Grant }
interface State { wrong: McpInfo["wrong"]; busy: McpInfo["busy"]; stop: AbortController | null; /** See McpInfo. */ app: boolean; /** What it has asked for that wasn't agreed to. */ more: string; renewing: Promise<Grant> | null; /** How many times it was started. */ n: number }

/** What the helper starts. as: the line is one text, and goes to the system as it is. */
export interface Starts { file: string; args: string[]; as: boolean; env: Record<string, string>; cwd: string }

const ME = { name: "agorable", version: "1" }, OLDER = "2025-11-25", NEWER = "2026-07-28", BOTH = "application/json, text/event-stream";
/** (some let nobody in who doesn't say what they are) */
const WHO = { "user-agent": "Agorable" };
const META = { _meta: { "io.modelcontextprotocol/protocolVersion": NEWER, "io.modelcontextprotocol/clientInfo": ME, "io.modelcontextprotocol/clientCapabilities": {} } };
/** How long it may take to answer when it's tried, in ms: a command may have to be downloaded first. */
const ANSWERS = 30_000, COMES = 180_000;
/** For how long what's passed on may be quiet before somebody is told that it's on its way. (From then on, nobody asks that again by themselves) */
const SOON = 2000;
/** An answer may have a picture in it, and a list of a hundred tools is long too: what's cut off can't be read at all. In letters. */
const LARGE = 200_000_000;

/** It said that there's no such thing, or that it wants to be asked in another way. */
class Refused extends Error {}
/** It doesn't let anybody in like that. said: how it put that. */
class Closed extends Error { said: string | undefined; constructor(said: string | undefined) { super("It doesn't let anybody in like that."); this.said = said; } }
const words = (err: unknown): string => (err instanceof Error ? err.message : String(err));

// ---------- one that's somewhere else ----------

const fresh = new https.Agent({ proxyEnv: process.env } as https.AgentOptions);
/** once: that isn't asked twice, so it doesn't go over a connection from before, that may be closed there by now. */
function sent(at: string, { method = "POST", headers, body, gone, once = false }: { method?: string; headers: Record<string, string>; body?: Buffer; gone: AbortSignal; once?: boolean }, left = 3): Promise<http.IncomingMessage & { at?: string }> {
    const to = new URL(at), secure = to.protocol === "https:";
    return new Promise((done, fail) => {
        const q = (secure ? https : http).request(to, { method, signal: gone, ...(secure ? { agent: once ? fresh : outside } : once ? { agent: false } : {}), headers: { ...headers, ...(body ? { "content-length": body.length } : {}) } }, (r) => {
            const next = r.headers.location && URL.canParse(r.headers.location, at) ? new URL(r.headers.location, at) : null;
            // (many want a slash at the end, or none. What opens the door goes nowhere else, though)
            if (next && [307, 308].includes(r.statusCode ?? 0) && left) { r.resume(); if (next.origin !== to.origin) fail(new Error(`It's somewhere else now: ${next.href}`)); else sent(next.href, { method, headers, body, gone, once }, left - 1).then(done, fail); return; }
            done(Object.assign(r, { at }));
        });
        q.on("error", (err: NodeJS.ErrnoException) => { if (q.reusedSocket && err.code === "ECONNRESET" && !gone.aborted) sent(at, { method, headers, body, gone, once }, left).then(done, fail); else fail(err); }).end(body);
    });
}
function unreachable(at: string, err: unknown): string {
    const code = str((err as { code?: string } | null)?.code), { host } = new URL(at);
    if (isHere(at) && code === "ECONNREFUSED") return `Nothing answers at ${host}.`;
    return !code ? words(err) : code === "ENOTFOUND" ? `There's no ${host}, or this computer isn't online.` : `${host} can't be reached (${code}).`;
}
/** What comes as it happens, one at a time. */
function events(from: NodeJS.ReadableStream, each: (data: string) => void): void {
    let data: string[] = [], rest = "";
    const line = (l: string): void => { if (!l) { if (data.length) each(data.join("\n")); data = []; } else if (l.startsWith("data:")) data.push(l.slice(5).replace(/^ /, "")); };
    from.setEncoding("utf8");
    from.on("data", (d: string) => { const ls = (rest + d).split(/\r\n|\n|\r(?!$)/); rest = ls.pop()!; for (const l of ls) line(l); }).on("end", () => { line(rest); line(""); });
}

/** Asks a server for its tools. Those from before 2026-07-28 have to be greeted first, and newer ones don't know that any more. */
async function toolsBy(ask: (method: string, params: Json) => Promise<Json>, tell: (method: string) => Promise<void>, speaks: (version: string) => void): Promise<string[]> {
    let more: Json = {}, first: Error | null = null;
    const has: string[] = [];
    try {
        const is = await ask("initialize", { protocolVersion: OLDER, capabilities: {}, clientInfo: ME });
        speaks(str(is.protocolVersion) || OLDER);
        await tell("notifications/initialized");
        if (!obj(is.capabilities).tools) return [];
    } catch (err) {
        if (!(err instanceof Refused)) throw err;
        speaks(NEWER);
        first = err;
        more = META;
    }
    for (let cursor = "", n = 0; n < 100; n++) {
        const r = await ask("tools/list", { ...more, ...(cursor ? { cursor } : {}) }).catch((err: Error) => { throw err instanceof Refused && first ? first : err; });
        has.push(...list(r.tools).map((t) => str(t.name)).filter(Boolean));
        first = null;
        cursor = str(r.nextCursor);
        if (!cursor) break;
    }
    return has;
}
const answered = (m: Json): Json => { if (m.error) throw new Refused(str(obj(m.error).message) || "It says no."); return obj(m.result); };

/** What a server at an address has, and where that is in the end. What's in the way is thrown. */
async function toolsAt(said: string, headers: Record<string, string>, gone: AbortSignal): Promise<{ at: string; tools: string[] }> {
    let at = said, n = 0, session = "", version = "";
    const post = async (method: string, params: Json, id: number | null): Promise<Json> => {
        const slow = AbortSignal.any([gone, AbortSignal.timeout(ANSWERS)]), newer = version === NEWER;
        let r: Awaited<ReturnType<typeof sent>>;
        try {
            r = await sent(at, { headers: { "content-type": "application/json", accept: BOTH, ...WHO, ...(session ? { "mcp-session-id": session } : {}), ...(version ? { "mcp-protocol-version": version } : {}), ...(newer ? { "mcp-method": method } : {}), ...headers }, body: Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...(id === null ? {} : { id }), method, params })), gone: slow });
        } catch (err) { throw new Error(gone.aborted ? "It was cancelled." : slow.aborted ? `${new URL(at).host} doesn't answer.` : unreachable(at, err)); }
        const status = r.statusCode ?? 0;
        at = r.at!;
        session ||= str(r.headers["mcp-session-id"]);
        if (status === 401 || status === 403 && /\bbearer\b/i.test(r.headers["www-authenticate"] ?? "")) { r.resume(); throw new Closed(r.headers["www-authenticate"]); }
        if (/text\/event-stream/.test(r.headers["content-type"] ?? "") && status < 400) return new Promise((done, fail) => {
            events(r, (data) => { let m: Json; try { m = obj(JSON.parse(data)); } catch { return; } if (m.id === id && (m.result || m.error)) { try { done(answered(m)); } catch (err) { fail(err as Error); } r.destroy(); } });
            r.on("error", (err) => fail(new Error(slow.aborted ? `${new URL(at).host} doesn't answer.` : unreachable(at, err)))).on("end", () => fail(new Error("It stopped in the middle of its answer.")));
        });
        const text = await whole(r, LARGE);
        let m: unknown;
        try { m = JSON.parse(text); } catch { m = null; }
        if (id === null) return {};
        if (obj(m).jsonrpc && (obj(m).error || status < 400)) return answered(obj(m));
        if (status === 400) throw new Refused(reason(text) || "It says no (400).");
        throw new Error([404, 405, 406, 410].includes(status) || status < 400 ? "There's no MCP server at that address." : `It says no (${status})${reason(text) ? `: ${reason(text)}` : "."}`);
    };
    const all = async (): Promise<{ at: string; tools: string[] }> => ({ tools: await toolsBy((method, params) => post(method, params, ++n), async (method) => { await post(method, {}, null); }, (v) => { version = v; }), at });
    try { return await all(); } finally { if (session) void sent(at, { method: "DELETE", headers: { "mcp-session-id": session, ...(version ? { "mcp-protocol-version": version } : {}), ...headers }, gone: AbortSignal.timeout(5000) }).then((r) => r.resume(), () => {}); }
}

// ---------- one that's started here ----------

/** (what comes from the Microsoft Store can be started, and not be looked at) */
const isThere = (f: string): boolean => { if (fs.existsSync(f)) return true; try { return WINDOWS && fs.lstatSync(f).isSymbolicLink(); } catch { return false; } };
const fromStore = (name: string): string | null => (WINDOWS ? (process.env.PATH ?? "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, `${name}.exe`)).find(isThere) ?? null : null);
/** What a command comes down to on this computer. What's in the way is thrown. */
function startsAs(runs: string): { file: string; args: string[]; as: boolean } {
    const [first = "", ...args] = split(runs), named = /[\\/]/.test(first), name = named ? first : first.replace(/\.(exe|cmd|bat)$/i, "");
    // (a name alone would be looked for where it works first, and whoever made that folder may have put something there)
    const file = named ? path.isAbsolute(first) && isThere(first) ? first : null : locate(name, "") ?? fromStore(name);
    if (!file) throw new Error(!first ? "There's nothing to start." : named ? path.isAbsolute(first) ? `There's no ${first} on this computer.` : `${first} has to be a full path: it's started from anywhere.` : `There's no ${name} on this computer.`);
    const run = runWith(file, args);
    return { file: run.file, args: [run.args].flat(), as: typeof run.args === "string" };
}
const environment = (...more: Record<string, string>[]): Record<string, string> => more.reduce(withEnv, cleanEnv());

/** What one that's started here has. */
function toolsOf(runs: string, more: Record<string, string>, cwd: string, gone: AbortSignal): Promise<string[]> {
    const { file, args, as } = startsAs(runs), env = environment(more), child = pipedAs({ file, args: as ? args[0]! : args, cwd, env }), waits = new Map<number, { done(r: Json): void; fail(err: Error): void }>(), last: string[] = [];
    let n = 0, over: Error | null = null;
    const say = (m: Json): void => { child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`); }, ends = (err: Error): void => { over ??= err; for (const w of waits.values()) w.fail(over); waits.clear(); };
    byLine(child.stdout, (line) => {
        let m: Json;
        try { m = obj(JSON.parse(line)); } catch { last.push(line); return; }
        const w = waits.get(Number(m.id));
        if (m.method) { if (m.id !== undefined) say({ id: m.id, ...(m.method === "ping" ? { result: {} } : { error: { code: -32601, message: "There's no such thing here." } }) }); } else if (w) { waits.delete(Number(m.id)); try { w.done(answered(m)); } catch (err) { w.fail(err as Error); } }
    });
    byLine(child.stderr, (line) => { last.push(line); last.splice(0, last.length - 40); });
    child.stdin.on("error", () => {});
    child.on("error", (err) => ends(new Error(`It can't be started: ${err.message}`)));
    whenOver(child, (code) => ends(new Error(endedWith(code, last))));
    gone.addEventListener("abort", () => ends(new Error("It was cancelled.")), { once: true });
    const late = setTimeout(() => ends(new Error("It was started, and it doesn't answer.")), COMES);
    const ask = (method: string, params: Json): Promise<Json> => new Promise((done, fail) => { if (over) return fail(over); waits.set(++n, { done, fail }); say({ id: n, method, params }); });
    return toolsBy(ask, async (method) => say({ method }), () => {}).finally(() => { clearTimeout(late); child.stdin.end(); setTimeout(() => { if (child.exitCode === null && child.pid) endAll(child.pid); }, 1500).unref(); });
}
/** What npm has in front of each of its lines, and what it says around what went wrong. */
const NPM = /^npm (error|ERR!)\s*(\d{3}\s*)?/, AROUND = /^(code|errno|syscall|path|dest) |^(A complete log|Note that|tarball|Not Found - GET)\b/;
/** Why, out of the last lines that it wrote: in one sentence, where there is one. */
function endedWith(code: number | null, last: string[]): string {
    const npm = last.filter((l) => NPM.test(l)).map((l) => l.replace(NPM, "").trim()).find((l) => l && !AROUND.test(l)), all = lastly(last).split("\n"), one = /^\s*(Uncaught )?[\w.]*(Error|Exception)\b/.test(all[0]!);
    const why = short(npm ?? ((one ? all[0]! : all.join("\n")) || last.at(-1) || ""), 400);
    return `It ended by itself${code ? ` (code ${code})` : ""}${why ? `: ${why}` : "."}`;
}

// ---------- the folder's own ----------

const OF_FOLDERS = ".mcp.json";
/** Those that are in the files of a folder, for everybody who works there. */
export function thereIn(folder: string): McpThere[] {
    try { return serversIn(fs.readFileSync(path.join(folder, OF_FOLDERS), "utf8")).map(({ name, at, runs }) => ({ name, at, runs, from: OF_FOLDERS })); } catch { return []; }
}
/** The same for a program that doesn't look for them there by itself: as they're written there, with what's in the environment put in. */
export function givenIn(folder: string, env: Record<string, string>): Given[] {
    let all: Json;
    try { all = obj(obj(JSON.parse(fs.readFileSync(path.join(folder, OF_FOLDERS), "utf8"))).mcpServers); } catch { return []; }
    const has = withEnv(cleanEnv(), env), put = (v: unknown): string => String(v ?? "").replace(/\$\{(\w+)(?::-([^}]*))?\}/g, (as, k: string, or?: string) => has[k] ?? or ?? as), each = (v: unknown): Record<string, string> => Object.fromEntries(Object.entries(obj(v)).map(([k, x]) => [k, put(x)]));
    return Object.entries(all).flatMap(([called, v]): Given[] => {
        // (nobody else goes by Agorable's own name: it isn't asked about its tools)
        const o = obj(v), name = called.replace(/[^\w-]+/g, "_").replace(/agorable/gi, "its"), url = put(o.url), command = put(o.command);
        if (isAddress(url)) return o.type === "sse" ? [] : [{ name, url, headers: each(o.headers) }];
        if (!command) return [];
        try { const { file, args, as } = startsAs(joined([command, ...(Array.isArray(o.args) ? o.args.map(put) : [])])); return [{ name, ...(as ? { file: command, args: Array.isArray(o.args) ? o.args.map(put) : [] } : { file, args }), env: each(o.env) }]; } catch { return [{ name, file: command, args: Array.isArray(o.args) ? o.args.map(put) : [], env: each(o.env) }]; }
    });
}

// ---------- the library ----------

interface Options {
    all(): McpServer[];
    /** Something more is known about one of them now. */
    learns(id: string, is: Partial<McpServer>): void;
    keys: Keys;
    /** There's something else to show. */
    news(): void;
    opens(url: string): void;
    /** Where those that are started here are tried. */
    scratch: string;
}

/** A name for a new one that all programs can take. Agorable's own goes by its name alone: nobody is asked about its tools. */
export const idOf = (name: string, all: Pick<McpServer, "id">[]): string => slug(slug(name).replace(/agorable/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "server", (x) => all.some((o) => o.id === x));

/** Which ones somebody was started with, and as they were then. */
export const served = (all: McpServer[]): string => all.map((s) => `${s.id}@${s.since}`).join(" ");

export class Servers {
    private o: Options;
    private states = new Map<string, State>();
    /** What's being passed on, and how that's given up. */
    private open = new Set<(why: string) => void>();
    constructor(o: Options) { this.o = o; }
    get passing(): number { return this.open.size; }

    list(): McpInfo[] { return this.o.all().map((s) => { const { wrong, busy, app } = this.of(s.id), is = this.locked(s); return { ...s, signed: s.signs ? !!is.grant : null, wrong, busy, lacks: Object.keys(s.with).filter((k) => s.with[k] === null && !is.with[k]), app: app || !!is.mine }; }); }
    private of(id: string): State { const is = this.states.get(id) ?? { wrong: null, busy: null, stop: null, app: false, more: "", renewing: null, n: 0 }; this.states.set(id, is); return is; }
    private get(id: string): McpServer { const s = this.o.all().find((x) => x.id === id); if (!s) throw new Error("That server isn't in the library any more."); return s; }
    private is(id: string, now: Partial<State>): void { const was = this.of(id), before = JSON.stringify([was.wrong, was.busy]); Object.assign(was, now); if (JSON.stringify([was.wrong, was.busy]) !== before) this.o.news(); }

    // ---------- what's locked up ----------

    private static where = (s: Pick<McpServer, "at" | "runs">): string => (s.at ? origin(s.at) : s.runs);
    private locked(s: McpServer): Locked {
        let is: Partial<Locked> = {};
        try { is = JSON.parse(this.o.keys.get(`mcp:${s.id}`) ?? "{}") as Partial<Locked>; } catch { /* as if there were none */ }
        return is.for === Servers.where(s) ? { with: {}, ...is } as Locked : { for: Servers.where(s), with: {} };
    }
    private lock(s: McpServer, now: Partial<Locked>): void { const { for: where, ...is } = { ...this.locked(s), ...now, for: Servers.where(s) }; this.o.keys.set(`mcp:${s.id}`, Object.keys(is.with).length || is.mine || is.grant ? JSON.stringify({ for: where, ...is }) : null); }
    /** What the user has given for it: only what's said changes. was: what it was until now, and what they gave for that is still good, as
     *  it's them who have changed it. */
    keep(s: McpServer, keys: Record<string, string>, mine: Locked["mine"] | null, was: McpServer | null): void {
        const before: Locked | null = was && { ...this.locked(was) }, same = !!before && (!s.at || before.for === origin(s.at)), said = Object.fromEntries(Object.entries(keys).filter(([k, v]) => s.with[k] === null && v.trim()).map(([k, v]) => [k, /^authorization$/i.test(k) && !/\s/.test(v.trim()) ? `Bearer ${v.trim()}` : v.trim()]));
        const all = { ...(before && (same || !s.at) ? before.with : {}), ...said }, app = mine ?? (same ? before?.mine : undefined);
        if (!same) this.of(s.id).app = false;
        this.lock(s, { with: Object.fromEntries(Object.entries(all).filter(([k]) => s.with[k] === null)), mine: app?.id ? app : undefined, grant: same && !mine ? before?.grant : undefined } as Partial<Locked>);
    }
    forget(id: string): void { this.of(id).stop?.abort(); this.states.delete(id); this.o.keys.set(`mcp:${id}`, null); }
    /** What goes along with it. What's missing is thrown. */
    private along(s: McpServer): Record<string, string> {
        const has = this.locked(s).with, lacks = Object.keys(s.with).filter((k) => s.with[k] === null && !has[k]);
        if (lacks.length) throw new Shut(`It needs ${lacks.join(" and ")}.`);
        return Object.fromEntries(Object.entries(s.with).map(([k, v]) => [k, v ?? has[k]!]));
    }
    /** The same for one that's somewhere else, with what it gave when the user signed in. */
    private async opens(s: McpServer, anew = false): Promise<Record<string, string>> {
        const more = Object.fromEntries(Object.entries(this.along(s)).filter(([, v]) => v)), { grant } = this.locked(s);
        if (!grant || Object.keys(more).some((k) => /^authorization$/i.test(k))) return more;
        const now = anew || grant.until !== null && grant.until < Date.now() && grant.refresh ? await this.renews(s, grant) : grant;
        return { ...more, authorization: `Bearer ${now.token}` };
    }
    /** (two at once would each use up what the other one needs) */
    private renews(s: McpServer, grant: Grant): Promise<Grant> {
        const is = this.of(s.id);
        return is.renewing ??= renewed(grant).then((g) => { this.lock(s, { grant: g }); return g; }, (err) => { if (err instanceof Over) this.lock(s, { grant: undefined } as Partial<Locked>); throw err; }).finally(() => { is.renewing = null; this.o.news(); });
    }

    // ---------- trying one, and signing in ----------

    /** Asks it what it has. What's wrong is on its row then. */
    async ask(id: string): Promise<void> {
        const s = this.get(id), is = this.of(id);
        is.stop?.abort();
        const stop = new AbortController(), now = (): boolean => is.stop === stop;
        is.stop = stop;
        this.is(id, { busy: "asked" });
        try {
            const r = await this.tries(s, stop.signal);
            // (whoever was started while it didn't work has to look for it again)
            if (now()) { const again = !!r.tools && (!!is.wrong || !s.tools); Object.assign(is, { wrong: null, busy: null }); this.o.learns(id, { ...r, ...(again ? { since: Date.now() } : {}) }); }
        } catch (err) { if (now()) this.is(id, { wrong: { why: words(err), ...(err instanceof Shut ? { key: true as const } : {}) }, busy: null }); } finally { if (now()) { is.stop = null; this.is(id, { busy: null }); } }
    }
    private async tries(s: McpServer, gone: AbortSignal): Promise<Partial<McpServer>> {
        if (!s.at) { fs.mkdirSync(this.o.scratch, { recursive: true }); return { tools: await toolsOf(s.runs, this.along(s), this.o.scratch, gone) }; }
        // (that's how those from before 2025 end, and most of them have the newer one next to it)
        const ats = /\/sse\/?$/.test(s.at) ? [s.at.replace(/\/sse\/?$/, "/mcp"), s.at] : [s.at];
        for (const [i, at] of ats.entries()) try { return await toolsAt(at, await this.opens(s), gone); } catch (err) {
            if (i < ats.length - 1 && !(err instanceof Closed)) continue;
            if (!(err instanceof Closed)) throw ats.length > 1 && /^There's no MCP server/.test(words(err)) ? new Error("It only speaks the way from before 2025 (SSE), or nobody's there. Its website may have a newer address.") : err;
            return { ...(at === s.at ? {} : { at }), ...await this.shut(s, at, err.said) };
        }
        throw new Error("There's no MCP server at that address.");
    }
    /** It didn't let Agorable in. The user can sign in there, or it's a key that it wants. */
    private async shut(s: McpServer, at: string, said: string | undefined): Promise<Partial<McpServer>> {
        const { mine: _, grant, with: has } = this.locked(s), keyed = Object.keys(s.with).some((k) => /^authorization$/i.test(k));
        if (keyed || !await gatekeeper(at, said)) throw new Shut(Object.keys(has).length ? "It doesn't accept that key." : "It wants a key.");
        if (grant) this.lock(s, { grant: undefined } as Partial<Locked>);
        return { signs: true };
    }
    /** The user signs in there, in their browser. */
    async signIn(id: string): Promise<void> {
        const s = this.get(id), is = this.of(id);
        is.stop?.abort();
        const stop = new AbortController(), now = (): boolean => is.stop === stop;
        is.stop = stop;
        this.is(id, { busy: "signing", wrong: null });
        try {
            // (what it says when nobody's in is how it's known where that is)
            const r = await sent(s.at, { headers: { "content-type": "application/json", accept: BOTH, ...WHO }, body: Buffer.from(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: OLDER, capabilities: {}, clientInfo: ME } })), gone: AbortSignal.any([stop.signal, AbortSignal.timeout(ANSWERS)]) }).catch((err) => { throw new Error(unreachable(s.at, err)); });
            r.resume();
            const g = await gatekeeper(r.at ?? s.at, r.headers["www-authenticate"]);
            if (!g) throw new Shut("One can't sign in there. It may want a key.");
            const more = [...new Set([...(g.scope ?? "").split(" "), ...is.more.split(" ")])].filter(Boolean).join(" ");
            const grant = await enters({ ...g, scope: more || null }, { name: s.name, mine: this.locked(s).mine ?? null, opens: this.o.opens, gone: stop.signal });
            if (!now()) return;
            this.lock(s, { grant });
            is.more = "";
            this.o.learns(id, { signs: true, since: Date.now() });
            await this.ask(id);
        } catch (err) { if (now()) this.is(id, { ...(err instanceof Unknown ? { app: true } : {}), wrong: stop.signal.aborted ? null : { why: words(err), ...(err instanceof Shut || err instanceof Unknown ? { key: true as const } : {}) } }); } finally { if (now()) { is.stop = null; this.is(id, { busy: null }); } }
    }
    /** Whatever it's at. */
    stop(id: string): void { const is = this.of(id); is.stop?.abort(); is.stop = null; this.is(id, { busy: null }); }
    signOut(id: string): void { const s = this.get(id); this.stop(id); this.lock(s, { grant: undefined } as Partial<Locked>); this.o.news(); }

    // ---------- for whoever has it ----------

    /** How a program gets to those. */
    given(all: McpServer[], { url, key, bin }: { url: string; key: string; bin: string }): Given[] {
        return all.map((s) => (s.at ? { name: s.id, url: `${url}/mcp/${s.id}` } : { name: s.id, file: NODE.file, args: [path.join(bin, "agorable.cjs"), "mcp", s.id], env: { ELECTRON_RUN_AS_NODE: "1", AGORABLE_URL: url, AGORABLE_KEY: key } }));
    }
    /** What the helper starts for somebody who works there. far: there's nothing to start, and it only passes on what's asked. */
    starts(id: string, { cwd, env }: { cwd: string; env: Record<string, string> }): Starts | { far: true } {
        const s = this.get(id), is = this.of(id), n = ++is.n;
        if (s.at) return { far: true };
        try {
            const starts = { ...startsAs(s.runs), env: environment(env, this.along(s)), cwd };
            // (one that's still there after a while works, whatever was wrong with it before)
            setTimeout(() => { if (is.n === n && !is.busy) this.is(id, { wrong: null }); }, 30_000).unref();
            return starts;
        } catch (err) { this.is(id, { wrong: { why: words(err), ...(err instanceof Shut ? { key: true as const } : {}) } }); throw err; }
    }
    /** It ended right away. */
    ended(id: string, code: number | null, last: string[]): void { if (!this.o.all().some((s) => s.id === id)) return; const is = this.of(id); is.n++; this.is(id, { wrong: { why: endedWith(code, last) } }); }

    /** What a program asks a server goes there, and what comes back goes to the program as it comes. */
    async pass(id: string, body: Buffer, headers: http.IncomingHttpHeaders, res: http.ServerResponse): Promise<void> {
        let q: Json = {}, told = false, still: NodeJS.Timeout | undefined, soon: NodeJS.Timeout | undefined;
        try { q = obj(JSON.parse(body.toString("utf8"))); } catch { /* it says that itself */ }
        const s = this.o.all().find((x) => x.id === id && x.at), gone = new AbortController(), asks = q.id !== undefined && !!q.method, call = q.method === "tools/call";
        // (from then on, nobody asks the same again when Agorable isn't there any more: it may be done already)
        const tell = (): void => { if (told || res.headersSent) return; told = true; res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" }); res.flushHeaders(); still = setInterval(() => res.write(": \n\n"), 20_000); };
        const says = (m: unknown, status = 200): void => { if (res.destroyed || res.writableEnded) return; if (told) { res.end(`event: message\ndata: ${typeof m === "string" ? m.replace(/\r?\n/g, " ") : JSON.stringify(m)}\n\n`); return; } res.writeHead(status, { "content-type": "application/json" }); res.end(typeof m === "string" ? m : JSON.stringify(m)); };
        // (what can't be helped is an answer, in words that an assistant can make something of. While it's only looked for what's there, it's
        // one that programs take for a moment that passes: they try that again)
        const no = (why: string, later = false): void => { if (!asks) { if (!res.headersSent) res.statusCode = 202; res.end(); } else says({ jsonrpc: "2.0", id: q.id, error: { code: -32000, message: s ? `${s.name}: ${why}` : why } }, later && /^(initialize|server\/discover)$/.test(str(q.method)) ? 502 : 200); };
        const left = (why: string): void => { no(why); gone.abort(); };
        if (!s) return no("You don't have that server any more.");
        this.open.add(left);
        res.on("close", () => { this.open.delete(left); clearInterval(still); clearTimeout(soon); if (!res.writableEnded) gone.abort(); });
        if (call && /text\/event-stream/.test(headers.accept ?? "")) soon = setTimeout(tell, SOON);
        const its = Object.fromEntries(Object.entries(headers).flatMap(([k, v]) => (v === undefined || /^(host|connection|keep-alive|transfer-encoding|content-length|expect|authorization|origin|cookie|accept-encoding|proxy-.*|upgrade|te|trailer)$/.test(k) ? [] : [[k, String(v)]])));
        for (let anew = false; ; anew = true) {
            let r: http.IncomingMessage;
            try { r = await sent(s.at, { headers: { ...its, ...await this.opens(s, anew) }, body, gone: gone.signal, once: call }); } catch (err) {
                if (gone.signal.aborted) return;
                const over = err instanceof Over, why = over ? SIGN : err instanceof Shut ? `${words(err)} ${KEY}` : unreachable(s.at, err);
                this.is(id, { wrong: { why: over ? "You have to sign in again." : err instanceof Shut ? words(err) : why, ...(err instanceof Shut ? { key: true as const } : {}) } });
                return no(why, !over && !(err instanceof Shut));
            }
            const status = r.statusCode ?? 500, { error, scope } = challenge(r.headers["www-authenticate"]);
            if (status === 401 && !anew && this.locked(s).grant?.refresh) { r.resume(); continue; }
            if (status === 401 || status === 403 && error === "insufficient_scope") {
                r.resume();
                if (status === 403) { this.of(id).more = [this.locked(s).grant?.scope, scope].filter(Boolean).join(" "); this.is(id, { wrong: { why: "It wants to be allowed more than you've agreed to. Sign in again for that." } }); return no(`For that, it wants to be allowed more than the user has agreed to. ${SIGN}`); }
                try { this.o.learns(id, await this.shut(s, s.at, r.headers["www-authenticate"])); this.is(id, { wrong: null }); this.o.news(); return no(SIGN); } catch (err) { this.is(id, { wrong: { why: words(err), ...(err instanceof Shut ? { key: true as const } : {}) } }); return no(`${words(err)} ${KEY}`); }
            }
            clearTimeout(soon);
            if (status < 400) this.is(id, this.of(id).busy ? {} : { wrong: null });
            if (!told) {
                res.writeHead(status, Object.fromEntries(Object.entries(r.headers).filter(([k, v]) => v !== undefined && !/^(connection|keep-alive|transfer-encoding|set-cookie|www-authenticate|strict-transport-security|alt-svc|proxy-.*|trailer|upgrade)$/.test(k))));
                res.flushHeaders();
                r.on("error", () => res.destroy()).pipe(res);
                return;
            }
            clearInterval(still);
            if (status < 400 && /text\/event-stream/.test(r.headers["content-type"] ?? "")) { r.on("error", () => res.destroy()).pipe(res); return; }
            const text = await whole(r, LARGE);
            return /^\s*\{[\s\S]*"jsonrpc"/.test(text) ? says(text) : no(`It says no (${status})${reason(text) ? `: ${reason(text)}` : "."}`);
        }
    }
    /** Agorable goes, and nobody will hear any more what comes back. */
    close(): void { for (const is of this.states.values()) is.stop?.abort(); for (const left of [...this.open]) left("Agorable was restarted in the middle of that. It may have been done all the same: see whether it was before you ask for it again."); }
}
const SIGN = "Nobody's signed in there. Tell the user: they can do that in Agorable, in Settings under MCP servers.", KEY = "Tell the user: that's in Agorable, in Settings under MCP servers. Never ask them for a key yourself.";
