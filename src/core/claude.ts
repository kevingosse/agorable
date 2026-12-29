// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Claude Code: the user's own, unmodified, with their own sign-in, in a terminal. It tells what it does through hooks,
// and lets other programs write to a running session: that's how messages reach it (see "push").

import * as cp from "node:child_process";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import type { Permissions } from "../shared/types.ts";
import type { Harness, Report } from "./harness.ts";
import { readJson, write, writeJson } from "./files.ts";

const WINDOWS = process.platform === "win32";
const HOOKS = ["UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionRequest", "PermissionDenied", "Stop", "StopFailure", "Interrupt", "SessionEnd"];
const A_DAY = 86_400;   // seconds: a question can wait for the user that long

let program: string | null = null;

/** Where it is: in the PATH, or where its installers put it. AGORABLE_CLAUDE says otherwise. */
function locate(): string | null {
    const names = WINDOWS ? ["claude.exe", "claude.cmd"] : ["claude"], home = os.homedir();
    const dirs = [...(process.env.PATH ?? "").split(path.delimiter), path.join(home, ".local", "bin"), path.join(home, ".claude", "local"), ...(WINDOWS ? [path.join(process.env.APPDATA ?? home, "npm")] : ["/opt/homebrew/bin", "/usr/local/bin"])];
    const all = [process.env.AGORABLE_CLAUDE, ...dirs.filter(Boolean).flatMap((d) => names.map((n) => path.join(d, n)))];
    return all.find((f) => f && fs.existsSync(f)) ?? null;
}

/** A script, for tests, or a .cmd have to be run by something. */
function runWith(file: string, args: string[]): { file: string; args: string[] } {
    if (/\.[cm]?js$/.test(file)) return { file: process.execPath, args: [file, ...args] };
    if (/\.cmd$/i.test(file)) return { file: "cmd.exe", args: ["/d", "/c", file, ...args] };
    return { file, args };
}

/** What the program is started with. If Agorable was itself started from a Claude Code session, that session left things
 *  about itself there, which would be wrong for another one. What the user set on purpose stays. */
/** One on top of the other. On Windows, Path and PATH are the same. */
function withEnv(env: Record<string, string>, more: Record<string, string>): Record<string, string> {
    const names = new Set(Object.keys(more).map((k) => k.toUpperCase()));
    return { ...(WINDOWS ? Object.fromEntries(Object.entries(env).filter(([k]) => !names.has(k.toUpperCase()))) : env), ...more };
}
export function cleanEnv(from: NodeJS.ProcessEnv = process.env): Record<string, string> {
    const theirs = (k: string): boolean => /^(CLAUDE_CODE_|CLAUDE_AGENT|CLAUDECODE$|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_AFK_|AI_AGENT)/i.test(k) && !/^CLAUDE_CODE_(USE_|SKIP_|OAUTH_TOKEN$|GIT_BASH_PATH$)/i.test(k);
    return Object.fromEntries(Object.entries(from).filter((e): e is [string, string] => e[1] !== undefined && e[0] !== "ELECTRON_RUN_AS_NODE" && !(from.CLAUDECODE && theirs(e[0]))));
}

const MODES: Record<Permissions, string> = { auto: "auto", edits: "acceptEdits", ask: "default", never: "bypassPermissions" };

/** A file as a permission rule wants it: //c/Users/me/x.txt; and a folder with all that's in it: //c/Users/me/x/** */
const place = (file: string): string => `/${file.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`)}`;
export const rule = (dir: string): string => `${place(dir)}/**`;

/** Writes to a session's inbox. Nothing ever comes back from there, except that the door closes on a wrong key. So the
 *  receipt is the hook that fires when the model gets the message. */
const push = (address: string, token: string) => (text: string): Promise<void> => new Promise((done, fail) => {
    const s = net.connect(address, () => {
        s.write(`${JSON.stringify({ type: "auth", token })}\n${JSON.stringify({ type: "user", message: { role: "user", content: text } })}\n`, () => setTimeout(() => { s.end(); done(); }, 200));
    });
    s.on("error", fail);
});

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const short = (s: string, n = 80): string => { const one = s.replace(/\s+/g, " ").trim(); return one.length > n ? `${one.slice(0, n - 1)}…` : one; };
const base = (file: string): string => file.split(/[\\/]/).pop() ?? file;

