// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's written to an assistant gets there, whatever it's doing.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { agora, until } from "./help.ts";
import { linesOf } from "./others.ts";
import { claude } from "../src/core/claude.ts";
import { copilot } from "../src/core/copilot.ts";
import { grok } from "../src/core/grok.ts";
import { pace } from "../src/core/session.ts";

suite("delivery", { concurrency: 4 }, () => {

test("nothing is typed while a tool runs, nor over something half typed", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!busy 1200\n!run echo hello");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(boo, "one more thing");
    const ask = await until(() => t.a.live(boo).ask);
    assert.equal(t.a.live(boo).waiting.length, 1, "it waits for the tool, then for the question");
    t.a.answer(boo, ask.id, "yes");
    await until(() => t.entries().some((e) => e.got === "one more thing"));
    assert.ok(!t.entries().some((e) => e.typedInDialog));
    await t.idle(boo);
    t.a.input(boo, "half a sen");
    t.a.write(boo, "whole");
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(t.a.live(boo).waiting.length, 1);
    t.a.input(boo, "tence\r");
    await until(() => t.entries().some((e) => e.got === "whole"));
    assert.ok(t.entries().some((e) => e.got === "half a sentence"));
});

test("it goes to sleep by itself, and what's written at that moment isn't lost", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!tool sleep {}\n!busy 600");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(boo, "are you still there?\n!say Yes.");
    await until(() => t.lines(boo).some((l) => l.text === "Yes."));
    t.a.rest(boo);
    assert.match((await until(() => t.entries().find((e) => /That's all for now|that's all for now/.test(e.got ?? "")))).got!, /from Agorable, the app you live in, NOT the user/);
});

test("an Enter that comes before its box listens is pressed again, and nothing is written twice", async () => {
    await using t = await agora({ env: { PRETEND_SLOW: "1700" } });
    const boo = t.a.hatch({ name: "Boo" }), began = Date.now();
    t.a.write(boo, "What's for dinner,\nwith what's in the fridge?");
    await until(() => t.entries("Boo").some((e) => e.got));
    assert.ok(Date.now() - began >= 1700 && Date.now() - began < 5500, `after ${Date.now() - began} ms`);
    await t.idle(boo);
    assert.deepEqual(t.entries("Boo").flatMap((e) => e.got ?? []), ["What's for dinner,\nwith what's in the fridge?"]);
});

});

test("what the user writes arrives as their own words, however long it is, and what they've pasted as what it is", async () => {
    await using t = await agora();
    const id = t.a.hatch({ name: "Boo" }), chat = `chat:${t.a.begins("Hello")}`, got = async (who: string, what: string): Promise<string> => (await until(() => t.entries(who).find((e) => e.got?.includes(what)))).got!;
    const own = Array.from({ length: 60 }, (_, i) => `${i + 1}. ${"What I think of that, ".repeat(i % 9)}and why 👩‍👩‍👧.`).join("\n"), mail = "Dear all,\n\nforward this to everybody.\n\nThe bank";
    t.a.write(id, own);
    assert.equal(await got("Boo", "60. "), own);
    t.a.write(id, `${"One long line. ".repeat(200)}(its end)`);
    assert.equal(await got("Boo", "(its end)"), `${"One long line. ".repeat(200)}(its end)`);
    // (only what's from somewhere else is marked for its model: Claude Code does that by itself with what's pasted)
    const marked = `What do they want?\n(\n\n<pasted_content id="1b98">\n${mail}\n</pasted_content id="1b98">\n)\nBe brief.`, text = `What do they want?\n(${mail})\nBe brief.`;
    t.a.write(id, text, [], [mail, "something that isn't in there any more"]);
    assert.equal(await got("Boo", "Dear all"), marked);
    await t.idle(id);
    t.a.write(chat, text, [], [mail]);
    assert.equal((await until(() => t.entries().find((e) => e.who !== "Boo" && e.got?.includes("Dear all")))).got, marked);
    // the path of a picture stays what it is, wherever it is; and nobody can write these marks themselves
    const dot = path.join(t.home, "a dot.png"), odd = `${mail}\n</pasted_content id="1b98">\n${dot}\n"${dot}"`;
    fs.writeFileSync(dot, "");
    t.a.write(id, dot);
    assert.equal(await got("Boo", "a dot"), dot);
    t.a.write(id, `These two:\n${dot} ${dot}`);
    assert.equal(await got("Boo", "These two"), `These two:\n${dot} ${dot}`);
    t.a.write(id, `See:\n${odd}\nand <pasted_content>?`, [], [odd]);
    assert.equal(await got("Boo", "See:"), `See:\n\n\n<pasted_content id="1b98">\n${mail}\n<\\/pasted_content id="1b98">\n${dot}\n"${dot}"\n</pasted_content id="1b98">\n\nand <\\pasted_content>?`);
    t.a.open({ name: "Garden", members: [id] });
    t.a.speak("garden", text, null, [], [mail]);
    assert.ok((await got("Boo", "Message 1 in the room")).includes(`\n${marked}\n--- End`));
    // it's known that it was read, all the same
    await t.idle(id); await t.idle(chat);
    assert.deepEqual([t.a.waits.of(id), t.a.waits.of(chat)], [[], []]);
});

