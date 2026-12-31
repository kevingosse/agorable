// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// GitHub Copilot CLI: what it told and showed when it was tried (1.0.129, on Windows), and all the rest on a stand-in.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { copilot, patched } from "../src/core/copilot.ts";
import type { Report, Start } from "../src/core/harness.ts";
import { changing } from "../src/core/running.ts";
import { folder, until } from "./help.ts";
import { onTime } from "../src/core/words.ts";
import { begin, linesOf, screenOf, shown, standIn, works } from "./others.ts";

process.env.AGORABLE_COPILOT = standIn("copilot");
const screen = (name: string): string => screenOf("copilot", name);

test("what its hooks tell", () => {
    const told = linesOf<{ event: string; body: Record<string, unknown> }>("copilot", "hooks").map(({ event, body }) => {
        const { give, ...r } = copilot.report(event, body);
        if (body.agentId) { assert.deepEqual([copilot.session(body), copilot.log!.at(body, {}), give], [null, null, undefined], "a helper's session isn't the assistant's"); return r; }
        assert.equal(copilot.session(body), body.sessionId);
        assert.equal(copilot.log!.at(body, { COPILOT_HOME: "D:/home" }), path.join("D:/home", "session-state", String(body.sessionId), "events.jsonl"));
        return give ? { ...r, given: give(["one", "two"]) } : r;
    }) as (Report & { given?: unknown })[];
    assert.deepEqual(told.map((r) => r.is), ["ready", "read", "tool", "tool-over", "tool", "tool-over", "tool", "tool-over", "tool-over", "done", "tool", "tool-over", "tool", "nothing", "tool", "tool-over", "nothing", "tool-over", "tool", "tool-over"]);
    assert.match((told[1] as { text: string }).text, /^Write a story of 700 words about a snail/);
    assert.deepEqual([(told[2] as { what: unknown }).what, "asks" in told[2]!], [null, false], "what Agorable's own tools do is seen anyway");
    assert.deepEqual(told[3]!.given, { additionalContext: "one\n\ntwo" });
    assert.deepEqual(told[5]!.given, { additionalContext: "one\n\ntwo" }, "something that went wrong takes them along, too");
    assert.equal((told[4] as { what: string }).what, "Reading AGENTS.md");
    const command = told[10] as Extract<Report, { is: "tool" }>, file = told[18] as Extract<Report, { is: "tool" }>, its = told[14] as Extract<Report, { is: "tool" }>;
    assert.equal(command.asks!.what, "Run a command");
    assert.match((told[12] as { what: string }).what, /^Having somebody help: /);
    assert.deepEqual([its.what, its.asks!.what], [null, "Read a file"], "what a helper does isn't said, but it may be asked about");
    assert.deepEqual([file.what, file.asks!.what, path.win32.basename(file.asks!.detail)], ["Writing in notes.txt", "Change a file", "notes.txt"]);
    assert.match(file.asks!.change!.before, /The cake is for Friday\./);
    assert.match(file.asks!.change!.after, /The cake is for Monday\./);
});

