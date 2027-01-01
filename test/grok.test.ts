// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Grok Build: what it told and showed when it was tried (1.0.122, on Windows), and all the rest on a stand-in.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { blake3, grok } from "../src/core/grok.ts";
import type { Gate, Report, Start } from "../src/core/harness.ts";
import { Server } from "../src/core/server.ts";
import { folder as anyFolder, until } from "./help.ts";
import { begin, linesOf, screenOf, shown, standIn, works } from "./others.ts";

process.env.AGORABLE_GROK = standIn("grok");
const screen = (name: string): string => screenOf("grok", name);
type Tool = Extract<Report, { is: "tool" }>;
/** (By the name it has in the end: on some systems, temporary folders are behind a link) */
const folder = (): string => fs.realpathSync.native(anyFolder());
/** Two names for one folder, and in there a link that leads out of it, and one that leads nowhere yet. */
function linked(): { real: string; link: string } {
    const dir = folder(), real = path.join(dir, "real"), link = path.join(dir, "link"), other = path.join(dir, "other");
    for (const d of [real, other]) fs.mkdirSync(d);
    for (const [to, at] of [[real, link], [other, path.join(real, "out")], [path.join(dir, "nothing"), path.join(real, "nowhere")]] as const) fs.symlinkSync(to, at, "junction");
    return { real, link };
}

test("what its hooks tell", () => {
    const told = linesOf<{ event: string; body: Record<string, unknown> }>("grok", "hooks").map(({ event, body }) => {
        const { give, ...r } = grok.report(event, body);
        if (body.subagentType) assert.deepEqual([grok.session(body), grok.log!.at(body, {}), give], [null, null, undefined], "a helper's session isn't the assistant's");
        else assert.deepEqual([grok.session(body), grok.log!.at(body, {})], [body.sessionId, body.transcriptPath ?? null]);
        return give ? { ...r, given: give(["one", "two"]) } : r;
    }) as (Report & { given?: unknown })[];
    assert.deepEqual(told.map((r) => r.is), ["ready", "read", "tool", "tool-over", "tool", "tool-over", "tool-over", "tool", "blocked", "nothing", "tool", "tool", "tool", "tool", "tool", "nothing", "nothing", "tool", "tool-over", "nothing", "nothing", "nothing", "stopped", "failed", "done"]);
    const what = (i: number): unknown[] => { const t = told[i] as Tool; return [t.what, t.asks?.what, t.asks?.detail]; };
    assert.match((told[1] as { text: string }).text, /^The word is plum/);
    assert.deepEqual([what(2), what(4)], [[null, undefined, undefined], [null, undefined, undefined]], "what Agorable's own tools do is seen anyway");
    assert.deepEqual(told[5]!.given, { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: "one\n\ntwo" } });
    assert.deepEqual(told[6]!.given, { hookSpecificOutput: { hookEventName: "PostToolUseFailure", additionalContext: "one\n\ntwo" } }, "something that went wrong takes them along, too");
    assert.deepEqual(what(7), ["Print the computer hostname", "Run a command", "hostname"]);
    assert.deepEqual(told[8], { is: "blocked", id: (told[8] as { id: string }).id, what: "Run a command", detail: "hostname", why: "Grok Build didn't allow that, and doesn't say why." });
    assert.deepEqual([what(10), (told[10] as Tool).asks!.change], [["Writing in note.md", "Write a file", "D:\\own folder (1)\\note.md"], { before: "", after: "yes" }]);
    assert.deepEqual([what(11), (told[11] as Tool).asks!.change], [["Writing in note.md", "Change a file", "D:\\own folder (1)\\note.md"], { before: "yes", after: "no" }]);
    assert.deepEqual([what(12)[0], what(13)], ["Reading probe.mjs", ["Reading a page of example.com", "Read a web page", "https://example.com/"]]);
    assert.match(String(what(14)[2]), /^Create sub\.txt with yes\nCreate a file named sub\.txt/);
    assert.deepEqual(what(17).slice(0, 2), [null, "Write a file"], "what a helper does isn't said, but it may be asked about");
    assert.deepEqual(told[23], { is: "failed", why: "permission-denied: I'm sorry, I can't help with that request.", out: false });
    assert.deepEqual(told[24], { is: "done", last: "done", behind: [] });
    assert.deepEqual(grok.report("Stop", { reason: "end_turn", lastAssistantMessage: "It runs.", backgroundTasks: [{ id: "a", type: "shell", status: "running", command: "ping -n 30 127.0.0.1" }, { id: "b", type: "subagent", status: "running", description: "Read all of it", agentType: "general" }], sessionCrons: [{ id: "c", schedule: "every 5 minutes", recurring: true, prompt: "Look again" }] }),
        { is: "done", last: "It runs.", behind: [{ id: "a", what: "`ping -n 30 127.0.0.1`" }, { id: "b", what: "Read all of it" }, { id: "c", what: "something every 5 minutes", keeps: true }] });
    assert.deepEqual(grok.report("Stop", { reason: "channel_closed" }), { is: "nothing" }, "there's one more when it's closed");
    assert.equal((grok.report("StopFailure", { error: "authentication_failed" }) as { out: boolean }).out, true);
});

