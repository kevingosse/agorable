// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Codex: what it told Agorable when it was tried (0.178.0, on Windows, with a pretend model, as nobody was signed in), and all the
// rest on a stand-in.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { bare, codex, fresh, means } from "../src/core/codex.ts";
import type { Message } from "../src/core/codex.ts";
import type { Report } from "../src/core/harness.ts";
import { chatKey } from "../src/shared/types.ts";
import { until } from "./help.ts";
import { adds, begin, linesOf, RUNS, shown, standIn, works } from "./others.ts";

process.env.AGORABLE_CODEX = standIn("codex");
const TALK = "01a2c3cb-85a5-74b0-a640-6a6bee2e1653";
type Asks = Report & { is: "asks" };

test("what it tells", () => {
    const k = fresh(TALK, "D:\\cake"), told = linesOf<Message>("codex", "messages").flatMap((m) => means(m, k)), all = <T extends Report["is"]>(is: T) => told.filter((r): r is Report & { is: T } => r.is === is);
    assert.deepEqual(all("titled").map((r) => r.title), ["Nutmeg"]);
    assert.deepEqual(told.filter((r) => ["goes-on", "read", "done", "stopped"].includes(r.is)).map((r) => (r.is === "read" ? r.text.split("\n")[0]!.slice(0, 24) : r.is === "done" ? r.last : r.is)),
        ["goes-on", "!text Hi.", "Hi.", "goes-on", "!run Get-Content notes.t", "--- Note, from Agorable,", "All of it is done.", "goes-on", "!slow 60 word word word ", "stopped"], "what it got is told once");
    assert.deepEqual(all("tool").map((r) => r.what), ["Reading notes.txt", "Running `rg -n pie notes.txt`", "Running `git --version`", "Writing in cake.txt", "Writing in notes.txt", "Writing in 2 files", "Deleting old.txt", "Running `git --version`", "Running `git status`", "Using shopping: add item", "Using shopping: add item", null]);
    assert.deepEqual(new Set(all("tool-over").map((r) => r.id)), new Set(all("tool").map((r) => r.id)));
    assert.equal(all("writes").filter((r) => r.id === all("writes")[1]!.id).map((r) => r.text).join(""), "All of it is done.");
});

test("what it asks, and what a yes, a no and an always become", () => {
    const k = fresh(TALK, "D:\\cake"), asks = linesOf<Message>("codex", "messages").flatMap((m) => means(m, k)).filter((r): r is Asks => r.is === "asks");
    assert.deepEqual(asks.map((r) => [r.what, r.detail, r.change ?? null]), [
        ["Write a file", "D:\\cake\\cake.txt", { before: "", after: "yes" }],
        ["Change a file", "D:\\cake\\notes.txt", { before: "cake\npie\ntart", after: "cake\nplum pie\ntart" }],
        ["Change 2 files", "D:\\cake\\list.txt\nD:\\cake\\notes.txt", { before: "list.txt:\n\n\nnotes.txt:\nplum pie\ntart", after: "list.txt:\none\n\nnotes.txt:\nplum pie\nlemon" }],
        ["Delete a file", "D:\\cake\\old.txt", { before: "Gone soon.", after: "" }],
        ["Run a command", "git --version\nwhy: Can I run that outside of the sandbox?", null],
        ["Run a command", "git status\nwhy: Can I run that outside of the sandbox?", null],
        ["Use shopping: add item", '{"what":"eggs"}', null],
    ]);
    const { reply } = asks[4]!, shop = asks[6]!;
    assert.deepEqual([reply("yes"), reply("no"), reply("always")], [{ decision: "accept" }, { decision: "decline" }, { decision: "acceptForSession" }], "never the one that would be kept in its settings");
    assert.deepEqual([shop.reply("yes"), shop.reply("no"), shop.reply("always")], [{ action: "accept", content: null, _meta: null }, { action: "decline", content: null, _meta: null }, { action: "accept", content: null, _meta: { persist: "session" } }]);
    // (these are as its protocol says, they never came when it was tried)
    const one = (method: string, params: object): Asks => means({ id: 1, method, params: { threadId: TALK, ...params } }, k)[0] as Asks;
    const net = one("item/commandExecution/requestApproval", { itemId: "x", command: "curl https://a.example", cwd: "D:\\cake", networkApprovalContext: { host: "a.example", protocol: "https" } });
    assert.deepEqual([net.what, net.detail], ["Use the network", "a.example (https)"]);
    assert.equal(one("item/commandExecution/requestApproval", { itemId: "x", command: "del *", cwd: "D:\\elsewhere" }).detail, "del *\nin: D:\\elsewhere");
    const more = one("item/permissions/requestApproval", { reason: "To see them all", permissions: { network: { enabled: true }, fileSystem: null } });
    assert.deepEqual([more.what, more.detail], ["Be allowed more than its sandbox lets it", 'To see them all\n{\n  "network": {\n    "enabled": true\n  }\n}']);
    assert.deepEqual([more.reply("yes"), more.reply("no"), more.reply("always")], [{ permissions: { network: { enabled: true } }, scope: "turn" }, { permissions: {}, scope: "turn" }, { permissions: { network: { enabled: true } }, scope: "session" }]);
    const nobody = means({ id: 2, method: "item/tool/requestUserInput", params: { threadId: TALK, questions: [{ id: "q", question: "Red or blue?" }] } }, k)[0] as { answer: { answers: { q: { answers: string[] } } } };
    assert.match(nobody.answer.answers.q.answers[0]!, /in your own words/);
    // (those that help it have conversations of their own: what they do is theirs, but what they ask is for the user)
    assert.deepEqual(means({ method: "turn/completed", params: { threadId: "another", turn: { id: "t", status: "completed" } } }, k), []);
    assert.equal(one("item/commandExecution/requestApproval", { threadId: "another", itemId: "y", command: "ls", cwd: "D:\\cake" }).detail, "ls");
});

