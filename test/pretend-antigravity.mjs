// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for Antigravity CLI (see pretending.mjs). As with the real one: no hook tells that it's there, that it was stopped,
// nor what it wrote; its tools aren't there in a turn that began before its servers were connected, which opening its page
// about them does; and it stops there when it isn't allowed to do something. Where it has its settings is an option in front of all others
// (an old one, PRETEND_OLD, doesn't know that).

import * as fs from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { args, besides, call, input, isSigned, journal, option, options, pretend, signedIn, signsIn, wait } from "./pretending.mjs";

const geminiDir = args[0]?.startsWith("--gemini_dir=") ? args.shift().slice("--gemini_dir=".length) : null;
if (geminiDir !== null && process.env.PRETEND_OLD) { console.log("flags provided but not defined: -gemini_dir"); process.exit(2); }
if (args.includes("--version")) { console.log(process.env.PRETEND_IS ?? "1.6.5"); process.exit(0); }
if (args[0] === "models") { console.log("Fetching available models...\ngemini-4-neon-high\tGemini Neon (High)\ngemini-4-neon-low\tGemini Neon (Low)\ngemini-4-hydrogen-low\tGemini Hydrogen (Low)"); process.exit(0); }
if (args[0] === "login" && args.includes("--status")) { console.log(isSigned() ? "Signed in as somebody (Google OAuth)." : "Not signed in."); process.exit(isSigned() ? 0 : 1); }
if (args[0] === "login") await signsIn("Google");
const settings = JSON.parse(option("--settings").startsWith("{") ? option("--settings") : fs.readFileSync(option("--settings"), "utf8"));
if (args.includes("--input-format")) {
    const text = JSON.parse((await input()).split("\n")[0]).message.content;
    journal({ task: text, args, cwd: process.cwd(), settings, geminiDir });
    console.log(JSON.stringify({ event: "init", init: { cwd: process.cwd() } }));
    console.log(JSON.stringify({ event: "result", result: text.startsWith("!broken") ? { status: "ERROR", response: "", error: "It broke" } : { status: "SUCCESS", response: `Done: ${text.split("\n").at(-1)}\n` } }));
    process.exit(0);
}

const dir = options("--add-dir").at(-1), { agorable: hooks } = JSON.parse(fs.readFileSync(path.join(dir, ".agents/hooks.json"), "utf8")), { mcpServers } = JSON.parse(fs.readFileSync(path.join(dir, ".agents/mcp_config.json"), "utf8")), server = mcpServers.agorable;
const id = option("--conversation") ?? randomUUID(), log = `${process.env.PRETEND_JOURNAL}.${id}.jsonl`;
if (option("--conversation") && !fs.existsSync(log)) { console.log(`Error: conversation ${id} not found`); process.exit(1); }
let steps = fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\n").length : 0, invocation = 0, lastInput = "", connected = false, trusted = false;
const write = (what) => fs.appendFileSync(log, `${JSON.stringify({ step_index: steps++, created_at: new Date().toISOString(), status: "DONE", ...what })}\n`);
const tell = async (event, more = {}) => { const all = (hooks[event] ?? []).flatMap((h) => h.hooks ?? [h]); let said = {}; for (const h of all) said = await call(h, { conversationId: id, rootConversationId: id, transcriptPath: log, cwd: process.cwd(), hookEventName: event, lastUserInput: lastInput, modelName: option("--model") ?? "gemini-4-neon-high", ...more }); return said; };
const its = (x) => (x.ours ? { name: `mcp_agorable_${x.name}`, args: x.input } : x.run !== undefined ? { name: "run_command", args: { CommandLine: x.run, WaitMsBeforeAsync: 5000 } } : { name: "write_file", args: { Path: x.write, Content: x.text, Overwrite: true } });
const rule = "─".repeat(100), signed = () => process.env.PRETEND_SIGNED === "fresh" || isSigned();