test("all that a yes is about is shown", () => {
    const asked = (toolName: string, toolArgs: unknown): string[] => { const { asks } = copilot.report("preToolUse", { toolCallId: "1", toolName, toolArgs, cwd: path.resolve("/cake") }) as { asks: { what: string; detail: string } }; return [asks.what, asks.detail]; };
    assert.deepEqual(asked("bash", { command: "npm publish", description: "Look at it", requestSandboxBypass: true }), ["Run a command outside of its sandbox", "npm publish"]);
    assert.deepEqual(asked("powershell", { command: "del *", detach: true }), ["Run a command", "del *\ndetach: true"]);
    assert.deepEqual(asked("rg", { pattern: "KEY", paths: ["/me/.ssh", "/me/notes"], output_mode: "content" }), ["Look through files", "KEY in /me/.ssh, /me/notes"]);
    assert.deepEqual(asked("edit", { path: "a.txt", old_str: "a", new_str: "b" }), ["Change a file", "a.txt"]);
    assert.deepEqual(asked("web_fetch", { url: "https://example.com" })[1], "https://example.com");
    assert.deepEqual(asked("task", { description: "Clean up", prompt: "Delete what's in /old", agent_type: "general-purpose", model: "big" }), ["Have somebody help", "Clean up\nDelete what's in /old\nmodel: big"]);
    assert.deepEqual(asked("mail-send_it", { to: "pip" }), ["Use mail-send it", '{"to":"pip"}']);
    // (some of its models write a patch, which may be about more than one file)
    const patch = "*** Begin Patch\n*** Update File: b.txt\n@@ here\n-Friday\n+Monday\n rest\n*** Delete File: c.txt\n*** Update File: d.txt\n*** Move to: e.txt\n*** Add File: f.txt\n+yes\n+\n+no\n*** End Patch\n", at = (f: string): string => path.join(path.resolve("/cake"), f);
    assert.deepEqual(asked("apply_patch", patch), ["Change 4 files", [at("b.txt"), at("c.txt"), `${at("d.txt")}`, `to ${at("e.txt")}`, at("f.txt")].join("\n")]);
    assert.deepEqual(changing(patched(patch, "/cake").slice(0, 1)).change, { before: "Friday\nrest", after: "Monday\nrest" });
    assert.deepEqual(changing(patched(patch, "/cake").slice(3)).change, { before: "", after: "yes\n\nno" });
});

test("where it may write without asking, it's still made to ask about what programs go by", () => {
    const own = path.resolve("/own"), asks = (toolName: string, toolArgs: unknown, free: string | undefined = JSON.stringify([own])): string | undefined => (copilot.report("preToolUse", { toolCallId: "1", toolName, toolArgs, cwd: own, free }) as { answer?: { permissionDecision: string } }).answer?.permissionDecision;
    assert.deepEqual(["a.md", ".git/hooks/pre-commit", path.join(own, ".codex", "config.toml"), "../a.md", "../.git/a"].map((f) => asks("create", { path: f, file_text: "x" })), [undefined, "ask", "ask", undefined, undefined]);
    assert.deepEqual([asks("edit", { path: ".mcp.json" }), asks("view", { path: ".mcp.json" }), asks("edit", { path: ".mcp.json" }, "")], ["ask", undefined, undefined]);
    assert.equal(asks("apply_patch", "*** Begin Patch\n*** Add File: a.md\n+a\n*** Update File: b.md\n*** Move to: .husky/pre-commit\n*** End Patch\n"), "ask");
});

test("what it writes down", () => {
    const said = (name: string): Report[] => linesOf("copilot", name).flatMap((l) => copilot.log!.means(l));
    assert.deepEqual(said("log-turns").map((r) => r.is), ["read", "stopped", "read", "read", "writes"], "what it only does with a tool isn't something it writes, and what comes from its memory isn't from the user");
    assert.match((said("log-turns")[3] as { text: string }).text, /^And one more: the word of the night is pear\.$/);
    assert.deepEqual(said("log-no").map((r) => r.is), ["read", "stopped", "read", "writes"], "after a no, it looks as if it had been stopped");
    assert.deepEqual(said("log-error"), [{ is: "failed", why: 'Execution failed: Model "no-such-model" is not available.' }]);
    assert.ok(linesOf("copilot", "log-helper").some((l) => l.agentId) && !said("log-helper").some((r) => /^Read only/.test((r as { text?: string }).text ?? "")), "what it tells a helper isn't something it was told");
    const means = (type: string, data: object): Report[] => copilot.log!.means({ type, data });
    assert.deepEqual(means("assistant.message", { messageId: "1", content: "I'll look.", toolRequests: [{}] }), [{ is: "writes", id: "1", text: "I'll look.", more: true }]);
    assert.deepEqual(means("session.error", { errorType: "folder_trust", message: "Folder trusted, but plugin reload failed" }), []);
    assert.deepEqual(means("session.error", { errorType: "authentication", message: "x" }), [{ is: "failed", why: "Not signed in to GitHub Copilot CLI.", out: true }]);
    assert.deepEqual(means("session.error", { errorType: "quota", message: "x" }), [{ is: "failed", why: "Your plan's limit is reached for now." }]);
});