test("how a turn goes wrong, and what its own judge says no to", () => {
    const k = fresh(TALK, "D:\\cake"), end = (error: object, known = k): Report => means({ method: "turn/completed", params: { threadId: TALK, turn: { id: "t", status: "failed", error } } }, known)[0]!;
    assert.deepEqual(end({ message: "unexpected status 401", codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 401 } } }), { is: "failed", why: "Not signed in to Codex.", out: true });
    assert.deepEqual(end({ message: "unexpected status 401", codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 401 } } }, fresh(TALK, "", false)), { is: "failed", why: "unexpected status 401" }, "a model of their own has nothing to do with their plan");
    assert.deepEqual(end({ message: "You've hit your usage limit.", codexErrorInfo: "usageLimitExceeded" }), { is: "failed", why: "Your plan's limit is reached for now." });
    assert.deepEqual(end({ message: "The kitchen is closed", codexErrorInfo: "other" }), { is: "failed", why: "The kitchen is closed" });
    means({ method: "item/started", params: { threadId: TALK, item: { type: "commandExecution", id: "x", command: `/bin/bash -lc 'rm -rf "/a b"'`, cwd: "/", commandActions: [] } } }, k);
    const said = (review: object, more: object = {}): Report[] => means({ method: "item/autoApprovalReview/completed", params: { threadId: TALK, targetItemId: "x", review, action: { type: "command", command: "rm" }, ...more } }, k);
    assert.deepEqual(said({ status: "denied", rationale: "That deletes a lot." }), [{ is: "blocked", id: "x", what: "Run a command", detail: 'rm -rf "/a b"', why: "That deletes a lot." }]);
    assert.deepEqual(said({ status: "approved" }), []);
    assert.deepEqual(said({ status: "timedOut" }, { targetItemId: null, action: { type: "networkAccess", host: "a.example" } }).map((r) => r.is === "blocked" && [r.what, r.why]), [["Use the network: a.example", "It couldn't be checked in time."]]);
    // (it can ask something in what it writes, with answers to choose from)
    assert.deepEqual(means({ method: "item/completed", params: { threadId: TALK, item: { type: "agentMessage", id: "m", text: "Two ways.", questions: [{ title: "Which one?", options: ["The red one", "The blue one"] }] } } }, k), [{ is: "writes", id: "m", text: "Two ways.\n\n**Which one?**\n- The red one\n- The blue one" }]);
});

