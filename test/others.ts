// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What has to work on every program that isn't Claude Code, whichever way it's talked to. The tests of each of them run all of
// this on a stand-in for it, and then what's particular to that one.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import type { Harness } from "../src/core/harness.ts";
import { agora, folder, until } from "./help.ts";

// (the settings of whoever runs these tests are nobody's business)
process.env.HOME = process.env.USERPROFILE = folder();

type Entry = Record<string, unknown>;
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Agorable with that program only. */
export async function begin(on: Harness, o: Parameters<typeof agora>[0] = {}) {
    const t = await agora({ on: [on], ...o });
    return { ...t, all: () => t.entries() as unknown as Entry[], hatch: (more: object = {}) => t.a.hatch({ name: "Boo", ...more }), chat: (text: string) => `chat:${t.a.begins(text, [], { harness: on.info.id })}`, [Symbol.asyncDispose]: () => t[Symbol.asyncDispose]() };
}

/** What it told or showed one day, as it was. */
const recorded = (id: string, file: string): string => fs.readFileSync(path.join(import.meta.dirname, "recorded", id, file), "utf8");
export const screenOf = (id: string, name: string): string => recorded(id, `${name}.txt`);
export const linesOf = <T = Record<string, unknown>>(id: string, name: string): T[] => recorded(id, `${name}.jsonl`).split("\n").filter(Boolean).map((l) => JSON.parse(l) as T);

export const standIn = (id: string): string => path.join(import.meta.dirname, `pretend-${id}.mjs`);

export const works = (on: Harness): Promise<void> => suite(on.info.program, { concurrency: 4 }, () => {

test("an assistant gets the user's words as they are, and says something back in its first turn", async () => {
    await using t = await begin(on);
    const boo = t.hatch();
    t.a.write(boo, "Hello!\n!say Hi there.");
    await until(() => t.lines(boo).some((l) => l.from === boo && l.text === "Hi there."));
    assert.equal(t.all().find((e) => e.got)!.got, "Hello!\n!say Hi there.");
    await t.idle(boo);
    assert.ok(!t.lines(boo).some((l) => l.quiet), "what it writes at the end isn't shown when it has said something");
});

test("what others wrote is framed: typed when it does nothing, and given to it while it works", async () => {
    await using t = await begin(on);
    const boo = t.hatch(), room = t.a.open({ name: "Kitchen", members: [boo] });
    t.a.write(boo, "!busy 900\n!busy 100\n!say done");
    await until(() => t.a.live(boo).status === "working");
    t.a.note(boo, "The oven is on.");
    const given = await until(() => t.all().find((e) => /The oven is on/.test(String(e.given ?? ""))));
    assert.match(String(given.given), /from Agorable, the app you live in, NOT the user.*\(([0-9a-f]{8})\)[\s\S]*The oven is on\.[\s\S]*\(\1\)/);
    assert.ok(!t.lines(boo).some((l) => l.text === "done"), "it didn't have to wait for the end of the turn");
    await t.idle(boo);
    t.a.speak(room, "!post kitchen 1 here");
    await until(() => t.a.log("room:kitchen").lines.some((l) => l.from === boo && l.text === "here"));
    assert.match(String(t.all().findLast((e) => e.got)!.got), /Message 1 in the room "kitchen", from the user/);
});

test("what the user writes in the middle of a turn is read once", async () => {
    await using t = await begin(on);
    const boo = t.hatch();
    t.a.write(boo, "!busy 700\n!busy 300\n!say one");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(boo, "!say two");
    await until(() => t.lines(boo).some((l) => l.text === "two"));
    await t.idle(boo);
    await pause(500);
    assert.equal(t.all().filter((e) => e.got === "!say two").length, 1);
    assert.deepEqual(t.a.live(boo).waiting, []);
});

test("it asks in the window: yes, always, and no, which it's told about", async () => {
    await using t = await begin(on);
    const boo = t.hatch({ permissions: "ask" }), asked = async () => until(() => t.a.live(boo).ask);
    t.a.write(boo, "!run echo one\n!run echo two\n!run echo two\n!write cake.txt yes\n!run echo three\n!say not that far");
    const one = await asked();
    assert.deepEqual([one.kind, one.what, one.detail, one.always], ["tool", "Run a command", "echo one", true]);
    t.a.answer(boo, one.id, "yes");
    const two = await until(() => { const q = t.a.live(boo).ask; return q && q.id !== one.id && q; });
    assert.equal(two.detail, "echo two");
    t.a.answer(boo, two.id, "always");
    const file = await until(() => { const q = t.a.live(boo).ask; return q && q.id !== two.id && q; });
    assert.deepEqual([file.what, path.basename(file.detail), file.change?.after], ["Write a file", "cake.txt", "yes"]);
    t.a.answer(boo, file.id, "yes");
    const three = await until(() => { const q = t.a.live(boo).ask; return q && q.id !== file.id && q; });
    t.a.answer(boo, three.id, "no");
    const told = await until(() => t.all().find((e) => /The user said no to this/.test(String(e.got ?? e.given ?? ""))));
    assert.match(String(told.got ?? told.given), /Run a command: echo three/);
    assert.deepEqual(t.all().flatMap((e) => (e.ran ? [[e.ran, e.yes]] : [])), [["echo one", true], ["echo two", true], ["cake.txt", true], ["echo three", false]], "always was asked once");
    assert.ok(!t.lines(boo).some((l) => l.text === "not that far"));
    await t.idle(boo);
});

test("two questions that look the same are two questions, and two at once each say what they're about", async () => {
    await using t = await begin(on);
    const boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, "!run echo same\n!run echo same\n!both ls first && ls second\n!say all done");
    const seen: string[] = [];
    let last = "";
    while (!t.lines(boo).some((l) => l.text === "all done")) {
        const q = await until(() => { const x = t.a.live(boo).ask; return t.lines(boo).some((l) => l.text === "all done") ? "over" as const : x && x.id !== last && x; });
        if (q === "over") break;
        last = q.id;
        seen.push(q.detail);
        await pause(700);
        assert.equal(t.a.live(boo).ask?.id, q.id, "nobody answers for the user");
        t.a.answer(boo, q.id, "yes");
    }
    assert.deepEqual(seen, ["echo same", "echo same", "ls first", "ls second"]);
});

test("a question can be answered in its terminal too", async () => {
    await using t = await begin(on);
    const boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, "!run echo hello\n!say after");
    await until(() => t.a.live(boo).ask);
    t.a.input(boo, on.keys.enter);
    await until(() => t.lines(boo).some((l) => l.text === "after"));
    assert.equal(t.a.live(boo).ask, null);
});

