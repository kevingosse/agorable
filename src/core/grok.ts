// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Grok Build. The user's own, as it is, signed in by themselves: Agorable only starts it, in a terminal, as they would.
//
// All that's Agorable's is in one file, a definition of an agent that's only used by the session it's given to: its hooks, its
// server, and what it's told about itself. So nothing is written where the assistant works, nor in the user's settings. Its hooks
// tell what it does and how its turns end, what it writes is in the log that it keeps of each session, and what it asks is only on
// its screen.
//
// Two of its options aren't what they seem. With --model, that's the user's own usual model from then on. And with
// --permission-mode default, its own judge still decides when that's what the user has set for Claude Code, whose settings it
// reads too: nothing on its screen says so, and typing its command for that would change the user's settings. So the model is
// said another way, and the hook that comes before it does anything makes it ask (see asksFirst).

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { inOrder } from "../shared/runs.ts";
import type { Model, Permissions } from "../shared/types.ts";
import type { Gate, Harness, Mute, Report } from "./harness.ts";
import { read, write } from "./files.ts";
import { A_DAY, around, asking, behind, besides, cleanEnv, doing, folderIn, freeIn, freeOf, isFree, locate, MANAGED, mayHold, mayIt, printed, really, repository, settingsIn, setupIn, short, signsIn, str, strays, there, withEnv } from "./running.ts";
import type { Act } from "./running.ts";

const NAME = "Grok Build";
let program: string | null = null;

type Json = Record<string, unknown>;

const EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionDenied", "Stop", "StopFailure", "StopCancelled"];
/** (It has one that accepts changes too, and does nothing of the kind in its terminal) */
const MODES: Record<Permissions, string> = { auto: "auto", edits: "default", ask: "default", never: "bypassPermissions" };

const homeOf = (env: NodeJS.ProcessEnv): string => env.GROK_HOME || path.join(os.homedir(), ".grok");
/** A folder's name in the way it writes them. */
const plainly = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "workspace";
/** Where it keeps a session: with its name, in a folder for each one that it has worked in. */
function kept(home: string, id: string): string | null {
    const all = path.join(home, "sessions");
    try { return fs.readdirSync(all).map((d) => path.join(all, d, id)).find((d) => fs.existsSync(path.join(d, "summary.json"))) ?? null; } catch { return null; }
}
/** A session opens in the folder it began in, wherever it's started. So one that works somewhere else now takes it along: it has to
 *  be kept with those of that folder then, under the name that they'd have there. */
function along(home: string, was: string, cwd: string): string {
    const name = encodeURIComponent(cwd).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`), long = name.length > 255;
    const those = path.join(home, "sessions", long ? `${plainly(path.basename(cwd))}-${blake3(cwd).slice(0, 16)}` : name), to = path.join(those, path.basename(was));
    if (path.relative(to, was) === "") return was;
    fs.mkdirSync(those, { recursive: true });
    if (long) write(path.join(those, ".cwd"), cwd);
    try { fs.renameSync(was, to); } catch { throw new Error(`${NAME} still has the last conversation open, in another folder. Write again once that's closed.`); }
    return to;
}
/** A rule about a file, or about all that's in a folder. Some letters mean something else there: a "?" is any one of them. */
const rule = (kind: "Read" | "Edit", file: string, all = false): string => `${kind}(${file.replaceAll("\\", "/").replace(/[()[\]{}!*?]/g, "?")}${all ? "/**" : ""})`;
/** All the names of these folders. It works in the place that a link leads to, and what's allowed is only allowed by the name that the
 *  rule has. (What's denied is, by any name) */
const names = (dirs: string[]): string[] => [...new Set(dirs.flatMap((d) => [d, really(d) || d]))];
const mayWrite = (dirs: string[]): string[] => names(dirs).flatMap((d) => ["--allow", rule("Edit", d, true)]);
const mayNot = (kind: "Read" | "Edit", files: string[]): string[] => files.flatMap((f) => ["--deny", rule(kind, f), ...(mayHold(f) ? ["--deny", rule(kind, f, true)] : [])]);

