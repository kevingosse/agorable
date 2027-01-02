// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { follow, Memory } from "../src/core/memory.ts";
import { instructions } from "../src/core/words.ts";
import type { Assistant } from "../src/shared/types.ts";
import { agora, folder, learnedAt, learns, remove, settingsOf, until } from "./help.ts";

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
    assert.deepEqual(t.memory.leaves("boo").map((f) => [f.path, f.fresh]), [["MEMORY.md", false], ["days/monday.md", false], ["tea.md", false]]);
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

test("what Claude Code has learned about a folder is offered to whoever works there, and only copied once the user wants that", async () => {
    await using t = await agora();
    const work = path.join(t.home, "work"), config = path.join(work, "config"), repo = path.join(work, "my repo"), deep = path.join(repo, "src"), tree = path.join(work, "tree"), other = path.join(work, "other");
    t.a.set({ looksIn: { claude: [config] } });
    for (const d of [path.join(repo, ".git", "worktrees", "tree"), deep, tree, other]) fs.mkdirSync(d, { recursive: true });
    for (const d of [repo, deep, tree, other]) t.a.home.trust(d);
    fs.writeFileSync(path.join(tree, ".git"), `gitdir: ${repo.replaceAll("\\", "/")}/.git/worktrees/tree\n`);
    learns(config, repo, { "MEMORY.md": "- [Tests](testing.md)\n", "testing.md": "They need the network.\n", "days/monday.md": "Rain\n", "x.png": "\0\0" });
    learns(config, other, { "MEMORY.md": "- [Tests](testing.md)\n- Blue\n", "testing.md": "By hand.\n" });
    const its = { dir: learnedAt(config, repo), from: "claude", about: repo };
    assert.deepEqual([repo, deep, tree, other, work].map((f) => t.a.movesIn(f).known.map(({ files, ...n }) => ({ ...n, files: files.map((x) => x.path) }))), [...Array(3).fill([{ ...its, files: ["MEMORY.md", "days/monday.md", "testing.md"] }]), [{ dir: learnedAt(config, other), from: "claude", about: other, files: ["MEMORY.md", "testing.md"] }], []], "a repository has one memory, for all that's in it");
    const boo = t.a.hatch({ name: "Boo", folder: deep }), at = t.a.home.memoryOf(boo), offered = (id = boo): string[] => t.a.foundFor(id).known.map((n) => path.basename(n.about));
    assert.deepEqual([t.a.memory(boo).files, offered(), t.a.noteThere(its.dir, "testing.md").text], [0, ["my repo"], "They need the network.\n"], "the user can look at it, and hasn't said anything yet");
    for (const f of ["x.png", "../memory/testing.md", "nothing.md"]) assert.throws(() => t.a.noteThere(its.dir, f), /isn't there any more/, f);
    assert.equal(t.a.bringNotes(boo, [its.dir]), 3);
    assert.deepEqual([t.a.memory(boo).files, offered()], [3, []]);
    assert.deepEqual([fs.readFileSync(path.join(at, "testing.md"), "utf8"), Math.round(fs.statSync(path.join(at, "testing.md")).mtimeMs)], ["They need the network.\n", 1_780_000_000_000]);
    t.a.wake(boo);
    await t.idle(boo);
    assert.match(t.entries("Boo").find((e) => e.args)!.instructions!, /<file name="testing.md">\nThey need the network\./);
    // what was put right since then stays that way, and another folder adds to it: what's called the same there gets another name, but there's one list
    fs.writeFileSync(path.join(at, "testing.md"), "Not any more.\n");
    t.a.change(boo, { folder: other });
    assert.deepEqual([offered(), t.a.memory(boo).files], [["other"], 3]);
    t.a.bringNotes(boo, [learnedAt(config, other)]);
    assert.deepEqual([other, tree, null, repo].map((folder) => { t.a.change(boo, { folder }); return offered(); }), [[], [], [], []], "it's asked once");
    assert.deepEqual(t.a.leaves(boo).map((f) => f.path), ["MEMORY.md", "days/monday.md", "testing-other.md", "testing.md"]);
    assert.deepEqual(["testing.md", "testing-other.md", "MEMORY.md"].map((f) => fs.readFileSync(path.join(at, f), "utf8")), ["Not any more.\n", "By hand.\n", "- [Tests](testing.md)\n\n# other\n\n- [Tests](testing-other.md)\n- Blue\n"]);
    // a no counts as long, and it's still there to be had
    const pip = t.a.hatch({ name: "Pip", folder: repo }, { brings: [] });
    assert.deepEqual([t.a.memory(pip).files, offered(pip)], [0, []]);
    t.a.bringNotes(pip, [its.dir]);
    assert.equal(t.a.memory(pip).files, 3);
});

test("with a way of its own to remember, notes go where its program looks for them", async () => {
    await using t = await agora();
    const config = path.join(t.home, "config"), tides = path.join(t.home, "tides"), its = learnedAt(settingsOf(t.home), tides), from = learnedAt(config, tides), all = (dir: string): string[] => (fs.readdirSync(dir, { recursive: true }) as string[]).sort(), offered = (id: string): string[] => t.a.foundFor(id).known.map((n) => n.dir);
    t.a.set({ looksIn: { claude: [config] } });
    fs.mkdirSync(tides);
    learns(config, tides, { "MEMORY.md": "- [Moon](moon.md)\n", "moon.md": "Until 2030\n" });
    const old = t.a.hatch({ name: "Old", folder: tides, ownMemory: true }, { brings: [from] });
    assert.deepEqual([all(its), t.a.memory(old).files, offered(old)], [["MEMORY.md", "moon.md"], 0, []]);
    // whoever comes next has that too, as it's one for all who work there. And for Agorable's memory, a copy of the same isn't offered twice
    const next = t.a.hatch({ name: "Next", folder: tides, ownMemory: true }), boo = t.a.hatch({ name: "Boo", folder: tides });
    assert.deepEqual([offered(next), offered(boo)], [[], [from]]);
    fs.writeFileSync(path.join(its, "harbour.md"), "An hour late\n");
    assert.deepEqual(offered(boo), [its], "there's more in that one by now");
    fs.writeFileSync(path.join(its, "moon.md"), "Until 2031\n");
    assert.deepEqual(offered(boo), [its, from]);
    // what it knows is its own by now, and comes along when Agorable keeps its memory from now on
    t.a.change(old, { ownMemory: false });
    assert.deepEqual(offered(old), [its]);
    t.a.bringNotes(old, [its]);
    assert.deepEqual([t.a.leaves(old).map((f) => f.path), offered(old)], [["MEMORY.md", "harbour.md", "moon.md"], []]);
});

test("a memory that comes along: what was written there since stays, and what was changed in both places is there twice", () => {
    const dir = folder(), [from, to] = ["from", "to"].map((d) => path.join(dir, d)) as [string, string], put = (d: string, name: string, text: string, day: number): void => { const f = path.join(d, name), at = new Date(2026, 0, day); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, at, at); };
    const is = (): Record<string, string> => Object.fromEntries((fs.readdirSync(to, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(to, f)).isFile()).sort().map((f) => [f.replaceAll("\\", "/"), fs.readFileSync(path.join(to, f), "utf8")]));
    for (const [name, text] of [["MEMORY.md", "- [Moon](moon.md)\n"], ["moon.md", "Full\n"], ["a/tone.md", "Low\n"], ["a/.x", "x"]] as const) put(from, name, text, 1);
    follow(from, to, "tides");
    assert.deepEqual(is(), { "MEMORY.md": "- [Moon](moon.md)\n", "a/.x": "x", "a/tone.md": "Low\n", "moon.md": "Full\n" });
    // (two who worked in the same folder had one between them, and the other one went on there)
    put(to, "MEMORY.md", "- [Moon](moon.md)\n- Harbour\n", 2);
    put(to, "a/tone.md", "High\n", 4);
    put(from, "a/tone.md", "Middle\n", 3);
    put(from, "moon.md", "Half\n", 3);
    put(to, "moon.md", "New\n", 2);
    for (const _ of [1, 2]) follow(from, to, "tides");
    assert.deepEqual(is(), { "MEMORY.md": "- [Moon](moon.md)\n- Harbour\n", "a/.x": "x", "a/tone.md": "High\n", "moon-tides.md": "Half\n", "moon.md": "New\n" });
    assert.throws(() => follow(path.join(dir, "nowhere"), to, "tides"), /ENOENT/);
});

