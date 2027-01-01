// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The conversations that somebody has had: where one ends and the next begins, and going on with one of them later.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { Chapters, FOUND, NAMED, noted } from "../src/core/chapters.ts";
import type { KeptChapter } from "../src/core/chapters.ts";
import type { Chapter, Line } from "../src/shared/types.ts";
import { AGORA, chapterKey } from "../src/shared/types.ts";
import { agora, before, folder, until } from "./help.ts";

const DAY = Date.parse("2026-12-20T08:00:00"), text = (l: Line): string => l.text, at = (min: number): number => DAY + min * 60_000;
const up = (min: number, first = ""): Line => ({ at: at(min), from: "app", turn: "up", text: first ? `Woke up: ${first}` : "Woke up" }), down = (min: number, text = "Went to sleep"): Line => ({ at: at(min), from: "app", turn: "down", text });
const you = (min: number, text: string): Line => ({ at: at(min), from: "you", text, id: `y${min}` }), it = (min: number, text: string): Line => ({ at: at(min), from: "boo", name: "Boo", text });
const inLines = (lines: object[]): string => lines.map((l) => `${JSON.stringify(l)}\n`).join("");

/** Somebody's folder, with those files in it. */
function own(files: Record<string, string>): { dir: string; has: () => string[]; chapters: () => Chapters } {
    const dir = folder(), put = (f: string, s: string): void => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
    for (const [f, s] of Object.entries(files)) put(f, s);
    return { dir, has: () => fs.readdirSync(dir).sort(), chapters: () => new Chapters(() => path.join(dir, "chapters")) };
}
const titles = (all: Chapter[]): string[] => all.map((c) => c.title), said = (dir: string, c: string): string[] => fs.readFileSync(path.join(dir, "chapters", c, "talk.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => (JSON.parse(l) as Line).text);

// ---------- what was one until now ----------

const OLD = [
    up(0), you(0, "What should we plant this spring?"), it(1, "Plums."), down(2),
    { at: at(60), from: "app", letter: "Fanny", text: "The soil has come." }, up(70), it(71, "Fanny says that the soil is there."), down(72, "Went to sleep without reading your last message"),
    up(100, "Water the plants"), it(101, "Done."), down(102, "Agorable was closed"), up(110), you(111, "Did you water them?"), it(112, "Yes."),
] as Line[];

test("all that was ever said to somebody is one conversation for each time that they were put to sleep", async () => {
    const t = own({ "talk.jsonl": inLines(OLD), "assistant.json": "{}" }), c = t.chapters(), made = c.settle("boo"), all = await c.list("boo");
    assert.deepEqual(titles(all), ["Did you water them", "Fanny: The soil has come", "What should we plant this spring"]);
    assert.deepEqual(made.map((id) => said(t.dir, id).length), [4, 4, 6]);
    // (nothing is lost, and nothing is another than it was)
    assert.equal(made.map((id) => fs.readFileSync(c.file("boo", id), "utf8")).join(""), inLines(OLD));
    assert.deepEqual([c.now("boo"), all[0]!.id, t.has()], [made.at(-1), made.at(-1), ["assistant.json", "chapters"]]);
    assert.deepEqual(all.map((x) => [x.began, x.at]), [[at(100), at(112)], [at(60), at(71)], [at(0), at(1)]]);
    // (the next time there's nothing to do, and it's all still there)
    const again = t.chapters();
    assert.deepEqual([again.settle("boo"), again.now("boo"), await again.list("boo")], [[], made.at(-1), all]);
});

test("when that was cut short, it goes on with it the next time, and has nothing twice", async () => {
    const t = own({ "talk.jsonl": inLines(OLD) }), made = t.chapters().settle("boo"), whole = await t.chapters().list("boo"), dir = (id: string): string => path.join(t.dir, "chapters", id);
    // (the computer went off when two of them were there, the second without what's known of it, and nothing said which one it's in)
    fs.writeFileSync(path.join(t.dir, "talk.jsonl"), inLines(OLD));
    fs.rmSync(dir(made[2]!), { recursive: true });
    for (const f of [path.join(dir(made[1]!), "chapter.json"), path.join(t.dir, "chapters", "now.json")]) fs.rmSync(f);
    const c = t.chapters();
    assert.deepEqual([c.settle("boo"), c.now("boo"), await c.list("boo"), t.has()], [made, made[2], whole, ["chapters"]]);
});

test("one that was cleared and is back from where it was put is in the list, and it's the one that they're in when there's nothing after it", async () => {
    const old = at(30), gone = [up(0), you(0, "A cake for Sunday?"), it(1, "With plums."), down(2)], cleared = { at: old, from: "app", cleared: 0, text: "Cleared" };
    const t = own({ [`talk-${old}.jsonl`]: inLines(gone), "talk.jsonl": inLines([cleared]) }), c = t.chapters(), made = c.settle("boo");
    assert.deepEqual([titles(await c.list("boo")), c.now("boo"), t.has()], [["A cake for Sunday"], made[0], ["chapters"]]);
    // (something was said after that: then it's that one)
    const u = own({ [`talk-${old}.jsonl`]: inLines(gone), "talk.jsonl": inLines([cleared, up(40), you(40, "And for Monday?"), it(41, "Soup.")]) }), d = u.chapters(), its = d.settle("boo");
    assert.deepEqual([titles(await d.list("boo")), d.now("boo"), its.length], [["And for Monday", "A cake for Sunday"], its.at(-1), 2]);
    // (and one that comes back later doesn't take its place)
    fs.writeFileSync(path.join(u.dir, `talk-${at(20)}.jsonl`), inLines([up(10), you(10, "Is it raining?"), down(12)]));
    const e = u.chapters();
    e.settle("boo");
    assert.deepEqual([titles(await e.list("boo")), e.now("boo")], [["And for Monday", "Is it raining", "A cake for Sunday"], its.at(-1)]);
});

test("a damaged line stays where it was, and so does one that was cut off", async () => {
    const whole = `${inLines([up(0), you(0, "One")])}{"at": 12, "fro\n${inLines([it(1, "Two"), down(2), up(3), you(3, "Three")])}{"at": 1`, t = own({ "talk.jsonl": whole }), c = t.chapters(), made = c.settle("boo");
    assert.equal(made.map((id) => fs.readFileSync(c.file("boo", id), "utf8")).join(""), whole);
    assert.deepEqual(titles(await c.list("boo")), ["Three", "One"]);
    for (const empty of ["", "\n", "no lines at all\n"]) { const e = own({ "talk.jsonl": empty }), d = e.chapters(); assert.deepEqual([d.settle("boo"), await d.list("boo"), e.has()], [[], [], []], JSON.stringify(empty)); }
});

// ---------- one of them ----------

test("what a conversation is called: the user's own words count more than what woke somebody up, and a name that was given to it stays", () => {
    const is = (...lines: Line[]): string => lines.reduce(noted, { id: "", title: "", began: 0, at: 0, worth: 0, woke: false, up: null } as KeptChapter).title;
    assert.equal(is(up(0), it(1, "Good morning!")), "Good morning");
    assert.equal(is(up(0, "Look at the mail"), it(1, "There's none."), you(2, "And now?"), you(3, "Or now?")), "And now");
    assert.equal(is({ at: at(0), from: "app", time: "08:00", text: "Water the plants" }, up(0), it(1, "Done.")), "Water the plants");
    assert.equal(is({ at: at(0), from: "app", text: "", asked: { what: "Write", detail: "x", answer: "yes" } }), "");
    const t = own({}), c = t.chapters(), id = c.now("boo");
    assert.equal(c.said("boo", id, you(0, "Plums?")), true);
    assert.equal(c.said("boo", id, you(1, "Apples?")), false);
    assert.equal(c.keep("boo", id, { title: "Fruit for the garden", worth: FOUND }), true);
    c.said("boo", id, you(2, "Pears?"));
    assert.equal(c.get("boo").title, "Fruit for the garden");
    c.keep("boo", id, { title: "My trees", worth: NAMED });
    assert.deepEqual([t.chapters().get("boo", id).title, t.chapters().get("boo", id).at], ["My trees", at(2)]);
});

test("where nobody has been awake yet is still the next one, and two that begin in the same second aren't the same", () => {
    const t = own({}), c = t.chapters(), first = c.now("boo");
    assert.equal(c.next("boo"), first);
    c.goTo("boo", first);
    c.said("boo", first, you(0, "Boo?"));
    assert.equal(c.next("boo"), first);
    const all = [first];
    for (let i = 0; i < 4; i++) { c.said("boo", c.now("boo"), up(i)); const id = c.next("boo"); c.goTo("boo", id); c.said("boo", id, you(i, "Again?")); all.push(id); }
    assert.deepEqual([new Set(all).size, c.ids("boo").length, t.chapters().now("boo")], [5, 5, all.at(-1)]);
});

test("without what was noted about it, one is what was said in it, and nothing but a name of one leads anywhere", async () => {
    const t = own({ "talk.jsonl": inLines(OLD) }), made = t.chapters().settle("boo"), all = await t.chapters().list("boo"), file = (id: string): string => path.join(t.dir, "chapters", id, "chapter.json");
    fs.rmSync(file(made[0]!));
    fs.writeFileSync(file(made[1]!), "{ not at all");
    fs.writeFileSync(path.join(t.dir, "chapters", "now.json"), "");
    const c = t.chapters();
    assert.deepEqual([await c.list("boo"), c.now("boo"), c.get("boo", made[1]).woke], [all, made.at(-1), true]);
    fs.writeFileSync(path.join(t.dir, "chapters", "now.json"), JSON.stringify({ now: "../../other" }));
    fs.mkdirSync(path.join(t.dir, "elsewhere"));
    assert.equal(t.chapters().now("boo"), made.at(-1));
    for (const id of ["../elsewhere", "..", ".", "", "a/b", "a\\b", "C:"]) assert.equal(c.has("boo", id), false, id);
    assert.ok(made.every((id) => c.has("boo", id)));
});

// ---------- with somebody in there ----------

type T = Awaited<ReturnType<typeof agora>>;
const all = async (t: T, id: string): Promise<(Chapter & { about: string })[]> => (await t.a.chaptersOf(id)).map((c) => ({ ...c, about: c.title.replace(/\W*!.*/, "") })), about = async (t: T, id: string): Promise<string[]> => (await all(t, id)).map((c) => c.about);
const inside = (t: T, where: string): string[] => t.a.log(where).lines.map((l) => (l.turn || l.from === "app" ? l.text : l.from === "you" ? "…" : l.text));
const got = (t: T, words: string | RegExp): string[] => t.entries("Boo").flatMap((e) => (e.got && (typeof words === "string" ? e.got.includes(words) : words.test(e.got)) ? e.got : []));
/** The sessions that its program was started with: null for a new one. */
const sessions = (t: T): (string | null)[] => t.entries("Boo").flatMap((e) => (e.args ? [e.args.includes("--resume") ? e.args[e.args.indexOf("--resume") + 1]! : null] : []));
/** The user says that there, and it answers. */
async function talk(t: T, where: string, words: string, answer: string, anew = false): Promise<string> {
    const id = where.split("/")[0]!;
    t.a.write(where, `${words}\n!say ${answer}`, [], [], anew);
    await until(() => t.lines(id).some((l) => l.from === id && l.text === answer));
    await t.idle(id);
    return chapterKey(id, t.a.live(id).chapter!);
}
async function sleeps(t: T, id: string): Promise<void> { t.a.stop(id); await until(() => t.a.live(id).status === "asleep"); }
const AWAY = "The user goes on in another conversation with you";

suite("somebody's conversations", { concurrency: 4 }, () => {

test("what's written to somebody who's asleep begins another one, and the one before is still there", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    assert.deepEqual([await about(t, boo), t.a.live(boo).chapter && chapterKey(boo, t.a.live(boo).chapter!)], [["What shall we plant"], plums]);
    const soup = await talk(t, boo, "And for dinner?", "Soup.");
    assert.notEqual(soup, plums);
    assert.deepEqual(await about(t, boo), ["And for dinner", "What shall we plant"]);
    assert.deepEqual([inside(t, soup), inside(t, plums)], [["Woke up", "…", "Soup."], ["Woke up", "…", "Plums.", "Went to sleep"]]);
    // (the page has only the one that it's in, and hears of it before anything is said there)
    assert.deepEqual(t.lines(boo).map(text), t.a.log(soup).lines.map(text));
    const moved = t.news.findIndex((n) => n.type === "chapter" && n.who === boo);
    assert.ok(moved >= 0 && moved < t.news.findIndex((n) => n.type === "line" && n.where === boo && /for dinner/.test(n.line.text)));
    assert.deepEqual(sessions(t), [null, null]);
    assert.equal(got(t, "You were asleep").length, 0);
});

test("whoever goes on with one has all of it: its program goes on with that, and it's told that it slept", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    await talk(t, boo, "And for dinner?", "Soup.");
    await sleeps(t, boo);
    assert.equal(await talk(t, plums, "Which ones?", "Mirabelles."), plums);
    assert.deepEqual(inside(t, plums), ["Woke up", "…", "Plums.", "Went to sleep", "Woke up", "…", "Mirabelles."]);
    assert.deepEqual(t.lines(boo).map(text), t.a.log(plums).lines.map(text));
    assert.deepEqual(await about(t, boo), ["What shall we plant", "And for dinner"]);
    const [, , third] = sessions(t);
    assert.match(third!, /^[0-9a-f-]{36}$/);
    assert.match(got(t, "Which ones?").join(), /^Which ones\?\n!say Mirabelles\.\n\n\(You were asleep, and the user has come back to this conversation[^\n]*\)$/);
    assert.equal(got(t, "What happened before").length, 0);
    // (and the same after Agorable was closed in between)
    await sleeps(t, boo);
    await using u = await t.again();
    assert.deepEqual([await about(u, boo), u.a.live(boo).status], [["What shall we plant", "And for dinner"], "asleep"]);
    await talk(u, plums, "And where?", "By the wall.");
    assert.equal(sessions(u).at(-1), third);
});

test("with somebody awake in another one, that's put away first, and what was said waits for it", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    const soup = await talk(t, boo, "And for dinner?", "Soup.");
    t.a.write(soup, "!busy 60000");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(plums, "Which ones?\n!say Mirabelles.");
    const now = t.a.live(boo), line = t.lines(boo).at(-1)!;
    assert.deepEqual([now.status, now.line, now.waiting, now.chapter, line.text], ["starting", "Puts the other conversation away", [line.id], plums.split("/")[1], "Which ones?\n!say Mirabelles."]);
    await until(() => t.lines(boo).at(-1)!.text === "Mirabelles.");
    assert.equal(got(t, AWAY).length, 1);
    assert.equal(inside(t, soup).at(-1), "Went to sleep");
    assert.deepEqual(inside(t, plums).slice(-3), ["…", "Woke up", "Mirabelles."]);
    // (it was in one after the other, and never in both)
    const pids = t.entries("Boo").flatMap((e) => (e.args ? [] : e.pid ?? []));
    assert.ok(sessions(t).length === 3 && new Set(pids).size <= 3);
    await t.idle(boo);
    // (nobody has said anything there since it woke up: there's nothing to write down then)
    await sleeps(t, boo);
    t.a.wake(boo);
    await t.idle(boo);
    await talk(t, soup, "With what?", "Leeks.");
    assert.equal(got(t, AWAY).length, 1);
});

test("whoever comes back before that stays, and what was said elsewhere waits there", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    const soup = await talk(t, boo, "And for dinner?", "Soup.");
    t.a.write(plums, "Which ones?\n!say Mirabelles.");
    t.a.write(soup, "With what?\n!say Leeks.");
    await until(() => t.lines(boo).at(-1)!.text === "Leeks.");
    await t.idle(boo);
    assert.deepEqual([t.a.live(boo).chapter, sessions(t).length], [soup.split("/")[1], 2]);
    assert.equal(inside(t, plums).includes("Mirabelles."), false);
    await talk(t, plums, "Or not?", "Cherries.");
    assert.deepEqual(inside(t, plums).slice(-3), ["Woke up", "Mirabelles.", "Cherries."].slice(0, 3));
});

