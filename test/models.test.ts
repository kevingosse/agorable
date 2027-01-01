// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Which model somebody runs on, how hard that one thinks, and how much it asks: always known by its name, and always what's really
// in use. Here with a stand-in for Claude Code, that's set up for what the settings in its folder say.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { claude } from "../src/core/claude.ts";
import { checks, comesTo, exactly, inOrder, modelIn } from "../src/shared/runs.ts";
import { chatKey } from "../src/shared/types.ts";
import type { HarnessInfo, Model } from "../src/shared/types.ts";
import { agora, before, folder, until } from "./help.ts";

type T = Awaited<ReturnType<typeof agora>>;
const starts = (t: T, who = "chat"): string[][] => t.entries(who).flatMap((e) => (e.args ? [e.args] : [])), given = (args: string[], name: string): string | null => (args.includes(name) ? args[args.indexOf(name) + 1]! : null);
const on = (args: string[]): (string | null)[] => ["--model", "--effort", "--permission-mode"].map((n) => given(args, n));
/** What the user is shown. */
const shown = (t: T, id: string): unknown[] => { const { model, effort, permissions } = t.a.live(id); return [model?.name ?? null, effort, permissions]; };
/** As the user has set Claude Code up. */
function setUp(settings: object, dir = folder()): string { fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify(settings)); return dir; }
/** Where it was asked which models there are. */
const asked = (t: T): string[] => fs.readFileSync(path.join(t.home, "journal.jsonl.asked"), "utf8").split("\n");
/** Somebody has asked that. */
const known = (t: T): Promise<unknown> => until(() => t.a.harnesses[0]!.usual);