test("the user can pick any folder with notes, and one where a program has what it knows", async () => {
    await using t = await agora();
    const [tides, bees, none, away] = ["tides", "bees", "none", "away"].map((d) => path.join(t.home, d)) as [string, string, string, string], notes = path.join(bees, "memory"), is = (dir: string, folder: string | null = tides): unknown => { const { files, ...n } = t.a.notesThere(dir, folder); return { ...n, files: files.map((f) => f.path) }; };
    for (const d of [tides, notes, none]) fs.mkdirSync(d, { recursive: true });
    for (const f of ["hive.md", "honey.txt", "bee.png"]) fs.writeFileSync(path.join(notes, f), "Behind the shed\n");
    fs.writeFileSync(path.join(none, "a.json"), "{}");
    learns(away, tides, { "MEMORY.md": "- Blue\n" });
    fs.writeFileSync(path.join(away, ".claude.json"), "{}");
    const its = { dir: learnedAt(away, tides), from: "claude", about: tides, files: ["MEMORY.md"] };
    assert.deepEqual([is(notes), is(away), is(its.dir)], [{ dir: notes, from: null, about: bees, files: ["hive.md", "honey.txt"] }, its, its]);
    assert.throws(() => is(none), /no notes in that folder/);
    assert.throws(() => is(away, bees), /Claude Code knows nothing about .*bees in there/);
    const boo = t.a.hatch({ name: "Boo", folder: tides }, { brings: [its.dir, notes] });
    assert.deepEqual([t.a.leaves(boo).map((f) => f.path), fs.readFileSync(path.join(t.a.home.memoryOf(boo), "MEMORY.md"), "utf8")], [["MEMORY.md", "hive.md", "honey.txt"], "- Blue\n"]);
    // nobody is made when that can't be
    assert.throws(() => t.a.hatch({ name: "Pip" }, { brings: [none] }), /no notes in that folder/);
    assert.throws(() => t.a.hatch({ name: "Pip", ownMemory: true }, { brings: [notes] }), /Pip remembers in a way of its own/);
    assert.deepEqual(t.a.people().map((p) => p.id), [boo]);
});

