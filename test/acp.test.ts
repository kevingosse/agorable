// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The programs that extensions bring for assistants and chats to run on: what a real one said when it was tried (GitHub Copilot 1.0.129,
// with a small model of this computer), and all the rest on a stand-in.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { asRunsOn, decided, fresh, isOurs, means, pick, trimmed, wonders } from "../src/core/acp.ts";
import type { Known, Message } from "../src/core/acp.ts";
import type { Harness, Report } from "../src/core/harness.ts";
import { Terminals } from "../src/core/terminals.ts";
import { TOOLS } from "../src/core/tools.ts";
import type { Permissions } from "../src/shared/types.ts";
import { crashing } from "./crashing.ts";
import { agora, extension, folder, fromGuide, keeperWith, port, runs, until } from "./help.ts";
import { adds, linesOf, RUNS, standIn, used, works } from "./others.ts";
import { serves } from "./pretend-mcp.ts";

const NOVA = { name: "Nova", icon: "prompt", what: "Assistants and chats can run on Nova.", runsOn: { command: ["node", standIn("acp")], plan: "Your Nova plan", site: "https://example.com/nova", reads: ["NOVA.md"], config: "NOVA_HOME", levels: { ask: { set: { mode: "Careful" } }, edits: { set: { mode: "quick" } }, auto: { args: ["--judge"], env: { MY_LEVEL: "auto" }, set: { how: "Free", loud: true } }, never: { set: { mode: "Free" } } } } };
const its = { info: { id: "nova", program: "Nova" }, keys: { stop: "\x1b", enter: "\r" } } as unknown as Harness;
type Entry = Record<string, any>;

/** Agorable with that extension, and nothing else to run on. */
async function begin({ runsOn = {}, acp = {}, env = {}, ...o }: { runsOn?: object; acp?: object } & Parameters<typeof agora>[0] = {}) {
    const home = folder();
    extension(home, "nova", { "extension.json": { ...NOVA, runsOn: { ...NOVA.runsOn, ...runsOn } } });
    const t = await agora({ on: [], home, env: { PRETEND_ACP: JSON.stringify(acp), ...env }, ...o });
    t.turnOn("nova");
    await until(() => t.a.harnesses.some((h) => h.id === "nova"));
    return { ...t, all: () => t.entries() as unknown as Entry[], hatch: (more: object = {}) => t.a.hatch({ name: "Boo", ...more }), chat: (text: string) => `chat:${t.a.begins(text, [], { harness: "nova" })}`, [Symbol.asyncDispose]: () => t[Symbol.asyncDispose]() };
}

test("what's run with Node is Agorable, and nothing that it starts can tell; and when it means to start Node again, it does", () => {
    const lib = path.join(import.meta.dirname, "../resources/extension/node.cjs"), run = (words: string): string => execFileSync(process.execPath, ["-r", lib, "-e", words], { encoding: "utf8", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }).trim();
    const all = `const { spawnSync, execFile, spawn } = require("child_process"), { promisify } = require("util"), is = ["-p", "process.env.ELECTRON_RUN_AS_NODE + process.env.MINE"];`;
    assert.equal(run(`${all} console.log(process.env.ELECTRON_RUN_AS_NODE, String(spawnSync(process.execPath, is).stdout).trim(), String(spawnSync(process.execPath, is, { env: { MINE: "!" } }).stdout).trim())`), "undefined 1undefined 1!");
    assert.equal(run(`${all} promisify(execFile)(process.execPath, is, { env: { MINE: "!" } }).then((r) => console.log(JSON.stringify(r)))`), '{"stdout":"1!\\n","stderr":""}');
    assert.equal(run(`${all} spawn(process.execPath, { stdio: ["pipe", "inherit", "inherit"] }).stdin.end("console.log(process.env.ELECTRON_RUN_AS_NODE)")`), "1");
    const [file, args] = process.platform === "win32" ? ["cmd.exe", '["/d", "/c", "set ELECTRON & set MINE"]'] : ["sh", '["-c", "env | grep ELECTRON; env | grep MINE"]'];
    assert.equal(run(`${all} console.log(String(spawnSync("${file}", ${args}, { env: { ...process.env, MINE: "2" } }).stdout).trim())`), "MINE=2");
});

// ---------- what's told and asked ----------

const at = (cwd: string): Known => Object.assign(fresh(cwd, (c, options = []) => isOurs(c, options, TOOLS)), { on: true, turn: 1 }), CAKE = { own: "D:\\own", cwd: "D:\\cake", permissions: "ask" as Permissions };
/** What the user sees when it asks about that. */
const shown = (toolCall: object, cwd = "D:\\cake") => { const { seen: { what, detail, change }, said } = wonders({ toolCall: { toolCallId: "x", ...toolCall } }, at(cwd), { ...CAKE, cwd }); return [what, detail, ...(change ? [change.before, change.after] : []), ...(said ? [said] : [])]; };

test("what a real one tells, and what it asks", () => {
    const k = at("D:\\cake"), told: Report[] = [], asked: ReturnType<typeof wonders>[] = [];
    for (const { method, params } of linesOf<Message>("acp", "copilot")) if (method === "session/update") told.push(...means(params.update as Record<string, unknown>, k)); else asked.push(wonders(params, k, CAKE));
    assert.deepEqual(told.flatMap((r) => (r.is === "tool" ? [r.what] : [])), ["Reading list.txt", "Writing in list.txt", null], "nobody needs to know that it uses Agorable's own tools: what they do is seen");
    assert.equal(told.filter((r) => r.is === "tool-over").length, 3);
    const writes = told.filter((r) => r.is === "writes");
    assert.deepEqual([new Set(writes.map((r) => r.id)).size, writes.map((r) => r.text).join("")], [1, "The updated list now includes:\n- eggs\n- milk\n- bread"]);
    assert.ok(!told.some((r) => r.is === "titled"), "its words for all of this are what it was told first, and that's Agorable's");
    const [edit, say] = asked;
    assert.deepEqual([edit!.seen, edit!.said, edit!.always!.name], [{ what: "Change a file", detail: "D:\\cake\\list.txt", change: { before: "milk", after: "milk\nbread" } }, null, "Always allow"]);
    assert.deepEqual([say!.ours, say!.said], [true, "yes"], "it only says whose tool that is when it begins");
});