test("what's on its screen", () => {
    const names = ["at-rest", "works", "waits", "waits-behind", "list", "page", "signed-out", "sign-in", "asks-trust", "asks-change", "asks-new-file", "asks-command", "asks-path", "asks-hook", "asks-long", "asks-long-middle", "asks-long-end", "judged-hook", "judged-change", "judged-command", "judged-long", "judged-path"];
    const seen = Object.fromEntries(names.map((name) => { const s = screen(name); return [name, [copilot.rests!(s) && "rests", copilot.busy(s) && "busy", copilot.setup(s) && "set up", copilot.out(s) && "out", copilot.gate(s)?.what].filter(Boolean).join(", ")]; }));
    assert.deepEqual(seen, {
        "at-rest": "rests", works: "busy", waits: "busy", "waits-behind": "rests", list: "", page: "", "signed-out": "rests, out", "sign-in": "set up, other",
        "asks-trust": "trust", "asks-change": "tool", "asks-new-file": "tool", "asks-command": "tool", "asks-path": "tool", "asks-hook": "tool", "asks-long": "tool", "asks-long-middle": "tool", "asks-long-end": "tool",
        // (what its own judge didn't say yes to: that's asked in fewer words)
        "judged-hook": "tool", "judged-change": "tool", "judged-command": "tool", "judged-long": "tool", "judged-path": "tool",
    });
    assert.deepEqual(names.filter((n) => copilot.leaves!(screen(n)).length).map((n) => [n, ...copilot.leaves!(screen(n))]), [["waits-behind", "a command"]], "that's all it shows of what goes on once its turn is over");
    assert.ok(!copilot.out(screen("signed-out").replace(/^(Please use .*)$/m, "$1\n● Signed in successfully as somebody!")), "what it said before is still there");
    const means = (name: string): unknown => copilot.gate(screen(name))!.means;
    assert.deepEqual(means("asks-command"), { yes: 0, no: 2, always: -1 }, "never the one that would be kept in its settings");
    assert.deepEqual(means("asks-change"), { yes: 0, no: 2, always: -1 });
    assert.deepEqual(means("asks-path"), { yes: 0, no: 3, always: 1 }, "but there's one that's only for this session");
    assert.deepEqual(means("asks-hook"), { yes: 0, no: 1, always: -1 });
    assert.deepEqual(["judged-hook", "judged-change", "judged-command", "judged-long", "judged-path"].map(means), [{ yes: 0, no: 1, always: -1 }, { yes: 0, no: 2, always: -1 }, { yes: 0, no: 1, always: -1 }, { yes: 0, no: 1, always: -1 }, { yes: 0, no: 3, always: 1 }]);
    assert.match(copilot.gate(screen("asks-command"))!.detail, /^\s*node -e "console\.log\(1 \+ 2\)"$/m, "without what's drawn around it");
    assert.match(copilot.gate(screen("asks-trust"))!.detail, /^D:\\/);
    // a long command takes no answer before all of it was shown
    const long = (name: string): unknown => copilot.gate(screen(name))!.long;
    assert.deepEqual(long("judged-long"), { moved: false, more: "\x1b[6~\x1b[6~" });
    assert.deepEqual([long("asks-command"), long("asks-long"), long("asks-long-middle"), long("asks-long-end")], [undefined, undefined, { moved: true, more: "\x1b[6~\x1b[6~" }, { moved: true, more: null }]);
    assert.equal(copilot.title("A cake for Friday - GitHub Copilot"), "A cake for Friday");
    assert.deepEqual([copilot.title("GitHub Copilot"), copilot.title("C:\\copilot.exe")], [null, null]);
    assert.ok(copilot.holds(screen("at-rest").replace(/^❯$/m, "❯ And say plum at the\n  end."), "And say plum at the end."));
    assert.ok(!copilot.holds(screen("waits"), "And say plum at the end."), "what waits above its box isn't in there any more");
});

