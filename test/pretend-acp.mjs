// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for a program that speaks the Agent Client Protocol, as an extension may bring one (see pretending.mjs). It does what
// the real ones were seen to do: a tool has another title in its question than when it began; all of a conversation is told again
// when it goes on; and another message while it's at something makes it drop that.
//
// PRETEND_ACP is JSON, and says in what it's different:
//   stdio     it only knows tools of servers that it starts itself
//   again     "load" (as it is), "resume", or null: it can't go on with a conversation
//   apart     it has a place of its own for what it's told about itself
//   old       it has modes and models, and no list of options
//   thinks    how hard it thinks can be chosen
//   models    others than its own, as [id, name]: the first one's what it's set up for
//   ways      how one signs in, instead of the usual three
//   wrong     what it says no with to every conversation
//   stays     it doesn't end when nobody needs it any more, nor does what it has started
//
// "login" is what's run in a terminal to sign in: Enter does, and anything else doesn't.

import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import * as readline from "node:readline";
import { args, isSigned as signed, journal, listed, pretend, signedIn, wait } from "./pretending.mjs";

const how = { stdio: false, again: "load", apart: false, old: false, ...JSON.parse(process.env.PRETEND_ACP ?? "{}") };

if (args.includes("login")) {
    process.stdout.write("  Nova\n\n  Press Enter to sign in\n");
    process.stdin.setRawMode?.(true);
    process.stdin.setEncoding("utf8").once("data", (d) => {
        journal({ login: d, args });
        if (d === "\r") { fs.writeFileSync(signedIn, ""); process.exit(0); }
        process.stdout.write("\n  That code is too old\n");
        setTimeout(() => process.exit(1), 700);
    });
    await new Promise(() => {});
}

// (each in a file of its own: several of these run at once, and one that's half written can't be read)
const talks = `${process.env.PRETEND_JOURNAL}.talks`, fileOf = (id) => path.join(talks, `${id}.json`), known = (id) => (fs.existsSync(fileOf(id)) ? JSON.parse(fs.readFileSync(fileOf(id), "utf8")) : null), keep = (all) => { fs.mkdirSync(talks, { recursive: true }); fs.writeFileSync(fileOf(session), JSON.stringify(all)); };
const send = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`), open = new Map();
let asked = 0, session = null, its = null, server = null, given = [], working = null, part = randomUUID(), title = false;
const update = (what) => send({ method: "session/update", params: { sessionId: session, update: what } });
const text = (sessionUpdate, words) => update({ sessionUpdate, messageId: part, content: { type: "text", text: words } });

const MODES = [["careful", "Careful"], ["quick", "Quick"], ["https://example.com/modes#free", "Free"]], MODELS = how.models ?? [["default", "Whatever is best"], ["nova-2", "Nova 2"], ["nova-2-mini", "Nova 2 mini"]], set = { mode: "careful", model: how.models?.[0][0] ?? "nova-2", loud: false, depth: "low" };
const its_ = () => (how.old ? { modes: { currentModeId: set.mode, availableModes: MODES.map(([id, name]) => ({ id, name })) }, models: { currentModelId: set.model, availableModels: MODELS.map(([modelId, name]) => ({ modelId, name })) } }
    : { configOptions: [
        { id: "how", category: "mode", name: "How it works", type: "select", currentValue: set.mode, options: MODES.map(([value, name]) => ({ value, name })) },
        { id: "model", category: "model", name: "Model", type: "select", currentValue: set.model, options: [{ group: "new", name: "New", options: MODELS.map(([value, name]) => ({ value, name })) }] },
        { id: "loud", name: "Loud", type: "boolean", currentValue: set.loud },
        ...(how.thinks ? [{ id: "depth", category: "thought_level", name: "Thinking", type: "select", currentValue: set.depth, options: [{ value: "high", name: "High" }, { value: "low", name: "Low" }] }] : []),
    ] });

/** The server of tools that it starts itself. */
function starts({ command, args: with_, env }) {
    const p = spawn(command, with_, { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, ...Object.fromEntries(env.map((e) => [e.name, e.value])) } }), waits = new Map();
    readline.createInterface({ input: p.stdout }).on("line", (l) => { const m = JSON.parse(l); waits.get(m.id)?.(m); });
    p.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    return (name, input) => new Promise((done) => { const id = ++asked; waits.set(id, done); p.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: input } })}\n`); });
}

