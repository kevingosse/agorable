// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { Memory } from "../src/core/memory.ts";
import { agora, folder, remove, until } from "./help.ts";

suite("looking inside of a memory", () => {

/** With files in it, each written a second after the one before. */
function begin(files: Record<string, string | Buffer>) {
    const home = folder(), dir = path.join(home, "memory"), looked = path.join(home, "looked.json");
    let at = Date.now() / 1000 - 5000;
    const write = (name: string, what: string | Buffer): void => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, what); at++; fs.utimesSync(f, at, at); };
    for (const [name, what] of Object.entries(files)) write(name, what);
    return { dir, looked, write, memory: new Memory(looked, () => dir), again: () => new Memory(looked, () => dir), [Symbol.asyncDispose]: () => remove(home) };
}

test("the first time nothing is new, and then what was written since is", async () => {
    await using t = begin({ "MEMORY.md": "# What I know\n\n- [Tea](tea.md)\n", "tea.md": "- Green\n- No sugar\n", "days/monday.md": "Rain\n" });
    assert.deepEqual(t.memory.leaves("boo").map((f) => [f.path, f.fresh]), [["days/monday.md", false], ["MEMORY.md", false], ["tea.md", false]]);
    t.write("tea.md", "- Green\n- No sugar\n- A big cup\n\n- In the morning\n");
    t.write("days/tuesday.md", "Sun\n");
    // (also after a restart)
    const m = t.again(), fresh = (): string[] => m.leaves("boo").filter((f) => f.fresh).map((f) => f.path);
    assert.deepEqual(fresh(), ["days/tuesday.md", "tea.md"]);
    const tea = m.leaf("boo", "tea.md");
    assert.deepEqual([tea.text, tea.fresh, tea.more], ["- Green\n- No sugar\n- A big cup\n\n- In the morning\n", [2, 4], false]);
    assert.deepEqual(m.leaf("boo", "tea.md").fresh, [], "it was looked at");
    assert.deepEqual(m.leaf("boo", "days/tuesday.md").fresh, [], "all of it is new: marking every line would say nothing");
    assert.deepEqual(fresh(), []);
    assert.deepEqual(m.sum("boo").files, 4);
    fs.rmSync(path.join(t.dir, "tea.md"));
    m.leaf("boo", "MEMORY.md");
    t.write("days/monday.md", "Rain\nand wind\n");
    m.leaf("boo", "days/monday.md");
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(t.looked, "utf8")).boo).sort(), ["MEMORY.md", "days/monday.md", "days/tuesday.md"], "nothing's kept of a file that's gone");
    m.forget("boo");
    assert.deepEqual(JSON.parse(fs.readFileSync(t.looked, "utf8")), {});
});

test("one that isn't text, a picture, a long one, and an empty memory", async () => {
    const long = Array.from({ length: 60_000 }, (_, i) => `line ${i}`).join("\n");
    await using t = begin({ "a.bin": Buffer.from([1, 0, 2]), "b.png": Buffer.from([137, 80, 78, 71]), "c.txt": long, "d.md": "\uFEFFOne\r\nTwo\r\n", ".hidden/x.md": "no" });
    assert.deepEqual(t.memory.leaves("boo").map((f) => f.path), ["a.bin", "b.png", "c.txt", "d.md"]);
    assert.deepEqual([t.memory.leaf("boo", "a.bin").text, t.memory.leaf("boo", "b.png").picture], [null, true]);
    const c = t.memory.leaf("boo", "c.txt");
    assert.ok(c.more && c.text!.length <= 400_000 && /^line \d+$/.test(c.text!.split("\n").at(-1)!) && long.startsWith(`${c.text!}\n`), "it ends at the end of a line");
    assert.equal(t.memory.leaf("boo", "d.md").text, "One\nTwo\n");
    await using none = begin({});
    assert.deepEqual([none.memory.leaves("boo"), none.memory.sum("boo")], [[], { files: 0, at: 0 }]);
    none.write("first.md", "Hello");
    assert.deepEqual(none.memory.leaves("boo").map((f) => f.fresh), [false]);
});