suite("models", { concurrency: 4 }, () => {

test("what a choice comes down to", () => {
    const models: Model[] = [{ id: "big-7", name: "Big 7", efforts: ["low", "high"], effort: "high", also: { big: null } }, { id: "neon-high", name: "Neon", efforts: ["low", "high"], effort: "high", also: { "neon-low": "low" } }, { id: "small-6", name: "Small 6", judges: false }];
    const info = { models, usual: { model: "big-7", effort: "low" } }, says = (model: string, effort: string | null = null): unknown[] => { const is = comesTo(info, { model, effort }); return [is.model?.name ?? null, is.effort]; };
    assert.deepEqual(says("default"), ["Big 7", "low"], "as it's set up there");
    assert.deepEqual(says("default", "high"), ["Big 7", "high"]);
    assert.deepEqual([says("big-7"), says("big"), says("big-7[1m]")], [["Big 7", "high"], ["Big 7", "high"], ["Big 7", "high"]], "by all its names");
    assert.deepEqual([says("neon-low"), says("neon-low", "high"), says("neon-high", "low")], [["Neon", "low"], ["Neon", "high"], ["Neon", "low"]], "with its strength in its name");
    assert.deepEqual([says("big-7", "max"), says("small-6", "high")], [["Big 7", "high"], ["Small 6", null]], "what it can't do is what it would do anyway");
    assert.deepEqual([says("other"), says("other", "high")], [["other", null], ["other", "high"]], "nobody knows that one");
    assert.deepEqual(comesTo({ models: [], usual: null }, { model: "default", effort: null }), { model: null, effort: null, efforts: [] });
    assert.deepEqual(comesTo(undefined, { model: "default", effort: null }), { model: null, effort: null, efforts: [] });
    assert.deepEqual([null, info.usual].map((usual) => comesTo({ models: [{ id: "opus", name: "Opus" }], usual }, { model: "opus", effort: "low" }).effort), ["low", null], "taken at its word, until its program has said what there is");
    assert.deepEqual([exactly("big", models[0]!), exactly("big-7[1m]", models[0]!), exactly("other", null)], ["big-7", "big-7[1m]", "other"], "the one with more room is another one");
    assert.equal(modelIn(models, "constructor"), undefined);
    assert.deepEqual(inOrder(["max", "low", "odd", "none", "high", "low"]), ["none", "low", "high", "max", "odd"]);
    const on = { models, usual: { model: "small-6", effort: null } };
    assert.deepEqual([checks("auto", "big-7", on), checks("auto", "small-6", on), checks("auto", "default", on), checks("ask", "small-6", on), checks("auto", "cake@ollama", on), checks("auto", "big-7", { ...on, judges: false })], ["auto", "edits", "edits", "ask", "edits", "edits"], "nobody judges what those do");
});

test("Claude Code says its models and what it's set up for, and no model hears about it", async () => {
    process.env.AGORABLE_CLAUDE = path.join(import.meta.dirname, "pretend-claude.mjs");
    await claude.find();
    const cwd = folder(), dirs = [setUp({}), setUp({ model: "sonnet", effortLevel: "high" })], [none, mine] = await Promise.all(dirs.map((dir) => claude.has!({ cwd, env: { CLAUDE_CONFIG_DIR: dir } })));
    assert.deepEqual(dirs.flatMap((dir) => fs.readdirSync(dir)), ["settings.json", "settings.json"], "it would try a model out with a real message, if it was told to use it");
    assert.deepEqual(none!.usual, { model: "claude-opus-7", effort: "high" });
    assert.deepEqual(none!.models.map((m) => [m.name, m.efforts?.length ?? 0, m.effort ?? null, !!m.less, m.judges ?? true]), [["Opus 7", 5, "high", false, true], ["Sonnet 7", 4, "medium", false, true], ["Haiku 6", 0, null, false, true], ["Opus 6", 5, "high", true, true], ["Haiku 4.5", 0, null, true, false]]);
    assert.deepEqual(["opus", "sonnet", "haiku", "claude-opus-7[1m]"].map((id) => modelIn(none!.models, id)?.name), ["Opus 7", "Sonnet 7", "Haiku 6", "Opus 7"], "a card may have one of those names");
    assert.deepEqual([mine!.usual, mine!.models.map((m) => m.effort ?? null)], [{ model: "claude-sonnet-7", effort: "high" }, ["high", "high", null, "high", null]], "with that in its settings, all of them do");
    assert.deepEqual(["claude-opus-5-6", "claude-haiku-4-5-20251001", "claude-3-7-sonnet-20250219", "us.anthropic.claude-opus-5-6-v1:0", "claude-sonnet-5", "something"].map((id) => claude.calls!(id)), ["Opus 5.6", "Haiku 4.5", "Sonnet 3.7", "Opus 5.6", "Sonnet 5", "something"]);
    // (one from before it could be asked that, or that doesn't start: what its settings say)
    const old = async (settings: object): Promise<unknown[]> => { const { models, usual } = await claude.has!({ cwd, env: { PRETEND_OLD: "1", CLAUDE_CONFIG_DIR: setUp(settings) } }); return [models.map((m) => m.name), usual]; };
    assert.deepEqual(await Promise.all([old({ model: "opus", effortLevel: "low" }), old({})]), [[["Fable", "Opus", "Sonnet", "Haiku"], { model: "opus", effort: "low" }], [["Fable", "Opus", "Sonnet", "Haiku"], null]]);
});

test("somebody who's asleep has a model too: what's set up, and that's looked at again when it changes", async () => {
    const config = setUp({ model: "sonnet" });
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: config } });
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip", model: "haiku", permissions: "ask" });
    await known(t);
    assert.deepEqual([shown(t, boo), shown(t, pip)], [["Sonnet 7", "medium", "auto"], ["Haiku 6", null, "ask"]]);
    assert.equal(t.a.get(boo).model, "default", "it goes along with that");
    setUp({ model: "opus", effortLevel: "max" }, config);
    t.a.clock();
    await until(() => shown(t, boo)[0] === "Opus 7");
    assert.deepEqual([shown(t, boo), shown(t, pip)], [["Opus 7", "max", "auto"], ["Haiku 6", null, "ask"]]);
    // It really runs on that, and the next time it's known from the start.
    t.a.wake(boo);
    await t.idle(boo);
    assert.deepEqual([shown(t, boo), on(starts(t, "Boo")[0]!)], [["Opus 7", "max", "auto"], [null, null, "auto"]]);
    await using u = await t.again();
    assert.deepEqual([shown(u, boo), shown(u, pip)], [["Opus 7", "max", "auto"], ["Haiku 6", null, "ask"]]);
});

