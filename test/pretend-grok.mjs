// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for Grok Build, as Agorable speaks with it (see pretending.mjs, and the top of src/core/grok.ts). As with the real one: a
// message that comes while it works is read as soon as there's a moment for it, and only the log of that conversation says so; one that
// comes before its turn has begun goes before that; what it hasn't read is lost when it's stopped, and is a turn of its own after a no
// or when something went wrong; it begins one by itself when something has ended in the background, or when somebody who helped it is
// done, and a message that comes right then waits for the end of that; a conversation that goes on keeps the model it had, what it was
// told, and the folder it began in: it doesn't open anywhere else. Its judge says no to all that has "curl" in it.
//
//   !helper <command>       somebody helps it: that one asks about the command, and it's told once they're done. After a no it isn't
//
// PRETEND_GROK is JSON, and says in what it's different:
//   deaf      it takes nothing while it works
//   mute      its log doesn't say what it has read

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import * as readline from "node:readline";
import { args, call, greets, input, isSigned, journal, listed, option, options, pretend, signsIn, wait } from "./pretending.mjs";

const home = process.env.GROK_HOME || path.join(os.homedir(), ".grok"), how = JSON.parse(process.env.PRETEND_GROK ?? "{}"), text = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
if (args.includes("--version")) { console.log(`grok ${process.env.PRETEND_IS ?? "1.0.122"} (6601fc1d2a9d)`); process.exit(0); }
if (args[0] === "login") await signsIn("Grok");
const EFFORTS = ["high", "medium", "low"], MODELS = { "grok-4.7": ["Grok 4.7", "high"], "grok-4.7-build-fast": ["Grok 4.7 Build Fast", null], "grok-4.6": ["Grok 4.6", "medium"] };
if (args[0] === "models") {
    // (what each of them can do is only in a file of its own)
    const info = ([name, effort]) => ({ name, context_window: 256_000, ...(effort ? { reasoning_effort: effort, reasoning_efforts: EFFORTS.map((value) => ({ id: value, value, label: value })) } : {}) });
    if (process.env.GROK_HOME) { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(path.join(home, "models_cache.json"), JSON.stringify({ models: Object.fromEntries(["grok-4.7", "grok-4.6"].map((id) => [id, { info: info(MODELS[id]) }])) })); }
    console.log(isSigned() ? "You are logged in with grok.com.\n\nDefault model: grok-4.7\n\nAvailable models:\n  * grok-4.7 (default)\n  - grok-4.7-build-fast\n  - grok-4.6" : "You are not authenticated.\n\nDefault model: grok-4.6\n\nAvailable models:\n  * grok-4.6 (default)");
    process.exit(0);
}
if (args.includes("--single")) {
    const words = await input(), broken = words.includes("!broken");
    journal({ task: words, args, cwd: process.cwd() });
    console.log(JSON.stringify(broken ? { type: "error", message: "It broke" } : { text: `Done: ${words.split("\n").at(-1)}`, stopReason: "end_turn", sessionId: randomUUID() }, null, 2));
    process.exit(broken ? 1 : 0);
}
// (in its terminal it opens the user's browser when nobody's signed in, and none of its settings is for Agorable)
if (args.at(-1) !== "stdio" || !args.includes("agent") || !args.includes("--no-leader")) { journal({ terminal: args }); process.exit(1); }
// (what it's started with besides is only read before "agent", and some of it isn't at all)
if (args.slice(0, args.indexOf("agent")).some((a) => /^(-m|--model|--reasoning-effort|--tools|--disallowed-tools|--rules|--append-system-prompt|--add-dir)$/.test(a))) journal({ ignored: args });

