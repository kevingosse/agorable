// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Codex. The user's own, as it is, signed in by themselves.
//
// It has a server of its own (codex app-server), which is what OpenAI's extension for editors is made with. A conversation is
// started there, and all that goes on in it is told to everybody who has joined, its own terminal among them. Agorable joins too.
//
// Of the ways there are to talk with it, that's the one that its next versions will change the least. What's said there has a form
// that OpenAI writes down, and Codex can print it for each version. Its screen and its keys may change any day, and its hooks only
// run once the user has reviewed each of them. So nothing here depends on its screen, nothing is asked for that's still marked as
// experimental but the connection itself, and what's only good to have (a sandbox of Windows' own, files that it must never read)
// is left out when a version doesn't want it. Unknown settings only bring a warning when they're given with a conversation. On
// the command line they'd be an error: there's nothing there that may go away.

import { createHash, randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { inOrder } from "../shared/runs.ts";
import type { Model, Permissions } from "../shared/types.ts";
import { Story } from "./handover.ts";
import type { Harness, Has, Launch, Link, Past, Place, Report, Seen, Served, Start } from "./harness.ts";
import { isSmall } from "./sources.ts";
import type { Lent } from "./sources.ts";
import { HANDS } from "./words.ts";
import { A_WHILE, all, around, asking, base, besides, changing, cleanEnv, doing, isFree, isOrIn, locate, obj, piped, printed, setupIn, short, signsIn, str, there, versionOf, WINDOWS, withEnv } from "./running.ts";
import type { Act, Change, Json } from "./running.ts";

const NAME = "Codex";
let program: string | null = null;
/** Whether it knows of the sandbox that Windows has: nothing has to be set up for that one, and OpenAI recommends it. */
let boxed = false;
/** All that can be switched in this version. */
let parts = new Set<string>();

/** What it may do in its sandbox, and who's asked when it wants to go further. */
const LEVELS: Record<Permissions, { sandbox: "workspace-write" | "read-only" | "danger-full-access"; approvalPolicy: "on-request" | "never"; approvalsReviewer: "auto_review" | "user" }> = {
    auto: { sandbox: "workspace-write", approvalPolicy: "on-request", approvalsReviewer: "auto_review" },
    edits: { sandbox: "workspace-write", approvalPolicy: "on-request", approvalsReviewer: "user" },
    ask: { sandbox: "read-only", approvalPolicy: "on-request", approvalsReviewer: "user" },
    never: { sandbox: "danger-full-access", approvalPolicy: "never", approvalsReviewer: "user" },
};

// ---------- what it says ----------

export interface Message { id?: number | string; method: string; params: Json }
type Item = Json & { id: string; type: string };

/** What's known of a conversation so far: a question only says which thing it's about, and the end of a turn not what was written. */
export interface Known {
    talk: string;
    cwd: string;
    turn: string | null;
    /** The last turn that has ended, and the last thing that was done: what came after that wasn't told to anybody (see missed). */
    ended: string;
    at: string;
    /** What it has begun. */
    items: Map<string, Item>;
    /** What it's writing, as far as that was told. */
    said: Map<string, string>;
    last: string;
    /** Whether somebody has to be signed in. (Not with a model of the user's own) */
    account: boolean;
}
export const fresh = (talk: string, cwd: string, account = true): Known => ({ talk, cwd, turn: null, ended: "", at: "", items: new Map(), said: new Map(), last: "", account });

/** A command as its model wrote it: it's told together with the shell that runs it, and quoted for that. */
export function bare(command: string): string {
    const words: string[] = [];
    for (let left = command.trim(); left;) {
        let word = "", n = 0;
        for (let m; (m = /^(?:'([^']*)'|"((?:[^"\\]|\\[\s\S])*)"|\\([\s\S])|([^\s'"\\]+))/.exec(left.slice(n))); n += m[0].length) word += m[1] ?? m[2]?.replace(/\\(["\\$`\n])/g, "$1") ?? m[3] ?? m[4]!;
        if (!n) return command;
        words.push(word);
        left = left.slice(n).trimStart();
    }
    return words.length === 3 && /(^|[\\/])(pwsh|powershell|cmd|bash|zsh|sh)(\.exe)?$/i.test(words[0]!) && /^(-Command|\/c|-l?c)$/i.test(words[1]!) ? words[2]! : command;
}

const files = (i: Item | undefined): Change[] => (Array.isArray(i?.changes) ? i.changes as Change[] : []);

/** What it does, in Agorable's words. Null: that isn't something it does (it thinks, plans, writes). */
function act(i: Item): Act | null {
    switch (i.type) {
        case "commandExecution": return { does: "run", command: bare(str(i.command)) };
        case "fileChange": return { does: "write", file: files(i)[0]?.path ?? "" };
        case "mcpToolCall": return i.server === "agorable" ? { does: "nothing" } : { does: "use", tool: `${str(i.server)}: ${str(i.tool)}`.replaceAll("_", " "), input: i.arguments };
        case "dynamicToolCall": return { does: "use", tool: str(i.tool).replaceAll("_", " "), input: i.arguments };
        case "webSearch": { const a = (i.action ?? {}) as Json; return a.url ? { does: "page", url: str(a.url) } : { does: "search", what: str(i.query) || str(a.query) }; }
        case "imageView": return { does: "read", file: str(i.path) };
        case "imageGeneration": return { does: "use", tool: "what draws pictures", input: {} };
        case "collabAgentToolCall": return { does: "help", about: "", told: str(i.prompt) };
        default: return null;
    }
}
/** The same, in a few words. A command that only looks at something is said as what it is. */
function atWork(i: Item): string | null {
    const all = (Array.isArray(i.commandActions) ? i.commandActions : []) as { type: string; path?: string | null; name?: string; query?: string | null }[], [one] = all, a = act(i);
    if (files(i).length === 1 && files(i)[0]!.kind.type === "delete") return `Deleting ${base(files(i)[0]!.path)}`;
    if (one && all.every((x) => x.type !== "unknown")) return one.type === "read" ? doing({ does: "read", file: one.path || one.name || "a file" }) : one.type === "search" && one.query ? doing({ does: "find", what: one.query }) : "Looking through files";
    return a && (files(i).length > 1 ? `Writing in ${files(i).length} files` : doing(a));
}
/** What it wrote. It may ask something in there, with answers to choose from. */
function written(i: Item): string {
    const asked = (Array.isArray(i.questions) ? i.questions : []) as { title?: string; options?: string[] | null }[];
    return [str(i.text), ...asked.map((q) => [`**${str(q.title)}**`, ...(q.options ?? []).map((o) => `- ${o}`)].join("\n"))].filter((t) => t.trim()).join("\n\n");
}
const textOf = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) ? v.map((x) => str((x as Json).text)).filter(Boolean).join("\n") : "");

const WHY: Record<string, string> = {
    usageLimitExceeded: "Your plan's limit is reached for now.",
    rateLimitExceeded: "That was too much at once. Try again in a moment.",
    contextWindowExceeded: "This conversation is too long for the model it runs on.",
    modelNotFound: "The model it runs on isn't available with your plan.",
    serverOverloaded: "OpenAI's servers have too much to do. Try again in a moment.",
    internalServerError: "OpenAI's servers have a problem.",
};
function failed(error: Json | null, account: boolean): Report {
    const info = error?.codexErrorInfo, kind = typeof info === "string" ? info : "", status = info && typeof info === "object" ? (Object.values(info)[0] as Json | null)?.httpStatusCode : 0;
    if (account && (kind === "unauthorized" || status === 401)) return { is: "failed", why: "Not signed in to Codex.", out: true };
    return { is: "failed", why: WHY[kind] ?? (short(str(error?.message), 240) || "Something went wrong.") };
}

const NOBODY = "Nobody sees that here. Ask it in your own words, the way you answer, and end your turn.";
type Yes = "yes" | "no" | "always";
const decides = (y: Yes) => ({ decision: { yes: "accept", always: "acceptForSession", no: "decline" }[y] });

/** What one of its messages means. */
export function means({ method, params: p }: Message, k: Known): Report[] {
    // (those that it has help it have conversations of their own there. What they do isn't its own doing, but what they ask is for
    // the user just the same)
    const mine = p.threadId === k.talk, item = p.item as Item | undefined, turn = p.turn as { id: string; status: string; error: Json | null } | undefined;
    switch (method) {
        case "account/updated": return k.account ? [{ is: "account", out: !p.authMode }] : [];
        case "thread/name/updated": return mine && str(p.threadName).trim() ? [{ is: "titled", title: short(str(p.threadName), 60) }] : [];
        case "thread/settings/updated": { const s = (p.threadSettings ?? {}) as Json; return mine && str(s.model) ? [{ is: "runs", model: str(s.model), effort: str(s.effort) || null, chosen: true }] : []; }
        case "thread/tokenUsage/updated": { const u = (p.tokenUsage ?? {}) as { last?: Json; modelContextWindow?: unknown }; return mine && u.modelContextWindow ? [{ is: "context", used: Number(u.last?.totalTokens) || 0, size: Number(u.modelContextWindow) || 0 }] : []; }
        case "model/rerouted": return mine && str(p.toModel) ? [{ is: "runs", model: str(p.toModel) }] : [];
        case "turn/started":
            if (!mine) return [];
            k.turn = turn!.id;
            k.last = "";
            k.said.clear();
            return [{ is: "goes-on" }];
        case "turn/completed":
            if (!mine) return [];
            k.turn = null;
            k.ended = turn!.id;
            return [turn!.status === "interrupted" ? { is: "stopped" } : turn!.status === "failed" ? failed(turn!.error, k.account) : { is: "done", last: k.last, ...([...k.items.values()].some((i) => i.type === "commandExecution") ? { behind: "open" as const } : {}) }];
        case "item/agentMessage/delta": {
            if (!mine) return [];
            const id = str(p.itemId), text = str(p.delta);
            k.said.set(id, (k.said.get(id) ?? "") + text);
            return [{ is: "writes", id, text }];
        }
        case "item/started": case "item/completed": {
            if (!item) return [];
            const over = method === "item/completed", known = k.items.has(item.id);
            if (over) k.items.delete(item.id); else k.items.set(item.id, item);
            if (!mine) return [];
            if (over) k.at = item.id;
            if (item.type === "userMessage" || item.type === "functionCallOutput") return over && known ? [] : [{ is: "read", text: textOf(item.type === "userMessage" ? item.content : item.output) }];
            if (item.type === "agentMessage") {
                // (all of it, in case a piece of it never came. And whoever joins in the middle of it is told what's there already)
                const whole = written(item), told = k.said.get(item.id) ?? "", rest = whole.startsWith(told) ? whole.slice(told.length) : told ? "" : whole;
                if (over) k.last = whole; else if (rest) k.said.set(item.id, told + rest);
                return rest ? [{ is: "writes", id: item.id, text: rest }] : [];
            }
            if (!act(item)) return [];
            return [...(over && known ? [] : [{ is: "tool" as const, id: item.id, what: atWork(item) }]), ...(over ? [{ is: "tool-over" as const, id: item.id }] : [])];
        }
        // (its own judge said no, and it's told to do without. What this looks like may still change, so nothing in it is sure to be there)
        case "item/autoApprovalReview/completed": {
            const review = (p.review ?? {}) as Json, a = (p.action ?? {}) as Json, id = str(p.targetItemId), i = k.items.get(id);
            if (!["denied", "timedOut"].includes(str(review.status))) return [];
            const what: Seen = files(i).length ? changing(files(i)) : i && act(i) ? asking(act(i)!) : asking(a.command ? { does: "run", command: bare(str(a.command)) } : { does: "use", tool: str(a.host) ? `the network: ${str(a.host)}` : str(a.type) || "something", input: a });
            return [{ is: "blocked", id, ...what, why: str(review.rationale) || "It couldn't be checked in time." }];
        }

        // ---------- questions ----------
        case "item/commandExecution/requestApproval": {
            const net = p.networkApprovalContext as Json | null | undefined, where = str(p.cwd);
            if (net) return [{ is: "asks", what: "Use the network", detail: `${str(net.host)} (${str(net.protocol)})`, always: true, reply: decides }];
            return [{ is: "asks", ...asking({ does: "run", command: bare(str(p.command)), also: besides({ in: where === k.cwd ? "" : where, why: p.reason }, []) }), always: true, reply: decides }];
        }
        case "item/fileChange/requestApproval": {
            const seen = changing(files(k.items.get(str(p.itemId))));
            return [{ is: "asks", ...seen, detail: [seen.detail, str(p.reason)].filter(Boolean).join("\n"), always: true, reply: decides }];
        }
        case "item/permissions/requestApproval": {
            const wants = Object.fromEntries(Object.entries((p.permissions ?? {}) as Json).filter(([, v]) => v != null));
            return [{ is: "asks", what: "Be allowed more than its sandbox lets it", detail: [str(p.reason), JSON.stringify(wants, null, 2)].filter(Boolean).join("\n"), always: true, reply: (y) => ({ permissions: y === "no" ? {} : wants, scope: y === "always" ? "session" : "turn" }) }];
        }
        case "mcpServer/elicitation/request": {
            const more = (p._meta ?? {}) as Json, answer = (action: string, content: unknown = null, _meta: unknown = null) => ({ action, content, _meta }), keeps = Array.isArray(more.persist) && more.persist.includes("session");
            if (more.codex_approval_kind === "mcp_tool_call") return [{ is: "asks", ...asking({ does: "use", tool: `${str(p.serverName)}: ${str(more.tool_name)}`.replaceAll("_", " "), input: more.tool_params }), always: keeps, reply: (y) => (y === "no" ? answer("decline") : answer("accept", null, y === "always" ? { persist: "session" } : null)) }];
            return [{ is: "asks", what: `Go on with ${str(p.serverName)}`, detail: [str(p.message), str(p.url)].filter(Boolean).join("\n"), always: false, reply: (y) => (y === "no" ? answer("decline") : answer("accept", p.url ? null : {})) }];
        }
        case "item/tool/requestUserInput": return [{ is: "nothing", answer: { answers: Object.fromEntries((Array.isArray(p.questions) ? p.questions as Json[] : []).map((q) => [str(q.id), { answers: [NOBODY] }])) } }];
        default: return [];
    }
}

// ---------- joining it ----------

/** What it needn't tell: there's a lot of it, and nobody here listens. */
const QUIET = ["command/exec/outputDelta", "item/commandExecution/outputDelta", "item/commandExecution/terminalInteraction", "item/fileChange/outputDelta", "item/fileChange/patchUpdated", "item/mcpToolCall/progress", "item/plan/delta", "item/reasoning/summaryPartAdded", "item/reasoning/summaryTextDelta", "item/reasoning/textDelta",
    "thread/status/changed", "thread/started", "turn/diff/updated", "turn/plan/updated", "account/rateLimits/updated", "mcpServer/startupStatus/updated", "skills/changed", "app/list/updated"];
const WE = { clientInfo: { name: "agorable", title: "Agorable", version: "1" } };

interface Wire { ask(method: string, params: Json): Promise<Json>; answer(id: number | string, result: unknown): void; refuse(id: number | string): void; close(): void }
/** A connection to it. door: what it lets in. lost: for when it's gone, and nobody here has closed it. */
function connect(at: string, door: string, hear: (m: Message) => void, lost: () => void): Promise<Wire> {
    // (a header is something that only Node's own can give)
    const ws = new (WebSocket as unknown as new (url: string, o: { headers: Record<string, string> }) => WebSocket)(at, { headers: { Authorization: `Bearer ${door}` } });
    const waits = new Map<number, { done(r: Json): void; fail(err: Error): void }>(), send = (m: Json): void => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    let n = 0, open = false, closed = false;
    const gone = (): Error => new Error(`${NAME}'s server is gone.`), broken = (): void => { for (const w of waits.values()) w.fail(gone()); waits.clear(); if (open && !closed) { closed = true; lost(); } };
    ws.onmessage = ({ data }) => {
        const m = JSON.parse(String(data)) as Partial<Message> & { result?: Json; error?: { message?: string } }, w = m.method ? undefined : waits.get(Number(m.id));
        if (m.method) return hear({ ...m, params: m.params ?? {} } as Message);
        waits.delete(Number(m.id));
        if (m.error) w?.fail(new Error(m.error.message || "It said no, and not why.")); else w?.done(m.result ?? {});
    };
    return new Promise((done, fail) => {
        ws.onclose = () => { if (!open) fail(gone()); broken(); };
        ws.onopen = () => {
            open = true;
            done({
                ask: (method, params) => new Promise((done, fail) => { if (ws.readyState !== 1) { broken(); return fail(gone()); } waits.set(++n, { done, fail }); send({ id: n, method, params }); }),
                answer: (id, result) => send({ id, result }),
                refuse: (id) => send({ id, error: { code: -32601, message: "Agorable doesn't know that question." } }),
                close: () => { closed = true; ws.close(); },
            });
        };
    });
}

/** What it may only look at, unless somebody says yes. (Its sandbox can't hold on to something in a folder that isn't there, and on Linux
 *  it would leave empty files behind for what isn't there itself) */
const looksOnly = (...dirs: string[]): string[] => setupIn(...dirs).map((f) => (fs.existsSync(path.dirname(f)) ? f : path.dirname(f))).filter((f) => process.platform !== "linux" || fs.existsSync(f));

/** What has to be known about it for as long as it runs, besides how it's spoken to: where its server is, and what opens that. from: what
 *  its terminal is started with. written: whether anything is in there yet. */
interface Its extends Pick<Start, "own" | "cwd" | "permissions" | "guarded" | "hidden"> { at: string; door: string; from: string[]; written: boolean }
type Ears = Parameters<Served["join"]>[1];

/** Goes in there. What it tells waits until somebody listens. */
async function enter({ at, door, own, cwd, permissions, guarded, hidden }: Its, k: Known, ears: Ears): Promise<{ wire: Wire; listens(before?: Message[], had?: (m: Message) => boolean): void }> {
    const open = new Map<string, AbortController>();
    // (where its own sandbox isn't there, it asks about each file: Agorable knows what the user has said about those)
    const may = (all: Change[]): boolean => all.length > 0 && all.flatMap((c) => [c.path, ...(c.kind.move_path ? [c.kind.move_path] : [])]).every((f) => isFree(f, permissions === "edits" ? [own, cwd] : [own]) && ![...guarded, ...hidden].some((g) => isOrIn(f, g)));
    const hears = (m: Message): void => {
        const { id, method, params: p } = m;
        if (method === "serverRequest/resolved") { open.get(String(p.requestId))?.abort(); open.delete(String(p.requestId)); return; }
        if (id !== undefined && method === "item/fileChange/requestApproval" && may(files(k.items.get(str(p.itemId))))) return wire.answer(id, decides("yes"));
        const told = means(m, k);
        if (id === undefined) { for (const r of told) void ears.tell(r); return; }
        if (!told[0]) return wire.refuse(id);
        const gone = new AbortController();
        open.set(String(id), gone);
        void ears.tell(told[0], gone.signal).then((answer) => { if (open.delete(String(id)) && answer) wire.answer(id, answer); });
    };
    let early: Message[] | null = [];
    const wire = await connect(at, door, (m) => { if (early) early.push(m); else hears(m); }, ears.lost);
    try { await wire.ask("initialize", { ...WE, capabilities: { experimentalApi: false, requestAttestation: false, optOutNotificationMethods: QUIET } }); } catch (err) { wire.close(); throw err; }
    return { wire, listens(before = [], had = () => false) { const all = [...before, ...(early ?? []).filter((m) => !had(m))]; early = null; for (const m of all) hears(m); } };
}

async function join(s: Start, its: Its, view: () => Launch, ears: Ears): Promise<Link> {
    const { own, cwd, chat, name, model, effort, lent, permissions, guarded, hidden, resume } = s, k = fresh("", cwd), level = LEVELS[permissions], { wire, listens } = await enter(its, k, ears);
    listens();
    try {
        const [theirs, who] = await Promise.all([wire.ask("config/read", { cwd }).then((r) => (r.config ?? {}) as Json, () => ({}) as Json), wire.ask("account/read", {})]);
        k.account = !lent && who.requiresOpenaiAuth === true;
        const always = {
            cwd, approvalPolicy: level.approvalPolicy, approvalsReviewer: level.approvalsReviewer, ...(lent ? { model: lent.name, modelProvider: OUR } : model === "default" ? {} : { model }), ...(lent && isSmall(lent) ? { baseInstructions: HANDS } : {}),
            // (what the user tells it everywhere would be lost otherwise: there's only one place for that)
            developerInstructions: [str(theirs.developer_instructions), s.instructions, ...(chat ? [] : ["What the others write to you comes as the output of a tool called agorable_message, which you never called. The user doesn't see what you ask with request_user_input_async: ask with say."]),
                ...(permissions === "never" ? [] : [`The "agorable" command isn't for you, only the tools of its server: from the sandbox that your commands run in, it can't reach Agorable.`])].filter(Boolean).join("\n\n"),
        };
        // (one of the same name that they've set up there themselves would be mixed up with this one: it's left out here, and this one
        // goes by another name. With the other programs it's this one too that counts then)
        const has = obj(theirs.mcp_servers), free = (name: string): string => { let is = name; for (let n = 2; has[is]; n++) is = `${name}-${n}`; return is; }, its = Object.fromEntries([...s.there().filter((x) => !has[x.name]), ...s.servers].flatMap((x) => [...(has[x.name] ? [[x.name, { enabled: false }]] : []), [free(x.name), {
            ...("url" in x ? { url: x.url, ...(x.headers ? { http_headers: x.headers } : { bearer_token_env_var: "AGORABLE_KEY" }) } : { command: x.file, args: x.args, env: x.env }), startup_timeout_sec: 60,
        }]]));
        const config = {
            mcp_servers: { ...its, agorable: { url: `${s.url}/mcp`, bearer_token_env_var: "AGORABLE_KEY", default_tools_approval_mode: "approve", tool_timeout_sec: A_WHILE } },
            // (the user has said so, or it's a folder of Agorable's. Codex would write it in their settings otherwise)
            projects: { [cwd]: { trust_level: "trusted" } },
            ...(s.ownMemory ? {} : { memories: { use_memories: false, generate_memories: false } }), ...(effort && !lent ? { model_reasoning_effort: effort } : {}),
            ...(lent ? { model_context_window: lent.room, model_auto_compact_token_limit: Math.round(lent.room * 0.75) } : {}),
        };
        // (with files that it must never read. Not every sandbox can do that, and it doesn't start then. On Windows it's the one that
        // needn't be set up, unless they've chosen another)
        const strict = { ...always, config: {
            ...config, ...(boxed && (theirs.features as Json | null | undefined)?.prefer_mxc == null && !(theirs.windows as Json | null | undefined)?.sandbox ? { features: { prefer_mxc: true }, suppress_unstable_features_warning: true } : {}), default_permissions: "agorable",
            permissions: { agorable: { extends: level.sandbox === "read-only" ? ":read-only" : ":workspace", filesystem: Object.fromEntries([[own, "write"], ...looksOnly(own, cwd).map((f) => [f, "read"]), ...guarded.map((f) => [f, "read"]), ...hidden.map((f) => [f, "deny"])]) } },
        } }, plain = { ...always, sandbox: level.sandbox, config: { ...config, sandbox_workspace_write: { writable_roots: [own] } } };
        const begin = (o: Json): Promise<Json> => (resume ? wire.ask("thread/resume", { threadId: resume, excludeTurns: true, ...o }) : wire.ask("thread/start", o));
        const is = level.sandbox === "danger-full-access" ? await begin(plain) : await begin(strict).catch(() => begin(plain));
        k.talk = str((is.thread as Json).id);
        if (!lent && str(is.model)) void ears.tell({ is: "runs", model: str(is.model), effort: str(is.reasoningEffort) || null });
        if (name && !resume) await wire.ask("thread/name/set", { threadId: k.talk, name });
        if (k.account && !who.account) void ears.tell({ is: "account", out: true });
    } catch (err) { wire.close(); throw err; }
    its.written = !!name || !!resume;
    return linked(wire, k, its, view);
}

/** What it has done since somebody was there the last time, as it would have told it. It's all written down there, by the same names. */
async function missed(wire: Wire, k: Known): Promise<Message[]> {
    const all: Message[] = [], done: { turnId: string; item: Item }[] = [], tells = (method: string, params: Json): void => { all.push({ method, params: { threadId: k.talk, ...params } }); };
    for (let cursor: unknown = null, left = 20; left; left--) {
        const r = await wire.ask("thread/items/list", { threadId: k.talk, sortDirection: "desc", limit: 100, ...(cursor ? { cursor } : {}) }), page = r.data as typeof done, known = page.findIndex((x) => x.item.id === k.at);
        done.push(...(known < 0 ? page : page.slice(0, known)));
        cursor = r.nextCursor;
        if (known >= 0 || !cursor) break;
    }
    const turns = (await wire.ask("thread/turns/list", { threadId: k.talk, sortDirection: "desc", limit: 50, itemsView: "notLoaded" })).data as { id: string; status: string }[], known = turns.findIndex((t) => t.id === (k.turn ?? k.ended)), since = (known < 0 ? turns : turns.slice(0, known)).reverse();
    let now = known < 0 ? undefined : turns.find((t) => t.id === k.turn);
    const ends = (): void => { if (now && now.status !== "inProgress") tells("turn/completed", { turn: now }); now = undefined; }, next = (): void => { ends(); now = since.shift(); tells("turn/started", { turn: now }); };
    for (const { turnId, item } of done.reverse()) {
        // (something that was left in the background may end in the middle of a later one)
        while (since.some((t) => t.id === turnId)) next();
        tells("item/completed", { turnId, item });
    }
    while (since.length) next();
    ends();
    return all;
}
/** Joins one that has gone on by itself. It keeps all that it was told, as long as it isn't told anything again: then it would begin anew, and
 *  end what it has left in the background. */
async function again(k: Known, its: Its, view: () => Launch, ears: Ears): Promise<Link> {
    const { wire, listens } = await enter(its, k, ears);
    try {
        // (it would do the same with one that it has put away since)
        if (!((await wire.ask("thread/loaded/list", {})).data as string[]).includes(k.talk)) throw new Error("It has put that conversation away.");
        await wire.ask("thread/resume", { threadId: k.talk, excludeTurns: true });
        // (what it's at now, it tells to whoever comes: and some of that is known, or among what was missed)
        const all = await missed(wire, k), at = new Set(k.items.keys()), idOf = ({ params: p }: Message): string => str(p.itemId) || str((p.item as Item | undefined)?.id) || str((p.turn as Json | undefined)?.id), were = new Set([...all.map((m) => `${m.method} ${idOf(m)}`), `turn/started ${k.turn ?? ""}`]);
        const had = (m: Message): boolean => { const id = idOf(m); return !!id && (were.has(`${m.method} ${id}`) || /^item\/(started|agentMessage\/delta)$/.test(m.method) && were.has(`item/completed ${id}`) || m.method === "item/started" && at.has(id) && (m.params.item as Item).type !== "agentMessage"); };
        // (once it's joined)
        setImmediate(() => listens(all, had));
        return linked(wire, k, its, view);
    } catch (err) { wire.close(); throw err; }
}

function linked(wire: Wire, k: Known, its: Its, view: () => Launch): Link {
    const say = async (o: Json): Promise<void> => { k.turn = str(((await wire.ask("turn/start", { threadId: k.talk, ...o })).turn as Json | undefined)?.id) || k.turn; };
    return {
        talk: k.talk,
        async view() {
            // (its terminal doesn't find a conversation that nothing was written in yet)
            if (!its.written) await wire.ask("thread/inject_items", { threadId: k.talk, items: [{ type: "message", role: "developer", content: [{ type: "input_text", text: "The user can also look at this conversation in a terminal." }] }] });
            its.written = true;
            const how = view();
            return { ...how, args: [...how.args, "resume", k.talk, "--remote", its.at, "--remote-auth-token-env", "AGORABLE_DOOR"] };
        },
        async say(text) {
            const command = /^\/[a-z-]+$/.exec(text.trim())?.[0];
            if (command === "/compact") { await wire.ask("thread/compact/start", { threadId: k.talk }); return false; }
            if (command) throw new Error(`${command} only works in Codex's own terminal. That's in the “...” menu.`);
            await say({ input: [{ type: "text", text, text_elements: [] }] });
            return its.written = true;
        },
        // (it isn't the user's, and it's told so in the way that it tells its tools and the user apart)
        push: (text) => say({ input: [], toolOutput: { name: "agorable_message", namespace: null, output: text, retain: true } }),
        stop() { if (k.turn) void wire.ask("turn/interrupt", { threadId: k.talk, turnId: k.turn }).catch(() => {}); },
        close: () => wire.close(),
        keeps: () => ({ its, known: { ...k, items: [...k.items], said: [...k.said] } }),
    };
}

interface Told { id: string; displayName: string; hidden: boolean; isDefault?: boolean; upgradeInfo?: object | null; defaultReasoningEffort?: string; supportedReasoningEfforts?: { reasoningEffort: string }[] }
/** Its models, what it's set up for, and whether somebody's signed in. It only tells that to somebody who has joined, so that's done for
 *  a moment. */
function has(file: string, { cwd, env }: Place): Promise<Has> {
    return new Promise((done) => {
        const p = piped({ file, args: ["app-server"], cwd, env: { ...withEnv(cleanEnv(), env), ELECTRON_RUN_AS_NODE: "1" } }), ask = (id: number, method: string, params: Json): void => { p.stdin.write(`${JSON.stringify({ id, method, params })}\n`); };
        let out = "";
        p.stderr.resume();
        let set: { model?: string | null; model_reasoning_effort?: string | null } = {}, all: Told[] | null = null, signed: boolean | null | undefined;
        const late = setTimeout(() => p.stdin.end(), 15_000), end = (): void => {
            clearTimeout(late);
            p.stdin.end();
            all ??= [];
            const usual = all.find((x) => x.id === set.model) ?? (set.model ? null : all.find((x) => x.isDefault)), level = set.model_reasoning_effort;
            const models = all.filter((x) => !x.hidden || x === usual).map((x): Model => {
                const efforts = inOrder((x.supportedReasoningEfforts ?? []).map((e) => e.reasoningEffort)), effort = level && efforts.includes(level) ? level : x.defaultReasoningEffort;
                return { id: x.id, name: x.displayName || x.id, ...(efforts.length ? { efforts, ...(effort ? { effort } : {}) } : {}), ...(x !== usual && (x.upgradeInfo || /\bdeprecated\b/i.test(x.displayName)) ? { less: true } : {}) };
            });
            done({ models, usual: usual || set.model ? { model: usual?.id ?? set.model!, effort: level ?? usual?.defaultReasoningEffort ?? null } : null, ...(signed === undefined ? {} : { signed }) });
        };
        p.on("error", end).on("close", end);
        p.stdin.on("error", () => {});
        p.stdout.setEncoding("utf8").on("data", (d: string) => {
            out += d;
            for (let n; (n = out.indexOf("\n")) >= 0;) {
                const line = out.slice(0, n);
                out = out.slice(n + 1);
                let m: { id?: number; result?: { data?: Told[]; config?: typeof set; account?: object | null; requiresOpenaiAuth?: boolean } };
                try { m = JSON.parse(line) as typeof m; } catch { continue; }
                if (m.id === 1) ask(2, "config/read", { cwd });
                if (m.id === 2) { set = m.result?.config ?? {}; ask(3, "model/list", {}); ask(4, "account/read", {}); }
                if (m.id === 3) all = m.result?.data ?? [];
                // (its models may be somebody else's, and then nobody has to be signed in)
                if (m.id === 4) signed = m.result?.requiresOpenaiAuth ? !!m.result.account : null;
                if (all && signed !== undefined) end();
            }
        });
        ask(1, "initialize", WE);
    });
}

/** What happened in one of its conversations. It's asked for that, as only it knows where all of it is: another one of it can tell, also while
 *  the one that had it is still there. (When it sums up what came before, nobody else can read that. So it's from the beginning) */
function past(talk: string, { cwd, env }: Place): Promise<Past[] | null> {
    return new Promise((done) => {
        const p = piped({ file: there(program, NAME), args: ["app-server"], cwd, env: { ...withEnv(cleanEnv(), env), ELECTRON_RUN_AS_NODE: "1" } }), ask = (id: number, method: string, params: Json): void => { p.stdin.write(`${JSON.stringify({ id, method, params })}\n`); };
        let out = "";
        p.stderr.resume();
        const end = (is: Past[] | null = null): void => { clearTimeout(late); p.stdin.end(); done(is); }, late = setTimeout(() => { end(); p.kill(); }, 30_000);
        p.on("error", () => end()).on("close", () => end());
        p.stdin.on("error", () => {});
        p.stdout.setEncoding("utf8").on("data", (d: string) => {
            out += d;
            for (let n; (n = out.indexOf("\n")) >= 0;) {
                const line = out.slice(0, n);
                out = out.slice(n + 1);
                let m: { id?: number; result?: Json };
                try { m = JSON.parse(line) as typeof m; } catch { continue; }
                if (m.id === 1) ask(2, "thread/read", { threadId: talk, includeTurns: true });
                if (m.id === 2) end(m.result ? happened(all(obj(m.result.thread).turns).flatMap((t) => all(t.items))) : null);
            }
        });
        ask(1, "initialize", WE);
    });
}
/** The same, out of what it answers. */
export function happened(items: Json[]): Past[] {
    const story = new Story();
    for (const i of items) {
        const did = (name: string, what: unknown, gave = ""): void => { story.did(str(i.id), name, what); if (gave.trim()) story.gave(str(i.id), gave); };
        switch (i.type) {
            case "userMessage": story.says("user", all(i.content).map((c) => (c.type === "text" ? str(c.text) : /image/i.test(str(c.type)) ? "[a picture]" : "")).filter(Boolean).join("\n")); break;
            case "functionCallOutput": story.says("other", textOf(i.output)); break;
            case "agentMessage": case "plan": story.says("it", written(i as Item)); break;
            case "commandExecution": did("the shell", { command: bare(str(i.command)) }, `${str(i.aggregatedOutput).replace(/\r\n/g, "\n").trim()}${i.exitCode ? `\n(It ended with ${String(i.exitCode)})` : ""}`); break;
            case "fileChange": did("apply_patch", Object.fromEntries(all(i.changes).map((c) => [`${str(obj(c.kind).type) || "update"} ${str(c.path)}`, str(c.diff)])), i.status === "completed" ? "" : `That was ${str(i.status)}.`); break;
            case "mcpToolCall": did(`${str(i.server)}: ${str(i.tool)}`, i.arguments, str(obj(i.error).message) || textOf(obj(i.result).content)); break;
            case "dynamicToolCall": did(str(i.tool), i.arguments, textOf(i.contentItems)); break;
            case "collabAgentToolCall": did(str(i.tool), { prompt: i.prompt }, Object.values(obj(i.agentsStates)).map((s) => str(obj(s).message)).filter(Boolean).join("\n")); break;
            case "reasoning": case "contextCompaction": break;
            default: { const a = act(i as Item); if (a) did("", doing(a)); }
        }
    }
    return story.all;
}

const OUR = "agorable";
/** What it can do that a small model doesn't need, and that takes a lot of words to say. */
const MANY = ["goals", "multi_agent", "view_image", "image_generation"];
/** Where it finds a model that isn't on the user's plan. Nobody has to be signed in for that. Its terminal is told too, or it would
 *  ask for it. */
function elsewhere(lent: Lent | null | undefined): string[] {
    if (!lent) return [];
    const its = `model_providers.${OUR}`, off = [...(isSmall(lent) ? MANY : []), ...(lent.here ? ["plugins", "remote_plugin", "apps"] : [])];
    return [
        ...[`model_provider=${OUR}`, `${its}.name=Agorable`, `${its}.base_url=${lent.url}/v1`, `${its}.env_key=AGORABLE_KEY`, `${its}.wire_api=responses`, "web_search=disabled",
            // (nobody else is told anything then, and there's no hurry: a slow computer may take minutes for the first word)
            ...(lent.here ? [`${its}.stream_idle_timeout_ms=1800000`, "analytics.enabled=false", "feedback.enabled=false", "check_for_update_on_startup=false"] : [])].flatMap((c) => ["-c", c]),
        ...off.filter((p) => parts.has(p)).flatMap((p) => ["--disable", p]),
    ];
}

/** What its terminal is started with. */
const views = ({ door, from }: Pick<Its, "door" | "from">, { cwd, env }: Pick<Launch, "cwd" | "env">) => (): Launch => ({ file: there(program, NAME), args: from, cwd, env: { ...env, AGORABLE_DOOR: door } });

/** The options that its server takes. All the others are about its terminal, or on a card already. */
const TAKES = new Set(["-c", "--config", "--enable", "--disable"]);

export const codex: Harness = {
    info: { id: "codex", name: "ChatGPT", program: NAME, plan: "Your ChatGPT plan", site: "https://learn.chatgpt.com/docs/codex/cli", config: "CODEX_HOME", models: [], usual: null },
    inside: { secret: ["auth.json"], rules: ["config.toml", "hooks.json", "rules"], begins: () => ({ "config.toml": "check_for_update_on_startup = false\n" }), usual: ".codex", servers: ["config.toml"] },

    async find(own) {
        program = locate("codex", "AGORABLE_CODEX", WINDOWS ? [path.join(process.env.LOCALAPPDATA ?? os.homedir(), "Programs", "OpenAI", "Codex", "bin")] : [], own);
        const [version, features] = program ? await Promise.all([versionOf(program, own?.env), printed(program, ["features", "list"], own ?? {})]) : [null];
        parts = new Set((features?.out ?? "").split("\n").flatMap((l) => /^([a-z][\w.]*)\s/.exec(l)?.[1] ?? []));
        boxed = WINDOWS && parts.has("prefer_mxc");
        return version;
    },
    has: (at) => (program ? has(program, at) : Promise.resolve({ models: [], usual: null })),
    ways: async (at) => ({ all: [signsIn(there(program, NAME), ["login"], at)] }),
    settles: ({ cwd, env }) => [path.join(env.CODEX_HOME || process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "config.toml"), path.join(cwd, ".codex", "config.toml")],
    past: async (talk, at) => (program ? past(talk, at) : null),
    takes: { most: 900_000 },

    asks: ["responses"],
    launch(start) {
        // (what opens that door isn't in the environment of its server: its commands are started with that, and one of them could say
        // yes to its own questions)
        const file = there(program, NAME), door = randomBytes(32).toString("hex"), env = around(start.env, start), from = elsewhere(start.lent), { own, cwd, permissions, guarded, hidden } = start;
        return {
            file, args: ["app-server", "--listen", "ws://127.0.0.1:0", "--ws-auth", "capability-token", "--ws-token-sha256", createHash("sha256").update(door).digest("hex"), ...from, ...start.options], cwd: start.cwd, env,
            served: { at: (screen) => /ws:\/\/127\.0\.0\.1:\d+/.exec(screen)?.[0] ?? null, join: (at, ears) => join(start, { at, door, from, own, cwd, permissions, guarded, hidden, written: false }, views({ door, from }, { cwd, env }), ears) },
        };
    },
    again(was, how) {
        const { its, known } = was as unknown as { its: Its; known: Omit<Known, "items" | "said"> & { items: [string, Item][]; said: [string, string][] } };
        return { at: () => its.at, join: (_, ears) => again({ ...known, items: new Map(known.items), said: new Map(known.said) }, its, views(its, how), ears) };
    },

    refuses(options) {
        for (const [i, o] of options.entries()) {
            const name = o.split("=")[0]!;
            if (!o.startsWith("-") || i && TAKES.has(options[i - 1]!)) continue;
            if (/^(-a|--ask-for-approval|-s|--sandbox|--approve-for-me|--dangerously-bypass-approvals-and-sandbox|--full-auto|--yolo)$/.test(name)) return `${name} is on its card already, under “Permissions”.`;
            if (/^(-m|--model)$/.test(name)) return `${name} is on its card already, under “Model”.`;
            if (!TAKES.has(name)) return `${name} can't be used here. The options are -c, --enable and --disable, and -c can set anything that Codex has a setting for.`;
        }
        return null;
    },

    reads: ["AGENTS.md", "AGENTS.override.md"],
    once({ cwd, model, effort, lent, permissions, options, env, plain }) {
        const how = plain ? ["--sandbox", "read-only"] : { auto: ["--approve-for-me"], edits: ["--sandbox", "workspace-write"], ask: ["--sandbox", "read-only"], never: ["--dangerously-bypass-approvals-and-sandbox"] }[permissions];
        return {
            file: there(program, NAME), args: ["exec", "--json", "--ephemeral", "--skip-git-repo-check", ...(boxed ? ["-c", "features.prefer_mxc=true"] : []), ...how, ...elsewhere(lent), ...(lent ? ["-c", `model_context_window=${lent.room}`, "--model", lent.name] : model === "default" ? [] : ["--model", model]), ...(effort && !lent ? ["-c", `model_reasoning_effort=${effort}`] : []), ...options, "-"], cwd, env: { ...withEnv(cleanEnv(), env), ...(lent ? { AGORABLE_KEY: lent.key } : {}) },
            // (after a command in Windows' sandbox, it can take it most of a minute to end)
            whole: (out) => /^\{"type":"turn\.(completed|failed)"/m.test(out),
            read(out) {
                let text: string | null = null;
                for (const line of out.split("\n")) {
                    let e: { type?: string; item?: { type?: string; text?: string }; error?: { message?: string } };
                    try { e = JSON.parse(line) as typeof e; } catch { continue; }
                    if (e.type === "turn.failed") return { wrong: short(str(e.error?.message), 400) || "Something went wrong." };
                    if (e.type === "item.completed" && e.item?.type === "agent_message") text = str(e.item.text);
                }
                return text === null ? { wrong: short(out.trim(), 400) || "It ended without an answer." } : { text: text.trim() };
            },
        };
    },

    // (it has no hooks here, and its screen is nobody's business but the user's. Whether somebody's signed in is told, and it asks for
    // that by itself when its terminal starts)
    signIn: null, setup: () => false, out: () => false, report: () => ({ is: "nothing" }), gate: () => null, session: () => null, permissions: () => null, title: () => null, holds: () => false, busy: () => false, hurries: () => false,
    keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x1b" },
};
