// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for Claude Code in the tests: the same options, the same questions on its screen, the same hooks and the same
// inbox. It does what the messages say, one order per line:
//
//   !say <text>             !post <room> <last_seen> <text>      !tool <name> <json>
//   !run <command>          asks for permission, on its screen and with the hook, whichever is answered first
//   !write <file> <text>    the same, for a file
//   !block <command>        what auto mode says no to by itself
//   !denied <command>       what a rule says no to: it tells no end of that one, only of all that were asked for with it
//   !thinks <ms>            does nothing for that long
//   !hurry <command>        asks too, and says no by itself after 3 s unless an arrow key comes
//   !deaf                   the next message comes to nothing, as it sometimes does with the real one
//   !busy <ms>              a tool that takes that long
//   !sh <command>           runs that for real, as an assistant does in its terminal
//   !last <text>            what it writes at the end of its turn, in its terminal
//   !wide                   how wide that is, with a line across it
//   !odd <text>             asks that in its own way, in the middle of a turn, and waits until something was typed there
//   !later <ms> <text>      leaves that going in the background when its turn is over, and hears of its end (0: it has none)
//   !timer <ms>             has something set for that time itself
//   !fail <error>           the turn ends with an error
//   !ask <text>             asks its model that, when it was told where that is, and writes what it says
//   !model <id>             the user picks that one in its terminal
//   !effort <level>         and how hard it thinks
//   !menu <a>,<b>,<c>       a question that no hook tells about, once the turn is over
//
// In a chat, where what it writes is what the user reads, it says what it was told, unless it's told something else:
//
//   !text <text>            writes that (\n is a new line), and goes on
//   !half <text>            writes that, and doesn't come to the end of it until it's stopped
//   !title <text>           what it calls this, in the title of its terminal
//
// A server that somebody has put into the .mcp.json of its folder is asked about first, as the real one does.
//
// Somebody's signed in, unless PRETEND_SIGNED says "out"; or "fresh", and then it wants to be set up first. PRETEND_VERSION is which one
// it is: an old one doesn't know "auth", and takes that for something to do. (PRETEND_IS is that too, and makes no difference to it)
// It has four models, and is set up for the one that settings.json in CLAUDE_CONFIG_DIR says, if there's such a folder. Whoever
// speaks with it without a word for its model is told that, unless PRETEND_OLD is set.
// What it's asked just once, with --print, takes PRETEND_THINKS ms. The answer can be given to it: !draft <json>, or !draft-from
// <file> when that's long.
// With PRETEND_SLOW, its box doesn't listen to Enter for that many ms: what's typed stays in there.
// With PRETEND_QUESTION, it has one before it starts, too. A session can be resumed if there was one with that name.
//
// What it got goes to the file PRETEND_JOURNAL, so that a test can look at it. Its conversation is written down as well, where the real
// one would do that.

import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { besides, isSigned, model, news, signedIn, signsIn, uses } from "./pretending.mjs";

const args = process.argv.slice(2), option = (n) => args[args.indexOf(n) + 1];
if (args.includes("--version")) { console.log(`${process.env.PRETEND_VERSION ?? process.env.PRETEND_IS ?? "9.9.9"} (Claude Code)`); process.exit(0); }

// (as the real one: that depends on what the terminal says about itself)
const SIGN = process.platform === "win32" && !process.env.TERM ? ">" : "❯";
const config = process.env.CLAUDE_CONFIG_DIR ?? null;
const ask = (words, signal) => model({ signal, at: `${process.env.ANTHROPIC_BASE_URL}/v1`, key: process.env.ANTHROPIC_AUTH_TOKEN, way: "messages", name: option("--model"), words });
// (nobody has to be, for a model from somewhere else)
let signed = isSigned() || !!process.env.ANTHROPIC_AUTH_TOKEN;

