// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an assistant does at set times, whether it's awake by then or not, and whether Agorable was running or not.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { titleOf } from "../src/core/words.ts";
import { isTime, lasted, lastDue, nextDue, which } from "../src/shared/times.ts";
import type { Time } from "../src/shared/types.ts";
import { agora, until } from "./help.ts";

const DAY = 86_400_000, clock = (at: number): string => new Date(at).toTimeString().slice(0, 5);
/** Something for so many minutes ago. */
const ago = (minutes: number, what: string, id = "t1"): Time => ({ id, at: clock(Date.now() - minutes * 60_000), days: [], what });
type T = Awaited<ReturnType<typeof agora>>;
/** As if it had last been done that long ago. */
const since = (t: T, who: string, x: Time, days: number): void => t.a["isDone"](who, x, Date.now() - days * DAY);
const got = (t: T, who: string, what: string) => t.entries(who).filter((e) => e.got?.includes(what));

suite("times", { concurrency: 4 }, () => {

test("how long something has taken", () => {
    assert.deepEqual([-5, 0, 8999, 60_000, 245_000, 3_599_999, 3_600_000, 4_800_000, 90_000_000].map(lasted), ["0s", "0s", "8s", "1m 0s", "4m 5s", "59m 59s", "1h 0m", "1h 20m", "25h 0m"]);
});

test("when it was due last, and when it will be", () => {
    const at = (d: number, h: number, m = 0): number => new Date(2026, 11, d, h, m).getTime(), t = (days: number[], time = "08:00"): Time => ({ id: "t", at: time, days, what: "Look." });
    // (29 December 2026 is a Tuesday)
    assert.equal(lastDue(t([]), at(29, 9, 28)), at(29, 8));
    assert.equal(lastDue(t([]), at(29, 7, 59)), at(28, 8));
    assert.equal(lastDue(t([]), at(29, 8)), at(29, 8));
    assert.equal(lastDue(t([1, 5]), at(29, 9)), at(28, 8));
    assert.equal(lastDue(t([2]), at(29, 7)), at(22, 8), "a week ago");
    assert.equal(nextDue(t([]), at(29, 8)), at(30, 8));
    assert.equal(nextDue(t([2]), at(29, 9)), at(36, 8), "in a week");
    assert.equal(nextDue(t([0]), at(29, 9)), new Date(2027, 0, 3, 8).getTime());
    assert.deepEqual([[], [0, 1, 2, 3, 4, 5, 6], [5, 4, 3, 2, 1], [0, 6], [0], [5, 1, 0]].map((days) => which({ days })), ["every day", "every day", "on weekdays", "at weekends", "on Sunday", "on Monday, Friday and Sunday"]);
    assert.deepEqual(["8:00", "24:00", "08:60", ""].map((x) => isTime(t([], x))), [false, false, false, false]);
    assert.ok(!isTime({ ...t([]), what: " " }) && !isTime(t([7])) && isTime(t([0, 6], "23:59")));
});

test("somebody asleep wakes up for it, once, and it isn't the user who wrote", async () => {
    await using t = await agora();
    const x = ago(1, "!say Nothing new today."), boo = t.a.hatch({ name: "Boo", first: "Not this", times: [x] });
    // it has only just been set: what's due begins the next time
    t.a.clock();
    assert.equal(t.a.live(boo).status, "asleep");
    since(t, boo, x, 1);
    t.a.clock();
    t.a.clock();
    await until(() => t.lines(boo).some((l) => l.text === "Nothing new today."));
    await t.idle(boo);
    t.a.clock();
    assert.equal(got(t, "Boo", "Nothing new today.").length, 1);
    assert.equal(got(t, "Boo", "Not this").length, 0, "that's for when it starts with Agorable");
    assert.match(got(t, "Boo", "Nothing new")[0]!.got!, new RegExp(`\\(Set for ${x.at}, every day\\. Nobody wrote this just now`));
    assert.deepEqual(t.lines(boo).slice(0, 2).map((l) => [l.from, l.turn, l.time]), [["app", "up", undefined], ["app", undefined, x.at]]);
    assert.equal(t.a.snapshot().unread[boo], 1, "only the answer is news");
    assert.deepEqual((await t.a.chaptersOf(boo)).map((c) => c.title), [titleOf(x.what)], "that's what it is about");
});

test("missed for days, it's done once when Agorable is back; and one after the other", async () => {
    const t = await agora(), early = ago(180, "!say Early.", "early"), late = ago(90, "!say Late.", "late"), boo = t.a.hatch({ name: "Boo", times: [late, early] });
    for (const x of [early, late]) since(t, boo, x, 9);
    await using u = await t.again();
    await until(() => u.lines(boo).some((l) => l.text === "Late."));
    await u.idle(boo);
    assert.deepEqual(u.lines(boo).flatMap((l) => (l.from === boo ? [l.text] : [])), ["Early.", "Late."]);
    assert.equal(u.entries("Boo").filter((e) => e.args).length, 1, "started once");
    assert.match(got(u, "Boo", "Early.")[0]!.got!, /Agorable wasn't running then/);
    // and not once more after another restart
    await using v = await u.again();
    await v.idle(boo);
    v.a.clock();
    assert.equal(got(v, "Boo", "Early.").length, 1);
});

test("in the middle of something, it waits for its turn", async () => {
    await using t = await agora();
    const x = ago(1, "!say On time."), boo = t.a.hatch({ name: "Boo", times: [x] });
    t.a.write(boo, "!busy 1500\n!say Done with that.");
    await until(() => t.a.live(boo).status === "working");
    since(t, boo, x, 1);
    t.a.clock();
    await until(() => t.lines(boo).some((l) => l.text === "On time."));
    const said = t.lines(boo).flatMap((l) => (l.from === boo ? [l.text] : []));
    assert.ok(said.includes("Done with that."), said.join(" | "));
    assert.equal(t.entries("Boo").filter((e) => e.args).length, 1, "it wasn't started twice");
});

test("another hour counts from now on, and nobody who's gone is woken up", async () => {
    await using t = await agora();
    const x = ago(60, "Look."), boo = t.a.hatch({ name: "Boo", times: [x] });
    since(t, boo, x, 1);
    t.a.change(boo, { times: [{ ...x, at: clock(Date.now() - 120_000) }] });
    t.a.clock();
    assert.equal(t.a.live(boo).status, "asleep", "it's for tomorrow");
    // (other words for the same hour: what's due is still due)
    since(t, boo, x, 1);
    t.a.change(boo, { times: [{ ...t.a.get(boo).times[0]!, what: "!say Other words." }] });
    t.a.clock();
    await until(() => t.lines(boo).some((l) => l.text === "Other words."));
    assert.throws(() => t.a.change(boo, { times: [{ ...x, what: "" }] }), /needs an hour/);
    t.a.change(boo, { times: [] });
    assert.deepEqual(t.a.home.done(), {});
    // what's set isn't in a file that it may write in
    assert.ok(t.a.home.guarded.some((f) => f.endsWith("times.json")) && t.a.home.guarded.some((f) => f.endsWith("allowed.json")));
});

});
