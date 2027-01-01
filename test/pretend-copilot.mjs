// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for GitHub Copilot CLI (see pretending.mjs). As with the real one: no hook tells that it's there before its first
// message, that it was stopped, nor what it wrote; it asks about a folder each time it starts; it stops there when it isn't
// allowed to do something; what it's told while nobody's signed in is lost; and it takes no answer about a long command before
// all of it was shown. PRETEND_MODE is what the user has set for their own sessions.
//
//   !early <why>            as the first line: it goes wrong before the turn has begun
//   !sh <command>           as the first line: that's for its own shell, and no hook tells of it
//   !run <command>          \n is a new line there

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { args, call, input, isSigned as signed, journal, model, option, options, pretend, SHOWN, signedIn, signsIn } from "./pretending.mjs";

const print = (type, data) => console.log(JSON.stringify({ type, data }));
if (args.includes("--version")) { console.log(`GitHub Copilot CLI ${process.env.PRETEND_IS ?? "1.0.129"}.\nRun 'copilot update' to check for updates.`); process.exit(0); }
if (args[0] === "login") await signsIn("GitHub");
if (args.includes("--headless")) {
    let got = Buffer.alloc(0);
    const say = (m) => { const b = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...m })); process.stdout.write(`Content-Length: ${b.length}\r\n\r\n`); process.stdout.write(b); };
    for await (const d of process.stdin) {
        got = Buffer.concat([got, d]);
        for (let head; (head = got.indexOf("\r\n\r\n")) >= 0;) {
            const end = head + 4 + Number(/content-length: *(\d+)/i.exec(got.subarray(0, head).toString())[1]);
            if (got.length < end) break;
            const { id, method } = JSON.parse(got.subarray(head + 4, end).toString());
            got = got.subarray(end);
            if (method === "connect") { say({ method: "account.authChanged", params: {} }); say({ id, result: { ok: true, protocolVersion: 4, version: "1.0.129" } }); }
            if (method === "auth.getStatus") say({ id, result: signed() ? { isAuthenticated: true, authType: "user" } : { isAuthenticated: false } });
            // (what it has depends on who that is)
            if (method === "models.list" && !signed()) say({ id, error: { code: -32603, message: "Not authenticated. Please authenticate first." } });
            else if (method === "models.list") say({ id, result: { models: [{ id: "auto", name: "Auto", policy: null }, { id: "gpt-6-luna", name: "GPT-6 Luna", policy: { state: "enabled" }, supportedReasoningEfforts: ["low", "medium", "high"], defaultReasoningEffort: "medium" }, { id: "not-for-you", name: "Not for you", policy: { state: "disabled" } }] } });
            if (method === "user.settings.get") say({ id, result: { settings: process.env.PRETEND_USUAL ? { model: { value: process.env.PRETEND_USUAL } } : {} } });
        }
    }
    process.exit(0);
}
if (option("--output-format") === "json") {
    const text = (await input()).trim(), asks = /^!ask (.*)$/m.exec(text)?.[1], { COPILOT_PROVIDER_BASE_URL: at, COPILOT_PROVIDER_API_KEY: key, COPILOT_PROVIDER_WIRE_API: wire, COPILOT_MODEL: name } = process.env;
    const said = asks ? await model({ at, key, way: wire === "responses" ? wire : "chat/completions", name, words: asks }) : null, broken = text.startsWith("!broken") || !!said?.wrong;
    journal({ task: text, args, cwd: process.cwd() });
    if (broken) print("session.error", { errorType: "query", message: said?.wrong ?? "It broke" }); else print("assistant.message", { messageId: "1", content: said?.text ?? `Done: ${text.split("\n").at(-1)}`, toolRequests: [] });
    console.log(JSON.stringify({ type: "result", exitCode: broken ? 1 : 0 }));
    process.exit(broken ? 1 : 0);
}