test("all that a yes is about is shown", () => {
    const asked = (toolName: string, toolInput: unknown): string[] => { const { asks } = grok.report("PreToolUse", { toolUseId: "1", toolName, toolInput }) as { asks: { what: string; detail: string } }; return [asks.what, asks.detail]; };
    assert.deepEqual(asked("run_terminal_command", { command: "npm publish", description: "Look at it", block_until_ms: 100 }), ["Run a command", "npm publish"]);
    assert.deepEqual(asked("run_terminal_command", { command: "npm publish", sandbox: "off" })[1], "npm publish\nsandbox: off");
    assert.deepEqual(asked("grep", { pattern: "KEY", path: "/me/.ssh", glob: "*.pem" }), ["Look through files", "KEY in /me/.ssh, *.pem"]);
    assert.deepEqual(asked("spawn_subagent", { description: "Clean up", prompt: "Delete what's in /old", cwd: "/old" }), ["Have somebody help", "Clean up\nDelete what's in /old\ncwd: /old"]);
    assert.deepEqual(asked("shop__buy_it", { tool_name: "shop__buy_it", tool_input: { what: "plums" } }), ["Use shop buy it", '{"what":"plums"}']);
});

test("its own judge doesn't decide when the user wants to be asked", () => {
    const own = path.resolve("/own"), judged = { toolUseId: "1", permissionMode: "auto", free: JSON.stringify([own]), judge: "no" };
    const asksFirst = (toolName: string, toolInput: unknown, more: object = {}): boolean => { const { answer } = grok.report("PreToolUse", { ...judged, toolName, toolInput, ...more }) as { answer?: { hookSpecificOutput: { permissionDecision: string } } }; return answer?.hookSpecificOutput.permissionDecision === "ask"; };
    const writes = (file: string): boolean => asksFirst("write", { file_path: file, content: "" });
    assert.ok(asksFirst("run_terminal_command", { command: "ls" }) && asksFirst("web_fetch", { url: "https://example.com" }) && asksFirst("spawn_subagent", {}) && asksFirst("shop__buy", {}));
    assert.ok(!asksFirst("read_file", { target_file: "/a" }) && !asksFirst("grep", { pattern: "a" }) && !asksFirst("agorable__say", {}) && !asksFirst("todo_write", {}));
    assert.deepEqual([path.join(own, "memory", "a.md"), path.join(own, "..", "other", "a.md"), path.resolve("/own-not/a.md"), path.join(own, "..", "own", "a.md"), "a.md"].map(writes), [false, true, true, false, true]);
    assert.ok(asksFirst("write", { file_path: "/a" }, { subagentType: "general-purpose" }), "nor for those that help it");
    assert.ok(!asksFirst("run_terminal_command", { command: "ls" }, { permissionMode: "default" }), "when it asks by itself, it doesn't have to be told");
    // when it may decide, it's still asked about what programs go by
    const decides = (toolName: string, toolInput: unknown): boolean => asksFirst(toolName, toolInput, { judge: undefined });
    assert.deepEqual([decides("run_terminal_command", { command: "ls" }), ...["a.md", ".git/config", ".agents/hooks.json", "../a"].map((f) => decides("write", { file_path: path.join(own, f), content: "" }))], [false, false, true, true, false]);
});

