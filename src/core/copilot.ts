// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// GitHub Copilot CLI. The user's own, as it is, signed in by themselves: Agorable only starts it, in a terminal, as they would.
//
// Everything of Agorable's is given when it starts, so that nothing is written where the assistant works, nor in the user's
// settings: a plugin that's nothing but hooks, a server, and a folder with instructions. Its hooks tell most of what it does.
// What it writes, and that it was stopped or that something went wrong, is in the log that it keeps of each session. That it's
// there, and what it asks, is only on its screen.
//
// It has servers that could be joined, as with Codex, and all of that would come from there. But the one that shares its
// terminal (--ui-server) takes no key: whatever runs on this computer could speak in the user's name there, and say yes to
// anything. And those that do (--headless, --acp) have no terminal, and it refuses to open a session of theirs in another one.
// So only the list of its models is asked that way, the way GitHub's own SDK does it.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { inOrder } from "../shared/runs.ts";
import type { Model, Permissions } from "../shared/types.ts";
import type { Harness, On, Place, Report, Seen } from "./harness.ts";
import { write, writeJson } from "./files.ts";
import { isSmall } from "./sources.ts";
import type { Lent } from "./sources.ts";
import { A_DAY, around, asking, besides, changing, cleanEnv, doing, folderIn, freeIn, freeOf, locate, mayHold, mayIt, menu, piped, printed, settingsIn, setupIn, short, signsIn, str, strays, there, WINDOWS, withEnv } from "./running.ts";
import type { Act, Change } from "./running.ts";

const NAME = "GitHub Copilot CLI";
let program: string | null = null;

type Json = Record<string, unknown>;

/** What's typed there for that, and how its last line says that it's so. (Whatever the user has set for their own sessions, or what
 *  this one was before it went to sleep, may be something else) */
const MODES: Record<Permissions, [string, RegExp]> = { auto: ["assisted", /assisted permissions/i], edits: ["manual", /manual approval/i], ask: ["manual", /manual approval/i], never: ["allow-all", /allow.?all|yolo/i] };

const EVENTS = ["sessionStart", "userPromptSubmitted", "preToolUse", "postToolUse", "postToolUseFailure", "agentStop"];

/** A rule about a file, or about all that's in a folder (**). Some letters mean something else there, and it doesn't even start
 *  with a ")" in one: a "?" is any one letter. */
const rule = (kind: "read" | "write", file: string, all = false): string => `${kind}(${file.replace(/[()[\]{}!*?]/g, "?")}${all ? `${path.sep}**` : ""})`;
const mayNot = (kind: "read" | "write", files: string[]): string[] => files.flatMap((f) => [rule(kind, f), ...(mayHold(f) ? [rule(kind, f, true)] : [])]).map((r) => `--deny-tool=${r}`);
/** What it's told when it starts, by level. The rest is said in its terminal: see prepare. */
const level = (permissions: Permissions, cwd: string): string[] => (permissions === "edits" ? [`--allow-tool=${rule("write", cwd, true)}`] : permissions === "never" ? ["--allow-all"] : []);

// ---------- what it does ----------

/** What a patch does, file by file. (Some of its models change files with that, and others have a tool for each kind of change) */
export function patched(text: string, cwd: string): Change[] {
    const all: Change[] = [], at = (file: string): string => (path.isAbsolute(file) || !cwd ? file : path.join(cwd, file));
    for (const line of text.replace(/^\*\*\* End Patch[\s\S]*/m, "").replace(/\n$/, "").split("\n")) {
        const [, does, file] = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+?)\s*$/.exec(line) ?? [], last = all.at(-1);
        if (does === "Move to") { if (last) last.kind.move_path = at(file!); continue; }
        if (does) { all.push({ path: at(file!), kind: { type: does === "Add File" ? "add" : does === "Delete File" ? "delete" : "update" }, diff: "" }); continue; }
        if (last && !/^\*\*\* /.test(line)) last.diff += `${last.kind.type === "add" ? line.replace(/^\+/, "") : line}\n`;
    }
    return all;
}

