// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Whether somebody's signed in to a program, as it says itself, and signing in there before anybody runs on it.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { suite, test } from "node:test";
import { antigravity } from "../src/core/antigravity.ts";
import { claude } from "../src/core/claude.ts";
import { codex } from "../src/core/codex.ts";
import { copilot } from "../src/core/copilot.ts";
import { grok } from "../src/core/grok.ts";
import { printed } from "../src/core/running.ts";
import { signInKey } from "../src/shared/types.ts";
import type { HarnessInfo, Signing } from "../src/shared/types.ts";
import { agora, extension, folder, nobody, runs, until } from "./help.ts";
import { standIn } from "./others.ts";
import { models } from "./pretend-models.ts";

const ALL = [claude, codex, antigravity, copilot, grok];
for (const { info: { id } } of ALL.slice(1)) process.env[`AGORABLE_${id.toUpperCase()}`] = standIn(id);
type Its = Awaited<ReturnType<typeof agora>>;
const its = (t: Its, id: string): HarnessInfo => t.a.harnesses.find((h) => h.id === id)!;
const logins = (t: Its): { login: string[]; pid: number }[] => t.entries().filter((e) => "login" in e) as never;
const at = (t: Its, id: string, is: Signing["is"]): Promise<unknown> => until(() => its(t, id).signing?.is === is);

/** What's on the screen where the user signs in there, and what they type. */
async function signs(t: Its, id: string, n?: number): Promise<{ seen(): string; type(what: string): void }> {
    const where = signInKey(id);
    let seen = "";
    t.a.signsIn(id, n);
    await at(t, id, "terminal");
    t.a.watch(where, (d, whole) => { seen = whole ? d : seen + d; });
    await until(() => /Paste the code here|Press Enter/.test(seen));
    return { seen: () => seen, type: (what) => t.a.input(where, `${what}\r`) };
}
/** An extension that brings a program of its own. */
async function nova({ acp = {}, signed = "out" }: { acp?: object; signed?: string } = {}): Promise<Its> {
    const home = folder();
    extension(home, "nova", { "extension.json": { name: "Nova", icon: "prompt", what: "Runs on Nova.", runsOn: { command: ["node", standIn("acp")], site: "https://example.com/nova", levels: {} } } });
    const t = await agora({ on: [], home, env: { PRETEND_ACP: JSON.stringify(acp), PRETEND_SIGNED: signed } });
    t.turnOn("nova");
    await until(() => t.a.harnesses.some((h) => h.id === "nova" && h.models.length + Number(h.signed === false)));
    return t;
}

