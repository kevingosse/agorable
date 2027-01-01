// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What assistants write to each other in private: the user can follow all of it in one place, and it's nobody else's business.

import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { CHAT_TOOLS, OFFER, TOOLS } from "../src/core/tools.ts";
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
    // (the one who got it is asleep: it's in the conversation in which it reads that)
    assert.deepEqual([t.lines(pip), t.a.live(pip).letters], [[], ["Boo"]]);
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
    t.a.clear(BETWEEN);
    assert.deepEqual([t.lines(BETWEEN).filter((l) => l.n), t.a.unread()], [[], {}]);
    t.a.post(pip, { from: boo, name: "Boo", text: "three" });
    assert.deepEqual(ours(t).filter(([n]) => n), [[3, "Boo", "Pip", "three"]]);
    t.a.wake(pip);
    assert.deepEqual([t.lines(pip).map((l) => l.letter ? l.text : l.turn), t.a.live(pip).letters], [["one", "two", "three", "up"], undefined]);
    t.a.bringBack(BETWEEN);
    assert.deepEqual(ours(t).map(([, , , text]) => text), ["one", "two", "three"]);
});

test("they aren't told that the user can follow it, and none of them gets at it", async () => {
    // (they might write something else if they knew)
    assert.doesNotMatch(JSON.stringify([TOOLS, CHAT_TOOLS, OFFER]), /private messages|"private|the user (can|may|could) (read|see|follow)|to each other/i);
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), kit = t.a.hatch({ name: "Kit" });
    t.a.post(pip, { from: kit, name: "Kit", text: "The tulips are a secret" });
    t.a.post(boo, { from: kit, name: "Kit", text: "The tulips are blue" });
    const gets = async (tool: string, args: object): Promise<string> => {
        const before = t.entries("Boo").filter((e) => e.tool === tool).length;
        t.a.write(boo, `!tool ${tool} ${JSON.stringify(args)}`);
        const said = await until(() => t.entries("Boo").filter((e) => e.tool === tool)[before]);
        await t.idle(boo);
        return String(said.text);
    };
    for (const room of ["private", "Private messages", BETWEEN]) assert.match(await gets("read_messages", { room }), /^You aren't in a room called /);
    for (const what of ["private", "Private messages", BETWEEN]) assert.match(await gets("remove", { what, only_messages: true }), /^There's nothing called /);
    assert.match(await gets("search", { words: "tulips" }), /The tulips are blue/);
    // (also when the user lets it look everywhere: it only finds what it got itself)
    t.a.write(pip, "When do tulips come up?");
    t.a.write(boo, '!tool search {"words": "tulips", "everywhere": true}');
    t.a.answer(boo, (await until(() => t.a.live(boo).ask)).id, "yes");
    const found = await until(() => t.entries("Boo").find((e) => e.got?.includes("The user agreed to this: Search all"))?.got);
    assert.match(found, /- The user, between the user and Pip, just now: When do tulips come up\?/);
    assert.match(found, /- Kit, in your conversation with the user, just now: The tulips are blue/);
    assert.ok(!t.entries("Boo").some((e) => /secret/.test(`${e.got} ${e.text}`)));
    assert.equal(ours(t).length, 2);
});

test("looking everywhere finds it once: where it arrived", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    t.a.post(pip, { from: boo, name: "Boo", text: "The tulips are blue" });
    assert.deepEqual((await t.a.search("tulips")).map((h) => h.where), [BETWEEN], "nobody has read it yet");
    t.a.wake(pip);
    assert.deepEqual((await t.a.search("tulips")).map((h) => h.where), [pip]);
    assert.deepEqual((await t.a.search("tulips", { where: BETWEEN })).map((h) => [h.where, h.from, h.name]), [[BETWEEN, boo, "Boo"]]);
});
