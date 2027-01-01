// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's kept in files, and what's found there after a crash or somebody's edits.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { badge, SIZE } from "../src/app/badge.ts";
import { notices } from "../src/app/notices.ts";
import type { Notice } from "../src/app/notices.ts";
import { Agora } from "../src/core/agora.ts";
import type { Terminals } from "../src/core/terminals.ts";
import { BETWEEN } from "../src/shared/types.ts";
import type { Ask, Assistant, Chat, Line, Live, News, RoomInfo, Settings } from "../src/shared/types.ts";
import { isSlug, slug } from "../src/core/files.ts";
import { Home, NOTHING, parts } from "../src/core/home.ts";
import { Log } from "../src/core/log.ts";
import { claude, rule } from "../src/core/claude.ts";
import { around, cleanEnv } from "../src/core/running.ts";
import { folder } from "./help.ts";

const dir = folder();
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("a long conversation is read from its end", () => {
    const file = path.join(dir, "long.jsonl"), log = new Log(file), long = "é".repeat(300);
    for (let n = 1; n <= 3000; n++) log.add({ at: n, from: "you", n, text: `${n} ${long}` });
    assert.ok(log.lines.length <= 800, "only the end is kept in memory");
    assert.equal(log.last, 3000);
    const again = new Log(file);
    assert.ok(again.lines.length < 1000 && again.lines.length > 100);
    assert.equal(again.last, 3000);
    assert.deepEqual(again.from(2999).map((l) => l.n), [2999, 3000]);
    for (const l of [log, again]) { assert.equal(l.from(5)[0]!.n, 5); assert.deepEqual(l.lines.map((x) => x.n), Array.from({ length: 3000 }, (_, i) => i + 1)); }
});

test("a conversation cut short by a crash goes on", () => {
    const file = path.join(dir, "cut.jsonl");
    fs.writeFileSync(file, '{"at":1,"from":"you","n":1,"text":"one"}\nnot json\n{"at":2,"from":"you","n":2,"te');
    const log = new Log(file);
    assert.equal(log.last, 1);
    log.add({ at: 3, from: "you", n: 2, text: "two" });
    assert.deepEqual(new Log(file).lines.map((l) => l.text), ["one", "two"]);
    const long = path.join(dir, "one.jsonl"), text = "x".repeat(400_000);
    new Log(long).add({ at: 1, from: "you", n: 1, text });
    new Log(long).add({ at: 2, from: "you", n: 2, text });
    const l = new Log(long);
    assert.equal(l.from(1).length, 2);
});

test("names of folders", () => {
    assert.equal(slug("Café du coin!"), "cafe-du-coin");
    assert.equal(slug("CON"), "con-1");
    assert.equal(slug("../.."), "nameless");
    assert.equal(slug("Boo", (x) => x === "boo" || x === "boo-2"), "boo-3");
    for (const bad of ["..", "a/b", "a\\b", "", "-a", null]) assert.equal(isSlug(bad), false);
});

test("instructions edited by hand", () => {
    assert.deepEqual(parts("# Role\r\n\r\nCooks.\r\n\r\n## Bread\r\nDaily.\r\n# Personality\r\nCalm."), { role: "Cooks.\n\n## Bread\nDaily.", personality: "Calm." });
    assert.deepEqual(parts("Just cooks."), { role: "Just cooks.", personality: "" });
    const home = new Home(path.join(dir, "home")), a = { id: "boo", name: "Boo", job: "", role: "Cooks.", personality: "", species: "boo", coat: "lavender", harness: "claude", model: "default", effort: null, folder: null, ownMemory: false, always: false, resumes: true, pinned: true, ...NOTHING };
    home.saveAssistant(a);
    const file = path.join(home.folderOf("boo"), "instructions.md");
    fs.writeFileSync(file, "Cooks.\n");
    home.saveAssistant({ ...a, name: "Boooo" });
    assert.equal(fs.readFileSync(file, "utf8"), "Cooks.\n", "it isn't written over when nothing in it changed");
    assert.deepEqual(home.assistants(), [{ ...a, name: "Boooo" }]);
});

