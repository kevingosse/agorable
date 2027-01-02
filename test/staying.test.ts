// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Agorable goes away, and those who are awake don't: when a newer version takes its place, and when it crashes.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as net from "node:net";
import * as path from "node:path";
import { suite, test } from "node:test";
import { keeper } from "../src/core/keeper.ts";
import { KEPT } from "../src/core/session.ts";
import { SPEAKS, Terminals } from "../src/core/terminals.ts";
import { crashing } from "./crashing.ts";
import { agora, folder, keeperWith, port, runs, until } from "./help.ts";

/** How often its program was started. */
const starts = (t: Awaited<ReturnType<typeof agora>>, name: string): number => t.entries(name).filter((e) => e.args).length;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

suite("staying", { concurrency: 4 }, () => {

test("when Agorable is replaced, everybody goes on with what they were at, and nobody hears of it", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), obol = t.a.hatch({ name: "Obol" });
    t.a.write(boo, "!say Here.");
    t.a.write(obol, "!say Here too.");
    await Promise.all([boo, obol].map(t.idle));
    t.a.write(boo, "!busy 2500\n!say Done.");
    await until(() => t.a.live(boo).status === "working");
    const chat = t.a.chats.begin("!text Hello.");
    await t.idle(`chat:${chat}`);
    const lines = [boo, obol, `chat:${chat}`].map((w) => t.lines(w).length);
    await using u = await t.next();
    assert.equal(u.a.live(boo).status, "working");
    assert.equal(u.a.live(boo).line, "Wait a little");
    assert.deepEqual([boo, obol, `chat:${chat}`].map((w) => u.lines(w).length), lines);
    await until(() => u.lines(boo).at(-1)!.text === "Done.");
    await u.idle(boo);
    // they're there as before
    u.a.write(obol, "!say Still here.");
    await until(() => u.lines(obol).at(-1)!.text === "Still here.");
    u.a.chats.write(chat, "!text And again.");
    await until(() => u.lines(`chat:${chat}`).at(-1)!.text === "And again.");
    assert.deepEqual([starts(u, "Boo"), starts(u, "Obol")], [1, 1]);
    assert.ok(![...u.entries("Boo"), ...u.entries("Obol")].some((e) => /restarted/.test(e.got ?? "")));
});

test("what's asked while there's no Agorable waits for the next one", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say One.");
    await t.idle(boo);
    t.a.write(boo, "!busy 300\n!say Two.\n!say Three.");
    await until(() => t.a.live(boo).status === "working");
    await using u = await t.next(() => wait(1500));
    await until(() => u.lines(boo).at(-1)!.text === "Three.");
    assert.deepEqual(u.lines(boo).filter((l) => l.from === boo).map((l) => l.text), ["One.", "Two.", "Three."]);
    await u.idle(boo);
    assert.equal(starts(u, "Boo"), 1);
});

test("when it crashes, too", async () => {
    const c = await crashing(), boo = await c.does((t) => t.a.hatch({ name: "Boo" }));
    await c.does(async (t, boo) => { t.a.write(boo, "!say Here."); await t.idle(boo); t.a.write(boo, "!busy 1500\n!say Done."); }, boo);
    await until(() => c.does((t, boo) => t.a.live(boo).status === "working", boo));
    await c.crash();
    await using u = await agora({ home: c.home });
    assert.equal(u.a.live(boo).status, "working");
    await until(() => u.lines(boo).at(-1)!.text === "Done.");
    await u.idle(boo);
    assert.equal(starts(u, "Boo"), 1);
    assert.deepEqual(u.lines(boo).map((l) => l.text), ["Woke up", "!say Here.", "Here.", "!busy 1500\n!say Done.", "Done."]);
});

test("if nobody comes, they all end, and go on where they were the next time", async () => {
    const t = await agora({ stays: 700 }), boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    const { pid } = t.entries("Boo").find((e) => e.pid)!, keeper = t.keeper();
    assert.ok(runs(pid!) && runs(keeper));
    await using u = await t.next(() => until(() => !runs(keeper)));
    assert.ok(!runs(pid!));
    await u.idle(boo);
    assert.equal(u.lines(boo).at(-1)!.text, "Woke up");
    assert.ok(u.entries("Boo").filter((e) => e.args)[1]!.args!.includes("--resume"));
});

test("when it's quit, nobody goes on", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    const { pid } = t.entries("Boo").find((e) => e.pid)!, keeper = t.keeper();
    await t.a.close();
    await until(() => !runs(pid!) && !runs(keeper), 5000);
    assert.equal(t.keeper(), 0);
});