// ---------- what it does ----------

/** What it gives its tools, and that's either said already or changes nothing for anybody. */
const SAID = ["command", "description", "block_until_ms", "timeout_ms", "target_file", "target_directory", "offset", "limit", "pages", "format", "file_path", "old_string", "new_string", "content", "pattern", "path", "glob", "type", "-A", "-B", "-C", "-i", "head_limit", "multiline", "query", "url", "prompt", "subagent_type"];
/** What only concerns itself. */
const QUIET = /^(agorable__.*|search_tool|todo_write|(kill|get|wait)_(command|commands)_or_subagents?(_output)?|(get|wait|kill)_tasks?(_output)?|scheduler_(list|delete)|(enter|exit)_plan_mode)$/;
/** What it does with a tool, in Agorable's words. */
function act(tool: string, given: Json): Act {
    // (what the tool of a server gets is one step further in)
    const a = given.tool_name === tool && given.tool_input && typeof given.tool_input === "object" ? given.tool_input as Json : given, file = str(a.file_path), also = besides(a, SAID);
    if (QUIET.test(tool)) return { does: "nothing" };
    switch (tool) {
        case "run_terminal_command": case "run_terminal_cmd": case "monitor": return { does: "run", command: str(a.command), about: str(a.description), also };
        case "read_file": return { does: "read", file: str(a.target_file), also };
        case "list_dir": return { does: "read", file: str(a.target_directory), also };
        case "write": return { does: "write", file, whole: true, after: str(a.content), also };
        case "search_replace": return { does: "write", file, before: str(a.old_string), after: str(a.new_string), also };
        case "grep": return { does: "find", what: str(a.pattern), where: [str(a.path), str(a.glob)].filter(Boolean).join(", "), also };
        case "web_search": return { does: "search", what: str(a.query), also };
        case "web_fetch": return { does: "page", url: str(a.url), also };
        case "spawn_subagent": case "task": return { does: "help", about: str(a.description), told: str(a.prompt), also };
        default: return { does: "use", tool: tool.replace(/_+/g, " "), input: a };
    }
}
/** Whether it has to be made to ask before it does that. judged: its own judge would decide, and it shouldn't (see the top). free: the
 *  folders where it may write without asking. What it does without that judge, like looking at files, it still does. */
function asksFirst(a: Act, { free, cwd, judged }: { free: string[]; cwd: string; judged: boolean }): boolean {
    if (a.does !== "write") return judged && (a.does === "run" || a.does === "page" || a.does === "help" || a.does === "use");
    const file = path.resolve(cwd, a.file);
    return judged ? !isFree(file, free) : strays(file, free);
}

const WHY: Record<string, string> = {
    rate_limit: "Your plan's limit is reached for now, or Grok has too much to do. Try again later.",
    authentication_failed: `Not signed in to ${NAME}.`,
    max_output_tokens: "Its answer was too long, and was cut.",
};

// ---------- its screen ----------

/** Its box is the last thing there, and under it there's a line with hints, once something was said. */
function box(screen: string): { inside: string; under: string } | null {
    const all = screen.split("\n").map((l) => l.trim()), to = all.findLastIndex((l) => /^└─.*─┘$/.test(l)), from = all.slice(0, Math.max(0, to)).findLastIndex((l) => /^┌─+┐$/.test(l));
    if (from < 0 || !/^│ >/.test(all[from + 1] ?? "")) return null;
    return { inside: all.slice(from + 1, to).map((l) => l.replace(/^│/, "").replace(/│$/, "").trim()).join(" ").replace(/^>/, "").trim(), under: all.slice(to + 1).filter(Boolean).join(" ") };
}
/** A question of its own. Its options are what's between the last two empty lines, and above them is what it's about, whatever that
 *  looks like. The number in front of an option isn't its place: one has none, and some are left out. */