test("it's asked about a change by where that really is, whatever links lead there", () => {
    const { real, link } = linked(), asked = (free: string, file: string, permissionMode: string, cwd = real): boolean => !!(grok.report("PreToolUse", { toolUseId: "1", permissionMode, free: JSON.stringify([free]), judge: "no", cwd, toolName: "write", toolInput: { file_path: file, content: "" } }) as { answer?: unknown }).answer;
    for (const mode of ["auto", "default"]) for (const [free, other] of [[real, link], [link, real]] as const) {
        assert.deepEqual([path.join(free, "a"), path.join(other, "new", "a"), "a", path.join("new", "a")].map((f) => asked(free, f, mode)), [false, false, false, false], mode);
        assert.deepEqual([path.join(free, "out", "a"), path.join("out", "a"), path.join(free, "nowhere"), path.join(free, "nowhere", "a")].map((f) => asked(free, f, mode, free)), Array(4).fill(true), mode);
    }
    assert.ok(asked(link, path.join(real, "out", "a"), "default"), "both names are in its rules then");
    // when no rule of its own is about that, it asks by itself, and the user can say yes for the whole session
    assert.deepEqual(["auto", "default"].map((mode) => asked(real, path.join(real, "..", "other", "a"), mode)), [true, false]);
});

test("what it writes is in its log, one whole message at a time, and so is the end of what it has done", () => {
    const told = linesOf("grok", "log").flatMap((l) => grok.log!.means(l) as { is: string; id: string; text: string }[]), wrote = told.filter((t) => t.is === "writes");
    assert.deepEqual(told.map((t) => t.is), ["writes", "tool-over", "writes"]);
    assert.equal(wrote[0]!.text, "I'll list the files in this folder, then write twelve lines about bread.");
    assert.notEqual(wrote[0]!.id, wrote[1]!.id);
});

test("what its screen says", () => {
    const names = ["at-start", "at-rest", "stopped", "works", "typed", "typed-command", "sign-in", "asks-trust", "asks-change", "asks-change-ours", "asks-command", "asks-tool", "asks-page", "asks-ours", "asks-helper"];
    const seen = Object.fromEntries(names.map((name) => { const s = screen(name); return [name, [grok.rests!(s) && "rests", grok.busy(s) && "busy", grok.setup(s) && "set up", grok.gate(s)?.what].filter(Boolean).join(", ")]; }));
    assert.deepEqual(seen, {
        "at-start": "", "at-rest": "rests", stopped: "rests", works: "busy", typed: "", "typed-command": "", "sign-in": "set up",
        "asks-trust": "trust", "asks-change": "tool", "asks-change-ours": "tool", "asks-command": "tool", "asks-tool": "tool", "asks-page": "tool", "asks-ours": "tool", "asks-helper": "tool",
    });
    const gate = (name: string): Gate => grok.gate(screen(name))!, means = (name: string): unknown => gate(name).means;
    assert.deepEqual(means("asks-command"), { yes: 1, no: 2, always: -1 }, "never the ones that would be kept in its settings, nor the one that ends all questions");
    assert.deepEqual([means("asks-tool"), means("asks-page"), means("asks-ours"), means("asks-helper")], [{ yes: 1, no: 2, always: -1 }, { yes: 1, no: 2, always: -1 }, { yes: 0, no: 1, always: -1 }, { yes: 0, no: 1, always: -1 }]);
    assert.deepEqual(means("asks-change"), { yes: 1, no: 2, always: 0 }, "but there's one that's only for this session");
    assert.deepEqual(means("asks-change-ours"), { yes: 1, no: 2, always: -1 }, "but not when a hook has made it ask, and would again");
    assert.deepEqual([gate("asks-command").detail, gate("asks-ours").detail], ["Initialize a git repository\ngit init", "Print the machine hostname\nhostname"], "without what else can be done there");
    assert.deepEqual([gate("asks-trust").detail, gate("asks-trust").keys], ["D:\\cake", ["y", "n"]]);
    // words that look like its questions aren't any
    assert.equal(grok.gate(screen("at-rest").replace("Leave that out.", "Do you trust the contents of this directory?\n   D:\\cake\n   Yes, proceed     y\n   No, quit     n\n")), null);
    const fake = grok.gate(screen("asks-command").replace("Initialize a git repository\n  │  │", "Look at it\n  │  2 (•) Yes, proceed\n  │  4 (○) No, reject\n  │  │"))!;
    assert.deepEqual([fake.options, fake.at, fake.means], [gate("asks-command").options, 1, { yes: 1, no: 2, always: -1 }]);
    assert.match(fake.detail, /^Look at it\n/);
    assert.ok(grok.holds(screen("typed"), "--- one (1) ---\ntwo\n\nthree \"x\"\n--- end ---"));
    assert.ok(!grok.holds(screen("works"), "Run the command ping"), "what stands above its box isn't in there any more");
    assert.deepEqual(["A cake for Friday - grok", "grok", "- - Thinking - A cake for Friday - grok", "! Action required - A cake for Friday - grok"].map((t) => grok.title(t)), ["A cake for Friday", null, null, null]);
});