test("with another config folder, or a folder with settings of its own, it may run on something else", async () => {
    const config = setUp({ model: "sonnet" }), work = folder(), usual = setUp({});
    fs.mkdirSync(path.join(work, ".claude"));
    setUp({ model: "haiku" }, path.join(work, ".claude"));
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: usual } });
    const boo = t.a.hatch({ name: "Boo", env: { CLAUDE_CONFIG_DIR: config } }), pip = t.a.hatch({ name: "Pip" }), obol = t.a.hatch({ name: "Obol", folder: work });
    await until(() => shown(t, boo)[0] === "Sonnet 7");
    assert.deepEqual(shown(t, pip), ["Opus 7", "high", "auto"]);
    // (its program isn't started in a folder that the user hasn't trusted yet)
    assert.deepEqual(shown(t, obol), ["Opus 7", "high", "auto"]);
    await new Promise((r) => setTimeout(r, 500));
    assert.ok(!asked(t).includes(work));
    t.a.home.trust(work);
    shown(t, obol);
    await until(() => asked(t).includes(work));
    // (what was said about the one before counts for nobody any more, but for whoever has their own)
    t.a.set({ configs: { claude: setUp({ model: "haiku" }) } });
    assert.equal(shown(t, boo)[0], "Sonnet 7", "not even for a moment");
    await until(() => shown(t, pip)[0] === "Haiku 6");
    assert.deepEqual([shown(t, boo)[0], t.a.harnesses[0]!.usual?.model], ["Sonnet 7", "claude-haiku-6"]);
    t.a.set({ configs: {} });
    await until(() => shown(t, pip)[0] === "Opus 7");
});

test("another model, effort or permission counts at once, and it goes on where it was", async () => {
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: setUp({}) } });
    const boo = t.a.hatch({ name: "Boo" });
    await known(t);
    t.a.write(boo, "!say One.");
    await until(() => t.lines(boo).some((l) => l.text === "One."));
    await t.idle(boo);
    t.a.change(boo, { model: "claude-sonnet-7", effort: "xhigh" });
    assert.deepEqual(shown(t, boo), ["Sonnet 7", "xhigh", "auto"], "at once");
    await until(() => starts(t, "Boo").length === 2);
    await t.idle(boo);
    // In the middle of something, that's ended first.
    t.a.write(boo, "!busy 700\n!say Two.");
    await until(() => t.a.live(boo).status === "working");
    t.a.change(boo, { permissions: "edits" });
    assert.deepEqual(shown(t, boo), ["Sonnet 7", "xhigh", "edits"]);
    await until(() => t.lines(boo).some((l) => l.text === "Two."));
    await until(() => starts(t, "Boo").length === 3);
    await t.idle(boo);
    // (as in the settings, for whoever has nothing else on their card)
    const pip = t.a.hatch({ name: "Pip" });
    t.a.wake(pip);
    await t.idle(pip);
    t.a.set({ permissions: "ask" });
    await until(() => starts(t, "Pip").length === 2);
    assert.deepEqual([shown(t, pip)[2], shown(t, boo)[2]], ["ask", "edits"]);
    assert.deepEqual(starts(t, "Boo").map(on), [[null, null, "auto"], ["claude-sonnet-7", "xhigh", "auto"], ["claude-sonnet-7", "xhigh", "acceptEdits"]]);
    assert.ok(starts(t, "Boo").slice(1).every((a) => a.includes("--resume")), "it goes on where it was");
    assert.equal(t.lines(boo).filter((l) => l.turn).length, 1, "and that's nobody's business");

    // One that can't think that hard thinks as it does anyway.
    t.a.change(boo, { model: "haiku" });
    assert.deepEqual([t.a.get(boo).effort, shown(t, boo)], [null, ["Haiku 6", null, "edits"]]);
    // Back to what's set up: it would have stayed on what it had.
    await until(() => starts(t, "Boo").length === 4);
    await t.idle(boo);
    t.a.change(boo, { model: "default" });
    await until(() => starts(t, "Boo").length === 5);
    assert.deepEqual([shown(t, boo).slice(0, 2), on(starts(t, "Boo").at(-1)!).slice(0, 2)], [["Opus 7", "high"], ["claude-opus-7", "high"]]);
});

test("with another effort, it stays on the model that it has, also when its program is set up for another one by now", async () => {
    const config = setUp({ model: "sonnet" });
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: config } });
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    await known(t);
    for (const id of [boo, pip]) { t.a.write(id, "!say One."); await until(() => t.lines(id).some((l) => l.text === "One.")); await t.idle(id); }
    setUp({ model: "haiku" }, config);
    t.a.clock();
    await until(() => t.a.harnesses[0]!.usual!.model === "claude-haiku-6");
    assert.equal(shown(t, boo)[0], "Sonnet 7");
    t.a.change(boo, { effort: "low" });
    assert.deepEqual(shown(t, boo).slice(0, 2), ["Sonnet 7", "low"], "at once");
    await until(() => starts(t, "Boo").length === 2);
    assert.deepEqual(on(starts(t, "Boo").at(-1)!).slice(0, 2), ["claude-sonnet-7", "low"]);
    // (the same when it's about what it may do)
    t.a.set({ permissions: "ask" });
    await until(() => starts(t, "Pip").length === 2);
    assert.equal(on(starts(t, "Pip").at(-1)!)[0], "claude-sonnet-7");
    // and back to what's set up, when that's what the user wants
    await t.idle(boo);
    t.a.change(boo, { model: "default" });
    await until(() => shown(t, boo)[0] === "Haiku 6" && t.a.live(boo).status === "idle");
});