test("one that's only begun now is another one too, and the one that it's in is put away for that", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums."), soup = await talk(t, boo, "And for dinner?", "Soup.", true);
    assert.notEqual(soup, plums);
    assert.deepEqual([inside(t, plums), inside(t, soup)], [["Woke up", "…", "Plums.", "Went to sleep"], ["…", "Woke up", "Soup."]]);
    assert.deepEqual([sessions(t), got(t, AWAY).length], [[null, null], 1]);
});

test("one that its program has lost is told again, with what was done there", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?\n!sh echo seeds", "Plums.");
    await sleeps(t, boo);
    fs.rmSync(path.join(t.home, "journal.jsonl.sessions"));
    await talk(t, plums, "Which ones?", "Mirabelles.");
    const [told, ...more] = got(t, "What happened before");
    assert.equal(more.length, 0);
    for (const words of ["What shall we plant?", "You used Bash:", "seeds", "text: Plums.", "Which ones?"]) assert.ok(told!.includes(words), words);
    assert.deepEqual(inside(t, plums).slice(4), ["Woke up", "…", "Claude Code couldn't go on with this by itself, so it's told what was said", "Mirabelles."]);
    // (it's a new one of its program, and that's what it goes on with from then on)
    await sleeps(t, boo);
    await talk(t, plums, "And where?", "By the wall.");
    assert.deepEqual([got(t, "What happened before").length, sessions(t).slice(-2).map((s) => s === null)], [1, [true, false]]);
});

