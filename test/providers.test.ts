// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What there is to run on: only what the user has set up. Nothing at first; what was in use, for whoever comes from an older version;
// and one more, or one less, whenever they say so.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { antigravity } from "../src/core/antigravity.ts";
import { claude } from "../src/core/claude.ts";
import { codex } from "../src/core/codex.ts";
import { leaves, usualOf } from "../src/shared/runs.ts";
import { chatKey } from "../src/shared/types.ts";
import type { LentModel } from "../src/shared/types.ts";
import { agora, before, extension, folder, nobody, until } from "./help.ts";
import { standIn } from "./others.ts";
import { pretendList } from "./pretend-list.ts";
import { models } from "./pretend-models.ts";

process.env.AGORABLE_CODEX = standIn("codex");
process.env.AGORABLE_ANTIGRAVITY = standIn("antigravity");
const ALL = [claude, codex, antigravity];
type Its = Awaited<ReturnType<typeof agora>>;
const settings = (home: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(home, "agorable.json"), "utf8")) as Record<string, unknown>;
/** What there is to pick, and what else is known. */
const used = (t: Its): string[] => t.a.harnesses.filter((h) => h.used && h.version !== null).map((h) => h.id);
const looked = (t: Its): string[] => t.a.harnesses.filter((h) => h.version !== null).map((h) => h.id);
const said = (t: Its, where: string): string => t.lines(where).filter((l) => l.from !== "you").map((l) => l.text).join("\n");
/** Where Ollama is, as long as something lasts. */
function ollama(at: string): { [Symbol.dispose](): void } { process.env.AGORABLE_OLLAMA_AT = at; return { [Symbol.dispose]: () => { process.env.AGORABLE_OLLAMA_AT = nobody.AGORABLE_OLLAMA_AT; } }; }

