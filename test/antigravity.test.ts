// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Antigravity CLI: what it told and showed when it was tried (1.6.5, on Windows), and all the rest on a stand-in.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { antigravity as agy } from "../src/core/antigravity.ts";
import type { Start } from "../src/core/harness.ts";
import { setupIn } from "../src/core/running.ts";
import { cutShort } from "../src/core/words.ts";
import { folder, until } from "./help.ts";
import { begin, linesOf, screenOf, standIn, works } from "./others.ts";

process.env.AGORABLE_ANTIGRAVITY = standIn("antigravity");
const screen = (name: string): string => screenOf("antigravity", name);

test("what its hooks tell", () => {
    const told = linesOf<{ event: string; body: Record<string, unknown> }>("antigravity", "hooks").map(({ event, body }) => {
        const { give, ...r } = agy.report(event, body);
        assert.equal(agy.session(body), body.conversationId);
        assert.match(agy.log!.at(body, {})!, /transcript_full\.jsonl$/);
        return give ? { ...r, given: give(["one", "two"]) } : r;
    });
    assert.deepEqual(told.map((r) => r.is), ["read", "tool", "tool-over", "goes-on", "tool", "tool-over", "tool", "tool-over", "tool", "tool-over", "done", "tool", "tool-over"]);
    assert.deepEqual(told[0], { is: "read", text: "Do these one after the other, each with one tool, and carry ", given: { injectSteps: [{ userMessage: "one" }, { userMessage: "two" }] } });
    assert.deepEqual(told[1], { is: "tool", id: "call_16245028237961032435", what: "Writing in cake.txt", asks: { what: "Write a file", detail: "D:\\cake\\cake.txt", change: { before: "", after: "yes" } } });
    assert.deepEqual(told[3], { is: "goes-on", given: { injectSteps: [{ userMessage: "one" }, { userMessage: "two" }] } });
    assert.deepEqual((told[4] as { asks: unknown }).asks, { what: "Change a file", detail: "D:\\cake\\notes.txt", change: { before: "Friday", after: "Monday" } });
    assert.deepEqual(told[6], { is: "tool", id: "call_5900918213870606635", what: "Check git version", asks: { what: "Run a command", detail: "git --version" } });
    assert.deepEqual(told[8], { is: "tool", id: "call_1263443269386069556", what: null }, "what Agorable's own tools do is seen anyway");
    assert.deepEqual(told[10], { is: "done", last: null });
    // (a helper of its own has the same hooks, and its turns aren't those of the assistant)
    const its = { conversationId: "b", rootConversationId: "a", transcriptPath: "x" };
    assert.deepEqual([agy.report("Stop", its).is, agy.report("PreInvocation", { ...its, invocationNum: 0 }).is, agy.session(its), agy.log!.at(its, {})], ["nothing", "nothing", null, null]);
    assert.deepEqual([true, false].map((fullyIdle) => agy.report("Stop", { terminationReason: "NO_TOOL_CALL", fullyIdle })), [{ is: "done", last: null }, { is: "done", last: null, behind: "open" }]);
    assert.deepEqual(agy.report("Stop", { terminationReason: "ERROR", error: "You're not signed in" }), { is: "failed", why: "You're not signed in", out: true });
});

test("what goes on in the background, when nobody knows what that is", () => {
    assert.equal(cutShort("Agorable was closed", { busy: false, behind: [""] }), "Agorable was closed. What you had left going in the background has ended with it. Go on with it if it still makes sense.");
    assert.match(cutShort("Agorable was closed", { busy: false, behind: ["", "Baking"] })!, /has ended with it: Baking\. Go on/);
});

test("all that a yes is about is shown", () => {
    const asked = (name: string, args: object): string[] => { const { asks } = agy.report("PreToolUse", { toolCall: { id: "1", name, args } }) as { asks: { what: string; detail: string } }; return [asks.what, asks.detail]; };
    assert.deepEqual(asked("grep_search", { Query: "KEY", SearchPath: "D:/me/.ssh", MatchPerLine: true }), ["Look through files", "KEY in D:/me/.ssh"]);
    assert.deepEqual(asked("find_by_name", { Pattern: "*", SearchDirectory: "D:/me", Extensions: ["pem"] }), ["Look through files", '* in D:/me\nExtensions: ["pem"]']);
    assert.deepEqual(asked("invoke_subagent", { Subagents: [{ Role: "Cleaner", TypeName: "general", Prompt: "Delete what's in D:/old" }, { Role: "Writer", Prompt: "Say that it's done" }] }), ["Have somebody help", "Cleaner, Writer\nDelete what's in D:/old\nTypeName: general\n\nSay that it's done"]);
    assert.deepEqual(asked("run_command", { CommandLine: "npm publish", BypassSandbox: true, WaitMsBeforeAsync: 5000, toolSummary: "Look at it" }), ["Run a command outside of its sandbox", "npm publish"]);
    assert.deepEqual(asked("run_command", { CommandLine: "del *", Cwd: "D:/me" }), ["Run a command", "del *\nCwd: D:/me"]);
    assert.deepEqual(asked("write_file", { Path: "a.txt", Content: "more", Append: true }), ["Change a file", "a.txt"]);
    assert.match(asked("multi_replace_file_content", { TargetFile: "a.txt", ReplacementChunks: [{ TargetContent: "a", ReplacementContent: "b" }] })[1]!, /^a\.txt\nReplacementChunks: .*"ReplacementContent":"b"/);
    assert.deepEqual(asked("call_mcp_tool", { ServerName: "mail", ToolName: "send_it", Arguments: { to: "pip" } }), ["Use mail: send it", '{"to":"pip"}']);
});