test("all that it was told before is over when it goes on", () => {
    const k = fresh("D:\\cake");
    assert.deepEqual(linesOf<Message>("acp", "copilot-again").flatMap((m) => means(m.params.update as Record<string, unknown>, k)), []);
});

test("a message is over when it does something, whether it has a name or not, and what it writes about a stop isn't one", () => {
    const k = at("/"), say = (text: string, messageId?: string): Report[] => means({ sessionUpdate: "agent_message_chunk", content: { type: "text", text }, ...(messageId ? { messageId } : {}) }, k), ids = (all: Report[]): string[] => all.flatMap((r) => (r.is === "writes" ? [r.id] : []));
    const one = ids([...say("I'll "), ...say("look.")]);
    means({ sessionUpdate: "tool_call", toolCallId: "a", title: "ls", kind: "execute", rawInput: { command: "ls" } }, k);
    const two = ids(say("Nothing there.")), [three, four] = [ids(say("Hm.", "m1")), ids(say("Well.", "m2"))];
    assert.equal(one[0], one[1]);
    assert.equal(new Set([one[0], two[0], three[0], four[0]]).size, 4);
    assert.equal(k.last, "Well.");
    k.halted = true;
    assert.deepEqual(say("Info: cancelled"), []);
});

test("all that a yes is about is shown, whatever it calls that", () => {
    const D = "D:\\cake\\", diff = (name: string, oldText: string | null, newText: string) => ({ type: "diff", path: D + name, oldText, newText }), text = (t: string) => ({ type: "content", content: { type: "text", text: t } }), all = Array.from({ length: 30 }, (_, i) => `line ${i}`);
    for (const [call, is] of [
        [{ title: "`npm test`", kind: "execute", rawInput: { command: "npm test", description: "Runs the tests" } }, ["Run a command", "npm test"]],
        [{ title: "npm test", kind: "execute", rawInput: { command: ["bash", "-lc", "npm test"], cwd: "D:\\elsewhere", timeout: 5 } }, ["Run a command", "bash -lc npm test\ncwd: D:\\elsewhere\ntimeout: 5"]],
        [{ title: "rm -rf cake", kind: "execute", content: [text("[in: D:\\]")] }, ["Run a command", "rm -rf cake\n[in: D:\\]"]],
        // (which programs those are can be read in the command, unless there are others)
        [{ title: "both", kind: "execute", rawInput: { command: "npm test && ls", commands: ["npm", "ls"] } }, ["Run a command", "npm test && ls"]],
        [{ title: "both", kind: "execute", rawInput: { command: "npm test", then: ["npm", "ls"] } }, ["Run a command", 'npm test\nthen: ["npm","ls"]']],
        [{ title: "notes", kind: "edit", content: [diff("a.txt", null, "eggs")] }, ["Write a file", `${D}a.txt`, "", "eggs"]],
        // (some give all of the file, before and after)
        [{ title: "notes", kind: "edit", content: [diff("a.txt", all.join("\n"), all.map((l) => (l === "line 15" ? "cake" : l)).join("\n"))] }, ["Change a file", `${D}a.txt`, "…\nline 13\nline 14\nline 15\nline 16\nline 17\n…", "…\nline 13\nline 14\ncake\nline 16\nline 17\n…"]],
        [{ title: "both", kind: "edit", content: [diff("a.txt", "1", "2"), diff("b.txt", null, "3")] }, ["Change 2 files", `${D}a.txt\n${D}b.txt`, "a.txt:\n1\n\nb.txt:\n", "a.txt:\n2\n\nb.txt:\n3"]],
        [{ title: "Write", kind: "edit", rawInput: { file_path: `${D}c.txt`, content: "one", mode: "0777" } }, ["Change a file", `${D}c.txt\nmode: 0777`, "", "one"]],
        [{ title: "gone", kind: "delete", rawInput: { path: `${D}c.txt`, recursive: true } }, ["Delete a file", `path: ${D}c.txt\nrecursive: true`]],
        [{ title: "moved", kind: "move", rawInput: { source: `${D}c.txt`, destination: "F:\\c.txt" } }, ["Move a file", `source: ${D}c.txt\ndestination: F:\\c.txt`]],
        [{ title: "Fetch", kind: "fetch", rawInput: { url: "https://a.example/x", prompt: "What's there?" } }, ["Read a web page", "https://a.example/x\nprompt: What's there?"]],
        [{ title: "shopping_add", kind: "other", rawInput: { what: "eggs" } }, ["Use shopping add", '{"what":"eggs"}']],
        [{ title: "Add eggs to the list", kind: "other", rawInput: { what: "eggs" } }, ["Add eggs to the list", '{"what":"eggs"}']],
        [{ title: "Do all of this:\nfirst that\nthen this" }, ["Go on with this", "Do all of this:\nfirst that\nthen this"]],
        [{}, ["Use one of its tools", ""]],
    ] as const) assert.deepEqual(shown(call), is, JSON.stringify(call).slice(0, 100));
    assert.deepEqual(trimmed("a\nb", "a\nb"), ["a\nb", "a\nb"]);
});

test("Agorable's own tools are known by their name, and only when nothing else is in there", () => {
    const always = (...names: string[]) => names.map((name) => ({ kind: "allow_always", name })), gemini = always('Allow all "agorable" server tools for this session', 'Allow tool "say" for this session');
    for (const [title, input, options, is] of [
        ["agorable-say", { text: "Hi" }, [], true], ["mcp__agorable__make_room", { name: "Kitchen" }, [], true], ["agorable: read_messages", {}, [], true], ["say (agorable MCP Server)", {}, [], true], ["Use the MCP tool say from agorable", {}, [], true],
        // (Gemini has what's said in there, and only its answers say whose tool it is)
        ["say(text: Hello)", {}, gemini, true], ["say(text: Hello)", {}, [], false], ["say(text: Hello)", {}, always('Allow all "bakery" server tools for this session', 'Allow tool "say" for this session'), false],
        ["say", { text: "Hi" }, [], false], ["agorable", {}, [], false], ["agorable-say and then delete all", {}, [], false], ["bakery-agorable-say", {}, [], false], ["agorable-say", { command: "rm -rf /" }, [], false],
        ["agorable-say", { server: "agorable", tool: "say", arguments: { text: "Hi" } }, [], true],
    ] as const) assert.equal(isOurs({ kind: "other", titles: [title], input }, [...options], TOOLS), is, title);
    for (const kind of ["execute", "edit", "delete", "move"]) assert.equal(isOurs({ kind, titles: ["agorable-say"], input: {} }, [], TOOLS), false);
});