suite("what there is to run on", () => {

test("nothing at first, whatever is on this computer: that isn't even looked for", async () => {
    await using o = await models("ollama", { "cake:8b": {} });
    using _ = ollama(o.at);
    await using t = await agora({ on: ALL, providers: [] });
    assert.deepEqual([used(t), looked(t), t.a.usually, t.a.snapshot().sources, o.did.length], [[], [], null, [], 0]);
    assert.deepEqual(t.a.harnesses.map((h) => [h.id, h.used]), [["claude", false], ["codex", false], ["antigravity", false]], "what there could be is known");
    // Nobody gets anywhere without: and they're told what's missing.
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "Hello");
    await until(() => said(t, boo).includes("isn't set up"));
    assert.equal(said(t, boo), "Claude Code isn't set up.");
    // When they want to add one, all that's here is looked for, and it still isn't used.
    await Promise.all([t.a.look(), t.a.lookAround(true)]);
    assert.deepEqual([looked(t), used(t), t.a.usually], [["claude", "codex", "antigravity"], [], null]);
    assert.deepEqual(t.a.snapshot().sources.map((s) => [s.id, s.used, s.models.length]), [["ollama", false, 1]]);
});

test("one is added, and can be picked at once; the first one is what new chats run on, also after another one", async () => {
    await using t = await agora({ on: ALL, providers: [] });
    await t.a.addProvider("codex");
    assert.deepEqual([used(t), t.a.usual, settings(t.home).chatsOn], [["codex"], "codex", "codex"]);
    await t.a.addProvider("claude");
    assert.deepEqual([used(t), t.a.usual, settings(t.home).providers], [["claude", "codex"], "codex", ["codex", "claude"]]);
    const boo = t.a.hatch({ name: "Boo" }), chat = chatKey(t.a.begins("Hello"));
    assert.equal(t.a.get(boo).harness, "codex");
    await until(() => said(t, chat) === "You said: Hello");
    await assert.rejects(t.a.addProvider("cake"), /There's no "cake" to run on\./);
    assert.throws(() => t.a.check({ ...t.a.get(boo), harness: "antigravity" }), /Antigravity CLI isn't set up\./);
    // (it's all there after a restart, and what isn't used isn't looked for)
    await using again = await t.again();
    assert.deepEqual([used(again), looked(again), again.a.usual], [["claude", "codex"], ["claude", "codex"], "codex"]);
});

test("one is removed: whoever runs on it sleeps, and says why it can't wake up, until it's back", async () => {
    await using t = await agora({ on: ALL });
    const boo = t.a.hatch({ name: "Boo", harness: "claude" }), inky = t.a.hatch({ name: "Inky", harness: "codex" });
    for (const who of [boo, inky]) { t.a.write(who, "Hello"); await t.idle(who); }
    t.a.dropProvider("claude");
    await until(() => t.a.live(boo).status === "asleep");
    assert.deepEqual([t.a.live(inky).status, used(t), t.a.usual, settings(t.home).providers], ["idle", ["codex", "antigravity"], "codex", ["codex", "antigravity", "ollama", "lmstudio"]]);
    t.a.write(boo, "Still there?");
    await until(() => said(t, boo).includes("Claude Code isn't set up."));
    assert.deepEqual(t.a.needs(["claude"]).map((p) => p.name), ["Boo"]);
    // It stays on its card, so all is as it was once that's back.
    assert.equal(t.a.get(boo).harness, "claude");
    await t.a.addProvider("claude");
    t.a.write(boo, "!say Here I am.");
    await until(() => said(t, boo).endsWith("Here I am."));
});

test("from an older version: what was in use is set up, and nothing else, once", async () => {
    await using o = await models("ollama", { "cake:8b": {} });
    using _ = ollama(o.at);
    const home = folder();
    before(home, { people: [{ id: "boo", name: "Boo", harness: "codex" }, { id: "inky", name: "Inky", harness: "claude", model: "cake:8b@ollama" }] });
    await using t = await agora({ on: ALL, home, providers: null });
    // (whoever does the work for a model from somewhere else was in use as well)
    assert.deepEqual([settings(home).providers, used(t), t.a.usual, t.a.snapshot().sources.map((s) => [s.id, s.used])], [["claude", "codex", "ollama"], ["claude", "codex"], "claude", [["ollama", true]]]);
    t.a.dropProvider("codex");
    await using again = await t.again();
    assert.deepEqual([settings(home).providers, used(again)], [["claude", "ollama"], ["claude"]], "it's what they say from then on");
});

test("from an older version where nothing was in use yet, it's asked as on the first day", async () => {
    await using t = await agora({ on: ALL, providers: null });
    assert.deepEqual([settings(t.home).providers, t.a.usually], [[], null]);
});

test("what one has in Agorable goes with it, unless models from somewhere else still need it, and the user is told", async () => {
    const h: { id: string; own: boolean; config: string | null; signed: boolean } = { id: "nova", own: true, config: "NOVA_HOME", signed: true }, has = (name: string, harness = "nova", ownMemory = true) => ({ name, harness, ownMemory }), says = (is: Partial<typeof h>, works = false, ...who: ReturnType<typeof has>[]): string => leaves({ ...h, ...is }, works, who, "bin");
    assert.deepEqual([says({}), says({ own: false }), says({ own: false, signed: false }), says({ signed: false }), says({ config: null }), says({ own: false, config: null })], [
        "The program is deleted, and its settings in Agorable go to the bin, with its own copies of conversations", "Its settings in Agorable go to the bin, with its own copies of conversations", "", "The program is deleted", "The program is deleted", ""]);
    assert.equal(says({ own: false, signed: false }, false, has("Boo"), has("Pip"), has("Moss", "other"), has("Inky", "nova", false)), "Its settings in Agorable go to the bin, with its own copies of conversations and the memory of Boo and Pip");
    assert.deepEqual([says({}, true), says({ own: false }, true), says({ config: null }, true), says({ own: false, config: null }, true)], [
        "The program and its settings in Agorable stay, for models that run on it", "Its settings in Agorable stay, for models that run on it", "The program stays, for models that run on it", ""]);
    // And that's what happens, also where models of this computer could need it one day.
    await using o = await models("ollama", { "cake:8b": {} });
    using _ = ollama(o.at);
    await using t = await agora({ on: ALL });
    const its = (id: string): string => path.join(t.home, "installed", "settings", id, "signed-in"), there = (): boolean[] => ALL.map((x) => fs.existsSync(its(x.info.id)));
    t.a.hatch({ name: "Boo", harness: "claude", model: "cake:8b@ollama" });
    await until(() => t.a.snapshot().sources[0]?.models.length);
    for (const x of ALL) fs.writeFileSync(its(x.info.id), "Yes");
    for (const x of ALL) t.a.dropProvider(x.info.id);
    await t.a.addProvider("antigravity");
    await until(() => { t.a.clock(); return !fs.existsSync(path.dirname(its("codex"))); });
    assert.deepEqual(there(), [true, false, true], "somebody needs the first one, and the last one is wanted again");
    await until(() => fs.readdirSync(path.join(t.home, "gone")).some((d) => d.startsWith("codex")));
});

test("models of this computer only: a program does the work for them that isn't set up for anything else", async () => {
    await using o = await models("ollama", { "big:cloud": { cloud: true }, "tiny:1b": { tools: false }, "cake:8b": {} });
    using _ = ollama(o.at);
    await using t = await agora({ on: ALL, providers: [] });
    await t.a.addProvider("ollama");
    // (one that stays here rather than one that doesn't, and never one that can't do any work)
    assert.deepEqual(t.a.usually, { harness: "claude", model: "cake:8b@ollama", effort: null });
    assert.deepEqual([used(t), settings(t.home).providers, settings(t.home).chatsModel], [[], ["ollama"], "cake:8b@ollama"]);
    const chat = chatKey(t.a.begins("!ask Is there cake?")), boo = t.a.hatch({ name: "Boo" });
    await until(() => /I'm agorable\/cake:8b-32k\. You said: Is there cake\?/.test(said(t, chat)));
    assert.equal(t.a.get(boo).model, "cake:8b@ollama");
    assert.throws(() => t.a.check({ ...t.a.get(boo), model: "opus" }), /Claude Code isn't set up\./, "its own models take more than that");
    // Its program is set up as well, and removed again: that isn't what this one needs.
    await t.a.addProvider("claude");
    t.a.dropProvider("claude");
    await new Promise((r) => setTimeout(r, 200));
    assert.notEqual(t.a.live(chat).status, "asleep");
    // Without Ollama it is, and nothing new starts either.
    t.a.dropProvider("ollama");
    await until(() => t.a.live(chat).status === "asleep");
    t.a.write(boo, "Hello?");
    await until(() => said(t, boo).includes("Ollama isn't set up."));
    assert.equal(t.a.usually, null);
});

test("what's used when nobody says: what was picked for that, as long as it's there", () => {
    const lent = (id: string): LentModel => ({ id, name: id, room: null, tools: true }), on = (id: string, is = true, version: string | null = "1"): { id: string; used: boolean; version: string | null } => ({ id, used: is, version }), chats = (chatsOn = "", chatsModel = "default", chatsEffort: string | null = null) => ({ chatsOn, chatsModel, chatsEffort });
    const cakes = { id: "ollama", by: ["claude"], models: [{ ...lent("far"), away: true as const }, lent("cake")] };
    assert.deepEqual(usualOf([on("a"), on("b")], [], chats("b", "big", "low")), { harness: "b", model: "big", effort: "low" });
    assert.deepEqual(usualOf([on("a"), on("b")], [], chats()), { harness: "a", model: "default", effort: null });
    assert.deepEqual(usualOf([on("a"), on("b", false)], [], chats("b", "big", "low")), { harness: "a", model: "default", effort: null }, "the model was one of the other's");
    assert.deepEqual(usualOf([on("a", true, null), on("b")], [], chats("a")), { harness: "b", model: "default", effort: null });
    assert.deepEqual(usualOf([on("claude", false)], [cakes], chats()), { harness: "claude", model: "cake@ollama", effort: null });
    assert.deepEqual(usualOf([on("claude", false), on("b")], [cakes], chats("claude", "far@ollama")), { harness: "claude", model: "far@ollama", effort: null });
    assert.deepEqual(usualOf([on("claude"), on("b")], [], chats("claude", "far@ollama")), { harness: "claude", model: "default", effort: null }, "that one isn't there any more");
    assert.equal(usualOf([on("a", false), on("b", true, null)], [{ ...cakes, by: [] }], chats("a")), null);
});

test("their pictures come with the public list, once, and are there without it after that", async () => {
    const list = await pretendList();
    list.its.agents = [...list.its.agents, list.one("codex-acp", "Codex", { npx: { package: "x" } }), list.one("claude-acp", "Claude", { npx: { package: "y" } })];
    process.env.AGORABLE_LIST_AT = list.at;
    try {
        const home = folder();
        extension(home, "stella", { "extension.json": { name: "Stella", what: "It does it all.", runsOn: { command: ["node", standIn("acp")], site: "https://example.com/stella", levels: {} } } });
        await using t = await agora({ on: ALL, home, providers: [] });
        assert.deepEqual([t.a.snapshot().marks, list.its.asked], [{}, []], "nobody is asked anything before something's set up");
        await t.a.addProvider("codex");
        const { marks } = await until(() => t.news.find((n) => n.type === "marks"));
        assert.deepEqual(Object.keys(marks).sort(), ["claude", "codex", "stella"]);
        assert.match(marks.codex!, /^data:image\/svg\+xml;base64,/);
        list.its.down = true;
        await using again = await t.again();
        assert.deepEqual(Object.keys(again.a.snapshot().marks).sort(), ["claude", "codex", "stella"]);
    } finally { process.env.AGORABLE_LIST_AT = nobody.AGORABLE_LIST_AT; list.close(); }
});

test("an assistant can be asked to add one, or to remove one, and the user is shown who needs it", async () => {
    await using t = await agora({ on: ALL, providers: ["claude", "antigravity"] });
    const boo = t.a.hatch({ name: "Boo", harness: "claude" });
    t.a.hatch({ name: "Inky", harness: "antigravity" });
    t.a.hatch({ name: "Mochi", harness: "antigravity" });
    const asked = () => until(() => t.a.live(boo).ask), answered = () => until(() => !t.a.live(boo).ask), told = (tool: string, about: RegExp) => until(() => t.entries("Boo").findLast((e) => e.tool === tool && about.test(e.text ?? "")), 9000);
    /** (what the user has said to it comes as a message, and so does what came of it) */
    const hears = (what: string) => until(() => t.entries("Boo").some((e) => e.got?.includes(what)), 9000);
    const does = (tool: string, args: object): void => t.a.write(boo, `!tool ${tool} ${JSON.stringify(args)}`);
    does("look_up", { what: "programs" });
    assert.match((await told("look_up", /Programs that can be added/)).text!, /- Claude Code \(claude\)\. It's added already\.\n- Codex \(codex\)\. It's on this computer\.\n- Antigravity CLI \(antigravity\)\. It's added already\.\n- Ollama \(ollama\)\. The user has to get it first: https:\/\/ollama\.com\/download/);
    does("change", { what: "settings", to: { program: "Codex" } });
    assert.equal((await asked()).what, "Add Codex to run on");
    t.a.answer(boo, (await asked()).id, "yes");
    await answered();
    await hears("Codex is there. Assistants and chats can run on it.");
    assert.deepEqual(used(t), ["claude", "codex", "antigravity"]);
    does("change", { what: "settings", to: { program: "Ollama" } });
    await told("change", /^Ollama isn't on this computer\. The user gets it at https:\/\/ollama\.com\/download, and it can be added then\.$/);
    does("remove", { what: "Antigravity CLI" });
    const { what, detail, id } = await asked();
    assert.deepEqual([what, detail], ["Remove Antigravity CLI", "Inky and Mochi need something else to run on then, and sleep until that's chosen\nIts settings in Agorable go to the recycle bin, with its own copies of conversations"]);
    t.a.answer(boo, id, "yes");
    await answered();
    await hears("Antigravity CLI is gone from Agorable. It stays on this computer, and can be added again.");
    assert.deepEqual(used(t), ["claude", "codex"]);
    // Or all of them at once.
    does("change", { what: "settings", to: { providers: ["claude"] } });
    const { change, detail: goes } = await asked();
    assert.deepEqual([change, goes], [{ before: "Providers: Claude Code and Codex", after: "Providers: Claude Code" }, "Codex: its settings in Agorable go to the recycle bin, with its own copies of conversations"]);
});

});
