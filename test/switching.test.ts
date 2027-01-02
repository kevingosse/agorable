// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Another program in the middle of a conversation: whoever that is goes on with it. (How that's read and told: see handover.test.ts)

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { harnesses } from "../src/core/harnesses.ts";
import { chapterKey, chatKey } from "../src/shared/types.ts";
import { agora, folder, until } from "./help.ts";
import { standIn } from "./others.ts";

const OTHERS = ["codex", "antigravity", "copilot", "grok"];
for (const id of OTHERS) process.env[`AGORABLE_${id.toUpperCase()}`] = standIn(id);
process.env.GROK_HOME = folder();
const all = (o: Parameters<typeof agora>[0] = {}): ReturnType<typeof agora> => agora({ on: harnesses, ...o });
type T = Awaited<ReturnType<typeof all>>;
const said = (t: T, id: string): string[] => t.lines(id).filter((l) => l.from === id || l.from === "it").map((l) => l.text);
/** What any program but Claude Code was told, and what that was told. */
const heard = (t: T, by?: string): string[] => t.entries().filter((e) => e.who === by).flatMap((e) => e.given ?? e.got ?? []);
const BEFORE = "--- What happened before";
const moves = (t: T, id: string): string[] => t.lines(id).filter((l) => l.from === "app" && l.text.startsWith("Goes on with ")).map((l) => l.text);

