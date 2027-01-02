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
import { BY, filled, gaps, inAddress, isAddress, split } from "../shared/mcp.ts";
import { asSaid, unshelled } from "../shared/pasted.ts";
import type { McpInfo, McpServer, McpThere } from "../shared/types.ts";
import { saysNothing } from "./acp.ts";
import { slug } from "./files.ts";
import type { Given } from "./harness.ts";
import { challenge, enters, gatekeeper, Over, renewed, Unknown } from "./oauth.ts";
import type { Grant } from "./oauth.ts";
import { all as list, byLine, cleanEnv, endAll, locate, NODE, obj, pipedAs, reason as lastly, runWith, short, str, whenOver, WINDOWS, withEnv } from "./running.ts";
import type { Json } from "./running.ts";
import { isHere, isOverheard, origin, outside, reason, Shut, whole } from "./sources.ts";
import type { Keys } from "./sources.ts";

/** What's locked up of one. for: what that was given for, and it goes nowhere else. bare: it takes the key that opens it as it is, without a word in
 *  front. mine: an app that the user has made by hand, for a service that only lets in those that it knows. by: who that is, and nobody else is shown
 *  its secret. */
interface Locked { for: string; with: Record<string, string>; bare?: boolean; mine?: { id: string; secret: string; by?: string }; grant?: Grant }
/** What was shown to one that said no to that, and whether there was something new for it already. */
interface Tried { no: string[]; renewed: boolean }
const nothing = (): Tried => ({ no: [], renewed: false });
interface State { wrong: McpInfo["wrong"]; busy: McpInfo["busy"]; stop: AbortController | null; /** See McpInfo. */ app: boolean; /** Who lets people in there, as far as that was asked. */ by: string | null; /** What it has asked for that wasn't agreed to. */ more: string; renewing: Promise<Grant> | null; /** How many times it was started. */ n: number }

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
/** An answer may have a picture in it, and a list of a hundred tools is long too: what's cut off can't be read at all. But nobody has that much to say
 *  about what they can do, or about what's wrong. In letters. */
const LARGE = 200_000_000, LISTS = 20_000_000, WRONGS = 1_000_000;
/** How many tools are counted, and how long what they're called may be. */
const MANY = 1000, NAMED = 128;
const TOO_MUCH = "It has more to say than anybody could read.";

/** It said that there's no such thing, or that it wants to be asked in another way. */
class Refused extends Error {}
/** It doesn't let anybody in like that. said: how it put that. */
class Closed extends Error { said: string | undefined; constructor(said: string | undefined) { super("It doesn't let anybody in like that."); this.said = said; } }
const words = (err: unknown): string => (err instanceof Error ? err.message : String(err)), clip = (s: string): string => (s.length > 400 ? `${s.slice(0, 399)}…` : s);

// ---------- one that's somewhere else ----------

const fresh = new https.Agent({ proxyEnv: process.env } as https.AgentOptions);
/** at: where that was asked in the end. stays: where it says that it is from now on. */
type Sent = http.IncomingMessage & { at?: string; stays?: string };
/** once: that isn't asked twice, so it doesn't go over a connection from before, that may be closed there by now. */
function sent(at: string, { method = "POST", headers, body, gone, once = false }: { method?: string; headers: Record<string, string>; body?: Buffer; gone: AbortSignal; once?: boolean }, left = 3, stays = at): Promise<Sent> {
    const to = new URL(at), secure = to.protocol === "https:";
    return new Promise((done, fail) => {
        let over = false;
        const q = (secure ? https : http).request(to, { method, signal: gone, ...(secure ? { agent: once ? fresh : outside } : once ? { agent: false } : {}), headers: { ...headers, ...(body ? { "content-length": body.length } : {}) } }, (r) => {
            const said = r.headers.location ?? "", next = said && URL.canParse(said, at) && isAddress(new URL(said, at).href) ? new URL(said, at) : null;
            over = true;
            // (many want a slash at the end, or none. What opens the door goes nowhere else, though)
            if (next && [301, 307, 308].includes(r.statusCode ?? 0) && left) { r.resume(); if (next.origin !== to.origin) fail(new Error(`It's somewhere else now: at ${next.host === to.host ? next.origin : next.host}.`)); else sent(next.href, { method, headers, body, gone, once }, left - 1, r.statusCode !== 307 && stays === at ? next.href : stays).then(done, fail); return; }
            done(Object.assign(r, { at, stays }));
        });
        // (once there's an answer, that's what hears of it)
        q.on("error", (err: NodeJS.ErrnoException) => { if (over) return; over = true; if (q.reusedSocket && err.code === "ECONNRESET" && !gone.aborted) sent(at, { method, headers, body, gone, once }, left, stays).then(done, fail); else fail(err); });
        // (one that wants to speak in another way from now on, or hangs up, doesn't say anything at all)
        q.on("close", () => { if (!over) fail(new Error(`${to.host} hung up.`)); }).end(body);
    });
}
function unreachable(at: string, err: unknown): string {
    const code = str((err as { code?: string } | null)?.code), { host } = new URL(at);
    if (isHere(at) && code === "ECONNREFUSED") return `Nothing answers at ${host}.`;
    return !code ? words(err) : code === "ENOTFOUND" ? `There's no ${host}, or this computer isn't online.` : `${host} can't be reached (${code}).`;
}
/** What comes as it happens, one at a time. */
function events(from: http.IncomingMessage, each: (data: string) => void): void {
    let data: string[] = [], rest: string[] = [], held = "", n = 0;
    const line = (l: string): void => { if (!l) { if (data.length) each(data.join("\n")); data = []; } else if (l.startsWith("data:")) data.push(l.slice(5).replace(/^ /, "")); };
    from.setEncoding("utf8");
    from.on("data", (d: string) => {
        if ((n += d.length) > LISTS) return void from.destroy(new Error(TOO_MUCH));
        // (a line may be very long and come in many pieces, so only what's new is looked at. And it may be cut in the middle of its end)
        const all = held + d, now = all.endsWith("\r") ? all.slice(0, -1) : all, [first = "", ...more] = now.split(/\r\n|\n|\r/);
        held = all.slice(now.length);
        rest.push(first);
        for (const l of more) { line(rest.join("")); rest = [l]; }
    }).on("end", () => { line(rest.join("")); line(""); });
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
        has.push(...list(r.tools).map((t) => str(t.name).slice(0, NAMED)).filter(Boolean));
        first = null;
        cursor = str(r.nextCursor);
        if (!cursor || has.length >= MANY) break;
    }
    return [...new Set(has)].slice(0, MANY);
}
const answered = (m: Json): Json => { if (m.error) throw new Refused(str(obj(m.error).message) || "It says no."); return obj(m.result); };