test("a question that was open is still there, and its answer gets to whoever asked", async () => {
    const t = await agora(), hook = t.a.hatch({ name: "Hook", permissions: "ask" }), menu = t.a.hatch({ name: "Menu" }), other = t.a.hatch({ name: "Other", permissions: "ask" });
    t.a.write(hook, "!run make cake\n!say Baked.");
    t.a.write(menu, "!menu Red,Green,Blue");
    t.a.write(other, "!run make tea");
    await until(() => [hook, other].every((id) => t.a.live(id).ask) && t.a.live(menu).needs === "terminal");
    const before = t.lines(hook).length;
    await using u = await t.next(() => wait(300));
    const ask = async (id: string) => (await until(() => u.a.live(id).ask));
    assert.deepEqual([(await ask(hook)).what, (await ask(hook)).detail], ["Run a command", "make cake"]);
    assert.equal(u.lines(hook).length, before);
    u.a.answer(hook, (await ask(hook)).id, "yes");
    await until(() => u.lines(hook).at(-1)!.text === "Baked.");
    assert.deepEqual((({ ran, by, behavior }) => [ran, by, behavior])(u.entries("Hook").find((e) => e.ran)!), ["make cake", "hook", "allow"]);
    await until(() => u.a.live(menu).needs === "terminal");
    for (const key of ["\x1b[B", "\r"]) u.a.input(menu, key);
    await until(() => u.entries("Menu").some((e) => e.chose));
    assert.match(u.entries("Menu").find((e) => e.chose)!.chose!, /Green/);
    u.a.answer(other, (await ask(other)).id, "no");
    assert.equal((await until(() => u.entries("Other").find((e) => e.ran))).behavior, "deny");
});

test("so is what it asked for in Agorable", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), obol = t.a.hatch({ name: "Obol" });
    t.a.write(boo, `!tool wake ${JSON.stringify({ who: "Obol", message: "Tea is ready" })}\n!tool make_room ${JSON.stringify({ name: "Kitchen", about: "Tea" })}`);
    const asks = (x: typeof t): string[] => [x.a.live(boo).ask?.what ?? ""];
    await until(() => asks(t)[0] === "Wake Obol up");
    await until(() => t.entries("Boo").filter((e) => e.tool).length === 2);
    await using u = await t.next();
    await until(() => asks(u)[0] === "Wake Obol up");
    assert.equal(u.a.live(boo).ask!.detail, "Tea is ready");
    u.a.answer(boo, u.a.live(boo).ask!.id, "yes");
    await until(() => u.a.live(obol).status !== "asleep");
    const room = await until(() => u.a.live(boo).ask);
    assert.match(room.what, /Kitchen/);
    u.a.answer(boo, room.id, "yes");
    await until(() => u.a.snapshot().rooms.some((r) => r.name === "Kitchen" && r.about === "Tea"));
    await until(() => u.entries("Boo").some((e) => /The user agreed: Obol is waking up/.test(e.got ?? "")) && u.entries("Boo").some((e) => /The user agreed to this/.test(e.got ?? "")));
});

test("what was on its way gets there, once", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), obol = t.a.hatch({ name: "Obol" });
    t.a.write(boo, "!say Here.");
    t.a.write(obol, "!say Here.");
    await Promise.all([boo, obol].map(t.idle));
    // it waits until that's over, and what the other one wrote doesn't
    t.a.write(boo, "!busy 1500");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(boo, "!say First.");
    t.a.write(boo, "!say Second.");
    t.a.write(obol, `!tool send ${JSON.stringify({ to: "Boo", text: "Cake?" })}`);
    await until(() => t.entries("Obol").some((e) => e.tool === "send"));
    // and this is typed as Agorable goes
    t.a.write(obol, "!say Third.");
    await using u = await t.next();
    await until(() => u.lines(boo).at(-1)!.text === "Second." && u.lines(obol).at(-1)!.text === "Third.");
    await Promise.all([boo, obol].map(u.idle));
    await wait(1200);
    for (const [who, what] of [["Boo", "!say First."], ["Boo", "!say Second."], ["Boo", "Cake?"], ["Obol", "!say Third."]] as const) assert.equal(u.entries(who).filter((e) => e.got?.includes(what)).length, 1, what);
    assert.equal(u.lines(boo).filter((l) => l.from === boo).length, 3);
});

