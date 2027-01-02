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
import { agora, folder, learnedAt, learns, port, remove, settingsOf, until } from "./help.ts";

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

test("each program has its settings and its sign-in in a folder of Agorable's, for all that runs on it", async () => {
    await using t = await agora();
    const its = settingsOf(t.home), other = path.join(t.home, "other"), boo = t.a.hatch({ name: "Boo" }), obol = t.a.hatch({ name: "Obol", env: { CLAUDE_CONFIG_DIR: other } }), chat = chatKey(t.a.begins("One"));
    for (const id of [boo, obol]) t.a.write(id, "!say Here.");
    await Promise.all([boo, obol, chat].map(t.idle));
    await t.a.think("Hello", { harness: "claude", model: "default", cwd: t.home });
    assert.deepEqual([configs(t, "Boo"), configs(t, "chat"), t.entries("task").at(-1)!.config], [[[its, false]], [[its, false]], its]);
    assert.deepEqual(configs(t, "Obol"), [[other, false]], "one can still have another one in its environment");
});

/** Changes what's kept in one of those files. */
const edit = (home: string, file: string, does: (is: Record<string, any>) => object): void => { const f = path.join(home, file); fs.writeFileSync(f, JSON.stringify(does(JSON.parse(fs.readFileSync(f, "utf8")) as Record<string, any>))); };
/** As 0.13 has left it: Claude Code had its settings in that folder, or where it always has them, and was set up for that model there. */
function as13(home: string, config: string | null, usual: { model: string; effort: string | null }): void {
    edit(home, "agorable.json", ({ looksIn: _, ...is }) => ({ ...is, configs: config ? { claude: config } : {} }));
    edit(home, "models.json", (all) => ({ ...all, claude: { ...all.claude, usual } }));
    edit(home, "awake.json", (all) => Object.fromEntries(Object.entries(all).map(([id, up]) => [id, { ...up, config }])));
    for (const id of fs.existsSync(path.join(home, "chats")) ? fs.readdirSync(path.join(home, "chats")) : []) edit(home, `chats/${id}/chat.json`, ({ config: _, ...is }) => is);
}