test("nothing outside of it can be read from there", async () => {
    await using t = begin({ "tea.md": "Green" });
    const other = path.join(path.dirname(t.dir), "other");
    fs.mkdirSync(other);
    fs.writeFileSync(path.join(other, "key.txt"), "secret");
    fs.symlinkSync(other, path.join(t.dir, "way-out"), "junction");
    assert.deepEqual(t.memory.leaves("boo").map((f) => f.path), ["tea.md"]);
    for (const at of ["../other/key.txt", "way-out/key.txt", path.join(other, "key.txt"), "", "."]) assert.throws(() => t.memory.leaf("boo", at), /isn't there any more/, at);
});

test("what Claude Code has learned about a folder is copied into the memory of whoever begins to work there", async () => {
    await using t = await agora();
    const work = path.join(t.home, "work"), repo = path.join(work, "my repo"), deep = path.join(repo, "src"), tree = path.join(work, "tree"), other = path.join(work, "other"), was = process.env.CLAUDE_CONFIG_DIR;
    process.env.CLAUDE_CONFIG_DIR = path.join(work, "config");
    try {
        const learned = (about: string, files: Record<string, string>): void => { for (const [name, text] of Object.entries(files)) { const f = path.join(work, "config", "projects", about.replace(/[^A-Za-z0-9]/g, "-"), "memory", name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, 1_780_000_000, 1_780_000_000); } };
        for (const d of [path.join(repo, ".git", "worktrees", "tree"), deep, tree, other]) fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(tree, ".git"), `gitdir: ${repo.replaceAll("\\", "/")}/.git/worktrees/tree\n`);
        learned(repo, { "MEMORY.md": "- [Tests](testing.md)\n", "testing.md": "They need the network.\n", "days/monday.md": "Rain\n", "x.png": "\0\0" });
        learned(other, { "MEMORY.md": "- Only that\n" });
        assert.deepEqual([repo, deep, tree, other, work].map((f) => t.a.movesIn(f).known), [...Array(3).fill({ from: "Claude Code", many: 2 }), { from: "Claude Code", many: 0 }, null], "a repository has one memory, for all that's in it");
        const boo = t.a.hatch({ name: "Boo", folder: deep }), at = path.join(t.a.home.memoryOf(boo), "from-claude-code"), done = (id: string) => t.lines(id).flatMap((l) => (l.asked ? `${l.asked.what}: ${l.asked.detail}` : []));
        assert.deepEqual(t.a.memory(boo).files, 3);
        assert.deepEqual([fs.readFileSync(path.join(at, "my repo", "testing.md"), "utf8"), Math.round(fs.statSync(path.join(at, "my repo", "testing.md")).mtimeMs)], ["They need the network.\n", 1_780_000_000_000]);
        assert.deepEqual([done(boo), t.a.unread()], [["Copy what Claude Code has learned about my repo into its memory: 3 files"], {}]);
        t.a.wake(boo);
        await t.idle(boo);
        assert.match(t.entries("Boo").find((e) => e.args)!.instructions!, /<file name="from-claude-code\/my repo\/testing.md">\nThey need the network\./);
        // what was put right since then stays that way, and another folder adds to it
        fs.writeFileSync(path.join(at, "my repo", "testing.md"), "Not any more.\n");
        for (const f of [other, tree, null, repo]) t.a.change(boo, { folder: f });
        assert.deepEqual([fs.readFileSync(path.join(at, "my repo", "testing.md"), "utf8"), t.a.memory(boo).files, done(boo)[1]], ["Not any more.\n", 4, "Copy what Claude Code has learned about other into its memory: 1 file"]);
        // with its own way to remember it knows that already, until Agorable keeps its memory
        const old = t.a.hatch({ name: "Old", folder: repo, ownMemory: true });
        assert.deepEqual([t.a.memory(old).files, done(old)], [0, []]);
        t.a.change(old, { ownMemory: false });
        assert.equal(t.a.memory(old).files, 3);
        // and it's said before somebody is hatched for that
        await t.a.write(boo, `!tool hatch ${JSON.stringify({ name: "Pip", folder: repo })}`);
        const ask = await until(() => t.a.live(boo).ask);
        assert.match(ask.detail, /^Copied into its memory: what Claude Code has learned there \(2 things\)$/m);
        t.a.answer(boo, ask.id, "yes");
        await until(() => t.a.find("Pip") && t.a.memory("pip").files === 3);
    } finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; }
});

test("it's forgotten with whoever it was", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), at = path.join(t.home, "looked.json");
    fs.writeFileSync(path.join(t.a.home.memoryOf(boo), "tea.md"), "Green");
    assert.deepEqual(t.a.leaves(boo).map((f) => f.path), ["tea.md"]);
    assert.ok(boo in JSON.parse(fs.readFileSync(at, "utf8")) && t.a.home.guarded.includes(at));
    await t.a.letGo(boo);
    assert.deepEqual(JSON.parse(fs.readFileSync(at, "utf8")), {});
    assert.throws(() => t.a.leaves(boo));
});

});