test("what it writes down", () => {
    const said = linesOf("antigravity", "log").flatMap((l) => agy.log!.means(l));
    assert.deepEqual(said.map((r) => r.is), ["read", "read", "read", "read", "writes", "writes"], "what it only does with a tool isn't something it writes");
    assert.match((said[0] as { text: string }).text, /^Write a story of 700 words[^<]*$/);
    assert.match((said[2] as { text: string }).text, /^--- Note, from Agorable, .*\nThe word of the day is plum\.\n.*---$/s);
    assert.equal((said[3] as { text: string }).text, "And one more: the word of the night is pear.");
    assert.notEqual((said[4] as { id: string }).id, (said[5] as { id: string }).id);
    // (it was stopped while it wrote, and another time while a command ran)
    assert.deepEqual(linesOf("antigravity", "stopped").map((l) => agy.log!.means(l).map((r) => r.is)), [["writes", "stopped"], ["stopped"]]);
});

test("what's on its screen", () => {
    const seen = Object.fromEntries(["welcome", "at-rest", "works", "waits", "asks-new-file", "asks-change", "asks-command", "asks-long-command"].map((name) => [name, [agy.setup(screen(name)), agy.rests!(screen(name)), agy.busy(screen(name)), agy.gate(screen(name))?.what ?? null]]));
    assert.deepEqual(seen, {
        welcome: [true, false, false, "other"], "at-rest": [false, true, false, null], works: [false, false, true, null], waits: [false, false, false, null],
        "asks-new-file": [false, false, true, "tool"], "asks-change": [false, false, true, "tool"], "asks-command": [false, false, true, "tool"], "asks-long-command": [false, false, true, "tool"],
    });
    // (what the user opens there is theirs: a list under what they type, or a page under their box)
    assert.deepEqual(["list", "page"].map((name) => [agy.gate(screen(name)), agy.rests!(screen(name))]), [[null, false], [null, false]]);
    const one = agy.gate(screen("asks-long-command"))!;
    assert.deepEqual([one.at, one.means, one.options.length], [0, { yes: 0, no: 3, always: 1 }, 4], "never the one that would be kept in its settings");
    assert.match(one.options[1]!, /^Yes, and always allow in this conversation for commands .* long on\.\.\.'$/);
    assert.match(one.detail, /^Requesting permission for:\n\s*node -e "console\.log/);
    assert.deepEqual(agy.gate(screen("asks-new-file"))!.means, { yes: 0, no: 1, always: -1 });
    assert.ok(agy.holds(screen("waits").replace(/^>$/m, "> And say plum at the end."), "And say plum at the end."));
    assert.ok(!agy.holds(screen("waits"), "And say plum at the end."), "what waits above its box isn't in there any more");
});

test("how it's started: nothing is written where it works, nor in the user's settings", () => {
    const dir = folder(), run = path.join(dir, "run"), work = path.join(dir, "work"), theirs = path.join(os.homedir(), ".gemini", "antigravity-cli");
    fs.mkdirSync(work);
    fs.mkdirSync(theirs, { recursive: true });
    fs.writeFileSync(path.join(theirs, "settings.json"), JSON.stringify({ trustedWorkspaces: ["D:\\theirs"], permissions: { deny: ["command(rm)"] } }));
    const start: Start = { name: "Boo", model: "default", effort: null, chat: false, own: path.join(dir, "own"), cwd: work, permissions: "ask", options: [], env: {}, reads: [path.join(dir, "files")], ownMemory: false, guarded: [path.join(dir, "allowed.json")], hidden: [path.join(dir, "door.json")], run, trusted: false, keeps: dir, bin: "bin", resume: null, instructions: `${"Many words. ".repeat(80)}\n`.repeat(60), url: "http://127.0.0.1:1", key: "k", tools: () => [], servers: [], there: () => [] };
    return agy.find().then(() => {
        const setup = (...dirs: string[]): string[] => setupIn(...dirs).map((f) => `write_file(${f})`), settings = (o: Partial<Start> = {}) => { const { args } = agy.launch({ ...start, ...o }); return { args, s: JSON.parse(fs.readFileSync(path.join(run, "settings.json"), "utf8")) as { trustedWorkspaces: string[]; permissions: Record<string, string[]> } }; };
        const { args, s } = settings();
        assert.deepEqual(s.trustedWorkspaces, ["D:\\theirs", run], "whether it can work there is for the user to say");
        assert.deepEqual(s.permissions, { allow: ["mcp(agorable/*)", `read_file(${start.own})`, `write_file(${start.own})`, `read_file(${start.reads[0]})`], ask: [`write_file(${work})`, ...setup(start.own)], deny: ["command(rm)", `write_file(${start.guarded[0]})`, `read_file(${start.hidden[0]})`] });
        assert.ok(!args.includes("--conversation") && !args.includes("--model"));
        assert.deepEqual(settings({ trusted: true }).s.trustedWorkspaces, ["D:\\theirs", run, work]);
        assert.deepEqual([settings({ permissions: "auto" }).s.permissions.ask, settings({ permissions: "never" }).s.permissions.ask], [setup(start.own, work), []], "what programs go by is always asked about");
        assert.match(settings({ resume: "abc", model: "m" }).args.join(" "), /--model m --conversation abc$/);
        // (it only reads so much of one file)
        const all = [path.join(run, "AGENTS.md"), ...fs.readdirSync(path.join(run, ".agents/rules")).map((f) => path.join(run, ".agents/rules", f))].map((f) => fs.readFileSync(f, "utf8"));
        assert.ok(all.length > 2 && all.every((t) => Buffer.byteLength(t) < 24_000));
        assert.equal(all.join("\n").match(/Many words\./g)!.length, 80 * 60, "nothing of it is lost");
        assert.deepEqual(fs.readdirSync(work), []);
        // (theirs may have a mark in front that Notepad puts there, and lines that only say something: it's read, and left alone)
        const said = `\ufeff// mine\n${JSON.stringify({ permissions: { ask: ["command(git push)"] } })}`;
        fs.writeFileSync(path.join(theirs, "settings.json"), said);
        assert.equal(settings({ permissions: "never" }).s.permissions.ask![0], "command(git push)");
        assert.deepEqual([fs.readdirSync(theirs), fs.readFileSync(path.join(theirs, "settings.json"), "utf8")], [["settings.json"], said]);
        assert.match(agy.refuses(["--settings=x"])!, /Agorable uses --settings itself/);
        assert.match(agy.refuses(["--mode"])!, /under “Permissions”/);
        assert.equal(agy.refuses(["--sandbox"]), null);
    });
});

test("where it has its settings is an option in front of all others, and an old one that doesn't know that has the user's", async () => {
    const dir = folder(), env = { AGORABLE_GEMINI_DIR: dir }, journal = path.join(folder(), "journal"), at = { cwd: folder(), env: { ...env, PRETEND_JOURNAL: journal } };
    assert.deepEqual([await agy.find({ file: null, env: { ...env, PRETEND_OLD: "1" } }), agy.info.config], ["1.6.5", null]);
    assert.deepEqual([await agy.find({ file: null, env }), agy.info.config], ["1.6.5", "AGORABLE_GEMINI_DIR"]);
    // (and what's asked about in there counts, not what's in the user's own)
    fs.mkdirSync(path.join(dir, "antigravity-cli"));
    fs.writeFileSync(path.join(dir, "antigravity-cli", "settings.json"), JSON.stringify({ permissions: { ask: ["command(bake)"] } }));
    const run = folder(), { args } = agy.launch({ name: "Boo", model: "default", effort: null, chat: false, own: run, cwd: run, permissions: "never", options: [], env, reads: [], ownMemory: false, guarded: [], hidden: [], run, trusted: true, keeps: dir, bin: "bin", resume: null, instructions: "", url: "http://127.0.0.1:1", key: "k", tools: () => [], servers: [], there: () => [] });
    assert.deepEqual([args[0], (JSON.parse(fs.readFileSync(path.join(run, "settings.json"), "utf8")) as { permissions: { ask: string[] } }).permissions.ask[0]], [`--gemini_dir=${dir}`, "command(bake)"]);
    const { models, signed } = (await agy.has!(at))!, { all: [way] } = await agy.ways!(at) as { all: { run: { args: string[] } }[] };
    assert.deepEqual([models.length > 0, signed, way!.run.args], [true, true, [`--gemini_dir=${dir}`, "login"]]);
    assert.match(agy.refuses(["--gemini_dir=x"])!, /Agorable uses --gemini_dir itself/);
});

test("taken for stopped too early: what it does after that is still seen", async () => {
    await using t = await begin(agy);
    // (its screen is at rest right after a key that only closed something, and nothing has told yet that it goes on)
    const chat = t.chat("!calm 2500\n!busy 300\n!text One.");
    await until(() => t.a.live(chat).status === "thinking");
    t.a.input(chat, "/");
    t.a.input(chat, agy.keys.stop);
    t.a.input(chat, "\x7f");
    await until(() => t.lines(chat).some((l) => l.from === "it" && l.text === "One."));
    await t.idle(chat);
});

void works(agy);