test("CLAUDE.md can be called AGENTS.md, where whoever reads the one finds the other too", async () => {
    await using t = await agora();
    const root = folder(), at = (name: string, files: Record<string, string>): string => { for (const [f, text] of Object.entries(files)) { const to = path.join(root, name, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); } return path.join(root, name); }, is = (dir: string): string | null => t.a.movesIn(dir).renames;
    const bees = at("bees", { "CLAUDE.md": "You keep the bees. See @docs/hive.md, and write to me@example.com.", "src/CLAUDE.md": "Here too" });
    assert.equal(is(bees), "CLAUDE.md");
    for (const [name, files] of Object.entries<Record<string, string>>({ both: { "CLAUDE.md": "1", "AGENTS.md": "2" }, none: { "README.md": "1" }, mine: { "CLAUDE.md": "1", "CLAUDE.local.md": "2" }, hidden: { "CLAUDE.md": "1", ".claude/CLAUDE.md": "2" }, home: { "CLAUDE.md": "See\n@~/rules.md" }, above: { "CLAUDE.md": "As in @../rules.md" } })) assert.equal(is(at(name, files)), null, name);
    assert.equal(is(path.join(bees, "src")), null, "Claude Code would find the one above, and leave this one out");
    const boo = t.a.hatch({ name: "Boo", folder: bees }), pip = t.a.hatch({ name: "Pip", folder: bees }, { renames: false }), offered = (): unknown[] => [boo, pip].map((id) => t.a.foundFor(id).renames);
    assert.deepEqual(offered(), ["CLAUDE.md", null], "Pip's user didn't want that");
    t.a.rename(boo, true);
    assert.deepEqual([offered(), fs.readdirSync(bees).sort(), fs.readFileSync(path.join(bees, "AGENTS.md"), "utf8"), t.a.movesIn(bees).says], [[null, null], ["AGENTS.md", "src"], "You keep the bees. See @docs/hive.md, and write to me@example.com.", ["AGENTS.md"]]);
    // and when somebody is made for that folder
    const pots = at("pots", { "CLAUDE.md": "Clay" });
    t.a.hatch({ name: "Moss", folder: pots }, { renames: true });
    assert.deepEqual(fs.readdirSync(pots), ["AGENTS.md"]);
    fs.writeFileSync(path.join(pots, "CLAUDE.md"), "More");
    assert.deepEqual(t.a.movesIn(pots).says, ["CLAUDE.md"], "Claude Code only reads that one then");
});