/** What it gives its tools, and that's either said already or changes nothing for anybody. */
const SAID = ["command", "description", "shellId", "mode", "initial_wait", "requestSandboxBypass", "path", "paths", "file_text", "old_str", "new_str", "view_range", "forceReadLargeFiles", "pattern", "output_mode", "-i", "-A", "-B", "-C", "-n", "head_limit", "multiline", "query", "url", "max_length", "start_index", "raw",
    "prompt", "name", "agent_type", "thoroughness", "details", "timeout"];
/** What only concerns itself: its notes, its earlier sessions, those that help it. */
const QUIET = /^(agorable-.*|(read|stop|list)_(powershell|bash)|(read|list|stop)_agents?|sql|session_\w+|update_todo|report_intent|skill|get_context_remaining|new_context|tool_search_tool|fetch_copilot_cli_documentation|read_memories)$/;
/** What it does with a tool, in Agorable's words. */
function act(tool: string, a: Json): Act {
    const file = str(a.path), also = besides(a, SAID), where = (Array.isArray(a.paths) ? a.paths.map(String).join(", ") : str(a.paths)) || file;
    if (QUIET.test(tool)) return { does: "nothing" };
    switch (tool) {
        case "powershell": case "bash": return { does: "run", command: str(a.command), about: str(a.description), free: a.requestSandboxBypass === true, also };
        case "view": return { does: "read", file, also };
        case "create": return { does: "write", file, whole: true, after: str(a.file_text), also };
        case "edit": return { does: "write", file, before: str(a.old_str), after: str(a.new_str), also };
        case "rg": case "grep": case "glob": return { does: "find", what: str(a.pattern), where, also };
        case "search_code_subagent": return { does: "find", what: str(a.query), also };
        case "web_search": return { does: "search", what: str(a.query), also };
        case "web_fetch": return { does: "page", url: str(a.url), also };
        case "task": return { does: "help", about: str(a.description), told: str(a.prompt), also };
        default: return { does: "use", tool: tool.replaceAll("_", " "), input: a };
    }
}
/** The same: in a few words, all that a yes would be about, and the files it changes. */
function tells(tool: string, args: unknown, cwd: string): { what: string | null; asks?: Seen; writes: string[] } {
    const patch = tool === "apply_patch" ? patched(typeof args === "string" ? args : str((args as Json | null)?.input), cwd) : [];
    if (patch.length) return { what: patch.length > 1 ? `Writing in ${patch.length} files` : doing({ does: "write", file: patch[0]!.path }), asks: changing(patch), writes: patch.flatMap((c) => [c.path, ...(c.kind.move_path ? [c.kind.move_path] : [])]) };
    const a = act(tool, (args && typeof args === "object" ? args : typeof args === "string" ? { it: args } : {}) as Json);
    return { what: doing(a), writes: a.does === "write" ? [path.resolve(cwd, a.file)] : [], ...(a.does === "nothing" ? {} : { asks: asking(a) }) };
}

const WHY: Record<string, string> = {
    quota: "Your plan's limit is reached for now.",
    rate_limit: "That was too much at once. Try again in a moment.",
    context_limit: "This conversation is too long for the model it runs on.",
    capacity: "GitHub's servers have too much to do. Try again in a moment.",
};
/** Something went wrong, in the log that it keeps. (Some of that has nothing to do with what it was asked) */
function failed(d: Json): Report[] {
    const kind = str(d.errorType);
    if (kind === "authentication") return [{ is: "failed", why: `Not signed in to ${NAME}.`, out: true }];
    return /trust|plugin|mcp|hook/i.test(kind) ? [] : [{ is: "failed", why: WHY[kind] ?? (short(str(d.message), 240) || "Something went wrong.") }];
}

// ---------- its screen ----------

