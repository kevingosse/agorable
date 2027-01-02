// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Antigravity CLI. The user's own, as it is, signed in by themselves: Agorable only starts it, in a terminal, as they would.
// (Google doesn't want its plans to be used from anywhere else than Antigravity. So nothing here ever talks to Google.)
//
// Everything of Agorable's is in a folder that's added to its workspace, so that nothing is written where the assistant works,
// nor in the user's settings. Its hooks tell most of what it does. They don't tell that it's there, what it asks about, that it
// was stopped, nor what it wrote: that's on its screen, or in the transcript that it keeps.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { inOrder, isEffort, modelIn } from "../shared/runs.ts";
import type { Model, Permissions } from "../shared/types.ts";
import type { Harness, Past, Place, Report } from "./harness.ts";
import { read, write, writeJson } from "./files.ts";
import { linesOf, Story } from "./handover.ts";
import { TOOLS } from "./tools.ts";
import { A_DAY, all, around, asking, besides, cleanEnv, doing, folderIn, hookCommand, locate, mayIt, menu, obj, printed, settingsIn, setupIn, short, signsIn, str, there, versionOf, withEnv } from "./running.ts";
import type { Act } from "./running.ts";

const NAME = "Antigravity CLI";
let program: string | null = null;

/** Where it has its settings. It's only told that with an option, that isn't in its help: so this variable is one of Agorable's, and becomes
 *  that option wherever it's started. It comes first: what's after it may be a command of its own. */
const DIR = "AGORABLE_GEMINI_DIR", WELCOMED = "antigravity-cli/cache/onboarding.json", usual = (): string => path.join(os.homedir(), ".gemini");
const inside = (env: Record<string, string>): string[] => (env[DIR] ? [`--gemini_dir=${env[DIR]}`] : []);

const MODES: Record<Permissions, string[]> = { auto: ["--mode", "auto"], edits: ["--mode", "accept-edits"], ask: [], never: ["--dangerously-skip-permissions"] };

/** What the user has set for themselves. What's given for one session takes the place of that, so theirs has to be in it too. */
type Rules = Record<"allow" | "ask" | "deny", string[]>;
const settingsOf = (env: Record<string, string>): string => path.join(env[DIR] || usual(), "antigravity-cli", "settings.json");
function theirs(env: Record<string, string>): { workspaces: string[]; rules: Rules; model: string } {
    const s = settingsIn(settingsOf(env)) as { trustedWorkspaces?: string[]; permissions?: Partial<Rules>; model?: string }, list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
    return { workspaces: list(s.trustedWorkspaces), rules: { allow: list(s.permissions?.allow), ask: list(s.permissions?.ask), deny: list(s.permissions?.deny) }, model: str(s.model) };
}

/** It only reads the beginning of a long file of instructions, so those go in more than one. */
const LONGEST = 23_000;
function pieces(text: string): string[] {
    const all: string[] = [""];
    for (const line of text.split("\n")) {
        if (Buffer.byteLength(`${all.at(-1)}${line}\n`) > LONGEST && all.at(-1)) all.push("");
        all[all.length - 1] += `${line}\n`;
    }
    return all;
}

/** What it gives its tools, and that's either said already or changes nothing for anybody. */
const SAID = ["CommandLine", "BypassSandbox", "toolSummary", "toolAction", "WaitMsBeforeAsync", "NotificationTimeoutSeconds", "IsDaemon", "Path", "TargetFile", "AbsolutePath", "DirectoryPath", "StartLine", "EndLine", "ByteOffset", "Content", "CodeContent", "Overwrite", "Append", "EmptyFile",
    "ArtifactMetadata", "Target", "TargetContent", "Replacement", "ReplacementContent", "Query", "Pattern", "SearchPath", "SearchDirectory", "IsRegex", "CaseInsensitive", "MatchPerLine", "MaxDepth", "query", "Url", "url", "TaskName", "Subagents"];
