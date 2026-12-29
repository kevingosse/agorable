// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An assistant from waking up to going to sleep, with a stand-in for Claude Code in a real terminal.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { agora, folder, until } from "./help.ts";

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
});

test("a permission is asked in the window, and answered from there", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!run rm -rf build");
    const ask = await until(() => t.a.live(boo).ask);
    assert.deepEqual([ask.what, ask.detail, ask.always], ["Run a command", "rm -rf build", true]);
    // (what's written meanwhile waits: its Enter would say yes)
    t.a.write(boo, "wait, not that");
    await new Promise((r) => setTimeout(r, 700));
    assert.ok(!t.entries().some((e) => e.ran || e.typedInDialog), "nothing was typed over the question");
    t.a.answer(boo, ask.id, "no");
    await until(() => t.entries().some((e) => e.got === "wait, not that"));
    const ran = t.entries().find((e) => e.ran)!;
    assert.deepEqual([ran.by, ran.behavior], ["hook", "deny"]);
    t.a.write(boo, "!run npm test");
    const other = await until(() => t.a.live(boo).ask);
    t.a.answer(boo, other.id, "always");
    const yes = await until(() => t.entries().find((e) => e.ran === "npm test"));
    assert.equal(yes.behavior, "allow");
    assert.equal(JSON.stringify(yes.updatedPermissions).includes("npm test"), true);
    assert.deepEqual(t.lines(boo).filter((l) => l.asked).map((l) => l.asked!.answer), ["no", "always"]);
});

test("a permission can also be answered in the terminal", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!run ls");
    await until(() => t.a.live(boo).ask);
    await new Promise((r) => setTimeout(r, 500));
    t.a.input(boo, "\r");
    assert.equal((await until(() => t.entries().find((e) => e.ran))).by, "keys");
    await until(() => !t.a.live(boo).ask);
    await t.idle(boo);
});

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

test("a folder of the user's isn't trusted for them", async () => {
    await using t = await agora({ trust: "asks" });
    const mine = folder(), boo = t.a.hatch({ name: "Boo", folder: mine });
    t.a.wake(boo);
    const ask = await until(() => t.a.live(boo).ask);
    assert.deepEqual([ask.kind, ask.detail], ["trust", mine]);
    t.a.answer(boo, ask.id, "no");
    await until(() => t.a.live(boo).status === "asleep");
    assert.ok(!t.entries().some((e) => e.trust), "nothing was answered in its name");
    t.a.wake(boo);
    t.a.answer(boo, (await until(() => t.a.live(boo).ask)).id, "yes");
    await t.idle(boo);
    assert.equal(fs.realpathSync(t.entries().find((e) => e.cwd)!.cwd!), fs.realpathSync(mine));
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    fs.rmSync(mine, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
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

test("how much it asks: its card first, then the settings, and auto when nobody chose", async () => {
    await using t = await agora();
    const mode = async (id: string, name: string): Promise<string> => { t.a.wake(id); await t.idle(id); const args = t.entries(name).findLast((e) => e.args)!.args!; return args[args.indexOf("--permission-mode") + 1]!; };
    const [a, b, c] = ["Pip", "Boo", "Moss"].map((name) => t.a.hatch({ name })) as [string, string, string];
    assert.equal(await mode(a, "Pip"), "auto");
    t.a.set({ permissions: "ask" });
    assert.equal(await mode(b, "Boo"), "default");
    t.a.change(c, { permissions: "edits" });
    assert.equal(await mode(c, "Moss"), "acceptEdits");
    // it's told what runs now, whatever was chosen since
    t.a.change(c, { permissions: "auto" });
    assert.equal(t.a.live(c).permissions, "edits");
});

test("never asking: the program wants to hear it from the user, and gets no yes by itself", async () => {
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip", permissions: "never" });
    t.a.write(id, "!say Hello");
    const q = await until(() => t.a.live(id).ask);
    assert.equal(q.kind, "unchecked");
    assert.equal(t.entries("Pip").some((e) => e.unchecked), false);
    t.a.answer(id, q.id, "yes");
    await until(() => t.lines(id).some((l) => l.text === "Hello"));
    assert.equal(t.entries("Pip").find((e) => e.unchecked)!.unchecked, "Yes, I accept");
});

test("no to its folder: it goes to sleep, says what wasn't read, and doesn't ask again", async () => {
    await using t = await agora({ trust: "asks" });
    const id = t.a.hatch({ name: "Pip", folder: t.home });
    t.a.write(id, "!say Hello");
    const q = await until(() => t.a.live(id).ask);
    t.a.answer(id, q.id, "no");
    await until(() => t.a.live(id).status === "asleep");
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(t.a.live(id).status, "asleep");
    assert.deepEqual(t.lines(id).filter((l) => l.turn).map((l) => l.text), ["Woke up", "Went to sleep, and hasn't read your last message"]);
});

test("what auto mode blocks is said, and it goes on", async () => {
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" });
    t.a.write(id, "!block git push --force\n!say Not done");
    await until(() => t.lines(id).some((l) => l.text === "Not done"));
    assert.deepEqual(t.lines(id).find((l) => l.asked), { ...t.lines(id).find((l) => l.asked), text: "[Something Risky]", asked: { what: "Run a command", detail: "git push --force", answer: "blocked" } });
    assert.deepEqual(t.lines(id).find((l) => l.text === "Not done")!.did ?? [], [], "it didn't do that");
    await t.idle(id);
});

test("a question that would answer itself waits for the user", async () => {
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" });
    t.a.write(id, "!hurry rm -rf everything");
    const q = await until(() => t.a.live(id).ask);
    await new Promise((r) => setTimeout(r, 6000));
    assert.equal(t.a.live(id).ask?.id, q.id);
    t.a.answer(id, q.id, "no");
    await t.idle(id);
    assert.deepEqual(t.entries("Pip").filter((e) => e.ran).map((e) => [e.by, e.behavior]), [["hook", "deny"]]);
});

test("a file: what would change in it comes with the question", async () => {
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" });
    t.a.write(id, "!write list.txt milk and eggs");
    const q = await until(() => t.a.live(id).ask);
    assert.deepEqual([q.what, q.detail, q.change], ["Write a file", "list.txt", { before: "", after: "milk and eggs" }]);
});

test("a message that the program took and lost is sent again by itself, once", async () => {
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" });
    t.a.write(id, "!say one\n!deaf");
    await until(() => t.lines(id).some((l) => l.text === "one"));
    await t.idle(id);
    t.a.write(id, "!say two");
    await until(() => t.lines(id).some((l) => l.text === "two"), 14_000);
    await new Promise((r) => setTimeout(r, 6000));
    assert.equal(t.entries("Pip").filter((e) => e.lost).length, 1);
    assert.equal(t.entries("Pip").filter((e) => e.got?.includes("!say two")).length, 1);
    assert.equal(t.a.live(id).stuck, false);
});
