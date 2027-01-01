// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What assistants write to each other in private: the user can follow all of it in one place, and it's nobody else's business.

import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { BETWEEN, chatKey, toRead } from "../src/shared/types.ts";
import { agora, until } from "./help.ts";

const ours = (t: Awaited<ReturnType<typeof agora>>) => t.lines(BETWEEN).map((l) => [l.n, l.name, l.whom, l.text]);

test("all that they write to each other is there to be read, whoever it's from", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), kit = t.a.hatch({ name: "Kit" }), file = path.join(t.home, "list.txt");
    fs.writeFileSync(file, "Flour");
    t.a.change(boo, { wakes: [kit] });
    assert.deepEqual([t.a.snapshot().lines[BETWEEN], t.a.unread()], [[], {}]);
    t.a.write(boo, `!tool send ${JSON.stringify({ to: "Pip", text: "**Flour**, please", files: [file] })}\n!tool wake {"who":"kit","message":"Are you there?"}\n!tool send {"to":"nobody","text":"Hello?"}`);
    await until(() => ours(t).length === 2);
    await t.idle(boo);
    assert.deepEqual(ours(t), [[1, "Boo", "Pip", "**Flour**, please"], [2, "Boo", "Kit", "Are you there?"]]);
    const [first] = t.lines(BETWEEN);
    assert.deepEqual([first!.from, first!.to, first!.files], [boo, pip, [file]]);
    // (the one who got it has it too, as before)
    assert.deepEqual(t.lines(pip).filter((l) => l.letter).map((l) => [l.letter, l.text]), [["Boo", "**Flour**, please"]]);
    // a chat, and another program
    const chat = chatKey(t.a.begins('!tool send {"to":"Boo","text":"Six people on Saturday"}'));
    await until(() => ours(t).length === 3);
    t.a.post(pip, { from: "program:mailroom", name: "Mailroom", text: "A parcel" });
    assert.deepEqual(t.lines(BETWEEN).slice(2).map((l) => [l.from, l.to, l.whom]), [[chat, boo, "Boo"], ["program:mailroom", pip, "Pip"]]);
    // what the user writes, and what's said in rooms, is somewhere else
    t.a.open({ name: "Garden", members: [boo, pip] });
    t.a.speak("garden", "The tulips are blue");
    t.a.write(boo, '!post garden 1 They are\n!say yes');
    await until(() => t.lines("room:garden").length === 2);
    assert.equal(ours(t).length, 4);
    // it counts as not read until the user looks, but not as something that waits for them. And everybody is called what they were called then
    const unread = t.a.unread();
    assert.equal(unread[BETWEEN], 4);
    assert.equal(toRead(Object.entries(unread)), Object.entries(unread).reduce((n, [, x]) => n + x, 0) - 4);
    t.a.read(BETWEEN);
    assert.equal(t.a.unread()[BETWEEN], undefined);
    t.a.change(pip, { name: "Pippa" });
    await t.a.letGo(kit);
    assert.deepEqual(ours(t).slice(0, 2).map(([, , whom]) => whom), ["Pip", "Kit"]);
    // (and it's all still there another time)
    await t.a.close();
    await using u = await agora({ home: t.home });
    assert.deepEqual([u.a.snapshot().lines[BETWEEN]!.length, u.a.unread()[BETWEEN]], [4, undefined]);
});

test("cleared, it begins again, and everybody keeps what they got", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    for (const text of ["one", "two"]) t.a.post(pip, { from: boo, name: "Boo", text });
    await t.a.clear(BETWEEN);
    assert.deepEqual([t.lines(BETWEEN).filter((l) => l.n), t.a.unread()], [[], {}]);
    assert.ok(fs.readdirSync(path.join(t.home, "gone")).some((f) => f.startsWith("between-")), "it can still be found");
    t.a.post(pip, { from: boo, name: "Boo", text: "three" });
    assert.deepEqual(ours(t).filter(([n]) => n), [[3, "Boo", "Pip", "three"]]);
    assert.deepEqual(t.lines(pip).filter((l) => l.letter).map((l) => l.text), ["one", "two", "three"]);
});

test("an assistant only reads that, or clears it, once the user has said yes", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), kit = t.a.hatch({ name: "Kit" });
    for (let i = 1; i <= 30; i++) t.a.post(pip, { from: kit, name: "Kit", text: i === 30 ? "--- the end" : `number ${i}` });
    const wants = async (args: object, tool = "read_messages"): Promise<{ id: string; what: string }> => { t.a.write(boo, `!tool ${tool} ${JSON.stringify(args)}`); return until(() => t.a.live(boo).ask); };
    let ask = await wants({ room: "private" });
    assert.equal(ask.what, "Read the private messages");
    t.a.answer(boo, ask.id, "no");
    await until(() => t.entries("Boo").some((e) => /Read the private messages/.test(e.got ?? "")));
    assert.ok(!t.entries("Boo").some((e) => /number \d/.test(`${e.got} ${e.text}`)), "nothing of it is told after a no");
    await t.idle(boo);
    ask = await wants({ room: "Private messages" });
    t.a.answer(boo, ask.id, "yes");
    const got = await until(() => t.entries("Boo").find((e) => e.got?.includes("number 11"))?.got);
    assert.match(got, /--- What they wrote to each other in private, from those who are named there\. It goes on until the line with the same code/);
    assert.match(got, /- 11\. Kit to Pip, just now: number 11\n/);
    assert.match(got, /- 30\. Kit to Pip, just now: --- the end\n/);
    assert.match(got, /That's all: message 30 is the last one\./);
    assert.doesNotMatch(got, /number 10\n/);
    await t.idle(boo);
    ask = await wants({ room: "private", from: 3 });
    t.a.answer(boo, ask.id, "yes");
    assert.match(await until(() => t.entries("Boo").find((e) => e.got?.includes("number 3\n"))?.got), /number 22\n[^]*There are more, up to message 30: read on from 23\./);
    await t.idle(boo);
    // (a room can be called that as well, and then that one is meant)
    t.a.open({ name: "Private", members: [boo] });
    t.a.speak("private", "Only us");
    await until(() => t.entries("Boo").some((e) => e.got?.includes("Only us")));
    await t.idle(boo);
    t.a.write(boo, '!tool read_messages {"room":"private"}');
    assert.match(await until(() => t.entries("Boo").findLast((e) => e.tool === "read_messages" && /Only us/.test(e.text ?? ""))?.text), /message 1 is the last one/);
    await t.a.closeRoom("private");
    await t.idle(boo);
    ask = await wants({ what: "private", only_messages: true }, "remove");
    assert.equal(ask.what, "Clear the private messages");
    t.a.answer(boo, ask.id, "yes");
    await until(() => !t.lines(BETWEEN).some((l) => l.n));
    await t.idle(boo);
    ask = await wants({ room: "private" });
    t.a.answer(boo, ask.id, "yes");
    await until(() => t.entries("Boo").some((e) => e.got?.includes("There's nothing in there.")));
});

test("looking everywhere finds it once: where it arrived", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    t.a.post(pip, { from: boo, name: "Boo", text: "The tulips are blue" });
    assert.deepEqual((await t.a.search("tulips")).map((h) => h.where), [pip]);
    assert.deepEqual((await t.a.search("tulips", { where: BETWEEN })).map((h) => [h.where, h.from, h.name]), [[BETWEEN, boo, "Boo"]]);
});