/** What it's doing, in a few words, or null when that's Agorable's own tools: what they do is seen anyway. */
export function doing(tool: string, input: Record<string, unknown>): string | null {
    if (tool.startsWith("mcp__agorable")) return null;
    const file = base(str(input.file_path) || str(input.notebook_path) || str(input.path));
    switch (tool) {
        case "Bash": case "PowerShell": return str(input.description) ? short(str(input.description)) : `Running \`${short(str(input.command), 60)}\``;
        case "Read": return `Reading ${file}`;
        case "Write": case "Edit": case "NotebookEdit": return `Writing in ${file}`;
        case "Grep": case "Glob": return `Looking for \`${short(str(input.pattern), 50)}\``;
        case "WebSearch": return `Searching the web for “${short(str(input.query), 50)}”`;
        case "WebFetch": { let host = str(input.url); try { host = new URL(host).hostname; } catch { /* as it is */ } return `Reading a page of ${short(host, 50)}`; }
        case "Agent": case "Task": return str(input.description) ? `Having somebody help: ${short(str(input.description), 50)}` : "Having somebody help";
        case "ToolSearch": case "TodoWrite": return null;
        default: return `Using ${tool.replace(/^mcp__/, "").replaceAll("__", ": ").replaceAll("_", " ")}`;
    }
}

const LONG = 4000, some = (s: string): string => (s.length > LONG ? `${s.slice(0, LONG)}\n(and ${s.length - LONG} more characters)` : s);
function asking(tool: string, input: Record<string, unknown>): { what: string; detail: string; change?: { before: string; after: string } } {
    if (tool === "Bash" || tool === "PowerShell") return { what: "Run a command", detail: str(input.command) };
    if (tool === "WebFetch") return { what: "Read a web page", detail: str(input.url) };
    if (["Write", "Edit", "NotebookEdit"].includes(tool)) return { what: tool === "Write" ? "Write a file" : "Change a file", detail: str(input.file_path) || str(input.notebook_path), change: { before: some(str(input.old_string)), after: some(str(input.new_string) || str(input.content) || str(input.new_source)) } };
    if (tool === "Read") return { what: "Read a file", detail: str(input.file_path) };
    return { what: `Use ${tool.replace(/^mcp__/, "").replaceAll("__", ": ")}`, detail: short(JSON.stringify(input), 400) };
}

/** A menu on its screen: what's above it, its options, and where the cursor is. */
export function onScreen(screen: string): { text: string; options: string[]; at: number } | null {
    const lines = screen.split("\n").map((l) => l.replace(/[│┃|]\s*$/, "").replace(/^\s*[│┃|](?= )/, " ").trimEnd());
    const foot = lines.findLastIndex((l) => /\b(enter to (confirm|select|continue|submit)|esc to (cancel|exit|go back|skip))\b/i.test(l));
    // (a real one is the last thing there: a menu in what was said has the box under it)
    if (foot < 0 || lines.slice(foot + 1).filter(Boolean).length > 1) return null;
    const cursor = lines.findLastIndex((l, i) => i < foot && /^\s*❯ +\S/.test(l));
    if (cursor < 0) return null;
    const col = /^\s*❯ +/.exec(lines[cursor]!)![0].length, option = (l: string): boolean => l.replace("❯", " ").search(/\S/) === col, inside = (l: string): boolean => !l || l.replace("❯", " ").search(/\S/) >= col;
    let top = cursor, end = cursor;
    while (top > 0 && inside(lines[top - 1]!) && (lines[top - 1] || (top > 1 && lines[top - 2] && inside(lines[top - 2]!)))) top--;
    while (end + 1 < foot && inside(lines[end + 1]!)) end++;
    const at = lines.slice(top, end + 1).flatMap((l, i) => (l && option(l) ? [top + i] : []));
    if (at.length < 2) return null;
    const text = lines.slice(0, top).map((l) => l.replace(/^[\s─╭╮╰╯━═]+|[─╭╮╰╯━═]+$/g, ""));
    // (what was on the screen before the question, if a line was drawn between them)
    const from = lines.slice(0, top).findLastIndex((l) => /^\s*[─━═╭]{10,}/.test(l));
    return { text: text.slice(from + 1).join("\n").replace(/\n{3,}/g, "\n\n").trim(), options: at.map((i) => lines[i]!.replace("❯", " ").trim().replace(/^\d+[.)]\s+/, "")), at: at.indexOf(cursor) };
}

/** What cuts Agorable off from it, or makes it something else than a conversation in a terminal. */
const OURS = new Set(["--settings", "--append-system-prompt", "--append-system-prompt-file", "--name", "-n", "--resume", "-r", "--continue", "-c", "--session-id", "--fork-session", "--from-pr", "--print", "-p", "--output-format", "--input-format",
    "--bg", "--background", "--cloud", "--teleport", "--desktop", "--tmux", "--bare", "--safe-mode", "--no-session-persistence", "--version", "-v", "--help", "-h"]);