test("those from before there were any are there, with what wasn't read, and can be gone on with", async () => {
    const home = folder();
    before(home, { people: [{ id: "boo", name: "Boo" }], lines: { boo: OLD } });
    fs.writeFileSync(path.join(home, "seen.json"), JSON.stringify({ boo: at(50) }));
    await using t = await agora({ home });
    const [water, soil, plant] = (await all(t, "boo")).map((c) => chapterKey("boo", c.id));
    assert.deepEqual(await about(t, "boo"), ["Did you water them", "Fanny: The soil has come", "What should we plant this spring"]);
    assert.deepEqual(t.a.unread(), { boo: 2, [soil!]: 1 });
    assert.deepEqual(t.lines("boo").map(text), t.a.log(water!).lines.map(text));
    await talk(t, plant!, "Which ones?", "Mirabelles.");
    const [told] = got(t, "What happened before");
    assert.ok(told!.includes("What should we plant this spring?") && told!.includes("Plums.") && !told!.includes("soil") && !told!.includes("water"), told);
    assert.equal(inside(t, plant!).filter((l) => l.startsWith("Woke up")).at(-1), "Woke up");
});

test("what others write to somebody who's asleep is a part of the conversation in which that's read", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    const soup = await talk(t, boo, "And for dinner?", "Soup.");
    await sleeps(t, boo);
    const said = inside(t, soup), when = Date.now();
    t.a.post(boo, { from: "fanny", name: "Fanny", text: "The soil has come." });
    assert.deepEqual([t.a.live(boo).letters, inside(t, soup)], [["Fanny"], said]);
    assert.ok(t.news.some((n) => n.type === "assistant" && n.assistant.live.letters?.[0] === "Fanny"));
    await using u = await t.again();
    assert.deepEqual([u.a.live(boo).letters, inside(u, soup)], [["Fanny"], said]);
    await talk(u, plums, "Which ones?", "Mirabelles.");
    await until(() => got(u, "The soil has come.").length);
    assert.deepEqual([inside(u, plums).slice(4), inside(u, soup), u.a.live(boo).letters], [["The soil has come.", "Woke up", "…", "Mirabelles."], said, undefined]);
    const line = u.lines(boo).find((l) => l.letter)!;
    assert.ok(line.letter === "Fanny" && line.at >= when && line.at <= u.lines(boo).at(-4)!.at);
    // (and only once)
    await until(() => !u.a.home.mail(boo).length);
    await sleeps(u, boo);
    await talk(u, boo, "And now?", "Nothing.");
    assert.deepEqual([u.lines(boo).filter((l) => l.letter).length, got(u, "The soil has come.").length], [0, 1]);
});

