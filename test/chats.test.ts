// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Conversations with nobody in particular, with a stand-in for Claude Code in a real terminal.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { IDLE, QUIET } from "../src/core/chats.ts";
import { titleOf } from "../src/core/words.ts";
import { claude } from "../src/core/claude.ts";
import { chatKey, inOrder } from "../src/shared/types.ts";
import { agora, until } from "./help.ts";

const starts = (t: Awaited<ReturnType<typeof agora>>) => t.entries("chat").filter((e) => e.args);

suite("chats", { concurrency: 4 }, () => {

test("what the user asks goes to a program as it is, and what it writes is the answer", async () => {
    await using t = await agora({ trust: "asks" });
    const id = t.a.begins("why is the sea salty?"), where = chatKey(id);
    assert.equal(t.a.chats.get(id).title, "Why is the sea salty");
    assert.match(id, /^\d{4}-\d\d-\d\d-why-is-the-sea-salty$/);
    const said = await until(() => t.lines(where).find((l) => l.from === "it"));
    assert.equal(said.text, "You said: why is the sea salty?");
    assert.deepEqual(t.lines(where).map((l) => l.from), ["you", "it"], "nobody woke up, and nobody goes to sleep");
    const [start] = starts(t);
    assert.equal(start!.cwd, t.a.home.scratch);
    assert.ok(!start!.args!.includes("--name"), "it finds its own words for what this is about");
    assert.equal(start!.alwaysLoad, false, "it only looks at the tools when it needs them");
    assert.match(start!.instructions!, /^You're in a chat in Agorable/);
    assert.ok(start!.instructions!.replaceAll(t.home, "~").length < 1450, "every chat pays for that");
    assert.deepEqual(t.entries("chat").filter((e) => e.got).map((e) => e.got), ["why is the sea salty?"]);
    // (they all work in that folder: none of them can write there what the others would go by)
    const run = path.join(t.home, "run"), { permissions } = JSON.parse(fs.readFileSync(path.join(run, fs.readdirSync(run).find((d) => d.startsWith("chat."))!, "settings.json"), "utf8")) as { permissions: { deny: string[] } };
    for (const what of ["CLAUDE.md", ".claude", ".codex/**", ".mcp.json"]) assert.ok(permissions.deny.some((r) => r.startsWith("Edit(//") && r.endsWith(`/scratch/${what})`)), what);

    // The program finds a better title, until the user does.
    t.a.write(where, "!title Salt in the sea");
    await until(() => t.a.chats.get(id).title === "Salt in the sea");
    t.a.changeChat(id, { title: "Salt" });
    t.a.write(where, "!title Something else\n!text Fine");
    await until(() => t.lines(where).at(-1)?.text === "Fine");
    await t.idle(where);
    assert.equal(t.a.chats.get(id).title, "Salt");
    assert.equal(starts(t).length, 1);
});

test("it's read as it's written, and what comes on the way isn't the answer", async () => {
    await using t = await agora();
    const id = t.a.begins("!text I'll have a look.\n!busy 60\n!text First.\\nSecond.\\nThird."), where = chatKey(id);
    await until(() => t.lines(where).length === 3);
    await t.idle(where);
    const [, one, two] = t.lines(where);
    assert.deepEqual([one!.text, one!.onTheWay, one!.did], ["I'll have a look.", true, undefined]);
    assert.deepEqual([two!.text, two!.onTheWay, two!.did], ["First.\nSecond.\nThird.", undefined, ["Wait a little"]]);
    const pieces = t.news.flatMap((n) => (n.type === "saying" && n.saying.id === two!.id ? [n.saying.text] : []));
    assert.deepEqual(pieces, ["First.\n", "First.\nSecond.\n", "First.\nSecond.\nThird."]);
    assert.equal(t.a.unread()[where], 1, "only the answer is news");
    assert.deepEqual(t.a.snapshot().saying, {});
    t.a.read(where);
    assert.deepEqual(t.a.unread(), {});
});

test("what a tool shows comes after the words that go before it, though their end is told later", async () => {
    await using t = await agora();
    const id = t.a.begins("!text I'll have a look.\n!busy 10\n!text Two of them.\n!tool change {\"what\":\"settings\",\"to\":{\"side\":\"rail\"}}\n!busy 10\n!text There."), where = chatKey(id);
    await until(() => t.lines(where).some((l) => l.text === "There."));
    await t.idle(where);
    const is = inOrder(t.lines(where)).slice(1).map((l) => [l.asked?.answer ?? l.text, l.did]);
    assert.deepEqual(is, [["I'll have a look.", undefined], ["Two of them.", ["Wait a little"]], ["unasked", undefined], ["There.", ["Wait a little"]]]);
    assert.ok(t.lines(where).find((l) => l.text === "Two of them.")!.began, "it was only all there once the setting had been changed");
});

test("what it writes stays in the order in which it was written, though each is only over once the next one has begun", async () => {
    await using t = await agora();
    const id = t.a.begins("!text One.\n!busy 10\n!text Two.\n!busy 10\n!text Three."), where = chatKey(id);
    await until(() => t.lines(where).some((l) => l.text === "Three."));
    assert.deepEqual(inOrder(t.lines(where)).slice(1).map((l) => l.text), ["One.", "Two.", "Three."]);
});

test("stopped halfway, what it had written stays", async () => {
    await using t = await agora();
    const id = t.a.begins("!half It begins like this"), where = chatKey(id);
    await until(() => t.a.snapshot().saying[where]?.text === "It begins like this\n");
    t.a.interrupt(where);
    await until(() => t.lines(where).length === 3);
    assert.deepEqual(t.lines(where).slice(1).map((l) => [l.from, l.text]), [["it", "It begins like this"], ["app", "Stopped"]]);
    t.a.write(where, "go on");
    await until(() => t.lines(where).at(-1)?.text === "You said: go on");
    t.a.write(where, "!fail rate_limit");
    await until(() => t.lines(where).at(-1)?.text === "Your plan's limit is reached for now.");
});

test("its program ends when nobody needs it, and it goes on where it was", async () => {
    await using t = await agora();
    const id = t.a.begins("one"), where = chatKey(id);
    await until(() => t.lines(where).length === 2);
    await t.idle(where);
    t.a.clock(Date.now() + QUIET - 5000);
    assert.equal(t.a.live(where).status, "idle");
    t.a.clock(Date.now() + QUIET + 5000);
    await until(() => t.a.live(where).status === "asleep");
    assert.equal(t.lines(where).length, 2, "that's nobody's business");
    assert.deepEqual(fs.readdirSync(t.a.home.run), []);
    t.a.write(where, "two");
    await until(() => t.lines(where).at(-1)?.text === "You said: two");
    const [first, second] = starts(t);
    assert.equal(first!.args!.includes("--resume"), false);
    assert.equal(second!.args![second!.args!.indexOf("--resume") + 1], t.a.chats.get(id).talk);

    // Another model counts at once, and it's still the same conversation.
    await t.idle(where);
    t.a.changeChat(id, { model: "sonnet" });
    await until(() => starts(t).length === 3);
    t.a.write(where, "three");
    await until(() => t.lines(where).at(-1)?.text === "You said: three");
    const last = starts(t).at(-1)!.args!;
    assert.deepEqual([last[last.indexOf("--model") + 1], last.includes("--resume"), starts(t).length], ["sonnet", true, 3]);
});

test("what it has left going in the background isn't cut off, and it's told when that had to be", async () => {
    const t = await agora(), id = t.a.begins("!later 0 Counting the cakes\n!text I'll tell you"), where = chatKey(id), other = t.a.begins("!later 400 Baking one more"), its = chatKey(other);
    await t.idle(where);
    assert.deepEqual(t.a.live(where).behind, ["Counting the cakes"]);
    assert.ok(t.a.busy().includes(`“${t.a.chats.get(id).title}”`), "who quits is told");
    await until(() => t.lines(its).at(-1)?.text === "You said: <task-notification>Baking one more: it's done</task-notification>");
    await t.idle(its);
    assert.deepEqual(t.a.live(its).behind, []);
    t.a.clock(Date.now() + QUIET + 5000);
    await until(() => t.a.live(its).status === "asleep");
    assert.equal(t.a.live(where).status, "idle", "somebody still waits for that");

    await using u = await t.again();
    await until(() => u.entries("chat").some((e) => e.got?.includes("Agorable was restarted. What you had left going in the background has ended with it: Counting the cakes. Go on with it if it still makes sense.")));
    await u.idle(where);
    assert.deepEqual([u.a.live(where).behind, u.a.live(its).status], [[], "asleep"]);
});

test("what Claude Code says about that", () => {
    const at = new Date(2030, 0, 1, 20, 5).getTime(), says = (background_tasks: unknown, session_crons: unknown = []): unknown => (claude.report!("Stop", { last_assistant_message: ".", background_tasks, session_crons }) as { behind: unknown }).behind;
    assert.deepEqual(says([{ id: "a", type: "shell", status: "running", description: "ping -n 45 127.0.0.1", command: "ping -n 45 127.0.0.1" }, { id: "b", type: "shell", status: "running", description: "Build it", command: "npm run build" }, { id: "c", type: "subagent", status: "running", description: "Run ping and report done", agent_type: "general-purpose" }, { id: "d", type: "shell", status: "completed", description: "Old" }],
        [{ id: "e", schedule: "5 20 1 1 *", recurring: false, prompt: "tea is ready", next_fire_at: at }]),
    [{ id: "a", what: "`ping -n 45 127.0.0.1`" }, { id: "b", what: "Build it" }, { id: "c", what: "Run ping and report done" }, { id: "e", what: "something at 20:05", keeps: true }]);
    assert.deepEqual([says(undefined, undefined), says([null, 3])], [[], []], "an older one says nothing");
});

test("what it has set for later itself only comes back with its program, so that's started again, and there's nothing to say", async () => {
    const t = await agora(), at = new Date(2030, 0, 1, 8, 5).getTime(), id = t.a.begins(`!timer ${at}`), where = chatKey(id);
    await t.idle(where);
    assert.deepEqual(t.a.live(where).behind, ["something at 8:05"]);
    const said = t.lines(where).length;
    await using u = await t.again();
    await until(() => u.a.live(where).status === "idle");
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual([u.lines(where).length, u.entries("chat").filter((e) => e.got).length], [said, 1]);
});

test("there are never many programs waiting for nothing", async () => {
    await using t = await agora();
    const all = Array.from({ length: IDLE + 1 }, (_, i) => t.a.begins(`question ${i}`));
    await until(() => all.every((id) => t.lines(chatKey(id)).length === 2));
    await Promise.all(all.map((id) => t.idle(chatKey(id))));
    const last = all.map((id) => t.a.chats.get(id)).sort((x, y) => x.at - y.at)[0]!;
    t.a.clock();
    await until(() => t.a.live(chatKey(last.id)).status === "asleep");
    assert.equal(all.filter((id) => t.a.live(chatKey(id)).status === "idle").length, IDLE);
    const eggs = [...t.a.chats.list()].sort((x, y) => x.began - y.began).map((c) => c.shell);
    for (let i = 1; i < eggs.length; i++) assert.notEqual(eggs[i], eggs[i - 1]);
});

test("after a restart it's still there, and is told what was said if its session is gone", async () => {
    const t = await agora(), id = t.a.begins("one"), where = chatKey(id);
    await until(() => t.lines(where).length === 2);
    await t.idle(where);
    fs.rmSync(path.join(t.home, "journal.jsonl.sessions"));
    await using u = await t.again();
    assert.equal(u.a.snapshot().chats[0]!.title, "One");
    assert.equal(u.a.live(where).status, "asleep");
    u.a.write(where, "two");
    await until(() => u.lines(where).at(-1)?.text === "You said: two");
    assert.deepEqual(u.lines(where).map((l) => l.from), ["you", "it", "you", "it"]);
    const told = u.entries("chat").findLast((e) => e.got)!.got!, [before, now] = told.split(/\n--- End of the message \([0-9a-f]{8}\) ---\n/);
    assert.match(before!, /--- What happened before, from Agorable[^\n]+\nYour program couldn't go on with this conversation[^\n]+\n\n\[([0-9a-f]{8})\] The user:\none\n\[\1\] You:\nYou said: one$/);
    assert.equal(now!.replace(/<[^>]+>/g, "").trim(), "two", "what's new isn't part of it");
});

test("closed in the middle of an answer, it goes on with it", async () => {
    const t = await agora(), id = t.a.begins("one"), where = chatKey(id);
    await until(() => t.lines(where).length === 2);
    t.a.write(where, "!half And so");
    await until(() => t.a.snapshot().saying[where]);
    await using u = await t.again();
    assert.equal(u.lines(where).at(-1)?.text, "And so", "what it had written is kept");
    await until(() => u.entries("chat").some((e) => e.got?.includes("Agorable was restarted while you were in the middle of something. Go on with it")));
    await until(() => u.lines(where).at(-1)?.text.startsWith("You said: --- Note, from Agorable"));
});

test("one whose program was there before it is the same as the others: it hears what the user says to its questions", async () => {
    await using t = await agora();
    t.a.getReady();
    await until(() => t.entries("chat").some((e) => e.args));
    const id = t.a.begins('!tool hatch {"name": "Dawn", "job": "Says what day it is"}'), where = chatKey(id), ask = await until(() => t.a.live(where).ask);
    t.a.answer(where, ask.id, "yes");
    await until(() => t.entries("chat").some((e) => e.got?.includes("The user agreed to this: Hatch Dawn")));
    assert.equal(t.entries("chat").filter((e) => e.args).length, 1);
});

test("what it asks permission for is asked there", async () => {
    await using t = await agora();
    const id = t.a.begins("!run rm -rf build"), where = chatKey(id), ask = await until(() => t.a.live(where).ask);
    assert.deepEqual([ask.what, ask.detail], ["Run a command", "rm -rf build"]);
    t.a.answer(where, ask.id, "yes");
    await until(() => t.entries("chat").some((e) => e.ran && e.behavior === "allow"));
    assert.deepEqual(t.lines(where).find((l) => l.asked)?.asked, { what: "Run a command", detail: "rm -rf build", answer: "yes" });
    t.a.write(where, "!block curl evil");
    await until(() => t.lines(where).some((l) => l.asked?.answer === "blocked"));
});

test("it changes things in Agorable for the user, itself too, and doesn't pass for anybody", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo", job: "Dinner" }), id = t.a.begins('!tool look_up {"what": "you"}\n!tool change {"what": "you", "to": {"title": "Plants", "pinned": true}}'), where = chatKey(id);
    await until(() => t.a.chats.get(id).title === "Plants");
    assert.equal(t.a.chats.get(id).pinned, true);
    assert.match(t.entries("chat").find((e) => e.tool === "look_up")!.text!, /a chat: that's you[\s\S]*- title/);
    assert.equal(t.lines(where).filter((l) => l.asked?.answer === "unasked").length, 1);
    await t.idle(where);

    // For something every morning, somebody has to be there for it.
    t.a.write(where, '!tool set_time {"what": "Water the plants", "at": "08:00"}\n!tool set_time {"what": "Water the plants", "at": "08:00", "who": "boo"}');
    const ask = await until(() => t.a.live(where).ask);
    assert.match(t.entries("chat").find((e) => e.tool === "set_time")!.text!, /You're a chat, and that's for an assistant/);
    assert.equal(ask.what, "Have Boo do this every day at 08:00");
    await until(() => t.a.live(where).ask && !t.a.live(where).waiting.length);
    t.a.answer(where, ask.id, "yes");
    await until(() => t.a.get(boo).times.length === 1);
    await until(() => t.entries("chat").some((e) => e.got?.includes("The user agreed to this: Have Boo do this")));

    // It can write to somebody, who's told what it is. The rest of what assistants do isn't for it.
    await t.idle(where);
    t.a.write(where, "!tool send {\"to\": \"boo\", \"text\": \"Soup tonight\"}\n!tool say {\"text\": \"Hello\"}\n!tool people {}");
    await until(() => t.entries("chat").some((e) => e.tool === "people"));
    assert.match(t.entries("chat").find((e) => e.tool === "send")!.text!, /it doesn't come back here/);
    assert.match(t.entries("chat").find((e) => e.tool === "say")!.text!, /That's for assistants/);
    t.a.wake(boo);
    await until(() => t.entries("Boo").some((e) => /“Plants”, an AI that the user has a chat with, and that can't be written to, NOT the user/.test(e.got ?? "")));

    // Waking somebody up is always asked: there's nobody whom that could be allowed to for good.
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    t.a.write(where, '!tool wake {"who": "boo", "message": "Quick"}');
    const wake = await until(() => t.a.live(where).ask);
    assert.deepEqual([wake.kind, wake.always], ["wake", false]);
    t.a.answer(where, wake.id, "yes");
    await until(() => t.a.live(boo).status !== "asleep");
});

test("an assistant can rename one, and take one away", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), id = t.a.begins("why is the sea salty?"), where = chatKey(id);
    await until(() => t.lines(where).length === 2);
    t.a.write(boo, `!tool look_up {"what": "chats"}\n!tool change {"what": "chat:${id}", "to": {"title": "Salt"}}`);
    const ask = await until(() => t.a.live(boo).ask);
    assert.match(t.entries("Boo").find((e) => e.tool === "look_up")!.text!, new RegExp(`Why is the sea salty \\(chat:${id}\\)`));
    assert.deepEqual([ask.what, ask.change], ["Change the chat “Why is the sea salty”", { before: "Name: Why is the sea salty", after: "Name: Salt" }]);
    t.a.answer(boo, ask.id, "yes");
    await until(() => t.a.chats.get(id).title === "Salt");
    await t.idle(boo);
    t.a.write(boo, '!tool remove {"what": "Salt"}');
    const gone = await until(() => t.a.live(boo).ask);
    assert.equal(gone.what, "Delete the chat “Salt”");
    t.a.answer(boo, gone.id, "yes");
    await until(() => !t.a.chats.has(id));
    assert.ok(!fs.existsSync(t.a.home.chatOf(id)));
    assert.equal(t.a.live(where).status, "asleep");
    assert.ok(fs.readdirSync(path.join(t.home, "gone")).some((f) => f.startsWith(id)), "it can still be found");
});

test("one that's started ahead answers whoever comes first, and only them", async () => {
    await using t = await agora();
    t.a.getReady();
    await until(() => starts(t).length === 1);
    assert.deepEqual(t.a.snapshot().chats, []);
    const id = t.a.begins("one"), other = t.a.begins("two");
    await until(() => t.lines(chatKey(id)).length === 2 && t.lines(chatKey(other)).length === 2);
    assert.deepEqual([id, other].map((c) => t.lines(chatKey(c)).at(-1)!.text), ["You said: one", "You said: two"]);
    assert.equal(starts(t).length, 2);
    // It isn't there for good, and not for another model.
    t.a.getReady();
    await until(() => starts(t).length === 3);
    t.a.getReady({ model: "sonnet" });
    await until(() => starts(t).length === 4);
    await until(() => [...t.a.awake.keys()].filter((k) => k === chatKey("")).length === 1);
    t.a.clock(Date.now() + 4 * 60_000);
    await until(() => !t.a.awake.has(chatKey("")));
});

test("a title is the beginning of what was asked", () => {
    assert.equal(titleOf("why is the sea salty?"), "Why is the sea salty");
    assert.equal(titleOf("  **fix** `this`:\n```js\nconst a = 1;\n```"), "Fix this");
    assert.equal(titleOf("could you tell me what I should cook tonight with leeks and eggs"), "Could you tell me what I should cook…");
    assert.equal(titleOf("", ["/tmp/goat.png"]), "Goat.png");
    assert.equal(titleOf("```\ncode\n```"), "A question");
});

});