const call = (x) => (x.ours ? { title: `agorable-${x.name}`, kind: "other", rawInput: x.input } : x.run !== undefined ? { title: `\`${x.run}\``, kind: "execute", rawInput: { command: x.run, description: "" } } : { title: `Editing ${x.write}`, kind: "edit", rawInput: { path: path.resolve(x.write), new_str: x.text }, locations: [{ path: path.resolve(x.write) }], content: [{ type: "diff", path: path.resolve(x.write), oldText: null, newText: x.text }] });
/** Asks whoever uses it, and resolves to the number of the answer. */
const ask = (toolCall, options) => new Promise((done) => {
    const id = `q${++asked}`;
    open.set(id, (r) => { open.delete(id); done(options.findIndex((o) => o.optionId === r?.outcome?.optionId)); });
    send({ id, method: "session/request_permission", params: { sessionId: session, toolCall, options } });
});
const answers = (always) => [{ optionId: "once", name: "Allow once", kind: "allow_once" }, { optionId: "session", name: always, kind: "allow_always" }, { optionId: "for-good", name: "Allow in all future sessions", kind: "allow_always" }, { optionId: "no", name: "Deny", kind: "reject_once" }];

const make = () => pretend({
    get server() { return server.type === "http" ? { url: server.url, headers: Object.fromEntries(server.headers.map((h) => [h.name, h.value])) } : null; },
    get others() { return listed(given); },
    chat: !process.env.PRETEND_QUIET, together: true,
    calls: how.stdio ? (name, input) => server.calls(name, input) : undefined,
    async hook(what, x = {}) {
        if (what === "tool") {
            part = randomUUID();
            update({ sessionUpdate: "tool_call", toolCallId: x.id, status: "pending", ...call(x) });
            // (nobody has agreed to its tools before: it asks about all of them)
            if (x.ours) journal({ tooltold: x.name, chose: await ask({ toolCallId: x.id, title: x.name, kind: "other", rawInput: x.input }, answers("Always allow")) });
        }
        if (what === "tool-over") update({ sessionUpdate: "tool_call_update", toolCallId: x.id, status: "completed", content: [{ type: "content", content: { type: "text", text: "done" } }] });
        if (what === "tool-refused") update({ sessionUpdate: "tool_call_update", toolCallId: x.id, status: "failed" });
        if (what === "done") over({ result: { stopReason: "end_turn" } });
        if (what === "failed") over(x.why === "limit" ? { result: { stopReason: "max_turn_requests" } } : { error: { code: -32603, message: "Internal error", data: { details: x.why } } });
        if (what === "stopped") { text("agent_message_chunk", "Info: Operation cancelled by user"); over({ result: { stopReason: "cancelled" } }); }
        return [];
    },
    wrote({ user, text: words, half, title: name, denied }) {
        if (denied) update({ sessionUpdate: "tool_call_update", toolCallId: denied.id, status: "failed" });
        if (user !== undefined && !title) title = setTimeout(() => update({ sessionUpdate: "session_info_update", title: user.split("\n")[0] }), 30);
        // (that's what it's called from then on, and not what it was told first)
        if (name !== undefined) { clearTimeout(title); update({ sessionUpdate: "session_info_update", title: name }); }
        const said = words ?? half;
        if (said === undefined) return;
        update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Hm" } });
        for (const piece of said.match(/\s*\S+\s*/g) ?? []) text("agent_message_chunk", piece);
        if (words !== undefined) { working.said.push(words); part = randomUUID(); }
    },
    questions: {
        run: (command, id) => ({ about: [{ toolCallId: id, title: `\`${command}\``, kind: "execute", rawInput: { command } }, answers(`Always allow \`${command.split(" ")[0]}\``)], yes: [0, 1, 2], always: 1 }),
        write: (name, words, id) => ({ about: [{ toolCallId: id, title: "Edit file", rawInput: { fileName: path.resolve(name), diff: `+${words}\n` } }, answers("Allow all edits in this session")], yes: [0, 1, 2], always: 1 }),
    },
    asks: (q) => ask(...q.about),
});
function over(m) {
    if (!working) return;
    const { id, user, said } = working;
    working = null;
    keep([...known(session) ?? [], { user, text: said.join("\n") }]);
    send({ id, ...m });
}

/** In a task: whether it may do that. */
async function tries(what, id) {
    const [, order, name] = /^!(\w+) (\S+)/.exec(what), x = order === "write" ? { write: name, text: "yes" } : { run: name };
    text("agent_message_chunk", ["once", "session"].includes(answers("")[await ask({ toolCallId: randomUUID(), ...call(x) }, answers("Always"))]?.optionId) ? "It did." : "It didn't.");
    send({ id, result: { stopReason: "end_turn" } });
}