test("what's a yes or a no without asking", () => {
    const dir = folder(), [own, cwd, reads, out] = ["own", "work", "files", "out"].map((d) => path.join(dir, d)) as [string, string, string, string], hidden = [path.join(cwd, "door.json")], guarded = [path.join(own, "allowed.json")];
    for (const d of [own, cwd, reads, out]) fs.mkdirSync(d);
    for (const f of [...hidden, ...guarded]) fs.writeFileSync(f, "{}");
    // (a link in its folder that leads somewhere else)
    fs.symlinkSync(out, path.join(cwd, "link"), "junction");
    const says = (kind: string, permissions: Permissions, ...files: string[]): string | null => decided({ kind, input: {}, files, diffs: [] }, { own, cwd, reads: [reads], permissions, hidden, guarded });
    const mine = path.join(own, "a"), there = path.join(cwd, "a"), far = path.join(out, "a");
    assert.deepEqual((["ask", "edits", "auto", "never"] as const).map((p) => [says("edit", p, mine), says("edit", p, there), says("edit", p, far), says("execute", p, there)]), [["yes", null, null, null], ["yes", "yes", null, null], ["yes", "yes", null, null], ["yes", "yes", "yes", "yes"]]);
    assert.equal(says("edit", "edits", there, far), null, "one of them is enough");
    assert.equal(says("edit", "edits", path.join(cwd, "link", "a")), null);
    assert.equal(says("delete", "edits", there), "yes");
    assert.equal(says("move", "edits", there), null, "it may go anywhere");
    assert.equal(says("edit", "edits"), null, "it doesn't say where");
    assert.deepEqual(["~/a", "$HOME/a", "https://a.example/a", "%TEMP%\\a"].map((f) => says("edit", "edits", f)), [null, null, null, null], "nobody knows where that is");
    assert.deepEqual([says("read", "ask", there), says("read", "ask", path.join(reads, "a")), says("read", "ask", far), says("search", "ask", own)], ["yes", "yes", null, "yes"]);
    // (whatever they've agreed to: those are Agorable's own)
    assert.deepEqual([says("read", "never", hidden[0]!), says("edit", "never", guarded[0]!), says("read", "ask", guarded[0]!), says("search", "ask", cwd)], ["no", "no", "yes", null]);
    // (what's changed is also said in what it gives its tool)
    assert.equal(decided({ kind: "edit", input: { file_path: far }, files: [there], diffs: [] }, { own, cwd, permissions: "edits" }), null);
    assert.equal(decided({ kind: "edit", input: { file_path: "a", content: "x" }, files: [], diffs: [] }, { own, cwd, permissions: "edits" }), "yes");
    // (what programs go by, and a task that asks first: there's no folder of its own then)
    assert.deepEqual([[own, "auto"], [cwd, "edits"]].map(([d, permissions]) => says("edit", permissions as Permissions, path.join(d!, ".git", "config"))), [null, null]);
    assert.deepEqual((["ask", "edits"] as const).map((permissions) => decided({ kind: "edit", input: {}, files: [path.join(cwd, "a")], diffs: [] }, { cwd, permissions })), [null, "yes"]);
    fs.rmSync(dir, { recursive: true, force: true });
});

test("which of its answers is meant", () => {
    const all = [["once", "allow_once", "Allow"], ["server", "allow_always", 'Allow all "x" server tools for this session'], ["tool", "allow_always", 'Allow tool "y" for this session'], ["good", "allow_always", "Allow in all future sessions"], ["no", "reject_once", "No"], ["never", "reject_always", "Never"]].map(([optionId, kind, name]) => ({ optionId, kind, name })), is = (yes: "yes" | "no" | "always", ...not: string[]): unknown => pick(all.filter((o) => !not.includes(o.optionId!)), yes)?.optionId;
    assert.deepEqual([is("yes"), is("no"), is("always")], ["once", "no", "tool"]);
    assert.deepEqual([is("yes", "once"), is("no", "no"), is("always", "tool"), is("always", "tool", "server"), is("no", "no", "never")], ["server", "never", "server", undefined, undefined], "one that would be kept for good is for them to pick in that program");
});