test("what wasn't read in one is unread for as long as nobody has looked there", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    t.a.read(boo);
    await sleeps(t, boo);
    const soup = await talk(t, boo, "And for dinner?", "Soup.");
    assert.deepEqual(t.a.unread(), { [boo]: 1 });
    await talk(t, plums, "Which ones?", "Mirabelles.");
    assert.deepEqual(t.a.unread(), { [boo]: 1, [soup]: 1 });
    t.a.read(plums);
    assert.deepEqual([t.a.unread(), t.news.at(-1)], [{ [soup]: 1 }, { type: "read", where: boo }]);
    await sleeps(t, boo);
    await using u = await t.again();
    assert.deepEqual(u.a.unread(), { [soup]: 1 });
    u.a.read(soup);
    assert.deepEqual([u.a.unread(), u.news.at(-1)], [{}, { type: "read", where: soup }]);
    // (one that was all read stays that way when it's gone on with)
    await talk(u, soup, "With what?", "Leeks.");
    assert.deepEqual(u.a.unread(), { [boo]: 1 });
});

test("words are found in all of them, and it finds its own, wherever it is", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums, and more plums.");
    t.a.post(boo, { from: "fanny", name: "Fanny", text: "Plums need sun." });
    await until(() => got(t, "need sun").length);
    await t.idle(boo);
    await sleeps(t, boo);
    await talk(t, boo, "And for dinner?", "Soup with plums.");
    const wheres = (hits: { where: string; from: string; text: string }[]): string[] => hits.filter((h) => h.from !== "you").map((h) => `${h.where}: ${h.text}`);
    assert.deepEqual(wheres(await t.a.search("plums")), [`${boo}: Soup with plums.`, `${plums}: Plums need sun.`, `${plums}: Plums, and more plums.`]);
    assert.deepEqual(wheres(await t.a.search("plums", { where: plums })), wheres(await t.a.search("plums")));
    const found = (await t.a.findFor(boo, "plums")).split("\n").filter((l) => /^- (?!The user)/.test(l));
    assert.deepEqual(found, ["- You, in your conversation with the user, just now: Soup with plums.", "- Fanny, in another conversation of yours with the user, just now: Plums need sun.", "- You, in another conversation of yours with the user, just now: Plums, and more plums."]);
});

