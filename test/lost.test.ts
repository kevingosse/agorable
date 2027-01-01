// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Whatever happens to a program, to Agorable or to the computer, what the user has written is read once: not never, and not twice.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { agora, folder, until } from "./help.ts";
import type { Agora } from "../src/core/agora.ts";
import { antigravity } from "../src/core/antigravity.ts";
import { QUIET } from "../src/core/chats.ts";
import { copilot } from "../src/core/copilot.ts";
import { chatKey } from "../src/shared/types.ts";
import { standIn } from "./others.ts";

type T = Awaited<ReturnType<typeof agora>>;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** What its program got with those words in it. */
const read = (t: T, words: string): string[] => t.entries().flatMap((e) => (e.got?.includes(words) ? [e.got] : []));
const says = (t: T, where: string, text: string): boolean => t.lines(where).some((l) => l.text === text);
/** The computer goes off: all that the next start has is what's on the disk at that moment. */
async function off(t: T): Promise<T> {
    const home = folder();
    fs.cpSync(t.home, home, { recursive: true, filter: (f) => !["run", "door.json", "agorable.lock"].includes(path.relative(t.home, f).split(path.sep)[0]!) });
    await t[Symbol.asyncDispose]();
    return agora({ home });
}
const kept = (t: T): unknown => { const f = path.join(t.home, "waiting.json"); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {}; };