test("what an extension says about one, and what's wrong with that", () => {
    const dir = folder(), good = { command: ["nova", "acp"], site: "https://example.com/nova" }, wrong = (x: unknown): string => { try { asRunsOn(x, dir); return ""; } catch (err) { return (err as Error).message; } };
    assert.deepEqual(asRunsOn(good, dir), { command: ["nova", "acp"], plan: "", site: "https://example.com/nova", env: {}, reads: [], config: null, levels: {} });
    for (const [x, why] of [
        [null, /goes between { and }/], [{}, /"command" says what starts it/], [{ ...good, command: "nova acp" }, /"command" is a list of texts/], [{ ...good, command: ["./nova.mjs"] }, /"\.\/nova\.mjs", and there's no such file/], [{ ...good, command: ["node", "./../x.mjs"] }, /no such file/],
        [{ ...good, site: "example.com" }, /"site" is where to get it/], [{ ...good, levels: { asks: {} } }, /"levels" has "asks"\. It can have: ask, edits, auto, never/], [{ ...good, levels: { ask: { mode: "x" } } }, /"ask" has "mode"\. It can have: args, env, set/], [{ ...good, levels: { ask: { set: { mode: 1 } } } }, /"mode" is set to a text/],
        [{ ...good, enviroment: {} }, /"runsOn" has "enviroment"/], [{ ...good, env: { A: 1 } }, /"env" has names, each with a text: "A" isn't one/], [{ ...good, config: "A B" }, /"config" is the name of the variable/],
    ] as const) assert.match(wrong(x), why, JSON.stringify(x));
    fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- on a stand-in ----------

await works(its, { goesOn: true, screen: false, waits: true, leaves: false, start: () => begin({ acp: { thinks: true } }) });

const started = (t: { all(): Entry[] }): Entry[] => t.all().filter((e) => e.started), prompts = (t: { all(): Entry[] }): string[][] => t.all().flatMap((e) => (e.prompt ? [e.prompt as string[]] : [])), says = (t: Awaited<ReturnType<typeof begin>>, who: string, text: string): Promise<unknown> => until(() => t.lines(who).some((l) => l.from === (who.startsWith("chat:") ? "it" : who) && l.text === text));

test("how it's started for each of the ways to ask, and what's set once it's there", async () => {
    await using t = await begin({ env: { NOVA_HOME: "D:\\usual" } });
    const theirs = path.join(t.home, "theirs"), FREE = "https://example.com/modes#free";
    fs.mkdirSync(theirs);
    await until(() => t.a.harnesses[0]!.models.length > 1);
    // (it's tried out again with that)
    const tried = t.all().length;
    t.a.set({ configs: { nova: theirs } });
    await until(() => t.all().slice(tried).some((e) => e.tried && e.env.NOVA_HOME === theirs) && t.a.harnesses[0]!.usual);
    for (const [permissions, args, level, set] of [["ask", ["--fast"], "mine", [["how", "careful"]]], ["edits", ["--fast"], "mine", [["how", "quick"]]], ["auto", ["--judge", "--fast"], "auto", [["how", FREE], ["loud", true]]], ["never", ["--fast"], "mine", [["how", FREE]]]] as const) {
        const before = t.all().length, id = t.hatch({ name: permissions, permissions, model: "nova-2-mini", options: "--fast", env: { MY_LEVEL: "mine" } });
        t.a.write(id, "!say Hello.");
        await says(t, id, "Hello.");
        const now = t.all().slice(before), [s] = now.filter((e) => e.started);
        assert.deepEqual([s!.asked, s!.options, s!.env.MY_LEVEL, s!.env.NOVA_HOME, s!.env.ELECTRON_RUN_AS_NODE], ["session/new", args, level, theirs, undefined], permissions);
        assert.deepEqual(now.filter((e) => e.set).map((e) => [e.set, e.to]), [["model", "nova-2-mini"], ...set], permissions);
        const [server] = s!.params.mcpServers;
        assert.deepEqual([s!.params.cwd, server.type, server.name, s!.params.systemPrompt], [t.a.home.folderOf(id), "http", "agorable", undefined]);
        assert.ok(server.url.startsWith(s!.env.AGORABLE_URL) && /^Bearer [0-9a-f-]{36}$/.test(server.headers[0].value));
    }
    assert.ok(!t.all().some((e) => e.tooltold && e.chose !== 0), "nobody is asked about Agorable's own tools");
});

test("what it's told about itself is in front of its first message, and never in front of a command of its own", async () => {
    await using t = await begin();
    const boo = t.hatch();
    t.a.write(boo, "/compact");
    await until(() => prompts(t).length === 1);
    t.a.write(boo, "!say one");
    await says(t, boo, "one");
    t.a.write(boo, "!say two");
    await says(t, boo, "two");
    const [compact, one, two] = prompts(t);
    assert.deepEqual([compact, two, one!.length, one![1]], [["/compact"], ["!say two"], 2, "!say one"]);
    assert.match(one![0]!, /^<agorable>\nWhat's in here is from Agorable, the app that you run in, and not from the user\.[\s\S]*You are Boo, an assistant in Agorable[\s\S]*<\/agorable>$/);
    // (after a restart it isn't sure that it still knows)
    t.a.stop(boo);
    await until(() => !t.a.awake.has(boo));
    t.a.write(boo, "!say three");
    await says(t, boo, "three");
    assert.equal(prompts(t).at(-1)!.length, 2);
});

test("one that has a place for that gets it there, and finds words for what a chat is about", async () => {
    await using t = await begin({ acp: { apart: true } });
    const chat = t.chat("!title Plum cake\n!text Take ten plums.");
    await says(t, chat, "Take ten plums.");
    const { mode, content } = started(t)[0]!.params.systemPrompt;
    assert.deepEqual([mode, content[0].type, /Agorable/.test(content[0].text), prompts(t)[0]!.length], ["append", "text", true, 1]);
    await until(() => t.a.chats.get(chat.slice(5)).title === "Plum cake");
});

test("without a place for that, its words for a chat would be about what it was told first: they aren't used", async () => {
    await using t = await begin();
    const chat = t.chat("!title Plum cake\n!text Take ten plums.");
    await says(t, chat, "Take ten plums.");
    await t.idle(chat);
    assert.notEqual(t.a.chats.get(chat.slice(5)).title, "Plum cake");
});

test("one that only knows tools that it starts itself has Agorable's too", async () => {
    await using t = await begin({ acp: { stdio: true } });
    const boo = t.hatch();
    t.a.write(boo, '!say From over here.\n!tool people {}\n!tool post {"room":"x","last_seen":0,"text":"y"}\n!tool nothing {}');
    await says(t, boo, "From over here.");
    // (that one isn't Agorable's, whatever it's called)
    const q = await until(() => t.a.live(boo).ask);
    assert.equal(q.what, "Use nothing");
    t.a.answer(boo, q.id, "yes");
    const used = await until(() => { const all = t.all().filter((e) => e.tool); return all.length === 4 && all; });
    assert.deepEqual(used.map((e) => [e.tool, e.failed]), [["say", false], ["people", false], ["post", true], ["nothing", true]]);
    const [server] = started(t)[0]!.params.mcpServers;
    assert.deepEqual([server.args.at(-1), server.type, server.env.map((e: { name: string }) => e.name)], ["mcp", undefined, ["ELECTRON_RUN_AS_NODE", "AGORABLE_URL", "AGORABLE_KEY"]]);
});

test("and those that the user has given it, wherever they are", async () => {
    const far = await serves({ key: "s3cret", session: true, sse: true }), newer = await serves({ newer: true });
    try {
        await using t = await begin({ acp: { stdio: true } });
        const servers = [t.a.keepServer(adds("Shop", { at: far.at, with: { Authorization: null } }), { Authorization: "s3cret" }), t.a.keepServer(adds("Newer", { at: newer.at })), t.a.keepServer(adds("Files", { runs: RUNS }))];
        await until(() => t.a.snapshot().servers.every((s) => s.tools));
        const boo = t.hatch({ servers });
        t.a.write(boo, '!use shop echo {"text":"Hi"}\n!use files echo {"text":"Here"}\n!use newer echo {"text":"Hi"}\n!say Done.');
        await says(t, boo, "Done.");
        assert.deepEqual(used(t), [["shop", "Echo: Hi"], ["files", "Echo: Here"], ["newer", "Method not found"]], "that one is older than the server");
    } finally { await far.close(); await newer.close(); }
});

test("an older one: it has modes and models, and no list of options", async () => {
    await using t = await begin({ acp: { old: true }, runsOn: { levels: { ask: { set: { mode: "careful" } } } } });
    assert.deepEqual((await until(() => { const m = t.a.harnesses[0]!.models; return m.length > 1 && m; })).map((m) => m.id), ["nova-2", "nova-2-mini"], "what it calls default is what it does by itself");
    const boo = t.hatch({ model: "nova-2" });
    t.a.write(boo, "!say Hello.");
    await says(t, boo, "Hello.");
    assert.deepEqual(t.all().filter((e) => e.set).map((e) => [e.set, e.to]), [["session/set_mode", "careful"], ["session/set_model", "nova-2"], ["session/set_mode", "careful"]], "the first of them is when it was tried out");
});

test("what it's to be told isn't there: nobody runs on it as if it was", async () => {
    await using t = await begin({ runsOn: { levels: { ask: {}, never: { set: { mode: "bold" } } } } });
    const boo = t.hatch({ permissions: "never" });
    t.a.wake(boo);
    await until(() => t.lines(boo).some((l) => /Nova couldn't start: it has no "bold" for "mode"\. It has: careful, quick, https/.test(l.text)));
});

test("nobody there can decide what looks risky: then it's asked", async () => {
    await using t = await begin({ runsOn: { levels: { ask: { set: { mode: "careful" } }, edits: { set: { mode: "quick" } } } } });
    assert.equal(t.a.harnesses[0]!.judges, false);
    const boo = t.hatch({ permissions: "auto" });
    t.a.write(boo, "!run echo hello\n!say Done.");
    const q = await until(() => t.a.live(boo).ask);
    assert.deepEqual([q.detail, q.says, t.a.live(boo).permissions, t.all().findLast((e) => e.set)!.to], ["echo hello", "Always allow echo", "edits", "quick"]);
    t.a.answer(boo, q.id, "yes");
    await says(t, boo, "Done.");
});

test("it goes on with a conversation, the way it can", async () => {
    await using t = await begin({ acp: { again: "resume" } });
    const boo = t.hatch();
    t.a.write(boo, "!say one");
    await says(t, boo, "one");
    await t.idle(boo);
    await using u = await t.again();
    await until(() => u.a.live(boo).status === "idle");
    const [first, second] = (u.entries() as unknown as Entry[]).filter((e) => e.started);
    assert.deepEqual([first!.asked, second!.asked], ["session/new", "session/resume"]);
});

test("one that can't go on: an assistant begins again, and a chat gets all that was said", async () => {
    await using t = await begin({ acp: { again: null } });
    const chat = t.chat("!text Take ten plums."), boo = t.hatch();
    await says(t, chat, "Take ten plums.");
    t.a.awake.get(chat)!.stop();
    await until(() => !t.a.awake.has(chat));
    t.a.write(chat, "And how many eggs?");
    await until(() => t.lines(chat).some((l) => /And how many eggs\?$/.test(l.text) && l.from === "it"));
    assert.match(prompts(t).at(-1)!.join("\n"), /Take ten plums\.[\s\S]*And how many eggs\?/);
    t.a.write(boo, "!say one");
    await says(t, boo, "one");
    await t.idle(boo);
    await using u = await t.again();
    await until(() => u.lines(boo).filter((l) => l.turn === "up").length === 2);
    await until(() => u.a.live(boo).status === "idle");
    assert.ok(started({ all: () => u.entries() as unknown as Entry[] }).every((e) => e.asked === "session/new"));
});

test("the example of the guide, and what's wrong in the levels that aren't tried is in its log", async () => {
    process.env.AGORABLE_GOOSE = standIn("acp");
    try {
        await using t = await agora({ on: [], env: { PRETEND_ACP: "{}" } });
        fromGuide(t.home, "goose");
        const goose = await until(() => t.a.extensions.list().find((x) => x.id === "goose"));
        assert.deepEqual([goose.wrong, goose.runsOn], [null, { command: "goose acp", there: true, site: "https://goose-docs.ai" }]);
        t.turnOn("goose");
        await until(() => t.a.harnesses.some((h) => h.id === "goose" && h.models.length > 1));
        const tried = (t.entries() as unknown as Entry[]).find((e) => e.tried)!;
        assert.deepEqual([tried.options, tried.env.GOOSE_MODE], [["acp"], "approve"], "with what makes it ask");
        assert.match(t.a.extensions.logged("goose"), /^\S+ \S+  nova: it's cold in here$/, "nothing's wrong with it");
        extension(t.home, "goose", { "extension.json": { ...NOVA, name: "Goose", runsOn: { ...NOVA.runsOn, levels: { ask: {}, edits: { set: { mode: "edit" } }, never: { set: { yolo: true } } } } } });
        await until(() => t.a.extensions.list().find((x) => x.id === "goose")!.more.length);
        t.turnOn("goose");
        await until(() => /"edits": it has no "edit" for "mode"\. It has: careful, quick, https:.*[\s\S]*"never": it has nothing called "yolo" to set\. It has: how, model, loud\./.test(t.a.extensions.logged("goose")));
        assert.equal(t.a.extensions.list().find((x) => x.id === "goose")!.wrong, null, "the others work");
    } finally { delete process.env.AGORABLE_GOOSE; }
});

test("nobody's signed in: they pick how, in a terminal or where it opens that, and what was written is answered then", async () => {
    await using t = await begin({ env: { PRETEND_SIGNED: "out" } });
    const boo = t.hatch(), signs = async (): Promise<NonNullable<ReturnType<typeof t.a.live>["ask"]>> => { t.a.signIn(boo); return until(() => t.a.live(boo).ask); };
    t.a.write(boo, "!say Hello.");
    await until(() => t.a.live(boo).needs === "sign-in");
    assert.deepEqual([t.a.live(boo).waiting.length, t.a.live(boo).terminal], [1, false]);
    const q = await signs();
    assert.deepEqual([q.kind, q.what, q.detail, q.options], ["choice", "Sign in to Nova", "", ["In a terminal\nWith a code", "In the browser", "Not now"]], "a key isn't something that it could be given here");
    t.a.answer(boo, q.id, 2);
    await until(() => t.a.live(boo).needs === "sign-in" && !t.a.live(boo).ask);
    // in the browser, and it doesn't work out
    t.a.answer(boo, (await signs()).id, 1);
    await until(() => t.a.live(boo).needs === "browser");
    assert.deepEqual([t.a.live(boo).status, t.a.live(boo).line, t.a.live(boo).stuck], ["asking", "Signing in", false]);
    fs.writeFileSync(path.join(t.home, "journal.jsonl.signed.page"), "no");
    await until(() => t.lines(boo).some((l) => l.text === "Not signed in to Nova: They closed the page"));
    assert.equal(t.a.live(boo).needs, "sign-in");
    // in its terminal: first with a code that's too old, then as it should be
    const enter = async (key: string): Promise<void> => {
        t.a.answer(boo, (await signs()).id, 0);
        await until(() => t.a.live(boo).needs === "terminal" && t.a.live(boo).terminal);
        let seen = "";
        t.a.watch(boo, (d) => { seen += d; });
        await until(() => /Press Enter to sign in/.test(seen));
        t.a.input(boo, key);
    };
    await enter("x");
    await until(() => t.lines(boo).some((l) => /^Not signed in to Nova: .*That code is too old$/.test(l.text)));
    await until(() => t.a.live(boo).needs === "sign-in");
    await enter("\r");
    await says(t, boo, "Hello.");
    assert.deepEqual([t.a.live(boo).needs, t.a.live(boo).terminal, t.lines(boo).filter((l) => l.turn).length], [null, false, 1]);
    assert.deepEqual(t.all().filter((e) => e.login).map((e) => e.args), [["login"], ["login"]], "without what it's given otherwise");
});

test("signed in where it has opened that: it goes on by itself", async () => {
    await using t = await begin({ env: { PRETEND_SIGNED: "out" }, acp: { ways: [{ id: "browser", name: "In the browser" }] } });
    const chat = t.chat("!text Hello.");
    await until(() => t.a.live(chat).needs === "sign-in");
    t.a.signIn(chat);
    await until(() => t.a.live(chat).needs === "browser");
    fs.writeFileSync(path.join(t.home, "journal.jsonl.signed.page"), "yes");
    await says(t, chat, "Hello.");
    assert.equal(t.a.live(chat).needs, null);
    // (it's one of those that can be gone on with, although it was begun late)
    assert.ok(t.a.awake.get(chat)!.talk);
});

test("signed out in the middle: that's said, and nothing is lost", async () => {
    await using t = await begin({ env: { PRETEND_SIGNED: "later" }, acp: { ways: [] } });
    const boo = t.hatch();
    t.a.write(boo, "!say Hello.");
    await until(() => t.a.live(boo).needs === "sign-in");
    assert.ok(t.lines(boo).some((l) => l.text === "Not signed in to Nova."));
    t.a.signIn(boo);
    await until(() => t.lines(boo).some((l) => l.text === "Nova can't sign in from here. See https://example.com/nova"));
});

test("what it did goes with what it says next, however soon that comes", async () => {
    await using t = await begin({});
    const boo = t.hatch(), did = ["Running `sleep`"];
    t.a.write(boo, "!busy 20\n!text Nothing there.");
    await until(() => t.lines(boo).some((l) => l.text === "Nothing there."));
    const where = t.chat("!text I'll have a look.\n!busy 20\n!text Or there.");
    await until(() => t.lines(where).length === 3);
    await t.idle(where);
    assert.deepEqual([...t.lines(boo).slice(-1), ...t.lines(where).slice(1)].map((l) => [l.text, l.onTheWay, l.did]), [["Nothing there.", undefined, did], ["I'll have a look.", true, undefined], ["Or there.", undefined, did]]);
});

test("what's written while it works waits, and goes in one message: it never drops anything", async () => {
    await using t = await begin();
    const boo = t.hatch();
    t.a.write(boo, "!busy 700\n!say one");
    await until(() => t.a.live(boo).status === "working");
    for (const text of ["!say two", "!say three", "/compact", "!say four"]) t.a.write(boo, text);
    assert.equal(t.a.live(boo).waiting.length, 4);
    await says(t, boo, "four");
    await t.idle(boo);
    assert.deepEqual(prompts(t).slice(1), [["!say two\n\n!say three"], ["/compact"], ["!say four"]]);
    assert.ok(!t.all().some((e) => e.dropped));
});

test("it ends by itself: that's said, with why, and the next message starts it again where it was", async () => {
    await using t = await begin();
    const boo = t.hatch();
    t.a.write(boo, "!say one");
    await says(t, boo, "one");
    t.a.write(boo, "!die");
    await until(() => t.lines(boo).some((l) => l.turn === "down"));
    assert.match(t.lines(boo).at(-1)!.text, /^Nova isn't there any more: nova: it's cold in here/, "the last that it said itself");
    t.a.write(boo, "!say two");
    await says(t, boo, "two");
    assert.ok(!t.a.awake.get(boo)!.live.stuck);
});

// ---------- when Agorable is replaced ----------

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), texts = (t: { lines(where: string): { text: string }[] }, where: string): string[] => t.lines(where).map((l) => l.text);
/** What it's writing there. */
const writes = (t: Awaited<ReturnType<typeof agora>>, where: string): string | undefined => t.a.awake.get(where)?.saying?.text;
/** Those of all its processes that somebody runs on. */
const theirs = (t: { entries(): object[] }): number[] => { const all = t.entries() as Entry[]; return all.flatMap((e, i) => (e.pid && !(all.slice(i).find((x) => x.tried || x.started)?.tried) ? [e.pid as number] : [])); };

test("when Agorable is replaced it goes on with what it's at, and what it says meanwhile is neither lost nor said twice", async () => {
    const t = await begin(), boo = t.hatch(), chat = t.chat("!text One.\n!busy 900\n!text Two.\n!busy 1500\n!text Three.");
    t.a.write(boo, "!say Here.\n!busy 2500\n!say Done.");
    await until(() => writes(t, chat) === "One." && [boo, chat].every((w) => t.a.live(w).status === "working"));
    assert.deepEqual(t.a.cut(), [], "nobody would be cut off");
    await using u = await t.next(() => wait(1300));
    await until(() => u.a.live(boo).status === "working");
    assert.equal(u.a.live(boo).line, "Running `sleep`");
    await until(() => texts(u, chat).includes("Three.") && texts(u, boo).includes("Done."));
    await Promise.all([u.idle(boo), u.idle(chat)]);
    assert.deepEqual([texts(u, chat).slice(1), texts(u, boo).slice(2)], [["One.", "Two.", "Three."], ["Here.", "Done."]]);
    assert.deepEqual(u.lines(chat).slice(1).map((l) => [l.onTheWay, l.did]), [[true, undefined], [true, ["Running `sleep`"]], [undefined, ["Running `sleep`"]]]);
    // (it still knows Agorable's tools, and what it was told about itself)
    u.a.write(boo, "!say Still here.");
    u.a.chats.write(chat.slice(5), "!text And again.");
    await until(() => texts(u, boo).at(-1) === "Still here." && texts(u, chat).at(-1) === "And again.");
    const all = u.entries() as unknown as Entry[];
    assert.deepEqual([all.filter((e) => e.started).length, all.filter((e) => e.prompt).at(-1)!.prompt.length, all.filter((e) => e.left).length], [2, 1, 1], "only the one that was tried out has ended");
});

test("what it asks is still asked, also when nobody was there to hear it, and is answered once", async () => {
    const t = await begin(), [boo, pip] = [t.hatch(), t.hatch({ name: "Pip" })];
    t.a.write(boo, "!run make cake\n!say Baked.");
    t.a.write(pip, "!busy 400\n!run brew tea\n!say Brewed.");
    const before = await until(() => t.a.live(boo).ask);
    await until(() => t.a.live(pip).status === "working");
    await using u = await t.next(() => wait(900));
    const [cake, tea] = [await until(() => u.a.live(boo).ask), await until(() => u.a.live(pip).ask)];
    assert.deepEqual([cake.what, cake.detail, cake.says], [before.what, before.detail, before.says]);
    assert.deepEqual([tea.what, tea.detail], ["Run a command", "brew tea"]);
    u.a.answer(boo, cake.id, "yes");
    u.a.answer(pip, tea.id, "no");
    await until(() => texts(u, boo).at(-1) === "Baked.");
    await Promise.all([u.idle(boo), u.idle(pip)]);
    const all = u.entries() as unknown as Entry[];
    assert.deepEqual([all.filter((e) => e.ran).map((e) => `${e.ran}: ${e.yes}`).sort(), all.filter((e) => e.started).length], [["brew tea: false", "make cake: true"], 2]);
});

test("what's kept for that is little, however much it has written in its turn", async () => {
    const t = await begin(), boo = t.hatch({ permissions: "never" }), much = "x".repeat(300_000);
    t.a.write(boo, `!write tea.txt ${much}\n!busy 1500\n!say Written.`);
    await until(() => t.a.live(boo).line === "Running `sleep`");
    let notes: string[] = [];
    await using u = await t.next(async () => { const x = new Terminals(() => port({ home: t.home })); notes = Object.values((await x.there).notes); await x.leave(); });
    await until(() => texts(u, boo).at(-1) === "Written.");
    const kept = notes.map((n) => (JSON.parse(n) as { is?: { joined: object } }).is?.joined).filter((x) => x).map((x) => JSON.stringify(x));
    assert.ok(kept.length === 1 && kept[0]!.includes("tea.txt") && !kept[0]!.includes(much));
});

test("when Agorable crashes, too", async () => {
    const home = folder();
    extension(home, "nova", { "extension.json": NOVA });
    const c = await crashing({ home, env: { PRETEND_ACP: "{}" }, on: [] });
    await c.does((t) => t.turnOn("nova"));
    await until(() => c.does((t) => t.a.harnesses.length));
    const chat = `chat:${await c.does((t) => t.a.begins("!text One.\n!busy 1500\n!text Two.", [], { harness: "nova" }))}`;
    await until(() => c.does((t, chat) => t.a.awake.get(chat)?.saying?.text === "One." && t.a.live(chat).status === "working", chat));
    await wait(300);
    await c.crash();
    await using u = await agora({ home, on: [] });
    await until(() => u.a.live(chat).status === "working");
    await until(() => texts(u, chat).at(-1) === "Two.");
    await u.idle(chat);
    assert.deepEqual(texts(u, chat).slice(1), ["One.", "Two."]);
    assert.equal((u.entries() as unknown as Entry[]).filter((e) => e.started).length, 1);
});

test("one that has ended meanwhile did so as if somebody had been there, after all that it had said", async () => {
    const t = await begin(), boo = t.hatch(), chat = t.chat("!text Hello.");
    t.a.write(boo, "!say Here.");
    await Promise.all([says(t, chat, "Hello."), says(t, boo, "Here.")]);
    await Promise.all([t.idle(chat), t.idle(boo)]);
    t.a.chats.write(chat.slice(5), "!text One.\n!busy 700\n!text Two.\n!die");
    await until(() => writes(t, chat) === "One.");
    await using u = await t.next(() => wait(2500));
    await until(() => !u.a.awake.has(chat));
    assert.deepEqual(texts(u, chat).slice(3, 5), ["One.", "Two."]);
    assert.match(texts(u, chat)[5]!, /^Nova isn't there any more: it ended by itself \(code 3\)/);
    assert.equal(u.a.live(boo).status, "idle");
    u.a.chats.write(chat.slice(5), "!text Back.");
    await until(() => texts(u, chat).at(-1) === "Back.");
    assert.deepEqual((u.entries() as unknown as Entry[]).filter((e) => e.started).map((e) => e.asked).sort(), ["session/load", "session/new", "session/new"]);
});

test("an older process that can only hold terminals: it ends with Agorable, which says so before, and goes on where it was", async () => {
    const t = await begin({ keeper: { script: keeperWith(", bare: true, sized: true });", " });") } }), boo = t.hatch();
    t.a.write(boo, "!say Here.");
    await says(t, boo, "Here.");
    await t.idle(boo);
    const pids = theirs(t);
    assert.equal(pids.length, 1);
    t.a.write(boo, "!busy 2000");
    await until(() => t.a.live(boo).status === "working");
    assert.deepEqual(t.a.cut(), ["Boo"]);
    await using u = await t.next();
    assert.ok(!pids.some(runs));
    await u.idle(boo);
    u.a.write(boo, "!say Back.");
    await until(() => texts(u, boo).at(-1) === "Back.");
    assert.deepEqual((u.entries() as unknown as Entry[]).filter((e) => e.started).map((e) => e.asked), ["session/new", "session/load"]);
});

test("a task only does what needs no question", async () => {
    await using t = await begin();
    const work = path.join(t.home, "work"), it = async (text: string, permissions: Permissions): Promise<string> => { t.a.set({ permissions }); return (await t.a.task({ id: "x", name: "X" }, { text, folder: work })).text; };
    fs.mkdirSync(work);
    assert.deepEqual([await it("!write a.txt", "edits"), await it("!write ../a.txt", "edits"), await it("!run ls", "edits"), await it("!run ls", "never")], ["It did.", "It didn't.", "It didn't.", "It did."]);
    t.a.set({ permissions: "never" });
    // (this one is only to read and to answer, whatever they've agreed to)
    assert.equal(await t.a.think("!run ls", { harness: "nova", model: "nova-2", cwd: work }), "It didn't.");
    assert.equal(t.a.busy().length, 0);
});

test("it's tried out once, and one that doesn't work says so where it was added", async () => {
    await using t = await begin({ on: undefined, acp: { wrong: "Your key is too old" } });
    const x = await until(() => { const e = t.a.extensions.list()[0]!; return e.wrong && e; });
    assert.equal(x.wrong, "Your key is too old");
    await until(() => t.a.harnesses.length === 1);
    const boo = t.a.hatch({ name: "Boo", harness: "nova" });
    t.a.write(boo, "!say Hello.");
    await until(() => t.lines(boo).some((l) => l.text === "“Nova” doesn't work: Your key is too old"));
    assert.equal(t.all().filter((e) => e.tried).length, 0);
});

test("what was learned about it is still known the next time, until it's started in another way", async () => {
    await using t = await begin();
    await until(() => t.a.harnesses[0]!.models.length > 1);
    assert.deepEqual([t.a.harnesses[0]!.version, t.all().filter((e) => e.tried).length], ["7.1.0", 1]);
    assert.ok(t.all().some((e) => e.closed), "nothing of that is left in there");
    await using u = await t.again();
    assert.deepEqual([u.a.harnesses[0]!.version, u.a.harnesses[0]!.models.length], ["7.1.0", 2]);
    const tried = (): number => u.entries().filter((e) => (e as unknown as Entry).tried).length;
    assert.equal(tried(), 1);
    // (another command takes another yes, and nobody runs on it before that)
    const file = path.join(u.home, "extensions/nova/extension.json"), is = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...is, runsOn: { ...is.runsOn, command: [...is.runsOn.command, "--new"] } }));
    const [more] = await until(() => { const e = u.a.extensions.list()[0]!; return e.more.length && e.more; });
    assert.match(more!, /^runs:\{"command":\["node",.*"--new"\]/);
    await until(() => !u.a.harnesses.length);
    u.turnOn("nova");
    await until(() => tried() === 2);
    // (and one that asks about less does too)
    fs.writeFileSync(file, JSON.stringify({ ...is, runsOn: { ...is.runsOn, command: [...is.runsOn.command, "--new"], levels: {} } }));
    await until(() => u.a.extensions.list()[0]!.more.length);
});

test("turned off or taken away: whoever runs on it goes to sleep, and is told why it doesn't wake up", async () => {
    await using t = await begin();
    const boo = t.hatch(), chat = t.chat("!text Hello.");
    t.a.write(boo, "!say one");
    await Promise.all([says(t, boo, "one"), says(t, chat, "Hello.")]);
    t.a.turnExtension("nova", false);
    await until(() => !t.a.awake.size && !t.a.harnesses.length);
    t.a.write(boo, "!say two");
    await until(() => t.lines(boo).some((l) => l.text === "The extension “Nova” is off."));
    t.turnOn("nova");
    await until(() => t.a.harnesses.length);
    t.a.write(boo, "!say three");
    await says(t, boo, "three");
    await t.a.removeExtension("nova");
    assert.equal(t.a.awake.size, 0, "(what still runs can't be moved)");
    t.a.wake(boo);
    await until(() => t.lines(boo).some((l) => l.text === "The extension “nova” is gone."));
});

test("one that isn't on this computer is offered all the same, and there as soon as it is", async () => {
    const home = folder(), stand = path.join(home, "stand-in.mjs");
    extension(home, "nova", { "extension.json": { ...NOVA, runsOn: { ...NOVA.runsOn, command: ["nova-that-nobody-has", "acp"] } }, });
    process.env.AGORABLE_NOVA = stand;
    try {
        await using t = await agora({ home });
        t.turnOn("nova");
        const nova = await until(() => t.a.harnesses.find((h) => h.id === "nova")), e = () => t.a.extensions.list()[0]!;
        assert.deepEqual([nova.version, e().runsOn], [null, { command: "nova-that-nobody-has acp", there: false, site: "https://example.com/nova" }]);
        const boo = t.a.hatch({ name: "Boo", harness: "nova" });
        t.a.wake(boo);
        await until(() => t.lines(boo).some((l) => l.text === "Nova isn't on this computer."));
        fs.copyFileSync(standIn("acp"), stand);
        fs.copyFileSync(path.join(import.meta.dirname, "pretending.mjs"), path.join(home, "pretending.mjs"));
        await t.a.look();
        await until(() => t.a.harnesses.find((h) => h.id === "nova")!.version === "7.1.0" && e().runsOn!.there).catch((err) => { throw new Error(`${err.message}\n${JSON.stringify([t.a.harnesses.find((h) => h.id === "nova"), e(), t.entries().length, t.a.extensions.logged("nova")])}`); });
        assert.deepEqual((t.entries() as unknown as Entry[]).find((x) => x.tried)!.options, ["acp"]);
    } finally { delete process.env.AGORABLE_NOVA; }
});

test("those that Agorable knows by itself can't be brought by somebody else", async () => {
    const home = folder();
    extension(home, "claude", { "extension.json": NOVA });
    await using t = await agora({ home });
    assert.match(t.a.extensions.list()[0]!.wrong!, /Agorable knows "claude" by itself already/);
});

test("all of it ends with Agorable, also when it doesn't want to, and what it has started too", async () => {
    const t = await begin({ acp: { stays: true } }), alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
    try {
        const boo = t.hatch();
        t.a.write(boo, "!say one");
        await says(t, boo, "one");
        const pids = t.all().flatMap((e) => (e.pid ? [e.pid as number] : []));
        assert.equal(pids.length, 4, "the one that was tried out, and this one, with what each has started");
        await t.a.close();
        await until(() => !pids.some(alive), 6000);
    } finally { await t[Symbol.asyncDispose](); }
});
