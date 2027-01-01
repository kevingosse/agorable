// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// From a chat to an assistant: the offer, what's read back, and what the assistant then knows.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { transcript, understood } from "../src/core/hatching.ts";
import { chatKey } from "../src/shared/types.ts";
import type { Line } from "../src/shared/types.ts";
import { agora, until } from "./help.ts";

const OFFER = '!tool offer_to_stay {"told":"who\'s allergic to what.","next":"you wonder what\'s for dinner"}';

suite("hatching", { concurrency: 4 }, () => {

test("a chat offers to go on as an assistant: not too early, once, and never after a no", async () => {
    await using t = await agora();
    const id = t.a.begins(OFFER), where = chatKey(id), told = (n: number) => until(() => t.entries("chat").filter((e) => e.tool === "offer_to_stay")[n - 1]);
    assert.match((await told(1)).text!, /too early/);
    assert.equal(t.a.chats.get(id).offer, undefined);
    await t.idle(where);
    // (what it writes before that is its answer, and the dot after it is nobody's business)
    t.a.write(where, `!text Pasta, without nuts.\n${OFFER}\n!last .`);
    assert.match((await told(2)).text!, /under your answer/);
    await t.idle(where);
    assert.deepEqual(t.a.snapshot().chats[0]!.offer, { told: "who's allergic to what", next: "you wonder what's for dinner" });
    assert.deepEqual([t.lines(where).at(-1)!.text, t.lines(where).at(-1)!.onTheWay], ["Pasta, without nuts.", undefined]);
    t.a.write(where, OFFER);
    assert.match((await told(3)).text!, /said already/);
    await t.idle(where);
    t.a.changeChat(id, { offer: null });
    t.a.write(where, OFFER);
    assert.match((await told(4)).text!, /said already/);
    await using after = await t.again();
    assert.equal(after.a.snapshot().chats[0]!.offer, null, "a no is still a no tomorrow");
    // Those who don't want that at all don't get it from any chat.
    after.a.set({ offers: false });
    const other = chatKey(after.a.begins("one"));
    await until(() => after.lines(other).some((l) => l.from === "it"));
    after.a.write(other, OFFER);
    assert.match((await told(5)).text!, /doesn't want/);
    assert.doesNotMatch(after.entries("chat").findLast((e) => e.instructions)!.instructions!, /offer_to_stay/);
});

test("it's read back by a program that can do nothing else, and what's left once it's corrected is what the assistant begins with", async () => {
    await using t = await agora();
    const made = { job: "What's for dinner", role: "Finds something to cook.\nNever nuts.", personality: "Short.", notes: ["Ana is allergic to nuts.", "", "There are four of you."], left: "the price of the pan." };
    const id = t.a.begins(`I cook for four, and Ana can't have nuts\n!draft ${JSON.stringify(made)}`);
    await until(() => t.lines(chatKey(id)).some((l) => l.from === "it"));
    const d = await t.a.draft(id), task = t.entries("task")[0]!;
    assert.deepEqual(d, { job: "What's for dinner", role: "Finds something to cook. Never nuts.", personality: "Short.", notes: ["Ana is allergic to nuts.", "There are four of you."], left: "the price of the pan" });
    assert.equal(task.args![task.args!.indexOf("--tools") + 1], "");
    assert.match(task.got!, /<message from="the user">\nI cook for four[\s\S]*<message from="the AI">\nYou said: I cook for four/);
    const { left: _, notes, ...who } = d, boo = t.a.hatch({ name: "Boo", ...who }, { notes: notes.slice(0, 1), chat: id });
    assert.match(fs.readFileSync(path.join(t.home, "assistants", boo, "memory", "from-the-chat.md"), "utf8"), /^# What I knew from the start\n\nFrom a chat with the user, "I cook for four, and Ana can't have nuts…", on \d{4}-\d\d-\d\d, before I was there:\n\n- Ana is allergic to nuts\.\n$/);
    assert.deepEqual([t.lines(chatKey(id)).at(-1)!.hatched, t.a.chats.get(id).offer], [boo, null], "the chat stays, and says who hatched");
    assert.equal(t.a.unread()[chatKey(id)] ?? 0, 1, "(only its answer)");
    t.a.write(boo, "hello");
    const start = await until(() => t.entries("Boo").find((e) => e.instructions));
    assert.match(start.instructions!, /Finds something to cook[\s\S]*Ana is allergic to nuts/);
    // What it answered makes no sense: that's said, and there's no harm done.
    const odd = t.a.begins("!draft nothing");
    await assert.rejects(t.a.draft(odd), /can't be used/);
});

test("it can be asked for in the chat itself, with what it should know: that's shown first", async () => {
    await using t = await agora();
    const id = t.a.begins('!tool hatch {"name":"Boo","job":"Dinner","role":"Cooks","memory":["Ana is allergic to nuts.","- Four of you"]}'), where = chatKey(id), ask = await until(() => t.a.live(where).ask);
    assert.match(ask.detail, /Memory:\n- Ana is allergic to nuts\.\n- Four of you/);
    t.a.answer(where, ask.id, "yes");
    const boo = await until(() => t.a.people().find((p) => p.name === "Boo"));
    assert.match(fs.readFileSync(path.join(t.home, "assistants", boo.id, "memory", "from-the-chat.md"), "utf8"), /- Ana is allergic to nuts\.\n- Four of you\n$/);
    assert.ok(t.lines(where).some((l) => l.hatched === boo.id));
});

test("somebody new may have a name and nothing else: then it isn't told who to be, only how it's heard", async () => {
    await using t = await agora();
    const where = chatKey(t.a.begins('!tool hatch {"name":"Clover"}')), ask = await until(() => t.a.live(where).ask);
    assert.equal(ask.what, "Hatch Clover");
    assert.doesNotMatch(ask.detail, /Role|Instructions|Personality/);
    t.a.answer(where, ask.id, "yes");
    const clover = await until(() => t.a.people().find((p) => p.name === "Clover"));
    assert.deepEqual([clover.job, clover.role, clover.personality], ["", "", ""]);
    t.a.write(clover.id, "hello");
    const { instructions: told } = await until(() => t.entries("Clover").find((e) => e.instructions));
    assert.match(told!, /^You are Clover, an assistant in Agorable\.[\s\S]*# How you're heard/);
    assert.doesNotMatch(told!, /What you're for|# Your (role|personality)/);
});

test("a long conversation is read back from its end, with how it began", () => {
    const line = (from: string, text: string): Line => ({ at: 1, from, text }), all = [line("you", "The first thing"), ...Array.from({ length: 400 }, (_, i) => line(i % 2 ? "you" : "it", `${i} ${"x".repeat(2000)}`)), line("app", "Woke up"), line("you", "The last thing")], said = transcript(all);
    assert.ok(said.length < 95_000 && said.startsWith('<message from="the user">\nThe first thing\n</message>\n\n[…]') && said.endsWith("The last thing\n</message>") && !said.includes("Woke up"));
    assert.equal(understood("I can't do that."), null);
    assert.equal(understood('{"job":"","role":"","notes":[]}'), null);
    assert.deepEqual(understood('Sure: {"job":"Tea","notes":"no"} there')?.notes, []);
});

});