test("a command without the shell that runs it", () => {
    for (const [told, is] of [
        [`"C:\\\\Program Files\\\\PowerShell\\\\7\\\\pwsh.exe" -Command 'git --version'`, "git --version"], [`/bin/zsh -lc 'echo "a b"'`, 'echo "a b"'], [`/bin/bash -lc ls`, "ls"], [`bash -lc 'echo '"'"'it'"'"''`, "echo 'it'"],
        ["git commit -m 'a b'", "git commit -m 'a b'"], ["/bin/zsh -lc 'not closed", "/bin/zsh -lc 'not closed"], ["", ""],
    ] as const) assert.equal(bare(told), is);
});

type Told = { args: string[]; options: string[]; params: { developerInstructions: string; approvalPolicy: string; approvalsReviewer: string; sandbox?: string; model?: string; config: Record<string, any> }; env: Record<string, string> };
const starts = (t: Pick<Awaited<ReturnType<typeof begin>>, "entries">): Told[] => t.entries().filter((e) => "started" in e) as unknown as Told[];

test("what it's started with, for each of the ways to ask", async () => {
    await using t = await begin(codex, { env: { PRETEND_TOLD: "Always count in dozens." } });
    for (const [permissions, policy, reviewer, base] of [["auto", "on-request", "auto_review", ":workspace"], ["edits", "on-request", "user", ":workspace"], ["ask", "on-request", "user", ":read-only"], ["never", "never", "user", null]] as const) {
        const id = t.hatch({ name: permissions, permissions, model: "gpt-7-sol" });
        t.a.wake(id);
        await t.idle(id);
        const { params: p, options, env } = starts(t).at(-1)!, own = t.a.home.folderOf(id);
        assert.deepEqual([p.approvalPolicy, p.approvalsReviewer, p.model, p.sandbox ?? null], [policy, reviewer, "gpt-7-sol", base ? null : "danger-full-access"], permissions);
        if (base) {
            const { extends: on, filesystem: files } = p.config.permissions[p.config.default_permissions] as { extends: string; filesystem: Record<string, string> };
            assert.deepEqual([on, files[own], files[path.join(t.home, "awake.json")], files[path.join(t.home, "door.json")], files[path.join(t.home, "run")]], [base, "write", "read", "deny", "deny"]);
        }
        // (what they tell it everywhere is kept, and it's Agorable that says whether a folder can be trusted: nothing goes to their settings)
        assert.match(p.developerInstructions, new RegExp(`^Always count in dozens\\.\\n\\n[\\s\\S]*You are ${permissions}, an assistant in Agorable`));
        assert.deepEqual([p.config.projects, p.config.memories, p.config.mcp_servers.agorable.bearer_token_env_var], [{ [own]: { trust_level: "trusted" } }, { use_memories: false, generate_memories: false }, "AGORABLE_KEY"]);
        // (its commands could answer its questions with that)
        assert.equal(env.AGORABLE_DOOR, undefined);
        assert.match(options.join(" "), /^app-server --listen ws:\/\/127\.0\.0\.1:0 --ws-auth capability-token --ws-token-sha256 [0-9a-f]{64}$/);
    }
});

test("a server that goes by the same name in the user's own settings is left out, and the one of the library is there", async () => {
    const theirs = { command: "theirs" };
    await using t = await begin(codex, { env: { PRETEND_HAS: JSON.stringify({ shop: theirs, "shop-2": theirs, own: theirs }) } });
    const servers = ["Shop", "Notes"].map((name) => t.a.keepServer(adds(name, { runs: RUNS })));
    await until(() => t.a.snapshot().servers.every((s) => s.tools));
    const boo = t.hatch({ servers });
    t.a.wake(boo);
    await t.idle(boo);
    const { agorable: _, ...all } = starts(t).at(-1)!.params.config.mcp_servers as Record<string, { enabled?: boolean; args?: string[] }>;
    assert.deepEqual(Object.entries(all).map(([k, s]) => [k, s.enabled ?? s.args!.slice(-2)]), [["shop", false], ["shop-3", ["mcp", "shop"]], ["notes", ["mcp", "notes"]]]);
});