const LEVELS = ["low", "medium", "high", "xhigh", "max"], MODELS = {
    "claude-opus-7": { supportedEffortLevels: LEVELS, supportsAutoMode: true, effort: "high" }, "claude-sonnet-7": { supportedEffortLevels: LEVELS.slice(0, 4), supportsAutoMode: true, effort: "medium" },
    "claude-haiku-6": { supportsAutoMode: true }, "claude-opus-6": { supportedEffortLevels: LEVELS, supportsAutoMode: true, effort: "high" }, "claude-haiku-4-5-20251001": { overflow: true },
}, KINDS = { opus: "claude-opus-7", sonnet: "claude-sonnet-7", haiku: "claude-haiku-6" };
if (args[0] === "auth" && process.env.PRETEND_VERSION) { fs.appendFileSync(process.env.PRETEND_JOURNAL, `${JSON.stringify({ took: args })}\n`); process.exit(0); }
if (args[0] === "auth" && args[1] === "status") {
    // (what gives it a key may be set up for the folder that it's asked in)
    const by = signed ? "claude.ai" : /"apiKeyHelper"/.test(fs.existsSync(".claude/settings.json") ? fs.readFileSync(".claude/settings.json", "utf8") : "") ? "api_key_helper" : "none";
    console.log(JSON.stringify({ loggedIn: by !== "none", authMethod: by, apiProvider: "firstParty" }, null, 2));
    process.exit(by === "none" ? 1 : 0);
}
if (args[0] === "auth") await signsIn("Claude");
const theirs = () => { try { return JSON.parse(fs.readFileSync(path.join(config, "settings.json"), "utf8")); } catch { return {}; } };
/** What it runs on: that, or what it's set up for. */
const runsOn = (id = theirs().model ?? "opus", level = theirs().effortLevel) => { const model = KINDS[id] ?? id, its = MODELS[model.replace(/\[1m\]$/, "")], all = its?.supportedEffortLevels; return { model, effort: all ? (all.includes(level) ? level : its.effort) : null }; };
if (args.includes("--print") && option("--input-format") === "stream-json") {
    if (process.env.PRETEND_OLD) process.exit(1);
    let left = "", on = runsOn();
    if (process.env.PRETEND_JOURNAL) fs.appendFileSync(`${process.env.PRETEND_JOURNAL}.asked`, `${process.cwd()}\n`);
    for await (const d of process.stdin.setEncoding("utf8")) for (left += d; left.includes("\n"); left = left.slice(left.indexOf("\n") + 1)) {
        const { request_id, request: r } = JSON.parse(left.slice(0, left.indexOf("\n"))), say = (response) => console.log(JSON.stringify({ type: "control_response", response: { subtype: "success", request_id, response } }));
        if (r.subtype === "initialize") say({ models: [["default", "claude-opus-7"], ...Object.keys(MODELS).map((id) => [id, id])].map(([value, resolvedModel]) => { const { effort: _, ...m } = MODELS[resolvedModel]; return { value, resolvedModel, displayName: value, ...m }; }) });
        else if (r.subtype === "get_settings") say({ applied: on });
        else if (r.subtype === "apply_flag_settings") { on = runsOn(r.settings.model); say({}); }
        // (the real one sends "Hi" to a model that's named in full, to see whether it's there)
        else if (r.subtype === "set_model") { fs.writeFileSync(path.join(config ?? ".", "hi"), r.model); on = runsOn(r.model); say({}); }
        else console.log(JSON.stringify({ type: "control_response", response: { subtype: "error", request_id, error: "Not that" } }));
    }
    process.exit(0);
}

// For one task: it's read from the input, and what's printed is the answer.
if (args.includes("--print")) {
    let text = "";
    for await (const d of process.stdin.setEncoding("utf8")) text += d;
    if (process.env.PRETEND_JOURNAL) fs.appendFileSync(process.env.PRETEND_JOURNAL, `${JSON.stringify({ who: "task", args, cwd: process.cwd(), config, got: text })}\n`);
    await new Promise((r) => setTimeout(r, Number(/^!wait (\d+)/.exec(text)?.[1] ?? process.env.PRETEND_THINKS ?? 0)));
    const asks = /^!ask (.*)$/m.exec(text)?.[1], said = asks ? await ask(asks) : null;
    if (said) { console.log(JSON.stringify({ type: "result", subtype: "success", is_error: !!said.wrong, result: said.wrong ? `API Error: ${said.status} ${said.wrong}` : said.text })); process.exit(said.wrong ? 1 : 0); }
    const broken = /^!broken/m.test(text), from = /^!draft-from (.*)$/m.exec(text)?.[1], made = from ? fs.readFileSync(from, "utf8") : /^!draft (.*)$/m.exec(text)?.[1];
    console.log(JSON.stringify({ type: "result", subtype: broken ? "error_during_execution" : "success", is_error: broken, result: broken ? "It broke" : made ? `Here it is:\n\`\`\`json\n${made}\n\`\`\`` : `Done: ${text.split("\n").at(-1)}` }));
    process.exit(broken ? 1 : 0);
}