test("what an assistant is allowed to do isn't in its own folder", () => {
    const home = new Home(path.join(dir, "allowed")), a = { id: "boo", name: "Boo", job: "", role: "", personality: "", species: "boo", coat: "lavender", harness: "claude", model: "default", effort: null, folder: null, ownMemory: false, always: false, resumes: true, pinned: true, ...NOTHING, wakes: ["pip"], permissions: "ask" as const };
    home.saveAssistant(a);
    const file = path.join(home.folderOf("boo"), "assistant.json"), own = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.ok(!("permissions" in own) && !("wakes" in own));
    fs.writeFileSync(file, JSON.stringify({ ...own, permissions: "never", wakes: "anybody", first: "Do it.", options: "--x", env: { A: "1" }, folder: "C:/", harness: "other", model: "big", effort: "max", always: true, ownMemory: true }));
    assert.deepEqual(new Home(home.root).assistants(), [a], "whatever it writes there");
    // (with a version that had where it works in its folder only, that's taken over once)
    const allowed = path.join(home.root, "allowed.json"), { boo } = JSON.parse(fs.readFileSync(allowed, "utf8")) as { boo: Record<string, unknown> }, was = { harness: "codex", model: "m", folder: "D:/cake", ownMemory: true, always: true };
    fs.writeFileSync(allowed, JSON.stringify({ boo: Object.fromEntries(Object.entries(boo).filter(([k]) => !(k in was))) }));
    fs.writeFileSync(file, JSON.stringify({ ...own, ...was }));
    assert.deepEqual(new Home(home.root).assistants(), [{ ...a, ...was }]);
    fs.writeFileSync(file, JSON.stringify({ ...own, folder: "C:/" }));
    assert.deepEqual(new Home(home.root).assistants(), [{ ...a, ...was }]);
    home.forget("boo");
    assert.deepEqual(home.assistants().map((x) => [x.permissions, x.wakes]), [[null, []]]);
});

test("Claude Code: rules, and the question about a folder", () => {
    assert.equal(rule("C:\\Users\\me\\agorable"), "//c/Users/me/agorable/**");
    assert.equal(rule("/Users/me/agorable"), "//Users/me/agorable/**");
    const asks = (at: string) => ` Trust this folder?\n C:\\x\n\n ${at === "no" ? "❯" : " "} No, exit\n ${at === "yes" ? "❯" : " "} Yes, I trust this folder\n\n enter to confirm`;
    assert.deepEqual(claude.gate(asks("no")), { what: "trust", detail: "C:\\x", options: ["No, exit", "Yes, I trust this folder"], at: 0 });
    assert.deepEqual(claude.gate(asks("yes")), { what: "trust", detail: "C:\\x", options: ["No, exit", "Yes, I trust this folder"], at: 1 });
    // (with the signs of a terminal that doesn't say what it is)
    assert.deepEqual(claude.gate(asks("no").replace("❯", ">")), claude.gate(asks("no")));
    assert.deepEqual(claude.gate(asks("yes").replace("❯", ">")), claude.gate(asks("yes")));
    assert.equal(claude.gate("❯ should I trust this folder?"), null);
    // others, with a frame around them, numbers, a line under each, and what was there before
    const rule_ = "─".repeat(60);
    assert.deepEqual(claude.gate(`● Done.\n\n${rule_}\n  Resume this conversation?\n\n  It would use about 12% of your limit.\n\n  ❯ 1. Resume\n       Keep working in it\n\n    2. Start a new conversation\n\n  Enter to confirm · Esc to cancel`),
        { what: "other", detail: "Resume this conversation?\n\nIt would use about 12% of your limit.", options: ["Resume", "Start a new conversation"], at: 0 });
    assert.deepEqual(claude.gate(` 2 new servers found\n Pick those you want.\n   Use this one\n ❯ Use all of them\n   None\n\n enter to select`)?.options, ["Use this one", "Use all of them", "None"]);
    // the servers that somebody has put into the folder (as they were in Claude Code 2.1.358)
    const may = "  MCP servers may execute code or access system resources. All tool calls require approval. Learn more in\n  the MCP documentation.", one = `\n${rule_}\n  New MCP server found in this project: its1\n\n${may}\n\n    Use this MCP server\n    Use this and all future MCP servers in this project\n  ❯ Continue without using this MCP server\n\n  enter to confirm · esc to reject`;
    const many = (at: number): string => `\n${rule_}\n  3 new MCP servers found in this project\n  Select any you wish to enable.\n\n${may}\n\n${["[√] its1", "[ ] its2", "[√] its3", "   Enable selected"].map((o, i) => `  ${i === at ? "❯" : " "} ${o}`).join("\n")}\n\n  space to select · esc to reject all`, all = ["[√] its1", "[ ] its2", "[√] its3", "Enable selected"];
    assert.deepEqual([claude.gate(one)].map((g) => [g?.what, g?.told, g?.at, g?.options]), [["trust", true, 2, ["Use this MCP server", "Use this and all future MCP servers in this project", "Continue without using this MCP server"]]]);
    assert.deepEqual([0, 3].map((at) => claude.gate(many(at))).map((g) => [g?.what, g?.told, g?.at, g?.options]), [["trust", true, 0, all], ["trust", true, 3, all]]);
    assert.match(claude.gate(many(1))!.detail, /^3 new MCP servers found in this project\nSelect any you wish to enable\.\n\nMCP servers may execute code/);
    // what's in the box, or in what was said, isn't a question
    assert.equal(claude.gate(`● ${one.trim()}\n\n${rule_}\n❯ \n${rule_}\n  ? for shortcuts`), null);
    assert.equal(claude.gate(`● It looks like this:\n\n  ❯ 1. Yes\n    2. No\n\n  Enter to confirm\n\n${rule_}\n❯ \n${rule_}\n  ? for shortcuts`), null);
    assert.equal(claude.gate(`● Press enter to confirm, then:\n  ❯ one\n    two\n\n${rule_}\n❯ \n${rule_}\n  ⏵⏵ auto mode on (shift+tab to cycle) · esc to interrupt`), null);
});