test("until 0.9 that was in a folder called after the program, and it goes among the others the next time it wakes up", async () => {
    await using t = await agora();
    const repo = path.join(t.home, "work", "my repo"), config = path.join(t.home, "config"), known = path.join(config, "projects", repo.replace(/[^A-Za-z0-9]/g, "-"), "memory");
    for (const d of [repo, known]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(known, "MEMORY.md"), "- As it was\n");
    t.a.set({ looksIn: { claude: [config] } });
    t.a.home.trust(repo);
    const boo = t.a.hatch({ name: "Boo" }), put = (name: string, text: string, at = 1_780_000_000): void => { const f = path.join(t.a.home.memoryOf(boo), name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, at, at); }, there = (a = t.a): string[] => a.leaves(boo).map((f) => `${f.path}${f.fresh ? " (new)" : ""}`);
    await t.a.write(boo, "!say Hello");
    await t.idle(boo);
    const was = ["from-claude-code/my repo/days/monday.md", "from-claude-code/my repo/MEMORY.md", "from-claude-code/my repo/tea.md", "from-claude-code/my repo/toast.md", "from-claude-code/other/MEMORY.md", "from-mom/cake.md", "tea.md", "toast.md"];
    for (const f of was) put(f, f.endsWith("toast.md") ? "Burnt" : path.basename(f, ".md"));
    put("from-claude-code/my repo/tea.md", "tea of the repo");
    put("from-claude-code/other/MEMORY.md", "MEMORY of the other");
    put("from-mom/cake.md", "As in from-claude-code/my repo/tea.md, and [days](<../from-claude-code/my repo/days/>)");
    there();
    put("from-claude-code/my repo/days/monday.md", "Sun", 1_780_000_100);
    // nothing moves while it's at it, and what it has had of that folder isn't offered once more
    t.a.change(boo, { folder: repo });
    await using again = await t.again();
    assert.deepEqual([there(again.a), again.a.live(boo).status !== "asleep", again.a.foundFor(boo).known], [was.map((f) => (f.endsWith("monday.md") ? `${f} (new)` : f)), true, []]);
    fs.writeFileSync(path.join(again.a.home.memoryOf(boo), "from-claude-code", "other", ".mine"), "");
    again.a.stop(boo);
    await until(() => again.a.live(boo).status === "asleep");
    again.a.wake(boo);
    await again.idle(boo);
    const now = ["MEMORY.md (new)", "days/monday.md (new)", "from-mom/cake.md", "tea-my-repo.md", "tea.md", "toast.md"];
    assert.deepEqual(there(again.a), now, "those that say the same are one, and the user has seen as much of them as before");
    assert.deepEqual([...["tea-my-repo.md", "MEMORY.md", "from-mom/cake.md"].map((f) => fs.readFileSync(path.join(again.a.home.memoryOf(boo), f), "utf8")), fs.readdirSync(path.join(again.a.home.memoryOf(boo), "from-claude-code"), { recursive: true }).sort()], ["tea of the repo", "MEMORY\n\n# other\n\nMEMORY of the other\n", "As in tea-my-repo.md, and [days](<../days/>)", ["other", path.join("other", ".mine")]], "and what nobody looks at is left where it is");
    assert.deepEqual([again.a.movesIn(repo).known.length, again.a.foundFor(boo).known], [1, []], "it has had that");
});