/** Its lines, without what's drawn around them. (To the right of all that there may be a bar that says how far down this is) */
const lines = (screen: string): string[] => screen.split("\n").map((l) => l.replace(/[\s│┃]+$/, "").replace(/^\s*(│ ?)+/, (m) => " ".repeat(m.length)));
/** Its box is between the last two lines that go all across, and under it there's one with hints. */
function box(screen: string): { inside: string; under: string } | null {
    const all = screen.split("\n").map((l) => l.trimEnd()), rules = all.flatMap((l, i) => (/^─{20,}$/.test(l) ? [i] : [])), [from, to] = rules.slice(-2);
    if (from === undefined || to === undefined || !/^\s*[❯>]/.test(all[from + 1] ?? "")) return null;
    return { inside: all.slice(from + 1, to).join(" ").replace(/^\s*[❯>]/, ""), under: all.slice(to + 1).join(" ").trim() };
}

/** What its last line says when its turn is over, and something isn't. */
const LEFT = /waiting for background (shells|agents)/i;

/** What cuts Agorable off from it, or makes it something else than a conversation in a terminal. */
const OURS = new Set(["-p", "--prompt", "-i", "--interactive", "-r", "--resume", "--continue", "--session-id", "--connect", "--cloud", "--acp", "--server", "--headless", "--ui-server", "--stdio", "--port", "--output-format", "-s", "--silent", "-n", "--name", "-C", "--worktree", "--no-custom-instructions",
    "--mode", "--autopilot", "--plan", "--screen-reader", "--decision", "--choice", "--share", "--share-gist", "--trust-folder", "--blind", "-v", "--version", "-h", "--help"]);

/** Asks its own server a few things, without any session. It says who's asking first. Null: it said no to that one. */
function asked<T extends string>(methods: T[], { cwd, env }: Place, ms = 20_000): Promise<Record<T, Json | null>> {
    return new Promise((done, fail) => {
        const p = piped({ file: there(program, NAME), args: ["--headless", "--stdio", "--no-auto-update"], cwd, env: { ...withEnv(cleanEnv(), env), ELECTRON_RUN_AS_NODE: "1" } }), clock = setTimeout(() => over(new Error("It doesn't answer.")), ms), all = {} as Record<T, Json | null>;
        const over = (err: Error | null, r?: Record<T, Json | null>): void => { clearTimeout(clock); p.stdin.end(); p.kill(); if (err) fail(err); else done(r ?? all); };
        p.stderr.resume();
        // (each message has its length in front)
        const say = (id: number, method: string): void => { const b = Buffer.from(JSON.stringify({ jsonrpc: "2.0", id, method, params: {} })); p.stdin.write(`Content-Length: ${b.length}\r\n\r\n`); p.stdin.write(b); };
        let got = Buffer.alloc(0);
        p.on("error", (err) => over(err)).on("exit", () => over(new Error("It ended without an answer.")));
        p.stdin.on("error", () => {});
        p.stdout.on("data", (d: Buffer) => {
            got = Buffer.concat([got, d]);
            for (let head; (head = got.indexOf("\r\n\r\n")) >= 0;) {
                const size = Number(/content-length: *(\d+)/i.exec(got.subarray(0, head).toString())?.[1]), end = head + 4 + size;
                if (!(got.length >= end)) return;
                let m: { id?: number; method?: string; result?: Json; error?: { message?: string } } = {};
                try { m = JSON.parse(got.subarray(head + 4, end).toString()) as typeof m; } catch { /* not for here */ }
                got = got.subarray(end);
                if (m.method) continue;
                if (m.error && m.id === 1) return over(new Error(m.error.message ?? "It said no."));
                if (m.id === 1) { for (const [i, x] of methods.entries()) say(i + 2, x); continue; }
                all[methods[m.id! - 2]!] = m.error ? null : m.result ?? {};
                if (Object.keys(all).length === methods.length) return over(null);
            }
        });
        say(1, "connect");
    });
}

/** What it can do that a small model doesn't need, and that takes a lot of words to say. */
const MANY = ["run_dynamic_workflow", "dynamic_workflows_manage", "session_store_sql", "sql", "task", "read_agent", "list_agents", "write_agent", "fetch_copilot_cli_documentation", "skill"];
/** A model from somewhere else, in a name that has nothing in it that it could take for something else. */
const called = (l: Lent): string => l.name.replace(/[^\w.]+/g, "-");
/** With one on this computer, nobody else is told anything. Nobody has to be signed in then either. */
const alone = (l: Lent): Record<string, string> => (l.here ? { COPILOT_OFFLINE: "true" } : {});