/** What a server at an address has, and where it says that it is from now on. What's in the way is thrown. */
async function toolsAt(said: string, headers: Record<string, string>, gone: AbortSignal): Promise<{ at: string; tools: string[] }> {
    let at = said, stays = said, n = 0, session = "", version = "";
    const post = async (method: string, params: Json, id: number | null): Promise<Json> => {
        const slow = AbortSignal.any([gone, AbortSignal.timeout(ANSWERS)]), newer = version === NEWER;
        let r: Awaited<ReturnType<typeof sent>>;
        try {
            r = await sent(at, { headers: { "content-type": "application/json", accept: BOTH, ...WHO, ...(session ? { "mcp-session-id": session } : {}), ...(version ? { "mcp-protocol-version": version } : {}), ...(newer ? { "mcp-method": method } : {}), ...headers }, body: Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...(id === null ? {} : { id }), method, params })), gone: slow });
        } catch (err) { throw new Error(gone.aborted ? "It was cancelled." : slow.aborted ? `${new URL(at).host} doesn't answer.` : unreachable(at, err)); }
        const status = r.statusCode ?? 0;
        if (at === said) stays = r.stays!;
        at = r.at!;
        session ||= str(r.headers["mcp-session-id"]);
        if (status === 401 || status === 403 && /\bbearer\b/i.test(r.headers["www-authenticate"] ?? "")) { r.resume(); throw new Closed(r.headers["www-authenticate"]); }
        if (/text\/event-stream/.test(r.headers["content-type"] ?? "") && status < 400) return new Promise((done, fail) => {
            events(r, (data) => { let m: Json; try { m = obj(JSON.parse(data)); } catch { return; } if (m.id === id && (m.result || m.error)) { try { done(answered(m)); } catch (err) { fail(err as Error); } r.destroy(); } });
            r.on("error", (err) => fail(new Error(slow.aborted ? `${new URL(at).host} doesn't answer.` : unreachable(at, err)))).on("end", () => fail(new Error("It stopped in the middle of its answer.")));
        });
        const text = await whole(r, LISTS + 1);
        let m: unknown;
        if (text.length > LISTS) throw new Error(TOO_MUCH);
        try { m = JSON.parse(text); } catch { m = null; }
        if (id === null) return {};
        if (obj(m).jsonrpc && (obj(m).error || status < 400)) return answered(obj(m));
        if (status === 400) throw new Refused(reason(text) || "It says no (400).");
        throw new Error([404, 405, 406, 410].includes(status) || status < 400 ? "There's no MCP server at that address." : `It says no (${status})${reason(text) ? `: ${reason(text)}` : "."}`);
    };
    const all = async (): Promise<{ at: string; tools: string[] }> => ({ tools: await toolsBy((method, params) => post(method, params, ++n), async (method) => { await post(method, {}, null); }, (v) => { version = v; }), at: stays });
    try { return await all(); } finally { if (session) void sent(at, { method: "DELETE", headers: { "mcp-session-id": session, ...(version ? { "mcp-protocol-version": version } : {}), ...headers }, gone: AbortSignal.timeout(5000) }).then((r) => r.resume(), () => {}); }
}

// ---------- one that's started here ----------

