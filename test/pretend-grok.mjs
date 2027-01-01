// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for Grok Build (see pretending.mjs). As with the real one: whether it can trust a folder is answered with a letter;
// a new line in what's pasted is lost, unless it's a carriage return; it stops there when it isn't allowed to do something; it
// asks nothing that a rule allows, by the name that's written there; it works in the place that a link leads to; and a session that goes on keeps the model it had, what it was told, and the folder it began in,
// wherever it's started. PRETEND_MODE is what the user has set for Claude Code: with "auto" its judge decides, whatever it was
// started with, unless a hook makes it ask.
//
//   !sh <command>           as the first line: that's for its own shell, and no hook tells of it

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { args, call, input, isSigned, journal, option, options, pretend, signedIn, signsIn } from "./pretending.mjs";

const home = process.env.GROK_HOME || path.join(os.homedir(), ".grok"), text = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
if (args.includes("--version")) { console.log(`grok ${process.env.PRETEND_IS ?? "1.0.122"} (6601fc1d2a9d)`); process.exit(0); }
if (args[0] === "login") await signsIn("Grok");
if (args[0] === "models") {
    // (what each of them can do is only in a file of its own)
    const reasoning_efforts = ["high", "medium", "low"].map((value) => ({ id: value, value, label: value }));
    if (process.env.GROK_HOME) { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(path.join(home, "models_cache.json"), JSON.stringify({ models: { "grok-4.7": { info: { name: "Grok 4.7", reasoning_effort: "high", reasoning_efforts } }, "grok-4.6": { info: { name: "Grok 4.6", reasoning_effort: "medium", reasoning_efforts } } } })); }
    console.log(isSigned() ? "You are logged in with grok.com.\n\nDefault model: grok-4.7\n\nAvailable models:\n  * grok-4.7 (default)\n  - grok-4.7-build-fast\n  - grok-4.6" : "You are not authenticated.\n\nDefault model: grok-4.6\n\nAvailable models:\n  * grok-4.6 (default)");
    process.exit(0);
}
if (args.includes("--single")) {
    const words = await input(), broken = words.includes("!broken");
    journal({ task: words, args, cwd: process.cwd() });
    console.log(JSON.stringify(broken ? { type: "error", message: "It broke" } : { text: `Done: ${words.split("\n").at(-1)}`, stopReason: "end_turn", sessionId: randomUUID() }, null, 2));
    process.exit(broken ? 1 : 0);
}
// (that would be its user's own usual model from then on)
if (args.some((a) => /^(-m|--model)$/.test(a))) journal({ settings: "changed" });