const settings = JSON.parse(fs.readFileSync(option("--settings"), "utf8")), { mcpServers } = JSON.parse(fs.readFileSync(option("--mcp-config"), "utf8")), server = mcpServers.agorable;
const chat = !!settings.hooks.MessageDisplay;
/** Who it is, by what it's told about that. */
const about = ["--append-system-prompt-file", "--system-prompt-file"].find((o) => args.includes(o)), who = /^You are (.+?), an assistant in Agorable/m.exec(about ? fs.readFileSync(option(about), "utf8") : "")?.[1] ?? "chat";
const journal = (what) => { if (process.env.PRETEND_JOURNAL) fs.appendFileSync(process.env.PRETEND_JOURNAL, `${JSON.stringify({ who, ...what })}\n`); };
const mode = option("--permission-mode");
const talks = `${process.env.PRETEND_JOURNAL}.sessions`, resumed = args.includes("--resume") ? option("--resume") : null, session = resumed ?? randomUUID();
if (resumed && !(fs.existsSync(talks) && fs.readFileSync(talks, "utf8").includes(resumed))) { console.log(`No conversation found with session ID: ${resumed}`); process.exit(1); }
if (!resumed && process.env.PRETEND_JOURNAL) fs.appendFileSync(talks, `${session}\n`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let now = runsOn(args.includes("--model") ? option("--model") : undefined, args.includes("--effort") ? option("--effort") : undefined);
const known = (s) => s.replace(/\$\{?(\w+)\}?/g, (_, n) => process.env[n] ?? "");
// Its box is always the last thing on its screen, between two lines, unless something else has its place: whatever is written goes above it.
let drawn = 0;
const lines = (s) => s.replaceAll("\n", "\r\n"), line = () => "─".repeat(Math.min(60, (process.stdout.columns || 80) - 1));
function boxed() {
    if (!on || dialog) { drawn = 0; return ""; }
    const inside = `${SIGN} ${box}`.split(/\r?\n|\r/).slice(-6).map((l) => l.slice(0, (process.stdout.columns || 80) - 2)), all = [line(), ...inside, line(), signed ? "  ? for shortcuts" : "  Not logged in · run /login"];
    drawn = all.length - 1;
    return all.join("\r\n");
}
const wipe = () => (drawn ? `\x1b[${drawn}A\r\x1b[J` : ""), print = (s) => process.stdout.write(`${wipe()}${lines(s)}\r\n${boxed()}`), draws = () => { if (drawn) process.stdout.write(`${wipe()}${boxed()}`); };
/** Something of its own, in the place of its box. */
const shows = (s) => { drawn = 0; dialog ??= () => {}; process.stdout.write(`\x1b[2J\x1b[H${lines(s)}\r\n`); };

/** What it writes down, and what it says about how full its context is (see !context). */
const transcript = `${process.env.PRETEND_JOURNAL}.${session}.jsonl`;
/** Its conversation, as the real one writes that down, where it keeps them all. */
const kept = path.join(config ?? path.join(os.homedir(), ".claude"), "projects", process.cwd().replace(/[^A-Za-z0-9]/g, "-"), `${session}.jsonl`);
function notes(type, content, more = {}) {
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    fs.appendFileSync(kept, `${JSON.stringify({ isSidechain: false, type, message: { role: type, content }, uuid: randomUUID(), timestamp: new Date().toISOString(), cwd: process.cwd(), sessionId: session, version: "2.1.358", ...more })}\n`);
}

// ---------- hooks ----------
async function hook(event, body = {}, signal) {
    const out = [];
    if (/^PostTool/.test(event)) ran = Date.now();
    for (const { hooks } of settings.hooks[event] ?? []) for (const x of hooks) {
        const input = JSON.stringify({ hook_event_name: event, session_id: session, transcript_path: transcript, permission_mode: mode, model: now.model, ...(/Tool|Stop/.test(event) ? { context_window: { context_window_size: 1_000_000 } } : {}), ...(now.effort && /Tool|Stop/.test(event) ? { effort: { level: now.effort } } : {}), ...body });
        if (x.type === "command") await new Promise((done) => { const p = spawn(x.command, x.args, { env: { ...process.env, CLAUDE_CODE_MESSAGING_SOCKET: inbox, CLAUDE_CODE_MESSAGING_TOKEN: token }, stdio: ["pipe", "ignore", "ignore"] }); p.on("close", done).on("error", done); p.stdin.end(input); });
        else try { const r = await fetch(x.url, { method: "POST", body: input, signal, headers: Object.fromEntries(Object.entries(x.headers).map(([k, v]) => [k, known(v)])) }); if (r.ok) out.push(await r.json()); else journal({ hook: event, status: r.status }); } catch { /* as the real one: it goes on */ }
    }
    if (event === "PreToolUse" && end) { const tells = end; end = null; told = wait(40).then(tells); }
    return out[0] ?? {};
}
// The end of what it writes is only told once the tool that it calls after that has begun. And it thinks for a moment about what a
// tool has said.
let end = null, told = Promise.resolve(), ran = 0;

// ---------- the keyboard ----------
let box = "", dialog = null, slow = 0, on = false;
process.stdin.setRawMode?.(true);
process.stdin.setEncoding("utf8");
/** What's longer than what one types is something from elsewhere, and its model is told so: marks that somebody else has made aren't
 *  taken for that. What's nothing but the path of a picture becomes the picture. */
let pictures = 0;
const isPicture = (s) => /\.(png|jpe?g|gif|webp)["']?\s*$/i.test(s) && fs.existsSync(s.trim().replace(/^["']|["']$/g, ""));
function marked(s) {
    const parts = s.split(/\n| (?=[A-Za-z]:\\|\/)/), seen = parts.filter(isPicture);
    if (seen.length) return `${seen.map(() => `[Image #${++pictures}]`).join(" ")} ${marked(parts.filter((p) => p.trim() && !isPicture(p)).join("\n"))}`;
    const text = s.replace(/\u200b/g, "").replace(/<(?=\/?pasted_content\b)/g, "<\\");
    return text.length > 800 || text.split("\n").length > 3 ? `\n\n<pasted_content id="1b98">\n${text}\n</pasted_content id="1b98">\n` : text;
}
let keys = "";
process.stdin.on("data", (d) => {
    keys += d;
    for (;;) {
        const paste = /^\x1b\[200~([\s\S]*?)\x1b\[201~/.exec(keys);
        if (paste) { keys = keys.slice(paste[0].length); if (dialog) journal({ typedInDialog: paste[1] }); else box += marked(paste[1]); continue; }
        if (keys.startsWith("\x1b[200~")) return;
        const key = /^(\x1b\[[A-D]|[\s\S])/.exec(keys)?.[0];
        if (!key) return;
        if (key === "\x1b" && keys.length > 1 && keys[1] === "[") return;
        keys = keys.slice(key.length);
        if (dialog) dialog(key);
        else if (key === "\r" && Date.now() < slow) draws();
        else if (key === "\r") { const text = box; box = ""; draws(); if (text.trim()) got(text.replaceAll("\r", "\n")); }
        else if (key === "\x1b") { if (turn) { turn.stop = true; turn.asks?.abort(); } }
        else if (key === "\x15") { box = box.endsWith("\n") ? box.slice(0, -1) : box.slice(0, box.lastIndexOf("\n") + 1); }
        else if (key >= " " && !key.startsWith("\x1b")) box += key;
        if (!keys && !dialog) draws();
    }
});
function choose(title, options, at = 0, hurry = 0, before = "") {
    const draw = () => shows(`${title}\n${options.map((o, i) => `${before}${i === at ? SIGN : " "} ${o}`).join("\n")}\nenter to confirm · esc to cancel`);
    draw();
    return new Promise((done) => {
        const opened = Date.now(), late = hurry ? setTimeout(() => { dialog = null; print("\x1b[2J\x1b[H"); done(options.at(-1)); }, hurry) : null;
        dialog = (key) => {
            if (Date.now() - opened < 300) return;   // (the real one doesn't listen at once either)
            if (key.startsWith("\x1b[")) clearTimeout(late);
            if (key === "\x1b[A") at = Math.max(0, at - 1); else if (key === "\x1b[B") at = Math.min(options.length - 1, at + 1); else if (key === "\r") { dialog = null; print("\x1b[2J\x1b[H"); done(options[at]); return; }
            draw();
        };
    });
}

/** A list of things, and which of them are ticked when it's done with. */
function ticks(title, all) {
    let at = 0;
    const on = new Set(all), draw = () => shows(`${title}\n${[...all.map((o) => `[${on.has(o) ? "√" : " "}] ${o}`), "   Enable selected"].map((o, i) => `  ${i === at ? SIGN : " "} ${o}`).join("\n")}\n\n  space to select · esc to reject all`);
    draw();
    return new Promise((done) => {
        dialog = (key) => {
            if (key === "\x1b[A") at = Math.max(0, at - 1); else if (key === "\x1b[B") at = Math.min(all.length, at + 1);
            else if (key === "\r" && at === all.length || key === "\x1b") { dialog = null; print("\x1b[2J\x1b[H"); done(key === "\r" ? [...on] : []); return; } else if (/^[\r ]$/.test(key)) { if (!on.delete(all[at])) on.add(all[at]); }
            draw();
        };
    });
}

/** A screen of its own that waits for Enter, with whatever is typed there until then. */
function page(text) {
    shows(text);
    return new Promise((done) => { let typed = ""; dialog = (key) => { if (key === "\r") { dialog = null; print("\x1b[2J\x1b[H"); done(typed); } else typed += key; }; });
}
/** before: what stays above it, when it was asked for in a conversation. */
async function login(before = "") {
    const all = `${before}${"▔".repeat(60)}\n  Login\n\n`, end = "\n\n  esc to cancel";
    await page(`${all}  Select login method:\n\n  ${SIGN} 1. Claude account with subscription\n    2. Anthropic Console account${end}`);
    // (between two screens there's nothing for a moment)
    await wait(200);
    // (what it says while the browser comes up looks like no question of its own, but there's a sign above it)
    shows(`${all}  Opening browser to sign in…${end}`);
    await wait(300);
    const code = await page(`${all}  Browser didn't open? Use the url below to sign in\n\n  https://example.com/sign-in\n\n  Paste code here if prompted >${end}`);
    signed = code === "1234";
    journal({ signed });
    if (signed) fs.writeFileSync(signedIn, "");
    if (signed) { await page(`${all}  Login successful. Press Enter to continue…`); journal({ went: true }); }
}

// ---------- turns ----------
const queue = [];
let turn = null;
let deaf = false, menu = null;
function got(text) { if (text === "/login") { void login(`● Bash(git log --oneline)\n  ⎿  0a99ddd Something from before\n\n${SIGN} /login\n\n`).then(() => { if (!signed) print("Not logged in · run /login"); }); return; } if (deaf) { deaf = false; journal({ lost: text }); return; } journal({ comes: text, during: !!turn }); queue.push(text); if (!turn) void run(); }
let calls = 0;
async function mcp(name, input) {
    const r = await fetch(server.url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: known(server.headers.Authorization) }, body: JSON.stringify({ jsonrpc: "2.0", id: ++calls, method: "tools/call", params: { name, arguments: input } }) });
    const { result } = await r.json();
    journal({ tool: name, input, failed: !!result.isError, text: result.content[0].text });
    return result.content[0].text;
}
async function tool(name, input, act) {
    const id = randomUUID();
    notes("assistant", [{ type: "tool_use", id, name, input }]);
    await hook("PreToolUse", { tool_name: name, tool_input: input, tool_use_id: id });
    notes("user", [{ type: "tool_result", tool_use_id: id, content: await act() ?? "" }]);
    await hook("PostToolUse", { tool_name: name, tool_input: input, tool_use_id: id });
    await over(id, name, input);
}
/** All that it had asked for is over, however that ended. */
const over = (tool_use_id, tool_name, tool_input) => hook("PostToolBatch", { tool_calls: [{ tool_name, tool_input, tool_use_id, tool_response: "" }] });
/** What it writes is told as it's written: a line at a time, and which of them is the last one. on: a tool follows. */
async function writes(text, { whole = true, on = false } = {}) {
    await told;
    await wait(ran + 350 - Date.now());
    const message = randomUUID(), pieces = text.match(/[^\n]*\n|[^\n]+$/g) ?? [""], tell = (i) => hook("MessageDisplay", { turn_id: "1", message_id: message, index: i, final: whole && i === pieces.length - 1, delta: pieces[i] });
    for (let i = 0; i < pieces.length - 1; i++) await tell(i);
    if (on) end = () => tell(pieces.length - 1); else await tell(pieces.length - 1);
    notes("assistant", [{ type: "text", text }]);
    print(text);
}
const left = [], timers = [];
const TOOLS = ["say", "post", "tool", "sh", "busy", "block", "denied", "run", "write", "hurry"];
async function run() {
    turn = {};
    let last = chat ? "" : ".", read = 0;
    while (queue.length && !turn.stop) {
        const text = queue.shift();
        const said = await hook("UserPromptSubmit", { prompt: text });
        if (said.continue === false) { journal({ refused: text }); continue; }
        if (said.decision === "block") {
            journal({ refused: text });
            // (the real one puts it back into its box a moment later, and that's nowhere in its documentation)
            setTimeout(() => { box = text + box; draws(); }, 200);
            continue;
        }
        read++;
        notes("user", text, { origin: { kind: "human" } });
        journal({ got: text });
        print(`> ${text}`);
        if (!signed) { turn = null; print("Not logged in · run /login"); await hook("StopFailure", { error: "authentication_failed" }); if (queue.length) void run(); return; }
        const all = news(text).split("\n").map((line) => /^!(\w+) ?(.*)$/.exec(line.trim()) ?? []);
        for (const [i, [, order, rest = ""]] of all.entries()) {
            if (!order || turn.stop) continue;
            const [a, b, ...more] = rest.split(" ");
            if (order === "say") await tool("mcp__agorable__say", { text: rest }, () => mcp("say", { text: rest }));
            if (order === "post") await tool("mcp__agorable__post", {}, () => mcp("post", { room: a, last_seen: Number(b), text: more.join(" ") }));
            if (order === "use") await uses({ ...Object.fromEntries(Object.entries(its).filter(([n]) => may.has(n))), ...besides(mcpServers) }, a, b, JSON.parse(more.join(" ") || "{}"));
            if (order === "tool") await tool(`mcp__agorable__${a}`, {}, () => mcp(a, JSON.parse([b, ...more].join(" ") || "{}")));
            if (order === "sh") await tool("Bash", { command: rest }, async () => { const r = spawnSync(rest, { shell: true, encoding: "utf8" }); journal({ sh: rest, code: r.status, out: r.stdout.trim(), err: r.stderr.trim() }); return r.stdout.trim(); });
            if (order === "text") await writes(last = rest.replaceAll("\\n", "\n"), { on: TOOLS.includes(all[i + 1]?.[1]) });
            if (order === "half") { await writes(`${rest.replaceAll("\\n", "\n")}\n`, { whole: false }); while (!turn.stop) await wait(30); }
            if (order === "model") { now = runsOn(a); await hook("PostModelSwitch", { to_model: now.model, source: "picker" }); }
            if (order === "effort") now.effort = a;
            if (order === "title") process.stdout.write(`\x1b]0;◐ ${rest}\x07`);
            if (order === "deaf") deaf = true;
            // (as a whole program is when the computer has far too much to do)
            if (order === "freeze") setTimeout(() => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, +a), 300);
            if (order === "context") fs.appendFileSync(transcript, `${JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 2, cache_creation_input_tokens: 998, cache_read_input_tokens: +a - 1500, output_tokens: 500 } } })}\n`);
            if (order === "last") last = rest;
            if (order === "later") {
                const task = { id: randomUUID().slice(0, 8), type: "shell", status: "running", description: [b, ...more].join(" "), command: b ? "count" : "" };
                left.push(task);
                if (+a) setTimeout(() => { left.splice(left.indexOf(task), 1); queue.push(`<task-notification>${task.description}: it's done</task-notification>`); if (!turn) void run(); }, +a);
            }
            if (order === "timer") timers.push({ id: randomUUID().slice(0, 8), schedule: "20 8 30 12 *", recurring: false, prompt: "The tea", next_fire_at: +a });
            if (order === "odd") journal({ odd: await page(rest) });
            if (order === "wide") { journal({ wide: process.stdout.columns }); print(`${"─".repeat(process.stdout.columns - 9)}its end`); }
            if (order === "busy") await tool("Bash", { command: "sleep", description: "Wait a little" }, async () => { for (let t = +a; t > 0 && !turn.stop; t -= 50) await wait(50); });
            if (order === "block") {
                const about = { tool_name: "Bash", tool_input: { command: rest }, tool_use_id: randomUUID() };
                await hook("PreToolUse", about);
                await hook("PermissionDenied", { ...about, reason: "[Something Risky]" });
                await over(about.tool_use_id, "Bash", about.tool_input);
            }
            if (order === "denied") {
                const id = randomUUID();
                await hook("PreToolUse", { tool_name: "Bash", tool_input: { command: rest }, tool_use_id: id });
                await over(id, "Bash", { command: rest });
            }
            if (order === "thinks") for (let t = +a; t > 0 && !turn.stop; t -= 50) await wait(50);
            if (["run", "write", "hurry"].includes(order)) {
                const name = order === "write" ? "Write" : "Bash", input = order !== "write" ? { command: rest } : { file_path: a, content: [b, ...more].join(" ") }, id = randomUUID(), gone = new AbortController();
                await hook("PreToolUse", { tool_name: name, tool_input: input, tool_use_id: id });
                const said = await Promise.race([
                    hook("PermissionRequest", { tool_name: name, tool_input: input, permission_suggestions: [{ type: "addRules", rules: [{ toolName: "Bash", ruleContent: rest }], behavior: "allow", destination: "localSettings" }] }, gone.signal).then((r) => (r.hookSpecificOutput ? { by: "hook", ...r.hookSpecificOutput.decision } : new Promise(() => {}))),
                    choose(`Bash command\n\n  ${rest}\n\n${order === "hurry" ? "Claude Code will automatically block this request in 0:05\n" : ""}Do you want to proceed?`, ["1. Yes", "2. No"], 0, order === "hurry" ? 3000 : 0).then((o) => ({ by: "keys", behavior: /Yes/.test(o) ? "allow" : "deny" })),
                ]);
                if (dialog) { dialog = null; print("\x1b[2J\x1b[H"); }
                gone.abort();
                journal({ ran: rest, ...said });
                if (said.behavior === "allow") await hook("PostToolUse", { tool_name: name, tool_input: input, tool_use_id: id });
                await over(id, name, input);
            }
            if (order === "menu") menu = rest.split(",");
            if (order === "ask") {
                turn.asks = new AbortController();
                const r = await ask(rest, turn.asks.signal);
                journal({ asked: rest, ...r });
                if (turn.stop) continue;
                if (r.wrong) { turn = null; print(`API Error: ${r.status} ${r.wrong}`); await hook("StopFailure", { error: r.status === 400 ? "invalid_request" : r.status >= 500 ? "server_error" : "unknown" }); return; }
                await writes(last = r.text, { on: TOOLS.includes(all[i + 1]?.[1]) });
            }
            if (order === "fail") { turn = null; await hook("StopFailure", { error: a }); return; }
        }
        if (chat && !last && !turn.stop) await writes(last = `You said: ${news(text)}`);
    }
    await told;
    const stopped = turn.stop;
    turn = null;
    // (nothing began then, so nothing ends)
    if (!read && !stopped) { if (queue.length) void run(); return; }
    if (stopped) await hook("Interrupt", { source: "user" }); else { if (!chat) print(last); await hook("Stop", { last_assistant_message: last, background_tasks: left, session_crons: timers }); }
    if (menu) { const all = menu; menu = null; void choose("Which one?\n", all.map((o, i) => `${i + 1}. ${o}`)).then((chose) => journal({ chose })); }
    if (queue.length) void run();
}

// ---------- the beginning ----------
const token = randomUUID(), inbox = process.platform === "win32" ? `\\\\.\\pipe\\pretend-${randomUUID()}` : path.join(os.tmpdir(), `pretend-${randomUUID().slice(0, 8)}.sock`);
if (process.env.PRETEND_ENDS) process.exit(3);
if (process.env.PRETEND_SIGNED === "fresh") { await page("Welcome to Claude Code\n\n Let's get started.\n\n Choose the text style that looks best with your terminal\n\n ❯ ✔ Auto (match terminal)\n     Dark mode\n\n ↑/↓ to navigate · enter to continue"); await login(); }
if (process.env.PRETEND_TRUST !== "known") {
    const said = await choose(`Trust this folder?\n\n${process.cwd()}\n`, ["No, exit", "Yes, I trust this folder"]);
    journal({ trust: said });
    if (/^No/.test(said)) { print("Claude Code didn't start because this folder isn't trusted."); process.exit(1); }
}
// (what somebody has put into the folder for it, unless it was told that it may start all of that. What's said to that is kept in there)
const KEPT = path.join(".claude", "settings.local.json"), read = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } }, its = read(".mcp.json").mcpServers ?? {}, may = new Set(settings.enableAllProjectMcpServers ? Object.keys(its) : read(KEPT).enabledMcpjsonServers), not = new Set(read(KEPT).disabledMcpjsonServers);
const asked = Object.keys(its).filter((n) => !may.has(n) && !not.has(n));
if (asked.length) {
    journal({ found: asked });
    const MAY = "MCP servers may execute code or access system resources. All tool calls require approval.", yes = asked.length > 1 ? await ticks(`  ${asked.length} new MCP servers found in this project\n  Select any you wish to enable.\n\n  ${MAY}\n`, asked)
        : /^Continue/.test(await choose(`  New MCP server found in this project: ${asked[0]}\n\n  ${MAY}\n`, ["Use this MCP server", "Use this and all future MCP servers in this project", "Continue without using this MCP server"], 2, 0, "  ")) ? [] : asked;
    for (const n of asked) (yes.includes(n) ? may : not).add(n);
    fs.mkdirSync(".claude", { recursive: true });
    fs.writeFileSync(KEPT, JSON.stringify({ enabledMcpjsonServers: [...may], disabledMcpjsonServers: [...not] }));
}
if (process.env.PRETEND_QUESTION) journal({ chose: await choose("Resume this conversation?\n\nIt would use about 12% of your limit.\n", ["1. Resume", "2. Start a new conversation"]) });
if (mode === "bypassPermissions" && !settings.skipDangerousModePermissionPrompt) {
    const said = await choose("WARNING: Claude Code running in Bypass Permissions mode\n\nBy proceeding, you accept all responsibility.\n", ["No, exit", "Yes, I accept"]);
    journal({ unchecked: said });
    if (/^No/.test(said)) process.exit(1);
}
net.createServer((s) => {
    let text = "", ok = false;
    s.on("error", () => {});
    s.on("data", (d) => {
        text += d;
        for (let i; (i = text.indexOf("\n")) >= 0; text = text.slice(i + 1)) {
            const m = JSON.parse(text.slice(0, i));
            if (m.type === "auth") { ok = m.token === token; if (!ok) s.destroy(); } else if (ok && m.type === "user") got(m.message.content);
        }
    });
}).listen(inbox, () => { on = true; if (process.env.PRETEND_SLOW) slow = Date.now() + Number(process.env.PRETEND_SLOW); print("Claude Code, pretending"); process.stdout.write("\x1b]0;✳ Claude Code\x07"); journal({ args, pid: process.pid, alwaysLoad: !!server.alwaysLoad, cwd: process.cwd(), config, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(TRY_|ANTHROPIC_|API_|CLAUDE_CODE_|DISABLE_|PRETEND_IS$)/.test(k))), instructions: fs.readFileSync(option(args.includes("--system-prompt-file") ? "--system-prompt-file" : "--append-system-prompt-file"), "utf8") }); void hook("SessionStart", { source: resumed ? "resume" : "startup" }); });