function asks(screen: string): Gate | null {
    const all = screen.split("\n").map((l) => l.trimEnd().replace(/^\s*│ {0,2}/, "")), foot = all.findLastIndex((l) => l.trim());
    if (!/:select\b.*Ctrl\+c:cancel/.test(all[foot] ?? "")) return null;
    const last = all.slice(0, foot).findLastIndex((l) => l.trim()), above = all.slice(0, Math.max(0, last)).findLastIndex((l) => !l.trim()), first = Math.max(0, all.slice(0, Math.max(0, above)).findLastIndex((l) => /^>\s/.test(l)));
    const options: string[] = [], about = all.slice(first, Math.max(first, above));
    let at = -1;
    for (const l of all.slice(above + 1, last + 1)) {
        const [, on, words] = /^\s*(?:\d+ )?\s*\(([○•])\) (.+)$/.exec(l) ?? [];
        if (words) { if (on === "•") at = options.length; options.push(words.trim()); } else if (options.length) options.push(`${options.pop()!} ${l.trim()}`);
    }
    if (at < 0) return null;
    // (what else can be done there, and who made it ask, isn't what it asks about)
    const more = /^(← |hook '.*' asks: |Permission mode: )/, g = mayIt({ text: about.filter((l) => !more.test(l)).map((l) => l.replace(/^>\s+/, "").replace(/^│ ?/, "")).join("\n").trim(), options, at });
    // (a hook would make it ask again the next time, whatever was said about this session)
    return g.means && about.some((l) => /^hook '/.test(l)) ? { ...g, means: { ...g.means, always: -1 } } : g;
}

/** What cuts Agorable off from it, or makes it something else than a conversation in a terminal. */
const OURS = new Set(["-p", "--single", "--prompt-json", "--prompt-file", "-r", "--resume", "-c", "--continue", "-s", "--session-id", "--fork", "--fork-session", "--agent", "--agents", "--cwd", "-w", "--worktree", "--worktree-ref", "--restore-code", "--output-format", "--json-schema", "--include-partial-messages", "--system-prompt", "--system-prompt-file", "--system-prompt-override",
    "--append-system-prompt", "--max-turns", "--minimal", "--leader", "--leader-socket", "--memory-flush", "--oauth", "-v", "--version", "-h", "--help"]);

/** What it's told about itself is between these, so that it can be told something else the next time. */
const [FROM, TO] = ["<agorable>", "</agorable>"];

export const grok: Harness = {
    info: { id: "grok", name: "Grok", program: NAME, plan: "Your Grok plan", site: "https://docs.x.ai/build/overview", config: "GROK_HOME", models: [], usual: null },

    async find(own) {
        program = locate("grok", "AGORABLE_GROK", [path.join(os.homedir(), ".grok", "bin")], own);
        if (!program) return null;
        // (there are others with that name)
        const { ok, out } = await printed(program, ["--version"], own ?? {});
        return ok ? /^grok (\d[\w.-]*) \(/m.exec(out)?.[1] ?? null : null;
    },
    async has({ env }) {
        const { out } = program ? await printed(program, ["models"], { ms: 30_000, env }) : { out: "" }, home = homeOf({ ...process.env, ...env });
        const known = (settingsIn(path.join(home, "models_cache.json")).models ?? {}) as Record<string, { info?: { name?: string; reasoning_effort?: string | null; reasoning_efforts?: { value?: string }[] } }>;
        const level = settingOf(read(path.join(home, "config.toml")) ?? "", "models", "default_reasoning_effort"), usual = /^default model: ([\w.:/-]+)/im.exec(out)?.[1];
        const models = [...out.matchAll(/^\s+[*-] ([\w.:/-]+)/gm)].map(([, id]): Model => {
            const is = known[id!]?.info, efforts = inOrder((is?.reasoning_efforts ?? []).map((e) => str(e.value)).filter(Boolean)), effort = level && id === usual && efforts.includes(level) ? level : is?.reasoning_effort;
            return { id: id!, name: is?.name || id!, ...(efforts.length ? { efforts, ...(effort ? { effort } : {}) } : {}) };
        });
        return { models, usual: usual ? { model: usual, effort: models.find((m) => m.id === usual)?.effort ?? null } : null, signed: /^you are logged in\b/im.test(out) ? true : /^you are not (authenticated|logged in)\b/im.test(out) ? false : null };
    },
    ways: async (at) => ({ all: [signsIn(there(program, NAME), ["login"], at)] }),
    settles: ({ env }) => [path.join(homeOf({ ...process.env, ...env }), "config.toml")],

    // (it has one memory for all the copies of a repository, called as that is where they come from, and one for each other folder)
    knows(folder, env) {
        const at = path.resolve(folder), whole = repository(at), url = /^\[remote "origin"\][^[]*?^\s*url\s*=\s*(\S+)/m.exec(read(path.join(whole, ".git", "config")) ?? "")?.[1] ?? "";
        const from = /^(?:\w+:\/\/)?(?:[^@/]+@)?[^/:]+(?::\d+)?[:/](.+?)(?:\.git)?\/?$/.exec(url)?.[1], of = from ?? (really(at) || at);
        const dir = path.join(homeOf({ ...process.env, ...env }), "memory-v2", "workspaces", `${plainly(path.basename(of))}-${blake3(of).slice(0, 8)}`, "topics");
        return fs.existsSync(dir) ? { dir, about: from ? whole : at } : null;
    },

    launch({ model, effort, permissions, options, env, ownMemory, guarded, hidden, own, cwd, run, bin, resume, instructions, url, key }) {
        const file = there(program, NAME), agent = path.join(run, "agorable.md"), prompt = path.join(run, "prompt.md"), all = around(env, { bin, url, key }), free = permissions === "edits" ? [own, cwd] : [own];
        const words = `${FROM}
${instructions.trim()}

You work in ${cwd}.
The tools of the "agorable" server are used with use_tool, by names such as agorable__say. What each of them takes is in what search_tool says about "agorable": look for that once, before the first one.
${TO}`;
        // (its hooks can't have a header, but the key is filled in there. It isn't for a server: so it's in this file, which it can't read)
        const hook = (event: string): string => `${url}/hook/${event}?key=\${AGORABLE_KEY}${event === "PreToolUse" && permissions !== "never" ? `&${freeIn(permissions === "auto" ? [own, cwd] : free)}${permissions === "auto" ? "" : "&judge=no"}` : ""}`;
        write(agent, `---
name: agorable
description: Somebody who lives in Agorable
promptMode: extend
hooks:
${EVENTS.map((e) => `  ${e}:\n    - hooks:\n        - type: http\n          url: ${JSON.stringify(hook(e))}\n          timeout: ${A_DAY}`).join("\n")}
mcpServers:
  - agorable:
      type: http
      url: ${JSON.stringify(`${url}/mcp`)}
      headers:
        Authorization: ${JSON.stringify(`Bearer ${key}`)}
---

${words}
`);
        // A session that goes on keeps the folder and the model it had, and what it was told when it began: its name, its memory, who
        // else is there.
        const home = homeOf({ ...process.env, ...all }), at = really(cwd) || cwd, was = resume ? kept(home, resume) : null, before = was && along(home, was, at), told = before && read(path.join(before, "system_prompt.txt"));
        if (before) {
            const summary = path.join(before, "summary.json"), s = settingsIn(summary), info = s.info as Json | undefined;
            const now = { ...(model === "default" ? {} : { current_model_id: model }), ...(effort ? { reasoning_effort: effort } : {}) };
            if (info && s.current_model_id && (before !== was || Object.entries(now).some(([k, v]) => s[k] !== v))) write(summary, JSON.stringify({ ...s, info: { ...info, cwd: at }, ...now }, null, 2));
        }
        const again = !!told && told.includes(FROM) && told.includes(TO);
        if (again) write(prompt, told.slice(0, told.indexOf(FROM)) + words + told.slice(told.lastIndexOf(TO) + TO.length));
        const args = [
            "--agent", agent, "--permission-mode", MODES[permissions], ...(resume ? ["--resume", resume] : []), ...(again ? ["--system-prompt-file", prompt] : []),
            // (it asks its questions in its own words, where the user is. And its plans would be another kind of question)
            "--no-plan", "--disallowed-tools", "ask_user_question,enter_plan_mode,exit_plan_mode",
            "--allow", "MCPTool(agorable__*)", ...mayWrite(free),
            ...mayNot("Edit", guarded), ...mayNot("Read", hidden),
            ...(ownMemory ? [] : ["--no-memory"]), ...options,
        ];
        const theirs = settingsOf(all.GROK_CONFIG ?? process.env.GROK_CONFIG);
        return { file, args, cwd, env: { ...all,
            ...(model === "default" && !effort ? {} : { GROK_CONFIG: JSON.stringify({ ...theirs, models: { ...theirs.models as Json | undefined, ...(model === "default" ? {} : { default: model }), ...(effort ? { default_reasoning_effort: effort } : {}) } }) }),
            // (it can have one process for all of its windows, and there the server in that file wouldn't count)
            GROK_SHARED_DAEMON: "0" } };
    },

    // (it asks for that as soon as it starts, and opens a page in the user's browser)
    setup: (screen) => !box(screen) && /approve in your browser|finish signing in|opening your browser to sign in|waiting for approval|paste your token here|signing in (with|via|again)|sign in to grok/i.test(screen),
    out: () => false,
    signIn: "/login",
    refuses(options) {
        for (const o of options) {
            const name = o.split("=")[0]!;
            if (/^(--permission-mode|--always-approve|--yolo)$/.test(name)) return `${name} is on its card already, under “Permissions”.`;
            if (/^(-m|--model|--reasoning-effort|--effort)$/.test(name)) return `${name} is on its card already, under “Model”.`;
            if (name === "--add-dir") return `${NAME} only works in one folder, and doesn't start with ${name}. It can still read files elsewhere, and it asks before it changes them.`;
            if (OURS.has(name)) return `Agorable uses ${name} itself, to talk with ${NAME}.`;
        }
        return null;
    },
    // (Agorable's hooks are none of those that an organization has set. And where it wants nothing to go anywhere, none that go to an
    // address are started)
    mutes({ env }): Mute | null {
        const is = (file: string, setting: string, off: RegExp): Mute | null => (off.test(read(file) ?? "") ? { setting, file, managed: true } : null), everybody = path.join("/etc/grok", "requirements.toml");
        for (const file of [homeOf(env), "/etc/grok"].flatMap((d) => ["requirements.toml", "managed_config.toml"].map((f) => path.join(d, f)))) { const m = is(file, "allow_managed_hooks_only", /^\s*allow_?managed_?hooks_?only\s*=(?!\s*false\b)/im); if (m) return m; }
        return is(everybody, "cloud_services", /^\s*cloud_services\s*=\s*false\b/m) ?? (settingsIn(MANAGED).allowManagedHooksOnly === true ? { setting: "allowManagedHooksOnly", file: MANAGED, managed: true } : null);
    },

    reads: ["AGENTS.md", "AGENT.md", "CLAUDE.md"],
    once({ cwd, model, effort, permissions, options, env, plain }) {
        // (nobody can be asked then: whatever it would have to ask about is a no, whoever would decide otherwise)
        const no = (...tools: string[]): string[] => tools.flatMap((t) => ["--deny", t]);
        const may = plain ? ["--no-memory", "--tools", "todo_write", "--disallowed-tools", "search_tool,use_tool"]
            : ["--permission-mode", MODES[permissions], ...(permissions === "edits" ? [...mayWrite([cwd]), ...mayNot("Edit", setupIn(cwd)), ...no("Bash", "WebFetch", "MCPTool")] : permissions === "ask" ? no("Edit", "Bash", "WebFetch", "MCPTool") : [])];
        return {
            file: there(program, NAME), args: ["--output-format", "json", ...may, ...(model === "default" ? [] : ["--model", model]), ...(effort ? ["--reasoning-effort", effort] : []), ...options, "--single", "-"], cwd, env: withEnv(cleanEnv(), { ...env, GROK_SHARED_DAEMON: "0" }),
            read(out) {
                const said = settingsOf(out.slice(out.search(/^\{/m), out.lastIndexOf("}") + 1)), text = str(said.text).trim();
                return text && said.type !== "error" ? { text } : { wrong: short(str(said.message) || out, 400) || "It ended without an answer." };
            },
        };
    },

    report(event, body): Report {
        const id = str(body.toolUseId), helper = !!body.subagentType, tool = str(body.toolName);
        // (those that help it have a beginning and an end of their own)
        if (helper && !/ToolUse|Denied/.test(event)) return { is: "nothing" };
        switch (event) {
            case "SessionStart": return { is: "ready" };
            case "UserPromptSubmit": return { is: "read", text: str(body.prompt) };
            case "PreToolUse": {
                const a = act(tool, (body.toolInput ?? {}) as Json), first = !!body.free && asksFirst(a, { free: freeOf(body), cwd: str(body.cwd), judged: body.judge === "no" && body.permissionMode !== "default" });
                return { is: "tool", id, what: helper ? null : doing(a), ...(a.does === "nothing" ? {} : { asks: asking(a) }), ...(first ? { answer: { hookSpecificOutput: { hookEventName: event, permissionDecision: "ask", permissionDecisionReason: "In Agorable, it asks first." } } } : {}) };
            }
            case "PostToolUse": case "PostToolUseFailure": return { is: "tool-over", id, ...(helper ? {} : { give: (texts: string[]) => ({ hookSpecificOutput: { hookEventName: event, additionalContext: texts.join("\n\n") } }) }) };
            // (it doesn't say who didn't allow that, nor why. When it's the user who has just said no, that's known)
            case "PermissionDenied": return { is: "blocked", id, ...asking(act(tool, (body.toolInput ?? {}) as Json)), why: `${NAME} didn't allow that, and doesn't say why.` };
            // (there's one more when the session ends)
            case "Stop": return /channel_closed|shutdown/.test(str(body.reason)) ? { is: "nothing" } : { is: "done", last: str(body.lastAssistantMessage), behind: behind(body.backgroundTasks, body.sessionCrons) };
            // (its turn is over after a no, and whoever said that is told so)
            case "StopCancelled": return body.reason === "permission_rejected" ? { is: "nothing" } : { is: "stopped" };
            case "StopFailure": {
                const kind = str(body.error), why = str(body.errorDetails || body.lastAssistantMessage).replace(/^(Turn failed: )?(API error \(status [^)]*\)+: )?/i, "");
                return { is: "failed", why: WHY[kind] ?? (short(why, 240) || "Something went wrong."), out: kind === "authentication_failed" };
            }
            default: return { is: "nothing" };
        }
    },
    // (in letters, and that's as much as one of them can carry)
    gives: 10_000,
    log: {
        at: (body) => (body.subagentType ? null : str(body.transcriptPath) || null),
        async on(file) { const s = settingsOf(await fs.promises.readFile(path.join(path.dirname(file), "summary.json"), "utf8")), model = str(s.current_model_id); return model ? { model, effort: str(s.reasoning_effort) || null } : null; },
        means(line) {
            const p = (line.params ?? {}) as { update?: Json; _meta?: Json }, u = p.update ?? {}, text = str((u.content as Json | undefined)?.text);
            if (u.sessionUpdate === "tool_call_update" && /^(completed|failed)$/.test(str(u.status))) return [{ is: "tool-over", id: str(u.toolCallId) }];
            // (one line for each thing it has written, once it's all there)
            return u.sessionUpdate === "agent_message_chunk" && text.trim() ? [{ is: "writes", id: str(p._meta?.eventId) || String(line.timestamp_us), text }] : [];
        },
    },

    async context(body) {
        const file = str(body.transcriptPath);
        if (body.subagentType || !file) return null;
        const s = settingsOf(await fs.promises.readFile(path.join(path.dirname(file), "signals.json"), "utf8"));
        return { used: Number(s.contextTokensUsed) || 0, size: Number(s.contextWindowTokens) || 0 };
    },
    gate(screen) {
        // (nothing there shows which one Enter would pick)
        if (!box(screen) && /do you trust the contents of this directory/i.test(screen) && /^\s*Yes, proceed\s+y\s*$/m.test(screen) && /^\s*No, quit\s+n\s*$/m.test(screen)) return { what: "trust", detail: folderIn(screen.split("\n").slice(screen.split("\n").findIndex((l) => /do you trust/i.test(l))).join("\n")), options: ["Yes, proceed", "No, quit"], at: 0, keys: ["y", "n"] };
        return asks(screen);
    },
    session: (body) => (body.subagentType ? null : str(body.sessionId) || null),
    // (what it says about that may be somebody else's setting: see the top)
    permissions: () => null,
    // (while it works, there's more in front of that)
    title: (t) => short(/^(?![-\\|/] - |! )(.+) - grok$/.exec(t)?.[1] ?? "", 60) || null,
    holds(screen, text) {
        const inside = box(screen)?.inside.replace(/\s+/g, "") ?? "", begin = text.replace(/\s+/g, "").slice(0, 30);
        return !!begin && (inside.includes(begin) || /\[pasted/i.test(inside));
    },
    busy: (screen) => /ctrl\+c:cancel/i.test(box(screen)?.under ?? ""),
    hurries: () => false,
    rests: (screen) => { const b = box(screen); return !!b && !b.inside && !!b.under && !/ctrl\+c:cancel/i.test(b.under); },
    keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x03", line: "\r" },
};

/** The name it gives a folder's things: BLAKE3, for no more than a kilobyte. (Node doesn't have that one) */
export function blake3(text: string): string {
    const bytes = Buffer.from(text), start = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], blocks = Math.max(1, Math.ceil(bytes.length / 64)), turn = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
    if (bytes.length > 1024) return "";
    let own = start;
    for (let b = 0; b < blocks; b++) {
        const block = Buffer.alloc(64), size = bytes.copy(block, 0, b * 64), v = [...own, ...start.slice(0, 4), 0, 0, size, (b ? 0 : 1) | (b === blocks - 1 ? 10 : 0)];
        let m = Array.from({ length: 16 }, (_, i) => block.readUInt32LE(i * 4));
        const mix = (a: number, b: number, c: number, d: number, x: number, y: number): void => {
            for (const [n, r, s] of [[x, 16, 12], [y, 8, 7]] as const) { v[a] = (v[a]! + v[b]! + m[n]!) | 0; v[d] = turn(v[d]! ^ v[a]!, r); v[c] = (v[c]! + v[d]!) | 0; v[b] = turn(v[b]! ^ v[c]!, s); }
        };
        for (let round = 0; round < 7; round++) {
            for (let i = 0; i < 4; i++) mix(i, 4 + i, 8 + i, 12 + i, 2 * i, 2 * i + 1);
            for (let i = 0; i < 4; i++) mix(i, 4 + ((i + 1) % 4), 8 + ((i + 2) % 4), 12 + ((i + 3) % 4), 8 + 2 * i, 9 + 2 * i);
            m = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8].map((i) => m[i]!);
        }
        own = own.map((_, i) => (v[i]! ^ v[i + 8]!) >>> 0);
    }
    return own.map((w) => Buffer.from(Uint32Array.of(w).buffer).toString("hex")).join("");
}
/** Settings in one piece, as somebody has written them, or nothing. */
/** One of its settings, as it writes them itself: on a line of its own, in its part of the file. */
function settingOf(toml: string, part: string, key: string): string | null {
    let at = "";
    for (const line of toml.split(/\r?\n/)) {
        at = /^\s*\[([^\[\]]+)\]/.exec(line)?.[1]?.trim() ?? at;
        const [, k, v] = /^\s*([\w.]+)\s*=\s*["']([^"']*)["']/.exec(line) ?? [];
        if (k && (at ? `${at}.${k}` : k) === `${part}.${key}`) return v!;
    }
    return null;
}
function settingsOf(text: string | undefined): Json {
    try { return (JSON.parse(text || "{}") ?? {}) as Json; } catch { return {}; }
}