suite("signing in", () => {

test("each program says whether somebody's signed in", async () => {
    for (const is of ["in", "out"]) {
        await using t = await agora({ on: ALL, env: { PRETEND_SIGNED: is } });
        await until(() => t.a.harnesses.every((h) => h.signed !== null));
        assert.deepEqual(t.a.harnesses.map((h) => [h.id, h.signed, h.signing]), ALL.map((h) => [h.info.id, is === "in", null]));
        if (is === "out") assert.deepEqual(its(t, "copilot").models, copilot.info.models, "what it has isn't known before that");
        assert.ok(!fs.readFileSync(path.join(t.home, "models.json"), "utf8").includes("signed"), "it may be another day when that's read again");
    }
});

test("who's signed in by what's set up in a folder isn't signed in everywhere: each is asked in the folder that it's about, and never where Agorable was started", async () => {
    const [work, other] = [folder(), folder()], env = { PRETEND_SIGNED: "out", PRETEND_JOURNAL: path.join(other, "journal") }, says = async (cwd: string): Promise<unknown> => { const { signed, brings } = await claude.has!({ cwd, env }); return [signed, brings]; };
    fs.mkdirSync(path.join(work, ".claude"));
    fs.writeFileSync(path.join(work, ".claude", "settings.json"), '{ "apiKeyHelper": "key.cmd" }');
    await claude.find();
    assert.deepEqual([await says(work), await says(other)], [[true, null], [false, null]]);
    const where = async (cwd?: string): Promise<string> => fs.realpathSync((await printed(process.execPath, ["-p", "process.cwd()"], cwd ? { cwd } : {})).out.trim());
    assert.deepEqual([await where(), await where(work)], [os.tmpdir(), work].map((d) => fs.realpathSync(d)));
});

test("nobody has to be, where its models are somebody else's; and an older one that can't say it isn't asked", async () => {
    process.env.PRETEND_VERSION = "2.1.40";
    try {
        await using t = await agora({ on: [claude, codex], env: { PRETEND_SIGNED: "elsewhere", PRETEND_VERSION: "2.1.40" } });
        await until(() => t.a.harnesses.every((h) => h.models.length));
        await Promise.all(["claude", "codex"].map((id) => t.a.addProvider(id)));
        assert.deepEqual(t.a.harnesses.map((h) => h.signed), [null, null]);
        assert.ok(!t.entries().some((e) => "took" in e), "it would take that for something to do");
    } finally { delete process.env.PRETEND_VERSION; }
});

for (const { info: { id, program } } of ALL) test(`${program}: in its own terminal, and with nobody who runs on it`, async () => {
    await using t = await agora({ on: ALL, providers: [id], env: { PRETEND_SIGNED: "out" } });
    await until(() => its(t, id).signed === false);
    const { type } = await signs(t, id);
    type("1234");
    await until(() => its(t, id).signed && !its(t, id).signing);
    assert.deepEqual(logins(t).map((e) => e.login), [id === "claude" ? ["auth", "login"] : ["login"]]);
    assert.ok(its(t, id).models.length);
    assert.deepEqual([t.a.awake.size, t.a.snapshot().chats.length], [0, 0]);
});

test("it goes wrong, and it says why; another way is tried, and then nothing at all", async () => {
    await using t = await agora({ env: { PRETEND_SIGNED: "out" } });
    const is = (): Signing | null => its(t, "claude").signing;
    await until(() => its(t, "claude").signed === false);
    (await signs(t, "claude")).type("4321");
    await at(t, "claude", "wrong");
    // (all of it, and nothing else that's on that screen)
    assert.deepEqual(is(), { is: "wrong", why: "That code is too old, or it's for somebody else. Sign in once more, and paste the one that you're given then." });
    // A second way is there for those who know that they need it.
    assert.deepEqual(its(t, "claude").accounts, ["Anthropic Console"]);
    await signs(t, "claude", 1);
    assert.deepEqual(logins(t).map((e) => e.login), [["auth", "login"], ["auth", "login", "--console"]]);
    const { pid } = logins(t)[1]!;
    assert.ok(runs(pid));
    // Asked for again while it's open, it's still the same one; and another way takes its place.
    t.a.signsIn("claude");
    assert.equal(is()?.is, "terminal");
    await signs(t, "claude", 0);
    await until(() => !runs(pid));
    assert.equal(logins(t).length, 3);
    t.a.stopsSigning("claude");
    assert.equal(is(), null);
    await until(() => !runs(logins(t)[2]!.pid));
    assert.deepEqual([is(), its(t, "claude").signed], [null, false], "it was stopped, so nothing went wrong");
});

test("whoever waits for that goes on, and has to be told nothing again; two at once don't get in each other's way", async () => {
    await using t = await agora({ on: [claude, codex], env: { PRETEND_SIGNED: "out" } });
    const boo = t.a.hatch({ name: "Boo" }), inky = t.a.hatch({ name: "Inky", harness: "codex" }), says = (who: string): number => t.lines(who).filter((l) => l.from === who && l.text === "Hello.").length;
    for (const who of [boo, inky]) t.a.write(who, "!say Hello.");
    await until(() => [boo, inky].every((who) => t.a.live(who).needs === "sign-in"));
    await until(() => ["claude", "codex"].every((id) => its(t, id).signed === false));
    const [one, two] = [await signs(t, "claude"), await signs(t, "codex")];
    assert.match(one.seen(), /sign in to Claude/);
    assert.match(two.seen(), /sign in to ChatGPT/);
    assert.ok(!/ChatGPT/.test(one.seen()));
    two.type("4321");
    await at(t, "codex", "wrong");
    assert.equal(its(t, "claude").signing?.is, "terminal");
    one.type("1234");
    await until(() => says(boo));
    assert.equal(says(inky), 0);
    (await signs(t, "codex")).type("1234");
    await until(() => says(inky));
    await Promise.all([t.idle(boo), t.idle(inky)]);
    assert.deepEqual([says(boo), says(inky), t.a.live(boo).needs, t.a.live(inky).needs], [1, 1, null, null]);
    assert.deepEqual(t.lines(boo).filter((l) => l.from === "you").length, 1);
});

test("signed in with somebody who runs on it: that's known for all of it, and what was open for that elsewhere is over", async () => {
    await using t = await agora({ env: { PRETEND_SIGNED: "out" } });
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Hello.");
    await until(() => t.a.live(boo).needs === "sign-in" && its(t, "claude").signed === false);
    await signs(t, "claude");
    t.a.signIn(boo);
    await until(() => t.a.live(boo).needs === "terminal");
    for (const typed of ["", "1234", ""]) { await new Promise((r) => setTimeout(r, 700)); t.a.input(boo, `${typed}\r`); }
    await until(() => t.lines(boo).some((l) => l.from === boo && l.text === "Hello."));
    await until(() => its(t, "claude").signed && !its(t, "claude").signing);
    await until(() => !runs(logins(t)[0]!.pid));
});

test("done in the browser, and it doesn't end by itself: it's over once the program says that somebody's signed in", async () => {
    await using t = await agora({ env: { PRETEND_SIGNED: "out" } });
    await until(() => its(t, "claude").signed === false);
    const { type, seen } = await signs(t, "claude");
    type("wait");
    await until(() => /Go back to your browser/.test(seen()));
    // They're back in the window, and that's when it's asked.
    await t.a.look();
    await until(() => its(t, "claude").signed);
    assert.equal(its(t, "claude").signing?.is, "terminal", "it may have something left to do");
    await until(() => !its(t, "claude").signing);
    await until(() => !runs(logins(t)[0]!.pid));
});

test("one that's taken away in the middle of that ends, and so does all of it with Agorable", async () => {
    const t = await agora({ on: [claude, codex], env: { PRETEND_SIGNED: "out" } });
    await until(() => t.a.harnesses.every((h) => h.signed === false));
    await signs(t, "claude");
    await signs(t, "codex");
    const [one, two] = logins(t).map((e) => e.pid) as [number, number];
    t.a.dropProvider("claude");
    await until(() => !runs(one));
    assert.ok(runs(two));
    await t.a.close();
    await until(() => !runs(two));
});

test("one that an extension brings has ways of its own: the user picks one, and it's done in a terminal or in the browser", async () => {
    await using t = await nova();
    const page = (is: string): void => fs.writeFileSync(path.join(t.home, "journal.jsonl.signed.page"), is), is = (): Signing | null => its(t, "nova").signing;
    assert.equal(its(t, "nova").signed, false);
    t.a.signsIn("nova");
    await at(t, "nova", "which");
    assert.deepEqual(is(), { is: "which", ways: [{ name: "In a terminal", about: "With a code" }, { name: "In the browser", about: "" }] }, "a key isn't something that it could be given here");
    t.a.stopsSigning("nova");
    assert.equal(is(), null);
    // In the browser, and it doesn't work out.
    t.a.signsIn("nova");
    await at(t, "nova", "which");
    t.a.signsIn("nova", 1);
    await at(t, "nova", "browser");
    page("no");
    await at(t, "nova", "wrong");
    assert.deepEqual(is(), { is: "wrong", why: "They closed the page" });
    // In its terminal, and there it does.
    t.a.signsIn("nova");
    await at(t, "nova", "which");
    const { type } = await signs(t, "nova", 0);
    type("");
    await until(() => its(t, "nova").signed && !is());
    assert.ok(its(t, "nova").models.length, "what it has is known by then");
    assert.deepEqual(t.entries().flatMap((e) => ("login" in e ? [(e as unknown as { args: string[] }).args] : [])), [["login"]]);
});

test("one that an extension brings, with a single way; with none at all; and one that nobody has to sign in to", async () => {
    {
        await using t = await nova({ acp: { ways: [{ id: "browser", name: "In the browser" }] } });
        const boo = t.a.hatch({ name: "Boo", harness: "nova" });
        t.a.write(boo, "!say Hello.");
        await until(() => t.a.live(boo).needs === "sign-in");
        t.a.signsIn("nova");
        await at(t, "nova", "browser");
        fs.writeFileSync(path.join(t.home, "journal.jsonl.signed.page"), "yes");
        await until(() => its(t, "nova").signed && !its(t, "nova").signing);
        await until(() => t.lines(boo).some((l) => l.from === boo && l.text === "Hello."));
    }
    {
        await using t = await nova({ acp: { ways: [{ id: "key", name: "With a key", type: "env_var" }] } });
        t.a.signsIn("nova");
        await at(t, "nova", "wrong");
        assert.deepEqual(its(t, "nova").signing, { is: "wrong", why: "Nova can't sign in from here. See https://example.com/nova" });
        t.a.stopsSigning("nova");
        assert.equal(its(t, "nova").signing, null);
    }
    await using t = await nova({ acp: { ways: [] }, signed: "in" });
    assert.equal(its(t, "nova").signed, null);
});

test("where nobody's signed in, what's added next is what new chats run on; unless they've picked something there", async () => {
    await using o = await models("ollama", { "cake:8b": {} });
    process.env.AGORABLE_OLLAMA_AT = o.at;
    try {
        for (const [signed, picked, on] of [["out", false, "cake:8b@ollama"], ["in", false, "default"], ["out", true, "claude-opus-7"]] as const) {
            await using t = await agora({ providers: [], env: { PRETEND_SIGNED: signed } });
            await t.a.addProvider("claude");
            // (it's over once that's known, so that the page can say what's next)
            assert.equal(its(t, "claude").signed, signed === "in");
            assert.equal(t.a.usual, "claude");
            if (picked) t.a.set({ chatsOn: "claude", chatsModel: "claude-opus-7" });
            await t.a.addProvider("ollama");
            assert.deepEqual(t.a.usually?.model, on);
        }
    } finally { process.env.AGORABLE_OLLAMA_AT = nobody.AGORABLE_OLLAMA_AT; }
});

test("an assistant that's asked about it knows where nobody's signed in, and leaves that to the user", async () => {
    await using t = await agora({ on: [claude, codex], providers: ["claude"], env: { PRETEND_SIGNED: "out:codex" } });
    const boo = t.a.hatch({ name: "Boo" }), OUT = "Nobody's signed in there: the user does that in Settings, Providers.", does = (tool: string, args: object): void => t.a.write(boo, `!tool ${tool} ${JSON.stringify(args)}`);
    const hears = (what: string): Promise<unknown> => until(() => t.entries("Boo").some((e) => `${e.text ?? ""}\n${e.got ?? ""}`.includes(what)));
    does("look_up", { what: "programs" });
    await hears("- Claude Code (claude). It's added already.\n- Codex (codex). It's on this computer.");
    does("change", { what: "settings", to: { program: "Codex" } });
    t.a.answer(boo, (await until(() => t.a.live(boo).ask)).id, "yes");
    await hears(`Codex is there. ${OUT}`);
    assert.equal(its(t, "codex").signing, null, "that would open the user's browser");
    does("look_up", { what: "programs" });
    await hears(`- Codex (codex). It's added already. ${OUT}`);
});

test("there's nothing to sign in to where there's no program", async () => {
    await using t = await agora({ on: [claude, codex], providers: ["claude"] });
    for (const id of ["cake", "codex"]) assert.throws(() => t.a.signsIn(id), /can't sign in/);
    t.a.stopsSigning("cake");
});

});