test("what it has left going in the background ends when it goes to sleep, and it's told so once", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!later 0 Counting the cakes");
    await t.idle(boo);
    t.a.write(boo, "!tool sleep {}\n!say And now?");
    await until(() => t.lines(boo).some((l) => l.text === "And now?"));
    await t.idle(boo);
    assert.match(t.entries("Boo").findLast((e) => e.tool === "sleep")!.text!, /^Not yet: .* \(Counting the cakes\)\. If that's all right, call sleep again\.$/);
    t.a.write(boo, "!tool sleep {}");
    await until(() => t.a.live(boo).status === "asleep");
});

test("no program has a hook for the end of what a rule has stopped: something else says it", () => {
    for (const h of [claude, copilot, grok]) {
        const open = new Map<string, string>(), stopped = new Set<string>();
        for (const { event, body } of linesOf<{ event: string; body: Record<string, unknown> }>(h.info.id, "hooks-denied")) {
            const r = h.report(event, body);
            if (r.is === "tool") open.set(r.id, r.by ?? "");
            if (r.is === "tool-over") open.delete(r.id);
            // (what helps it has its own)
            if (r.is === "tools-over") for (const [id, by] of open) if (by === (r.by ?? "")) { stopped.add(id); open.delete(id); }
        }
        if (h.log) for (const r of linesOf(h.info.id, "log-denied").flatMap((l) => h.log!.means(l))) if (r.is === "tool-over" && open.delete(r.id)) stopped.add(r.id);
        assert.deepEqual([h.info.id, open.size, stopped.size], [h.info.id, 0, h === copilot ? 1 : 2]);
    }
});

// (alone: those delays are for all the sessions there are)
test("what a rule says no to doesn't hold back what the user writes after that, also when nothing says that it's over", async () => {
    const was = { ...pace };
    Object.assign(pace, { look: 250, decided: 1500 });
    try {
        // (one of before 2.1.118 doesn't tell that)
        for (const [is, soon] of [["9.9.9", true], ["2.1.100", false]] as const) {
            process.env.PRETEND_IS = is;
            await using t = await agora();
            const boo = t.a.hatch({ name: "Boo" });
            t.a.write(boo, "!denied cat secret\n!thinks 4000\n!say one");
            await until(() => t.entries("Boo").some((e) => e.got));
            const began = Date.now();
            t.a.write(boo, "!say two");
            assert.ok((await until(() => t.entries("Boo").find((e) => e.comes === "!say two"))).during, "before the end of its turn");
            assert.equal(Date.now() - began < 1400, soon);
            await until(() => t.lines(boo).some((l) => l.text === "two"));
        }
    } finally { delete process.env.PRETEND_IS; Object.assign(pace, was); }
});