const [, head, body] = /^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(text(option("--agent-profile"))), level = option("--permission-mode"), hook = /^ {2}PreToolUse:\n {4}- hooks:\n {8}- type: http\n {10}url: (".*")$/m.exec(head);
const named = (d) => encodeURIComponent(d).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`), all = path.join(home, "sessions"), slashes = (f) => path.resolve(f).replaceAll("\\", "/");
const send = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`), open = new Map(), makesItAsk = new Set(), judged = new Set();
let session = "", dir = "", server = null, given = [], up = new Set(), its = null, asked = 0, on = {}, tokens = 1000;

/** The turns that wait, and the one that runs: { id, text, rpc } (rpc: the number it's answered under, for one that was asked for). */
const queue = [];
let now = null, titled = false, tasks = [];

const meta = () => ({ totalTokens: tokens, ...(now ? { promptId: now.id } : {}) });
const tell = (method, update, more = {}, sessionId = session) => send({ method, params: { sessionId, update, _meta: { ...meta(), ...more } } });
const update = (what, sessionId) => tell("session/update", what, {}, sessionId), note = (what, more, sessionId) => tell("_x.ai/session_notification", what, more, sessionId);
const log = (method, update, _meta = {}) => fs.appendFileSync(path.join(dir, "updates.jsonl"), `${JSON.stringify({ timestamp: Date.now(), method, params: { sessionId: session, update, _meta } })}\n`);
const changed = () => send({ method: "_x.ai/queue/changed", params: { sessionId: session, entries: queue.map((q, position) => ({ id: q.id, version: 0, kind: "prompt", text: q.text, position })), ...(now ? { runningPromptId: now.id, runningText: now.text.trim(), runningKind: "prompt" } : {}) } });
function next() {
    if (now || !queue.length) return;
    now = queue.shift();
    now.begins = true;
    changed();
    its.got(now.text);
}
const own = (kind, text) => { queue.push({ id: `${kind}-${randomUUID()}`, text }); next(); };
/** The turn is over. What it hasn't read by then is lost after a stop, and a turn of its own otherwise. */
function over(stop_reason, { error, category } = {}) {
    const { id, rpc } = now, rest = its.s.waiting.splice(0);
    now = null;
    for (const c of its.s.left) if (!tasks.some((t) => t.task_id === c.id)) tasks.push({ task_id: c.id, command: c.run, description: "", kind: "bash", status: "running" });
    if (tasks.length) note({ sessionUpdate: "background_tasks", tasks });
    send({ method: "_x.ai/queue/changed", params: { sessionId: session, entries: [] } });
    const u = { sessionUpdate: "turn_completed", prompt_id: id, stop_reason, ...(error ? { error } : {}) }, more = category ? { cancellationCategory: category } : {};
    note(u, more);
    setTimeout(() => log("_x.ai/session/update", u, more), 20);
    if (category !== "MidTurnAbort") queue.unshift(...rest.map((text) => ({ id: `interject-fallback-${randomUUID()}`, text }))); else if (rest.length) journal({ lost: rest });
    setImmediate(() => { next(); if (rpc !== undefined) send({ id: rpc, ...(error ? { error } : { result: { stopReason: stop_reason } }) }); });
}

