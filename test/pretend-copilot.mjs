// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for GitHub Copilot CLI, as Agorable speaks with it (see pretending.mjs, and the top of src/core/copilot.ts). As with the real
// one: each message has its length in front of it; its options about what it may do only count in its terminal; a message is read as soon
// as there's a moment for it, and one that it hasn't read is lost when it's stopped; it goes on after a no; it begins a turn by itself when
// something has ended in the background, or when somebody who helped it is done; one of its own commands is only that when it's asked for as
// such; a conversation in which nothing was said isn't kept. Its judge leaves everything to the user, and says why when there's "curl" in it.
//
//   !read <file>            looks at it
//   !helper <command>       somebody helps it: that one asks about the command, and it goes on once they're done
//
// PRETEND_COPILOT is JSON, and says in what it's different:
//   old       it speaks an older way
//   quiet     it doesn't ask its hooks: somebody has turned them off

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { args, besides, input, isSigned, journal, model, option, pretend, signsIn, wait } from "./pretending.mjs";

const how = JSON.parse(process.env.PRETEND_COPILOT ?? "{}"), text = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } };
if (args.includes("--version")) { console.log(`GitHub Copilot CLI ${process.env.PRETEND_IS ?? "1.0.129"}.\nRun 'copilot update' to check for updates.`); process.exit(0); }
if (args[0] === "login") await signsIn("GitHub");
if (option("--output-format") === "json") {
    const print = (type, data) => console.log(JSON.stringify({ type, data })), text = (await input()).trim(), asks = /^!ask (.*)$/m.exec(text)?.[1], { COPILOT_PROVIDER_BASE_URL: at, COPILOT_PROVIDER_API_KEY: key, COPILOT_PROVIDER_WIRE_API: wire, COPILOT_MODEL: name } = process.env;
    const said = asks ? await model({ at, key, way: wire === "responses" ? wire : "chat/completions", name, words: asks }) : null, broken = text.startsWith("!broken") || !!said?.wrong;
    journal({ task: text, args, cwd: process.cwd() });
    if (broken) print("session.error", { errorType: "query", message: said?.wrong ?? "It broke" }); else print("assistant.message", { messageId: "1", content: said?.text ?? `Done: ${text.split("\n").at(-1)}`, toolRequests: [] });
    console.log(JSON.stringify({ type: "result", exitCode: broken ? 1 : 0 }));
    process.exit(broken ? 1 : 0);
}
if (!args.includes("--headless") || !args.includes("--stdio")) { journal({ terminal: args }); process.exit(1); }
if (args.some((a) => /^--(allow|deny|available|excluded|model|add-dir|agent|yolo)/.test(a))) journal({ ignored: args });

const MODELS = [{ id: "auto", name: "Auto", policy: null }, { id: "gpt-6-luna", name: "GPT-6 Luna", policy: { state: "enabled" }, supportedReasoningEfforts: ["low", "medium", "high"], defaultReasoningEffort: "medium", capabilities: { limits: { max_prompt_tokens: 12_000, max_context_window_tokens: 16_000 } } }, { id: "not-for-you", name: "Not for you", policy: { state: "disabled" } }];
const COMMANDS = [...["compact", "context", "plan", "review", "rubber-duck"].map((name) => ({ name, kind: "builtin" })), { name: "model", aliases: ["models"], kind: "builtin" }, { name: "allow-all", aliases: ["yolo"], kind: "builtin" }, { name: "bake", kind: "skill" }];
const send = (m) => { const b = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...m })); process.stdout.write(Buffer.concat([Buffer.from(`Content-Length: ${b.length}\r\n\r\n`), b])); };
/** What it has asked: hooks, by their numbers, and about what it wants to do. */
const waits = new Map(), open = new Map();
let session = "", file = "", p = {}, its = null, numbers = 0, rules = { approved: [], denied: [] }, on = null, said = false, turn = 0;
const tell = (type, data = {}, agentId) => send({ method: "session.event", params: { sessionId: session, event: { id: randomUUID(), timestamp: new Date().toISOString(), parentId: null, type, data, ...(agentId ? { agentId } : {}) } } });
const keep = () => fs.writeFileSync(file, `${JSON.stringify({ on })}\n`);
const fits = (kind, what) => (r) => r.kind === kind && (r.argument === null || new RegExp(`^${r.argument.replace(/[\\.+^$|(){}[\]]/g, "\\$&").replaceAll("?", ".").replaceAll("**", "\0").replaceAll("*", "[^\\\\/]*").replaceAll("\0", ".*")}$`, "i").test(what));
const hook = (hookType, input) => (!p.hooks || how.quiet ? {} : new Promise((done) => { const id = numbers++; waits.set(id, done); send({ id, method: "hooks.invoke", params: { sessionId: session, hookType, input: { sessionId: session, timestamp: Date.now(), cwd: process.cwd(), ...input } } }); }));