test("how it's started: nothing is written where it works, nor in its settings", async () => {
    const dir = folder(), run = path.join(dir, "run"), work = path.join(dir, "work"), home = path.join(dir, "home"), kept = path.join(home, "sessions", encodeURIComponent(work), "abc");
    fs.mkdirSync(work);
    const start: Start = { name: "Boo", model: "default", effort: null, chat: false, own: path.join(dir, "own (1) [a]"), cwd: work, permissions: "auto", options: [], env: { GROK_HOME: home }, reads: [], ownMemory: false, guarded: [path.join(dir, "allowed.json")], hidden: [path.join(dir, "data")], run, trusted: true, keeps: path.join(dir, "keeps"), bin: path.join(dir, "bin"), resume: null, instructions: "Your name is \"Boo\".\n---\n${HOME}", url: "http://127.0.0.1:1", key: "s3cret", tools: () => [] };
    await grok.find();
    const go = (o: Partial<Start> = {}): ReturnType<typeof grok.launch> => grok.launch({ ...start, ...o }), args = (o: Partial<Start> = {}): string[] => go(o).args, all = (a: string[], n: string): string[] => a.flatMap((x, i) => (x === n ? [a[i + 1]!] : []));
    const at = (f: string): string => f.replaceAll("\\", "/"), own = `Edit(${at(dir)}/own ?1? ?a?/**)`, a = args(), file = (): string => fs.readFileSync(path.join(run, "agorable.md"), "utf8");
    assert.deepEqual([all(a, "--agent"), all(a, "--permission-mode"), all(a, "--allow")], [[path.join(run, "agorable.md")], ["auto"], ["MCPTool(agorable__*)", own]]);
    assert.deepEqual(all(a, "--deny"), [`Edit(${at(start.guarded[0]!)})`, `Read(${at(start.hidden[0]!)})`, `Read(${at(start.hidden[0]!)}/**)`]);
    assert.ok(a.includes("--no-memory") && !args({ ownMemory: true }).includes("--no-memory"));
    // its instructions are as they are, whatever is in them, and the hooks don't have the key in them
    assert.ok(file().includes(`\n<agorable>\n${start.instructions}\n`));
    assert.equal(file().split("s3cret").length, 2, "only for its tools, where it isn't filled in");
    assert.ok(file().includes('url: "http://127.0.0.1:1/hook/Stop?key=${AGORABLE_KEY}"'));
    // how much it asks
    const free = (): unknown[] => { const { searchParams: u } = new URL(/url: "(.*PreToolUse[^"]*)"/.exec(file())![1]!); return [JSON.parse(u.get("free") ?? "null"), u.get("judge")]; };
    assert.deepEqual([all(args({ permissions: "ask" }), "--permission-mode"), ...free()], [["default"], [start.own], "no"]);
    assert.deepEqual([all(args({ permissions: "edits" }), "--permission-mode"), ...free()], [["default"], [start.own, work], "no"]);
    assert.deepEqual([all(args({ permissions: "auto" }), "--permission-mode"), ...free()], [["auto"], [start.own, work], null]);
    assert.deepEqual(all(args({ permissions: "edits" }), "--allow"), ["MCPTool(agorable__*)", own, `Edit(${at(work)}/**)`]);
    assert.deepEqual([all(args({ permissions: "never" }), "--permission-mode"), ...free()], [["bypassPermissions"], null, null]);
    // its model, without a word of it in the user's settings
    assert.ok(!args({ model: "grok-4.6" }).some((x) => /^(-m|--model)$/.test(x)));
    assert.equal(go().env.GROK_CONFIG, undefined);
    assert.deepEqual(JSON.parse(go({ model: "grok-4.6", env: { GROK_CONFIG: '{"features":{"a":true},"models":{"b":1}}' } }).env.GROK_CONFIG!), { features: { a: true }, models: { b: 1, default: "grok-4.6" } });
    assert.deepEqual(JSON.parse(go({ effort: "low" }).env.GROK_CONFIG!), { models: { default_reasoning_effort: "low" } });
    // one that goes on: it's told what's true now, and nothing else changes in what it was told
    fs.mkdirSync(kept, { recursive: true });
    fs.writeFileSync(path.join(kept, "summary.json"), JSON.stringify({ info: { id: "abc", cwd: work }, current_model_id: "grok-4.7", more: 1 }));
    fs.writeFileSync(path.join(kept, "system_prompt.txt"), "You are Grok.\n\n<agorable>\nYour name was Bo.\n</agorable>\n\nMore.");
    const on = args({ resume: "abc" }), summary = (at = kept): unknown => JSON.parse(fs.readFileSync(path.join(at, "summary.json"), "utf8"));
    assert.deepEqual([all(on, "--resume"), all(on, "--system-prompt-file"), summary()], [["abc"], [path.join(run, "prompt.md")], { info: { id: "abc", cwd: work }, current_model_id: "grok-4.7", more: 1 }]);
    const told = fs.readFileSync(path.join(run, "prompt.md"), "utf8");
    assert.ok(told.startsWith("You are Grok.\n\n<agorable>\nYour name is \"Boo\".") && told.endsWith("</agorable>\n\nMore.") && !told.includes("Bo.\n"));
    args({ resume: "abc", model: "grok-4.6" });
    assert.deepEqual(summary(), { info: { id: "abc", cwd: work }, current_model_id: "grok-4.6", more: 1 });
    // it opens where it's kept: in another folder, it's kept somewhere else, by the names that Grok gives those
    const other = path.join(dir, "it's (2)"), far = path.join(dir, "x".repeat(200), "My Long Project (2) - a_b.c & \u00c9t\u00e9"), at2 = path.join(home, "sessions", `${encodeURIComponent(dir + path.sep)}it%27s%20%282%29`, "abc"), at3 = path.join(home, "sessions", `my-long-project-2-a-b-c-t-${blake3(far).slice(0, 16)}`, "abc");
    assert.deepEqual(all(args({ resume: "abc", cwd: other }), "--resume"), ["abc"]);
    assert.deepEqual([fs.existsSync(kept), summary(at2)], [false, { info: { id: "abc", cwd: other }, current_model_id: "grok-4.6", more: 1 }]);
    assert.ok(fs.readFileSync(path.join(run, "prompt.md"), "utf8").includes(`\nYou work in ${other}.\n`));
    args({ resume: "abc", cwd: far });
    assert.deepEqual([fs.existsSync(at2), (summary(at3) as { info: { cwd: string } }).info.cwd, fs.readFileSync(path.join(at3, "..", ".cwd"), "utf8")], [false, far, far]);
    assert.ok(!args({ resume: "gone" }).includes("--system-prompt-file"));
    assert.deepEqual([fs.readdirSync(work), fs.readdirSync(home)], [[], ["sessions"]]);
    assert.match(grok.refuses(["--resume=abc"])!, /Agorable uses --resume itself/);
    assert.match(grok.refuses(["--yolo"])!, /under “Permissions”/);
    assert.match(grok.refuses(["-m", "grok-4.6"])!, /under “Model”/);
    assert.match(grok.refuses(["--add-dir", "/a"])!, /only works in one folder/);
    assert.match(grok.refuses(["--effort", "low"])!, /under “Model”/);
    assert.equal(grok.refuses(["--no-alt-screen"]), null);
});