test("it's stopped halfway, and stays there", async () => {
    await using t = await begin(on);
    const chat = t.chat("!half It was a dark night");
    await until(() => t.a.live(chat).status === "thinking");
    await pause(600);
    t.a.interrupt(chat);
    await until(() => t.lines(chat).some((l) => l.text === "You stopped it there"));
    await t.idle(chat);
    t.a.write(chat, "!text And then?");
    await until(() => t.lines(chat).some((l) => l.from === "it" && l.text === "And then?"));
    assert.equal(t.lines(chat).filter((l) => l.text === "You stopped it there").length, 1);
});

test("a chat shows what it writes, on the way and at the end, and goes on after its program ended", async () => {
    await using t = await begin(on);
    const chat = t.chat("!text I'll look.\n!busy 300\n!text It's **plum**.");
    await until(() => t.lines(chat).some((l) => l.from === "it" && l.text === "It's **plum**."));
    await t.idle(chat);
    assert.deepEqual(t.lines(chat).filter((l) => l.from === "it").map((l) => [l.text, !!l.onTheWay]), [["I'll look.", true], ["It's **plum**.", false]]);
    t.a.awake.get(chat)!.stop();
    await until(() => !t.a.awake.has(chat));
    t.a.write(chat, "And now?");
    await until(() => t.lines(chat).some((l) => l.text === "You said: And now?"));
    const starts = t.all().filter((e) => e.started).map((e) => (e.args as string[]).join(" "));
    assert.equal(starts.length, 2);
    assert.notEqual(starts[0], starts[1], "the second one goes on with the first");
});

test("an error ends the turn, and says why", async () => {
    await using t = await begin(on);
    const boo = t.hatch();
    t.a.write(boo, "!fail The kitchen is closed");
    await until(() => t.a.live(boo).status === "failed");
    assert.match(t.a.live(boo).line, /The kitchen is closed/);
    t.a.write(boo, "!say better");
    await until(() => t.lines(boo).some((l) => l.text === "better"));
});

test("a folder of the user's is asked about once", async () => {
    const work = folder();
    await using t = await begin(on);
    const boo = t.hatch({ folder: work });
    t.a.write(boo, "!say one");
    const q = await until(() => t.a.live(boo).ask);
    assert.deepEqual([q.kind, q.detail], ["trust", work]);
    t.a.answer(boo, q.id, "yes");
    await until(() => t.lines(boo).some((l) => l.text === "one"));
    await t.idle(boo);
    t.a.stop(boo);
    await until(() => !t.a.awake.has(boo));
    t.a.write(boo, "!say two");
    await until(() => t.lines(boo).some((l) => l.text === "two" || l.asked === undefined && t.a.live(boo).ask));
    assert.ok(t.lines(boo).some((l) => l.text === "two"));
    assert.equal(t.lines(boo).filter((l) => l.asked).length, 1);
});

test("one task, and something to read and to answer", async () => {
    await using t = await begin(on);
    assert.deepEqual(await t.a.task({ id: "x", name: "X" }, { text: "Count the eggs" }), { text: "Done: Count the eggs" });
    assert.equal(await t.a.think("Read this", { harness: on.info.id, model: "default", cwd: path.join(t.home, "scratch") }), "Done: Read this");
    await assert.rejects(t.a.task({ id: "x", name: "X" }, { text: "!broken" }), /It broke/);
});

test("the models it can run on come from the program itself", async () => {
    await using t = await begin(on);
    const models = await until(() => { const m = t.a.harnesses[0]!.models; return m.length > 1 && m; });
    assert.equal(models[0]!.id, "default");
});

});
