// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What was said is found again: by the user, by an assistant, and by a program.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { find, suits } from "../src/core/find.ts";
import { around, has, pieces, query, rank } from "../src/shared/find.ts";
import { chatKey } from "../src/shared/types.ts";
import type { Line } from "../src/shared/types.ts";
import { agora, folder, until } from "./help.ts";

suite("find", { concurrency: 4 }, () => {

test("words, from their beginning, in any order, whatever the accents", () => {
    const is = (q: string, text: string): boolean => has(query(q)!, text);
    assert.ok(is("salt sea", "The Sea is salty"));
    assert.ok(is("ete", "En été, il fait chaud") && is("Été", "ETE") && is("coeur garcon", "Un garçon au coeur d'or"));
    assert.ok(!is("alty", "The sea is salty") && !is("salt river", "The sea is salty"));
    assert.ok(is('"sea is"', "the sea\nis salty") && !is('"is sea"', "the sea is salty"));
    assert.ok(is("c++", "in C++, mostly") && is("a.b*", "see a.b*c") && is("(why?)", "that's why"));
    assert.ok(is("京都", "明日は京都へ行く"));
    assert.equal(query("  ?! "), null);
    assert.equal(around(query("needle")!, `${"hay ".repeat(80)}**needle** ${"hay ".repeat(80)}`).replace(/^…(hay )+needle( hay)+…$/, "ok"), "ok");
    assert.deepEqual(pieces(query("sea salt")!, "Salty seas, sea").filter((p) => p.found).map((p) => p.text), ["Salt", "sea", "sea"]);
    assert.deepEqual([rank("bo", "Boo"), rank("dinner", "Boo", "What's for dinner"), rank("oo", "Boo"), rank("zz", "Boo")], [0, 2, 3, 9]);
});

test("in files of any length, what was said last first, and nothing that nobody said", async () => {
    const dir = folder(), file = path.join(dir, "log.jsonl"), other = path.join(dir, "other.jsonl"), line = (l: Partial<Line> & { at: number }): string => `${JSON.stringify({ from: "boo", name: "Boo", text: "", ...l })}\n`;
    fs.writeFileSync(file, line({ at: 1, text: "The first needle", n: 1 }) + Array.from({ length: 9000 }, (_, i) => line({ at: i + 2, n: i + 2, text: `Hay number ${i} é ${"and more hay, ".repeat(i % 9)}` })).join("") + line({ at: 9100, text: `A long one: ${"x".repeat(700_000)} needle`, n: 9002 }) + line({ at: 9200, from: "app", text: "needle woke up", turn: "up" }) + line({ at: 9300, n: 9003, text: "the last \"needle\"\nof all" }) + "{ half a needle");
    fs.writeFileSync(other, line({ at: 9250, text: "Needles too" }) + line({ at: 9400, from: "app", letter: "Obol", text: "a needle in a letter" }));
    const places = [{ where: "a", file }, { where: "b", file: other }, { where: "c", file: path.join(dir, "nothing.jsonl") }];
    const all = await find(places, "NEEDLE", { many: 30 });
    assert.deepEqual(all.map((h) => [h.where, h.at]), [["b", 9400], ["a", 9300], ["b", 9250], ["a", 9100], ["a", 1]]);
    assert.equal(all[0]!.name, "Obol");
    assert.equal(all[1]!.text, 'the last "needle" of all');
    for (const h of all.filter((x) => x.where === "a")) assert.equal((JSON.parse(fs.readFileSync(file).subarray(h.pos).toString("utf8").split("\n")[0]!) as Line).at, h.at, "it says where that is");
    assert.deepEqual((await find(places, "needle", { many: 30, before: 9250 })).map((h) => h.at), [9100, 1]);
    assert.deepEqual((await find(places, "needle", { many: 2 })).map((h) => h.at), [9400, 9300]);
    assert.deepEqual((await find(places, "needle", { many: 30, over: () => true })), []);
    fs.rmSync(dir, { recursive: true });
});

test("what's around something that was said long ago can be read, in both directions, without a line lost or twice", async () => {
    await using t = await agora();
    const { a } = t;
    a.open({ name: "kitchen", members: [] });
    for (let i = 1; i <= 1200; i++) a.speak("kitchen", i === 300 ? "The dentist is on Friday" : `message ${i} ${"é".repeat(i % 50)}`);
    const [h] = await a.search("dentist fri");
    assert.deepEqual([h!.where, h!.n, h!.text], ["room:kitchen", 300, "The dentist is on Friday"]);
    let p = a.part("room:kitchen", h!.pos);
    assert.deepEqual([p.lines[0]!.n, p.lines[60]!.n, p.lines.at(-1)!.n, p.first, p.last], [240, 300, 439, false, false]);
    const all = [...p.lines];
    for (let q = p; !q.first;) { q = a.part("room:kitchen", q.from, "before"); all.unshift(...q.lines); }
    for (let q = p; !q.last;) { q = a.part("room:kitchen", q.to, "after"); all.push(...q.lines); }
    assert.deepEqual(all.map((l) => l.n), Array.from({ length: 1200 }, (_, i) => i + 1));
    p = a.part("room:kitchen", 0);
    assert.deepEqual([p.lines[0]!.n, p.first], [1, true]);
});

test("an assistant finds what was said where it is, and asks before it looks anywhere else", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), room = t.a.open({ name: "Garden", members: [boo] });
    t.a.open({ name: "Secret", members: [pip] });
    t.a.speak(room, "The tulips are blue");
    t.a.speak("secret", "The tulips are for a surprise");
    const chat = chatKey(t.a.begins("How deep do tulips go?"));
    await until(() => t.lines(chat).some((l) => l.from === "it"));
    t.a.write(boo, "Tulips, please\n!tool search {\"words\": \"tulip\"}");
    const told = await until(() => t.entries("Boo").find((e) => e.tool === "search")?.text);
    assert.match(told, /^--- What was said with “tulip” in it, the last first, from those who said it\. It goes on until the line with the same code/);
    assert.match(told, /- The user, in your conversation with the user, just now: Tulips, please/);
    assert.match(told, /- The user, in the room "garden", message 1, just now: The tulips are blue/);
    assert.doesNotMatch(told, /surprise|deep/);
    await t.idle(boo);
    t.a.write(boo, '!tool search {"words": "tulip", "everywhere": true}');
    const ask = await until(() => t.a.live(boo).ask);
    assert.equal(ask.what, "Look for “tulip” in everything that was said");
    t.a.answer(boo, ask.id, "yes");
    const found = await until(() => t.entries("Boo").find((e) => e.got?.includes("The user agreed to this: Look for"))?.got);
    assert.match(found, /in the room "secret", message 1, just now: The tulips are for a surprise/);
    assert.match(found, /in the user's chat “How deep do tulips go”/);
});

test("whose job it is, when that's clear", () => {
    const one = (id: string, name: string, job: string, role = "", told: string[] = [], notes = "") => ({ a: { id, name, job, role }, told, notes });
    const all = [one("boo", "Boo", "What's for dinner", "Finds something to cook, with what's in the fridge and the time there is."), one("obol", "Obol", "Taxes and papers", "Knows what has to be filed, and when. Asks for receipts while they're still easy to find."), one("pip", "Pip", "The garden", "", ["Water the plants", "How are the plants?"], "tomatoes\nroses and pruning")];
    for (const [text, id] of [["What could we have for dinner tonight?", "boo"], ["Something to cook with eggs", "boo"], ["Is this tax deductible?", "obol"], ["where's the receipt for the bike", "obol"], ["Should I water the plants today?", "pip"], ["ask pip about the weather", "pip"], ["Why is the sea salty?", null], ["What time is it there?", null], ["Boo or Pip?", null], ["hello", null]] as const) assert.equal(suits(text, all), id, text);
});

});