test("what it has learned about a folder: there's one memory for a repository, by where it comes from, and one for each other folder", async () => {
    // (these are BLAKE3's own examples)
    assert.deepEqual(["", "abc"].map((t) => blake3(t).slice(0, 16)), ["af1349b9f5f9a1a6", "6437b3ac38465133"]);
    const home = folder(), dir = folder(), was = process.env.GROK_HOME, repo = path.join(dir, "Copy"), deep = path.join(repo, "src"), tree = path.join(dir, "tree"), alone = path.join(dir, "My Notes"), its = path.join(home, "memory-v2", "workspaces");
    process.env.GROK_HOME = home;
    try {
        for (const d of [path.join(repo, ".git", "worktrees", "tree"), deep, tree, alone]) fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(tree, ".git"), `gitdir: ${repo.replaceAll("\\", "/")}/.git/worktrees/tree\n`);
        const learned = (name: string): string => { const topics = path.join(its, name, "topics"); fs.mkdirSync(topics, { recursive: true }); fs.writeFileSync(path.join(topics, "testing.md"), "They need the network.\n"); fs.writeFileSync(path.join(its, name, "MEMORY.md"), "- made by itself\n"); return topics; };
        const one = learned(`repo-name-${blake3("Some/Repo.Name").slice(0, 8)}`), notes = learned(`my-notes-${blake3(alone).slice(0, 8)}`);
        assert.equal(grok.knows!(repo, {}), null, "it doesn't come from there");
        for (const url of ["git@git.example.com:Some/Repo.Name.git", "https://git.example.com/Some/Repo.Name", "ssh://me@git.example.com:2222/Some/Repo.Name.git"]) {
            fs.writeFileSync(path.join(repo, ".git", "config"), `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`);
            assert.deepEqual([repo, deep, tree].map((d) => grok.knows!(d, {})), Array(3).fill({ dir: one, about: repo }), url);
        }
        const link = path.join(dir, "link");
        fs.symlinkSync(alone, link, "junction");
        assert.deepEqual([grok.knows!(alone, {}), grok.knows!(dir, {}), grok.knows!(link, {})], [{ dir: notes, about: alone }, null, { dir: notes, about: link }]);
        await using t = await begin(grok);
        assert.deepEqual(t.a.movesIn(deep).known, { from: "Grok Build", many: 1 });
        const boo = t.hatch({ folder: deep });
        assert.equal(fs.readFileSync(path.join(t.a.home.memoryOf(boo), "from-grok-build", "Copy", "testing.md"), "utf8"), "They need the network.\n");
    } finally { if (was === undefined) delete process.env.GROK_HOME; else process.env.GROK_HOME = was; }
});