/** What was written to it and not read yet: { id, text, shown, source }, or what has ended in the background: { text, ended }. */
const given = [], makesItAsk = new Set(), no = new Map(), agents = [];
const own = (words) => { given.push({ text: words, ended: true }); its.got(words); }, changed = () => tell("session.background_tasks_changed");
const over = (more = {}) => { tell("assistant.turn_end", { turnId: String(turn) }); tell("assistant.idle", more); if (!its.s.left.length && !agents.length) tell("session.idle", more); };

const tool = (x) => (x.ours ? { toolName: `agorable-${x.name}`, arguments: x.input, mcpServerName: "agorable", mcpToolName: x.name } : x.read ? { toolName: "view", arguments: { path: x.read } } : x.run !== undefined ? { toolName: "powershell", arguments: { command: x.run, description: "", mode: "sync", initial_wait: 30 } } : { toolName: "create", arguments: { path: x.write, file_text: x.text } });
/** Asks about that, and resolves to what was chosen: 0 is yes, 1 is always, and 2 is no. by: who helps it, when it's them. */
const ask = (x, by) => new Promise((done) => {
    const requestId = randomUUID(), name = x.run?.split(" ")[0], more = x.run === undefined ? null : { fullCommandText: x.run, intention: "Run something", canOfferSessionApproval: name === "npm" };
    const [permissionRequest, its] = more ? [{ kind: "shell", commands: [{ identifier: name, readOnly: false }], possiblePaths: [], possibleUrls: [], hasWriteFileRedirection: false, ...more }, { kind: "commands", commandIdentifiers: [name], ...more }]
        : x.read ? [{ kind: "read", path: path.resolve(x.read) }, { kind: "read", path: path.resolve(x.read) }] : [{ kind: "write", fileName: path.resolve(x.write), diff: `+${x.text}` }, { kind: "write", fileName: path.resolve(x.write), diff: `+${x.text}`, canOfferSessionApproval: true }];
    open.set(requestId, (kind) => { if (!open.delete(requestId)) return false; tell("permission.completed", { requestId, toolCallId: x.id, result: { kind: kind === "reject" ? "denied-interactively-by-user" : kind ?? "cancelled" } }, by); done(["approve-once", "approve-for-session"].indexOf(kind) < 0 ? 2 : Number(kind === "approve-for-session")); return true; });
    tell("permission.requested", { requestId, permissionRequest: { ...permissionRequest, toolCallId: x.id }, promptRequest: makesItAsk.has(x.id) ? { kind: "hook", ...tool(x), toolArgs: tool(x).arguments, toolCallId: x.id } : { ...its, toolCallId: x.id }, assistedApprovalAssessment: p.permissionMode === "assisted" ? { status: "completed", recommendation: "requireApproval", ...(x.run?.includes("curl") ? { rationale: "it goes to the internet" } : {}) } : { status: "not-run" } }, by);
});
/** Whether it has to ask about that: what, or not at all. */
const wonders = (kind, x, where) => {
    if (where && rules.denied.some(fits(kind, where))) { no.set(x.id, `${kind}(${where})`); return "no"; }
    if (!makesItAsk.has(x.id) && (p.permissionMode === "allow-all" || where && rules.approved.some(fits(kind, where)))) return false;
    return { about: x, yes: [0, 1], always: 1 };
};
/** Uses one of its tools itself, as pretend does it. */
async function uses(x, act, by) { const t = tool(x); tell("tool.execution_start", { toolCallId: x.id, ...t }, by); if (!x.ours && !by) { const { output: o } = await hook("preToolUse", { toolName: t.toolName, toolArgs: t.arguments }) ?? {}; if (o?.permissionDecision === "ask") makesItAsk.add(x.id); } return act?.(); }
const ended = (x, by) => tell("tool.execution_complete", { toolCallId: x.id, success: true, result: { content: "done" } }, by);
const refused = (x, by) => { const why = no.get(x.id); tell("tool.execution_complete", { toolCallId: x.id, success: false, error: why ? { code: "denied", message: `Permission to run this tool was denied due to the following rules: \`${why}\`` } : { code: "rejected", message: "The user rejected this tool call." } }, by); };

