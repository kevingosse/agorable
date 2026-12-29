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

test("a message that the program took and lost is sent again by itself, once", async () => {
    Object.assign(pace, { look: 1000, lost: 1200 });
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" });
    t.a.write(id, "!say one\n!deaf");
    await until(() => t.lines(id).some((l) => l.text === "one"));
    await t.idle(id);
    t.a.write(id, "!say two");
    await until(() => t.lines(id).some((l) => l.text === "two"), 14_000);
    await new Promise((r) => setTimeout(r, 2500));
    assert.equal(t.entries("Pip").filter((e) => e.lost).length, 1);
    assert.equal(t.entries("Pip").filter((e) => e.got?.includes("!say two")).length, 1);
    assert.equal(t.a.live(id).stuck, false);
});

});