test("a key in an address is only good for hooks", async () => {
    const heard: unknown[] = [], server = new Server((key) => (key === "s3cret" ? { tools: [], call: () => ({ text: "" }), do: () => ({ text: "" }), hook: (event, body) => { heard.push([event, body]); return { ok: true }; } } : null));
    await server.listen();
    const post = async (at: string, headers = {}): Promise<number> => (await fetch(`${server.url}${at}`, { method: "POST", body: '{"a":1}', headers })).status;
    try {
        assert.deepEqual(await Promise.all([post("/hook/Stop?key=s3cret&free=%5B%22a%20b%22%5D"), post("/hook/Stop?key=other"), post("/hook/Stop"), post("/mcp?key=s3cret"), post("/do/say?key=s3cret"), post("//?key=s3cret"), post("/hook/Stop?key=s3cret", { origin: "https://example.com" })]), [200, 401, 401, 401, 401, 401, 403]);
        assert.deepEqual(heard, [["Stop", { a: 1, free: '["a b"]' }]]);
    } finally { server.close(); }
});

test("it goes on with what's true now, on another model and in another folder", async () => {
    const home = folder(), work = path.join(folder(), "it's (2)"), t = await begin(grok, { env: { GROK_HOME: home } });
    fs.mkdirSync(work);
    const boo = t.hatch({ model: "grok-4.7-build-fast" });
    t.a.write(boo, "!say one");
    await until(() => t.lines(boo).some((l) => l.text === "one"));
    await t.idle(boo);
    t.a.change(boo, { personality: "You love plums.", model: "grok-4.6", folder: work });
    await using u = await t.again();
    u.a.answer(boo, (await until(() => u.a.live(boo).ask)).id, "yes");
    u.a.write(boo, "!say two");
    await until(() => u.lines(boo).some((l) => l.text === "two"));
    const all = u.entries() as unknown as Record<string, unknown>[], told = all.filter((e) => e.told);
    assert.deepEqual(told.map((e) => [e.model, /You love plums/.test(String(e.told)), String(e.told).split("<agorable>").length, e.works === work]), [["grok-4.7-build-fast", false, 2, false], ["grok-4.6", true, 2, true]]);
    const kept = fs.readdirSync(path.join(home, "sessions")).flatMap((d) => fs.readdirSync(path.join(home, "sessions", d)));
    assert.equal(kept.length, 1, "it's the same session, that has moved");
    assert.ok((all.filter((e) => e.started).at(-1)!.args as string[]).includes(kept[0]!));
    assert.ok(!all.some((e) => e.settings), "and the user's own usual model is still theirs");
});

