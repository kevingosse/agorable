// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { Memory } from "../src/core/memory.ts";
import { agora, folder, remove } from "./help.ts";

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