const make = () => pretend({
    get server() { const { url, headers } = p.mcpServers.agorable; return { url, headers }; },
    get others() { return besides(p.mcpServers); },
    chat: !/Your name is/.test(p.systemMessage.content), joins: "between",
    model() { const { providers: [q], models: [m] } = p; return { at: q.baseUrl, key: q.apiKey, way: q.wireApi === "responses" ? "responses" : "chat/completions", name: p.model === `${m.provider}/${m.id}` ? m.id : "none" }; },
    async hook(what, x = {}) {
        if (what === "tool") await uses(x);
        if (what === "tool-over") ended(x);
        if (what === "tool-refused") refused(x);
        if (what === "done") over();
        if (what === "stopped") { const rest = its.s.waiting.splice(0); given.splice(0); if (rest.length) journal({ lost: rest }); tell("abort", { reason: "user_initiated" }); over({ aborted: true }); }
        if (what === "failed") { tell("session.error", { errorType: x.why === "limit" ? "quota" : "query", message: `Failed to get response from the AI model; retried 5 times (total retry wait time: 16.01 seconds) Last error: ${x.why}` }); over(); }
        return [];
    },
    wrote({ user, text: words, half, title, denied }) {
        if (denied) { no.set(denied.id, "shell(cat)"); refused(denied); }
        if (title !== undefined) tell("session.title_changed", { title });
        if (user !== undefined) {
            const at = given.findIndex((g) => g.text === user), g = given.splice(at, 1)[0] ?? {};
            if (g.ended) tell("system.notification", { content: `<system_notification>\n${user}\n</system_notification>`, kind: { type: "shell_completed" } }); else tell("user.message", { content: g.shown ?? user, messageId: g.id, delivery: "idle", ...(g.source ? { source: g.source } : {}) });
            if (!said) { said = true; keep(); if (!p.name) tell("session.title_changed", { title: user.replaceAll("\n", " ").slice(0, 100) }); if (!p.model) tell("session.model_change", { newModel: on.model, source: "startup" }); }
            tell("assistant.turn_start", { turnId: String(++turn) });
            tell("session.usage_info", { currentTokens: 1000 + turn, tokenLimit: 200_000 });
        }
        const what = words ?? half, messageId = randomUUID();
        if (what === undefined) return;
        for (const deltaContent of what.match(/\s*\S+\s*/g) ?? []) tell("assistant.message_delta", { messageId, deltaContent });
        if (words !== undefined) tell("assistant.message", { messageId, content: words, toolRequests: [] });
    },
    questions: { run: (run, id) => wonders("shell", { id, run }), write: (write, words, id) => wonders("write", { id, write, text: words }, path.resolve(write)) },
    asks: (q) => ask(q.about),
    command(words) { if (!words.startsWith("It's done: ") || given.some((g) => g.text === words)) return false; changed(); own(words); return true; },
    orders: {
        async read(file) { const x = { id: randomUUID(), read: file }, q = await uses(x, () => wonders("read", x, path.resolve(file))), yes = q !== "no" && (!q || await ask(x) < 2); journal({ read: file, yes, asked: !!q && q !== "no" }); if (yes) ended(x); else refused(x); },
        async helper(run) {
            const id = randomUUID(), child = randomUUID(), x = { id: randomUUID(), run }, about = { description: "Count the plums", prompt: `Run ${run}`, agent_type: "general-purpose", mode: "background" };
            tell("tool.execution_start", { toolCallId: id, toolName: "task", arguments: about });
            tell("subagent.started", { toolCallId: id, agentName: "general-purpose", agentDisplayName: "General", agentDescription: "Does anything" }, child);
            agents.push({ type: "agent", id: child, description: about.description, status: "running" });
            tell("tool.execution_complete", { toolCallId: id, success: true });
            changed();
            void (async () => {
                await wait(400);
                const yes = await uses(x, () => ask(x, child), child) < 2;
                journal({ ran: run, yes, by: "helper" });
                if (yes) ended(x, child); else refused(x, child);
                tell("subagent.completed", { toolCallId: id }, child);
                agents.splice(0);
                changed();
                own("!text The plums are counted.");
            })();
        },
    },
});