test("where it works is a link: it goes on where it was, and isn't asked about that folder by either of its names", async () => {
    const home = folder(), { real, link } = linked(), t = await begin(grok, { env: { GROK_HOME: home } }), boo = t.hatch({ folder: link, permissions: "edits" }), out = path.join(link, "out", "c.txt");
    t.a.write(boo, `!write ${path.join(link, "a.txt")} yes\n!write ${path.join(real, "b.txt")} yes\n!write ${out} yes\n!say one`);
    t.a.answer(boo, (await until(() => (t.a.live(boo).ask?.kind === "trust" ? t.a.live(boo).ask : null))).id, "yes");
    const q = await until(() => (t.a.live(boo).ask?.kind === "tool" ? t.a.live(boo).ask : null));
    assert.deepEqual([q.what, q.detail, q.always], ["Write a file", out, false]);
    t.a.answer(boo, q.id, "yes");
    await until(() => t.lines(boo).some((l) => l.text === "one"));
    await t.idle(boo);
    const all = path.join(home, "sessions"), kept = (): string[] => fs.readdirSync(all).flatMap((d) => fs.readdirSync(path.join(all, d)).map((id) => `${decodeURIComponent(d)} ${id}`)), before = kept();
    assert.deepEqual([before.length, before[0]!.startsWith(`${real} `)], [1, true]);
    await using u = await t.again();
    u.a.write(boo, "!say two");
    await until(() => u.lines(boo).some((l) => l.text === "two"));
    assert.deepEqual(kept(), before);
});