test("whoever ended meanwhile did so as if somebody had been there", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), obol = t.a.hatch({ name: "Obol" });
    for (const id of [boo, obol]) t.a.write(id, "!say Here.");
    await Promise.all([boo, obol].map(t.idle));
    const { pid } = t.entries("Boo").find((e) => e.pid)!;
    await using u = await t.next(async () => { process.kill(pid!); await wait(500); });
    await until(() => u.a.live(boo).status === "asleep");
    assert.match(u.lines(boo).at(-1)!.text, /^Claude Code ended by itself/);
    assert.equal(u.a.live(obol).status, "idle");
    u.a.write(boo, "!say Back.");
    await until(() => u.lines(boo).at(-1)!.text === "Back.");
    assert.ok(u.entries("Boo").filter((e) => e.args)[1]!.args!.includes("--resume"));
});

test("whatever is known of a session is kept, or there's a reason why it isn't", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    const s = (t.a as unknown as { awake: Map<string, object> }).awake.get(boo)!, NOT = Object.entries({
        "it's kept in another way": "key tools may theirs asks",
        "it's what a session is made of, each time": "who harness terminal doors trust link served spoken screen anew lends clock keeping",
        "only one that's there and that goes on is kept": "ready ended stopping ending leaving",
        "it's what's going on at this moment, and that's waited for, or it begins again": "reading typing pumping watching choosing holds later",
        "that's seen again on its screen": "setting frozen lately about gone",
        "they can say again that they'd like to sign in": "elsewhere",
        "that was a moment ago": "typed",
        "it's put together again where that's needed": "brought",
    }).flatMap(([, names]) => names.split(" "));
    assert.deepEqual(Object.keys(s).filter((k) => !KEPT.includes(k) && !NOT.includes(k)), []);
    assert.deepEqual([...KEPT, ...NOT].filter((k) => !(k in s) || KEPT.includes(k) && NOT.includes(k)), []);
});

/** Where Agorable says that it is. */
const door = (home: string): string => (JSON.parse(fs.readFileSync(path.join(home, "door.json"), "utf8")) as { url: string }).url;

test("when the process that holds them ends, they can all go on where they were, and Agorable is where it was", async () => {
    const t = await agora(), boo = t.a.hatch({ name: "Boo" }), keeper = t.keeper(), url = door(t.home);
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    process.kill(keeper, "SIGKILL");
    await until(() => t.a.live(boo).status === "asleep" && runs(t.keeper()));
    assert.match(t.lines(boo).at(-1)!.text, /^The process that holds the terminals ended/);
    t.a.write(boo, "!say Back.");
    await until(() => t.lines(boo).at(-1)!.text === "Back.");
    await t.idle(boo);
    assert.ok(t.entries("Boo").filter((e) => e.args)[1]!.args!.includes("--resume"));
    // (and the next Agorable finds everything in the new one)
    await using u = await t.next();
    u.a.write(boo, "!say Still here.");
    await until(() => u.lines(boo).at(-1)!.text === "Still here.");
    assert.deepEqual([starts(u, "Boo"), door(u.home)], [2, url]);
});

test("what's cut off when that process ends is no message, and no trouble either", async () => {
    const home = folder(), file = path.join(home, "keeper.json"), at = process.platform === "win32" ? `\\\\.\\pipe\\agorable-test-${process.pid}-torn` : path.join(home, "torn.sock");
    const hello = { t: "hello", speaks: SPEAKS, made: "it", pid: 0, url: "", open: [], notes: {} }, server = net.createServer((s) => s.on("error", () => {}).once("data", () => s.end(`${JSON.stringify(hello)}\n{"t":"trouble","text":"half of i`)));
    await new Promise<void>((done) => server.listen(at, done));
    fs.writeFileSync(file, JSON.stringify({ at, secret: "s", made: "it" }));
    const told: string[] = [], way = keeper({ file, made: "it", start: () => Promise.reject(new Error("There is one.")), trouble: (what) => told.push(what) });
    let over = false;
    way.lost(() => { over = true; });
    try { await until(() => over); } finally { server.close(); }
    assert.deepEqual(told, ["The process that holds the terminals ended by itself."]);
});

test("a program that hasn't asked anything for a while is still heard", async () => {
    await using t = await agora();
    let said = "", closed = false;
    const s = net.connect(Number(new URL(door(t.home)).port), "127.0.0.1").on("data", (d) => { said += String(d); }).on("close", () => { closed = true; }), asks = async (): Promise<void> => {
        const n = said.split("HTTP/1.1 ").length;
        s.write("POST /do/ready HTTP/1.1\r\nHost: here\r\nContent-Length: 2\r\n\r\n{}");
        await until(() => said.split("HTTP/1.1 ").length > n);
    };
    await asks();
    await wait(6500);
    assert.ok(!closed);
    await asks();
    s.destroy();
});

