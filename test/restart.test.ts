// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What happens to those who are awake when Agorable is closed and opened again, and what a program asks by itself.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { agora, until } from "./help.ts";

const resumed = (args: string[]): string | undefined => args[args.indexOf("--resume") + 1 || args.length];

suite("restart", { concurrency: 4 }, () => {

test("who was awake goes on with the same session, and who begins again only does so if it's always there", async () => {
    const t = await agora(), ids = { goes: "", again: "", always: "", asleep: "" };
    ids.goes = t.a.hatch({ name: "Goes" });
    ids.again = t.a.hatch({ name: "Again", resumes: false });
    ids.always = t.a.hatch({ name: "Always", resumes: false, always: true, first: "!say Good morning." });
    ids.asleep = t.a.hatch({ name: "Asleep" });
    for (const id of [ids.goes, ids.again, ids.always]) t.a.write(id, "!say Here.");
    await Promise.all([ids.goes, ids.again, ids.always].map(t.idle));
    await using u = await t.again();
    await u.idle(ids.goes);
    const starts = u.entries("Goes").filter((e) => e.args);
    assert.equal(starts.length, 2);
    assert.equal(resumed(starts[0]!.args!), undefined);
    assert.match(resumed(starts[1]!.args!)!, /^[0-9a-f-]{36}$/);
    assert.equal(u.lines(ids.goes).at(-1)!.text, "Woke up");
    assert.deepEqual([u.a.live(ids.again).status, u.a.live(ids.asleep).status], ["asleep", "asleep"]);
    // the one that's always there has something to do right away, and it's new
    await until(() => u.lines(ids.always).some((l) => l.text === "Good morning."));
    assert.equal(resumed(u.entries("Always").filter((e) => e.args)[1]!.args!), undefined);
    assert.ok(!u.lines(ids.always).some((l) => l.from === "you" && /Good morning/.test(l.text)), "nobody wrote that");
    // stopped by the user: it isn't awake the next time
    u.a.stop(ids.goes);
    await until(() => u.a.live(ids.goes).status === "asleep");
    await using v = await u.again();
    assert.equal(v.a.live(ids.goes).status, "asleep");
});

test("in the middle of something: it's told, and what it hadn't read isn't lost", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), obol = t.a.hatch({ name: "Obol" });
    t.a.write(boo, "!busy 60000");
    t.a.write(obol, "!busy 60000");
    await until(() => [boo, obol].every((id) => t.a.live(id).status === "working"));
    t.a.write(obol, "!say Got it.");
    assert.deepEqual(t.a.busy().sort(), ["Boo", "Obol"]);
    await using u = await t.again();
    await until(() => u.entries("Boo").some((e) => e.got?.includes("Agorable was restarted")));
    await until(() => u.lines(obol).some((l) => l.text === "Got it."));
    assert.equal(u.entries("Obol").filter((e) => e.got?.includes("Got it.")).length, 1);
    assert.ok(!u.entries("Obol").some((e) => e.got?.includes("Agorable was restarted")), "what the user wrote is enough");
});

test("a session that isn't there any more: it begins again", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    fs.rmSync(path.join(t.home, "journal.jsonl.sessions"));
    await using u = await t.again();
    await u.idle(boo);
    const starts = u.entries("Boo").filter((e) => e.args);
    assert.equal(resumed(starts.at(-1)!.args!), undefined);
    u.a.write(boo, "!say Still here.");
    await until(() => u.lines(boo).some((l) => l.text === "Still here."));
});

test("a power cut: who was awake is known all the same", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    const up = JSON.parse(fs.readFileSync(path.join(t.home, "awake.json"), "utf8"));
    assert.match(up[boo].talk, /^[0-9a-f-]{36}$/);
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.home, "awake.json"), "utf8")), {});
});

test("what the program asks before it starts is the user's to answer, in its terminal", async () => {
    await using t = await agora({ env: { PRETEND_QUESTION: "1" } });
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await until(() => t.a.live(boo).needs === "terminal");
    assert.deepEqual([t.a.live(boo).status, t.a.live(boo).ask], ["asking", null]);
    await new Promise((r) => setTimeout(r, 800));
    assert.ok(!t.entries("Boo").some((e) => e.chose), "nobody answers in the user's place");
    for (const key of ["\x1b[B", "\r"]) t.a.input(boo, key);
    await until(() => t.lines(boo).some((l) => l.text === "Here."));
    assert.equal(t.entries("Boo").find((e) => e.chose)!.chose, "2. Start a new conversation");
    await until(() => !t.a.live(boo).needs);
});

test("one that opens later too, and nothing is typed into it", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!menu Red,Green,Blue");
    // (idle with nothing on its way: it's idle for a moment before it gets that, too)
    await t.idle(boo);
    await new Promise((r) => setTimeout(r, 300));
    t.a.write(boo, "!say After.");
    await until(() => t.a.live(boo).needs === "terminal");
    assert.equal(t.a.live(boo).ask, null);
    // (one that has just come up may not listen yet)
    await new Promise((r) => setTimeout(r, 400));
    for (const key of ["\x1b[B", "\x1b[B", "\r"]) t.a.input(boo, key);
    await until(() => t.lines(boo).some((l) => l.text === "After."));
    assert.equal(t.entries("Boo").find((e) => e.chose)!.chose, "3. Blue");
    assert.ok(!t.entries("Boo").some((e) => e.typedInDialog));
});

});
