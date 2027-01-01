// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for Codex (see pretending.mjs). As with the real one: a server is what runs, and it tells everybody who has joined
// all that goes on; its terminal is only one of them; it asks everybody, and the first answer counts; it goes on after a no; and
// without the sandbox that Windows has, it doesn't start when there are files that it must never read (PRETEND_BOX is "none").
// PRETEND_SIGNED is "elsewhere" when its models are somebody else's: nobody's signed in to OpenAI then, and nobody has to be.

import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { args, besides, input, isSigned as signed, journal, model, option, options, pretend, signedIn, signsIn, wait } from "./pretending.mjs";

if (args.includes("--version")) { console.log(`codex-cli ${process.env.PRETEND_IS ?? "0.178.0"}`); process.exit(0); }
if (args[0] === "features") { console.log("hooks                                    stable             true\nprefer_mxc                               under development  false\ngoals                                    stable             true\nplugins                                  stable             true\napps                                     stable             true"); process.exit(0); }
/** Where it asks its model, when it was told that: as options for its settings. */
const set = Object.fromEntries(options("-c").map((c) => [c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1)])), its_ = `model_providers.${set.model_provider}`;
const from = (name) => ({ at: set[`${its_}.base_url`], key: process.env[set[`${its_}.env_key`]], way: set[`${its_}.wire_api`], name });
if (args[0] === "exec") {
    const text = await input(), say = (what) => console.log(JSON.stringify(what)), asks = /^!ask (.*)$/m.exec(text)?.[1], said = asks ? await model({ ...from(option("--model")), words: asks }) : null;
    journal({ task: text, args, cwd: process.cwd() });
    say({ type: "thread.started", thread_id: randomUUID() });
    say({ type: "turn.started" });
    if (said?.wrong || text.startsWith("!broken")) say({ type: "turn.failed", error: { message: said?.wrong ?? "It broke" } });
    else { say({ type: "item.completed", item: { id: "item_0", type: "agent_message", text: said?.text ?? `Done: ${text.split("\n").at(-1)}` } }); say({ type: "turn.completed", usage: {} }); }
    // (and then it takes its time to go, sometimes)
    await wait(30_000);
    process.exit(0);
}

const sessions = `${process.env.PRETEND_JOURNAL}.threads`, elsewhere = process.env.PRETEND_SIGNED === "elsewhere", account = () => ({ account: signed() && !elsewhere ? { type: "chatgpt", planType: "plus" } : null, requiresOpenaiAuth: !elsewhere });
if (args[0] === "login") await signsIn("ChatGPT");

if (args[0] === "app-server" && !args.includes("--listen")) {
    let left = "";
    for await (const d of process.stdin.setEncoding("utf8")) for (left += d; left.includes("\n"); left = left.slice(left.indexOf("\n") + 1)) {
        const { id, method } = JSON.parse(left.slice(0, left.indexOf("\n"))), [model = null, effort = null] = process.env.PRETEND_USUAL?.split(" ") ?? [], some = (all) => all.map((reasoningEffort) => ({ reasoningEffort, description: "" }));
        const all = [["gpt-7-sol", "GPT-7-Sol", { isDefault: true, defaultReasoningEffort: "medium", supportedReasoningEfforts: some(["low", "medium", "high", "xhigh"]) }], ["gpt-7-luna", "GPT-7-Luna", { defaultReasoningEffort: "low", supportedReasoningEfforts: some(["low", "medium"]) }], ["gpt-6", "GPT-6", { upgradeInfo: { model: "gpt-7-sol" } }], ["gpt-old", "GPT-Old", { hidden: true }]];
        console.log(JSON.stringify({ id, result: method === "model/list" ? { data: all.map(([id, displayName, more]) => ({ id, displayName, hidden: false, ...more })), nextCursor: null } : method === "config/read" ? { config: { model, model_reasoning_effort: effort } } : method === "account/read" ? account() : {} }));
    }
    process.exit(0);
}