test("what the user picks in its terminal is what's shown, and stays", async () => {
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: setUp({}) } });
    const boo = t.a.hatch({ name: "Boo" });
    await known(t);
    t.a.write(boo, "!model sonnet\n!say Fine.");
    await t.idle(boo);
    await until(() => shown(t, boo)[0] === "Sonnet 7");
    assert.deepEqual([shown(t, boo), t.a.get(boo).model, starts(t, "Boo").length], [["Sonnet 7", "medium", "auto"], "claude-sonnet-7", 1], "and nothing starts again for that");
    t.a.write(boo, "!effort low\n!say Fine too.");
    await until(() => shown(t, boo)[1] === "low");
    // (and what's picked in the window counts again)
    await t.idle(boo);
    t.a.change(boo, { effort: "medium" });
    await until(() => starts(t, "Boo").length === 2);
    await t.idle(boo);
    assert.deepEqual([shown(t, boo), on(starts(t, "Boo")[1]!)], [["Sonnet 7", "medium", "auto"], ["claude-sonnet-7", "medium", "auto"]]);
});

test("a chat runs on what was shown for it, and stays with that", async () => {
    const config = setUp({ model: "sonnet" });
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: config } });
    await known(t);
    const id = t.a.begins("one"), where = chatKey(id), other = t.a.begins("two", [], { model: "claude-opus-7", effort: "low", permissions: "ask" }), its = chatKey(other);
    assert.deepEqual([shown(t, where), shown(t, its)], [["Sonnet 7", "medium", "auto"], ["Opus 7", "low", "ask"]]);
    await Promise.all([t.idle(where), t.idle(its)]);
    assert.deepEqual(starts(t).map(on).sort(), [["claude-opus-7", "low", "default"], ["claude-sonnet-7", "medium", "auto"]]);
    setUp({ model: "haiku" }, config);
    t.a.clock();
    await until(() => t.a.harnesses[0]!.usual!.model === "claude-haiku-6");
    assert.deepEqual(shown(t, where), ["Sonnet 7", "medium", "auto"]);
    // Another model keeps the effort if it can do that.
    t.a.changeChat(other, { model: "claude-opus-6" });
    assert.deepEqual(shown(t, its), ["Opus 6", "low", "ask"]);
    t.a.changeChat(other, { model: "claude-haiku-4-5-20251001", permissions: "auto" });
    assert.deepEqual(shown(t, its), ["Haiku 4.5", null, "edits"], "nobody could judge what that one does");
    // The user's choice for new ones, and one that's started ahead is started with that.
    t.a.set({ chatsModel: "claude-opus-7", chatsEffort: "max" });
    t.a.getReady();
    await until(() => t.a.awake.has(chatKey("")));
    const third = chatKey(t.a.begins("three"));
    assert.deepEqual(shown(t, third), ["Opus 7", "max", "auto"]);
    await t.idle(third);
    assert.equal(starts(t).filter((a) => on(a).join() === "claude-opus-7,max,auto").length, 1);
});

test("a chat has the room that the user has set up, and the effort that was chosen before anybody knew the models", async () => {
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: setUp({ model: "claude-opus-6[1m]" }) } });
    await using old = await agora({ env: { CLAUDE_CONFIG_DIR: setUp({}), PRETEND_OLD: "1" } });
    await known(t);
    const id = t.a.begins("one"), early = old.a.begins("one", [], { model: "sonnet", effort: "low" });
    assert.deepEqual([shown(t, chatKey(id)), shown(old, chatKey(early))], [["Opus 6", "high", "auto"], ["Sonnet", "low", "auto"]]);
    await Promise.all([t.idle(chatKey(id)), old.idle(chatKey(early))]);
    assert.deepEqual([on(starts(t)[0]!), on(starts(old)[0]!)], [["claude-opus-6[1m]", "high", "auto"], ["sonnet", "low", "auto"]]);
    // (also when it goes on where it was)
    t.a.changeChat(id, { effort: "low" });
    await until(() => starts(t).length === 2);
    assert.deepEqual(on(starts(t)[1]!), ["claude-opus-6[1m]", "low", "auto"]);
    await t.idle(chatKey(id));
});