test("what they all say comes together, from whichever conversation that is, and as far back as one wants", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    const mail = await talk(t, pip, "Any mail?", "None.");
    await sleeps(t, boo);
    const soup = await talk(t, boo, "And for dinner?", "Soup."), all = (lines: Line[]): unknown[] => lines.map((l) => [l.from, l.text, l.in]);
    assert.deepEqual(all(t.a.snapshot().lines[AGORA]!), [[boo, "Plums.", plums], [pip, "None.", mail], [boo, "Soup.", soup]]);
    assert.deepEqual([all(t.a.earlier(AGORA, 2)), t.a.earlier(AGORA, 3)], [[[boo, "Plums.", plums]], []]);
    await t.a.dropChapter(plums);
    assert.deepEqual(t.news.filter((n) => n.type === "chapters" && n.gone).map((n) => (n as { gone: string }).gone), [plums]);
    assert.deepEqual(all(t.a.snapshot().lines[AGORA]!), [[pip, "None.", mail], [boo, "Soup.", soup]]);
});

test("one that's deleted is gone, and the others aren't", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    const soup = await talk(t, boo, "And for dinner?", "Soup."), has = (where: string): boolean => fs.existsSync(path.dirname(t.a.log(where).file)), dir = path.join(t.home, "assistants", boo, "chapters");
    assert.ok(has(plums) && has(soup));
    await t.a.dropChapter(plums);
    assert.deepEqual([await about(t, boo), t.a.live(boo).status, fs.existsSync(path.join(dir, plums.split("/")[1]!))], [["And for dinner"], "idle", false]);
    assert.throws(() => t.a.write(plums, "Hello?"), /isn't there any more/);
    assert.throws(() => t.a.write(`${boo}/../../other`, "Hello?"), /isn't there any more/);
    // (the one that it's in: it goes to sleep, and the next one is another)
    await t.a.dropChapter(soup);
    assert.deepEqual([await about(t, boo), t.a.live(boo).status, t.lines(boo), fs.existsSync(path.join(dir, soup.split("/")[1]!))], [[], "asleep", [], false]);
    assert.ok(t.news.some((n) => n.type === "chapter" && n.who === boo && !n.lines.length) && t.news.filter((n) => n.type === "chapters").length > 1);
    const leeks = await talk(t, boo, "And tomorrow?", "Leeks.");
    assert.deepEqual([await about(t, boo), leeks === soup], [["And tomorrow"], false]);
});

test("whoever was awake when this came goes on where they were, and what was said before that is there as well", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), own = path.join(t.home, "assistants", boo);
    await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    await talk(t, boo, "And for dinner?", "Soup.");
    t.a.write(boo, "!busy 1500\n!say With leeks.");
    await until(() => t.a.live(boo).status === "working");
    // (as the one before this has left it: all in one file, and nobody says which conversation that was)
    await using u = await t.next(() => {
        const ids = fs.readdirSync(path.join(own, "chapters"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(), awake = path.join(t.home, "awake.json"), up = JSON.parse(fs.readFileSync(awake, "utf8"));
        fs.writeFileSync(path.join(own, "talk.jsonl"), ids.map((c) => fs.readFileSync(path.join(own, "chapters", c, "talk.jsonl"), "utf8")).join(""));
        fs.rmSync(path.join(own, "chapters"), { recursive: true });
        delete up[boo].chapter;
        fs.writeFileSync(awake, JSON.stringify(up));
    });
    await until(() => u.lines(boo).some((l) => l.text === "With leeks."));
    await u.idle(boo);
    assert.deepEqual(await about(u, boo), ["And for dinner", "What shall we plant"]);
    assert.deepEqual([u.entries("Boo").filter((e) => e.args).length, u.lines(boo).filter((l) => l.from === "you").length], [2, 2], "it didn't begin again, and it's in the one that it was in");
    const plums = (await u.a.chaptersOf(boo))[1]!;
    u.a.write(`${boo}/${plums.id}`, "!say Mirabelles.");
    await until(() => inside(u, `${boo}/${plums.id}`).includes("Mirabelles."));
});

test("closed or replaced on the way from one to the other, it's in the one that the user wanted", async () => {
    await Promise.all(["again", "next"].map(async (how) => {
        const t = await agora(), boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
        await sleeps(t, boo);
        const soup = await talk(t, boo, "And for dinner?", "Soup.");
        t.a.write(soup, "!busy 60000");
        await until(() => t.a.live(boo).status === "working");
        t.a.write(plums, "Which ones?\n!say Mirabelles.");
        await using u = how === "again" ? await t.again() : await t.next();
        await until(() => inside(u, plums).includes("Mirabelles."));
        await u.idle(boo);
        assert.deepEqual([u.a.live(boo).chapter, inside(u, plums).filter((l) => l === "Mirabelles.").length, got(u, "Which ones?").length], [plums.split("/")[1], 1, 1], how);
        assert.ok(!inside(u, soup).includes("Mirabelles."));
    }));
});

test("the name that it's given stays, and until then it's what its program calls it", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?\n!title Trees for the garden", "Plums."), name = async (): Promise<string> => (await all(t, boo))[0]!.title;
    await until(async () => await name() === "Trees for the garden");
    // (what it calls itself isn't what this is about)
    await talk(t, plums, "Hm.\n!title Boo", "Yes?");
    assert.equal(await name(), "Trees for the garden");
    t.news.length = 0;
    t.a.renameChapter(plums, "  My trees ");
    t.a.renameChapter(plums, " ");
    assert.deepEqual([await name(), t.news], ["My trees", [{ type: "chapters", who: boo }]]);
    await talk(t, plums, "Hm.\n!title Fruit", "Yes.");
    assert.equal(await name(), "My trees");
});