const NOBODY = { code: -32000, message: "Authentication required" }, WAYS = [{ id: "terminal", name: "In a terminal", description: "With a code", type: "terminal", args: ["login"], env: { MY_WAY: "terminal" } }, { id: "browser", name: "In the browser" }, { id: "key", name: "With a key", type: "env_var", vars: [{ name: "NOVA_KEY" }] }];
async function answer({ id, method, params: p = {}, result, error }) {
    if (!method) return open.get(id)?.(result ?? error);
    const say = (result) => send({ id, result }), no = (error) => send({ id, error });
    if (method === "session/cancel") { for (const done of [...open.values()]) done(null); return its?.stop(); }
    if (id === undefined) return;
    if (method === "initialize") return say({ protocolVersion: 1, agentInfo: { name: "nova", version: "7.1.0" }, authMethods: how.ways ?? WAYS, agentCapabilities: { loadSession: how.again === "load", mcpCapabilities: { http: !how.stdio }, sessionCapabilities: { close: {}, ...(how.again === "resume" ? { resume: {} } : {}), ...(how.apart ? { systemPrompt: {} } : {}) } } });
    if (method === "authenticate") {
        journal({ authenticate: p.methodId });
        // (somebody has a page to look at meanwhile)
        while (!fs.existsSync(`${signedIn}.page`)) await wait(50);
        if (fs.readFileSync(`${signedIn}.page`, "utf8") === "no") return no({ code: -32603, message: "They closed the page" });
        fs.writeFileSync(signedIn, "");
        return say({});
    }
    if (["session/new", "session/load", "session/resume"].includes(method)) {
        if (how.wrong) return no({ code: -32603, message: how.wrong });
        if (!signed()) return no(NOBODY);
        if (method !== "session/new" && !known(p.sessionId)) return no({ code: -32002, message: `Session ${p.sessionId} not found` });
        session = p.sessionId ?? randomUUID();
        title = method !== "session/new";
        journal({ [p.mcpServers.length ? "started" : "tried"]: true, asked: method, params: p, args: [method, ...(p.sessionId ? [p.sessionId] : [])], options: args, cwd: process.cwd(), env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(MY_|NOVA_|GOOSE_|AGORABLE_URL|ELECTRON)/.test(k))) });
        server = p.mcpServers[0] ?? null;
        given = p.mcpServers.slice(1);
        if (server?.command) server.calls = starts(server);
        update({ sessionUpdate: "available_commands_update", availableCommands: [{ name: "compact", description: "Sums it up" }] });
        for (const { user, text: words } of method === "session/load" ? known(session) : []) { text("user_message_chunk", user); part = randomUUID(); text("agent_message_chunk", words); update({ sessionUpdate: "tool_call", toolCallId: randomUUID(), title: "Something old", kind: "other", status: "completed" }); }
        its = await make();
        return say({ ...(p.sessionId ? {} : { sessionId: session }), ...its_() });
    }
    if (method === "session/set_config_option" || method === "session/set_mode" || method === "session/set_model") {
        journal({ set: p.configId ?? method, to: p.value ?? p.modeId ?? p.modelId });
        set[{ how: "mode", model: "model", loud: "loud", depth: "depth" }[p.configId] ?? (p.modeId ? "mode" : "model")] = p.value ?? p.modeId ?? p.modelId;
        return say(its_());
    }
    if (method === "session/close") { journal({ closed: p.sessionId }); return say({}); }
    if (method === "session/prompt") {
        const words = p.prompt.map((x) => x.text), user = words.at(-1);
        // (without Agorable's tools, that's a task)
        if (!server) { journal({ task: user, options: args, cwd: process.cwd() }); return user.startsWith("!broken") ? no({ code: -32603, message: "It broke" }) : user.startsWith("!") ? tries(user, id) : (text("agent_message_chunk", `Done: ${user.split("\n").at(-1)}`), say({ stopReason: "end_turn" })); }
        journal({ prompt: words, dropped: !!working });
        if (working) return its.stop();
        if (process.env.PRETEND_SIGNED === "later" && !fs.existsSync(signedIn)) return no(NOBODY);
        working = { id, user, said: [] };
        return its.got(user);
    }
    no({ code: -32601, message: `"Method not found": ${method}` });
}
console.error("nova: it's cold in here");
journal({ pid: process.pid });
if (how.stays) journal({ pid: spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }).pid });
readline.createInterface({ input: process.stdin }).on("line", (l) => void answer(JSON.parse(l))).on("close", () => { journal({ left: true }); if (how.stays) setInterval(() => {}, 1000); else process.exit(0); });