test("the one that lists the others is always there for it, and all of them when there's little", async () => {
    await using x = begin({});
    const a = { id: "boo", name: "Boo", job: "", role: "", personality: "", folder: null, ownMemory: false, always: false, wakes: [] } as unknown as Assistant, long = "x".repeat(13_000);
    const given = (): string => instructions(a, { own: "D:/boo", memory: x.dir, rooms: [], others: [], guide: "" }).split("How you organize those is up to you.\n\n")[1]!.split("\n\n# Sleep")[0]!.replace(/\d{4}-\d\d-\d\d/g, "that day");
    assert.equal(given(), "There's nothing in it yet.");
    // (what isn't a note has its place too, and isn't listed)
    assert.match(instructions(a, { own: "D:/boo", memory: x.dir, rooms: [], others: [], guide: "" }), /Your own folder is D:\/boo, and all that's in there stays\. Your memory is one folder in it, [^]*scripts, tries or whole projects, goes in other folders, next to your memory\./);
    x.write("a tea.md", "Green\n");
    x.write("MEMORY.md", "- Ana can't have nuts\n");
    x.write(".git/HEAD", "nothing of that");
    assert.equal(given(), 'This is all that\'s in it:\n\n<file name="MEMORY.md">\n- Ana can\'t have nuts\n</file>\n\n<file name="a tea.md">\nGreen\n</file>');
    // by where it is, by its name, or by its folder, and nothing that only looks like it
    for (const f of ["cake.md", "ham.md", "jam.md", "days/monday.md", "days/2026/may.md", "trips/rome.md", "trips/2026/bonn.md", "bread.md", "people/ana.md", "people/bea.md"]) x.write(f, f === "ham.md" ? long : f);
    const list = "- [Tea](a%20tea.md)\n- Its cake.md\n- [[bread]], not jam.mdx or my-ham.md\n- days/: one for each day\n- trips/bonn.md: not yet\n- ana.md, [[people/bea]]";
    x.write("MEMORY.md", `${list}\n`);
    assert.equal(given(), `<file name="MEMORY.md">\n${list}\n</file>\n\nMEMORY.md doesn't mention these, the last written first:\n- trips/2026/bonn.md (18 bytes, that day)\n- trips/rome.md (13 bytes, that day)\n- jam.md (6 bytes, that day)\n- ham.md (13 KB, that day)`);
    x.write("MEMORY.md", `${list}\n- jam.md, ham.md, trips/2026/, trips/rome.md\n`);
    assert.match(given(), /^<file name="MEMORY\.md">[^]*rome\.md\n<\/file>$/);
    // one that's too long: it's told so, and has what's further down by its name
    x.write("MEMORY.md", `${list}\n${"- Another line\n".repeat(2000)}- jam.md\n`);
    const cut = given();
    assert.ok(cut.length < 26_000 && /\n- Another line\n<\/file>\n\nThat's only the beginning of MEMORY\.md: [^]*\n- jam\.md \(/.test(cut), cut.slice(-600));
    fs.rmSync(path.join(x.dir, "MEMORY.md"));
    assert.match(given(), /^It has no MEMORY\.md yet\. These files are in it, the last written first\. Read what you need before you answer from it:\n- people\/bea\.md \(13 bytes, .*\n- people\/ana\.md .*\n- bread\.md \(/);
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