/** One where only the Agorable that has started it knows how it speaks. */
const other = (): string => keeperWith("speaks: SPEAKS", "speaks: globalThis.met ? 0 : (globalThis.met = SPEAKS)");

test("a newer version goes on with the process that holds them, for as long as somebody's in there", async () => {
    const t = await agora({ keeper: { made: "older" } }), boo = t.a.hatch({ name: "Boo" }), keeper = t.keeper(), url = door(t.home);
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    await t.a.handOver(null, { "": null });
    const u = await agora({ home: t.home, keeper: { made: "newer" } });
    assert.deepEqual(u.a.like, { "": null });
    u.a.write(boo, "!say Still here.");
    await until(() => u.lines(boo).at(-1)!.text === "Still here.");
    assert.deepEqual([u.keeper(), starts(u, "Boo")], [keeper, 1]);
    // nobody's in there now, so it's the newer version's turn
    u.a.stop(boo);
    await until(() => u.a.live(boo).status === "asleep");
    await u.a.handOver();
    await using v = await agora({ home: t.home, keeper: { made: "newer" } });
    assert.equal(v.a.like, null);
    assert.notEqual(v.keeper(), keeper);
    assert.ok(!runs(keeper));
    // (somebody outside of Agorable may know that)
    assert.equal(door(v.home), url);
    v.a.write(boo, "!say Back.");
    await until(() => v.lines(boo).at(-1)!.text === "Back.");
});

test("one that speaks in another way ends, with everybody in there, and they go on where they were", async () => {
    const t = await agora({ keeper: { script: other() } }), boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    const { pid } = t.entries("Boo").find((e) => e.pid)!, keeper = t.keeper();
    assert.ok(pid && runs(keeper));
    await t.a.handOver();
    await using u = await agora({ home: t.home });
    assert.ok(!runs(keeper) && !runs(pid));
    await u.idle(boo);
    assert.ok(u.entries("Boo").filter((e) => e.args)[1]!.args!.includes("--resume"));
    u.a.write(boo, "!say Back.");
    await until(() => u.lines(boo).at(-1)!.text === "Back.");
});

test("what's noted about somebody and can't be read is no reason not to start: they go on where they were", async () => {
    const t = await agora(), all = ["Boo", "Obol", "Koji"].map((name) => t.a.hatch({ name })), chat = t.a.chats.begin("!text Here.", [], {});
    for (const id of all) t.a.write(id, "!say Here.");
    await Promise.all([...all, `chat:${chat}`].map(t.idle));
    const pids = t.entries().flatMap((e) => e.pid ?? []);
    await using u = await t.next(async () => {
        const x = new Terminals(() => port({ home: t.home })), { notes } = await x.there;
        for (const [id, note] of Object.entries(notes)) {
            const n = JSON.parse(note) as { where?: string };
            if (n.where) x.note(id, n.where === all[0] ? "{" : JSON.stringify({ ...n, ...(n.where === all[1] ? { as: 0 } : { is: {} }) }));
        }
        await x.leave();
    });
    await Promise.all(all.map(u.idle));
    assert.deepEqual(pids.filter(runs), []);
    for (const id of all) u.a.write(id, "!say Back.");
    u.a.chats.write(chat, "!text Back.");
    await until(() => [...all, `chat:${chat}`].every((w) => u.lines(w).at(-1)!.text === "Back."));
    for (const name of ["Boo", "Obol", "Koji"]) assert.ok(u.entries(name).filter((e) => e.args)[1]!.args!.includes("--resume"), name);
    for (const id of all) assert.deepEqual(u.lines(id).map((l) => l.text), ["Woke up", "!say Here.", "Here.", "Woke up", "!say Back.", "Back."]);
});

test("whoever had only just begun begins again, and it's no trouble to anybody", async () => {
    const t = await agora({ env: { PRETEND_QUESTION: "1" } }), boo = t.a.hatch({ name: "Boo" });
    t.a.wake(boo);
    await until(() => t.a.live(boo).needs === "terminal");
    const keeper = t.keeper();
    await using u = await t.next();
    assert.equal(u.keeper(), keeper);
    await until(() => u.a.live(boo).needs === "terminal");
    // (one that has just come up may not listen yet)
    await wait(400);
    u.a.input(boo, "\r");
    await u.idle(boo);
    assert.equal(u.entries("Boo").filter((e) => e.args).length, 1);
});

});