const tool = (x) => (x.ours ? { name: `agorable__${x.name}`, input: x.input, then: { variant: "MCPTool", tool_name: `agorable__${x.name}`, tool_input: x.input } } : x.run !== undefined ? { name: "run_terminal_command", input: { command: x.run, description: "Run something" }, then: { variant: "Bash", command: x.run, description: "Run something", is_background: false } } : { name: "write", input: { file_path: x.write, content: x.text }, then: { variant: "Write", file_path: x.write, content: x.text } });
const is = (x) => ({ "x.ai/tool": { name: tool(x).name, kind: "other" } }), result = (toolCallId, status, words, more) => update({ sessionUpdate: "tool_call_update", toolCallId, status, content: [{ type: "content", content: { type: "text", text: words } }], _meta: more ?? null });
/** Asks whoever uses it, and resolves to the number of the answer. by: the conversation of whoever helps it, when it's them. */
const ask = ({ x, options }, by = session) => new Promise((done) => {
    const id = ++asked, { name, then } = tool(x), toolCall = { toolCallId: x.id, kind: "other", title: name, rawInput: then, _meta: { ...is(x), "x.ai/requestingSessionId": by } };
    note({ sessionUpdate: "pending_interaction", tool_call_id: x.id, kind: "permission" }, {}, by);
    open.set(id, (r) => { if (!open.delete(id)) return; note({ sessionUpdate: "interaction_resolved", tool_call_id: x.id }, {}, by); done(options.findIndex((o) => o.optionId === r?.outcome?.optionId)); });
    send({ id, method: "session/request_permission", params: { sessionId: session, toolCall, options, _meta: { hookAsk: false, personAnswers: true } } });
});
const ONCE = [{ optionId: "allow-once", name: "Yes, proceed", kind: "allow_once" }, { optionId: "reject-once", name: "No, reject", kind: "reject_once" }], COMMANDS = [{ optionId: "always-allow", name: "Always allow: this", kind: "allow_always" }, ...ONCE, { optionId: "reject-always", name: "Never allow: this", kind: "reject_always" }], EDITS = [{ optionId: "allow-edits-session", name: "Yes, allow edits for this session", kind: "allow_always" }, ...ONCE];
const rules = options("--deny").flatMap((r) => /^Edit\((.*)\)$/.exec(r)?.[1] ?? []), asks = (id) => level === "default" || makesItAsk.has(id);