test("whoever was cut off goes on with the same one, and it's told again when that's what cuts it off", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums."), kill = async (): Promise<void> => {
        process.kill(t.entries("Boo").findLast((e) => e.pid)!.pid!, "SIGKILL");
        await until(() => t.a.live(boo).status === "asleep");
    };
    await kill();
    assert.equal(await talk(t, boo, "Which ones?", "Mirabelles."), plums);
    assert.ok(sessions(t).at(-1));
    // (twice before it has done anything: it doesn't go on with that a third time, but it still knows what was said. And if that
    // doesn't help, it begins from its memory)
    await kill();
    for (const [n, has] of [[1, 0], [2, 1], [3, 0]] as const) {
        t.a.write(boo, `Hm.\n!busy 60000 ${n}`);
        await until(() => got(t, `60000 ${n}`).length);
        assert.equal(got(t, `60000 ${n}`)[0]!.includes("What happened before"), !!has, String(n));
        if (n < 3) await kill();
    }
    assert.equal(chapterKey(boo, t.a.live(boo).chapter!), plums);
});

test("it can look them up, call one something else, and have one deleted", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" }), plums = await talk(t, boo, "What shall we plant?\n!title Trees", "Plums.");
    await until(async () => (await about(t, boo))[0] === "Trees");
    await sleeps(t, boo);
    const soup = await talk(t, boo, "And for dinner?\n!title Dinner", "Soup."), day = new Date().toISOString().slice(0, 10), pips = await talk(t, pip, "What time is it?", "Late.");
    await until(async () => (await about(t, boo))[0] === "Dinner");
    const does = async (tool: string, args: object): Promise<string> => {
        const n = t.entries("Boo").filter((e) => e.tool === tool).length;
        t.a.write(boo, `!tool ${tool} ${JSON.stringify(args)}`);
        const { text = "" } = await until(() => t.entries("Boo").filter((e) => e.tool === tool)[n]);
        await until(() => t.a.live(boo).ask || t.a.live(boo).status === "idle");
        return text;
    };
    assert.equal(await does("look_up", { what: "conversations" }), `- Dinner (${soup}), ${day}, this one\n- Trees (${plums}), ${day}`);
    assert.match(await does("look_up", { what: plums }), /^Trees \(id: boo\/[\d-]+\), a conversation between the user and you\. With change:\n- title \(.*\): "Trees"$/);
    // (by what it's called, too. Its own are its own business)
    await does("change", { what: "Boo/trees", to: { title: "The garden" } });
    assert.deepEqual([await about(t, boo), t.lines(boo).at(-1)!.asked], [["Dinner", "The garden"], { what: "Rename a conversation with Boo", detail: "Name: The garden", here: true, answer: "unasked" }]);
    await does("change", { what: pips, to: { title: "The clock" } });
    const q = t.a.live(boo).ask!;
    assert.deepEqual([q.what, q.change], ["Rename a conversation with Pip", { before: "Name: What time is it? !say Late", after: "Name: The clock" }]);
    t.a.answer(boo, q.id, "no");
    await t.idle(boo);
    assert.match(await does("look_up", { what: "boo/nothing" }), /^There's nothing called "boo\/nothing"/);
    await does("remove", { what: plums });
    const gone = t.a.live(boo).ask!;
    assert.deepEqual([gone.what, gone.detail], ["Delete the conversation “The garden” with Boo", "It goes to the recycle bin"]);
    t.a.answer(boo, gone.id, "yes");
    await until(() => !fs.existsSync(t.a.chapters.folder(boo, plums.split("/")[1]!)));
    await t.idle(boo);
    assert.deepEqual([await about(t, boo), await about(t, pip)], [["Dinner"], ["What time is it"]]);
    // all of somebody's
    await does("remove", { what: "pip", only_messages: true });
    const both = t.a.live(boo).ask!;
    assert.equal(both.what, "Delete all conversations with Pip");
    t.a.answer(boo, both.id, "yes");
    await until(async () => !(await about(t, pip)).length);
    assert.deepEqual([t.a.live(pip).status, t.lines(pip), t.a.get(pip).name], ["asleep", [], "Pip"]);
});