suite("another program in the middle of it", { concurrency: 4 }, () => {

for (const to of OTHERS) test(`from Claude Code to ${to}, and back`, async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" });
    assert.equal(await t.a.handover(boo, { harness: to }), null, "somebody who's asleep begins from their memory anyway");
    t.a.write(boo, "What goes in a cake?\n!sh echo eggs\n!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    await t.idle(boo);
    const { tokens, ...h } = (await t.a.handover(boo, { harness: to }))!;
    assert.ok(tokens > 200 && tokens < 900, String(tokens));
    assert.deepEqual(h, { left: false, behind: [], busy: false, without: "claude.ai" });
    t.a.change(boo, { connectors: false });
    assert.equal((await t.a.handover(boo, { harness: to }))!.without, null, "nothing stays behind that it didn't have");
    assert.equal(await t.a.handover(boo, { harness: "claude", model: "sonnet" }), null, "on the same program, it just goes on");
    t.a.change(boo, { harness: to });
    await until(() => moves(t, boo).length === 1);
    await until(() => t.a.live(boo).status === "idle");
    assert.deepEqual([heard(t), t.lines(boo).filter((l) => l.turn).length], [[], 1], "nobody is told anything before there's something to do");
    t.a.write(boo, "!say And plums.");
    await until(() => said(t, boo).includes("And plums."));
    await t.idle(boo);
    const [told, ...none] = heard(t).filter((x) => x.includes(BEFORE));
    assert.equal(none.length, 0);
    assert.match(told!, /\[([0-9a-f]{8})\] The user:\nWhat goes in a cake\?\n!sh echo eggs\n!say Eggs\.\n\[\1\] You used Bash:\ncommand: echo eggs\n\[\1\] It gave:\neggs\n\[\1\] You used say:\ntext: Eggs\.\n/);
    t.a.write(boo, "!say And sugar.");
    await until(() => said(t, boo).includes("And sugar."));
    await t.idle(boo);
    assert.equal(heard(t).filter((x) => x.includes(BEFORE)).length, 1, "once is enough");
    // the other way, all of it comes along, and it isn't told that it was told before
    t.a.change(boo, { harness: "claude" });
    t.a.write(boo, "And then?\n!say So.");
    await until(() => said(t, boo).includes("So."));
    const back = heard(t, "Boo").at(-1)!;
    assert.equal(back.split(BEFORE).length, 2);
    for (const words of ["What goes in a cake?", "And plums.", "And sugar."]) assert.ok(back.includes(words), words);
});

test("whoever thinks better of it goes on as if nothing had been", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" });
    t.a.write(boo, "!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    await t.idle(boo);
    for (const to of ["codex", "grok"]) { t.a.change(boo, { harness: to }); await until(() => t.a.awake.get(boo)?.on === to && t.a.live(boo).status === "idle"); }
    assert.equal(await t.a.handover(boo, { harness: "claude" }), null);
    assert.ok(await t.a.handover(boo, { harness: "copilot" }), "it still has to be told to anybody else");
    t.a.change(boo, { harness: "claude" });
    t.a.write(boo, "!say And plums.");
    await until(() => said(t, boo).includes("And plums."));
    const [first, second] = t.entries("Boo").filter((e) => e.args).map((e) => e.args!);
    assert.ok(!first!.includes("--resume") && second!.includes("--resume"));
    assert.ok(!heard(t, "Boo").some((x) => x.includes(BEFORE)));
    assert.equal(moves(t, boo).length, 3);
});

test("it ends what it's doing first, and what it left going ends with its program", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" });
    t.a.write(boo, "!later 0 Counting the cakes\n!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    await t.idle(boo);
    t.a.write(boo, "!busy 900\n!say And plums.");
    await until(() => t.a.awake.get(boo)?.working);
    assert.deepEqual((({ behind, busy }) => ({ behind, busy }))((await t.a.handover(boo, { harness: "codex" }))!), { behind: ["Counting the cakes"], busy: true });
    t.a.change(boo, { harness: "codex" });
    await until(() => moves(t, boo).length);
    assert.ok(said(t, boo).includes("And plums."));
    t.a.write(boo, "And then?\n!say So.");
    await until(() => said(t, boo).includes("So."));
    assert.match(heard(t).find((x) => x.includes(BEFORE))!, /What you had left going in the background has ended: Counting the cakes\.[\s\S]*And plums\./);
});

test("from its memory only, when the user wants that", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" });
    t.a.write(boo, "!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    await t.idle(boo);
    t.a.change(boo, { harness: "copilot" }, { anew: true });
    await until(() => t.a.awake.get(boo)?.on === "copilot" && t.a.live(boo).status === "idle");
    t.a.write(boo, "!say And plums.");
    await until(() => said(t, boo).includes("And plums."));
    assert.ok(!heard(t).some((x) => x.includes(BEFORE) || x.includes("Eggs.")));
    // that was for once
    await t.idle(boo);
    t.a.change(boo, { harness: "claude" });
    t.a.write(boo, "And then?\n!say So.");
    await until(() => said(t, boo).includes("So."));
    assert.ok(heard(t, "Boo").at(-1)!.includes("And plums."));
});

test("while it's still at work, what's said to it is for the new conversation; and whoever goes back to this one goes on with it", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" });
    t.a.write(boo, "!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    await t.idle(boo);
    t.a.write(boo, "!busy 60000");
    await until(() => t.a.live(boo).status === "working");
    t.a.change(boo, { harness: "copilot" }, { anew: true });
    t.a.write(boo, "!say And plums.");
    await until(() => said(t, boo).includes("And plums."));
    assert.ok(!said(t, boo).includes("Eggs.") && !heard(t).some((x) => x.includes(BEFORE)));
    await t.idle(boo);
    const plums = `${boo}/${t.a.live(boo).chapter!}`;
    t.a.write(boo, "!busy 1500");
    await until(() => t.a.live(boo).status === "working");
    t.a.change(boo, { harness: "claude" }, { anew: true });
    t.a.write(plums, "!say Pears.");
    await until(() => t.a.awake.get(boo)?.on === "claude" && t.a.live(boo).status === "idle");
    t.a.write(boo, "And then?\n!say So.");
    await until(() => said(t, boo).includes("So."));
    assert.equal(`${boo}/${t.a.live(boo).chapter!}`, plums);
    assert.ok(["And plums.", "Pears."].every((x) => said(t, boo).includes(x) && heard(t, "Boo").at(-1)!.includes(x)));
});

test("no more of it is told than fits in half of what the model can keep in mind", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" }), room = (id: string, model: string): number | undefined => t.a.harnesses.find((h) => h.id === id)?.models.find((m) => m.id === model)?.room;
    await t.a.look();
    assert.deepEqual([room("copilot", "gpt-6-luna"), room("grok", "grok-4.7")], [12_000, 256_000]);
    t.a.write(boo, `And then?\n${Array.from({ length: 30 }, (_, i) => `!say ${i}: ${"plums ".repeat(250)}`).join("\n")}\n!say Enough.`);
    await until(() => said(t, boo).includes("Enough."));
    await t.idle(boo);
    const small = (await t.a.handover(boo, { harness: "copilot", model: "gpt-6-luna" }))!, big = (await t.a.handover(boo, { harness: "copilot" }))!;
    assert.ok(small.left && small.tokens > 4000 && small.tokens <= 6000, JSON.stringify(small));
    assert.ok(!big.left && big.tokens > 9000, JSON.stringify(big));
    t.a.change(boo, { harness: "copilot", model: "gpt-6-luna" });
    t.a.write(boo, "!say So.");
    await until(() => said(t, boo).includes("So."));
    const told = heard(t).find((x) => x.includes(BEFORE))!;
    assert.ok(told.includes("text: 29: plums") && !told.includes("text: 2: plums") && told.length < 6000 * 3.1);
});

test("when it's an assistant who's asked for it, the user sees the same before they say yes", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" }), pip = t.a.hatch({ name: "Pip", harness: "claude" });
    t.a.write(boo, "!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    await t.idle(boo);
    const asks = async (what: string, to: object) => { t.a.write(pip, `!tool change ${JSON.stringify({ what, to })}`); return (await until(() => t.a.live(pip).ask))!; };
    const q = await asks("Boo", { harness: "Codex" });
    assert.deepEqual([q.change!.before, q.change!.after].map((x) => x.split("\n")[0]), ["Program: Claude Code", "Program: Codex"]);
    assert.match(q.detail, /^The conversation will be carried over to the new model, but thoughts will be lost\. Reading the conversation will cost about \d+ tokens\.\nThe claude\.ai connectors stay behind\.$/);
    t.a.answer(pip, q.id, "no");
    await until(() => !t.a.live(pip).ask);
    await t.idle(pip);
    const other = await asks("Boo", { harness: "Codex", new_conversation: true });
    assert.equal(other.detail, "A new conversation will be started: this one won't be carried over.");
    t.a.answer(pip, other.id, "yes");
    await until(() => t.a.awake.get(boo)?.on === "codex" && t.a.live(boo).status === "idle");
    t.a.write(boo, "!say And plums.");
    await until(() => said(t, boo).includes("And plums."));
    assert.ok(!heard(t).some((x) => x.includes(BEFORE)));
    // nobody has said anything to this one: there's nothing to tell
    await t.idle(pip);
    const nox = t.a.hatch({ name: "Nox", harness: "claude" }), last = await asks("Nox", { harness: "Codex" });
    assert.equal(last.detail, "");
    t.a.answer(pip, last.id, "yes");
    await until(() => t.a.get(nox).harness === "codex");
});

test("a chat does the same, and keeps its title", async () => {
    await using t = await all();
    const id = t.a.begins("What goes in a cake?\n!text Eggs.\n!title Cakes", [], { harness: "claude" }), chat = chatKey(id);
    await until(() => said(t, chat).includes("Eggs.") && t.a.chats.get(id).title === "Cakes");
    await t.idle(chat);
    assert.ok((await t.a.handover(chat, { harness: "grok" }))!.tokens > 200);
    t.a.changeChat(id, { harness: "grok" });
    await until(() => moves(t, chat).length === 1 && t.a.live(chat).status === "idle");
    t.a.write(chat, "And plums?");
    await until(() => said(t, chat).includes("You said: And plums?"));
    const told = heard(t).filter((x) => x.includes(BEFORE));
    assert.ok(told.length === 1 && told[0]!.includes("What goes in a cake?") && told[0]!.includes("You:\nEggs."));
    assert.equal(t.a.chats.get(id).title, "Cakes");
    await t.idle(chat);
    assert.equal(t.a.chats.get(id).from, undefined);
    // one that rests too: it's told once it's needed
    t.a.awake.get(chat)!.stop();
    await until(() => !t.a.awake.has(chat));
    assert.ok(await t.a.handover(chat, { harness: "claude" }));
    t.a.changeChat(id, { harness: "claude" });
    assert.equal(moves(t, chat).length, 2);
    t.a.write(chat, "And sugar?");
    await until(() => said(t, chat).includes("You said: And sugar?"));
    const back = heard(t, "chat").at(-1)!;
    for (const words of ["What goes in a cake?", "And plums?"]) assert.ok(back.includes(words), words);
});

test("an earlier conversation that was with another program is told to the one that goes on with it", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" }), sleeps = async (): Promise<void> => { await t.idle(boo); t.a.stop(boo); await until(() => t.a.live(boo).status === "asleep"); }, now = (): string => chapterKey(boo, t.a.live(boo).chapter!);
    t.a.write(boo, "What goes in a cake?\n!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    const cake = now();
    await sleeps();
    assert.equal(await t.a.handover(cake), null, "its own program just goes on with it");
    t.a.change(boo, { harness: "codex" });
    t.a.write(boo, "What time is it?\n!say Late.");
    await until(() => said(t, boo).includes("Late."));
    await sleeps();
    assert.equal(heard(t).filter((x) => x.includes(BEFORE)).length, 0, "that's another one");
    const { tokens } = (await t.a.handover(cake))!;
    assert.ok(tokens > 200 && tokens < 900, String(tokens));
    t.a.write(cake, "!say And plums.");
    await until(() => said(t, boo).includes("And plums."));
    assert.equal(now(), cake);
    const [told, ...none] = heard(t).filter((x) => x.includes(BEFORE));
    assert.ok(none.length === 0 && told!.includes("What goes in a cake?") && told!.includes("text: Eggs.") && !told!.includes("Late."));
    // (from then on it's in a session of its own there, and not told again)
    await sleeps();
    assert.equal(await t.a.handover(cake), null);
    t.a.write(cake, "!say And sugar.");
    await until(() => said(t, boo).includes("And sugar."));
    assert.equal(heard(t).filter((x) => x.includes(BEFORE)).length, 1);
    // and back where it was: that has all of it, too
    await sleeps();
    t.a.change(boo, { harness: "claude" });
    t.a.write(cake, "And then?\n!say So.");
    await until(() => said(t, boo).includes("So."));
    for (const words of ["What goes in a cake?", "And plums.", "And sugar.", "And then?", "(You were asleep, and the user has come back to this conversation"]) assert.ok(heard(t, "Boo").at(-1)!.includes(words), words);
});

test("closed before anybody has read it, it's still there the next time", async () => {
    const t = await all(), boo = t.a.hatch({ name: "Boo", harness: "claude" }), id = t.a.begins("!text Cakes.", [], { harness: "claude" }), chat = chatKey(id);
    t.a.write(boo, "!say Eggs.");
    await until(() => said(t, boo).includes("Eggs.") && said(t, chat).includes("Cakes."));
    await t.idle(boo);
    await t.idle(chat);
    t.a.change(boo, { harness: "codex" });
    t.a.changeChat(id, { harness: "codex" });
    await until(() => [boo, chat].every((x) => t.a.awake.get(x)?.on === "codex" && t.a.live(x).status === "idle"));
    await using u = await t.again();
    await until(() => u.a.live(boo).status === "idle");
    u.a.write(boo, "!say And plums.");
    u.a.write(chat, "!text With plums.");
    await until(() => said(u, boo).includes("And plums.") && said(u, chat).includes("With plums."));
    const told = heard(u).filter((x) => x.includes(BEFORE));
    assert.equal(told.length, 2);
    assert.ok(told.some((x) => x.includes("text: Eggs.")) && told.some((x) => x.includes("You:\nCakes.")));
});

test("one whose program has ended can go on with another one, and one that doesn't start loses nothing", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" });
    t.a.write(boo, "!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    await t.idle(boo);
    process.kill(t.entries("Boo").findLast((e) => e.pid)!.pid!, "SIGKILL");
    await until(() => t.a.live(boo).status === "asleep");
    assert.ok(await t.a.handover(boo, { harness: "antigravity" }));
    // (twice: somebody tries again)
    t.a.change(boo, { harness: "antigravity", env: { PRETEND_ENDS: "1" } });
    for (const n of [2, 3]) { t.a.wake(boo); await until(() => t.lines(boo).filter((l) => l.turn === "down").length === n && t.a.live(boo).status === "asleep"); }
    t.a.change(boo, { harness: "copilot", env: {} });
    t.a.write(boo, "!say And plums.");
    await until(() => said(t, boo).includes("And plums."));
    assert.match(heard(t).find((x) => x.includes(BEFORE))!, /You used say:\ntext: Eggs\./);
});

test("what's too long to be told is in a file, for as long as that's what it goes on with", async () => {
    await using t = await all();
    const boo = t.a.hatch({ name: "Boo", harness: "claude" }), file = path.join(t.a.chapters.folder(boo), "before.txt");
    t.a.write(boo, "!sh node -e \"console.log('eggs'.repeat(3000))\"\n!say Eggs.");
    await until(() => said(t, boo).includes("Eggs."));
    await t.idle(boo);
    t.a.change(boo, { harness: "codex" });
    t.a.write(boo, "!say And plums.");
    await until(() => said(t, boo).includes("And plums."));
    const told = heard(t).find((x) => x.includes(BEFORE))!;
    assert.ok(told.length < 9000 && told.includes(`All of it is in ${file}`));
    assert.ok(fs.readFileSync(file, "utf8").includes("eggs".repeat(3000)));
    // and then on a third one: what was cut before is still in there
    await t.idle(boo);
    t.a.write(boo, `!say ${"plums ".repeat(3000)}`);
    await until(() => said(t, boo).some((x) => x.length > 15_000));
    await t.idle(boo);
    t.a.change(boo, { harness: "claude" });
    t.a.write(boo, "And then?\n!say So.");
    await until(() => said(t, boo).includes("So."));
    const now = fs.readFileSync(file, "utf8");
    assert.ok(heard(t, "Boo").at(-1)!.includes(file) && now.includes("plums ".repeat(2900)), "what's new in there");
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    t.a.wake(boo);
    assert.ok(path.dirname(file) !== t.a.chapters.folder(boo) && fs.existsSync(file), "it begins again from its memory, and that one stays as it is");
});

});