const make = () => pretend({
    get server() { return { url: server.url, headers: Object.fromEntries(server.headers.map((h) => [h.name, h.value])) }; },
    get others() { return listed(given.filter((s) => up.has(s.name))); },
    chat: !body.includes("Your name is"), refusing: true, joins: "between",
    async hook(what, x = {}) {
        if (what === "tool") {
            const { name, input, then } = tool(x);
            tokens += 10;
            note({ sessionUpdate: "response_completed", usage: {} });
            update({ sessionUpdate: "tool_call", toolCallId: x.id, title: name, rawInput: input, _meta: is(x) });
            if (hook && !x.ours) { const r = await call({ url: JSON.parse(hook[1]) }, { hookEventName: "PreToolUse", sessionId: session, cwd: process.cwd(), toolUseId: x.id, toolName: name, toolInput: input }); if (r.hookSpecificOutput?.permissionDecision === "ask") makesItAsk.add(x.id); }
            update({ sessionUpdate: "tool_call_update", toolCallId: x.id, kind: "other", title: `Execute \`${name}\``, locations: [], rawInput: then });
        }
        if (what === "tool-over") result(x.id, "completed", "done");
        if (what === "tool-refused") { const judge = judged.has(x.id); result(x.id, "failed", judge ? `Tool \`${tool(x).name}\` was not executed: ${judge && x.run !== undefined ? "Auto mode blocked this action (it goes to the internet). Take a safer approach that stays within what the user asked for; do not retry this exact action." : `Denied by permission policy: deny rule on edit matching "${slashes(x.write)}"`}` : `User rejected the execution for tool \`${tool(x).name}\``, judge ? undefined : { toolNotRun: "rejected" }); }
        if (what === "done") over("end_turn");
        if (what === "stopped") over("cancelled", { category: "MidTurnAbort" });
        if (what === "refused") over("cancelled", { category: "PermissionRejected" });
        if (what === "failed") over("error", { error: x.why === "limit" ? { code: -32003, message: "Too many requests" } : { code: -32603, message: "Internal error", data: { message: `API error (status 500 Internal Server Error): ${x.why}`, http_status: 500 } } });
        return [];
    },
    wrote({ user, text: words, half, title, denied }) {
        if (denied) result(denied.id, "failed", "Tool `run_terminal_command` was not executed: Denied by permission policy: deny rule on bash matching \"cat*\"");
        if (title !== undefined) update({ sessionUpdate: "session_info_update", title });
        if (user !== undefined && now.begins) {
            now.begins = false;
            log("session/update", { sessionUpdate: "user_message_chunk", content: { type: "text", text: user } });
            if (!titled) update({ sessionUpdate: "session_info_update", title: user.replaceAll("\n", " ").slice(0, 100) });
            titled = true;
        } else if (user !== undefined && !how.mute) log("session/update", { sessionUpdate: "user_message_chunk", content: { type: "text", text: `The user sent a message while you were working:\n<user_query>\n${user}\n</user_query>`, _meta: { displayText: user } }, _meta: { interjection: true } });
        const said = words ?? half;
        if (said === undefined) return;
        update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Hm" } });
        for (const piece of said.match(/\s*\S+\s*/g) ?? []) update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: piece } });
        if (words !== undefined) note({ sessionUpdate: "response_completed", usage: {} });
    },
    questions: {
        run: (run, id) => (level === "auto" && run.includes("curl") && !makesItAsk.has(id) ? (judged.add(id), "no") : asks(id) && { about: { x: { id, run }, options: COMMANDS }, yes: [0, 1], always: 0 }),
        write: (write, words, id) => (rules.includes(slashes(write)) ? (judged.add(id), "no") : asks(id) && { about: { x: { id, write, text: words }, options: EDITS }, yes: [0, 1], always: 0 }),
    },
    asks: (q) => ask(q.about),
    // (what has ended in the background is a turn of its own)
    command(text, { s }) {
        if (!text.startsWith("It's done: ")) return false;
        tasks = tasks.map((t) => (s.left.some((l) => l.id === t.task_id) ? t : { ...t, status: "completed" }));
        note({ sessionUpdate: "background_tasks", tasks });
        own("task-completed", `<system-reminder>\nBackground task completed (exit code: 0).\n</system-reminder>\n${text}`);
        return true;
    },
    orders: {
        async helper(run) {
            const id = randomUUID(), child = randomUUID(), x = { id: randomUUID(), run }, about = { description: "Count the plums", prompt: `Run ${run}`, subagent_type: "general-purpose" };
            update({ sessionUpdate: "tool_call", toolCallId: id, title: "spawn_subagent", rawInput: about, _meta: { "x.ai/tool": { name: "spawn_subagent", kind: "other" } } });
            note({ sessionUpdate: "subagent_spawned", subagent_id: child, parent_session_id: session, child_session_id: child, subagent_type: "general-purpose", description: about.description });
            result(id, "completed", "It runs in the background.");
            void (async () => {
                await wait(400);
                tell("session/update", { sessionUpdate: "tool_call", toolCallId: x.id, title: tool(x).name, rawInput: tool(x).input, _meta: is(x) }, {}, child);
                const yes = [0, 1].includes(await ask({ x, options: COMMANDS }, child));
                journal({ ran: run, yes, by: "helper" });
                note({ sessionUpdate: "subagent_finished", subagent_id: child, child_session_id: child, status: yes ? "completed" : "cancelled", will_wake: yes });
                if (yes) own("subagent-completed", "<system-reminder>\nBackground subagent completed successfully.\n</system-reminder>\n!text The plums are counted.");
            })();
        },
    },
});