test("the user has it decide by itself: one that asks still asks, but not about its own folder", async () => {
    await using t = await begin(grok, { env: { PRETEND_MODE: "auto" } });
    const boo = t.hatch({ permissions: "ask" }), mine = path.join(t.a.get(boo).folder ?? path.join(t.home, "assistants", boo), "note.md");
    t.a.write(boo, `!write ${mine} yes\n!run echo one\n!say done`);
    const q = await until(() => t.a.live(boo).ask);
    assert.deepEqual([q.what, q.detail], ["Run a command", "echo one"]);
    t.a.answer(boo, q.id, "yes");
    await until(() => t.lines(boo).some((l) => l.text === "done"));
    assert.deepEqual(t.all().flatMap((e) => (e.asks ? [e.asks] : [])), ["echo one"]);
    const pip = t.hatch({ name: "Pip", permissions: "auto" });
    t.a.write(pip, "!run echo two\n!say done");
    await until(() => t.lines(pip).some((l) => l.text === "done"));
    assert.equal(t.a.live(pip).ask, null);
});

test("what Grok doesn't allow by itself is told. The user's own no isn't told twice, wherever they've said it", async () => {
    await using t = await begin(grok);
    const boo = t.hatch({ permissions: "auto" }), pip = t.hatch({ name: "Pip", permissions: "ask" }), told = (id: string): unknown[] => t.lines(id).flatMap((l) => (l.asked ? [[l.asked.answer, l.asked.what, l.asked.detail, l.text]] : []));
    t.a.write(boo, "!run curl https://example.com\n!say done");
    await until(() => t.lines(boo).some((l) => l.text === "done"));
    assert.deepEqual(told(boo), [["blocked", "Run a command", "curl https://example.com", "Grok Build didn't allow that, and doesn't say why."]]);
    t.a.write(pip, "!run echo one");
    t.a.answer(pip, (await until(() => t.a.live(pip).ask)).id, "no");
    await until(() => t.all().some((e) => /The user said no to this/.test(String(e.got ?? ""))));
    await t.idle(pip);
    t.a.write(pip, "!run echo two");
    await until(() => t.a.live(pip).ask);
    await shown(t, pip);
    t.a.input(pip, grok.keys.down);
    await new Promise((r) => setTimeout(r, 300));
    t.a.input(pip, grok.keys.enter);
    await until(() => t.all().some((e) => e.ran === "echo two"));
    await t.idle(pip);
    assert.deepEqual([told(pip), t.a.live(pip).ask], [[["no", "Run a command", "echo one", ""]], null]);
});

test("nobody's signed in: what's written waits until somebody is, and none of it is lost", async () => {
    await using t = await begin(grok, { env: { PRETEND_SIGNED: "out" } });
    const boo = t.hatch();
    t.a.write(boo, "!say Hello.");
    await until(() => t.a.live(boo).needs);
    t.a.note(boo, "The oven is on.");
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(t.a.live(boo).waiting.length, 2);
    void t.a.signIn(boo);
    await until(() => t.a.live(boo).needs === "terminal");
    await shown(t, boo);
    t.a.input(boo, "1234\r");
    await until(() => t.lines(boo).some((l) => l.text === "Hello."));
    await until(() => t.all().some((e) => /The oven is on/.test(String(e.got ?? e.given ?? ""))));
    assert.equal(t.a.live(boo).needs, null);
    assert.ok(!t.all().some((e) => e.dropped));
});

test("whoever looks after this computer has turned its hooks off: it says so, instead of never answering", async () => {
    const home = folder(), file = path.join(home, "requirements.toml");
    await using t = await begin(grok, { env: { GROK_HOME: home } });
    fs.writeFileSync(file, "[hooks]\n# nothing else\nallow_managed_hooks_only = true\n");
    const chat = t.chat("Hello"), last = (): string => t.lines(chat).at(-1)?.text ?? "";
    await until(() => t.a.live(chat).status === "failed" || /needs Grok Build's hooks/.test(last()));
    assert.equal(last(), `Agorable needs Grok Build's hooks, and “allow_managed_hooks_only” turns them off in ${file} (set by whoever manages this computer).`);
    assert.ok(!t.all().some((e) => e.started));
    fs.writeFileSync(file, "allow_managed_hooks_only = false\n");
    t.a.write(chat, "Hello again");
    await until(() => t.lines(chat).some((l) => l.text === "You said: Hello again"));
});

void works(grok, { always: false, judges: true, start: () => begin(grok, { env: { GROK_HOME: folder() } }) });