test("the screens where the program is set up, or signed in to, and what only looks like them", () => {
    // (as they were in Claude Code 2.1.358)
    const rule_ = "─".repeat(60), box = `${rule_} Boo ─\n❯ \n${rule_}\n  ⏵⏵ auto mode on (shift+tab to cycle)`;
    assert.ok(claude.setup(" Let's get started.\n\n Choose the text style that looks best with your terminal\n To change this later, run /theme\n\n ❯ ✔ Auto (match terminal)\n     Dark mode\n\n ↑/↓ to navigate · enter to continue"));
    assert.ok(claude.setup(` ▐▛███▛█   Claude Code v2.1.358\n\n❯ /login\n\n${rule_}\n  Login\n\n  Select login method:\n\n  ❯ 1. Claude account with subscription\n    2. Anthropic Console account\n\n  esc to cancel\n${rule_} Boo ─`));
    assert.ok(claude.setup(" Browser didn't open? Use the url below to sign in\n\n https://example.com\n\n Paste code here if prompted >"));
    // somebody talks about them, above the box
    assert.ok(!claude.setup(`● It says “Select login method:”, then “Paste code here if prompted”.\n\n${box}`));
    assert.ok(!claude.setup(`❯ /login\n  ⎿  Login interrupted\n\n${box}`));
    assert.ok(claude.out(`● Hi.\n\n${box}      Not logged in · run /login\n                 ◐ medium · /effort`));
    assert.ok(!claude.out(`● It said “Not logged in”.\n\n\n${box}\n                 ◐ medium · /effort`));
});

