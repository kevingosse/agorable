// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an assistant is started with: its options, its environment, its config folder; and what happens when the program isn't ready for it.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { piped } from "../src/core/running.ts";
import { Terminals } from "../src/core/terminals.ts";
import { split } from "../src/shared/mcp.ts";
import { chatKey } from "../src/shared/types.ts";
import { agora, folder, port, remove, until } from "./help.ts";

suite("started", { concurrency: 4 }, () => {

test("options are read as in a terminal, and a path keeps its backslashes", () => {
    assert.deepEqual(split(` --effort high  --mcp-config "C:\\My files\\a.json" --add-dir='D:\\b c' -x "" `), ["--effort", "high", "--mcp-config", "C:\\My files\\a.json", "--add-dir=D:\\b c", "-x", ""]);
    assert.deepEqual(split(""), []);
});

test("whatever its folder is called and whatever it's told, that's what it gets: over pipes, in a terminal, and from a .cmd", { skip: process.platform !== "win32" }, async () => {
    const home = folder(), dir = path.join(home, "R&D (100%) First Last"), js = path.join(dir, "node_modules", "thing", "bin.js"), t = new Terminals(() => port());
    fs.mkdirSync(path.dirname(js), { recursive: true });
    fs.writeFileSync(js, 'require("fs").writeFileSync(process.env.TOLD, JSON.stringify([...process.argv.slice(2), !!process.stdin.isTTY, process.execArgv]));');
    // (as npm writes it, and as anybody could)
    fs.writeFileSync(path.join(dir, "npms.cmd"), `@ECHO off\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%" --no-warnings "%dp0%\\node_modules\\thing\\bin.js" %*\r\n`);
    fs.writeFileSync(path.join(dir, "other.cmd"), '@node "%~dp0\\node_modules\\thing\\bin.js" %*\r\n');
    const all = ["--one", "", "100%", "a^b", "a&b", "%PATH%x", "a b & c", 'quote " in it', '5" & 6"', 'x" & echo no & "', "bang!", "back\\", "with space\\", '{"a":"b c"}', "(x)", "<y>|z", "é ü 日本", "a=b,c;d", "\\\\server\\share dir\\", 'tail\\"x'];
    try {
        for (const [name, first] of [["npms", ["--no-warnings"]], ["other", []]] as const) for (const tty of [false, true]) {
            const told = path.join(home, `${name}-${tty}.json`), launch = { file: path.join(dir, `${name}.cmd`), args: all, cwd: dir, env: { ...process.env, TOLD: told } as Record<string, string> };
            if (tty) t.start(name, launch, { data: () => {}, title: () => {}, exit: () => {} }); else piped(launch).stdin.end();
            await until(() => fs.existsSync(told) && fs.readFileSync(told, "utf8"));
            assert.deepEqual(JSON.parse(fs.readFileSync(told, "utf8")), [...all, tty, first], `${name}, ${tty ? "in a terminal" : "over pipes"}`);
        }
    } finally { await t.close(); await remove(home); }
});

test("wherever Agorable was started from it can start one, and never with what somebody put in a folder under a name of Windows'", { skip: process.platform !== "win32" }, async () => {
    const home = folder(), dir = path.join(home, "from somebody"), system = path.join(process.env.SystemRoot!, "System32"), file = path.join(home, "other.cmd"), before = process.cwd(), said = process.env.NoDefaultCurrentDirectoryInExePath;
    const launch = (told: string) => ({ file, args: [path.join(home, told)], cwd: dir, env: { ...process.env } as Record<string, string> }), ran = (told: string) => until(() => fs.existsSync(path.join(home, told)));
    fs.mkdirSync(dir);
    fs.writeFileSync(file, `@"${process.execPath}" -e "require('fs').writeFileSync(process.argv[1], '')" %*\r\n`);
    fs.copyFileSync(path.join(system, "hostname.exe"), path.join(dir, "cmd.exe"));
    let t: Terminals | undefined;
    try {
        // (Claude Code sets that for all that it starts, and then Windows doesn't look there. Nobody else does)
        delete process.env.NoDefaultCurrentDirectoryInExePath;
        try { piped(launch("over pipes")).stdin.end(); } finally { if (said) process.env.NoDefaultCurrentDirectoryInExePath = said; }
        await ran("over pipes");
        // (that's where one is that has started with the computer)
        process.chdir(system);
        try { t = new Terminals(() => port()); t.start("other", launch("in a terminal"), { data: () => {}, title: () => {}, exit: () => {} }); } finally { process.chdir(before); }
        await ran("in a terminal");
    } finally { await t?.close(); await remove(home); }
});

test("it gets its options and its environment, and what's empty is there and empty", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo", options: '--betas cake --note "two words"', env: { TRY_ONE: "a=b c", TRY_NOTHING: "" } });
    t.a.wake(boo);
    await t.idle(boo);
    const { args, env } = t.entries("Boo").find((e) => e.args)!;
    assert.deepEqual(args!.slice(-4), ["--betas", "cake", "--note", "two words"]);
    assert.deepEqual(env, { TRY_ONE: "a=b c", TRY_NOTHING: "" });
    // what would cut it off from Agorable, and what's on its card already
    assert.throws(() => t.a.change(boo, { options: "--settings mine.json" }), /Agorable uses --settings itself/);
    for (const options of ["--dangerously-skip-permissions", "--model opus", "--effort=high"]) assert.throws(() => t.a.change(boo, { options }), /on its card already/);
    assert.throws(() => t.a.change(boo, { env: { "A B": "1" } }), /can't be the name/);
    assert.equal(t.a.get(boo).options, '--betas cake --note "two words"');
    // none of it is in a file that it may write in
    const own = fs.readFileSync(path.join(t.a.home.folderOf(boo), "assistant.json"), "utf8");
    for (const word of ["options", "env", "first", "permissions"]) assert.ok(!own.includes(`"${word}"`), word);
});

/** Which config folder each start was with, and whether it went on with something. */
const configs = (t: Awaited<ReturnType<typeof agora>>, who: string): unknown[] => t.entries(who).flatMap((e) => (e.args ? [[e.config, e.args.includes("--resume")]] : []));

test("a program can have its settings and its sign-in in another folder, and that counts for all that runs on it", async () => {
    await using t = await agora();
    const work = path.join(t.home, "work"), other = path.join(t.home, "other"), boo = t.a.hatch({ name: "Boo" }), obol = t.a.hatch({ name: "Obol", env: { CLAUDE_CONFIG_DIR: other } }), chat = chatKey(t.a.begins("One"));
    t.a.write(boo, "!say Here.");
    await Promise.all([boo, chat].map(t.idle));
    t.a.set({ configs: { claude: work } });
    t.a.write(obol, "!say Here.");
    await t.idle(obol);
    assert.deepEqual(configs(t, "Obol"), [[other, false]], "one can still have another one in its environment");
    const next = chatKey(t.a.begins("Two"));
    await until(() => /The config folder .*work is gone/.test(t.lines(next).at(-1)?.text ?? ""));
    await assert.rejects(t.a.think("Hello", { harness: "claude", model: "default", cwd: t.home }), /is gone/);
    fs.mkdirSync(work);
    await t.a.think("Hello", { harness: "claude", model: "default", cwd: t.home });
    assert.equal(t.entries("task").at(-1)!.config, work);
    t.a.write(next, "Three");
    await until(() => t.lines(next).some((l) => l.from === "it"));
    assert.deepEqual(configs(t, "chat"), [[null, false], [work, false]]);
    // whoever's awake goes on where that conversation is, and is in the new one from the next time it wakes up
    t.a.change(boo, { model: "haiku" });
    await until(() => configs(t, "Boo").length === 2);
    await t.idle(boo);
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    t.a.wake(boo);
    await t.idle(boo);
    assert.deepEqual(configs(t, "Boo"), [[null, false], [null, true], [work, false]]);
});

test("a restart goes on in the config folder where the conversation is, as long as that's there", async () => {
    const t = await agora(), [one, two] = ["one", "two"].map((d) => path.join(t.home, d)) as [string, string], boo = t.a.hatch({ name: "Boo" });
    for (const d of [one, two]) fs.mkdirSync(d);
    t.a.set({ configs: { claude: one } });
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    t.a.set({ configs: { claude: two } });
    const u = await t.again();
    await u.idle(boo);
    assert.deepEqual(configs(u, "Boo"), [[one, false], [one, true]]);
    await u.a.close();
    fs.rmSync(one, { recursive: true });
    await using v = await agora({ home: t.home });
    await v.idle(boo);
    assert.deepEqual(configs(v, "Boo").slice(2), [[two, true]]);
});

test("what was on each card until 0.3 is for all now, and somebody who had another one keeps it", async () => {
    const t = await agora(), [work, other] = ["work", "other"].map((d) => path.join(t.home, d)) as [string, string], all = ["Boo", "Pip", "Moss", "Obol"].map((name) => t.a.hatch({ name })), [boo, , moss, obol] = all as [string, string, string, string];
    for (const d of [work, other]) fs.mkdirSync(d);
    await t.a.close();
    const file = path.join(t.home, "allowed.json"), was = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, object>, had = [other, work, work, null];
    // (the first one of them isn't what most had)
    fs.writeFileSync(file, JSON.stringify(Object.fromEntries([moss, boo, all[1]!, obol].map((id, i) => [id, { ...was[id], config: had[i] }]))));
    const u = await agora({ home: t.home }), is = (x: typeof u): unknown[] => [x.a.settings.configs, ...all.map((id) => x.a.get(id).env)], now = [{ claude: work }, {}, {}, { CLAUDE_CONFIG_DIR: other }, {}];
    assert.deepEqual(is(u), now);
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /"config": "/);
    for (const id of [boo, moss, obol]) u.a.write(id, "!say Here.");
    await Promise.all([boo, moss, obol].map(u.idle));
    assert.deepEqual(["Boo", "Moss", "Obol"].map((who) => configs(u, who)), [[[work, false]], [[other, false]], [[work, false]]]);
    // and that's only done once
    u.a.set({ configs: {} });
    await u.a.close();
    await using v = await agora({ home: t.home });
    assert.deepEqual(is(v), [{}, ...now.slice(1)]);
});

test("asked for while it's just being turned down for that, signing in isn't forgotten", async () => {
    await using t = await agora({ env: { PRETEND_SIGNED: "out" } });
    const boo = t.a.hatch({ name: "Boo" }), busy = (): boolean => ["thinking", "working"].includes(t.a.live(boo).status);
    t.a.write(boo, "!say Hi.");
    // (that's only for a moment)
    for (const end = Date.now() + 20_000; !busy() && Date.now() < end;) await new Promise(setImmediate);
    assert.ok(busy());
    t.a.signIn(boo);
    await until(() => t.a.live(boo).needs === "terminal");
});

test("a program that was never set up is shown to the user, until it has started", async () => {
    await using t = await agora({ env: { PRETEND_SIGNED: "fresh" } });
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await until(() => t.a.live(boo).needs === "terminal");
    assert.deepEqual([t.a.live(boo).status, t.a.live(boo).ask, t.a.live(boo).stuck], ["asking", null, false]);
    const enter = async (typed = ""): Promise<void> => { t.a.input(boo, `${typed}\r`); await new Promise((r) => setTimeout(r, 700)); };
    await enter();
    await enter();
    assert.equal(t.a.live(boo).needs, "terminal", "it stays there from one screen to the next");
    await enter("1234");
    await enter();
    await t.idle(boo);
    assert.equal(t.a.live(boo).needs, null);
    assert.ok(t.lines(boo).some((l) => l.from === boo && l.text === "Here."));
    assert.ok(!t.entries("Boo").some((e) => e.typedInDialog), "nothing was typed over what the user does");
});

test("when nobody's signed in, the user does it in its terminal, and it answers then", async () => {
    await using t = await agora({ env: { PRETEND_SIGNED: "out" } });
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await until(() => t.a.live(boo).status === "failed");
    assert.equal(t.a.live(boo).needs, "sign-in");
    assert.match(t.lines(boo).at(-1)!.text, /Not signed in to Claude Code/);
    const enter = async (typed = ""): Promise<void> => { t.a.input(boo, `${typed}\r`); await new Promise((r) => setTimeout(r, 700)); };
    // it changes its mind: it's still not signed in, and nothing is sent again for nothing
    t.a.signIn(boo);
    await until(() => t.a.live(boo).needs === "terminal");
    await enter();
    await enter("nothing");
    await until(() => t.a.live(boo).needs === "sign-in");
    assert.equal(t.entries("Boo").filter((e) => e.got).length, 1);
    t.a.signIn(boo);
    await until(() => t.a.live(boo).needs === "terminal");
    await enter();
    await enter("1234");
    await enter();
    await until(() => t.lines(boo).some((l) => l.from === boo && l.text === "Here."));
    await t.idle(boo);
    assert.deepEqual([t.a.live(boo).needs, t.lines(boo).filter((l) => l.from === "you").length], [null, 1]);
});

test("what it was woken up for is done once somebody has signed in", async () => {
    await using t = await agora({ env: { PRETEND_SIGNED: "out" } });
    const boo = t.a.hatch({ name: "Boo", first: "!say Good morning." });
    t.a.wake(boo);
    await until(() => t.a.live(boo).needs === "sign-in" && t.a.live(boo).status === "failed");
    t.a.signIn(boo);
    await until(() => t.a.live(boo).needs === "terminal");
    for (const typed of ["", "1234", ""]) { t.a.input(boo, `${typed}\r`); await new Promise((r) => setTimeout(r, 700)); }
    await until(() => t.lines(boo).some((l) => l.from === boo && l.text === "Good morning."));
});

test("one that had a folder before keeps its instructions and its own way to remember", async () => {
    await using t = await agora();
    const before = folder(), dir = path.join(before, "old-friend");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "CLAUDE.md"), "You keep the bees.");
    assert.deepEqual(t.a.movesIn(dir), { folder: dir, name: "Old friend", says: ["CLAUDE.md"], harness: "claude", known: null, there: [] });
    t.a.home.trust(dir);
    const bee = t.a.hatch({ name: "Old friend", folder: dir, ownMemory: true }), boo = t.a.hatch({ name: "Boo" });
    for (const id of [bee, boo]) { t.a.wake(id); await t.idle(id); }
    const settings = (id: string) => JSON.parse(fs.readFileSync(path.join(t.home, "run", id, "settings.json"), "utf8"));
    assert.deepEqual([settings(bee).autoMemoryEnabled, settings(boo).autoMemoryEnabled], [undefined, false]);
    assert.ok(path.isAbsolute(settings(bee).hooks.SessionStart[0].hooks[0].command), "it's run in that folder, and mustn't be looked for there");
    const start = t.entries("Old friend").find((e) => e.args)!;
    assert.equal(start.cwd, dir);
    assert.match(start.instructions!, /You have a way of your own/);
    // (what the user calls its folder is the one it works in, and not the one it has in Agorable)
    assert.ok(start.instructions!.includes(`You work in ${dir}, a folder of the user's`));
    assert.doesNotMatch(t.entries("Boo").find((e) => e.args)!.instructions!, /You work in/);
    assert.ok(!start.instructions!.includes(t.a.home.memoryOf(bee)) && t.entries("Boo").find((e) => e.args)!.instructions!.includes(t.a.home.memoryOf(boo)));
    assert.deepEqual([fs.readdirSync(dir), t.a.movesIn(dir).there], [["CLAUDE.md"], ["Old friend"]]);
    await t.a.letGo(bee);
    assert.ok(fs.existsSync(path.join(dir, "CLAUDE.md")), "what it was before stays where it is");
    fs.rmSync(before, { recursive: true, force: true });
});

});