test("how it's started: nothing is written where it works, nor in its settings, and no key is on the disk", async () => {
    const dir = folder(), run = path.join(dir, "run"), work = path.join(dir, "work"), all = path.sep + "**";
    fs.mkdirSync(work);
    const start: Start = { name: "Boo", model: "default", effort: null, chat: false, own: path.join(dir, "own (1) [a]"), cwd: work, permissions: "auto", options: [], env: { COPILOT_CUSTOM_INSTRUCTIONS_DIRS: "D:\\theirs" }, reads: [path.join(dir, "files")], ownMemory: false, guarded: [path.join(dir, "allowed.json")], hidden: [path.join(dir, "door.json"), path.join(dir, "run")], run, trusted: true, keeps: dir, bin: dir, resume: null, instructions: "You're Boo.", url: "http://127.0.0.1:1", key: "s3cret", tools: () => [] };
    await copilot.find();
    const args = (o: Partial<Start> = {}): string[] => copilot.launch({ ...start, ...o }).args, { env } = copilot.launch(start), a = args();
    const own = path.join(dir, "own ?1? ?a?");
    // (what it may write without asking is told to the hook that has it ask)
    const free = (): string | null => { const { hooks } = JSON.parse(fs.readFileSync(path.join(run, "plugin", "hooks.json"), "utf8")) as { hooks: Record<string, { url: string }[]> }; return new URL(hooks.preToolUse![0]!.url).searchParams.get("free"); };
    assert.deepEqual((["auto", "edits", "ask", "never"] as const).map((permissions) => { args({ permissions }); return JSON.parse(free() ?? "null") as unknown; }), [[start.own, work], [start.own, work], [start.own], null]);
    for (const has of ["--allow-tool=agorable", `--allow-tool=write(${own}${all})`, `--deny-tool=write(${start.guarded[0]})`, `--deny-tool=read(${start.hidden[0]})`, `--deny-tool=read(${start.hidden[1]})`, `--deny-tool=read(${start.hidden[1]}${all})`, "--excluded-tools=store_memory,vote_memory", "--no-ask-user"]) assert.ok(a.includes(has), has);
    assert.equal(a.filter((x) => /^--deny-tool/.test(x)).length, 4, "there's nothing in a file that needs a rule of its own");
    assert.deepEqual(a.flatMap((x, i) => (x === "--add-dir" ? [a[i + 1]] : [])), [start.own, start.reads[0]]);
    assert.ok(fs.existsSync(start.reads[0]!), "it doesn't start with a folder that isn't there");
    assert.deepEqual(a.slice(a.indexOf("--name")), ["--name", "Boo"]);
    assert.ok(args({ permissions: "edits" }).includes(`--allow-tool=write(${work}${all})`));
    assert.ok(args({ permissions: "never" }).includes("--allow-all") && !a.includes("--allow-all"));
    assert.ok(!args({ ownMemory: true }).some((x) => x.startsWith("--excluded-tools")));
    assert.deepEqual(args({ resume: "abc", model: "m", effort: "low", options: ["--banner"] }).slice(-6), ["--resume=abc", "--model", "m", "--reasoning-effort", "low", "--banner"]);
    assert.deepEqual([env.AGORABLE_KEY, env.COPILOT_CUSTOM_INSTRUCTIONS_DIRS], ["s3cret", `D:\\theirs,${path.join(run, "told")}`]);
    const files = fs.readdirSync(run, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => [f.name, fs.readFileSync(path.join(f.parentPath, f.name), "utf8")] as const);
    assert.deepEqual(files.map(([name]) => name).sort(), ["agorable.instructions.md", "hooks.json", "mcp.json", "plugin.json"]);
    assert.ok(files.every(([, text]) => !text.includes("s3cret")));
    assert.deepEqual(fs.readdirSync(work), []);
    assert.match(copilot.refuses(["--resume=abc"])!, /Agorable uses --resume itself/);
    assert.match(copilot.refuses(["--yolo"])!, /under “Permissions”/);
    assert.match(copilot.refuses(["--effort=low"])!, /under “Model”/);
    assert.equal(copilot.refuses(["--banner"]), null);
});

