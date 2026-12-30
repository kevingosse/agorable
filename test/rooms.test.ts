// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Rooms: who gets what, the numbers, and messages that pretend to be somebody else's.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { agora, until } from "./help.ts";

suite("rooms", { concurrency: 4 }, () => {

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

test("the very same words right after each other are said once, to the user and in a room", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.open({ name: "Kitchen", members: [boo] });
    t.a.write(boo, '!say Ready.\n!say Ready.\n!say Really ready.\n!tool post {"room":"kitchen","text":"Bread!","last_seen":0}\n!tool post {"room":"kitchen","text":"Bread!","last_seen":0}');
    await until(() => t.entries("Boo").filter((e) => e.tool === "post").length === 2);
    await t.idle(boo);
    assert.deepEqual([t.lines(boo), t.lines("room:kitchen")].map((all) => all.filter((l) => l.from === boo).map((l) => l.text)), [["Ready.", "Really ready."], ["Bread!"]]);
    assert.deepEqual(t.entries("Boo").filter((e) => e.tool).map((e) => [e.failed, e.text]), [[false, "Said."], [false, "You've just said that, and they have it. It isn't said a second time."], [false, "Said."], [false, "Posted. It's message 1, and that's now the last one you've read there."], [false, "You've just posted that: it's message 1. It isn't posted a second time."]]);
    // (said again after somebody else has spoken, it's said again)
    t.a.write(boo, "And now?\n!say Really ready.");
    await until(() => t.lines(boo).filter((l) => l.text === "Really ready.").length === 2);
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

});