/** What it does with a tool, in Agorable's words. (Its hooks and its own lists don't always call them the same) */
function act(tool: string, a: Record<string, unknown>): Act {
    const file = str(a.Path) || str(a.TargetFile) || str(a.AbsolutePath) || str(a.DirectoryPath), also = besides(a, SAID);
    if (tool === "call_mcp_tool") return str(a.ServerName) === "agorable" ? { does: "nothing" } : { does: "use", tool: `${str(a.ServerName)}: ${str(a.ToolName)}`.replaceAll("_", " "), input: a.Arguments };
    if (/^mcp_agorable_/.test(tool)) return { does: "nothing" };
    switch (tool) {
        case "run_command": return { does: "run", command: str(a.CommandLine), about: str(a.toolSummary), free: a.BypassSandbox === true, also };
        case "read_file": case "view_file": case "list_dir": return { does: "read", file, also };
        case "write_file": case "write_to_file": return { does: "write", file, whole: !a.Append, after: str(a.Content) || str(a.CodeContent), also };
        case "edit_file": case "replace_file_content": case "multi_replace_file_content": case "sed_file": case "notebook_edit": return { does: "write", file, before: str(a.Target) || str(a.TargetContent), after: str(a.Replacement) || str(a.ReplacementContent), also };
        case "grep_search": case "find_by_name": return { does: "find", what: str(a.Query) || str(a.Pattern), where: str(a.SearchPath) || str(a.SearchDirectory), also };
        case "search_web": return { does: "search", what: str(a.query) || str(a.Query), also };
        case "read_url_content": case "open_browser_url": case "read_browser_page": return { does: "page", url: str(a.Url) || str(a.url), also };
        case "invoke_subagent": case "browser_subagent": {
            const all = Array.isArray(a.Subagents) ? a.Subagents as Record<string, unknown>[] : [];
            return { does: "help", about: all.map((s) => str(s.Role) || str(s.TypeName)).filter(Boolean).join(", ") || str(a.TaskName) || str(a.toolSummary), told: all.map((s) => [str(s.Prompt), besides(s, ["Prompt", "Role"])].filter(Boolean).join("\n")).join("\n\n"), also };
        }
        case "wait": case "wait_5_seconds": case "command_status": case "finish": case "manage_task": case "list_permissions": return { does: "nothing" };
        default: return { does: "use", tool: tool.replace(/^mcp_/, "").replaceAll("_", " "), input: a };
    }
}

/** Its box is between the last two lines that go all across, and under it there's one with hints. */
function box(screen: string): { inside: string; under: string } | null {
    const lines = screen.split("\n").map((l) => l.trimEnd()), rules = lines.flatMap((l, i) => (/^\s*─{20,}$/.test(l) ? [i] : [])), [from, to] = rules.slice(-2);
    if (from === undefined || to === undefined || !/^\s*>/.test(lines[from + 1] ?? "")) return null;
    return { inside: lines.slice(from + 1, to).join(" ").replace(/^\s*>/, ""), under: lines.slice(to + 1).join(" ").trim() };
}
const lastLine = (screen: string): string => screen.split("\n").findLast((l) => l.trim()) ?? "";

/** What cuts Agorable off from it, or makes it something else than a conversation in a terminal. */
const OURS = new Set(["--gemini_dir", "--app_data_dir", "--settings", "--conversation", "--continue", "-c", "--print", "-p", "--prompt", "--prompt-interactive", "-i", "--output-format", "--input-format", "--json-schema", "--print-timeout", "--hub", "--hub-port", "--server", "--no-server", "--remote-agent", "--version", "--help", "-h"]);

/** At the end of a model's name: how hard that one thinks. */
const STRENGTH = /-(none|minimal|low|medium|high|xhigh|max)$/;
const asked = (model: string, effort: string | null = null): string[] => [...(model === "default" ? [] : ["--model", effort ? model.replace(STRENGTH, `-${effort}`) : model]), ...(model === "default" && effort ? ["--effort", effort] : [])];

