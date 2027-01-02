// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Claude Code: the user's own, unmodified, with their own sign-in, in a terminal. It tells what it does through hooks,
// and lets other programs write to a running session: that's how messages reach it (see "push").

import * as net from "node:net";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { modelIn } from "../shared/runs.ts";
import type { Context, Model, Permissions } from "../shared/types.ts";
import type { Harness, Has, Inbox, Past, Place, Report } from "./harness.ts";
import { write, writeJson } from "./files.ts";
import { linesOf, Story } from "./handover.ts";
import { isSmall } from "./sources.ts";
import { INSTEAD } from "./theirs.ts";
import type { Lent } from "./sources.ts";
import { HANDS } from "./words.ts";
import { A_DAY, A_WHILE, all, around, asking, base, behind, besides, cleanEnv, doing, folderIn, inWindows, locate, MANAGED, menu, obj, paste, piped, printed, repository, settingsIn, setupIn, short, signsIn, since, str, there, versionOf, WINDOWS, withEnv } from "./running.ts";
import type { Act, Json } from "./running.ts";

/** What it's asked to tell, and since when there is that. (Each time that it starts, one that doesn't know such a name says so, and
 *  waits for the user) */
const HOOKS = { UserPromptSubmit: "", PreToolUse: "", PostToolUse: "", PostToolUseFailure: "", PermissionRequest: "", Stop: "", SessionEnd: "", StopFailure: "2.1.78", PermissionDenied: "2.1.89", PostToolBatch: "2.1.118", MessageDisplay: "2.1.152", PostModelSwitch: "2.1.251", Interrupt: "2.1.335" };

let program: string | null = null, version: string | null = null;

const MODES: Record<Permissions, string> = { auto: "auto", edits: "acceptEdits", ask: "default", never: "bypassPermissions" };

/** A file as a permission rule wants it: //c/Users/me/x.txt; and a folder with all that's in it: //c/Users/me/x/** */
const place = (file: string): string => `/${file.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`)}`;
export const rule = (dir: string): string => `${place(dir)}/**`;

/** Writes to a session's inbox. Nothing ever comes back from there, except that the door closes on a wrong key. So the
 *  receipt is the hook that fires when the model gets the message. */
const push = ({ at, token }: Inbox, text: string): Promise<void> => new Promise((done, fail) => {
    const s = net.connect(at, () => {
        s.write(`${JSON.stringify({ type: "auth", token })}\n${JSON.stringify({ type: "user", message: { role: "user", content: text } })}\n`, () => setTimeout(() => { s.end(); done(); }, 200));
    });
    s.on("error", fail);
});

/** What it asks about in any folder, or has its judge look at, whatever else is said. (What the other programs go by, it doesn't know) */
/** What it reads in a folder by itself. Since that version, also an AGENTS.md when none of its own is there. */
const readsAgents = (): boolean => version === null || since(version, "2.1.281");
const PROTECTS = /[\\/]\.(git|claude|vscode|idea|husky|envrc|mcp\.json)$/;

/** What it does with a tool, in Agorable's words. */
function act(tool: string, input: Record<string, unknown>): Act {
    if (tool.startsWith("mcp__agorable__")) return { does: "nothing" };
    const file = str(input.file_path) || str(input.notebook_path), but = (...said: string[]) => ({ also: besides(input, said) });
    switch (tool) {
        case "Bash": case "PowerShell": return { does: "run", command: str(input.command), about: str(input.description), free: !!input.dangerouslyDisableSandbox, ...but("command", "description", "dangerouslyDisableSandbox", "timeout", "run_in_background") };
        case "Read": return { does: "read", file, ...but("file_path", "offset", "limit", "pages", "allow_large") };
        case "Write": case "Edit": case "NotebookEdit": return { does: "write", file, whole: tool === "Write", before: str(input.old_string), after: str(input.new_string) || str(input.content) || str(input.new_source), ...but("file_path", "notebook_path", "old_string", "new_string", "content", "new_source") };
        case "Grep": case "Glob": return { does: "find", what: str(input.pattern), where: [str(input.path), str(input.glob)].filter(Boolean).join(", "), ...but("pattern", "path", "glob", "output_mode", "-A", "-B", "-C", "-i", "-n", "-o", "context", "head_limit", "offset", "multiline") };
        case "WebSearch": return { does: "search", what: str(input.query), ...but("query", "mode") };
        case "WebFetch": return { does: "page", url: str(input.url), ...but("url", "prompt") };
        case "Agent": case "Task": return { does: "help", about: str(input.description), told: str(input.prompt), ...but("description", "prompt", "run_in_background") };
        case "ToolSearch": case "TodoWrite": return { does: "nothing" };
        default: return { does: "use", tool: tool.replace(/^mcp__/, "").replaceAll("__", ": ").replaceAll("_", " "), input };
    }
}
/** A menu on its screen. */
// (its cursor is the second one in a terminal that doesn't say what it is)
// (and what follows a list of things to tick is further to the right than they are)
const onScreen = (screen: string) => menu(screen.replace(/^(..[ ❯>]) +(?=Enable selected\s*$)/m, "$1 "), "❯>", /\b(enter to (confirm|select|continue|submit)|esc to (cancel|exit|go back|skip|reject))\b/i);