/** (what comes from the Microsoft Store can be started, and not be looked at) */
const isThere = (f: string): boolean => { if (fs.existsSync(f)) return true; try { return WINDOWS && fs.lstatSync(f).isSymbolicLink(); } catch { return false; } };
const fromStore = (name: string): string | null => (WINDOWS ? (process.env.PATH ?? "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, `${name}.exe`)).find(isThere) ?? null : null);
/** Those that read in the folder that they're in how they have to work, or even what they start, and those that only start another one. */
const PACKS = "npm|pnpm|pnpx|yarn|bun|bunx|deno|uv|pipx", LINES = "cmd|powershell|pwsh|sh|bash|zsh|dash|fish";
const LOOKS = new RegExp(`^(${PACKS}|${LINES}|env|poetry|pdm|hatch|rye|pixi|mise|dotnet|dnx|go|cargo|make|just)$`), WITHIN = new RegExp(`^(.*[\\\\/])?(npx|${PACKS}|${LINES})(\\.(exe|cmd|bat))?$`, "i");
/** What a command comes down to on this computer. What's in the way is thrown. nowhere: a folder with nothing in it, for one of the library. Its key is
 *  for what the user has said, and whoever can write in the folder where somebody works could have put something else there under that name. So npx
 *  looks for it in that one. (What it starts still works where npx was started.) apart: it has to be started in there altogether, and only knows the
 *  other folder when it's told where that is. */
function startsAs(words: string[], nowhere: string | null): { file: string; args: string[]; as: boolean; env: Record<string, string>; apart: boolean } {
    const more: Record<string, string> = {};
    for (let is; nowhere && (is = unshelled(words)); words = is.words) Object.assign(more, is.env);
    const [first = "", ...args] = words;
    const named = /[\\/]/.test(first), name = named ? first : first.replace(/\.(exe|cmd|bat)$/i, ""), there = (name: string): string | null => locate(name, "") ?? fromStore(name);
    // (a name alone would be looked for where it works first, and whoever made that folder may have put something there)
    const file = named ? path.isAbsolute(first) && isThere(first) ? first : null : there(name);
    if (!file) throw new Error(!first ? "There's nothing to start." : named ? path.isAbsolute(first) ? `There's no ${first} on this computer.` : `${first} has to be a full path: it's started from anywhere.` : `There's no ${name} on this computer.`);
    // (a script doesn't say what runs it. Agorable can, when there's no Node, and has to be told that it is one then)
    if (/\.[cm]?js$/i.test(file)) { const node = there("node"); return { file: node ?? NODE.file, args: [file, ...args], as: false, env: { ...more, ...(node ? {} : { ELECTRON_RUN_AS_NODE: "1" }) }, apart: false }; }
    const is = path.basename(name).replace(/\.(exe|cmd|bat)$/i, "").toLowerCase(), npx = is === "npx" || is === "npm" && /^(exec|x)$/.test(args[0] ?? ""), tool = is === "uv" && args[0] === "tool";
    const run = runWith(file, [...(nowhere && npx ? ["--prefix", nowhere] : []), ...args]);
    // (something in between may start one of those: after a "--", or in a text that's all of its line)
    const within = args.some((a, i) => (/\s/.test(a) ? WITHIN.test(split(a)[0] ?? "") : i < args.length - 1 && WITHIN.test(a) && !/^-[^-]|^--./.test(args[i - 1] ?? "")));
    return {
        file: run.file, args: [run.args].flat(), as: typeof run.args === "string", apart: !!nowhere && (within || LOOKS.test(is) && !npx && !tool),
        // (Python looks there for a module as well, and Windows for anything that's only called by its name)
        env: { ...more, ...(nowhere && /^(python[\d.]*|py)$/.test(is) && args.includes("-m") ? { PYTHONSAFEPATH: "1" } : {}), ...(nowhere && WINDOWS ? { NoDefaultCurrentDirectoryInExePath: "1" } : {}) },
    };
}
const environment = (...more: Record<string, string>[]): Record<string, string> => more.reduce(withEnv, cleanEnv());

/** What one that's started here has. ended: it isn't there any more, whatever came of it. */
function toolsOf({ file, args, as, env, cwd }: Starts, gone: AbortSignal, ended: () => void): Promise<string[]> {
    const child = pipedAs({ file, args: as ? args[0]! : args, cwd, env }), waits = new Map<number, { done(r: Json): void; fail(err: Error): void }>(), last: string[] = [];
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
    child.on("error", (err) => { ends(new Error(`It can't be started: ${err.message}`)); ended(); });
    whenOver(child, (code) => { ends(new Error(endedWith(code, last))); ended(); });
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
/** What's in there, by name: read like the programs do that look for it themselves. Whoever made that folder wrote it. */
function ofFolder(folder: string): [string, Json][] {
    const file = path.join(folder, OF_FOLDERS);
    try { const is = fs.statSync(file); return is.isFile() && is.size <= 256 * 1024 ? Object.entries(obj(obj(JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""))).mcpServers)).map(([k, v]) => [k, obj(v)]) : []; } catch { return []; }
}
/** Those that are in the files of a folder, for everybody who works there. */
export const thereIn = (folder: string): McpThere[] => ofFolder(folder).flatMap(([called, v]) => { try { const s = asSaid(v, called); return s ? [{ name: s.name, at: s.at, runs: s.runs, from: OF_FOLDERS }] : []; } catch { return []; } });
/** The same for a program that doesn't look for them there by itself: as they're written there, with what's in the environment put in. (Those come
 *  from there, and so may npx take what it starts from there) */
export function givenIn(folder: string, env: Record<string, string>): Given[] {
    const has = withEnv(cleanEnv(), env), put = (v: unknown): string => String(v ?? "").replace(/\$\{(\w+)(?::-([^}]*))?\}/g, (as, k: string, or?: string) => has[k] ?? or ?? as), each = (v: unknown): Record<string, string> => Object.fromEntries(Object.entries(obj(v)).map(([k, x]) => [k, put(x)]));
    return ofFolder(folder).flatMap(([called, o]): Given[] => {
        // (nobody else goes by Agorable's own name: it isn't asked about its tools)
        const name = called.replace(/[^\w-]+/g, "_").replace(/agorable/gi, "its"), url = put(o.url), command = put(o.command);
        if (isAddress(url)) return o.type === "sse" ? [] : [{ name, url, headers: each(o.headers) }];
        if (!command) return [];
        const all = Array.isArray(o.args) ? o.args.map(put) : [], its = each(o.env), asIs: Given = { name, file: command, args: all, env: its };
        try { const { file, args, as, env } = startsAs([command, ...all], null); return [as ? asIs : { name, file, args, env: { ...env, ...its } }]; } catch { return [asIs]; }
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
    /** Where there's a folder for each one who's awake: what has to be somewhere for a moment goes there too. */
    run: string;
}
/** (nobody who's awake is called that) */
const MINE = "mcp.", NOWHERE = `${MINE}nowhere-`, A_WEEK = 7 * 24 * 3600_000;

/** A name for a new one that all programs can take. Agorable's own goes by its name alone: nobody is asked about its tools. */
export function idOf(name: string, all: Pick<McpServer, "id">[]): string {
    const its = slug(name).replace(/agorable/g, "-").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "server";
    return slug(saysNothing(its) ? `my-${its}` : its, (x) => all.some((o) => o.id === x));
}

/** Which ones somebody was started with, and as they were then. */
export const served = (all: McpServer[]): string => all.map((s) => `${s.id}@${s.since}`).join(" ");

export class Servers {
    private o: Options;
    private states = new Map<string, State>();
    /** What's being passed on, and how that's given up. */
    private open = new Set<() => void>();
    constructor(o: Options) {
        this.o = o;
        // (what one that crashed has left there. But somebody may still work in one that was empty)
        let all: string[] = [];
        try { all = fs.readdirSync(o.run).filter((d) => d.startsWith(MINE)).map((d) => path.join(o.run, d)); } catch { /* nobody was ever awake */ }
        for (const at of all) try { if (!at.includes(NOWHERE) || Date.now() - fs.statSync(at).mtimeMs > A_WEEK) fs.rmSync(at, { recursive: true, force: true }); } catch { /* somebody still has it */ }
    }
    get passing(): number { return this.open.size; }
    private empty = "";
    /** A folder with nothing in it. (Who was started in the last one may have put something there, and that's theirs) */
    private get nowhere(): string {
        const empty = (): boolean => { try { return !!this.empty && !fs.readdirSync(this.empty).length; } catch { return false; } };
        if (!empty()) { fs.mkdirSync(this.o.run, { recursive: true }); this.empty = fs.mkdtempSync(path.join(this.o.run, NOWHERE)); }
        return this.empty;
    }

    list(): McpInfo[] { return this.o.all().map((s) => { const { wrong, busy, app } = this.of(s.id), is = this.locked(s); return { ...s, signed: s.signs ? !!is.grant : null, wrong, busy, lacks: Object.keys(s.with).filter((k) => s.with[k] === null && !is.with[k]), app: app || !!is.mine }; }); }
    private of(id: string): State { const is = this.states.get(id) ?? { wrong: null, busy: null, stop: null, app: false, by: null, more: "", renewing: null, n: 0 }; this.states.set(id, is); return is; }
    private get(id: string): McpServer { const s = this.o.all().find((x) => x.id === id); if (!s) throw new Error("That server isn't in the library any more."); return s; }
    private is(id: string, now: Partial<State>): void { const was = this.of(id), before = JSON.stringify([was.wrong, was.busy]); Object.assign(was, now); if (JSON.stringify([was.wrong, was.busy]) !== before) this.o.news(); }
    /** What's wrong is on its row, and whoever asks it something is told too. (What a server says may repeat what it was shown) */
    private fails(id: string, err: unknown, more: Partial<State> = {}): string {
        const s = this.o.all().find((x) => x.id === id), why = clip(s ? this.hides(s, words(err)) : words(err));
        this.is(id, { ...more, wrong: { why, ...(err instanceof Shut || err instanceof Unknown ? { key: true as const } : {}) } });
        return why;
    }

    // ---------- what's locked up ----------

    /** What a key is given for. Another command is another program, and so is one in another environment: it may be told there to start something
     *  else first. */
    private static where = (s: Pick<McpServer, "at" | "runs" | "with">): string => (s.at ? origin(s.at) : JSON.stringify([s.runs, Object.entries(s.with).filter(([, v]) => v !== null).sort()]));
    private locked(s: McpServer): Locked {
        let is: Partial<Locked> = {};
        try { is = JSON.parse(this.o.keys.get(`mcp:${s.id}`) ?? "{}") as Partial<Locked>; } catch { /* as if there were none */ }
        return is.for === Servers.where(s) ? { with: {}, ...is } as Locked : { for: Servers.where(s), with: {} };
    }
    private lock(s: McpServer, now: Partial<Locked>): void { const { for: where, ...is } = { ...this.locked(s), ...now, for: Servers.where(s) }; this.o.keys.set(`mcp:${s.id}`, Object.keys(is.with).length || is.mine || is.grant ? JSON.stringify({ for: where, ...is }) : null); }
    /** What the user has given for it: only what's said changes. was: what it was until now, and what they gave for that is still good, as
     *  it's them who have changed it. */
    keep(s: McpServer, keys: Record<string, string>, mine: { id: string; secret: string } | null, was: McpServer | null): void {
        // (the word that says what it is may be there already, where it goes)
        const before: Locked | null = was && { ...this.locked(was) }, same = !!before && (!s.at || before.for === origin(s.at)), { by } = this.of(s.id), has = (k: string): boolean => (s.at || s.runs).split(`\${${k}}`).slice(0, -1).some((t) => /\b(bearer|basic|token) $/i.test(t));
        const said = Object.fromEntries(Object.entries(keys).filter(([k, v]) => s.with[k] === null && v.trim()).map(([k, v]) => [k, has(k) ? v.trim().replace(BY, "") : v.trim()]));
        const all = { ...(before && (same || !s.at) ? before.with : {}), ...said }, app = mine ? { ...mine, ...(by ? { by } : {}) } : same ? before?.mine : undefined;
        if (!same) this.of(s.id).app = false;
        this.lock(s, { with: Object.fromEntries(Object.entries(all).filter(([k]) => s.with[k] === null)), mine: app?.id ? app : undefined, grant: same && !mine ? before?.grant : undefined } as Partial<Locked>);
    }
    /** What goes along with each of them, as far as the user has given that. */
    known(): { at: string; runs: string; with: Record<string, string> }[] { return this.o.all().map((s) => ({ at: s.at, runs: s.runs, with: { ...Object.fromEntries(Object.entries(s.with).map(([k, v]) => [k, v ?? ""])), ...this.locked(s).with } })); }
    forget(id: string): void { this.of(id).stop?.abort(); this.states.delete(id); this.o.keys.set(`mcp:${id}`, null); }
    /** All of it, with what's locked up where it goes. What's missing is thrown. */
    private whole(s: McpServer): { at: string; runs: string[]; with: Record<string, string> } {
        const has = this.locked(s).with, lacks = Object.keys(s.with).filter((k) => s.with[k] === null && !has[k]), its = gaps(s);
        if (lacks.length) throw new Shut(`It needs ${lacks.join(" and ")}.`);
        const all = Object.fromEntries(Object.entries(s.with).map(([k, v]) => [k, v ?? has[k]!]));
        return { at: filled(s.at, all, inAddress), runs: split(s.runs).map((w) => filled(w, all)), with: Object.fromEntries(Object.entries(all).filter(([k]) => !its.includes(k))) };
    }
    /** What can be shown to one that's somewhere else: the key that the user has for it, or what it gave when they signed in. What it took the last
     *  time comes first. (Nearly all want a word in front of a key there, and hardly any website says so. But some want it as it is) */
    private shows(s: McpServer): { own: string[]; grant: Grant | undefined } {
        const { with: has, grant, bare } = this.locked(s), own = Object.entries(s.with).filter(([k]) => /^authorization$/i.test(k)).map(([k, v]) => v ?? has[k] ?? "").find(Boolean);
        return { own: !own ? [] : /\s/.test(own) ? [own] : bare ? [own, `Bearer ${own}`] : [`Bearer ${own}`, own], grant };
    }
    /** All of it for one that's somewhere else. shown: what opens it. signed: that's what it gave when the user signed in. */
    private async opens(s: McpServer, tried: Tried): Promise<{ at: string; headers: Record<string, string>; shown: string; signed: boolean }> {
        const { at, with: more } = this.whole(s), { own, grant } = this.shows(s), headers = Object.fromEntries(Object.entries(more).filter(([k, v]) => v && !/^authorization$/i.test(k)));
        if (isOverheard(at) && (grant || Object.keys(this.locked(s).with).length)) throw new Error("Without https, anybody on the way could read that key.");
        let shown = own.find((k) => !tried.no.includes(k)) ?? own[0] ?? "";
        if (!shown && grant) {
            const old = tried.no.includes(`Bearer ${grant.token}`) || grant.until !== null && grant.until < Date.now() && !!grant.refresh;
            tried.renewed ||= old;
            shown = `Bearer ${(old ? await this.renews(s, grant) : grant).token}`;
        }
        return { at, headers: { ...headers, ...(shown ? { authorization: shown } : {}) }, shown, signed: !own.length && !!shown };
    }
    /** It said no to that. Is there anything else to show? (Somebody else may have got something new meanwhile, or the user has signed in again) */
    private more(s: McpServer, tried: Tried, shown: string): boolean {
        const { own, grant } = this.shows(s);
        tried.no.push(shown);
        return tried.no.length < 5 && (own.length ? own.some((k) => !tried.no.includes(k)) : !!grant && (!tried.no.includes(`Bearer ${grant.token}`) || !!grant.refresh && !tried.renewed));
    }
    /** It took that, and the next one begins with it. */
    private took(s: McpServer, shown: string): void { const { own } = this.shows(s); if (own.indexOf(shown) > 0) this.lock(s, { bare: !this.locked(s).bare }); }
    /** (two at once would each use up what the other one needs. And the user may have signed out meanwhile) */
    private renews(s: McpServer, grant: Grant): Promise<Grant> {
        const is = this.of(s.id);
        return is.renewing ??= renewed(grant).then((g) => {
            const now = this.locked(s).grant;
            if (!now) throw new Over("Nobody's signed in there any more.");
            if (now.token !== grant.token) return now;
            this.lock(s, { grant: g });
            return g;
        }, (err) => {
            const now = this.locked(s).grant;
            if (now && now.token !== grant.token) return now;
            if (err instanceof Over) this.lock(s, { grant: undefined } as Partial<Locked>);
            throw err;
        }).finally(() => { is.renewing = null; this.o.news(); });
    }
    /** A text in which that isn't to be read. */
    private hides(s: McpServer, text: string): string {
        const { with: has, grant, mine } = this.locked(s), all = [...Object.entries(has), ["token", grant?.token ?? ""], ["token", grant?.refresh ?? ""], ["secret", mine?.secret ?? ""]].map(([k, v]) => [k!, v!.replace(BY, "")] as const);
        // (the longest first: one may be a part of another one. And what's that short is in any text)
        // (it may be said as it's written in an address, or in JSON, where a slash may have something in front of it)
        return all.filter(([, v]) => v.length > 5).flatMap(([k, v]) => { const json = JSON.stringify(v).slice(1, -1); return [v, inAddress(v), encodeURIComponent(v), json, json.replaceAll("/", "\\/")].map((x) => [k, x] as const); }).sort(([, a], [, b]) => b.length - a.length).reduce((t, [k, v]) => t.replaceAll(v, `\${${k}}`), text);
    }
    /** Where it is in the end, as anybody may read it. as: how that was said. Nothing: it can't be said without what's locked up. */
    private shown(s: McpServer, as: string, asked: string, now: string): { at?: string } {
        const at = now === asked ? as : this.hides(s, now);
        return at !== s.at && gaps(s).every((k) => gaps({ at, runs: "" }).includes(k)) ? { at } : {};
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
            if (now()) { const again = !!r.tools && (!!is.wrong || !s.tools); Object.assign(is, { wrong: null, busy: null, more: "" }); this.o.learns(id, { ...r, ...(again ? { since: Date.now() } : {}) }); }
        } catch (err) { if (now()) this.fails(id, err, { busy: null }); } finally { if (now()) { is.stop = null; this.is(id, { busy: null }); } }
    }
    private async tries(s: McpServer, gone: AbortSignal): Promise<Partial<McpServer>> {
        if (!s.at) {
            const { runs, with: more } = this.whole(s), cwd = fs.mkdtempSync(path.join(this.o.run, `${MINE}try-`)), over = (): void => fs.rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }, () => {});
            try { const { apart: _, ...starts } = startsAs(runs, this.nowhere); return { tools: await toolsOf({ ...starts, env: environment(more, starts.env), cwd }, gone, over), signs: false }; } catch (err) { over(); throw err; }
        }
        // (that's how those from before 2025 end, and most of them have the newer one next to it)
        const old = /\/sse\/?(?=$|\?)/, ats = old.test(s.at) ? [s.at.replace(old, "/mcp"), s.at] : [s.at];
        for (const [i, as] of ats.entries()) for (const tried = nothing(); ;) {
            const { at, headers, shown, signed } = await this.opens({ ...s, at: as }, tried);
            try { const r = await toolsAt(at, headers, gone); this.took(s, shown); return { tools: r.tools, signs: signed, ...this.shown(s, as, at, r.at) }; } catch (err) {
                if (err instanceof Closed && this.more(s, tried, shown)) continue;
                if (i < ats.length - 1 && !(err instanceof Closed)) break;
                if (!(err instanceof Closed)) throw ats.length > 1 && /^There's no MCP server/.test(words(err)) ? new Error("It only speaks the way from before 2025 (SSE), or nobody's there. Its website may have a newer address.") : err;
                return { ...this.shown(s, as, at, at), ...await this.shut(s, at, err.said, shown) };
            }
        }
        throw new Error("There's no MCP server at that address.");
    }
    /** It didn't let Agorable in with what it was shown. The user can sign in there, or it's a key that it wants. */
    private async shut(s: McpServer, at: string, said: string | undefined, shown: string): Promise<Partial<McpServer>> {
        const keyed = Object.keys(s.with).some((k) => /^authorization$/i.test(k)), g = keyed ? null : await gatekeeper(at, said, s.at), is = this.locked(s);
        if (!g) throw new Shut(Object.keys(is.with).length ? "It doesn't accept that key." : "It wants a key.");
        this.of(s.id).by = g.by;
        if (shown === `Bearer ${this.locked(s).grant?.token}`) this.lock(s, { grant: undefined } as Partial<Locked>);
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
            const { at } = this.whole(s), r = await sent(at, { headers: { "content-type": "application/json", accept: BOTH, ...WHO }, body: Buffer.from(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: OLDER, capabilities: {}, clientInfo: ME } })), gone: AbortSignal.any([stop.signal, AbortSignal.timeout(ANSWERS)]) }).catch((err) => { throw new Error(unreachable(at, err)); });
            r.resume();
            if (isOverheard(at)) throw new Error("Without https, anybody on the way could read what it gives you there.");
            const g = await gatekeeper(r.at ?? at, r.headers["www-authenticate"], s.at), { mine } = this.locked(s);
            if (!g) throw new Shut("One can't sign in there. It may want a key.");
            is.by = g.by;
            // (what they've made somewhere is shown to nobody else, whoever lets people in there now)
            const known = mine && (!mine.by || mine.by === g.by) ? { ...mine, by: g.by } : undefined;
            const more = [...new Set([...(g.scope ?? "").split(" "), ...is.more.split(" ")])].filter(Boolean).join(" ");
            const grant = await enters({ ...g, scope: more || null }, { name: s.name, mine: known ?? null, opens: this.o.opens, gone: stop.signal });
            if (!now()) return;
            this.lock(s, { grant, ...(known ? { mine: known } : {}) });
            Object.assign(is, { more: "", app: false });
            this.o.learns(id, { signs: true, since: Date.now() });
            await this.ask(id);
            // (it has just let them in, and wants nothing of that now)
            if (!is.stop && !is.wrong && !this.locked(this.get(id)).grant) this.is(id, { wrong: { why: "You signed in, and it doesn't accept what that gave.", sign: true } });
        } catch (err) { if (now()) { if (stop.signal.aborted) this.is(id, { wrong: null }); else this.fails(id, err, err instanceof Unknown ? { app: true } : {}); } } finally { if (now()) { is.stop = null; this.is(id, { busy: null }); } }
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
            const { runs, with: more } = this.whole(s), { nowhere } = this, { apart, ...starts } = startsAs(runs, nowhere);
            // (one that's still there after a while works, whatever was wrong with it before)
            setTimeout(() => { if (is.n === n && !is.busy) this.is(id, { wrong: null }); }, 30_000).unref();
            return { ...starts, env: environment(env, more, starts.env), cwd: apart ? nowhere : cwd };
        } catch (err) { throw new Error(this.fails(id, err)); }
    }
    /** It ended right away. */
    ended(id: string, code: number | null, last: string[]): void { if (!this.o.all().some((s) => s.id === id)) return; this.of(id).n++; this.fails(id, new Error(endedWith(code, last))); }

    /** What a program asks a server goes there, and what comes back goes to the program as it comes. */
    async pass(id: string, body: Buffer, headers: http.IncomingHttpHeaders, res: http.ServerResponse): Promise<void> {
        let q: Json = {}, told = false, from: http.IncomingMessage | null = null, streams = false, still: NodeJS.Timeout | undefined, soon: NodeJS.Timeout | undefined;
        try { q = obj(JSON.parse(body.toString("utf8"))); } catch { /* it says that itself */ }
        const s = this.o.all().find((x) => x.id === id && x.at), gone = new AbortController(), asks = q.id !== undefined && !!q.method, call = q.method === "tools/call";
        const quiet = (): void => { clearInterval(still); clearTimeout(soon); };
        // (from then on, nobody asks the same again when Agorable isn't there any more: it may be done already)
        const tell = (): void => { if (told || res.headersSent) return; told = streams = true; res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" }); res.flushHeaders(); still = setInterval(() => res.write(": \n\n"), 20_000); };
        const says = (m: unknown, status = 200): void => {
            quiet();
            if (res.destroyed || res.writableEnded) return;
            // (what came before may have stopped in the middle of a line)
            if (streams) res.end(`${from ? "\n\n" : ""}event: message\ndata: ${JSON.stringify(m)}\n\n`); else if (res.headersSent) res.destroy(); else { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(m)); }
        };
        // (what can't be helped is an answer, in words that an assistant can make something of. While it's only looked for what's there, it's
        // one that programs take for a moment that passes: they try that again)
        const no = (why: string, later = false): void => { if (!asks) { quiet(); if (!res.headersSent) res.statusCode = 202; res.end(); } else says({ jsonrpc: "2.0", id: q.id, error: { code: -32000, message: s ? `${s.name}: ${this.hides(s, why)}` : why } }, later && /^(initialize|server\/discover)$/.test(str(q.method)) ? 502 : 200); };
        // (what was only looked for is asked again once there's somebody here, as long as no answer has begun)
        const left = (): void => { from?.unpipe(res); if (call || asks && streams) no(call ? LEFT : "Agorable was restarted in the middle of that."); else if (streams) res.end(); else res.destroy(); gone.abort(); };
        if (!s) return no("You don't have that server any more.");
        this.open.add(left);
        res.on("close", () => { this.open.delete(left); quiet(); if (!res.writableEnded) gone.abort(); });
        if (call && /text\/event-stream/.test(headers.accept ?? "")) soon = setTimeout(tell, SOON);
        const its = Object.fromEntries(Object.entries(headers).flatMap(([k, v]) => (v === undefined || /^(host|connection|keep-alive|transfer-encoding|content-length|expect|authorization|origin|cookie|accept-encoding|proxy-.*|upgrade|te|trailer)$/.test(k) ? [] : [[k, String(v)]])));
        for (const tried = nothing(); ;) {
            let r: http.IncomingMessage, at = s.at, shown = "", signed = false;
            try { const way = await this.opens(s, tried); ({ at, shown, signed } = way); r = await sent(at, { headers: { ...its, ...way.headers }, body, gone: gone.signal, once: call }); } catch (err) {
                if (gone.signal.aborted) return;
                const over = err instanceof Over, why = this.fails(id, over ? new Error("You have to sign in again.") : err instanceof Shut ? err : new Error(unreachable(at, err)));
                return no(over ? SIGN : err instanceof Shut ? `${why} ${KEY}` : why, !over && !(err instanceof Shut));
            }
            const status = r.statusCode ?? 500, { error, scope } = challenge(r.headers["www-authenticate"]), is = this.of(id);
            if (status === 401 && this.more(s, tried, shown)) { r.resume(); continue; }
            if (status === 403 && error === "insufficient_scope") {
                r.resume();
                if (!signed) return no("The key that the user has given it isn't allowed to do that.");
                is.more = [this.locked(s).grant?.scope, scope].filter(Boolean).join(" ");
                this.is(id, { wrong: { why: "It was asked for something that you haven't agreed to. If you want that, sign in again.", sign: true } });
                return no("The user hasn't agreed to that. If they want it: in Agorable, in Settings under MCP servers, they can sign in there again.");
            }
            if (status === 401) {
                r.resume();
                try { this.o.learns(id, await this.shut(s, at, r.headers["www-authenticate"], shown)); this.is(id, { wrong: null }); this.o.news(); return no(SIGN); } catch (err) { return no(`${this.fails(id, err)} ${KEY}`); }
            }
            quiet();
            const fine = status >= 200 && status < 300, comes = fine && /text\/event-stream/.test(r.headers["content-type"] ?? ""), around = Object.fromEntries(Object.entries(r.headers).filter(([k, v]) => v !== undefined && PASSED.test(k)));
            // (what it wants to be allowed is still to be seen, whatever else works)
            if (fine) this.took(s, shown);
            if (fine && !is.busy && !is.more) this.is(id, { wrong: null });
            if (fine && (!told || comes)) {
                if (!told) { res.writeHead(status, around); res.flushHeaders(); }
                from = r;
                streams = comes;
                r.on("error", () => { r.unpipe(res); if (streams && asks) no(call ? HUNG_UP : "It hung up in the middle of that."); else if (!res.writableEnded) res.destroy(); }).pipe(res);
                return;
            }
            if (status < 200 || status > 599) { r.destroy(); return no(`It says ${status}, and that isn't an answer.`); }
            if (!fine && status < 400) { r.resume(); return no("It sends one on to somewhere else, and nobody goes there."); }
            // (what's wrong may be said with all that it was shown in it. And a page is of no use to anybody here)
            const said = await whole(r, fine ? LARGE : WRONGS), text = fine ? said : /^(identity)?$/i.test(r.headers["content-encoding"] ?? "") ? this.hides(s, said) : "";
            let m: unknown;
            try { m = JSON.parse(text); } catch { m = null; }
            const why = reason(text), answer = obj(m);
            if (!told && !res.headersSent) { const { "content-length": _, "content-encoding": __, ...rest } = around; res.writeHead(status, { ...rest, "content-type": m ? "application/json" : "text/plain; charset=utf-8" }); res.end(m ? text : why); return; }
            // (one that was asleep doesn't know any more who's asking, and that's all it says)
            if (status === 404 && headers["mcp-session-id"]) return no("It had gone to sleep, and didn't do that. Ask for it again.");
            return answer.jsonrpc ? says({ ...answer, id: q.id }) : no(`It says no (${status})${why ? `: ${why}` : "."}`);
        }
    }
    /** Agorable goes, and nobody will hear any more what comes back. */
    close(): void {
        for (const is of this.states.values()) is.stop?.abort();
        for (const left of [...this.open]) try { left(); } catch { /* nobody's there to hear it */ }
    }
}
/** What goes back of what it says around its answer. (Somewhere else to go would be another one here, and the program would go there with the key that it
 *  has for Agorable) */
const PASSED = /^(content-(type|length|encoding|language)|cache-control|retry-after|x-request-id|mcp-.*)$/;
const DONE = "It may have been done all the same: see whether it was before you ask for it again.", LEFT = `Agorable was restarted in the middle of that. ${DONE}`, HUNG_UP = `It hung up in the middle of that. ${DONE}`;
const SIGN = "Nobody's signed in there. Tell the user: they can do that in Agorable, in Settings under MCP servers.", KEY = "Tell the user: that's in Agorable, in Settings under MCP servers. Never ask them for a key yourself.";
