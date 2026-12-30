// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's written to an assistant gets there, whatever it's doing.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { agora, until } from "./help.ts";
import { pace } from "../src/core/session.ts";

suite("delivery", { concurrency: 4 }, () => {

test("nothing is typed while a tool runs, nor over something half typed", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!busy 1200\n!run echo hello");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(boo, "one more thing");
    const ask = await until(() => t.a.live(boo).ask);
    assert.equal(t.a.live(boo).waiting.length, 1, "it waits for the tool, then for the question");
    t.a.answer(boo, ask.id, "yes");
    await until(() => t.entries().some((e) => e.got === "one more thing"));
    assert.ok(!t.entries().some((e) => e.typedInDialog));
    await t.idle(boo);
    t.a.input(boo, "half a sen");
    t.a.write(boo, "whole");
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(t.a.live(boo).waiting.length, 1);
    t.a.input(boo, "tence\r");
    await until(() => t.entries().some((e) => e.got === "whole"));
    assert.ok(t.entries().some((e) => e.got === "half a sentence"));
});

test("it goes to sleep by itself, and what's written at that moment isn't lost", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!tool sleep {}\n!busy 600");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(boo, "are you still there?\n!say Yes.");
    await until(() => t.lines(boo).some((l) => l.text === "Yes."));
    t.a.rest(boo);
    assert.match((await until(() => t.entries().find((e) => /That's all for now|that's all for now/.test(e.got ?? "")))).got!, /from Agorable, the app you live in, NOT the user/);
});

test("an Enter that comes before its box listens is pressed again, and nothing is written twice", async () => {
    await using t = await agora({ env: { PRETEND_SLOW: "1700" } });
    const boo = t.a.hatch({ name: "Boo" }), began = Date.now();
    t.a.write(boo, "What's for dinner,\nwith what's in the fridge?");
    await until(() => t.entries("Boo").some((e) => e.got));
    assert.ok(Date.now() - began >= 1700 && Date.now() - began < 5500, `after ${Date.now() - began} ms`);
    await t.idle(boo);
    assert.deepEqual(t.entries("Boo").flatMap((e) => e.got ?? []), ["What's for dinner,\nwith what's in the fridge?"]);
});

});

// (alone: those delays are for all the sessions there are)
test("a program that was only slow has read it once, although it was sent twice", async () => {
    Object.assign(pace, { look: 500, lost: 700 });
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" }), got = (): (string | undefined)[] => t.entries("Pip").flatMap((e) => (e.got && !e.got.startsWith("!") ? [e.got] : []));
    t.a.write(id, "!freeze 3000");
    await until(() => t.entries("Pip").some((e) => e.got));
    await t.idle(id);
    await new Promise((r) => setTimeout(r, 500));
    t.a.write(id, "And now?\n!say two");
    await until(() => t.lines(id).some((l) => l.text === "two"));
    await until(() => t.entries("Pip").some((e) => e.refused));
    await t.idle(id);
    assert.deepEqual(got(), ["And now?\n!say two"]);
    assert.equal(t.lines(id).filter((l) => l.text === "two").length, 1);
    // (what they really say twice is said twice)
    t.a.write(id, "And now?\n!say two");
    await until(() => got().length === 2);
});

test("a message that the program took and lost is sent again by itself, once", async () => {
    Object.assign(pace, { look: 1000, lost: 1200 });
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" });
    t.a.write(id, "!say one\n!deaf");
    await until(() => t.lines(id).some((l) => l.text === "one"));
    await t.idle(id);
    t.a.write(id, "And now?\n!say two");
    await until(() => t.lines(id).some((l) => l.text === "two"), 14_000);
    await new Promise((r) => setTimeout(r, 2500));
    assert.equal(t.entries("Pip").filter((e) => e.lost).length, 1);
    assert.equal(t.entries("Pip").filter((e) => e.got?.includes("!say two")).length, 1);
    assert.equal(t.a.live(id).stuck, false);
    // (but not what begins with a "!": that runs in the program's own shell, without a receipt, and twice would be once too many)
    t.a.write(id, "Once more.\n!deaf");
    await until(() => t.entries("Pip").some((e) => e.got?.startsWith("Once more")));
    await t.idle(id);
    t.a.write(id, "!npm publish");
    await until(() => t.lines(id).some((l) => /^What begins with “!” is run as a command, in Claude Code's own shell/.test(l.text)), 14_000);
    await new Promise((r) => setTimeout(r, 2500));
    assert.deepEqual([t.entries("Pip").filter((e) => e.lost).length, t.entries("Pip").filter((e) => e.got?.includes("publish")).length, t.a.live(id).waiting.length, t.a.live(id).stuck], [2, 0, 0, false]);
});