const answers = (t: Awaited<ReturnType<typeof agora>>, chat: string): number => t.lines(chat).filter((l) => l.from === "it").length;
test("whoever was there before programs had those goes on where they were, on the model that they had", async () => {
    const t = await agora(), its = settingsOf(t.home), [work, gone, pots] = ["work", "gone", "pots"].map((d) => path.join(t.home, d)) as [string, string, string], chats = ["One", "Two"].map((text) => t.a.begins(text)), [one, two] = chats.map(chatKey) as [string, string];
    for (const d of [work, path.join(pots, ".claude")]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(pots, ".claude", "settings.json"), '{ "model": "haiku" }');
    // (what somebody allows there says nothing about that. And what can't be read keeps nobody from starting)
    const [shed, shut] = ["shed", "shut"].map((d) => path.join(t.home, d)) as [string, string];
    fs.mkdirSync(path.join(shed, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(shed, ".claude", "settings.json"), '{ "permissions": { "allow": ["Bash(python train_model.py:*)"] } }');
    fs.mkdirSync(path.join(shut, ".claude", "settings.json"), { recursive: true });
    const [boo, moss, pip, obol] = [{ name: "Boo" }, { name: "Moss", model: "haiku" }, { name: "Pip", folder: pots }, { name: "Obol", env: { CLAUDE_CONFIG_DIR: work } }].map((a) => t.a.hatch(a)) as [string, string, string, string];
    const [fern, nib] = [{ name: "Fern", folder: shed }, { name: "Nib", folder: shut }].map((a) => t.a.hatch(a)) as [string, string];
    t.a.write(boo, "!say Here.");
    await Promise.all([boo, one, two].map(t.idle));
    await until(() => t.a.harnesses[0]!.usual);
    await t.a.close();
    as13(t.home, work, { model: "claude-sonnet-7", effort: "medium" });
    await using u = await agora({ home: t.home });
    const on = (x: typeof u, ...ids: string[]): unknown[] => ids.map((id) => { const { model, effort } = x.a.get(id); return [model, effort]; });
    await u.idle(boo);
    u.a.write(one, "More");
    await until(() => answers(u, one) === 2);
    assert.deepEqual([configs(u, "Boo").slice(1), configs(u, "chat").slice(2)], [[[work, true]], [[work, true]]]);
    assert.deepEqual(on(u, boo, moss, pip, obol, fern, nib), [["claude-sonnet-7", "medium"], ["haiku", null], ["default", null], ["default", null], ["claude-sonnet-7", "medium"], ["claude-sonnet-7", "medium"]], "what their own card or folder says goes on counting");
    assert.deepEqual([u.a.settings.looksIn, u.a.settings.chatsModel, u.a.settings.chatsEffort], [{ claude: [work] }, "claude-sonnet-7", "medium"]);
    // whatever is new, and whoever begins again, has Agorable's own
    const next = chatKey(u.a.begins("Three"));
    u.a.stop(boo);
    await until(() => u.a.live(boo).status === "asleep");
    u.a.write(boo, "!say Here again.");
    await Promise.all([next, boo].map(u.idle));
    assert.deepEqual([configs(u, "Boo").at(-1), configs(u, "chat").at(-1)], [[its, false], [its, false]]);
    // and that's only done once. (Where nothing's left of that folder, it's looked for in Agorable's own)
    u.a.change(boo, { model: "default", effort: null });
    await u.a.close();
    edit(t.home, `chats/${chats[1]}/chat.json`, (is) => ({ ...is, config: gone }));
    await using v = await agora({ home: t.home });
    v.a.write(two, "And more");
    await until(() => answers(v, two) === 2);
    assert.deepEqual([on(v, boo), configs(v, "chat").at(-1)], [[["default", null]], [its, true]]);
});

test("whoever remembered in its program's own way still knows that, and what it learns until that conversation is over", async () => {
    const t = await agora(), work = path.join(t.home, "work"), pots = path.join(t.home, "pots"), from = learnedAt(work, pots), its = learnedAt(settingsOf(t.home), pots), all = (): string[] => (fs.existsSync(its) ? fs.readdirSync(its, { recursive: true }) as string[] : []).sort();
    learns(work, pots, { "MEMORY.md": "- Clay\n", "kiln/heat.md": "1200\n", "x.png": "\0\0" });
    fs.mkdirSync(pots);
    const [own, boo] = [true, false].map((ownMemory) => t.a.hatch({ name: ownMemory ? "Own" : "Boo", folder: pots, ownMemory })) as [string, string];
    t.a.home.trust(pots);
    t.a.write(own, "!say Here.");
    await t.idle(own);
    await t.a.close();
    fs.rmSync(settingsOf(t.home), { recursive: true });
    as13(t.home, work, { model: "claude-sonnet-7", effort: null });
    await using u = await agora({ home: t.home });
    const offered = (id: string): string[] => u.a.foundFor(id).known.map((n) => n.dir), anew = async (): Promise<void> => {
        u.a.stop(own);
        await until(() => u.a.live(own).status === "asleep");
        u.a.write(own, "!say Here again.");
        await u.idle(own);
    };
    await u.idle(own);
    assert.deepEqual([configs(u, "Own").at(-1), all(), offered(own), offered(boo)], [[work, true], [], [], [from]], "it goes on where it was, and that's where it writes");
    learns(work, pots, { "MEMORY.md": "- Clay\n- Glaze\n", "glaze.md": "Blue\n" });
    // One of them can't be copied just now: that isn't over then, and nobody is kept from anything.
    fs.mkdirSync(path.join(its, "glaze.md"), { recursive: true });
    await anew();
    assert.deepEqual([configs(u, "Own").at(-1), u.a.home.moves(own)?.to], [[settingsOf(t.home), false], its]);
    fs.rmdirSync(path.join(its, "glaze.md"));
    await anew();
    assert.deepEqual([all(), u.a.home.moves(own), fs.readFileSync(path.join(its, "MEMORY.md"), "utf8"), offered(own)], [["MEMORY.md", "glaze.md", "kiln", path.join("kiln", "heat.md"), "x.png"], null, "- Clay\n- Glaze\n", []]);
    assert.ok(fs.existsSync(path.join(settingsOf(t.home), ".claude.json")), "and its program has what it begins with");
    // It can be had for Agorable's memory as well then: as it is by now, and not as it was.
    u.a.change(own, { ownMemory: false });
    assert.deepEqual(offered(own), [its]);
    fs.writeFileSync(path.join(its, "glaze.md"), "Green\n");
    assert.deepEqual(offered(own), [its]);
});

test("a program that came from Agorable had a folder already: what one begins with is put in there too, and what's there stays", async () => {
    for (const had of [null, "{}"]) {
        const t = await agora(), its = path.join(settingsOf(t.home), ".claude.json");
        await t.a.close();
        if (had) fs.writeFileSync(its, had); else fs.rmSync(its, { force: true });
        as13(t.home, null, { model: "claude-sonnet-7", effort: null });
        await using u = await agora({ home: t.home });
        assert.equal(fs.readFileSync(its, "utf8"), had ?? '{ "hasCompletedOnboarding": true }\n');
    }
});

test("the folders that were on each card until 0.3 are where the user has more of it", async () => {
    const t = await agora(), [work, other] = ["work", "other"].map((d) => path.join(t.home, d)) as [string, string], all = ["Boo", "Pip", "Moss", "Obol"].map((name) => t.a.hatch({ name }));
    for (const d of [work, other]) fs.mkdirSync(d);
    await t.a.close();
    const had = [other, work, work, null];
    edit(t.home, "allowed.json", (was) => Object.fromEntries(all.map((id, i) => [id, { ...was[id], config: had[i] }])));
    edit(t.home, "agorable.json", ({ looksIn: _, ...is }) => is);
    await using u = await agora({ home: t.home });
    assert.deepEqual([Object.keys(u.a.settings.looksIn), u.a.settings.looksIn.claude!.toSorted(), all.map((id) => u.a.get(id).env)], [["claude"], [other, work], [{}, {}, {}, {}]]);
    assert.doesNotMatch(fs.readFileSync(path.join(t.home, "allowed.json"), "utf8"), /"config": "/);
    u.a.write(all[0]!, "!say Here.");
    await u.idle(all[0]!);
    assert.deepEqual(configs(u, "Boo"), [[settingsOf(t.home), false]]);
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
    assert.deepEqual(t.a.movesIn(dir), { folder: dir, name: "Old friend", says: ["CLAUDE.md"], harness: "claude", known: [], renames: "CLAUDE.md", there: [] });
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