const plugin = option("--plugin-dir"), { hooks } = JSON.parse(fs.readFileSync(path.join(plugin, JSON.parse(fs.readFileSync(path.join(plugin, "plugin.json"), "utf8")).hooks), "utf8"));
const server = JSON.parse(fs.readFileSync(option("--additional-mcp-config").replace(/^@/, ""), "utf8")).mcpServers.agorable, resumed = args.find((a) => a.startsWith("--resume="))?.slice(9);
for (const dir of options("--add-dir")) if (!fs.existsSync(dir)) { console.error(`error: option '--add-dir <directory>' argument '${dir}' is invalid. Directory does not exist or cannot be accessed: ${dir}`); process.exit(1); }
const id = resumed ?? randomUUID(), log = path.join(process.env.COPILOT_HOME || path.join(os.homedir(), ".copilot"), "session-state", id, "events.jsonl");
if (resumed && !fs.existsSync(log)) { console.error(`Error: No session or task matched '${id}'`); process.exit(1); }
fs.mkdirSync(path.dirname(log), { recursive: true });
const write = (type, data) => fs.appendFileSync(log, `${JSON.stringify({ type, data, id: randomUUID(), timestamp: new Date().toISOString(), parentId: null })}\n`);
write(resumed ? "session.resume" : "session.start", { sessionId: id, selectedModel: option("--model") ?? "gpt-6-luna", ...(option("--reasoning-effort") ? { reasoningEffort: option("--reasoning-effort") } : {}) });
const tell = async (event, more = {}) => { let said = {}; for (const h of hooks[event] ?? []) said = await call(h, { sessionId: id, timestamp: Date.now(), cwd: process.cwd(), ...more }); return said; };
const its = (x) => (x.ours ? { toolName: `agorable-${x.name}`, toolArgs: x.input } : x.run !== undefined ? { toolName: "powershell", toolArgs: { command: x.run, description: "Run something", shellId: "1", mode: "sync", initial_wait: 30 } } : { toolName: "create", toolArgs: { path: x.write, file_text: x.text } });

const wasOut = !signed();
const MODES = { manual: "Manual Approval", assisted: "Assisted Permissions", "allow-all": "Allow All" };
let mode = args.includes("--allow-all") ? "allow-all" : process.env.PRETEND_MODE ?? "manual", begun = false;
// (once its judge has looked at something, it can explain that too, and says all of it in fewer words)
const rule = "─".repeat(100), foot = () => (mode === "assisted" ? "↑/↓ navigate · ctrl+e explain · enter select · esc cancel" : "↑/↓ to navigate · enter to select · esc to cancel");
const boxed = (all) => [`╭${"─".repeat(98)}╮`, ...all.flatMap((l) => l.match(/[\s\S]{1,96}/g) ?? [""]).map((l) => `│ ${l.padEnd(96)} │ ┃`), `╰${"─".repeat(98)}╯`].join("\n");