const WHY: Record<string, string> = {
    rate_limit: "Your plan's limit is reached for now.",
    authentication_failed: "Nobody's signed in to Claude Code.",
    billing_error: "There's a problem with the payment of your plan.",
    model_not_found: "The model it runs on isn't available with your plan.",
    server_error: "Claude's servers have a problem.",
    max_output_tokens: "Its answer was too long, and was cut.",
};

export const claude: Harness = {
    info: {
        id: "claude", name: "Claude", program: "Claude Code", site: "https://claude.com/claude-code", config: "CLAUDE_CONFIG_DIR",
        models: [{ id: "default", name: "Your usual model" }, { id: "opus", name: "Opus" }, { id: "sonnet", name: "Sonnet" }, { id: "haiku", name: "Haiku" }, { id: "fable", name: "Fable" }],
    },

    async find() {
        program = locate();
        if (!program) return null;
        const { file, args } = runWith(program, ["--version"]);
        return new Promise((done) => cp.execFile(file, args, { timeout: 15_000, windowsHide: true, env: { ...cleanEnv(), ELECTRON_RUN_AS_NODE: "1" } }, (err, out) => done(err ? null : /[\d.]+/.exec(out)?.[0] ?? "")));
    },

    launch({ name, model, chat, permissions, options, env: more, reads, ownMemory, guarded, hidden, own, cwd, run, bin, resume, instructions, url, key }) {
        if (!program) throw new Error("Claude Code isn't on this computer.");
        // (the key is in the environment, not in those files)
        const headers = { Authorization: "Bearer $AGORABLE_KEY" }, allowedEnvVars = ["AGORABLE_KEY"];
        const web = (event: string) => [{ hooks: [{ type: "http", url: `${url}/hook/${event}`, headers, allowedEnvVars, ...(event === "PermissionRequest" ? { timeout: A_DAY } : {}) }] }];
        const hello = WINDOWS ? { command: "cmd.exe", args: ["/d", "/c", "agorable", "hello"] } : { command: "/bin/sh", args: [path.join(bin, "agorable"), "hello"] };
        const settings = path.join(run, "settings.json"), mcp = path.join(run, "mcp.json"), told = path.join(run, "instructions.md");
        writeJson(settings, {
            // (it waits for an answer before it shows a line of what it writes: nobody else needs to be told about those)
            hooks: { SessionStart: [{ hooks: [{ type: "command", ...hello }] }], ...Object.fromEntries([...HOOKS, ...(chat ? ["MessageDisplay"] : [])].map((e) => [e, web(e)])) },
            crossSessionInbound: "accept",
            // (what it remembers is in its own folder, whatever it runs on. One that came with a way of its own keeps it)
            ...(ownMemory ? {} : { autoMemoryEnabled: false }),
            permissions: { allow: ["mcp__agorable", `Read(${rule(own)})`, `Edit(${rule(own)})`, ...reads.map((d) => `Read(${rule(d)})`)], deny: [...guarded.map((f) => `Edit(${place(f)})`), ...hidden.map((f) => `Read(${place(f)})`)] },
        });
        // (a chat seldom needs those tools: it looks for them when it does)
        writeJson(mcp, { mcpServers: { agorable: { type: "http", url: `${url}/mcp`, headers: { Authorization: "Bearer ${AGORABLE_KEY}" }, ...(chat ? {} : { alwaysLoad: true }) } } });
        write(told, instructions);
        const args = [
            ...(name ? ["--name", name] : []), "--permission-mode", MODES[permissions] ?? MODES.auto, "--settings", settings, "--mcp-config", mcp, "--append-system-prompt-file", told,
            // (it asks its questions in its own words, where the user is)
            "--disallowedTools", "AskUserQuestion,EnterPlanMode,ExitPlanMode",
            ...(resume ? ["--resume", resume] : []),
            ...(model === "default" ? [] : ["--model", model]),
            ...options, ...(process.env.AGORABLE_CLAUDE_ARGS?.split(" ").filter(Boolean) ?? []),
        ];
        const env = withEnv(cleanEnv(), more), PATH = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
        env[PATH] = `${bin}${path.delimiter}${env[PATH] ?? ""}`;
        return { ...runWith(program, args), cwd, env: { ...env, AGORABLE_URL: url, AGORABLE_KEY: key, AGORABLE_NODE: process.execPath } };
    },

    // Its box is always the last thing on its screen, but for these. (What's in the conversation above a box may look the same.)
    setup(screen) {
        const lines = screen.split("\n"), at = lines.findLastIndex((l) => /let's get started\.|choose the text style|select login method|browser didn't open|paste code here|login successful|security notes:/i.test(l));
        return at >= 0 && !lines.slice(at + 1).some((l) => l.startsWith("❯"));
    },
    out: (screen) => /not logged in/i.test(screen.split("\n").filter((l) => l.trim()).slice(-4).join("\n")),
    signIn: "/login",
    refuses(options) {
        for (const o of options) {
            const name = o.split("=")[0]!;
            if (/^(--permission-mode|--(allow-)?dangerously-skip-permissions)$/.test(name)) return `${name} is on its card already, under “Permissions”.`;
            if (OURS.has(name)) return `Agorable uses ${name} itself, to talk with Claude Code.`;
        }
        return null;
    },

    reads: ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"],
    once({ cwd, model, permissions, options, env, plain }) {
        if (!program) throw new Error("Claude Code isn't on this computer.");
        // (with nothing but what it's asked: no server, no memory)
        const args = ["--print", "--output-format", "json", "--permission-mode", MODES[permissions] ?? MODES.auto, "--strict-mcp-config", "--settings", JSON.stringify({ autoMemoryEnabled: false }), ...(plain ? ["--tools", ""] : []), ...(model === "default" ? [] : ["--model", model]), ...options, ...(process.env.AGORABLE_CLAUDE_ARGS?.split(" ").filter(Boolean) ?? [])];
        return {
            ...runWith(program, args), cwd, env: withEnv(cleanEnv(), env),
            read(out) {
                try { const r = JSON.parse(out.trim().split("\n").at(-1)!) as Record<string, unknown>; return r.is_error ? { wrong: str(r.result) || str(r.subtype) || "Something went wrong." } : { text: str(r.result) }; } catch { return { wrong: short(out.trim(), 400) || "It ended without an answer." }; }
            },
        };
    },

    report(event, body): Report {
        const tool = str(body.tool_name), input = (body.tool_input ?? {}) as Record<string, unknown>;
        switch (event) {
            case "SessionStart": return { is: "ready", push: body.inbox && body.token ? push(str(body.inbox), str(body.token)) : null };
            case "UserPromptSubmit": return { is: "read", text: str(body.prompt) };
            // (what a helper of its own does isn't its own doing)
            case "PreToolUse": return { is: "tool", id: str(body.tool_use_id), what: body.agent_id ? null : doing(tool, input) };
            case "PostToolUse": case "PostToolUseFailure": return { is: "tool-over", id: str(body.tool_use_id) };
            case "PermissionRequest": {
                const rules = (Array.isArray(body.permission_suggestions) ? body.permission_suggestions : []) as unknown[];
                return {
                    is: "asks", ...asking(tool, input), always: rules.length > 0,
                    reply: (yes) => ({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision: yes === "no" ? { behavior: "deny", message: "The user said no." } : { behavior: "allow", ...(yes === "always" ? { updatedPermissions: rules.slice(0, 1) } : {}) } } }),
                };
            }
            // (its auto mode doesn't ask: it says no to what looks risky, and the user should know)
            case "PermissionDenied": return { is: "blocked", id: str(body.tool_use_id), ...asking(tool, input), why: str(body.reason) };
            // (a helper of its own may write too, and that's for its own eyes)
            case "MessageDisplay": return body.agent_id ? { is: "nothing" } : { is: "writes", id: str(body.message_id), text: str(body.delta) };
            case "Stop": return { is: "done", last: str(body.last_assistant_message) };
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
        return { what, options: m.options, at: m.at, detail: what === "trust" ? m.text.split("\n").find((l) => /^([A-Za-z]:[\\/]|[~/]|\\\\)/.test(l)) ?? "" : m.text };
    },
    session: (body) => (body.agent_id ? null : str(body.session_id) || null),
    permissions(body) {
        const mode = body.permission_mode === "manual" ? "default" : body.permission_mode;
        return body.agent_id ? null : (Object.keys(MODES) as Permissions[]).find((p) => MODES[p] === mode) ?? null;
    },
    // (before it has one, a terminal is called after the program in it)
    title: (t) => (/^claude( code)?$|^([a-z]:)?[\\/]/i.test(t) ? null : short(t, 60) || null),
    // (its box is what comes after the last of its signs. A long text isn't written out in there)
    holds(screen, text) {
        const lines = screen.split("\n"), at = lines.findLastIndex((l) => /^\s*[│┃|]?\s*❯/.test(l)), box = at < 0 ? "" : lines.slice(at).join(" ").replace("❯", " ").replace(/\s+/g, " "), begin = text.replace(/\s+/g, " ").trim().slice(0, 30);
        return !!begin && (box.includes(begin) || /\[Pasted text/i.test(box));
    },
    busy: (screen) => /esc to interrupt/i.test(screen),
    hurries: (screen) => /automatically\s+(block|deny)/i.test(screen),
    keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x1b" },
};
