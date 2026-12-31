// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Who can be called what. A name is all that anybody sees of somebody in a room, in a letter or in a question.

import test from "node:test";
import assert from "node:assert/strict";
import { agora, extension, until } from "./help.ts";
import { bare, called, isMeant } from "../src/shared/names.ts";

test("two names are the same when they only seem to differ", () => {
    for (const s of ["Boo", " boo ", "BOO", "B o o", "Boo.", "\uff22oo", "B\u200boo"]) assert.equal(bare(s), "boo", JSON.stringify(s));
    assert.notEqual(bare("Zoé"), bare("Zoe"));
    assert.equal(bare("🙂"), "🙂", "and one without any letter is what it is");
    for (const s of ["You", "the user", "The  User", "Agorable", "app", "Everyone", "It"]) assert.ok(isMeant(s), s);
    for (const s of ["Yousef", "Itzel", "Boo"]) assert.ok(!isMeant(s), s);
});

test("a name counts before what somebody was called when they came", () => {
    const boo = { id: "milo", name: "Boo" }, milo = { id: "milo-2", name: "Milo" }, all = [boo, milo];
    assert.deepEqual([called("Milo", all), called(" milo", all), called("milo-2", all), called("BOO", all), called("Pip", all)], [milo, milo, milo, boo, null]);
    assert.equal(called("milo", [boo]), boo, "an id is still who that is, when nobody has that name now");
    // (those that were there before this was looked at)
    const twice = { id: "boo", name: "Boo" };
    assert.equal(called("boo", [boo, twice]), twice);
});

test("nobody gets the name of somebody else, nor one that means the user or Agorable", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), of = (id: string): string => t.a.get(id).name;
    for (const name of ["You", "the user", "agorable", "App", "Everyone"]) {
        const why = name === "agorable" ? /^Error: “agorable” is the app's own name\. Pick another one\.$/ : /already means something here\. Pick another name\.$/;
        assert.throws(() => t.a.hatch({ name }), why, name);
        assert.throws(() => t.a.change(pip, { name }), why, name);
    }
    for (const name of ["Boo", "boo", "B oo", "Boo.", "B\u200boo"]) {
        assert.throws(() => t.a.hatch({ name }), /There's Boo already/, name);
        assert.throws(() => t.a.change(pip, { name }), /There's Boo already/, name);
    }
    assert.deepEqual([t.a.people().length, of(pip)], [2, "Pip"]);
    // its own, written another way, and everything else on the card
    t.a.change(boo, { name: "BOO" });
    t.a.change(boo, { job: "Bakes" });
    assert.equal(of(boo), "BOO");
    // what was free is free again
    t.a.change(boo, { name: "Milo" });
    t.a.change(pip, { name: "Boo" });
    assert.deepEqual([of(boo), of(pip)], ["Milo", "Boo"]);
    // a folder that's called like somebody who's here
    assert.equal(t.a.movesIn("somewhere/boo").name, "Boo 2");
    // extensions, and rooms among themselves
    extension(t.home, "marks", { "extension.json": JSON.stringify({ name: "Marks", glance: "a.html" }), "a.html": "x" });
    await until(() => t.a.extensions.list().some((x) => x.id === "marks"));
    assert.throws(() => t.a.hatch({ name: "marks" }), /There's an extension called/);
    extension(t.home, "milo", { "extension.json": JSON.stringify({ name: "MILO", glance: "a.html" }), "a.html": "x" });
    assert.match((await until(() => t.a.extensions.list().find((x) => x.id === "milo"))).wrong ?? "", /an assistant is called "MILO" already/);
    const kitchen = t.a.open({ name: "Kitchen" }), garden = t.a.open({ name: "Garden" });
    assert.throws(() => t.a.open({ name: "kitchen" }), /There's a room called “kitchen” already/);
    assert.throws(() => t.a.changeRoom(garden, { name: "Kitchen" }), /There's a room called/);
    t.a.changeRoom(kitchen, { name: "KITCHEN", about: "Food" });
    assert.equal(t.a.room(kitchen).name, "KITCHEN");
});

test("what's written to a name goes to whoever has it now", async () => {
    await using t = await agora();
    const first = t.a.hatch({ name: "Milo" }), pip = t.a.hatch({ name: "Pip" });
    t.a.change(first, { name: "Boo" });
    const milo = t.a.hatch({ name: "Milo" });
    assert.notEqual(milo, first);
    const garden = t.a.open({ name: "Garden", members: [pip] });
    t.a.changeRoom(garden, { name: "Kitchen" });
    const second = t.a.open({ name: "Garden", members: [pip] });
    t.a.write(pip, '!tool send {"to":"Milo","text":"The surprise for Boo is at eight."}\n!post Garden 0 Only for the garden.');
    await until(() => t.lines(`room:${second}`).some((l) => /Only for the garden/.test(l.text)) || t.lines(`room:${garden}`).some((l) => /Only for the garden/.test(l.text)));
    await t.idle(pip);
    assert.deepEqual([milo, first].map((id) => t.lines(id).filter((l) => /surprise/.test(l.text)).length), [1, 0]);
    assert.deepEqual([second, garden].map((id) => t.lines(`room:${id}`).filter((l) => /Only for/.test(l.text)).length), [1, 0]);
});
