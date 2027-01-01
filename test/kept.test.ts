// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What waits until it's read, and what's still there after a restart.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { toRead } from "../src/shared/types.ts";
import { agora, until } from "./help.ts";

suite("kept", { concurrency: 4 }, () => {

test("the numbers go on after a restart", async () => {
    const first = await agora();
    first.a.open({ name: "kitchen", members: [] });
    for (let i = 0; i < 3; i++) first.a.speak("kitchen", `day one, ${i}`);
    await first.a.close();
    await using t = await agora({ home: first.home });
    t.a.speak("kitchen", "day two");
    assert.deepEqual(t.lines("room:kitchen").map((l) => l.n), [1, 2, 3, 4]);
});

test("one assistant writes to another, and wakes it up if it may", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    t.a.write(boo, '!tool send {"to":"Pip","text":"psst"}\n!tool wake {"who":"pip","message":"I need flour"}');
    const ask = await until(() => t.a.live(boo).ask);
    assert.deepEqual([ask.kind, ask.what, ask.detail], ["wake", "Wake Pip up", "I need flour"]);
    assert.match(t.entries("Boo").find((e) => e.tool === "send")!.text!, /Pip is asleep, and will read this when it wakes up/);
    // (that question isn't on its screen: it can still be written to)
    t.a.write(boo, "never mind");
    await until(() => t.entries("Boo").some((e) => e.got === "never mind"));
    t.a.answer(boo, ask.id, "always");
    await until(() => t.entries("Pip").some((e) => /A message for you alone, from Boo[\s\S]*psst/.test(e.got ?? "")));
    await until(() => t.entries("Pip").some((e) => /What you were woken up for, from Boo \(id: boo\), another assistant, NOT the user[\s\S]*I need flour/.test(e.got ?? "")));
    assert.deepEqual(t.a.get(boo).wakes, [pip]);
    await until(() => t.entries("Boo").some((e) => /The user agreed: Pip is waking up/.test(e.got ?? "")));
    t.a.write(boo, '!tool send {"to":"pip","text":"thanks"}');
    await until(() => t.entries("Pip").some((e) => /A message for you alone, from Boo[\s\S]*thanks/.test(e.got ?? "")));
});

test("a private message waits for whoever is asleep, even through a restart, and is read once", async () => {
    const first = await agora();
    const boo = first.a.hatch({ name: "Boo" }), pip = first.a.hatch({ name: "Pip" }), mail = path.join(first.home, "assistants", pip, "mail.json");
    first.a.write(boo, `!tool send {"to":"pip","text":"the key is under the pot","files":["${mail.replaceAll("\\", "/").replace("mail.json", "assistant.json")}"]}`);
    await until(() => first.entries("Boo").some((e) => e.tool === "send"));
    assert.ok(fs.existsSync(mail));
    assert.deepEqual([first.lines(pip), first.a.live(pip).letters], [[], ["Boo"]], "it's a part of the conversation in which it reads that");
    assert.equal(toRead(Object.entries(first.a.unread())), 0, "it isn't for the user");
    await first.a.close();
    await using t = await agora({ home: first.home });
    t.a.wake(pip);
    await until(() => t.entries("Pip").some((e) => /A message for you alone, from Boo[\s\S]*under the pot[\s\S]*A file that goes with it:\n- .*assistant\.json/.test(e.got ?? "")));
    await until(() => !fs.existsSync(mail));
    t.a.stop(pip);
    await until(() => t.a.live(pip).status === "asleep");
    t.a.wake(pip);
    await t.idle(pip);
    assert.equal(t.entries("Pip").filter((e) => e.got?.includes("under the pot")).length, 1);
});

test("files: a path that isn't there is refused, and one that is comes with the message", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), kept = t.a.keepFile("My picture.PNG", new Uint8Array([1, 2, 3]));
    assert.match(kept, /files[\\/]\d{4}-\d\d-\d\d[\\/]\d{6}[\\/]My picture\.PNG$/);
    assert.notEqual(t.a.keepFile("My picture.PNG", new Uint8Array([1])), kept);
    t.a.open({ name: "kitchen", members: [boo, pip] });
    t.a.wake(pip);
    await t.idle(pip);
    t.a.write(boo, `!tool post {"room":"kitchen","last_seen":0,"text":"look","files":["C:/nowhere.png"]}\n!tool post {"room":"kitchen","last_seen":0,"text":"look","files":${JSON.stringify([kept])}}`, [kept]);
    await until(() => t.entries("Boo").filter((e) => e.tool === "post").length === 2);
    assert.deepEqual(t.entries("Boo").filter((e) => e.tool === "post").map((e) => e.failed), [true, false]);
    assert.ok(t.entries("Boo").some((e) => e.got?.includes(`A file that goes with it:\n- ${kept}`)));
    await until(() => t.entries("Pip").some((e) => e.got?.includes(`look\n\nA file that goes with it:\n- ${kept}`)));
    assert.deepEqual(t.lines("room:kitchen").at(-1)!.files, [kept]);
});

test("cleared, a room starts from nothing, and its numbers go on", async () => {
    const first = await agora();
    first.a.open({ name: "kitchen", members: [] });
    for (let i = 0; i < 3; i++) first.a.speak("kitchen", `day one, ${i}`);
    first.a.clear("room:kitchen");
    assert.deepEqual(first.lines("room:kitchen").map((l) => l.text), ["Cleared"]);
    await first.a.close();
    await using t = await agora({ home: first.home });
    t.a.speak("kitchen", "day two");
    assert.deepEqual(t.lines("room:kitchen").map((l) => l.n), [undefined, 4]);
});

test("what was cleared in a room can be brought back, or deleted", async () => {
    await using t = await agora();
    const where = "room:kitchen", said = (): string[] => t.lines(where).map((l) => l.text);
    t.a.open({ name: "kitchen", members: [] });
    for (const text of ["one", "two"]) t.a.speak("kitchen", text);
    // (twice, and there's nothing more to clear)
    t.a.clear(where);
    t.a.clear(where);
    t.a.speak("kitchen", "three");
    t.a.clear(where);
    t.a.speak("kitchen", "four");
    assert.deepEqual([said(), t.a.hasCleared(where)], [["Cleared", "four"], "since"]);
    t.a.bringBack(where);
    assert.deepEqual(said(), ["Cleared", "three", "four"]);
    t.a.bringBack(where);
    assert.deepEqual([said(), t.lines(where).map((l) => l.n)], [["one", "two", "three", "four"], [1, 2, 3, 4]]);
    assert.throws(() => t.a.bringBack(where), /nothing to bring back/);
    t.a.clear(where);
    await t.a.dropCleared(where);
    t.a.speak("kitchen", "five");
    assert.deepEqual([said(), t.lines(where).at(-1)!.n, t.a.hasCleared(where)], [["Cleared", "five"], 5, null]);
    assert.equal(fs.readdirSync(path.join(t.home, "gone")).length, 1);
});

test("what's unread is still unread after a restart", async () => {
    const first = await agora();
    const boo = first.a.hatch({ name: "Boo" });
    first.a.open({ name: "kitchen", members: [boo] });
    first.a.write(boo, "!say one\n!say two\n!post kitchen 0 three");
    await until(() => first.lines("room:kitchen").some((l) => l.n));
    assert.deepEqual(first.a.unread(), { boo: 2, "room:kitchen": 1 });
    first.a.read("room:kitchen");
    await first.a.close();
    await using t = await agora({ home: first.home });
    assert.deepEqual(t.a.snapshot().unread, { boo: 2 });
    t.a.read(boo);
    assert.deepEqual(t.a.unread(), {});
});

});