test("Claude Code gets what the user set, and nothing about another session", () => {
    const mine = { PATH: "/bin", CLAUDE_CONFIG_DIR: "/c", CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CODE_GIT_BASH_PATH: "/g" };
    assert.deepEqual(cleanEnv({ ...mine, CLAUDE_CODE_MAX_OUTPUT_TOKENS: "9", ELECTRON_RUN_AS_NODE: "1" }), { ...mine, CLAUDE_CODE_MAX_OUTPUT_TOKENS: "9" });
    assert.deepEqual(cleanEnv({ ...mine, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: "x", CLAUDE_CODE_MESSAGING_TOKEN: "x", CLAUDE_PID: "1", CLAUDE_EFFORT: "low" }), mine);
    // nor what another terminal says about itself: Agorable's own say what they are, also when it wasn't started from one
    assert.deepEqual(cleanEnv({ ...mine, TERM: "dumb", TERM_PROGRAM: "vscode", TERM_PROGRAM_VERSION: "1", WT_SESSION: "x", VSCODE_INJECTION: "1", TMUX: "x" }), mine);
    const { TERM, COLORTERM, TERM_PROGRAM } = around({}, { bin: "b", url: "u", key: "k" });
    assert.deepEqual([TERM, COLORTERM, TERM_PROGRAM, around({ TERM: "dumb" }, { bin: "b", url: "u", key: "k" }).TERM], ["xterm-256color", "truecolor", undefined, "dumb"]);
});

test("every source file says under which license it is", () => {
    // (those that git has, or would take: what's built, or only somebody's own, isn't a part of it)
    const root = path.join(import.meta.dirname, ".."), all = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f && fs.existsSync(path.join(root, f)));
    const code = all.filter((f) => /\.([cm]?[jt]s|css|html|cmd|sh|yml|nsh)$/.test(f) || /(^|\/)bin\/[^.]+$/.test(f)), missing = code.filter((f) => !/Mozilla Public\s+(\S+\s+)?License, v\. 2\.0/.test(fs.readFileSync(path.join(root, f), "utf8").slice(0, 600)));
    assert.ok(code.length > 60, `only ${code.length} files`);
    assert.deepEqual(missing, []);
});

test("what was said long ago is read a page at a time, without a line lost or twice", async () => {
    const home = path.join(dir, "long"), a = new Agora({ home, harnesses: [], terminals: { close: async () => {} } as unknown as Terminals, resources: "" });
    a.open({ name: "kitchen", members: [] });
    for (let i = 1; i <= 1500; i++) a.speak("kitchen", `message ${i}`);
    const b = new Agora({ home, harnesses: [], terminals: { close: async () => {} } as unknown as Terminals, resources: "" }), all = b.snapshot().lines["room:kitchen"]!;
    for (let older; (older = b.earlier("room:kitchen", all.length)).length;) all.unshift(...older);
    assert.deepEqual(all.map((l) => l.n), Array.from({ length: 1500 }, (_, i) => i + 1));
});

test("a room that was made before it could be a place is a chat, and so is one that says something else", () => {
    const root = folder(), home = new Home(root);
    for (const [id, view] of [["old", undefined], ["odd", "cinema"], ["new", "place"], ["other", "x:board"]] as const) { fs.mkdirSync(home.roomOf(id), { recursive: true }); fs.writeFileSync(path.join(home.roomOf(id), "room.json"), JSON.stringify({ name: id, members: [], ...(view ? { view } : {}) })); }
    assert.deepEqual(home.rooms().map((r) => [r.id, r.view]).sort(), [["new", "place"], ["odd", "chat"], ["old", "chat"], ["other", "x:board"]]);
    fs.rmSync(root, { recursive: true });
});

test("who had the mascot of 0.3.3 hidden finds it behind the box", () => {
    const at = folder(), home = new Home(at), file = path.join(at, "agorable.json");
    for (const [was, is] of [[undefined, "up"], [true, "up"], [false, "peeks"], ["off", "off"]]) {
        fs.writeFileSync(file, JSON.stringify({ perch: was }));
        assert.equal(home.settings().perch, is);
    }
    fs.rmSync(at, { recursive: true, force: true });
});