const fileOf = (name) => path.join(dir, name), models = () => ({ models: { currentModelId: on.model, availableModels: Object.entries(MODELS).map(([modelId, [name]]) => ({ modelId, name, _meta: { totalContextTokens: 256_000 } })) }, configOptions: [
    { id: "model", name: "Model", category: "model", type: "select", currentValue: on.model, options: Object.entries(MODELS).map(([value, [name]]) => ({ value, name })) },
    ...(MODELS[on.model]?.[1] ? [{ id: "reasoning_effort", name: "Reasoning Effort", category: "thought_level", type: "select", currentValue: on.effort, options: EFFORTS.map((value) => ({ value, name: value })) }] : []),
] });
const keep = () => fs.writeFileSync(fileOf("summary.json"), JSON.stringify({ info: { id: session, cwd: process.cwd() }, current_model_id: on.model, reasoning_effort: on.effort, agent_name: "agorable" }));
async function answer({ id, method, params: p = {}, result: r, error }) {
    if (!method) return open.get(id)?.(r ?? error);
    const say = (result) => send({ id, result }), no = (error) => send({ id, error });
    if (method === "session/cancel") { its?.stop(); for (const done of [...open.values()]) done(null); return; }
    if (id === undefined) return;
    if (method === "initialize") return say({ protocolVersion: 1, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true, sse: true }, sessionCapabilities: { list: {}, resume: {}, close: {} } }, authMethods: [{ id: "xai.api_key", name: "xai.api_key" }, { id: "grok.com", name: "Grok", description: "Sign in with Grok" }] });
    if (method === "session/new" || method === "session/resume") {
        if (!isSigned()) return no({ code: -32000, message: "Authentication required" });
        session = p.sessionId ?? randomUUID();
        dir = path.join(all, named(p.cwd), session);
        // (it's only looked for with those of that folder)
        if (p.sessionId && !fs.existsSync(dir)) return no({ code: -32603, message: "Path not found.", data: { detail: "The system cannot find the path specified. (os error 3)", code: "FS_NOT_FOUND" } });
        process.chdir(p.cwd);
        fs.mkdirSync(dir, { recursive: true });
        const was = p.sessionId ? JSON.parse(text(fileOf("summary.json"))) : null;
        on = was ? { model: was.current_model_id, effort: was.reasoning_effort } : { model: "grok-4.7", effort: "high" };
        titled = !!was;
        keep();
        fs.writeFileSync(fileOf("system_prompt.txt"), p._meta?.systemPromptOverride || (was ? text(fileOf("system_prompt.txt")) : `You are Grok.\n\n${body}`));
        server = p.mcpServers[0];
        given = p.mcpServers.slice(1);
        journal({ started: true, args: [...args, method, ...(p.sessionId ? [p.sessionId] : [])], cwd: p.cwd, told: text(fileOf("system_prompt.txt")), mode: level, works: process.cwd(), env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(MY_|GROK_|AGORABLE_|PRETEND_IS$)/.test(k))) });
        its = await make();
        if (was) note({ sessionUpdate: "model_changed", model_id: on.model });
        say({ ...(p.sessionId ? {} : { sessionId: session }), ...models() });
        // (it doesn't wait for them)
        return void greets(listed(given), (name) => up.add(name)).then(() => send({ method: "_x.ai/mcp_initialized", params: { sessionId: session, mcpToolCount: 4 * up.size, elapsedMs: 1 } }));
    }
    if (method === "session/set_config_option") {
        if (p.configId === "model") on = { model: p.value, effort: MODELS[p.value]?.[1] ?? null }; else on.effort = p.value;
        journal({ set: p.configId, to: p.value });
        keep();
        return say(models());
    }
    if (method === "session/prompt") {
        queue.push({ id: p._meta.promptId, text: p.prompt.map((x) => x.text).join("\n"), rpc: id });
        changed();
        return setTimeout(next, 30);
    }
    if (method === "_x.ai/interject" && !how.deaf) {
        say({ result: { status: "queued" } });
        send({ method: "_x.ai/session/interjection", params: { sessionId: session, text: p.text } });
        if (now) return its.got(p.text);
        queue.unshift({ id: `interject-fallback-${randomUUID()}`, text: p.text });
        return next();
    }
    no({ code: -32601, message: `"Method not found": ${method}` });
}
console.error("2027-01-01T00:00:00.000000Z  INFO it's cold in here");
readline.createInterface({ input: process.stdin }).on("line", (l) => void answer(JSON.parse(l))).on("close", () => process.exit(0));