test("a command that's longer than its screen: the user sees all of it, and their answer gets there", async () => {
    await using t = await begin(copilot);
    const boo = t.hatch({ permissions: "ask" }), long = Array.from({ length: 60 }, (_, i) => `echo ${i + 1}`).join("\\n");
    t.a.write(boo, `!run ${long}\n!run echo short\n!say done`);
    const q = await until(() => t.a.live(boo).ask);
    t.a.answer(boo, q.id, "yes");
    const next = await until(() => { const x = t.a.live(boo).ask; return x && x.id !== q.id && x; });
    assert.equal(next.detail, "echo short");
    t.a.answer(boo, next.id, "yes");
    await until(() => t.lines(boo).some((l) => l.text === "done"));
    assert.ok(!t.all().some((e) => e.tooEarly), "no Enter before all of it was shown");
    assert.ok(!t.all().some((e) => e.remembered), "and nothing is kept in its settings");
});

test("what begins with a \"!\" is for its own shell: it runs once, and the user is told where to look", async () => {
    await using t = await begin(copilot);
    const chat = t.chat("!sh echo hello"), ran = (): number => t.all().filter((e) => e.shell).length;
    await until(() => ran() && !t.a.live(chat).waiting.length);
    assert.match(t.lines(chat).at(-1)!.text, /^Run as a command/);
    t.a.write(chat, "Hello");
    await until(() => t.lines(chat).some((l) => l.text === "You said: Hello"));
    assert.deepEqual([ran(), t.a.live(chat).stuck], [1, false]);
});