test("what was said last is found in whichever of them that was", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    await talk(t, boo, "And for dinner?", "Soup.");
    await sleeps(t, boo);
    const last = (n: number): string[] => t.a.lastOf(boo, n).map((l) => (l.from === "you" ? l.text.split("\n")[0]! : l.text));
    assert.deepEqual([last(1), last(3), last(9)], [["Soup."], ["Plums.", "And for dinner?", "Soup."], ["What shall we plant?", "Plums.", "And for dinner?", "Soup."]]);
    await talk(t, plums, "Which ones?", "Mirabelles.");
    assert.deepEqual(last(3), ["Soup.", "Which ones?", "Mirabelles."]);
});

test("nothing is left of somebody who has left", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), plums = await talk(t, boo, "What shall we plant?", "Plums.");
    await sleeps(t, boo);
    const soup = await talk(t, boo, "And for dinner?", "Soup.");
    await talk(t, plums, "Which ones?", "Mirabelles.");
    assert.ok(soup in t.a.unread());
    await t.a.letGo(boo);
    assert.deepEqual([t.a.unread(), await t.a.search("plums"), fs.existsSync(path.join(t.home, "assistants", boo))], [{}, [], false]);
    assert.equal(t.a.hatch({ name: "Boo" }), boo);
    assert.deepEqual([await about(t, boo), t.lines(boo)], [[], []]);
});

});