test("those from an older version run on what they had, and that has its name now", async () => {
    const home = folder(), config = setUp({ model: "sonnet" });
    before(home, { people: [{ id: "boo", name: "Boo", harness: "claude", model: "opus" }, { id: "pip", name: "Pip" }] });
    fs.mkdirSync(path.join(home, "chats", "sea"), { recursive: true });
    fs.writeFileSync(path.join(home, "chats", "sea", "chat.json"), JSON.stringify({ title: "The sea", named: false, harness: "claude", model: "default", shell: "cream", began: 1, at: Date.now(), pinned: false, talk: null }));
    await using t = await agora({ home, env: { CLAUDE_CONFIG_DIR: config } });
    await known(t);
    assert.deepEqual([shown(t, "boo"), shown(t, "pip"), shown(t, "chat:sea")], [["Opus 7", "high", "auto"], ["Sonnet 7", "medium", "auto"], ["Sonnet 7", "medium", "auto"]]);
    t.a.write("chat:sea", "one");
    await t.idle("chat:sea");
    assert.deepEqual([t.a.chats.get("sea").model, shown(t, "chat:sea")], ["claude-sonnet-7", ["Sonnet 7", "medium", "auto"]], "it stays with what it began with");
});

test("an assistant changes that when it's asked to, and the user reads the names", async () => {
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: setUp({}) } });
    const boo = t.a.hatch({ name: "Boo" });
    t.a.hatch({ name: "Pip" });
    await known(t);
    const asks = async (words: string): Promise<{ what: string; detail: string; change?: { before: string; after: string } }> => { t.a.write(boo, words); const ask = await until(() => t.a.live(boo).ask); t.a.answer(boo, ask.id, "yes"); await t.idle(boo); return ask; };
    const { change } = await asks('!tool change {"what": "Pip", "to": {"model": "sonnet", "effort": "low", "permissions": "ask"}}');
    assert.deepEqual(change, { before: "Permissions: Auto (default)\nModel: Opus 7 (default)\nEffort: High (default)", after: "Permissions: Ask first\nModel: Sonnet 7\nEffort: Low" });
    assert.deepEqual(shown(t, "pip"), ["Sonnet 7", "low", "ask"]);
    const hatched = await asks('!tool hatch {"name": "Dawn", "job": "Bakes", "model": "Haiku 6"}');
    assert.match(hatched.detail, /^Model: Haiku 6$/m);
    assert.match(hatched.detail, /^Permissions: Auto$/m);
    await asks('!tool change {"what": "settings", "to": {"chatsModel": "opus", "chatsEffort": "max"}}');
    assert.deepEqual([t.a.settings.chatsModel, t.a.settings.chatsEffort], ["claude-opus-7", "max"]);
    t.a.write(boo, '!tool look_up {"what": "pip"}\n!tool change {"what": "Pip", "to": {"effort": "max"}}\n!tool change {"what": "Dawn", "to": {"effort": "low"}}');
    await until(() => t.entries("Boo").filter((e) => e.failed).length === 2);
    const [none, one] = t.entries("Boo").filter((e) => e.failed), card = t.entries("Boo").findLast((e) => e.tool === "look_up")!.text!;
    assert.match(none!.text!, /effort: it's one of these: low, medium, high, xhigh/);
    assert.match(one!.text!, /that model has only one way to think/);
    assert.match(card, /- model \(the model it runs on\. One of: default \(as it's set up there: Opus 7, High\), claude-opus-7 \(Opus 7\)/);
    assert.match(card, /- effort \(how hard that model thinks[^\n]*One of: low \(Low\), medium \(Medium\), high \(High\), xhigh \(Extra high\)\): "low"/);
});

test("a task runs on the model and the effort that it's given", async () => {
    await using t = await agora({ env: { CLAUDE_CONFIG_DIR: setUp({}) } });
    await known(t);
    await t.a.task({ id: "x", name: "X" }, { text: "one", model: "sonnet", effort: "xhigh" });
    await t.a.task({ id: "x", name: "X" }, { text: "two", model: "sonnet", effort: "max" });
    assert.deepEqual(t.entries("task").map((e) => on(e.args!).slice(0, 2)), [["sonnet", "xhigh"], ["sonnet", null]], "what it can't do isn't asked of it");
});

});