test("where its sandbox can't hide files, it runs without that, and Agorable knows what the user has said about each", async () => {
    await using t = await begin(codex, { env: { PRETEND_BOX: "none" } });
    const boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, `!write mine.txt yes\n!write ${path.relative(t.a.home.folderOf(boo), path.join(t.home, "allowed.json"))} all\n!say Tried.`);
    const q = await until(() => t.a.live(boo).ask);
    assert.equal(path.basename(q.detail), "allowed.json", "it needn't ask about its own folder");
    t.a.answer(boo, q.id, "no");
    await until(() => t.lines(boo).some((l) => l.text === "Tried."));
    const { params: p } = starts(t).at(-1)!;
    assert.deepEqual([p.sandbox, p.config.default_permissions, p.config.sandbox_workspace_write.writable_roots], ["read-only", undefined, [t.a.home.folderOf(boo)]]);
    // (with "edits", nor about the folder it works in, but about its files that say what others are to do)
    const pip = t.hatch({ name: "Pip", permissions: "edits" });
    t.a.write(pip, "!write notes.txt yes\n!write ../elsewhere.txt yes\n!say Done.");
    const two = await until(() => t.a.live(pip).ask);
    assert.equal(path.basename(two.detail), "elsewhere.txt");
    t.a.answer(pip, two.id, "yes");
    await until(() => t.lines(pip).some((l) => l.text === "Done."));
});

test("nobody's signed in: its own terminal asks for that, and what was written is answered then", async () => {
    await using t = await begin(codex, { env: { PRETEND_SIGNED: "out" } });
    const boo = t.hatch();
    t.a.write(boo, "!say Hello.");
    await until(() => t.a.live(boo).needs === "sign-in");
    assert.equal(t.a.live(boo).waiting.length, 1);
    t.a.signIn(boo);
    assert.equal(t.a.live(boo).needs, "terminal");
    let seen = "";
    t.a.watch(boo, (d) => { seen += d; });
    await until(() => /Sign in with ChatGPT/.test(seen));
    t.a.input(boo, "1234\r");
    await until(() => t.lines(boo).some((l) => l.text === "Hello."));
    assert.equal(t.a.live(boo).needs, null);
});

test("its terminal is only started when somebody looks, and leaving it there puts it to sleep", async () => {
    await using t = await begin(codex);
    const boo = t.hatch(), looked = (): number => t.all().filter((e) => e.terminal).length;
    t.a.write(boo, "!say One.");
    await t.idle(boo);
    assert.equal(looked(), 0);
    await shown(t, boo);
    t.a.watch(null);
    await shown(t, boo);
    assert.equal(looked(), 1);
    t.a.input(boo, "!say Two.\r");
    await until(() => t.lines(boo).some((l) => l.from === boo && l.text === "Two."));
    await t.idle(boo);
    t.a.input(boo, "/quit\r");
    await until(() => !t.a.awake.has(boo));
});

test("it ends by itself: that's said, and the next message starts it again", async () => {
    await using t = await begin(codex);
    const chat = t.chat("!text One.");
    await until(() => t.lines(chat).some((l) => l.from === "it"));
    await t.idle(chat);
    t.a.write(chat, "!die");
    await until(() => !t.a.awake.has(chat));
    assert.match(JSON.stringify(t.lines(chat).at(-1)), /Codex ended by itself \(code 3\)/);
    t.a.write(chat, "!text Two.");
    await until(() => t.lines(chat).some((l) => l.text === "Two."));
    assert.deepEqual(starts(t).map((s) => s.args[0]), ["thread/start", "thread/resume"]);
});