await pretend({
    server: { url: server.serverUrl, headers: server.headers }, others: besides(mcpServers),
    chat: !Object.keys(server.tools ?? {}).length,
    connected: () => connected,
    joins: true, refusing: true, stopKey: "\x1b", open: true,
    interrupted: "  ⎿  Interrupted · What should Antigravity CLI do instead?",
    title: (t) => (t ? `Antigravity CLI · ${t}` : "C:\\bin\\agy.exe"),
    async hook(what, x = {}) {
        if (what === "message") { lastInput = x.text; invocation = 0; setTimeout(() => { connected = true; }, 50); }
        if (what === "message" || what === "step") return (await tell("PreInvocation", { invocationNum: invocation++ })).injectSteps?.map((s) => { write({ source: "SYSTEM_SDK", type: "USER_INPUT", content: `<USER_REQUEST>\n${s.userMessage}\n</USER_REQUEST>` }); return s.userMessage; });
        if (what === "tool") { write({ source: "MODEL", type: "PLANNER_RESPONSE", tool_calls: [its(x)] }); await tell("PreToolUse", { stepIdx: steps, toolCall: { id: x.id, ...its(x) } }); }
        if (what === "tool-over") await tell("PostToolUse", { stepIdx: steps, toolCall: { id: x.id, ...its(x) }, error: "", result: "" });
        if (what === "done") await tell("Stop", { terminationReason: "NO_TOOL_CALL", error: "", fullyIdle: !x.left.length });
        if (what === "failed") await tell("Stop", { terminationReason: "ERROR", error: x.why });
        return [];
    },
    wrote({ user, text, more, halted }) {
        if (user !== undefined) write({ source: "USER_EXPLICIT", type: "USER_INPUT", content: `<USER_REQUEST>\n${user}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: 2026-12-29T20:41:42+01:00.\n</ADDITIONAL_METADATA>` });
        // (its last line may only be there once its hook has been answered)
        if (text !== undefined) setTimeout(() => write({ source: "MODEL", type: "PLANNER_RESPONSE", content: text, ...(more ? { tool_calls: [{ name: "run_command", args: {} }] } : {}) }), 120);
        if (halted !== undefined) write({ source: "MODEL", type: halted === null ? "GENERIC" : "PLANNER_RESPONSE", status: "CANCELED", content: halted ?? "Step was canceled" });
    },
    draw({ said, typed, list, busy, waiting, question: q, page }) {
        if (page !== null) return page;
        const above = `      Antigravity CLI 1.6.5\n\n${said.slice(-3).map((t) => `${rule}\n> ${t}\n`).join("\n")}`;
        if (q) return `${above}\n${q.title}\n${q.options.map((o, i) => `${i === q.at ? ">" : " "} ${o}`).join("\n")}\n\n  ↑/↓ Navigate · ${q.trust ? "enter Confirm" : "tab Amend"}${q.trust ? "" : "\nesc to cancel                    Gemini Hydrogen · low · ⚑ 1 needs you"}`;
        return `${above}\n${busy ? "⣽ Working...\n" : ""}${waiting.length ? `▸ ${waiting[0]}\n  ⎿  Sending to agent...\n` : ""}${rule}\n> ${typed}\n${rule}\n${list ? "> /add-dir             Add a directory to the workspace\n  /agents              Inspect subagents and list custom agents\n   ↓ 48 more\n\n  ↑/↓ Navigate · enter Select · tab Complete\n" : ""}${waiting.length ? "  Press up to edit queued messages" : busy ? "esc to cancel" : typed ? "" : "? for shortcuts"}                    Gemini Hydrogen · low`;
    },
    questions: {
        run: (c) => ({ title: `Command\n${rule}\n\nRequesting permission for:\n   ${c}\n\nRun this command?`, options: ["1. Yes, run command", `2. Yes, and always allow in this conversation for commands that start with '${c}'`, `3. Yes, and always allow for commands that start with '${c}'\n(Persist to settings.json)`, "4. No, cancel"], at: 0, yes: [0, 1, 2], always: 1 }),
        write: (f, text) => ({ title: `Create file\n${rule}\n${f}\n\n  1  +  ${text}\n\nAllow creation of this file?`, options: ["1. Yes, allow creation", "2. No, deny creation"], at: 0, yes: [0], always: -1 }),
    },
    command(text, { page }) {
        if (text !== "/mcp") return false;
        connected = true;
        void page(`${rule}\n> \n${rule}\nMCP Servers\nPlugins (~/.gemini/config/plugins)\n>  ✓ agorable  Tools: say, post\n\nKeyboard: ↑/↓ Navigate  enter Actions  esc Exit`, "\x1b");
        return true;
    },
    async begin({ page, choose }) {
        if (process.env.PRETEND_SIGNED === "fresh") await page("Welcome to Antigravity CLI!\n\nChoose your color scheme:\n\n  > terminal\n    light\n\n    [Next]\n\n  ↑/↓ Navigate · enter Confirm");
        while (!signed()) { const code = await page("Choose your sign-in method:\n\n> Continue with Google\n  Continue with Advanced SSO\n\n  ↑/↓ Navigate · enter Confirm"); if (code === "1234") fs.writeFileSync(signedIn, ""); await wait(200); }
        trusted = settings.trustedWorkspaces.includes(process.cwd());
        if (!trusted) {
            const chose = await choose({ trust: true, title: `Accessing workspace:\n\n${process.cwd()}\n\nDo you trust the contents of this project?\n\nAntigravity CLI requires permission to read, edit, and execute files here.\n`, options: ["Yes, I trust this folder", "No, exit"], at: 0 });
            journal({ trust: chose === 0 });
            if (chose) process.exit(1);
        }
    },
});