export const copilot: Harness = {
    info: { id: "copilot", name: "GitHub Copilot", program: NAME, plan: "Your Copilot plan", site: "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli", config: "COPILOT_HOME", models: [{ id: "auto", name: "Auto" }], usual: null },

    async find(own) {
        program = locate("copilot", "AGORABLE_COPILOT", [], own);
        if (!program) return null;
        // (Amazon has a "copilot" too)
        const { ok, out } = await printed(program, ["--version"], own ?? {});
        return ok && /github copilot/i.test(out) ? /\d[\d.]*\d/.exec(out)?.[0] ?? "" : null;
    },
    async has(at) {
        const is = await asked(["auth.getStatus", "models.list", "user.settings.get"], at), who = is["auth.getStatus"]?.isAuthenticated, signed = typeof who === "boolean" ? who : null;
        // (what it has is only known when somebody's signed in)
        if (!is["models.list"]) return { models: [], usual: null, signed };
        const all = (is["models.list"].models ?? []) as { id: string; name: string; policy?: { state?: string } | null; supportedReasoningEfforts?: string[]; defaultReasoningEffort?: string }[];
        const set = (is["user.settings.get"]?.settings ?? {}) as Record<string, { value?: unknown } | undefined>, mine = str(set.model?.value), level = str(set.effortLevel?.value) || null;
        const models = all.filter((m) => m.id && (m.policy?.state ?? "enabled") === "enabled").map(({ id, name, supportedReasoningEfforts: can, defaultReasoningEffort: its }): Model => {
            const efforts = inOrder(can ?? []), effort = level && efforts.includes(level) ? level : its;
            return { id, name: name || id, ...(efforts.length ? { efforts, ...(effort ? { effort } : {}) } : {}) };
        });
        // (one that's chosen there may not be offered any more)
        if (mine && models.length && !models.some((m) => m.id === mine)) models.push({ id: mine, name: all.find((m) => m.id === mine)?.name || mine });
        return { models: models.length ? models : this.info.models, usual: mine ? { model: mine, effort: level } : null, signed };
    },
    ways: async (at) => ({ all: [signsIn(there(program, NAME), ["login"], at)] }),
    settles: ({ cwd, env }) => [path.join(env.COPILOT_HOME || process.env.COPILOT_HOME || path.join(os.homedir(), ".copilot"), "settings.json"), ...["settings.local.json", "settings.json"].map((f) => path.join(cwd, ".github", "copilot", f))],

    asks: ["responses", "chat/completions"],
    launch({ name, model, effort, lent, permissions, options, env, reads, ownMemory, guarded, hidden, own, cwd, run, bin, resume, instructions, url, key }) {
        const file = there(program, NAME), from = path.join(run, "models.json"), plugin = path.join(run, "plugin"), told = path.join(run, "told"), mcp = path.join(run, "mcp.json");
        // (the key is in the environment, not in those files)
        const headers = { Authorization: "Bearer ${AGORABLE_KEY}" };
        writeJson(path.join(plugin, "plugin.json"), { name: "agorable", version: "1.0.0", description: "What this session does is seen in Agorable.", hooks: "hooks.json" });
        writeJson(path.join(plugin, "hooks.json"), { version: 1, hooks: Object.fromEntries(EVENTS.map((e) => [e, [{ type: "http", url: `${url}/hook/${e}${e === "preToolUse" && permissions !== "never" ? `?${freeIn(permissions === "ask" ? [own] : [own, cwd])}` : ""}`, headers, allowedEnvVars: ["AGORABLE_KEY"], timeoutSec: A_DAY }]])) });
        // (or else it doesn't know those tools before it has searched for one)
        writeJson(mcp, { mcpServers: { agorable: { type: "http", url: `${url}/mcp`, headers, tools: ["*"], deferTools: "never" } } });
        // (in a folder that it's pointed to, only files with such a name are read)
        write(path.join(told, "agorable.instructions.md"), instructions);
        // (it doesn't start with a folder that isn't there, and those are Agorable's own)
        for (const d of reads) fs.mkdirSync(d, { recursive: true });
        if (lent) writeJson(from, {
            providers: [{ name: "agorable", type: "openai", baseUrl: `${lent.url}/v1`, wireApi: lent.asks === "responses" ? "responses" : "completions", apiKeyCommand: WINDOWS ? "echo %AGORABLE_KEY%" : 'echo "$AGORABLE_KEY"' }],
            models: [{ id: called(lent), provider: "agorable", name: lent.name, maxPromptTokens: Math.round(lent.room * 0.85), maxOutputTokens: Math.min(32_000, Math.round(lent.room / 8)), maxContextWindowTokens: lent.room }],
        });
        // (it has one memory for all of the user's sessions, at GitHub)
        const without = [...(ownMemory ? [] : ["store_memory", "vote_memory"]), ...(lent && isSmall(lent) ? MANY : [])];
        const args = [
            "--plugin-dir", plugin, "--additional-mcp-config", `@${mcp}`,
            // (it asks its questions in its own words, where the user is)
            "--no-ask-user",
            ...(cwd === own ? [] : ["--add-dir", own]), ...reads.flatMap((d) => ["--add-dir", d]),
            "--allow-tool=agorable", `--allow-tool=${rule("write", own, true)}`, ...level(permissions, cwd),
            ...mayNot("write", guarded), ...mayNot("read", hidden),
            ...(without.length ? [`--excluded-tools=${without.join(",")}`] : []), ...(lent && isSmall(lent) ? ["--disable-builtin-mcps"] : []),
            ...(resume ? [`--resume=${resume}`] : name ? ["--name", name] : []),
            ...(lent ? ["--model", `agorable/${called(lent)}`] : model === "default" ? [] : ["--model", model]), ...(effort && !lent ? ["--reasoning-effort", effort] : []), ...options,
        ];
        const all = around(env, { bin, url, key });
        return { file, args, cwd, env: { ...all, ...(lent ? { COPILOT_PROVIDERS_CONFIG: from, ...alone(lent) } : {}),
            COPILOT_CUSTOM_INSTRUCTIONS_DIRS: [all.COPILOT_CUSTOM_INSTRUCTIONS_DIRS, told].filter(Boolean).join(","),
            // (a hook has to be on this computer or behind https, and it has to be told that this one may be)
            COPILOT_HOOK_ALLOW_LOCALHOST: "1", COPILOT_HOOK_ALLOW_HTTP_AUTH_HOOKS: "1",
            COPILOT_DISABLE_RESUME_AUTO_CD: "1" } };
    },

    setup: (screen) => !box(screen) && /what account do you want to log into|loading sign-in options|how do you want to sign in|sign in with (your browser|a device code)|to sign in manually|enter one-time code|waiting for (authorization|device code)|signing in…|store token in plain text/i.test(screen),
    // (what it said before somebody signed in may still be there, further up)
    out: (screen) => !!box(screen) && /(please use \/login to sign in|you must be logged in to send messages)(?![\s\S]*signed in successfully)/i.test(screen),
    signIn: "/login",
    drops: true,
    // (what's set in the folder decides, and there what's only for this computer first. Among the user's own settings, it changes nothing)
    mutes({ cwd }) {
        const file = ["settings.local.json", "settings.json"].map((f) => path.join(cwd, ".github", "copilot", f)).find((f) => typeof settingsIn(f).disableAllHooks === "boolean");
        return file && settingsIn(file).disableAllHooks ? { setting: "disableAllHooks", file } : null;
    },
    refuses(options) {
        for (const o of options) {
            const name = o.split("=")[0]!;
            if (/^(--allow-all|--yolo|--allow-all-tools|--assisted-approval)$/.test(name)) return `${name} is on its card already, under “Permissions”.`;
            if (/^--(model|reasoning-effort|effort)$/.test(name)) return `${name} is on its card already, under “Model”.`;
            if (OURS.has(name)) return `Agorable uses ${name} itself, to talk with ${NAME}.`;
        }
        return null;
    },

    reads: ["AGENTS.md", ".github/copilot-instructions.md", "CLAUDE.md", ".claude/CLAUDE.md", "GEMINI.md"],
    once({ cwd, model, effort, lent, permissions, options, env, plain }) {
        // (Agorable isn't asked during a task: what it would have been asked about there is simply not allowed)
        const may = plain ? ["--available-tools=none", "--no-custom-instructions", "--disable-builtin-mcps"] : permissions === "auto" ? ["--assisted-approval"] : [...level(permissions, cwd), ...(permissions === "edits" ? mayNot("write", setupIn(cwd)) : [])];
        return {
            file: there(program, NAME), args: ["--output-format", "json", "--no-ask-user", ...may, ...(lent || model === "default" ? [] : ["--model", model]), ...(effort && !lent ? ["--reasoning-effort", effort] : []), ...options], cwd,
            env: { ...withEnv(cleanEnv(), env), ...(lent ? { COPILOT_PROVIDER_BASE_URL: `${lent.url}/v1`, COPILOT_PROVIDER_TYPE: "openai", COPILOT_PROVIDER_WIRE_API: lent.asks === "responses" ? "responses" : "completions", COPILOT_PROVIDER_API_KEY: lent.key, COPILOT_MODEL: called(lent), ...alone(lent) } : {}) },
            read(out) {
                let text = "", wrong = "";
                for (const line of out.split("\n")) {
                    let e: { type?: string; agentId?: string; data?: Json };
                    try { e = JSON.parse(line) as typeof e; } catch { continue; }
                    if (e.agentId) continue;
                    if (e.type === "assistant.message" && str(e.data?.content).trim()) { text = str(e.data?.content).trim(); wrong = ""; }
                    if (e.type === "session.error") { const [r] = failed(e.data ?? {}); if (r?.is === "failed") wrong = r.why; }
                }
                return text && !wrong ? { text } : { wrong: wrong || short(out.split("\n").filter((l) => !l.startsWith("{")).join(" "), 400) || "It ended without an answer." };
            },
        };
    },

    report(event, body): Report {
        const id = str(body.toolCallId), helper = !!body.agentId;
        // (those that help it have a beginning and an end of their own)
        if (helper && !/ToolUse/.test(event)) return { is: "nothing" };
        switch (event) {
            // (that only comes with the first message)
            case "sessionStart": return { is: "ready" };
            case "userPromptSubmitted": return { is: "read", text: str(body.prompt) };
            case "preToolUse": {
                const { what, asks, writes } = tells(str(body.toolName), body.toolArgs, str(body.cwd)), first = writes.some((f) => strays(f, freeOf(body)));
                return { is: "tool", id, what: helper ? null : what, ...(asks ? { asks } : {}), ...(first ? { answer: { permissionDecision: "ask", permissionDecisionReason: "In Agorable, it asks first." } } : {}) };
            }
            case "postToolUse": case "postToolUseFailure": return { is: "tool-over", id, ...(helper ? {} : { give: (texts: string[]) => ({ additionalContext: texts.join("\n\n") }) }) };
            case "agentStop": return { is: "done", last: null };
            default: return { is: "nothing" };
        }
    },
    // (that's as much as it takes along)
    gives: 10_000,
    trusts: "once",
    log: {
        async on(file) {
            let is: On | null = null;
            for (const line of (await fs.promises.readFile(file, "utf8")).split("\n")) if (/"session\.(start|resume|model_change)"/.test(line)) try {
                const e = JSON.parse(line) as { type?: string; agentId?: string; data?: Json }, d = e.data ?? {}, model = str(d.newModel) || str(d.selectedModel);
                if (/^session\.(start|resume|model_change)$/.test(e.type ?? "") && !e.agentId && model) is = { model, ...(d.reasoningEffort ? { effort: str(d.reasoningEffort) } : {}) };
            } catch { /* that's half a line */ }
            return is;
        },
        at: (body, env) => (body.agentId || !str(body.sessionId) ? null : path.join(env.COPILOT_HOME || path.join(os.homedir(), ".copilot"), "session-state", str(body.sessionId), "events.jsonl")),
        means(line) {
            const d = (line.data ?? {}) as Json, tools = Array.isArray(d.toolRequests) ? d.toolRequests.length : 0;
            if (line.type === "tool.execution_complete") return [{ is: "tool-over", id: str(d.toolCallId) }];
            if (line.agentId) return [];
            switch (line.type) {
                // (it also writes down what it was told by something else than the user)
                case "user.message": return d.source ? [] : [{ is: "read", text: str(d.content) }];
                case "assistant.message": return str(d.content).trim() || !tools ? [{ is: "writes", id: str(d.messageId), text: str(d.content), ...(tools ? { more: true } : {}) }] : [];
                // (that's also what it writes when it was told that it may not do something)
                case "abort": return [{ is: "stopped" }];
                case "session.error": return failed(d);
                case "session.usage_record": { const u = (d.usage ?? {}) as Json; return [{ is: "context", used: (Number(u.inputTokens) || 0) + (Number(u.outputTokens) || 0), size: Number(u.maxPromptTokens) || 0 }]; }
                default: return [];
            }
        },
    },

    gate(screen) {
        const m = menu(lines(screen).join("\n"), "❯>", /↑\/↓ (to )?navigate.*enter (to )?select/i);
        if (!m) return null;
        if (/do you trust the files in this folder/i.test(m.text)) return { what: "trust", detail: folderIn(m.text), options: m.options, at: m.at };
        // (Page Down shows sixteen more. A long file can be answered from its beginning, a long command only from its end)
        const more = Number(/↓ (\d+) more lines? below[^\n]*before approving/.exec(m.text)?.[1] ?? 0), moved = /↑ \d+ (lines? )?above/.test(m.text);
        return { ...mayIt(m), ...(more || moved ? { long: { moved, more: more ? "\x1b[6~".repeat(Math.min(20, Math.ceil(more / 16))) : null } } : {}) };
    },
    session: (body) => (body.agentId ? null : str(body.sessionId) || null),
    permissions: () => null,
    title: (t) => short(/^(.+) - GitHub Copilot$/.exec(t)?.[1] ?? "", 60) || null,
    holds(screen, text) {
        const inside = box(screen)?.inside.replace(/\s+/g, "") ?? "", begin = text.replace(/\s+/g, "").slice(0, 30);
        return !!begin && (inside.includes(begin) || /\[paste/i.test(inside));
    },
    busy: (screen) => /ctrl\+c interrupt/i.test(box(screen)?.under ?? ""),
    hurries: () => false,
    rests: (screen) => { const b = box(screen); return !!b && !b.inside.trim() && (/\/ commands\b/.test(b.under) || LEFT.test(b.under)); },
    leaves: (screen) => { const left = LEFT.exec(box(screen)?.under ?? "")?.[1]; return left ? [left === "shells" ? "a command" : "somebody who helps it"] : []; },
    async prepare({ look, write, wait }, permissions) {
        // (until it says that it's so, it may do more than the user wants. And it may well show its box before it listens)
        const [mode, says] = MODES[permissions], command = `/permissions ${mode}`, squeezed = (s: string): string => s.replace(/\s+/g, "");
        const set = async (): Promise<boolean> => says.test(box(await look())?.under ?? ""), typed = async (): Promise<boolean> => squeezed(box(await look())?.inside ?? "") === squeezed(command);
        for (let tries = 0; tries < 20; tries++) {
            if (await set()) return null;
            if (!await typed()) {
                write(`${tries ? "\x15" : ""}\x1b[200~${command}\x1b[201~`);
                for (let left = 20; left && !await typed(); left--) await wait(100);
            }
            if (await typed()) write("\r");
            for (let left = 15; left && !await set(); left--) await wait(100);
        }
        return `${NAME} couldn't be told how much it has to ask, so nothing was given to it.`;
    },
    keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x03" },
};