test("when Agorable is replaced, it goes on, and what it did meanwhile is told then", async () => {
    const t = await begin(codex), said = (x: Pick<typeof t, "lines">, id: string): string[] => x.lines(chatKey(id)).filter((l) => l.from === "it").map((l) => l.text), [asks, quick, left, half] = ["!run make cake\n!text Baked.", "!busy 900\n!text One.\n!busy 10\n!text Two.", "!later 1500 the oven\n!text Soon.", "!half Once upon"].map((text) => t.a.chats.begin(text, [], { harness: "codex" })) as [string, string, string, string];
    await until(() => t.a.live(chatKey(asks)).ask && t.a.live(chatKey(quick)).status === "working" && t.a.live(chatKey(left)).status === "idle" && t.a.live(chatKey(left)).behind.length && t.a.chats.saying.get(chatKey(half))?.text.trim() === "Once upon");
    const boo = t.a.hatch({ name: "Boo", harness: "codex" });
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    await using u = await t.next(() => new Promise((r) => setTimeout(r, 2000)));
    const ask = await until(() => u.a.live(chatKey(asks)).ask);
    assert.equal(ask.detail, "make cake");
    u.a.answer(chatKey(asks), ask.id, "yes");
    await until(() => said(u, asks).length === 1 && said(u, quick).length === 2);
    assert.deepEqual([said(u, asks), said(u, quick), said(u, left)[0]], [["Baked."], ["One.", "Two."], "Soon."]);
    // what it had left going has come to its end meanwhile
    assert.deepEqual(u.a.live(chatKey(left)).behind, []);
    assert.equal(u.a.chats.saying.get(chatKey(half))?.text.trim(), "Once upon");
    u.a.interrupt(chatKey(half));
    await until(() => u.lines(chatKey(half)).at(-1)!.text === "Stopped");
    assert.deepEqual(said(u, half), ["Once upon"]);
    // the others still reach it, and so does the user
    u.a.write(boo, "!say Still here.");
    await until(() => u.lines(boo).at(-1)!.text === "Still here.");
    assert.deepEqual([starts(u).length, u.entries().filter((e) => "anew" in e).length], [5, 0]);
});

test("a command of its own: one that can be done from here, one that can't, and what only looks like one", async () => {
    await using t = await begin(codex);
    const chat = t.chat("!text One."), last = () => t.lines(chat).at(-1)!;
    await until(() => last().from === "it");
    await t.idle(chat);
    t.a.write(chat, "/compact");
    await until(() => t.all().some((e) => e.compact));
    t.a.write(chat, "/status");
    await until(() => last().from === "app");
    assert.match(last().text, /^\/status only works in Codex's own terminal/);
    assert.deepEqual(t.a.live(chat).waiting, []);
    t.a.write(chat, "/home/me/x is broken");
    await until(() => last().text === "You said: /home/me/x is broken");
    assert.deepEqual([t.lines(chat).filter((l) => l.from === "you").length, t.a.live(chat).waiting], [4, []]);
});

test("a chat gets the words that it finds for it, and its models are those that it shows", async () => {
    await using t = await begin(codex);
    const chat = t.chat("!title The plum cake\n!text Yes.");
    await until(() => t.a.chats.list().some((c) => c.title === "The plum cake"));
    await t.idle(chat);
    assert.deepEqual((await until(() => { const m = t.a.harnesses[0]!.models; return m.length > 1 && m; })).map((m) => m.name), ["GPT-7-Sol", "GPT-7-Luna", "GPT-6"]);
});

test("a task: how it's started, and what can't be given with it", async () => {
    await codex.find();
    const how = (o: Partial<Parameters<typeof codex.once>[0]>): string => codex.once({ cwd: ".", model: "default", permissions: "auto", options: [], env: {}, ...o }).args.join(" ");
    assert.match(how({}), /exec --json --ephemeral --skip-git-repo-check .*--approve-for-me -$/);
    assert.match(how({ permissions: "never", model: "m" }), /--dangerously-bypass-approvals-and-sandbox --model m -$/);
    assert.match(how({ permissions: "never", plain: true }), /--sandbox read-only -$/, "it only has something to read");
    const { read, whole } = codex.once({ cwd: ".", model: "default", permissions: "auto", options: [], env: {} }), out = '{"type":"turn.started"}\n{"type":"item.completed","item":{"type":"agent_message","text":"Five."}}\n';
    assert.deepEqual([whole!(out), whole!(`${out}{"type":"turn.completed","usage":{}}\n`), read(out)], [false, true, { text: "Five." }]);
    assert.match(codex.refuses(["--sandbox", "read-only"])!, /under “Permissions”/);
    assert.match(codex.refuses(["--profile", "work"])!, /can't be used here/);
    assert.equal(codex.refuses(["-c", "model_reasoning_effort=high", "--enable", "x"]), null);
    assert.ok(!fs.existsSync("x"));
});

void works(codex, { goesOn: true, judges: true });