async function answer({ id, method, params: q = {}, result, error }) {
    if (!method) { const done = waits.get(id); waits.delete(id); return done?.(result ?? { error }); }
    const say = (result) => send({ id, result }), no = (message) => send({ id, error: { code: -32603, message } });
    switch (method) {
        case "connect": send({ method: "account.authChanged", params: {} }); return say({ ok: true, protocolVersion: how.old ? 2 : 4, version: "1.0.129" });
        case "auth.getStatus": return say(isSigned() ? { isAuthenticated: true, authType: "user" } : { isAuthenticated: false });
        // (what it has depends on who that is)
        case "models.list": return isSigned() ? say({ models: MODELS }) : no("Not authenticated. Please authenticate first.");
        case "user.settings.get": return say({ settings: process.env.PRETEND_USUAL ? { model: { value: process.env.PRETEND_USUAL } } : {} });
        case "session.create": case "session.resume": {
            const dir = path.join(process.env.COPILOT_HOME || path.join(os.homedir(), ".copilot"), "session-state", q.sessionId ?? randomUUID()), was = text(path.join(dir, "events.jsonl"));
            if (q.sessionId && !was) return no(`Request session.resume failed with message: ${was === null ? `Failed to load session events: Session not found: ${q.sessionId}` : `Session ${q.sessionId} has no saved events to resume`}`);
            p = q; session = path.basename(dir); file = path.join(dir, "events.jsonl"); said = !!was;
            process.chdir(q.workingDirectory);
            fs.mkdirSync(dir, { recursive: true });
            if (!was) fs.writeFileSync(file, "");
            const before = was ? JSON.parse(was).on : null;
            on = q.model ? { model: q.model, effort: q.reasoningEffort } : before ?? { model: process.env.PRETEND_USUAL ?? "gpt-6-luna" };
            if (was) keep();
            const { instructions, ...shown } = { ...q, instructions: q.systemMessage?.content, systemMessage: undefined, mcpServers: Object.keys(q.mcpServers), providers: q.providers?.map(({ apiKey, ...r }) => r) };
            journal({ started: true, args: [...args, method, ...(q.sessionId ? [q.sessionId] : [])], cwd: process.cwd(), told: instructions, with: shown, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(MY_|COPILOT_|AGORABLE_|PRETEND_IS$)/.test(k))) });
            its = await make();
            say({ sessionId: session, modelState: q.model || before ? { modelId: on.model, ...(on.effort ? { reasoningEffort: on.effort } : {}) } : {}, permissionModeResult: { success: true, mode: q.permissionMode } });
            return tell(was ? "session.resume" : "session.start", { sessionId: session, selectedModel: on.model });
        }
        case "session.permissions.configure": rules = q.rules; journal({ rules }); return say({ success: true });
        case "session.model.switchTo": on = { model: q.modelId }; journal({ switched: q.modelId }); return say({ modelId: q.modelId });
        case "session.tasks.list": return say({ tasks: [...its.s.left.map((x) => ({ type: "shell", id: x.id, command: x.run, description: "", status: "running" })), ...agents, { type: "agent", id: "before", description: "Was here", status: "idle" }] });
        case "session.send": {
            const messageId = randomUUID();
            say({ messageId });
            if (!isSigned() && !p.providers) { tell("session.error", { errorType: "authentication", errorCode: "no_account", message: "No account", originatingMessageId: messageId }); tell("assistant.idle"); return tell("session.idle"); }
            given.push({ id: messageId, text: q.prompt, shown: q.displayPrompt, source: q.source });
            return its.got(q.prompt);
        }
        case "session.abort": say({ success: true }); its.stop(); for (const done of [...open.values()]) done(null); return;
        case "session.history.abortManualCompaction": say({ success: true }); return waits.get("compact")?.();
        case "session.permissions.handlePendingPermissionRequest": { if (q.result.kind === "approve-for-session") journal({ always: q.result.approval }); if (q.result.feedback) journal({ because: q.result.feedback }); return say({ success: !!open.get(q.requestId)?.(q.result.kind) }); }
        case "session.commands.list": return say({ commands: COMMANDS });
        case "session.commands.invoke": {
            journal({ command: q.name, input: q.input });
            if (q.name === "compact") { const stopped = await Promise.race([wait(500), new Promise((done) => waits.set("compact", () => done(true)))]); waits.delete("compact"); return stopped ? no("Request session.commands.invoke failed with message: Compaction was cancelled") : say({ kind: "text", text: "Compacted the conversation." }); }
            if (q.name === "context") return say({ kind: "text", text: "Context\n\n1k of 200k" });
            if (q.name === "bake") return say({ kind: "agent-prompt", prompt: `!text Baked ${q.input}.`, displayPrompt: `/bake ${q.input}` });
            return no(`Request session.commands.invoke failed with message: /${q.name} is unavailable in this session.`);
        }
        default: if (id !== undefined) send({ id, error: { code: -32601, message: `Unhandled method ${method}` } });
    }
}
console.error("it's cold in here");
let got = Buffer.alloc(0);
for await (const d of process.stdin) {
    got = Buffer.concat([got, d]);
    for (let head; (head = got.indexOf("\r\n\r\n")) >= 0;) {
        const end = head + 4 + Number(/content-length: *(\d+)/i.exec(got.subarray(0, head).toString())[1]);
        if (got.length < end) break;
        void answer(JSON.parse(got.subarray(head + 4, end).toString()));
        got = got.subarray(end);
    }
}
process.exit(0);