const asSaid = (text: string): string => /<USER_REQUEST>\n?([\s\S]*?)\n?<\/USER_REQUEST>/.exec(text)?.[1] ?? text;
/** What happened in one of its conversations, since it was summed up the last time. */
async function past(talk: string, { env }: Place): Promise<Past[] | null> {
    const file = path.join(path.dirname(settingsOf(env)), "brain", talk, ".system_generated", "logs", "transcript_full.jsonl"), story = new Story();
    if (!fs.existsSync(file)) return null;
    // (what a tool gave back comes after all that it does at once, in the same order)
    let open: string[] = [], n = 0;
    for (const d of await linesOf(file, { from: `"type":"CHECKPOINT"`, is: (d) => d.type === "CHECKPOINT" })) {
        const text = str(d.content);
        switch (d.type) {
            case "CHECKPOINT": story.sums(text.replace(/^# Resuming from a compaction\n[\s\S]*?progress summary below:\s*/, "")); break;
            case "USER_INPUT": open = []; story.says(d.source === "USER_EXPLICIT" ? "user" : "other", asSaid(text)); break;
            case "SYSTEM_MESSAGE": story.says("other", /<SYSTEM_MESSAGE>\n?([\s\S]*?)\n?<\/SYSTEM_MESSAGE>/.exec(text)?.[1] ?? text); break;
            case "PLANNER_RESPONSE":
                story.says("it", text);
                open = all(d.tool_calls).map((c) => {
                    const id = String(n++), its = Object.fromEntries(Object.entries(obj(c.args)).filter(([k]) => k !== "toolSummary" && k !== "toolAction").map(([k, v]) => [k, unquoted(v)]));
                    if (c.name === "call_mcp_tool") story.did(id, `${str(its.ServerName)}: ${str(its.ToolName)}`, its.Arguments); else story.did(id, str(c.name), its);
                    return id;
                });
                break;
            case "GENERIC": story.gave(open.shift() ?? "", text.replace(/^(?:(?:Created|Completed) At: .*(?:\n|$))+/, "")); break;
        }
    }
    return story.all;
}
/** (A text that it gives a tool is written down as it would be in a program: with quotes, and signs in front of some) */
function unquoted(v: unknown): unknown { try { return typeof v === "string" ? JSON.parse(v) as unknown : v; } catch { return v; } }

export const antigravity: Harness = {
    info: { id: "antigravity", name: "Google AI", program: NAME, plan: "Your Google AI plan", site: "https://antigravity.google/docs/install?tab=cli", config: DIR, models: [], usual: null },
    // (whoever has been welcomed there already isn't once more)
    inside: { secret: ["antigravity-cli/antigravity-oauth-token", "antigravity-cli/antigravity-oauth-token-unified"], rules: ["config", "antigravity-cli/settings.json"], begins: (): Record<string, string> => { const text = read(path.join(usual(), WELCOMED)); return text ? { [WELCOMED]: text } : {}; }, usual: ".gemini", servers: ["config/mcp_config.json"] },

    async find(own) {
        program = locate("agy", "AGORABLE_ANTIGRAVITY", process.platform === "win32" ? [path.join(process.env.LOCALAPPDATA ?? os.homedir(), "agy", "bin")] : [], own);
        if (!program) return null;
        // (an older one doesn't have that option, and says so)
        const { ok, out, code } = await printed(program, [...inside({ [DIR]: path.join(os.tmpdir(), "agorable-gemini"), ...own?.env }), "--version"], own ?? {});
        if (ok || code) this.info.config = ok ? DIR : null;
        return ok ? /\d[\d.]*/.exec(out)?.[0] ?? "" : versionOf(program, own?.env);
    },
    // (how hard one thinks is a part of its name there: "Neon (High)" is neon-high)
    async has({ cwd, env }) {
        const [{ out }, { code }] = program ? await Promise.all([printed(program, [...inside(env), "models"], { ms: 30_000, cwd, env }), printed(program, [...inside(env), "login", "--status"], { cwd, env })]) : [{ out: "" }, { code: null }], kinds = new Map<string, { id: string; name: string; effort: string | null }[]>();
        for (const l of out.split("\n")) {
            const [id, name] = l.trim().split("\t"), effort = id && STRENGTH.exec(id)?.[1];
            if (!id || !name) continue;
            const its = effort && isEffort(effort) && name.toLowerCase().endsWith(` (${effort})`) ? { id, name: name.slice(0, -effort.length - 3), effort } : { id, name, effort: null };
            kinds.set(its.effort ? its.name : id, [...(kinds.get(its.effort ? its.name : id) ?? []), its]);
        }
        // (it says itself which one it is by what's shown for it. When nobody has chosen, that's the first one)
        const all = [...kinds.values()].flat(), chosen = theirs(env).model, usual = all.find((m) => m.id === chosen || (m.effort ? `${m.name} (${m.effort})` : m.name).toLowerCase() === chosen.toLowerCase()) ?? (chosen ? null : all[0]);
        const models = [...kinds.values()].map((those): Model => {
            const first = those.find((m) => m === usual) ?? (those[0]!.effort === "low" ? those.find((m) => m.effort === "medium") : null) ?? those[0]!;
            return { id: first.id, name: first.name, ...(first.effort ? { efforts: inOrder(those.map((m) => m.effort!)), effort: first.effort, also: Object.fromEntries(those.filter((m) => m !== first).map((m) => [m.id, m.effort])) } : {}) };
        });
        return { models, usual: usual ? { model: usual.id, effort: usual.effort } : null, signed: code === 0 ? true : code === 1 ? false : null };
    },
    ways: async (at) => ({ all: [signsIn(there(program, NAME), [...inside(at.env), "login"], at)] }),
    settles: ({ env }) => [settingsOf(env)],
    past,
    // (it cuts off the rest, and says so to nobody but its model)
    takes: { most: 185_000, parts: true },
    runs: (body) => { const model = str(body.modelName); return model ? { model, effort: STRENGTH.exec(model)?.[1] ?? null } : null; },

    launch({ model, effort, chat, permissions, options, env, reads, guarded, hidden, own, cwd, trusted, run, bin, resume, instructions, url, key, servers, there: ofFolder }) {
        const file = there(program, NAME), settings = path.join(run, "settings.json"), its = path.join(run, ".agents"), { workspaces, rules } = theirs(env), mine = cwd === own;
        const [first, ...more] = pieces(`${instructions}
The "agorable" command isn't for you, only the tools of its server: from the sandbox that your commands run in, it can't reach Agorable. And the folder ${run} is only there for your settings. There's nothing for you to do in it.
`);
        write(path.join(run, "AGENTS.md"), first!);
        more.forEach((text, i) => write(path.join(its, "rules", `more-${i + 1}.md`), `---\ntrigger: always_on\ndescription: What goes on from AGENTS.md\n---\n\n${text}`));
        // (it would only tell its model what they're called, and not even that in its first turn. A chat seldom needs any)
        const tools = Object.fromEntries(chat ? [] : TOOLS.map((t) => [t.name, { eager: true }]));
        const others = Object.fromEntries([...ofFolder(), ...servers].map((s) => [s.name, "url" in s ? { serverUrl: s.url, headers: s.headers ?? { Authorization: `Bearer ${key}` } } : { command: s.file, args: s.args, env: s.env }]));
        writeJson(path.join(its, "mcp_config.json"), { mcpServers: { ...others, agorable: { serverUrl: `${url}/mcp`, headers: { Authorization: `Bearer ${key}` }, tools } } });
        const c = (event: string) => ({ type: "command", command: hookCommand(bin, event), timeout: A_DAY }), all = (event: string) => [{ matcher: "*", hooks: [c(event)] }];
        writeJson(path.join(its, "hooks.json"), { agorable: { PreInvocation: [c("PreInvocation")], Stop: [c("Stop")], PreToolUse: all("PreToolUse"), PostToolUse: all("PostToolUse") } });
        writeJson(settings, {
            trustedWorkspaces: [...workspaces, run, ...(trusted ? [cwd] : [])],
            queuedMessages: "send-immediately", showTips: false, showFeedbackSurvey: false, notifications: false,
            agentMode: { auto: "auto", edits: "accept-edits", ask: "", never: "" }[permissions], toolPermission: "request-review",
            permissions: {
                allow: [...rules.allow, "mcp(agorable/*)", `read_file(${own})`, `write_file(${own})`, ...reads.map((d) => `read_file(${d})`)],
                // (it wouldn't ask about files in its workspace)
                ask: [...rules.ask, ...(permissions === "never" ? [] : permissions === "ask" && !mine ? [cwd, ...setupIn(own)] : setupIn(own, cwd)).map((f) => `write_file(${f})`)],
                deny: [...rules.deny, ...guarded.map((f) => `write_file(${f})`), ...hidden.map((f) => `read_file(${f})`)],
            },
        });
        const args = [...inside(env), "--no-server", "--settings", settings, "--add-dir", run, ...MODES[permissions], ...asked(model, effort), ...(resume ? ["--conversation", resume] : []), ...options];
        return { file, args, cwd, env: around(env, { bin, url, key }) };
    },

    // (the first time it welcomes the user, and it signs in when it starts if nobody has yet)
    setup: (screen) => !box(screen) && /welcome to antigravity cli!|sign-in method|continue with google|paste the authorization code|waiting for authentication|authentication required/i.test(screen),
    out: () => false,
    signIn: null,
    refuses(options) {
        for (const o of options) {
            const name = o.split("=")[0]!;
            if (/^--(model|effort)$/.test(name)) return `${name} is on its card already, under “Model”.`;
            if (/^(--mode|--dangerously-skip-permissions)$/.test(name)) return `${name} is on its card already, under “Permissions”.`;
            if (OURS.has(name)) return `Agorable uses ${name} itself, to talk with ${NAME}.`;
        }
        return null;
    },

    reads: ["AGENTS.md", "GEMINI.md", ".agents/AGENTS.md"],
    once({ cwd, model, effort, permissions, options, env, plain }) {
        const file = there(program, NAME), { rules } = theirs(env);
        // (nobody can be asked then: what it would ask about is a no)
        const asks = permissions === "ask" ? [cwd] : permissions === "edits" ? setupIn(cwd) : [];
        const settings = plain ? { permissions: { allow: [], ask: [], deny: ["command(*)", "read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)", "download_url(*)", "mcp(*)"] } } : { agentMode: { auto: "auto", edits: "accept-edits", ask: "", never: "" }[permissions], permissions: { ...rules, ask: [...rules.ask, ...asks.map((f) => `write_file(${f})`)] } };
        // (it only takes what it's asked on its standard input in this form, and as an option it could be too long)
        const args = [...inside(env), "--input-format", "stream-json", "--output-format", "stream-json", "--settings", JSON.stringify(settings), ...(plain ? [] : MODES[permissions]), ...asked(model, effort), ...options];
        return {
            file, args, cwd, env: withEnv(cleanEnv(), env),
            gives: (words) => `${JSON.stringify({ event: "user", message: { content: words } })}\n`,
            read(out) {
                for (const line of out.trim().split("\n").reverse()) {
                    let e: { event?: string; result?: Record<string, unknown> };
                    try { e = JSON.parse(line) as typeof e; } catch { continue; }
                    if (e.event === "result") return e.result?.status === "SUCCESS" ? { text: str(e.result.response).trim() } : { wrong: short(str(e.result?.error), 400) || "Something went wrong." };
                }
                return { wrong: short(out.trim(), 400) || "It ended without an answer." };
            },
        };
    },

    report(event, body): Report {
        const call = (body.toolCall ?? {}) as { id?: string; name?: string; args?: Record<string, unknown> }, id = call.id || String(body.stepIdx ?? ""), helper = !!body.rootConversationId && body.rootConversationId !== body.conversationId;
        switch (event) {
            // (every time it asks its model for something. The first one is the beginning of a turn)
            case "PreInvocation":
                if (helper) return { is: "nothing" };
                return { ...(body.invocationNum ? { is: "goes-on" } : { is: "read", text: str(body.lastUserInput) }), give: (texts) => ({ injectSteps: texts.map((t) => ({ userMessage: t })) }) };
            case "PreToolUse": {
                // (it asks its questions in its own words, where the user is)
                if (call.name === "ask_question") return { is: "nothing", answer: { decision: "deny", reason: "Nobody sees that here. Ask it in your own words, the way you answer, and end your turn." } };
                const a = act(call.name ?? "", call.args ?? {});
                return { is: "tool", id, what: helper ? null : doing(a), ...(a.does === "nothing" ? {} : { asks: asking(a) }), ...(helper ? { by: str(body.conversationId) } : {}) };
            }
            case "PostToolUse": return { is: "tool-over", id };
            case "Stop": {
                if (helper) return { is: "nothing" };
                const why = str(body.error);
                if (/CANCEL/i.test(str(body.terminationReason))) return { is: "stopped" };
                if (body.terminationReason === "ERROR" || why) return { is: "failed", why: short(why, 240) || "Something went wrong.", out: /not signed in|sign in|log ?in|unauthenticated|invalid_grant|authenticat/i.test(why) };
                return { is: "done", last: null, ...(body.fullyIdle === false ? { behind: "open" as const } : {}) };
            }
            default: return { is: "nothing" };
        }
    },
    gives: true,
    // (a yes would add all the folders of this session to the user's own list)
    log: {
        at: (body) => (body.rootConversationId && body.rootConversationId !== body.conversationId ? null : str(body.transcriptPath) || null),
        means(line) {
            const text = str(line.content);
            if (line.type === "USER_INPUT") return [{ is: "read", text: asSaid(text) }];
            // (one line for each thing it has written, once it's all there. With a tool, it goes on after that. What it was at when it
            // was stopped says so, whether that was something to write or a tool)
            return [...(line.type === "PLANNER_RESPONSE" && (text.trim() || !Array.isArray(line.tool_calls)) ? [{ is: "writes" as const, id: `${str(line.created_at)}:${String(line.step_index)}`, text, ...(Array.isArray(line.tool_calls) && line.tool_calls.length ? { more: true } : {}) }] : []), ...(line.status === "CANCELED" ? [{ is: "stopped" as const }] : [])];
        },
    },

    gate(screen) {
        // (what the user opens there isn't a question: a page has their box above it, and a list completes what they type)
        const m = box(screen)?.inside.trim() === "" ? null : menu(screen, ">", /↑\/↓ navigate(?!.*tab complete)|enter confirm/i);
        if (!m) return null;
        return /do you trust the contents/i.test(m.text) ? { what: "trust", detail: folderIn(m.text), options: m.options, at: m.at } : mayIt(m);
    },
    session: (body) => (body.rootConversationId && body.rootConversationId !== body.conversationId ? null : str(body.conversationId) || null),
    permissions: () => null,
    title: (t) => short(/Antigravity CLI · (.+)$/.exec(t)?.[1] ?? "", 60) || null,
    holds(screen, text) {
        const inside = box(screen)?.inside.replace(/\s+/g, "") ?? "", begin = text.replace(/\s+/g, "").slice(0, 30);
        return !!begin && (inside.includes(begin) || /\[pasted/i.test(inside));
    },
    busy: (screen) => /esc to cancel/i.test(lastLine(screen)),
    hurries: () => false,
    // Its model only has the tools of the servers that are connected when it gets something, and it connects them no sooner than
    // for its first message: so in its first turn it would have none. Its own page about them does that before.
    async prepare({ look, write, wait }) {
        write("/mcp");
        for (let left = 20; left && !/^\s*> \/mcp +Manage/m.test(await look()); left--) await wait(100);
        write("\r");
        for (let left = 40; left && !/^\s*(> )?\s*[✓✗✘×!] +agorable\b/m.test(await look()); left--) await wait(200);
        write("\x1b");
        for (let left = 20; left && !this.rests!(await look()); left--) await wait(100);
        // (whatever happened, nothing of that is to stay in its box)
        if (/^\s*\/mcp/.test(box(await look())?.inside ?? "")) write("\x7f".repeat(4));
        return null;
    },
    // (while a message waits to be read, what's under its box is about that)
    rests: (screen) => /^\? for shortcuts/.test(box(screen)?.under ?? ""),
    keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x1b" },
};