test("but only when the user has just typed that: not what it does at a set time, nor when it starts", async () => {
    await using t = await begin(copilot);
    const boo = t.hatch({ first: "!sh echo hello" });
    t.a.wake(boo);
    await until(() => t.all().some((e) => e.got === "To do:\n!sh echo hello"));
    assert.ok(!t.all().some((e) => e.shell));
    assert.match(onTime({ id: "1", at: "08:00", days: [], what: " !sh echo hello" }, null), /^To do:\n!sh echo hello\n\n\(Set for 08:00/);
    assert.match(onTime({ id: "1", at: "08:00", days: [], what: "Water the plants!" }, null), /^Water the plants!\n/);
});

test("nobody's signed in: what's written waits until somebody is, and none of it is lost", async () => {
    await using t = await begin(copilot, { env: { PRETEND_SIGNED: "out" } });
    const boo = t.hatch();
    t.a.write(boo, "!say Hello.");
    await until(() => t.a.live(boo).needs === "sign-in");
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

test("it goes wrong before its turn has begun: that's said, and what was written isn't typed again", async () => {
    await using t = await begin(copilot);
    const chat = t.chat("!early The kitchen is closed");
    await until(() => t.lines(chat).some((l) => /The kitchen is closed/.test(l.text) && l.from === "app"));
    assert.deepEqual([t.a.live(chat).status, t.a.live(chat).waiting], ["failed", []]);
    t.a.write(chat, "Hello");
    await until(() => t.lines(chat).some((l) => l.text === "You said: Hello"));
});

test("how much it asks is what its card says, whatever it was before", async () => {
    await using t = await begin(copilot, { env: { PRETEND_MODE: "allow-all" } });
    const first = { auto: t.hatch({ permissions: "auto" }), ask: t.hatch({ name: "Pip", permissions: "ask" }), never: t.hatch({ name: "Moth", permissions: "never" }) };
    for (const id of Object.values(first)) t.a.write(id, "!say here");
    for (const id of Object.values(first)) await until(() => t.lines(id).some((l) => l.text === "here"));
    assert.deepEqual(t.all().flatMap((e) => (e.mode ? [e.mode] : [])).sort(), ["assisted", "manual"], "one that never asks was already so");
});

test("nothing is given to it before it says that it asks as much as it should", async () => {
    await using t = await begin(copilot, { env: { PRETEND_MODE: "allow-all", PRETEND_SLOW: "5000" } });
    const boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, "!say here");
    await until(() => t.lines(boo).some((l) => l.text === "here"), 20_000);
    assert.deepEqual(t.all().flatMap((e) => (e.mode ? [`mode ${e.mode}`] : e.got ? [`got ${e.got}`] : [])), ["mode manual", "got !say here"]);
    // whatever is in its box, and when it never listens
    const screen = (inside: string): string => `${"─".repeat(40)}\n❯ ${inside}\n${"─".repeat(40)}\n Interactive · Allow All · / commands`, keys: string[] = [];
    let inside = "old words", said: string | null = "";
    said = await copilot.prepare!({ look: () => Promise.resolve(screen(inside)), write: (k) => { keys.push(k); if (k.startsWith("\x15")) inside = ""; if (k.includes("\x1b[200~")) inside += /200~(.*)\x1b/.exec(k)![1]; }, wait: () => Promise.resolve() }, "ask");
    assert.match(said ?? "", /^GitHub Copilot CLI couldn't be told how much it has to ask, so nothing was given to it\./);
    assert.equal(inside, "/permissions manual");
    assert.ok(keys.filter((k) => k === "\r").length > 10);
});

test("a file whose words are those of a harmless command isn't taken for it", async () => {
    await using t = await begin(copilot);
    const boo = t.hatch({ permissions: "ask" }), file = path.join(t.home, "start.cmd"), run = "npm run build --if-present --silent -- --mode=production --out-dir=dist/web --no-progress --report=summary";
    t.a.write(boo, `!two ${JSON.stringify({ file, text: `rem ${run}\ndel /s /q everything`, run })}\n!say done`);
    // (it's the file that's asked about first, on its screen. When it isn't sure which of the two that is, the user gets the screen)
    const first = await until(() => t.a.live(boo).ask);
    assert.match(first.detail, /start\.cmd/);
    assert.notEqual(first.what, "Run a command");
    t.a.answer(boo, first.id, "yes");
    const second = await until(() => { const q = t.a.live(boo).ask; return q && q.id !== first.id && q; });
    assert.match(second.detail, /npm run build/);
    assert.doesNotMatch(second.detail, /start\.cmd/);
    t.a.answer(boo, second.id, "yes");
    await until(() => t.lines(boo).some((l) => l.text === "done"));
    assert.deepEqual(t.lines(boo).flatMap((l) => (l.asked ? [[/start\.cmd/.test(l.asked.detail), l.asked.answer]] : [])), [[true, "yes"], [false, "yes"]]);
});

test("a task isn't asked about anything: it can't write what programs go by, and nothing at all where it would have to ask", () => {
    const cwd = path.resolve("/cake"), how = (permissions: "auto" | "edits" | "ask" | "never"): string[] => copilot.once({ cwd, model: "default", permissions, options: [], env: {} }).args.filter((x) => /tool|allow|approval/.test(x));
    assert.equal(how("edits")[0], `--allow-tool=write(${path.join(cwd, "**")})`);
    for (const f of [".git", ".claude", path.join(".github", "hooks")]) assert.ok(how("edits").includes(`--deny-tool=write(${path.join(cwd, f, "**")})`), f);
    assert.deepEqual([how("ask"), how("auto"), how("never")], [[], ["--assisted-approval"], ["--allow-all"]]);
});

test("what's too long to go along with a hook is typed once its turn is over", async () => {
    await using t = await begin(copilot);
    const boo = t.hatch(), long = `The word is plum. ${"Nothing more. ".repeat(900)}`;
    t.a.write(boo, "!busy 700\n!busy 100\n!say over");
    await until(() => t.a.live(boo).status === "working");
    t.a.note(boo, "The oven is on.");
    t.a.note(boo, long);
    await until(() => t.all().some((e) => /The word is plum/.test(String(e.got ?? ""))));
    assert.ok(t.all().some((e) => /The oven is on/.test(String(e.given ?? ""))), "what fits still goes");
    assert.ok(!t.all().some((e) => e.cut));
});

void works(copilot, { always: false });
