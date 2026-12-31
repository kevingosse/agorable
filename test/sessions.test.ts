// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An assistant from waking up to going to sleep, with a stand-in for Claude Code in a real terminal.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { agora, until } from "./help.ts";

suite("sessions", { concurrency: 4 }, () => {

test("writing to somebody asleep wakes it up, and it answers", async () => {
    await using t = await agora({ trust: "asks" });
    const boo = t.a.hatch({ name: "Boo", job: "Keeps the others going", role: "You're the manager." });
    assert.equal(t.a.live(boo).status, "asleep");
    t.a.write(boo, "hello\n!say Hi there.");
    assert.equal(t.a.live(boo).status, "starting");
    const said = await until(() => t.lines(boo).find((l) => l.from === boo));
    assert.equal(said.text, "Hi there.");
    assert.equal(said.quiet, undefined);
    assert.equal(t.entries("Boo").find((e) => e.trust)?.trust, "Yes, I trust this folder", "its own folder is trusted without asking");
    const start = t.entries("Boo").find((e) => e.args)!;
    assert.equal(start.cwd, t.a.home.folderOf(boo));
    assert.match(start.instructions!, /You are Boo[\s\S]*You're the manager\./);
    await t.idle(boo);
    assert.deepEqual(t.lines(boo).map((l) => l.turn ?? l.from), ["up", "you", boo]);
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    assert.ok(!fs.existsSync(path.join(t.home, "run", boo)), "nothing is left of its session");
});

test("what it only writes in its terminal isn't lost, when the user is owed an answer", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!last It's all done.");
    const said = await until(() => t.lines(boo).find((l) => l.from === boo));
    assert.equal(said.quiet, true);
    t.a.write(boo, "!say Out loud.\n!last That was it.");
    await until(() => t.lines(boo).some((l) => l.text === "Out loud."));
    await t.idle(boo);
    assert.ok(!t.lines(boo).some((l) => l.text === "That was it."), "it has said something: the rest stays there");
    t.a.write(boo, "!busy 20\n!text There's nothing in there.");
    const there = await until(() => t.lines(boo).find((l) => l.text === "There's nothing in there."));
    assert.deepEqual([there.quiet, there.did], [true, ["Wait a little"]], "with what it did for that");
});

test("what it has done so far in its turn is told while that goes on, and each thing in full", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), long = `echo ${"cake ".repeat(40).trim()}`, live = () => t.a.live(boo);
    t.a.write(boo, `!sh echo one\n!sh ${long}\n!busy 400\n!say Half of it.\n!busy 400`);
    await until(() => live().line === "Wait a little" && live().did.length);
    assert.deepEqual(live().did, ["Running `echo one`", `Running \`${long}\``]);
    await until(() => t.lines(boo).some((l) => l.text === "Half of it."));
    assert.deepEqual(live().did, [], "that goes with what it says");
    assert.deepEqual(t.lines(boo).at(-1)!.did, ["Running `echo one`", `Running \`${long}\``, "Wait a little"]);
    await t.idle(boo);
    assert.deepEqual(live().did, []);
});

test("when its plan's limit is reached, it says so", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!fail rate_limit");
    await until(() => t.a.live(boo).status === "failed");
    assert.match(t.lines(boo).at(-1)!.text, /limit is reached/);
    t.a.write(boo, "!say Back.");
    await until(() => t.lines(boo).some((l) => l.text === "Back."));
});

test("its terminal can be looked at, and stopping it keeps it awake", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "first words\n!busy 20000");
    await until(() => t.a.live(boo).status === "working");
    let screen = "", wholes = 0;
    t.a.watch(boo, (d, whole) => { screen += d; if (whole) wholes++; });
    await until(() => /first words/.test(screen));
    assert.equal(wholes, 1);
    t.a.interrupt(boo);
    await until(() => t.a.live(boo).status === "idle");
    t.a.write(boo, "second words");
    await until(() => /second words/.test(screen));
});

});