// ---------- its terminal ----------
if (args.includes("--remote")) {
    const threadId = args[args.indexOf("resume") + 1], ws = new WebSocket(option("--remote"), { headers: { Authorization: `Bearer ${process.env[option("--remote-auth-token-env")]}` } }), send = (m) => ws.send(JSON.stringify(m)), said = [];
    journal({ terminal: threadId });
    let typed = "", list = false, question = null, busy = false, out = false, n = 0;
    const draw = () => {
        const above = `  >_ OpenAI Codex (v0.178.0)\n\n${said.slice(-6).join("\n")}`, rule = "─".repeat(80);
        process.stdout.write(`\x1b[2J\x1b[H${(out ? "  Welcome to Codex, OpenAI's command-line coding agent\n\n> 1. Sign in with ChatGPT\n  2. Sign in with Device Code\n  3. Sign in another way\n\n  Press enter to continue" : question ? `${above}\n\n  Would you like to run the following?\n\n  ${question.what}\n\n› 1. Yes, proceed (y)\n  2. No, and tell Codex what to do differently (esc)\n\n  Press enter to confirm or esc to cancel` : `${above}\n${busy ? "• Working (3s • esc to interrupt)\n" : ""}${rule}\n› ${typed || "Ask Codex to do anything"}\n${rule}\n${list ? "  /model      choose what model and reasoning effort to use\n  /quit       exit Codex\n" : ""}  GPT-7-Sol default`).replaceAll("\n", "\r\n")}`);
    };
    ws.onclose = () => process.exit(1);
    ws.onmessage = ({ data }) => {
        const m = JSON.parse(data), { method, params: p = {} } = m;
        if (m.id === 2 && m.result) out = !m.result.account && m.result.requiresOpenaiAuth;
        if (m.id === 3 && m.error) { console.log(m.error.message); process.exit(1); }
        if (method === "account/updated") out = !p.authMode;
        if (method === "turn/started") busy = true;
        if (method === "turn/completed") busy = false;
        if (method === "item/completed" && p.item.type === "agentMessage") said.push(`• ${p.item.text}`);
        if (method === "item/started" && p.item.type === "userMessage") said.push(`› ${p.item.content[0].text}`);
        if (method?.endsWith("requestApproval")) question = { id: m.id, what: p.command ?? p.itemId };
        if (method === "serverRequest/resolved" && question?.id === p.requestId) question = null;
        draw();
    };
    await new Promise((done) => { ws.onopen = done; });
    send({ id: 1, method: "initialize", params: { clientInfo: { name: "codex-tui", version: "0" } } });
    send({ id: 2, method: "account/read", params: {} });
    send({ id: 3, method: "thread/resume", params: { threadId } });
    process.stdin.setRawMode?.(true);
    process.stdin.setEncoding("utf8").on("data", (d) => {
        for (const k of d.replace(/\x1b\[20[01]~/g, "").match(/\x1b\[[A-D]|[\s\S]/g) ?? []) {
            if (question && k === "\r") { send({ id: question.id, result: { decision: "accept" } }); question = null; }
            else if (out) { if (k === "\r") { if (typed === "1234") send({ id: 10 + ++n, method: "account/login/start", params: { type: "apiKey", apiKey: "none" } }); typed = ""; } else typed += k; }
            else if (k === "\x1b") { if (list) list = false; else if (busy) send({ id: 10 + ++n, method: "turn/interrupt", params: { threadId } }); }
            else if (k === "\r") { if (typed === "/quit") process.exit(0); if (typed.trim()) send({ id: 10 + ++n, method: "turn/start", params: { threadId, input: [{ type: "text", text: typed }] } }); typed = ""; list = false; }
            else if (k === "\x7f") typed = typed.slice(0, -1);
            else if (k >= " ") { list ||= k === "/" && !typed; typed += k; }
        }
        draw();
    });
    await new Promise(() => {});
}

// ---------- its server ----------
// (each thread in a file of its own: several of these run at once, and one that's half written can't be read)
const people = new Set(), fileOf = (id) => path.join(sessions, `${id}.json`), known = (id) => (fs.existsSync(fileOf(id)) ? JSON.parse(fs.readFileSync(fileOf(id), "utf8")) : null), open = new Map(), theirs = new Set(), others = [];
let thread = null, turn = null, asked = 0, its = null;
/** What it has done, as it can be read there: all that's over, in that order, and the turns. And what it's at. */
const done = [], turns = [], at = new Map();
const tell = (method, params) => {
    const { turnId, item: i, turn: t } = params;
    if (method === "item/started") at.set(i.id, { turnId, item: { ...i } });
    if (method === "item/agentMessage/delta") at.get(params.itemId).item.text += params.delta;
    if (method === "item/completed") { at.delete(i.id); done.push({ turnId, item: i }); }
    if (method === "turn/started") turns.push({ id: t.id, status: "inProgress", items: [] });
    if (method === "turn/completed") Object.assign(turns.find((x) => x.id === t.id) ?? {}, { ...t, items: [] });
    tells(method, params);
};
const tells = (method, params) => { for (const p of people) if (p.in && !p.deaf.includes(method)) p.send({ method, params: { threadId: thread, ...params } }); };
/** Asks everybody, and the first answer counts. */
function ask(method, params) {
    const id = asked++;
    return new Promise((done) => {
        open.set(id, { ask: { id, method, params: { threadId: thread, turnId: turn, ...params } }, done: (r) => { if (!open.delete(id)) return; tell("serverRequest/resolved", { requestId: id }); done(r); } });
        for (const p of people) if (p.in) p.send(open.get(id).ask);
    });
}
const item = (over, what) => tell(over ? "item/completed" : "item/started", { turnId: turn, item: what });
const both = (what) => { item(false, what); item(true, what); };
const tool = (x, status) => (x.ours ? { type: "mcpToolCall", id: x.id, server: "agorable", tool: x.name, arguments: x.input, status } : x.run !== undefined ? { type: "commandExecution", id: x.id, command: `/bin/zsh -lc '${x.run}'`, cwd: process.cwd(), commandActions: [{ type: "unknown", command: x.run }], status } : { type: "fileChange", id: x.id, status, changes: [{ path: path.resolve(x.write), kind: { type: "add" }, diff: `${x.text}\n` }] });
const over = (status, error = null) => { const id = turn; turn = null; tell("turn/completed", { turn: { id, status, error, items: [] } }); };
let mcp = null, given = {}, named = false, first = true, runsOn = null, naming;

const make = () => pretend({
    get server() { return { url: mcp.url, headers: { Authorization: `Bearer ${process.env[mcp.bearer_token_env_var]}` } }; },
    get others() { return Object.fromEntries(Object.entries(besides(given)).map(([name, s]) => [name, { ...s, headers: s.bearer_token_env_var ? { Authorization: `Bearer ${process.env[s.bearer_token_env_var]}` } : s.http_headers }])); },
    get chat() { return !named; },
    model: () => from(runsOn),
    joins: true, together: true, open: true, deafened: true,
    async hook(what, x = {}) {
        if (what === "step") { const all = others.splice(0); for (const t of all) both({ type: "functionCallOutput", id: randomUUID(), name: "agorable_message", namespace: null, output: t }); return all; }
        if (what === "tool") item(false, tool(x, "inProgress"));
        if (what === "tool-over") item(true, tool(x, "completed"));
        if (what === "tool-refused") item(true, tool(x, "declined"));
        if (what === "done") over("completed");
        if (what === "failed") over("failed", { message: x.why, codexErrorInfo: "other" });
        if (what === "stopped") over("interrupted");
        if (["done", "failed", "stopped"].includes(what) && others.length) got(others.shift(), true);
        return [];
    },
    wrote({ user, text, half, title, denied }) {
        if (denied) item(true, tool(denied, "declined"));
        if (user !== undefined) {
            if (!named && first) naming = setTimeout(() => tell("thread/name/updated", { threadName: user.split("\n")[0] }), 50);
            first = false;
            both(theirs.delete(user) ? { type: "functionCallOutput", id: randomUUID(), name: "agorable_message", namespace: null, output: user } : { type: "userMessage", id: randomUUID(), content: [{ type: "text", text: user, text_elements: [] }] });
        }
        if (title !== undefined) { clearTimeout(naming); tell("thread/name/updated", { threadName: title }); }
        const said = text ?? half;
        if (said === undefined) return;
        const id = randomUUID();
        item(false, { type: "agentMessage", id, text: "", phase: null });
        for (const piece of said.match(/\S+\s*/g) ?? []) tell("item/agentMessage/delta", { turnId: turn, itemId: id, delta: piece });
        if (text !== undefined) item(true, { type: "agentMessage", id, text, phase: null });
    },
    questions: {
        run: (command, itemId) => ({ about: ["item/commandExecution/requestApproval", { itemId, command: `/bin/zsh -lc '${command}'`, cwd: process.cwd(), reason: null, availableDecisions: ["accept", "cancel"] }], yes: [0, 1], always: 1 }),
        write: (_file, _text, itemId) => ({ about: ["item/fileChange/requestApproval", { itemId, reason: null, grantRoot: null }], yes: [0, 1], always: 1 }),
    },
    asks: async (q) => ["accept", "acceptForSession"].indexOf((await ask(...q.about)).decision),
});
function got(text, other = false) {
    if (other) theirs.add(text);
    if (!turn) { turn = randomUUID(); tell("turn/started", { turn: { id: turn, status: "inProgress", items: [] } }); }
    its.got(text);
}

/** What somebody who has joined asks of it. */
async function answer(who, { id, method, params: p, result }) {
    if (!method) return open.get(id)?.done(result ?? {});
    if (id === undefined) return;
    const say = (result) => who.send({ id, result }), no = (message) => who.send({ id, error: { code: -32600, message } });
    if (method === "initialize") { who.in = true; who.deaf = p.capabilities?.optOutNotificationMethods ?? []; return say({ userAgent: "pretend" }); }
    if (method === "config/read") return say({ config: { developer_instructions: process.env.PRETEND_TOLD ?? null, features: null, mcp_servers: JSON.parse(process.env.PRETEND_HAS ?? "{}") } });
    if (method === "account/read") return say(account());
    if (method === "account/login/start") { fs.writeFileSync(signedIn, ""); say({ type: "apiKey" }); tell("account/updated", { authMode: "apikey", planType: null }); return; }
    if (method === "thread/start" || method === "thread/resume" && thread !== p.threadId) {
        if (p.config?.default_permissions && process.env.PRETEND_BOX === "none") return no("windows unelevated restricted-token sandbox cannot enforce deny-read restrictions directly; refusing to run unsandboxed");
        if (method === "thread/resume" && !known(p.threadId)) return no(`no rollout found for thread id ${p.threadId}`);
        thread = p.threadId ?? randomUUID();
        mcp = p.config.mcp_servers.agorable;
        given = p.config.mcp_servers;
        runsOn = p.model;
        named = !!known(thread)?.name;
        first = method === "thread/start";
        journal({ started: true, args: [method, ...(p.threadId ? [p.threadId] : [])], options: args, params: p, cwd: process.cwd(), env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(MY_|CODEX_|AGORABLE_DOOR|PRETEND_IS$)/.test(k))) });
        its = await make();
        return say({ thread: { id: thread, name: null }, sandbox: { type: "workspaceWrite" }, model: p.model ?? "gpt-7-sol", reasoningEffort: p.config?.model_reasoning_effort ?? "medium" });
    }
    // (whoever comes is told what it's at now, and asked again what it has asked. But told how to go on, it begins anew)
    if (method === "thread/resume") { if (p.config) journal({ anew: true }); say({ thread: { id: thread } }); for (const x of at.values()) if (x.turnId === turn) who.send({ method: "item/started", params: { threadId: thread, ...x } }); for (const { ask } of open.values()) who.send(ask); return; }
    if (method === "thread/loaded/list") return say({ data: thread ? [thread] : [], nextCursor: null });
    if (p.threadId !== thread) return no("thread not found");
    // (a page is never longer than that)
    if (method === "thread/items/list") { const all = done.toReversed(), from = Number(p.cursor ?? 0), to = from + Math.min(p.limit, 3); return say({ data: all.slice(from, to), nextCursor: to < all.length ? String(to) : null }); }
    if (method === "thread/turns/list") return say({ data: turns.toReversed().slice(0, p.limit), nextCursor: null });
    const keep = (name) => { fs.mkdirSync(sessions, { recursive: true }); fs.writeFileSync(fileOf(thread), JSON.stringify({ ...known(thread), ...(name ? { name } : {}) })); };
    if (method === "thread/name/set") { named = true; keep(p.name); return say({}); }
    if (method === "thread/inject_items") { keep(); return say({}); }
    if (method === "thread/compact/start") { journal({ compact: true }); return say({}); }
    if (method === "turn/start") {
        // (nobody has to be, for a model from somewhere else)
        if (!signed() && !args.some((a) => a.startsWith("model_provider="))) { say({ turn: { id: "none" } }); tell("turn/started", { turn: { id: "none" } }); return void setTimeout(() => tell("turn/completed", { turn: { id: "none", status: "failed", error: { message: "unexpected status 401 Unauthorized", codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 401 } } } } }), 50); }
        keep();
        const text = p.toolOutput?.output ?? p.input[0].text;
        if (p.toolOutput && turn) others.push(text); else got(text, !!p.toolOutput);
        return say({ turn: { id: turn, status: "inProgress", items: [], error: null } });
    }
    if (method === "turn/interrupt") { if (!turn) return no("no active turn to interrupt"); say({}); its.stop(); for (const o of [...open.values()]) o.done({}); return; }
    no(`unknown method ${method}`);
}

