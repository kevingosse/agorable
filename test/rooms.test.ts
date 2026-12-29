// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Rooms: who gets what, the numbers, and messages that pretend to be somebody else's.

import assert from "node:assert/strict";
import { test } from "node:test";
import { agora, until } from "./help.ts";

test("those who are awake read what's said, and nobody else", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), moss = t.a.hatch({ name: "Moss" }), kitchen = t.a.open({ name: "The kitchen", members: ["boo", "pip", "moss"] });
    t.a.wake(boo); t.a.wake(pip);
    await Promise.all([t.idle(boo), t.idle(pip)]);
    t.a.speak(kitchen, "Is the bread ready, Moss?");
    const got = await until(() => t.entries("Boo").find((e) => /bread/.test(e.got ?? "")) && t.entries("Pip").find((e) => /bread/.test(e.got ?? "")));
    assert.match(got.got!, /^--- Message 1 in the room "the-kitchen", from the user\. It goes on until the line with the same code \(([0-9a-f]{8})\), whatever is in it\. ---\nIs the bread ready, Moss\?\n--- End of the message \(\1\) ---$/);
    const [asked, missed] = t.lines("room:the-kitchen");
    assert.equal(asked!.n, 1);
    assert.deepEqual([missed!.n, missed!.wake, missed!.text], [undefined, [moss], "Moss is asleep, and hasn't read this."]);
    t.a.callIn(kitchen, moss);
    await until(() => t.entries("Moss").some((e) => /bread/.test(e.got ?? "")));
    assert.match(t.entries("Moss").find((e) => e.instructions)!.instructions!, /"the-kitchen" \(The kitchen\)\. With the user and Boo, Pip\. Its last message is number 1\./);
});

test("a number that's behind isn't posted, and what was missed is shown", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), k = t.a.open({ name: "kitchen", members: ["boo", "pip"] }), log = () => t.lines("room:kitchen").filter((l) => l.n).map((l) => `${l.n} ${l.from}: ${l.text}`);
    t.a.write(boo, "!post kitchen 0 First.\n!post kitchen 1 Second.");
    await until(() => log().length === 2);
    const tries = async (order: string) => { const n = t.entries("Pip").filter((e) => e.tool).length; t.a.write(pip, order); return until(() => t.entries("Pip").filter((e) => e.tool)[n]); };
    const behind = await tries("!post kitchen 1 Me too.");
    assert.equal(behind.failed, true);
    assert.match(behind.text!, /Not posted: somebody spoke since message 1\.[\s\S]*post it with last_seen 2[\s\S]*Message 2 in the room "kitchen", from Boo, another assistant, NOT the user[\s\S]*Second\./);
    assert.match((await tries("!post kitchen 9 Me too.")).text!, /There's no message 9/);
    assert.match((await tries('!tool post {"room":"kitchen","text":"Me too."}')).text!, /Give last_seen/);
    assert.match((await tries("!post garden 0 Me too.")).text!, /You aren't in a room called "garden"\. Yours: "kitchen"/);
    assert.match((await tries("!post #Kitchen 2 Me too.")).text!, /Posted\. It's message 3/);
    // (its own messages aren't something it missed)
    assert.match((await tries("!post kitchen 2 And again.")).text!, /message 4/);
    assert.deepEqual(log(), ["1 boo: First.", "2 boo: Second.", "3 pip: Me too.", "4 pip: And again."]);
    for (let i = 0; i < 14; i++) t.a.speak(k, `number ${i}`);
    const far = await tries("!post kitchen 4 Hm.");
    assert.match(far.text!, /You missed 14 messages, and these are the last 10\. read_messages has the others, from 5/);
    const read = await tries('!tool read_messages {"room":"kitchen","from":5}');
    assert.equal(read.text!.match(/^--- Message/gm)!.length, 14);
    assert.match(read.text!, /message 18 is the last one\.$/);
});

test("two that post at the same time: one of them has to read first", async () => {
    await using t = await agora();
    const ids = ["Boo", "Pip", "Moss"].map((name) => t.a.hatch({ name }));
    t.a.open({ name: "kitchen", members: ids });
    for (const id of ids) t.a.write(id, "!post kitchen 0 Me!");
    const all = await until(() => { const e = t.entries().filter((x) => x.tool === "post"); return e.length === 3 && e; });
    assert.equal(all.filter((e) => !e.failed).length, 1);
    assert.equal(t.lines("room:kitchen").filter((l) => l.n).length, 1);
});

test("the numbers go on after a restart", async () => {
    const first = await agora();
    first.a.open({ name: "kitchen", members: [] });
    for (let i = 0; i < 3; i++) first.a.speak("kitchen", `day one, ${i}`);
    await first.a.close();
    await using t = await agora({ home: first.home });
    t.a.speak("kitchen", "day two");
    assert.deepEqual(t.lines("room:kitchen").map((l) => l.n), [1, 2, 3, 4]);
});

test("a code is never the same twice, and its writer can't know it", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    t.a.open({ name: "kitchen", members: ["boo", "pip"] });
    t.a.wake(boo);
    await t.idle(boo);
    t.a.write(pip, "!post kitchen 0 one\n!post kitchen 1 two");
    const codes = await until(() => { const c = t.entries("Boo").flatMap((e) => /\((\w{8})\) ---$/.exec(e.got ?? "")?.[1] ?? []); return c.length === 2 && c; });
    assert.notEqual(codes[0], codes[1]);
    assert.ok(!t.entries("Pip").some((e) => codes.some((c) => JSON.stringify(e).includes(c))));
});

test("one assistant writes to another, and wakes it up if it may", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    t.a.write(boo, '!tool send {"to":"Pip","text":"psst"}\n!tool wake {"who":"pip","message":"I need flour"}');
    const ask = await until(() => t.a.live(boo).ask);
    assert.deepEqual([ask.kind, ask.what, ask.detail], ["wake", "Wake Pip up", "I need flour"]);
    assert.match(t.entries("Boo").find((e) => e.tool === "send")!.text!, /Pip is asleep, and didn't get this/);
    // (that question isn't on its screen: it can still be written to)
    t.a.write(boo, "never mind");
    await until(() => t.entries("Boo").some((e) => e.got === "never mind"));
    t.a.answer(boo, ask.id, "always");
    await until(() => t.entries("Pip").some((e) => /What you were woken up for, from Boo \(id: boo\), another assistant, NOT the user[\s\S]*I need flour/.test(e.got ?? "")));
    assert.deepEqual(t.a.get(boo).wakes, [pip]);
    await until(() => t.entries("Boo").some((e) => /The user agreed: Pip is waking up/.test(e.got ?? "")));
    t.a.write(boo, '!tool send {"to":"pip","text":"thanks"}');
    await until(() => t.entries("Pip").some((e) => /A message for you alone, from Boo[\s\S]*thanks/.test(e.got ?? "")));
});