describe("what's written is read once", { concurrency: true }, () => {
    test("when the computer goes off while it works, while it starts, and for a chat", async () => {
        let t = await agora();
        try {
            const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), chat = chatKey(t.a.begins("one"));
            await until(() => t.lines(chat).length === 2);
            t.a.write(boo, "!busy 60000");
            t.a.write(chat, "!busy 60000");
            await until(() => [boo, chat].every((id) => t.a.live(id).status === "working"));
            t.a.write(boo, "Don't publish it!\n!say Right.");
            t.a.write(chat, "What's for dinner?");
            t.a.write(pip, "Water the plants.\n!say Done.");
            t = await off(t);
            await until(() => says(t, boo, "Right.") && says(t, pip, "Done.") && read(t, "What's for dinner?").length);
            for (const id of [boo, pip, chat]) await t.idle(id);
            assert.deepEqual(["publish", "plants", "dinner"].map((w) => read(t, w).length), [1, 1, 1]);
            assert.deepEqual(kept(t), {});
            // (and it's still not read again after another start)
            t = await t.again();
            await until(() => t.a.live(boo).status === "idle" && t.a.live(pip).status === "idle");
            await wait(500);
            assert.deepEqual(["publish", "plants", "dinner"].map((w) => read(t, w).length), [1, 1, 1]);
        } finally { await t[Symbol.asyncDispose](); }
    });

    test("who was awake is awake again after one start, and after another one", async () => {
        let t = await agora();
        try {
            const boo = t.a.hatch({ name: "Boo" });
            t.a.write(boo, "!say Here.");
            await until(() => says(t, boo, "Here."));
            await t.idle(boo);
            const talk = (): string | undefined => (JSON.parse(fs.readFileSync(path.join(t.home, "awake.json"), "utf8")) as Record<string, { talk?: string }>)[boo]?.talk, first = talk();
            assert.ok(first);
            for (let i = 0; i < 2; i++) { t = await t.again(); await t.idle(boo); assert.equal(talk(), first); }
        } finally { await t[Symbol.asyncDispose](); }
    });

    for (const on of [antigravity, copilot]) test(`when its program ends by itself, and in the rooms it's in: ${on.info.name}`, async () => {
        process.env[`AGORABLE_${on.info.id.toUpperCase()}`] = standIn(on.info.id);
        await using t = await agora({ on: [on] });
        const boo = t.a.hatch({ name: "Boo" }), room = t.a.open({ name: "Kitchen", members: [boo] });
        t.a.write(boo, "!die 1200");
        await until(() => read(t, "!die").length);
        t.a.write(boo, "And buy milk.\n!say Milk.");
        t.a.speak(room, "Who has the keys?");
        await until(() => t.a.live(boo).status === "asleep");
        assert.equal(read(t, "buy milk").length, 0);
        assert.ok(t.lines(boo).some((l) => l.from === "app" && /hasn't read/.test(l.text)), "the user is told");
        t.a.write(boo, "!say I'm back.");
        await until(() => says(t, boo, "I'm back.") && says(t, boo, "Milk."));
        await until(() => read(t, "Who has the keys?").length);
        await t.idle(boo);
        assert.deepEqual([read(t, "buy milk").length, read(t, "Who has the keys?").length], [1, 1]);
    });

    test("when nobody was signed in, whoever wrote it", async () => {
        let t = await agora({ env: { PRETEND_SIGNED: "out" } });
        try {
            const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
            t.a.write(boo, "Water the plants.\n!say Watered.");
            await until(() => t.a.live(boo).status === "failed");
            t.a.post(boo, { from: pip, name: "Pip", text: "The boiler man comes at nine." });
            await wait(500);
            const n = t.entries().length;
            t = await t.again({ env: { PRETEND_SIGNED: "in" } });
            await until(() => says(t, boo, "Watered."));
            const got = (): string[] => t.entries().slice(n).flatMap((e) => e.got ?? []);
            await until(() => got().some((g) => g.includes("boiler man")));
            await t.idle(boo);
            assert.deepEqual(["plants", "boiler man"].map((w) => got().filter((g) => g.includes(w)).length), [1, 1]);
        } finally { await t[Symbol.asyncDispose](); }
    });

    test("when it goes to sleep by itself with something in a room that it hasn't read", async () => {
        await using t = await agora();
        const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), room = t.a.open({ name: "Kitchen", members: [boo, pip] });
        t.a.write(boo, "!tool sleep {}\n!run something");
        const q = await until(() => t.a.live(boo).ask);
        t.a.speak(room, "Boo, don't forget the bread.");
        t.a.answer(boo, q.id, "no");
        // (the user sees that it hasn't, and may want to wake it up for that)
        await until(() => t.a.live(boo).status === "asleep" && t.lines(`room:${room}`).some((l) => l.wake?.includes(boo) && l.text === "Boo went to sleep without reading your last message"));
        assert.equal(read(t, "bread").length, 0);
        t.a.callIn(room, boo);
        await until(() => read(t, "bread").length);
        await t.idle(boo);
        assert.equal(read(t, "bread").length, 1);
    });

    test("when a chat's program is ended at that moment, because nobody needed it", async () => {
        await using t = await agora();
        const id = t.a.begins("one"), where = chatKey(id);
        await until(() => t.lines(where).length === 2);
        await t.idle(where);
        t.a.clock(Date.now() + QUIET + 5000);
        t.a.write(where, "And two?");
        await until(() => t.lines(where).length === 4);
        await t.idle(where);
        assert.equal(read(t, "And two?").length, 1);
    });

    test("whatever is in it: colours of a terminal, or a backslash at its end", async () => {
        await using t = await agora();
        const boo = t.a.hatch({ name: "Boo" });
        t.a.write(boo, "What's wrong?\n\x1b[31mFAIL\x1b[0m test/a.ts\n!say It fails.");
        await until(() => says(t, boo, "It fails."));
        await t.idle(boo);
        assert.ok(t.lines(boo).some((l) => l.from === "you" && l.text === "What's wrong?\nFAIL test/a.ts\n!say It fails."), "it's the same in the conversation");
        t.a.write(boo, "Look in C:\\work\\");
        await until(() => read(t, "C:\\work\\").length);
        await t.idle(boo);
        assert.deepEqual([read(t, "What's wrong?").length, read(t, "C:\\work").length, t.a.live(boo).waiting.length], [1, 1, 0]);
    });

    test("after something was typed in its terminal, and taken back or left there", async () => {
        await using t = await agora();
        const boo = t.a.hatch({ name: "Boo" });
        t.a.write(boo, "!say Ready.");
        await until(() => says(t, boo, "Ready."));
        await t.idle(boo);
        t.a.input(boo, "h");
        t.a.input(boo, "\x7f");
        t.a.write(boo, "Are you there?\n!say Yes.");
        await until(() => says(t, boo, "Yes."));
        await t.idle(boo);
        // (what's half typed is somebody's: it isn't mixed with something else, and that's said)
        t.a.input(boo, "half a wor");
        t.a.write(boo, "And now?\n!say Still.");
        await until(() => t.a.live(boo).stuck);
        assert.deepEqual([read(t, "And now?").length, t.a.live(boo).waiting.length], [0, 1]);
        t.a.input(boo, "\x7f".repeat(10));
        await until(() => says(t, boo, "Still."));
        assert.equal(read(t, "And now?").length, 1);
    });
});

// (alone: these stop the whole of it from writing)
test("while a file can't be written, the conversation goes on, and it's written when it can be", async () => {
    await using t = await agora();
    const id = t.a.begins("one"), where = chatKey(id), file = path.join(t.home, "chats", id, "talk.jsonl"), real = fs.appendFileSync;
    await until(() => t.lines(where).length === 2);
    await t.idle(where);
    let full = 0;
    const { createRequire, syncBuiltinESMExports } = await import("node:module"), raw = createRequire(import.meta.url)("node:fs") as typeof fs;
    raw.appendFileSync = ((f: string, ...x: [string]) => { if (String(f).endsWith("talk.jsonl")) { full++; throw Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" }); } real(f, ...x); }) as typeof fs.appendFileSync;
    syncBuiltinESMExports();
    try {
        t.a.write(where, "!text The long answer that took an hour.");
        await until(() => says(t, where, "The long answer that took an hour."));
        await t.idle(where);
    } finally { raw.appendFileSync = real; syncBuiltinESMExports(); }
    assert.ok(full);
    assert.ok(t.news.some((n) => n.type === "line" && n.where === where && n.line.from === "app" && /couldn't be written down/.test(n.line.text)), "that's said");
    await until(() => fs.readFileSync(file, "utf8").includes("took an hour"));
});