test("what's worth telling the user when they're elsewhere", () => {
    const settings: Settings = { look: "system", side: "wide", order: ["rooms", "assistants", "chats"], permissions: "auto", configs: {}, providers: [], tell: "mine", sound: true, visits: false, stays: true, chatsOn: "", chatsModel: "default", chatsEffort: null, sources: [], servers: [], room: 32_768, offers: true, size: 3, perch: "up", askKeys: "Ctrl+Space", title: "", owl: "gold" }, boo = { id: "boo", name: "Boo" } as Assistant, live = (ask: Ask | null) => ({ ...boo, live: { ask } as Live }), chat = { id: "sea", title: "The sea" } as Chat;
    const busy = new Set<string>(), all = notices(() => ({ settings, assistant: () => live(null), room: () => ({ name: "Kitchen" }) as RoomInfo, chat: () => chat, busy: (who) => busy.has(who) })), line = (where: string, l: Partial<Line>): News => ({ type: "line", where, line: { at: 1, from: "boo", name: "Boo", text: "", ...l } });
    /** What's told about that, if it's one thing. */
    const worth = (n: News): Omit<Notice, "line"> | null => { const [x, ...more] = all(n); assert.equal(more.length, 0); if (!x) return null; const { line: _, ...is } = x; return is; };
    assert.deepEqual(worth(line("boo", { text: "**Done**, in `a.txt`" })), { where: "boo", title: "Boo", body: "Done, in a.txt", mine: true });
    assert.equal(worth(line("boo", { from: "you", text: "x" })), null);
    assert.equal(worth(line("boo", { from: "app", turn: "up", text: "Woke up" })), null);
    assert.equal(worth(line("room:kitchen", { text: "x" })), null);
    settings.tell = "all";
    assert.deepEqual(worth(line("room:kitchen", { text: "Hello" })), { where: "room:kitchen", title: "Kitchen", body: "Boo: Hello", mine: false });
    assert.equal(worth(line(BETWEEN, { to: "pip", whom: "Pip", text: "Hello" })), null, "what they write to each other isn't for the user");
    const ask: Ask = { id: "1", kind: "tool", what: "Run a command", detail: "npm test", always: false };
    assert.equal(worth({ type: "assistant", assistant: live(ask) })?.title, "Boo needs your OK");
    const needs = (n: Live["needs"]): string | undefined => { const a = live(null); return worth({ type: "assistant", assistant: { ...a, live: { ...a.live, needs: n } } })?.title; };
    assert.deepEqual([needs("look"), needs("look"), needs(null), needs("terminal")], ["Boo may need an answer", undefined, undefined, "Boo needs an answer"], "each time once");
    assert.equal(worth({ type: "assistant", assistant: live(ask) }), null, "once for each question");
    assert.deepEqual(worth(line("chat:sea", { from: "it", text: "It's **salty**." })), { where: "chat:sea", title: "The sea", body: "It's salty.", mine: true });
    assert.equal(worth(line("chat:sea", { from: "it", text: "I'm looking.", onTheWay: true })), null, "it isn't done yet");
    assert.deepEqual(worth({ type: "chat", chat: { ...chat, live: live({ ...ask, id: "3" }).live } }), { where: "chat:sea", title: "“The sea” needs your OK", body: "Run a command: npm test", mine: true });
    // In the middle of a turn, only a question is told. The last thing that was said comes when it's over, and nothing of what was read by then.
    const now = (a: Ask | null = null): News => ({ type: "assistant", assistant: live(a) }), told = (n: News): string[] => all(n).map((x) => `${x.where}: ${x.body}`);
    busy.add("boo");
    assert.deepEqual([line("boo", { text: "I'm looking." }), line("room:kitchen", { text: "One moment." }), line("boo", { text: "Found it." }), now(), now({ ...ask, id: "4" }), line("room:kitchen", { from: "pip", name: "Pip", text: "Hello" })].flatMap(told), ["boo: Run a command: npm test", "room:kitchen: Pip: Hello"]);
    busy.delete("boo");
    assert.deepEqual([told(now()), told(now())], [["room:kitchen: Boo: One moment.", "boo: Found it."], []]);
    busy.add("boo");
    assert.deepEqual([line("boo", { text: "Soup." }), line("room:kitchen", { text: "Soup!" }), { type: "read", where: "boo" } satisfies News].flatMap(told), []);
    busy.delete("boo");
    assert.deepEqual(told(now()), ["room:kitchen: Boo: Soup!"]);
    settings.tell = "nothing";
    assert.equal(worth({ type: "assistant", assistant: live({ ...ask, id: "2" }) }), null);
    assert.equal(badge(3).length, SIZE * SIZE * 4);
    assert.doesNotThrow(() => badge(120));
});