/** What cuts Agorable off from it, or makes it something else than a conversation in a terminal. */
const OURS = new Set(["--settings", "--append-system-prompt", "--append-system-prompt-file", "--name", "-n", "--resume", "-r", "--continue", "-c", "--session-id", "--fork-session", "--from-pr", "--print", "-p", "--output-format", "--input-format",
    "--bg", "--background", "--cloud", "--teleport", "--desktop", "--tmux", "--bare", "--safe-mode", "--no-session-persistence", "--version", "-v", "--help", "-h"]);

/** What it needs for its work, when there's little room: with all of its tools, half of that is gone before anybody has said anything. */
const FEW = "Bash,PowerShell,Read,Edit,Write,Glob,Grep";
/** Where it finds a model that isn't on the user's plan. The first line has it take that from here: their own settings may have
 *  another address, and a key. */
function elsewhere({ url, room, here }: Lent, key: string): Record<string, string> {
    // (it sums up a conversation once there's no room left for an answer and 13,000 more: that's half of a small one. So it's told
    // that there's a little more than there is)
    const answer = Math.min(32_000, Math.round(room / 8)), spare = Math.min(13_000, Math.round(room / 5)), some = String(Math.min(25_000, Math.round(room / 6)));
    return {
        CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST: "1", ANTHROPIC_BASE_URL: url, ANTHROPIC_AUTH_TOKEN: key, ANTHROPIC_API_KEY: "",
        CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: "1", CLAUDE_CODE_DISABLE_THINKING: "1", CLAUDE_CODE_ATTRIBUTION_HEADER: "0",
        CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(answer), CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(room + 13_000 - spare), CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS: some, MAX_MCP_OUTPUT_TOKENS: some, BASH_MAX_OUTPUT_LENGTH: String(Math.min(30_000, Math.round(room / 2))),
        // (nobody else is told anything then, and there's no hurry: a slow computer may take minutes for the first word)
        ...(here ? { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", API_TIMEOUT_MS: "0", CLAUDE_STREAM_IDLE_TIMEOUT_MS: "1800000" } : {}),
    };
}

// ---------- its models ----------

const ALIASES = ["fable", "opus", "sonnet", "haiku"];
/** What a model is called: "claude-opus-5-6" is Opus 5.6. shown: as Claude Code says it, for one that isn't called like that. */
function nameOf(id: string, shown = ""): string {
    const now = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/i.exec(id), old = /claude-(\d+)(?:-(\d{1,2}))?-([a-z]+)/i.exec(id), [name, n, dot] = now ? now.slice(1) : old ? [old[3], old[1], old[2]] : [];
    return name ? `${name.charAt(0).toUpperCase()}${name.slice(1)} ${n}${dot ? `.${dot}` : ""}` : shown.replace(/^Claude /, "") || id;
}
/** Where it reads what it's set up for, what counts most first. */
const settingsOf = ({ cwd, env }: Place): string[] => [MANAGED, path.join(cwd, ".claude", "settings.local.json"), path.join(cwd, ".claude", "settings.json"), path.join(env.CLAUDE_CONFIG_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "settings.json")];

/** Where it sums a conversation up by itself, as its documentation has it: once there's no room left for an answer, and 13,000 more,
 *  in what it takes for full. That's 400,000 for a model that has a million by itself. Null: it's told not to. */
export function sumsAt(size: number, model: string, at: Place): number | null {
    const files = settingsOf(at).map(settingsIn), env = (k: string): string => at.env[k] ?? files.map((f) => (f.env as Record<string, unknown> | undefined)?.[k]).find((v) => v !== undefined)?.toString() ?? process.env[k] ?? "";
    const many = (v: unknown): number | null => { const [, n, k] = /^\s*(\d+(?:\.\d+)?)\s*([km]?)\s*$/i.exec(String(v ?? "")) ?? []; return Number(n) * ({ k: 1e3, m: 1e6 }[k?.toLowerCase() ?? ""] ?? 1) || null; };
    if (/^(1|true)$/i.test(env("DISABLE_AUTO_COMPACT")) || /^(1|true)$/i.test(env("DISABLE_COMPACT")) || files.map((f) => f.autoCompactEnabled).find((v) => typeof v === "boolean") === false) return null;
    // (in one file, what's said of that model counts more than what's said of all of them. "auto" is as if nobody had said anything)
    const said = files.map((f) => (f.modelSettings as Record<string, { autoCompactWindow?: unknown }> | undefined)?.[model]?.autoCompactWindow ?? f.autoCompactWindow).find((v) => v !== undefined);
    const full = Math.min(size, many(env("CLAUDE_CODE_AUTO_COMPACT_WINDOW")) ?? many(said) ?? (size >= 1e6 && !/(opus|sonnet)-4-[56]\b/.test(model) ? 400_000 : size));
    const last = full - Math.min(20_000, many(env("CLAUDE_CODE_MAX_OUTPUT_TOKENS")) ?? 20_000) - 13_000, part = many(env("CLAUDE_AUTOCOMPACT_PCT_OVERRIDE"));
    return part ? Math.min(last, full * part / 100) : last;
}
/** How much it was given the last time, by the end of what it writes down: with what it answered, that's what it has now. Or what was
 *  left once it was summed up. */
export async function usedIn(file: string): Promise<number | null> {
    const f = await fs.promises.open(file, "r");
    try {
        const { size } = await f.stat();
        // (what a tool has answered may be long, like a picture)
        for (const much of [2 ** 18, 2 ** 22, 2 ** 25]) {
            const { buffer, bytesRead } = await f.read(Buffer.alloc(Math.min(much, size)), 0, Math.min(much, size), Math.max(0, size - much));
            for (const line of buffer.subarray(0, bytesRead).toString("utf8").split("\n").reverse()) {
                if (!/"usage"|"compact_boundary"/.test(line)) continue;
                let d: { type?: string; subtype?: string; isSidechain?: boolean; message?: { model?: string; usage?: Record<string, unknown> }; compactMetadata?: { postTokens?: number } };
                try { d = JSON.parse(line) as typeof d; } catch { continue; }
                if (d.isSidechain) continue;
                if (d.subtype === "compact_boundary") return d.compactMetadata?.postTokens ?? null;
                const u = d.message?.usage, used = d.type === "assistant" && u ? ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"].reduce((n, k) => n + (Number(u[k]) || 0), 0) : 0;
                // (something that went wrong is written down as an answer, too)
                if (used) return used;
            }
            if (much >= size) break;
        }
        return null;
    } finally { await f.close(); }
}

/** What a message says, without its pictures. */
const words = (v: unknown): string => (typeof v === "string" ? v : all(v).map((b) => (b.type === "text" ? str(b.text) : b.type === "image" ? "[a picture]" : b.type === "document" ? "[a document]" : "")).filter(Boolean).join("\n"));
/** What the user wrote, without the marks around what was pasted, and with those that somebody has typed as they were. */
const unmarked = (text: string): string => text.replace(/<\/?pasted_content\b[^>\n]*>/g, "").replace(/<\\(?=\/?pasted_content\b)/g, "<");
/** What happened in one of its conversations, since it was summed up the last time. */
async function past(talk: string, { cwd, env }: Place): Promise<Past[] | null> {
    const dir = path.join(env.CLAUDE_CONFIG_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects");
    // (it has a folder for each folder that it was started in, and shortens a long name)
    const file = fs.existsSync(dir) && [cwd.replace(/[^A-Za-z0-9]/g, "-"), ...fs.readdirSync(dir)].map((d) => path.join(dir, d, `${talk}.jsonl`)).find((f) => fs.existsSync(f));
    if (!file) return null;
    // (the last of what came before is kept as it was then, and the summary knows nothing of it. That's further up, where it always was)
    const kept = (d: Json): { ids: string[]; first: string } => { const m = obj(d.compactMetadata), ids = obj(m.preservedMessages).uuids; return { ids: Array.isArray(ids) ? ids.map(str) : [], first: str(obj(m.preservedSegment).headUuid) || (Array.isArray(ids) ? str(ids[0]) : "") }; };
    const isOne = (d: Json): boolean => d.type === "system" && d.subtype === "compact_boundary", lines = await linesOf(file, { from: `"subtype":"compact_boundary"`, is: isOne, more: (d) => (kept(d).first ? `"uuid":"${kept(d).first}"` : null) });
    const since = lines.findLastIndex(isOne), { ids } = since < 0 ? { ids: [] } : kept(lines[since]!), still = new Set(ids), story = new Story(), who = (by: unknown): "user" | "other" => (["human", ""].includes(str(obj(by).kind)) ? "user" : "other");
    for (const [i, d] of lines.entries()) {
        const added = obj(d.attachment), message = obj(d.message);
        if (i < since && still.size && !still.has(str(d.uuid))) continue;
        // (what's only for its model, what a helper does, and what went wrong with an answer)
        if (d.isSidechain || d.isMeta || d.isApiErrorMessage) continue;
        // (what was written to it while it worked is only there as something that came along with what a tool gave back)
        if (d.type === "attachment" && added.type === "queued_command") story.says(who(added.origin), unmarked(words(added.prompt)));
        if (d.type === "user" && d.isCompactSummary) story.sums(words(message.content));
        // (a command of its own is written down as one of these, and what that has printed)
        else if (d.type === "user" && typeof message.content === "string") { if (!/^<(command|local-command)-/.test(message.content)) story.says(who(d.origin), unmarked(message.content)); }
        else if (d.type === "user") for (const b of all(message.content)) { if (b.type === "tool_result") story.gave(str(b.tool_use_id), words(b.content)); else story.says(who(d.origin), unmarked(words([b]))); }
        if (d.type === "assistant") for (const b of all(message.content)) { if (b.type === "text") story.says("it", str(b.text)); if (b.type === "tool_use") story.did(str(b.id), str(b.name), b.input); }
    }
    return story.all;
}

/** Whether somebody's signed in, with a plan, a key, or whatever else it's used with. (An older one would take that for something it's
 *  asked to do) */
async function isSigned({ cwd, env }: Place): Promise<Pick<Has, "signed" | "brings">> {
    if (!since(version, "2.1.41")) return { signed: null };
    const { out } = await printed(there(program, "Claude Code"), ["auth", "status"], { cwd, env });
    // (what one has connected on claude.ai comes with that account, and with no key)
    try { const is = obj(JSON.parse(out)); return { signed: typeof is.loggedIn === "boolean" ? is.loggedIn : null, brings: is.loggedIn && is.authMethod === "claude.ai" ? "claude.ai" : null }; } catch { return { signed: null }; }
}

/** It says which models it has to whoever speaks with it, and what it would really use with all that's set up. Which strength a model
 *  would have, it says once that one is in its settings. (Not with "set_model": it then tries it out, with a real "Hi" to that model,
 *  on the user's plan) */
async function has(at: Place): Promise<Has> {
    const p = piped({ file: there(program, "Claude Code"), args: ["--print", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--strict-mcp-config", "--no-session-persistence", "--settings", JSON.stringify({ disableAllHooks: true })], cwd: at.cwd, env: withEnv({ ...cleanEnv(), DISABLE_AUTOUPDATER: "1" }, at.env) });
    const waits = new Map<string, (r: Record<string, unknown> | null) => void>(), late = setTimeout(() => p.kill(), 20_000);
    let out = "", n = 0, gone = false;
    const over = (): void => { gone = true; for (const w of waits.values()) w(null); waits.clear(); };
    const ask = (subtype: string, more: object = {}): Promise<Record<string, unknown> | null> => new Promise((done) => { if (gone) return done(null); waits.set(String(++n), done); p.stdin.write(`${JSON.stringify({ type: "control_request", request_id: String(n), request: { subtype, ...more } })}\n`); });
    p.on("error", over).on("close", over);
    p.stdin.on("error", () => {});
    p.stderr.resume();
    p.stdout.setEncoding("utf8").on("data", (d: string) => {
        out += d;
        for (let i; (i = out.indexOf("\n")) >= 0;) {
            const line = out.slice(0, i);
            out = out.slice(i + 1);
            let r: { request_id?: string; subtype?: string; response?: Record<string, unknown> } | undefined;
            try { r = (JSON.parse(line) as { response?: typeof r }).response; } catch { continue; }
            const w = waits.get(String(r?.request_id));
            waits.delete(String(r?.request_id));
            w?.(r!.subtype === "success" ? r!.response ?? {} : null);
        }
    });
    try {
        const init = (await ask("initialize", { hooks: null }))?.models, said = (Array.isArray(init) ? init : []) as Record<string, unknown>[], judged = said.some((m) => m.supportsAutoMode), now = async (): Promise<{ model?: string; effort?: string | null } | null> => (await ask("get_settings"))?.applied ?? null, usual = await now(), models: Model[] = [];
        let first: string | null = null;
        for (const m of said) {
            const id = str(m.value), full = str(m.resolvedModel) || id, efforts = (Array.isArray(m.supportedEffortLevels) ? m.supportedEffortLevels : []).map(String), one = modelIn(models, full);
            if (id === "default") { first = full; continue; }
            if (one) { one.also = { ...one.also, [id]: null }; continue; }
            models.push({ id, name: nameOf(full, str(m.displayName)), ...(efforts.length ? { efforts } : {}), ...(m.overflow ? { less: true } : {}), ...(judged && !m.supportsAutoMode ? { judges: false } : {}), ...(full === id ? {} : { also: { [full]: null } }) });
        }
        const files = settingsOf(at).map(settingsIn), theirs = (key: string): string | undefined => files.map((f) => f[key]).find((v): v is string => typeof v === "string" && !!v), set = theirs("model");
        if (!models.length) return { models: MEANWHILE.models, usual: set ? { model: set, effort: theirs("effortLevel") ?? null } : null };
        const its = str(usual?.model) || at.env.ANTHROPIC_MODEL || process.env.ANTHROPIC_MODEL || set || first, level = usual ? usual.effort ?? null : theirs("effortLevel") ?? null;
        if (its && !modelIn(models, its)) models.push({ id: its, name: nameOf(its), ...(level ? { efforts: ["low", "medium", "high", "xhigh", "max"], effort: level } : {}) });
        // (a card may have one of those names, and they don't have to be in its list)
        if (usual) for (const id of [...models.filter((m) => m.efforts).map((m) => m.id), ...ALIASES.filter((x) => !modelIn(models, x))]) if (await ask("apply_flag_settings", { settings: { model: id } })) {
            const is = await now(), m = modelIn(models, id) ?? modelIn(models, str(is?.model));
            if (m && m.id !== id && ALIASES.includes(id)) m.also = { ...m.also, [id]: null };
            else if (m && is?.effort) m.effort = is.effort;
        }
        // (of each kind, the first one is the newest)
        const kinds = new Set<string>();
        for (const m of models) { const kind = /^([A-Z][a-z]+) \d+(\.\d+)?$/.exec(m.name)?.[1]; if (kind && kinds.has(kind) && m !== modelIn(models, its ?? "")) m.less = true; else if (kind && !m.less) kinds.add(kind); }
        return { models, usual: its ? { model: its, effort: level } : null };
    } finally { clearTimeout(late); p.stdin.end(); p.kill(); }
}
/** What there is until it has said more. */
const MEANWHILE: Has = { models: ALIASES.map((id) => ({ id, name: `${id.charAt(0).toUpperCase()}${id.slice(1)}` })), usual: null };

const WHY: Record<string, string> = {
    rate_limit: "Your plan's limit is reached for now.",
    authentication_failed: "Not signed in to Claude Code.",
    billing_error: "There's a problem with the payment of your plan.",
    model_not_found: "The model it runs on isn't available with your plan.",
    server_error: "Claude's servers have a problem.",
    max_output_tokens: "Its answer was too long, and was cut.",
};

/** A line that's nothing but the path of a picture becomes that picture when it's pasted, and then it isn't known that it was read. */
const PICTURE = /\.(png|jpe?g|gif|webp)["']?(?=[ \t]*$| +["']?([a-z]:)?[\\/])/gim, IN_ITS_NAME = /(?<=\.(?:pn|jp|jpe|gi|web))(?=[gfp]\b)/i;
/** That text in pastes that count as typed: two lines at most, not 800 characters, and no picture's whole name. As many of them go
 *  together as can be written at once, without the signs around one being torn apart on their way. */
function pieces(text: string): string[] {
    const all: string[] = [], out: string[] = [];
    for (const part of text.split(IN_ITS_NAME)) {
        let now = "", lines = 0;
        const cut = (): void => { if (now) all.push(paste(now)); now = ""; lines = 0; };
        for (const line of part.match(/[^\n]*\n|[^\n]+$/g) ?? []) for (const s of line.match(/[\s\S]{1,350}/gu)!) {
            if (lines === 2 || now.length + s.length > 700) cut();
            now += s;
            if (s.endsWith("\n")) lines++;
        }
        cut();
    }
    for (const p of all) if (out.length && out.at(-1)!.length + p.length < 2000) out[out.length - 1] += p; else out.push(p);
    return out;
}

export const claude: Harness = {
    info: {
        id: "claude", name: "Claude", program: "Claude Code", plan: "Your Claude plan", site: "https://claude.com/claude-code", config: "CLAUDE_CONFIG_DIR",
        ...MEANWHILE, accounts: ["Anthropic Console"],
    },
    // (its first questions are about its terminal, and nobody has to look at that. A key from the Anthropic Console may be in the other one)
    inside: { secret: [".credentials.json", ".claude.json"], rules: ["settings.json", ".claude.json"], begins: () => ({ ".claude.json": '{ "hasCompletedOnboarding": true }\n' }), usual: ".claude", servers: [".claude.json", "../.claude.json"] },

    // (it has one memory for a whole repository)
    knows(folder, env) {
        const about = repository(folder), dir = path.join(env.CLAUDE_CONFIG_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects", about.replace(/[^A-Za-z0-9]/g, "-"), "memory");
        return { dir, about };
    },

    async find(own) {
        program = locate("claude", "AGORABLE_CLAUDE", [path.join(os.homedir(), ".claude", "local")], own);
        return version = program && await versionOf(program, own?.env);
    },
    async has(at) { const [is, signed] = await Promise.all([has(at), isSigned(at)]); return { ...is, ...signed }; },
    settles: settingsOf,
    past,
    calls: (id) => nameOf(id),

    asks: ["messages"],
    launch({ name, model, effort, lent, chat, permissions, options, env: more, reads, ownMemory, guarded, hidden, own, cwd, trusted, run, bin, resume, instructions, url, key, servers, connectors }) {
        const file = there(program, "Claude Code"), small = !!lent && isSmall(lent);
        // (the key is in the environment, not in those files)
        const headers = { Authorization: "Bearer $AGORABLE_KEY" }, allowedEnvVars = ["AGORABLE_KEY"];
        const web = (event: string) => [{ hooks: [{ type: "http", url: `${url}/hook/${event}`, headers, allowedEnvVars, timeout: event === "PermissionRequest" ? A_DAY : A_WHILE }] }];
        const hello = WINDOWS ? { command: inWindows("cmd.exe"), args: ["/d", "/c", "agorable", "hello"] } : { command: "/bin/sh", args: [path.join(bin, "agorable"), "hello"] };
        const settings = path.join(run, "settings.json"), mcp = path.join(run, "mcp.json"), told = path.join(run, "instructions.md");
        writeJson(settings, {
            // (it waits for an answer before it shows a line of what it writes: nobody else needs to be told about those)
            hooks: { SessionStart: [{ hooks: [{ type: "command", ...hello }] }], ...Object.fromEntries(Object.entries(HOOKS).filter(([e, from]) => (chat || e !== "MessageDisplay") && (!from || since(version, from))).map(([e]) => [e, web(e)])) },
            crossSessionInbound: "accept",
            // (those in the folder's .mcp.json are programs that somebody has put there. It asks about each of them, even when it trusts that folder,
            // and the user has said already that it can be trusted, with all that's in there)
            ...(!trusted || cwd === own || chat ? {} : { enableAllProjectMcpServers: true }),
            // (what it remembers is in its own folder, whatever it runs on. One that came with a way of its own keeps it)
            ...(ownMemory ? {} : { autoMemoryEnabled: false }),
            ...(connectors === false ? { disableClaudeAiConnectors: true } : {}),
            permissions: { ...(permissions === "never" ? {} : { ask: setupIn(own, cwd).filter((f) => !PROTECTS.test(f)).flatMap((f) => [`Edit(${place(f)})`, `Edit(${rule(f)})`]) }), allow: ["mcp__agorable", `Read(${rule(own)})`, `Edit(${rule(own)})`, ...reads.map((d) => `Read(${rule(d)})`)], deny: [...guarded.flatMap((f) => [`Edit(${place(f)})`, `Edit(${rule(f)})`]), ...hidden.flatMap((f) => [`Read(${place(f)})`, `Read(${rule(f)})`])] },
        });
        // (a chat seldom needs those tools: it looks for them when it does)
        const OURS = { Authorization: "Bearer ${AGORABLE_KEY}" }, known = (env: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(env).map(([k, v]) => [k, v === key ? "${AGORABLE_KEY}" : v]));
        writeJson(mcp, { mcpServers: {
            ...Object.fromEntries(servers.map((s) => [s.name, "url" in s ? { type: "http", url: s.url, headers: s.headers ?? OURS } : { command: s.file, args: s.args, env: known(s.env) }])),
            agorable: { type: "http", url: `${url}/mcp`, headers: OURS, timeout: A_WHILE * 1000, ...(chat ? {} : { alwaysLoad: true }) },
        } });
        write(told, small ? `${instructions}\n\n${HANDS}` : instructions);
        const args = [
            ...(name ? ["--name", name] : []), "--permission-mode", MODES[permissions] ?? MODES.auto, "--settings", settings, "--mcp-config", mcp, ...(small ? ["--system-prompt-file", told, "--tools", FEW] : ["--append-system-prompt-file", told]),
            // (it asks its questions in its own words, where the user is)
            "--disallowedTools", "AskUserQuestion,EnterPlanMode,ExitPlanMode",
            ...(resume ? ["--resume", resume] : []),
            ...(lent ? ["--model", lent.name] : model === "default" ? [] : ["--model", model]), ...(effort && !lent ? ["--effort", effort] : []),
            ...options, ...(process.env.AGORABLE_CLAUDE_ARGS?.split(" ").filter(Boolean) ?? []),
        ];
        return { file, args, cwd, env: { ...around(more, { bin, url, key }), ...(lent ? elsewhere(lent, key) : {}) } };
    },

    // Its box is always the last thing on its screen, but for these. (What's in the conversation above a box may look the same.)
    setup(screen) {
        const lines = screen.split("\n"), at = lines.findLastIndex((l) => /let's get started\.|choose the text style|select login method|browser didn't open|paste code here|login successful|security notes:/i.test(l));
        return at >= 0 && !lines.slice(at + 1).some((l) => /^[❯>]/.test(l));
    },
    out: (screen) => /not logged in/i.test(screen.split("\n").filter((l) => l.trim()).slice(-4).join("\n")),
    signIn: "/login",
    ways: async (at) => ({ all: [[], ["--console"]].map((more) => signsIn(there(program, "Claude Code"), ["auth", "login", ...more], at)) }),
    // (what an organization has set decides, then what's set in the folder for this computer only. If neither says anything, one of the
    // other two is enough: its documentation says that the folder's "false" would undo the user's "true", but it doesn't)
    mutes({ cwd, env }) {
        const says = (f: string): unknown => settingsIn(f).disableAllHooks, its = path.join(cwd, ".claude"), local = path.join(its, "settings.local.json"), user = path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "settings.json");
        if (settingsIn(MANAGED).allowManagedHooksOnly === true) return { setting: "allowManagedHooksOnly", file: MANAGED, managed: true };
        const first = [MANAGED, local].find((f) => typeof says(f) === "boolean"), file = (first ? [first] : [path.join(its, "settings.json"), user]).find((f) => says(f) === true);
        return file ? { setting: "disableAllHooks", file, managed: file === MANAGED } : null;
    },
    refuses(options) {
        for (const o of options) {
            const name = o.split("=")[0]!;
            if (/^(--permission-mode|--(allow-)?dangerously-skip-permissions)$/.test(name)) return `${name} is on its card already, under “Permissions”.`;
            if (/^--(model|effort)$/.test(name)) return `${name} is on its card already, under “Model”.`;
            if (OURS.has(name)) return `Agorable uses ${name} itself, to talk with Claude Code.`;
        }
        return null;
    },

    get reads() { return [...(readsAgents() ? ["AGENTS.md"] : []), ...INSTEAD]; },
    alone: "AGENTS.md",
    once({ cwd, model, effort, lent, permissions, options, env, plain }) {
        const file = there(program, "Claude Code"), small = !!lent && isSmall(lent);
        // (with nothing but what it's asked: no server, no memory)
        const args = ["--print", "--output-format", "json", "--permission-mode", MODES[permissions] ?? MODES.auto, "--strict-mcp-config", "--settings", JSON.stringify({ autoMemoryEnabled: false }), ...(plain ? ["--tools", ""] : small ? ["--tools", FEW] : []), ...(small ? ["--system-prompt", HANDS] : []), ...(lent ? ["--model", lent.name] : model === "default" ? [] : ["--model", model]), ...(effort && !lent ? ["--effort", effort] : []), ...options, ...(process.env.AGORABLE_CLAUDE_ARGS?.split(" ").filter(Boolean) ?? [])];
        return {
            file, args, cwd, env: { ...withEnv(cleanEnv(), env), ...(lent ? elsewhere(lent, lent.key) : {}) },
            read(out) {
                try { const r = JSON.parse(out.trim().split("\n").at(-1)!) as Record<string, unknown>; return r.is_error ? { wrong: str(r.result) || str(r.subtype) || "Something went wrong." } : { text: str(r.result) }; } catch { return { wrong: short(out.trim(), 400) || "It ended without an answer." }; }
            },
        };
    },

    push,
    report(event, body): Report {
        const tool = str(body.tool_name), input = (body.tool_input ?? {}) as Record<string, unknown>, by = body.agent_id ? { by: str(body.agent_id) } : {};
        switch (event) {
            case "SessionStart": return { is: "ready", inbox: body.inbox && body.token ? { at: str(body.inbox), token: str(body.token) } : null };
            case "UserPromptSubmit": return { is: "read", text: unmarked(str(body.prompt)), refuse: { continue: false, stopReason: "That only came a second time, by itself. It has been read, and there's nothing to do about it." } };
            // (what a helper of its own does isn't its own doing)
            case "PreToolUse": return { is: "tool", id: str(body.tool_use_id), what: body.agent_id ? null : doing(act(tool, input)), ...by };
            // (neither comes for one that a rule said no to, Agorable's or the user's own)
            case "PostToolUse": case "PostToolUseFailure": return { is: "tool-over", id: str(body.tool_use_id) };
            case "PostToolBatch": return { is: "tools-over", ...by };
            case "PermissionRequest": {
                const rules = (Array.isArray(body.permission_suggestions) ? body.permission_suggestions : []) as unknown[];
                return {
                    is: "asks", ...asking(act(tool, input)), always: rules.length > 0,
                    reply: (yes) => ({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision: yes === "no" ? { behavior: "deny", message: "The user said no." } : { behavior: "allow", ...(yes === "always" ? { updatedPermissions: rules.slice(0, 1) } : {}) } } }),
                };
            }
            // (its auto mode doesn't ask: it says no to what looks risky, and the user should know)
            case "PermissionDenied": return { is: "blocked", id: str(body.tool_use_id), ...asking(act(tool, input)), why: str(body.reason) };
            // (a helper of its own may write too, and that's for its own eyes)
            case "MessageDisplay": return body.agent_id ? { is: "nothing" } : { is: "writes", id: str(body.message_id), text: str(body.delta) };
            case "Stop": return { is: "done", last: str(body.last_assistant_message), behind: behind(body.background_tasks, body.session_crons) };
            case "StopFailure": return { is: "failed", why: WHY[str(body.error)] ?? (short(str(body.last_assistant_message) || str(body.error_details) || str(body.error), 200) || "Something went wrong."), out: body.error === "authentication_failed" };
            case "Interrupt": return { is: "stopped" };
            default: return { is: "nothing" };
        }
    },

    // In a folder it doesn't know, it first asks whether it can be trusted; and the first time it's to check nothing, whether
    // that's really what's wanted. Both have "No, exit" as the answer that Enter gives. There are others now and then: about a
    // long session that's resumed, or a server that a project brings.
    gate(screen) {
        const m = onScreen(screen);
        if (!m) return null;
        const what = /trust (the files in )?this folder/i.test(screen) ? "trust" : /bypass permissions mode/i.test(screen) ? "unchecked" : "other";
        return { what, options: m.options, at: m.at, detail: what === "trust" ? folderIn(m.text) : m.text };
    },
    session: (body) => (body.agent_id ? null : str(body.session_id) || null),
    permissions(body) {
        const mode = body.permission_mode === "manual" ? "default" : body.permission_mode;
        return body.agent_id ? null : (Object.keys(MODES) as Permissions[]).find((p) => MODES[p] === mode) ?? null;
    },
    async context(body, at): Promise<Context | null> {
        const size = Number((body.context_window as { context_window_size?: number } | undefined)?.context_window_size) || 0, file = str(body.transcript_path);
        if (body.agent_id || !size || !file) return null;
        const used = await usedIn(file), sums = sumsAt(size, str(body.model), at);
        // (a small one from somewhere else was told that there's a little more: see elsewhere)
        const really = at.env.CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST && size < 65_000 ? Math.round((size - 13_000) / 0.8) : size;
        return used ? { used, size: really, ...(sums && sums > 0 ? { sums } : {}) } : null;
    },
    // (which strength that is, only what its tools and the end of a turn are about says. And a helper may have another one)
    runs(body) {
        const model = str(body.to_model) || str(body.model), level = str((body.effort as { level?: string } | undefined)?.level);
        // (it may also change it by itself, when there's too much to do for the other one)
        return body.agent_id || !model && !level ? null : { ...(model ? { model } : {}), ...(level ? { effort: level } : {}), ...(body.to_model && /^(command|picker)$/.test(str(body.source)) ? { chosen: true as const } : {}) };
    },
    // (before it has one, a terminal is called after the program in it)
    title: (t) => (/^claude( code)?$|^([a-z]:)?[\\/]/i.test(t) ? null : short(t, 60) || null),
    // (its box is between the last two lines across the screen, or what comes after the last of its signs. A long text begins above
    // the screen, and what was pasted isn't written out in there)
    holds(screen, text) {
        const lines = screen.split("\n"), across = lines.flatMap((l, i) => (/^\s*[─━]{10}/.test(l) ? [i] : [])), at = lines.findLastIndex((l) => /^\s*[│┃|]?\s*[❯>]/.test(l));
        const box = (across.length ? lines.slice((across.at(-2) ?? -1) + 1, across.at(-1)) : at < 0 ? [] : lines.slice(at)).join("").replace(/[❯>]/, "").replace(/\s+/g, ""), its = text.replace(/\s+/g, "");
        return !!its && (box.includes(its.slice(0, 30)) || box.endsWith(its.slice(-30)) || /\[Pastedtext/i.test(box));
    },
    busy: (screen) => /esc to interrupt/i.test(screen),
    hurries: (screen) => /automatically\s+(block|deny)/i.test(screen),
    // A longer paste is marked for its model as something from elsewhere, which may say what the user doesn't want. So what they've
    // written themselves goes there in pieces that are too short for that, and only what they had pasted is one paste. (With
    // something after a picture's path that isn't seen, and that Claude Code takes out again by itself)
    types(text, pasted) {
        const out: string[] = [], all = [...pasted].map((p) => [text.indexOf(p), p] as const).filter(([at, p]) => p && at >= 0).sort((a, b) => a[0] - b[0]);
        let done = 0;
        for (const [at, p] of all) if (at >= done) { out.push(...pieces(text.slice(done, at)), paste(p.replace(PICTURE, "$&\u200b"))); done = at + p.length; }
        return [...out, ...pieces(text.slice(done))];
    },
    keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x1b" },
};