// A WebSocket's side of things, as far as it's needed here: whole messages of text, and the end.
const server = http.createServer((_, res) => { res.statusCode = 404; res.end(); });
server.on("upgrade", (req, socket) => {
    const door = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1] ?? "";
    if (createHash("sha256").update(door).digest("hex") !== option("--ws-token-sha256")) { journal({ knocked: req.headers.authorization ?? null }); return socket.end("HTTP/1.1 401 Unauthorized\r\n\r\n"); }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64")}\r\n\r\n`);
    const who = { in: false, deaf: [], send(m) {
        const d = Buffer.from(JSON.stringify(m)), head = d.length < 126 ? Buffer.from([0x81, d.length]) : d.length < 65536 ? Buffer.from([0x81, 126, d.length >> 8, d.length & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([d.length >>> 24, d.length >> 16 & 255, d.length >> 8 & 255, d.length & 255])]);
        if (!socket.destroyed) socket.write(Buffer.concat([head, d]));
    } };
    people.add(who);
    let left = Buffer.alloc(0);
    socket.on("error", () => {}).on("close", () => people.delete(who)).on("data", (d) => {
        left = Buffer.concat([left, d]);
        for (;;) {
            if (left.length < 6) return;
            let n = left[1] & 127, at = 2;
            if (n === 126) { n = left.readUInt16BE(2); at = 4; } else if (n === 127) { n = Number(left.readBigUInt64BE(2)); at = 10; }
            if (left.length < at + 4 + n) return;
            const kind = left[0] & 15, mask = left.subarray(at, at + 4), data = Buffer.from(left.subarray(at + 4, at + 4 + n)).map((b, i) => b ^ mask[i & 3]);
            left = left.subarray(at + 4 + n);
            if (kind === 8) return socket.end();
            if (kind === 1) void answer(who, JSON.parse(data.toString("utf8")));
        }
    });
});
server.listen(0, "127.0.0.1", () => { const at = `127.0.0.1:${server.address().port}`; console.log(`codex app-server (WebSockets)\n  listening on: ws://${at}\n  readyz: http://${at}/readyz\n  healthz: http://${at}/healthz`); });