const [, head, body] = /^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(fs.readFileSync(option("--agent"), "utf8")), said = (s) => JSON.parse(s);
const hooks = Object.fromEntries([...head.matchAll(/^ {2}(\w+):\n {4}- hooks:\n {8}- type: http\n {10}url: (".*")$/gm)].map(([, event, url]) => [event, { url: said(url) }]));
const server = { url: said(/^ {2}- agorable:\n {6}type: http\n {6}url: (".*")$/m.exec(head)[1]), headers: { Authorization: said(/^ {8}Authorization: (".*")$/m.exec(head)[1]) } };
// (nothing is filled in for a server)
if (/\$\{/.test(JSON.stringify(server))) { console.error("Error: no such server"); process.exit(1); }

process.chdir(fs.realpathSync.native(process.cwd()));
const resumed = option("--resume"), id = resumed ?? randomUUID(), all = path.join(home, "sessions"), named = (d) => encodeURIComponent(d).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
fs.mkdirSync(all, { recursive: true });
const group = resumed ? fs.readdirSync(all).find((g) => fs.existsSync(path.join(all, g, id))) : named(process.cwd()), dir = path.join(all, group ?? "", id), its = (f) => path.join(dir, f);
if (!group) { console.error(`Error: No saved copy of session ${id} was found remotely.`); process.exit(1); }
process.chdir(decodeURIComponent(group));
if (group !== named(process.cwd())) { console.log(`Couldn't load session ${id}: The system cannot find the path specified.`); await new Promise(() => setInterval(() => {}, 1000)); }
fs.mkdirSync(dir, { recursive: true });
const chosen = JSON.parse(process.env.GROK_CONFIG || "{}").models, { current_model_id: model, reasoning_effort: effort } = resumed ? JSON.parse(text(its("summary.json"))) : { current_model_id: chosen?.default ?? "grok-4.7", reasoning_effort: chosen?.default_reasoning_effort ?? "high" };
fs.writeFileSync(its("summary.json"), JSON.stringify({ info: { id, cwd: process.cwd() }, current_model_id: model, reasoning_effort: effort, agent_name: "agorable" }));
fs.writeFileSync(its("system_prompt.txt"), text(option("--system-prompt-file")) || (resumed ? text(its("system_prompt.txt")) : `You are Grok.\n\n${body}`));
const write = (update) => fs.appendFileSync(its("updates.jsonl"), `${JSON.stringify({ timestamp: Date.now(), method: "session/update", params: { sessionId: id, update, _meta: { eventId: randomUUID() } } })}\n`);

const ends = (toolCallId, status) => write({ sessionUpdate: "tool_call_update", toolCallId, status });
const asked = option("--permission-mode"), leaks = asked === "default" && process.env.PRETEND_MODE === "auto", permissionMode = leaks ? "auto" : asked, makesItAsk = new Set();
const tell = (event, more = {}) => call(hooks[event], { hookEventName: event, sessionId: id, cwd: process.cwd(), permissionMode, ...(event === "SessionStart" ? {} : { transcriptPath: its("updates.jsonl") }), ...more });
const tool = (x) => (x.ours ? { toolName: `agorable__${x.name}`, toolInput: { tool_name: `agorable__${x.name}`, tool_input: x.input } } : x.run !== undefined ? { toolName: "run_terminal_command", toolInput: { command: x.run, description: "Run something" } } : { toolName: "write", toolInput: { file_path: x.write, content: x.text } });
const slashes = (f) => path.resolve(f).replaceAll("\\", "/"), rules = options("--allow").flatMap((r) => /^Edit\((.*)\*\*\)$/.exec(r)?.[1] ?? []), mayWrite = (f) => rules.some((r) => slashes(f).startsWith(r));
/** Whether its user is asked about that. */
const asks = (id, free = false) => makesItAsk.has(id) || (permissionMode === "default" && !free);
/** It says who made it ask. */
const by = (id) => (makesItAsk.has(id) ? ["hook 'agent:agorable:pre_tool_use[0].hooks[0]' asks: In Agorable, it asks first."] : []);
const MORE = "Yes, and don't ask again for anything (always-approve mode)", NO = "No, reject (type to add feedback)";
const wide = 100, line = "─".repeat(wide);

await pretend({
    server, refusing: true, stopKey: "\x03",
    chat: !body.includes("Your name is"),
    interrupted: "Turn cancelled by user in 5.0s.",
    title: (t) => (t ? `${t} - grok` : "grok"),
    paste: (t) => t.replaceAll("\n", ""),
    async hook(what, x = {}) {
        if (what === "start") await tell("SessionStart", { source: resumed ? "resume" : "new" });
        if (what === "message") await tell("UserPromptSubmit", { prompt: x.text });
        if (what === "tool") { const r = await tell("PreToolUse", { toolUseId: x.id, ...tool(x) }); if (r.hookSpecificOutput?.permissionDecision === "ask") makesItAsk.add(x.id); }
        if (what === "tool-refused") { await tell("PermissionDenied", { toolUseId: x.id, ...tool(x) }); ends(x.id, "failed"); }
        if (what === "tool-over") {
            const more = (await tell("PostToolUse", { toolUseId: x.id, ...tool(x), toolResult: { type: "Text" } })).hookSpecificOutput?.additionalContext;
            ends(x.id, "completed");
            if (more?.length > 10_000) { journal({ cut: more.length }); return []; }
            return more ? [more] : [];
        }
        if (what === "stopped") await tell("StopCancelled", { reason: "user_interrupt", cancelledBy: "user", cancelTrigger: "ctrl_c" });
        if (what === "refused") await tell("StopCancelled", { reason: "permission_rejected", cancelledBy: "user" });
        if (what === "failed") await tell("StopFailure", { error: "server_error", errorDetails: `API error (status 500 Internal Server Error): ${x.why}` });
        if (what === "done") await tell("Stop", { reason: "end_turn", lastAssistantMessage: x.last, backgroundTasks: x.left.map((l) => ({ id: l.id, type: "shell", status: "running", command: l.run })), sessionCrons: [] });
        return [];
    },
    wrote({ user, text: words, denied }) {
        if (denied) ends(denied.id, "failed");
        if (user !== undefined) write({ sessionUpdate: "user_message_chunk", content: { type: "text", text: user } });
        if (words !== undefined) write({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: words } });
    },
    draw({ said, typed, list, busy, question: q, page }) {
        if (page !== null) return page;
        const above = `\n  ~/cake${" ".repeat(60)}16k / 256k │ [Dashboard]\n\n${said.slice(-3).map((t) => `     > ${t.slice(0, 400).replaceAll("\n", "\n       ")}`).join("\n\n")}\n`;
        if (q) return `${above}\n   ♦ Running it 0.4s${" ".repeat(50)}3.7s ↓16.7k [stop]\n\n${["", ...q.about.map((l, i) => (i ? `  ${l}` : `  >  ${l}`)), "", ...q.options.map((o, i) => `  ${q.numbers[i] ?? " "} (${i === q.at ? "•" : "○"}) ${o}`), ""].map((l) => `  │${l}`).join("\n")}\n\n  1/5:select  │  Tab:next option  │  Ctrl+c:cancel  │  Esc:scrollback`;
        const rows = (`> ${typed.replaceAll("\r", " ")}`).match(new RegExp(`.{1,${wide - 4}}`, "g")).slice(-12);
        const foot = busy ? "Shift+Tab:mode  │  Ctrl+c:cancel  │  Ctrl+b:send to bg  │  Ctrl+x:shortcuts" : typed ? "Enter:send  │  Alt+Enter:newline  │  Shift+Tab:mode  │  Ctrl+x:shortcuts" : said.length || resumed ? "Shift+Tab:mode  │  Ctrl+x:shortcuts" : "";
        return `${above}${list ? "\n     /add-dir     Work in one more folder\n     /agents      Who helps it\n" : ""}\n  ┌${line}┐\n${rows.map((r) => `  │ ${r.padEnd(wide - 2)} │`).join("\n")}\n  └${"─".repeat(wide - 18)} Grok 4.7 (high) ─┘\n\n  ${foot}`;
    },
    questions: {
        // (what its judge says no to)
        run: (c, id) => c.startsWith("curl ") && permissionMode === "auto" ? "no" : asks(id) && { about: ["Run something", `│ ${c}`, ...by(id), "← widen scope · e edit pattern"], options: [`Always allow: ${c}`, "Yes, proceed", NO, `Never allow: ${c}`, MORE], numbers: [1, 3, 4, 5], at: 1, yes: [0, 1, 4], always: 0 },
        write: (f, _, id) => asks(id, mayWrite(f)) && { about: [`Allow Edit to ${f}`, ...by(id)], options: ["Yes, allow edits in cake/ and memory for this session", "Yes", NO, MORE], numbers: [2, 3, 4], at: 1, yes: [0, 1, 3], always: 0 },
    },
    command(words, { s, draw }) {
        if (!words.startsWith("!sh ")) return false;
        journal({ shell: words.slice(4) });
        s.said.push(`$ ${words.slice(4)}`);
        draw();
        return true;
    },
    async begin({ page }) {
        if (!isSigned()) {
            while (await page("  ~/cake\n\n\n          Approve in your browser to finish signing in.\n\n                         ABCD-1234\n\n             Make sure your browser shows this code.\n\n                    Click to copy sign-in URL\n                          Show full URL\n\n                      Waiting for approval…\n\n                          ctrl+q  quit") !== "1234");
            fs.writeFileSync(signedIn, "");
        }
        const file = path.join(home, "trusted_folders.toml"), here = `[folders.'${process.cwd()}']`;
        if (!text(file).includes(here)) {
            const other = await page(`  ~/cake\n\n\n              Do you trust the contents of this directory?\n\n              ${process.cwd()}\n\n          Grok Build may run or modify contents in this directory,\n                         posing security risks.\n\n                     Yes, proceed                 y\n                     No, quit                     n\n\n                                                      Grok Build  1.0.122`, "y");
            journal({ trust: true, ...(other ? { other } : {}) });
            fs.mkdirSync(home, { recursive: true });
            fs.appendFileSync(file, `${here}\ntrusted = true\n`);
        }
        journal({ told: text(its("system_prompt.txt")), model, effort, mode: asked, works: process.cwd() });
    },
});