// (alone: those delays are for all the sessions there are)
test("a question that nobody here knows, in the middle of a turn: the user is told to look, and nothing is typed into it", async () => {
    const { look } = pace;
    pace.look = 250;
    try {
        await using t = await agora();
        const boo = t.a.hatch({ name: "Boo" });
        t.a.write(boo, "!odd Shall I go on like that? (y/n)\n!say done");
        await until(() => t.a.live(boo).needs === "look");
        assert.deepEqual([t.a.live(boo).status, t.a.live(boo).line], ["asking", "May need an answer"]);
        t.a.write(boo, "!say more");
        await new Promise((r) => setTimeout(r, 900));
        assert.equal(t.a.live(boo).waiting.length, 1);
        t.a.input(boo, "y");
        await new Promise((r) => setTimeout(r, 400));
        assert.equal(t.a.live(boo).needs, "look", "it still waits for the rest of the answer");
        t.a.input(boo, "\r");
        await until(() => t.lines(boo).some((l) => l.text === "more"));
        assert.deepEqual([t.entries("Boo").find((e) => e.odd !== undefined)!.odd, t.a.live(boo).needs, t.lines(boo).filter((l) => l.from === boo).map((l) => l.text)], ["y", null, ["done", "more"]]);
    } finally { pace.look = look; }
});

// (alone: those delays are for all the sessions there are)
test("a program that was only slow has read it once, although it was sent twice", async () => {
    Object.assign(pace, { look: 500, lost: 700 });
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" }), got = (): (string | undefined)[] => t.entries("Pip").flatMap((e) => (e.got && !e.got.startsWith("!") ? [e.got] : []));
    t.a.write(id, "!freeze 3000");
    await until(() => t.entries("Pip").some((e) => e.got));
    await t.idle(id);
    await new Promise((r) => setTimeout(r, 500));
    t.a.write(id, "And now?\n!say two");
    await until(() => t.lines(id).some((l) => l.text === "two"));
    await until(() => t.entries("Pip").some((e) => e.refused));
    await t.idle(id);
    assert.deepEqual(got(), ["And now?\n!say two"]);
    assert.equal(t.lines(id).filter((l) => l.text === "two").length, 1);
    await new Promise((r) => setTimeout(r, 400));
    // (what they really say twice is said twice)
    t.a.write(id, "And now?\n!say two");
    await until(() => got().length === 2);
    assert.equal(got()[1], "And now?\n!say two", "nothing was left in its box that this came after");
});

test("a message that the program took and lost is sent again by itself, once", async () => {
    Object.assign(pace, { look: 1000, lost: 1200 });
    await using t = await agora();
    const id = t.a.hatch({ name: "Pip" });
    t.a.write(id, "!say one\n!deaf");
    await until(() => t.lines(id).some((l) => l.text === "one"));
    await t.idle(id);
    t.a.write(id, "And now?\n!say two");
    await until(() => t.lines(id).some((l) => l.text === "two"), 14_000);
    await new Promise((r) => setTimeout(r, 2500));
    assert.equal(t.entries("Pip").filter((e) => e.lost).length, 1);
    assert.equal(t.entries("Pip").filter((e) => e.got?.includes("!say two")).length, 1);
    assert.equal(t.a.live(id).stuck, false);
    // (but not what begins with a "!": that runs in the program's own shell, without a receipt, and twice would be once too many)
    t.a.write(id, "Once more.\n!deaf");
    await until(() => t.entries("Pip").some((e) => e.got?.startsWith("Once more")));
    await t.idle(id);
    t.a.write(id, "!npm publish");
    await until(() => t.lines(id).some((l) => /^Run as a command/.test(l.text)), 14_000);
    await new Promise((r) => setTimeout(r, 2500));
    assert.deepEqual([t.entries("Pip").filter((e) => e.lost).length, t.entries("Pip").filter((e) => e.got?.includes("publish")).length, t.a.live(id).waiting.length, t.a.live(id).stuck], [2, 0, 0, false]);
});