await pretend({
    server: { url: server.url, headers: server.headers },
    chat: !args.includes("--name"),
    // (the key isn't in the file: only how to get it)
    model() {
        const { providers: [p], models: [m] } = JSON.parse(fs.readFileSync(process.env.COPILOT_PROVIDERS_CONFIG, "utf8"));
        return { at: p.baseUrl, key: execSync(p.apiKeyCommand, { encoding: "utf8" }).trim(), way: p.wireApi === "responses" ? "responses" : "chat/completions", name: option("--model") === `${m.provider}/${m.id}` ? m.id : "none" };
    },
    joins: "told", refusing: true, stopKey: "\x03",
    interrupted: "● Operation cancelled by user",
    title: (t) => (t ? `${t} - GitHub Copilot` : "GitHub Copilot"),
    async hook(what, x = {}) {
        if (what === "message") {
            if (!begun) await tell("sessionStart", { source: resumed ? "resume" : "new", initialPrompt: x.text });
            begun = true;
            await tell("userPromptSubmitted", { prompt: x.text });
        }
        if (what === "tool") await tell("preToolUse", { toolCallId: x.id, ...its(x) });
        if (what === "tool-over") {
            const { additionalContext: more } = await tell("postToolUse", { toolCallId: x.id, ...its(x), toolResult: { resultType: "success", textResultForLlm: "" } });
            write("tool.execution_complete", { toolCallId: x.id, success: true });
            if (more && Buffer.byteLength(more) > 10_240) { journal({ cut: Buffer.byteLength(more) }); return []; }
            return more ? [more] : [];
        }
        if (what === "tool-refused") write("tool.execution_complete", { toolCallId: x.id, success: false });
        if (what === "stopped" || what === "refused") write("abort", { reason: "user_initiated" });
        if (what === "failed") write("session.error", { errorType: "query", message: x.why });
        if (what === "done") await tell("agentStop", { transcriptPath: log, stopReason: "end_turn" });
        return [];
    },
    wrote({ user, text, more, denied }) {
        if (denied) write("tool.execution_complete", { toolCallId: denied.id, success: false, error: { message: "Permission to run this tool was denied due to the following rules: …" } });
        if (user !== undefined) write("user.message", { content: user, delivery: "idle" });
        // (its last line may only be there once its hook has been answered)
        if (text !== undefined) setTimeout(() => write("assistant.message", { messageId: randomUUID(), content: text, toolRequests: more ? [{ toolCallId: "1", name: "powershell" }] : [] }), 120);
    },
    draw({ said, typed, list, busy, waiting, question: q, page, left }) {
        if (page !== null) return page;
        const above = ` [Current]  Sessions   Issues   Pull requests   Gists\n\n ● MCP Servers reloaded: 2 servers connected\n${wasOut ? "\nPlease use /login to sign in to use Copilot\n" : ""}${wasOut && signed() ? "\n ● Signed in successfully as somebody!\n" : ""}\n${said.slice(-3).map((t) => ` ❯ ${t.split("\n").join("\n   ")}`).join("\n\n")}`;
        if (q) {
            const all = q.lines ?? [], below = all.length - q.from - SHOWN;
            const about = [...all.slice(q.from, q.from + SHOWN), ...(q.from || below > 0 ? [[q.from ? `↑ ${q.from} ${below > 0 ? "above" : "lines above"}` : "", below > 0 ? `↓ ${below} more lines below · pgdn/space to view before approving` : "pgup to scroll up"].filter(Boolean).join(" · ")] : [])];
            return `${above}\n\n ! Something · awaiting approval\n${boxed([q.title, "", ...about, "", q.ask, "", ...q.options.map((o, i) => `${i === q.at ? "❯" : " "} ${i + 1}. ${o}`), "", foot()])}`;
        }
        const under = busy ? ` ◎ Working · 2.7 KiB ctrl+c interrupt${typed ? " · ctrl+q enqueue" : ""}` : list ? ` Interactive · ${MODES[mode]} · /help show help` : left.length ? ` ● Waiting for background shells · 123 B` : ` ← open sidebar · Interactive · ${MODES[mode]} · / commands · ? help · tab next tab`;
        return `${above}\n${waiting.length ? `\n ❯ ${waiting[0]}\n   └ [pending · ↑ recall]\n` : ""}${list ? "\n┃ ❯ /add-dir              Allow file access to a directory\n    /agents               List what helps it" : ""}\n ~/cake                                                        Session: 0 AIC used\n${rule}\n❯ ${typed.replaceAll("\n", "\n  ")}\n${rule}\n${under}                     GPT-6 Luna`;
    },
    questions: {
        run: (c) => ({ title: "Run something", lines: c.replaceAll("\\n", "\n").split("\n"), ask: "Do you want to run this command?", options: ["Yes", `Yes, and don't ask again for \`${c.split(" ")[0]}\` in this directory (~/cake)`, "No, and tell Copilot what to do differently (Esc to stop)"], at: 0, yes: [0, 1], always: 1 }),
        write: (f, text) => ({ title: `Create file\n${path.basename(f)} +${text.split("\n").length} -0`, ask: `Do you want to create ${f}?`, options: ["Yes", "Yes, and remember this path for this session", "No, and tell Copilot what to do differently (Esc to stop)"], at: 0, yes: [0, 1], always: 1 }),
    },
    command(text, { page, s, draw }) {
        const to = /^\/permissions (\S+)$/.exec(text)?.[1], say = (what) => { s.said.push(what); draw(); return true; };
        if (to) { mode = to; journal({ mode }); return say(`● ${MODES[mode]} is enabled for this session.`); }
        if (text === "/login") {
            void (async () => { while (!signed()) if (await page(`What account do you want to log into?\n\n❯ 1. GitHub.com\n  2. GitHub Enterprise Cloud with data residency (*.ghe.com)\n  3. Your organization (Microsoft Entra)\n\n${foot()}`) === "1234") fs.writeFileSync(signedIn, ""); draw(); })();
            return true;
        }
        // (nobody has to be, for a model from somewhere else)
        if (!signed() && !process.env.COPILOT_PROVIDERS_CONFIG) { journal({ dropped: text }); return say("✗ You must be logged in to send messages. Please run /login"); }
        // (for a shell: no hook tells of it)
        if (text.startsWith("!sh ")) { journal({ shell: text.slice(4) }); write("tool.user_requested", { toolCallId: "1", toolName: "local_shell", arguments: { command: text.slice(4) } }); return say(`● Shell ${text.slice(4)}`); }
        if (text.startsWith("!early ")) { void tell("sessionStart", { source: "new", initialPrompt: text }).then(() => { write("session.error", { errorType: "query", message: text.slice(7) }); }); begun = true; return say(`✗ ${text.slice(7)}`); }
        return false;
    },
    async begin({ choose }) {
        const chose = await choose({ title: `Confirm folder trust\n\n${process.cwd()}\n\nCopilot can read files in this folder and, with your permission, edit them or run code and shell commands.`, ask: "Do you trust the files in this folder?", options: ["Yes", "Yes, and remember this folder for future sessions", "No (Esc)"], at: 0 });
        journal({ trust: chose === 0, remembered: chose === 1 });
        if (chose === 2) process.exit(1);
    },
});
