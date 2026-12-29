// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an assistant is started with: its account, its options, its environment.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { split } from "../src/core/words.ts";
import { agora, folder, signIn, until } from "./help.ts";

suite("started", { concurrency: 4 }, () => {

test("options are read as in a terminal, and a path keeps its backslashes", () => {
    assert.deepEqual(split(` --effort high  --mcp-config "C:\\My files\\a.json" --add-dir='D:\\b c' -x "" `), ["--effort", "high", "--mcp-config", "C:\\My files\\a.json", "--add-dir=D:\\b c", "-x", ""]);
    assert.deepEqual(split(""), []);
});

test("it gets its options and its environment, and what's empty is there and empty", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo", options: '--effort high --note "two words"', env: { TRY_ONE: "a=b c", TRY_NOTHING: "" } });
    t.a.wake(boo);
    await t.idle(boo);
    const { args, env } = t.entries("Boo").find((e) => e.args)!;
    assert.deepEqual(args!.slice(-4), ["--effort", "high", "--note", "two words"]);
    assert.deepEqual(env, { TRY_ONE: "a=b c", TRY_NOTHING: "" });
    // what would cut it off from Agorable, and what's on its card already
    assert.throws(() => t.a.change(boo, { options: "--settings mine.json" }), /Agorable uses --settings itself/);
    assert.throws(() => t.a.change(boo, { options: "--dangerously-skip-permissions" }), /on its card already/);
    assert.throws(() => t.a.change(boo, { env: { "A B": "1" } }), /can't be the name/);
    assert.equal(t.a.get(boo).options, '--effort high --note "two words"');
    // none of it is in a file that it may write in
    const own = fs.readFileSync(path.join(t.a.home.folderOf(boo), "assistant.json"), "utf8");
    for (const word of ["options", "env", "account", "first", "permissions"]) assert.ok(!own.includes(`"${word}"`), word);
});

test("several accounts: signing in, running on one, and one that goes away", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), obol = t.a.hatch({ name: "Obol" }), work = t.a.addAccount({ harness: "claude", name: "Work" });
    await until(() => t.a.snapshot().signed[work] === null && t.a.snapshot().signed.claude);
    t.a.change(boo, { account: work });
    t.a.write(boo, "!say Here.");
    assert.equal(t.a.live(boo).status, "asleep");
    assert.match(t.lines(boo).at(-1)!.text, /nobody's signed in to “Work”/);
    // (unless something in its environment does that)
    const pip = t.a.hatch({ name: "Pip", account: work, env: { ANTHROPIC_API_KEY: "x" } });
    t.a.wake(pip);
    await t.idle(pip);
    // the user does that in a terminal of their own, and is told what to type there
    const how = t.a.howToSignIn(work), at = t.a.home.accountOf(work);
    assert.equal(how, process.platform === "win32" ? `$env:CLAUDE_CONFIG_DIR = '${at}'; claude` : `CLAUDE_CONFIG_DIR='${at}' claude`);
    assert.match(t.a.howToSignIn("claude"), /^claude( auth login)?$/);
    assert.throws(() => t.a.howToSignIn("nobody"), /no such account/);
    signIn(at);
    await t.a.whoIs();
    assert.equal(t.a.snapshot().signed[work], "work@example.com, Max");
    t.a.write(boo, "!say Here.");
    t.a.write(obol, "!say Here.");
    await Promise.all([t.idle(boo), t.idle(obol)]);
    assert.equal(t.entries("Boo").find((e) => e.args)!.account, t.a.home.accountOf(work));
    assert.notEqual(t.entries("Obol").find((e) => e.args)!.account, t.a.home.accountOf(work));
    await t.a.removeAccount(work);
    assert.equal(t.a.get(boo).account, null);
    assert.ok(!fs.existsSync(t.a.home.accountOf(work)));
    // one that was there before Agorable stays where it is
    const mine = path.join(t.home, "mine"), old = t.a.addAccount({ harness: "claude", name: "Old", folder: mine });
    await t.a.removeAccount(old);
    assert.ok(fs.existsSync(mine));
});

test("one that had a folder before keeps its instructions and its own way to remember", async () => {
    await using t = await agora();
    const before = folder(), dir = path.join(before, "old-friend");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "CLAUDE.md"), "You keep the bees.");
    assert.deepEqual(t.a.movesIn(dir), { folder: dir, name: "Old friend", says: ["CLAUDE.md"], there: [] });
    const bee = t.a.hatch({ name: "Old friend", folder: dir, ownMemory: true }), boo = t.a.hatch({ name: "Boo" });
    for (const id of [bee, boo]) { t.a.wake(id); await t.idle(id); }
    const settings = (id: string) => JSON.parse(fs.readFileSync(path.join(t.home, "run", id, "settings.json"), "utf8"));
    assert.deepEqual([settings(bee).autoMemoryEnabled, settings(boo).autoMemoryEnabled], [undefined, false]);
    const start = t.entries("Old friend").find((e) => e.args)!;
    assert.equal(start.cwd, dir);
    assert.match(start.instructions!, /You have a way of your own/);
    assert.ok(!start.instructions!.includes(t.a.home.memoryOf(bee)) && t.entries("Boo").find((e) => e.args)!.instructions!.includes(t.a.home.memoryOf(boo)));
    assert.deepEqual([fs.readdirSync(dir), t.a.movesIn(dir).there], [["CLAUDE.md"], ["Old friend"]]);
    await t.a.letGo(bee);
    assert.ok(fs.existsSync(path.join(dir, "CLAUDE.md")), "what it was before stays where it is");
    fs.rmSync(before, { recursive: true, force: true });
});

});
