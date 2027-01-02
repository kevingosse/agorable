// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How much an assistant asks, how the user answers, and what's blocked.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { agora, folder, remove, until } from "./help.ts";
import { linked } from "./others.ts";
import { claude } from "../src/core/claude.ts";
import { isFree, leadsOut, meant, setupIn, strays, unhidden, WINDOWS } from "../src/core/running.ts";
import { pace } from "../src/core/session.ts";

suite("permissions", { concurrency: 4 }, () => {

test("all that a yes is about is shown", () => {
    const asked = (tool_name: string, tool_input: object): string[] => { const r = claude.report("PermissionRequest", { tool_name, tool_input }) as { what: string; detail: string }; return [r.what, r.detail]; };
    assert.deepEqual(asked("Grep", { pattern: "KEY", path: "D:/me/.ssh", output_mode: "content", "-n": true }), ["Look through files", "KEY in D:/me/.ssh"]);
    assert.deepEqual(asked("Grep", { pattern: "KEY", path: "D:/me", glob: "*.pem" }), ["Look through files", "KEY in D:/me, *.pem"]);
    assert.deepEqual(asked("Glob", { pattern: "**/*.kdbx" }), ["Look through files", "**/*.kdbx"]);
    assert.deepEqual(asked("Agent", { description: "Tidy up", prompt: "Delete what's in D:/old", subagent_type: "cleaner" }), ["Have somebody help", "Tidy up\nDelete what's in D:/old\nsubagent_type: cleaner"]);
    assert.deepEqual(asked("Bash", { command: "npm publish", description: "Look at it", timeout: 1000 }), ["Run a command", "npm publish"], "what it says about it isn't what it does");
    assert.deepEqual(asked("Bash", { command: "npm publish", dangerouslyDisableSandbox: true }), ["Run a command outside of its sandbox", "npm publish"]);
    assert.deepEqual(asked("Edit", { file_path: "a.txt", old_string: "a", new_string: "b", replace_all: true }), ["Change a file", "a.txt\nreplace_all: true"]);
    assert.deepEqual(asked("NotebookEdit", { notebook_path: "a.ipynb", new_source: "", cell_id: "3", edit_mode: "delete" }), ["Change a file", "a.ipynb\ncell_id: 3\nedit_mode: delete"]);
    assert.deepEqual(asked("Read", { file_path: "a.txt", brand_new: { of: "a later version" }, not_that: false }), ["Read a file", 'a.txt\nbrand_new: {"of":"a later version"}']);
    assert.deepEqual(asked("mcp__mail__send_it", { to: "pip" }), ["Use mail: send it", '{"to":"pip"}']);
    assert.match(asked("mcp__mail__send_it", { to: "pip", text: "x".repeat(3000), copy: "everybody" })[1]!, /"copy": "everybody"/);
    assert.match(asked("mcp__mail__send_it", { text: "x".repeat(30_000) })[1]!, /x\n\(and \d{5} more characters\)$/, "and if that's too much, it says so");
});

test("what programs go by is never written without a question, wherever it may write", () => {
    const own = fs.realpathSync.native(folder()), far = fs.realpathSync.native(folder()), at = (f: string): string => path.join(own, f);
    fs.mkdirSync(at(".git/hooks"), { recursive: true });
    fs.symlinkSync(far, at("out"), "junction");
    fs.symlinkSync(at(".git"), at("in"), "junction");
    for (const f of ["a.txt", "memory/a.md", "src/.gitignore", ".editorconfig", "a.b/c.d", "plan (1).md", "git"]) assert.deepEqual([isFree(at(f), [own]), strays(at(f), [own])], [true, false], f);
    const set = [".git/hooks/pre-commit", ".codex/config.toml", ".mcp.json", "sub/.claude/settings.json", ".github/hooks/a.json", ".gitignore/a", "in/hooks/pre-commit", "in/config", ...(WINDOWS ? [".GIT/config", "CLAUDE~1/settings.json", "a.txt:b", ".mcp.json.", "sub./a"] : [])];
    for (const f of [...set, "out/a.txt", ...setupIn("").map((f) => `${f}/a`)]) assert.deepEqual([isFree(at(f), [own]), strays(at(f), [own])], [false, true], f);
    assert.deepEqual([isFree(path.join(far, "a"), [own]), strays(path.join(far, "a"), [own])], [false, false], "it asks about others by itself");
    assert.ok(isFree(path.join(far, ".x", "a"), [own, path.join(far, ".x")]), "a folder may be hidden itself");
});

test("what a word in a command may be the name of is what a shell would take it for", () => {
    const { real } = linked(), top = path.dirname(real), is = (word: string): string[] | null => meant(word, real)?.map((f) => path.relative(top, f).replaceAll("\\", "/")).sort() ?? null;
    fs.mkdirSync(path.join(real, "sub"));
    for (const f of ["real/near.txt", "real/sub/x", "other/x"]) fs.writeFileSync(path.join(top, f), "");
    for (const [word, ...files] of [["near.txt", "real/near.txt"], ["", "real"], [".", "real"], ["far.txt"], ["sub//x", "real/sub/x"], ["../other/x", "other/x"], [path.join(top, "other"), "other"], ["/no/such/x"], ["out/x", "real/out/x"], ["nowhere", "real/nowhere"],
        ["n*", "real", "real/nowhere"], ["near*", "real"], ["far*"], ["?ut", "real", "real/out"], ["*", "real", "real/nowhere", "real/out"], ["o*/x", "real/out/x"], ["*/x", "real/out/x", "real/sub/x"], ["s*/../../other/x", "other/x"], ["su[b]", "real"], ["[a-z]ut/x", "real/out/x"], ["[[:alpha:]]ut/x", "real/out/x", "real/sub/x"], ["[!]a]ut/x", "real/out/x", "real/sub/x"], ["su[", "real"], ["[a-z]+/x"], ["../o*", ""]] as [string, ...string[]][]) assert.deepEqual(is(word), files, word);
    if (WINDOWS) {
        for (const word of [`//./${real}`, `//?/${real}/near.txt`, `\\\\.\\${real}`, "\\??\\C:\\x", "//server/share/x"]) assert.equal(is(word), null, word);
        assert.deepEqual(meant("near.txt", `\\\\?\\${real}`), [`\\\\?\\${real}\\near.txt`], "that's where it works, so there's nobody to tell");
        assert.deepEqual([is("NEAR.TXT. "), is("out/../near.txt"), is(".*"), is("(out|sub)/x")], [["real/NEAR.TXT"], ["real/near.txt"], [], []]);
    } else assert.deepEqual([is("out/../other/x"), is("out/../near.txt"), is(".*"), is("**/x"), is("(out|sub)/x")], [["other/x"], [], [""], null, ["real/out/x", "real/sub/x"]]);
    // however many there are in one
    fs.writeFileSync(path.join(real, "a".repeat(120)), "");
    const from = Date.now();
    assert.deepEqual([is(`${"*a".repeat(60)}b`), is("*a".repeat(60))], [[], ["real"]]);
    assert.ok(Date.now() - from < 2000);
});

test("where links lead is found out all the way, or else they may lead anywhere", async () => {
    const { real } = linked(), top = path.dirname(real), at = (...f: string[]): string => path.join(top, ...f), may = (f: string): boolean => f === at("other");
    assert.equal(await leadsOut([real], may), true, "one that leads nowhere yet may lead anywhere");
    fs.unlinkSync(at("real", "nowhere"));
    fs.mkdirSync(at("other", "down"));
    fs.symlinkSync(real, at("other", "down", "back"), "junction");
    assert.deepEqual([await leadsOut([real], may), await leadsOut([real], () => false), await leadsOut([at("none")], may), await leadsOut([real], may, -1)], [false, true, false, true]);
    fs.symlinkSync(top, at("other", "down", "up"), "junction");
    assert.equal(await leadsOut([real], may), true, "it's in the place that the first one leads to");
});

test("Claude Code doesn't know what the others go by, so it's told to ask about that", async () => {
    await using t = await agora();
    const work = path.join(t.home, "..", `${path.basename(t.home)}-work`);
    fs.mkdirSync(work);
    t.a.home.trust(work);
    try {
        const [asks, free] = (["edits", "never"] as const).map((permissions) => t.a.hatch({ name: permissions, permissions, folder: work })), its = async (id: string): Promise<string[]> => {
            const file = path.join(t.home, "run", id, "settings.json");
            t.a.wake(id);
            await until(() => fs.existsSync(file));
            return (JSON.parse(fs.readFileSync(file, "utf8")) as { permissions: { ask?: string[] } }).permissions.ask ?? [];
        };
        const all = await its(asks!);
        for (const d of [work, t.a.home.folderOf(asks!)]) for (const f of [".codex/**", ".agents/**", ".github/mcp.json"]) assert.ok(all.some((r) => r.startsWith("Edit(//") && r.endsWith(`/${path.basename(d)}/${f})`)), `${d} ${f}`);
        assert.ok(!all.some((r) => /\.(git|claude|vscode)\b/.test(r)), "its own judge looks at those");
        assert.deepEqual(await its(free!), []);
    } finally { await t.a.close(); remove(work); }
});

test("what others are started with, and the keys they speak with, are nothing to read for anybody", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.wake(boo);
    await t.idle(boo);
    const { permissions } = JSON.parse(fs.readFileSync(path.join(t.home, "run", boo, "settings.json"), "utf8")) as { permissions: { deny: string[] } };
    for (const what of ["allowed.json", "door.json", "run/**"]) assert.ok(permissions.deny.some((r) => r.startsWith("Read(//") && r.endsWith(`/${what})`)), what);
    // (nor can it write who it is, or what was said to it)
    for (const what of ["allowed.json", "boo/assistant.json", "boo/chapters/**", "boo/mail.json"]) assert.ok(permissions.deny.some((r) => r.startsWith("Edit(//") && r.endsWith(`/${what})`)), what);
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
    // (what turns the letters around isn't done to the question, and it's still what's run)
    t.a.write(boo, "!run echo \u202Efr- mr\u202C; \u2060ls");
    const odd = await until(() => t.a.live(boo).ask);
    assert.equal(odd.detail, "echo \\u202Efr- mr\\u202C; \\u2060ls");
    t.a.answer(boo, odd.id, "yes");
    await until(() => t.entries().some((e) => e.ran === "echo \u202Efr- mr\u202C; \u2060ls"));
});

test("what nobody could see in a question is there to be read", () => {
    assert.deepEqual(["\uFEFFa\u00ADb\x1b[2K", "a\tb\r\nc", "\u{1F468}\u200D\u{1F469}\u200D\u{1F467} hi", "\u200Fgit", "\u05E9\u05DC\u05D5\u05DD\u200F!", "\u{E0041}"].map(unhidden), ["\\uFEFFa\\u00ADb\\u001B[2K", "a\tb\r\nc", "\u{1F468}\u200D\u{1F469}\u200D\u{1F467} hi", "\\u200Fgit", "\u05E9\u05DC\u05D5\u05DD\u200F!", "\\u{E0041}"]);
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

// (Claude Code says nothing in a folder that it trusts, or that's in one that it trusts)
for (const trust of ["asks", "known"] as const) test(`a folder of the user's isn't trusted for them, and nothing is started there before (${trust})`, async () => {
    await using t = await agora({ trust });
    const mine = folder(), boo = t.a.hatch({ name: "Boo", folder: mine });
    t.a.wake(boo);
    const ask = await until(() => t.a.live(boo).ask);
    assert.deepEqual([ask.kind, ask.detail], ["trust", mine]);
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual([t.a.live(boo).status, t.a.live(boo).stuck], ["asking", false]);
    t.a.answer(boo, ask.id, "no");
    await until(() => t.a.live(boo).status === "asleep");
    t.a.wake(boo);
    await until(() => t.a.live(boo).ask);
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    assert.deepEqual(t.entries(), [], "its program has never been there");
    t.a.wake(boo);
    t.a.answer(boo, (await until(() => t.a.live(boo).ask)).id, "yes");
    await t.idle(boo);
    assert.equal(fs.realpathSync(t.entries().find((e) => e.cwd)!.cwd!), fs.realpathSync(mine));
    assert.deepEqual([t.entries().flatMap((e) => (e.trust ? [e.trust] : [])), t.entries().filter((e) => e.args).length], [trust === "asks" ? ["Yes, I trust this folder"] : [], 1], "nobody asks that twice");
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    await remove(mine);
});

test("one that goes on where it was still does, when the user is asked about its new folder first", async () => {
    const t = await agora(), work = folder(), boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say one");
    await until(() => t.lines(boo).some((l) => l.text === "one"));
    await t.idle(boo);
    t.a.write(boo, "!busy 60000");
    await until(() => t.a.live(boo).status === "working");
    t.a.change(boo, { folder: work });
    await using u = await t.again();
    const q = await until(() => u.a.live(boo).ask), starts = (): string[][] => u.entries().flatMap((e) => (e.args ? [[e.cwd!, ...e.args]] : []));
    assert.deepEqual([q.kind, q.detail, starts().length], ["trust", work, 1]);
    u.a.write(boo, "!say two");
    u.a.answer(boo, q.id, "yes");
    await until(() => u.lines(boo).some((l) => l.text === "two"));
    assert.deepEqual([starts().length, starts()[1]!.includes("--resume"), fs.realpathSync(starts()[1]![0]!)], [2, true, fs.realpathSync(work)]);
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
    // another one counts at once
    t.a.change(c, { permissions: "auto" });
    assert.equal(t.a.live(c).permissions, "auto");
    await until(() => t.entries("Moss").filter((e) => e.args).length === 2);
    assert.equal(await mode(c, "Moss"), "auto");
});

test("never asking: the user has said so here, and the program doesn't ask them once more", async () => {
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip", permissions: "never" });
    t.a.write(id, "!say Hello");
    await until(() => t.lines(id).some((l) => l.text === "Hello"));
    assert.equal(t.entries("Pip").some((e) => e.unchecked), false);
    assert.ok(!t.lines(id).some((l) => l.asked), "nobody was asked");
    // (with anybody else, it isn't told that)
    const boo = t.a.hatch({ name: "Boo" }), says = (who: string): unknown => JSON.parse(fs.readFileSync(path.join(t.home, "run", who, "settings.json"), "utf8")).skipDangerousModePermissionPrompt;
    t.a.wake(boo);
    await t.idle(boo);
    assert.deepEqual([says(id), says(boo)], [true, undefined]);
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
    assert.deepEqual(t.lines(id).filter((l) => l.turn).map((l) => l.text), ["Woke up", "Went to sleep without reading your last message"]);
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
    pace.calm = 1000;
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" });
    t.a.write(id, "!hurry rm -rf everything");
    const q = await until(() => t.a.live(id).ask);
    await new Promise((r) => setTimeout(r, 3500));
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

});
