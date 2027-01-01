// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The process that holds all the terminals: what happens to one of them isn't felt by the others. And the programs in there that have
// none: what they say isn't lost.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { byLine, bySize } from "../src/core/running.ts";
import { Terminals } from "../src/core/terminals.ts";
import type { FromHost, Port } from "../src/core/terminals.ts";
import { bare } from "../src/host/bare.ts";
import { folder, manyEnds, port, remove, run, runs, until } from "./help.ts";

test("however one of them ends, the others go on", () => manyEnds(() => port()));

test("one that's ended is told, so it has the time to end what it has started", async () => {
    const t = new Terminals(() => port()), dir = folder(), file = path.join(dir, "told");
    try {
        const one = run(t, "one", `process.on("SIGHUP", () => { require("fs").writeFileSync(${JSON.stringify(file)}, "yes"); process.exit(0); }); console.log("here"); setInterval(() => {}, 1000)`);
        await one.shows("here");
        one.at.kill();
        await until(() => one.ended && fs.existsSync(file));
    } finally { await t.close(); await remove(dir); }
});

test("one that ends by itself leaves nothing behind, and one that can't be started says so", { skip: process.platform !== "win32" }, async () => {
    const p = port(), t = new Terminals(() => p), below = (): number => Number(execFileSync("powershell", ["-NoProfile", "-Command", `@(Get-CimInstance Win32_Process -Filter 'ParentProcessId=${p.pid()}').Count`], { encoding: "utf8" }));
    try {
        const stays = run(t, "stays", "console.log('here'); setInterval(() => {}, 1000)");
        await stays.shows("here");
        const before = below(), all = [1, 2, 3].map((n) => run(t, String(n), "console.log('here')"));
        await until(() => all.every((x) => x.ended));
        await until(() => below() === before);
        const nowhere = { ended: false, why: "" };
        t.start("nowhere", { file: process.execPath, args: [], cwd: "C:/no/such/folder", env: {} }, { data: () => {}, title: () => {}, exit: (_, why) => { nowhere.ended = true; nowhere.why = why ?? ""; } });
        await until(() => nowhere.ended);
        assert.match(nowhere.why, /couldn't be started/);
        assert.equal(stays.ended, false);
    } finally { await t.close(); }
});

test("whatever was still starting when it all closes doesn't go on by itself", async () => {
    const dir = folder(), pids = (): number[] => fs.readdirSync(dir).map(Number), runs = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
    try {
        await Promise.all([0, 60, 100, 200, 300].map(async (ms) => {
            const p = port();
            p.post({ t: "look", id: "nobody", q: 1 });
            await new Promise<void>((r) => p.listen(() => r()));   // (it's there)
            p.post({ t: "open", id: "one", launch: { file: process.execPath, args: ["-e", `require("fs").writeFileSync(${JSON.stringify(dir)} + "/" + process.pid, ""); setInterval(() => {}, 1000)`], cwd: dir, env: process.env as Record<string, string> }, cols: 80, rows: 30 });
            await new Promise((r) => setTimeout(r, ms));
            const over = new Promise<void>((r) => p.lost(() => r()));
            p.post({ t: "close" });
            await over;
        }));
        await new Promise((r) => setTimeout(r, 1000));
        assert.deepEqual(pids().filter(runs), []);
    } finally { for (const pid of pids()) if (runs(pid)) process.kill(pid); await remove(dir); }
});

test("what a shell was just starting doesn't go on without it", { skip: process.platform !== "win32" }, async () => {
    const dir = folder(), t = new Terminals(() => port()), pids = (): number[] => fs.readdirSync(dir).map(Number).filter(Boolean), runs = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
    fs.writeFileSync(path.join(dir, "stays.js"), `require("fs").writeFileSync(${JSON.stringify(dir)} + "/" + process.pid, ""); setInterval(() => {}, 1000)`);
    fs.writeFileSync(path.join(dir, "stays.cmd"), `@"${process.execPath}" "${path.join(dir, "stays.js")}"\r\n`);
    try {
        let over = 0;
        const start = (id: string) => t.start(id, { file: path.join(dir, "stays.cmd"), args: [], cwd: dir, env: process.env as Record<string, string> }, { data: () => {}, title: () => {}, exit: () => { over++; } });
        start("before").kill();
        await until(() => over === 1);
        // (nobody can say when that moment is, so it's tried many times)
        await Promise.all(Array.from({ length: 40 }, async (_, i) => { const one = start(String(i)); await new Promise((r) => setTimeout(r, i * 4)); one.kill(); }));
        await until(() => over === 41);
        await new Promise((r) => setTimeout(r, 1000));
        assert.deepEqual(pids().filter(runs), []);
    } finally { for (const pid of pids()) if (runs(pid)) process.kill(pid); await t.close(); await remove(dir); }
});

test("when they're all lost, that's said, and the next one is there again", async () => {
    const made: Port[] = [], t = new Terminals(() => { const p = port(); made.push(p); return p; });
    try {
        const one = run(t, "one", "console.log('here'); setInterval(() => {}, 1000)");
        await one.shows("here");
        made[0]!.close();
        await until(() => one.ended);
        assert.match(one.why, /ended/);
        assert.equal(await one.at.look(), "");
        one.at.write("nobody gets this");
        const two = run(t, "two", "console.log('here again'); setInterval(() => {}, 1000)");
        await two.shows("here again");
        assert.equal(made.length, 2);
    } finally { await t.close(); }
});

// ---------- those that have none ----------

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** One that says back what it's told, and what became of it. sized: it says how long each of its messages is, and wants to know that too. */
function speaks(t: Terminals, how: "begins" | "goes on" = "begins", sized?: true) {
    const js = sized ? 'const say = (m) => process.stdout.write(`Content-Length: ${Buffer.byteLength(m)}\\r\\n\\r\\n${m}`); let all = Buffer.alloc(0); console.error("cold in here"); say(String(process.pid)); process.stdin.on("data", (d) => { all = Buffer.concat([all, d]); for (let at; (at = all.indexOf("\\r\\n\\r\\n")) >= 0;) { const end = at + 4 + Number(all.toString("utf8", 15, at)); if (all.length < end) return; const m = all.toString("utf8", at + 4, end); all = all.subarray(end); if (m === "die") process.exit(3); say("got " + m); } }).on("end", () => process.exit(0));'
        : 'const { createInterface } = require("readline"); console.error("cold in here"); console.log(process.pid); createInterface({ input: process.stdin }).on("line", (l) => { if (l === "die") process.exit(3); console.log("got " + l); }).on("close", () => process.exit(0));';
    const said: string[] = [], it = { said, over: null as [number | null, string | undefined] | null }, hears = { line: (l: string, aside: boolean) => { said.push(aside ? `(${l})` : l); }, over: (code: number | null, why?: string) => { it.over = [code, why]; } };
    return Object.assign(it, { at: how === "goes on" ? t.goesOn("one")(hears) : t.speaks("one", { file: process.execPath, args: ["-e", js], cwd: import.meta.dirname, env: process.env as Record<string, string>, ...(sized ? { sized } : {}) }, hears) });
}

/** Several that come one after the other, and find the same process there. */
async function inTurn(does: (next: () => Promise<Terminals>) => Promise<void>): Promise<void> {
    const home = folder(), all: Terminals[] = [];
    try { await does(async () => { const t = new Terminals(() => port({ home })); all.push(t); await t.there; return t; }); } finally { await Promise.all(all.map((t) => t.close())); await remove(home); }
}

for (const sized of [undefined, true] as const) test(`one without a terminal goes on by itself, and whoever comes next hears all that wasn't in what was noted, once${sized ? ", also when it says how long that is" : ""}`, () => inTurn(async (comes) => {
    const first = await comes(), one = speaks(first, "begins", sized), d = sized ? "d\n\nd é\n" : "d é";
    one.at.write("a");
    await until(() => one.said.includes("got a"));
    const pid = Number(one.said.find((l) => Number(l)));
    first.note("its", "a", one.at.heard);
    one.at.write("b");
    await until(() => one.said.includes("got b"));
    one.at.write("c");
    await first.leave();
    await wait(300);
    const next = await comes(), { open, notes } = await next.there, two = speaks(next, "goes on");
    assert.deepEqual([open, notes], [[{ id: "one" }], { its: "a" }]);
    await until(() => two.said.includes("got c"));
    two.at.write(d);
    await until(() => two.said.includes(`got ${d}`));
    assert.deepEqual(two.said, ["got b", "got c", `got ${d}`]);
    assert.ok(runs(pid));
    two.at.write("die");
    await until(() => two.over);
    assert.deepEqual([two.over, runs(pid)], [[3, undefined], false]);
}));

test("what comes line by line: in whatever pieces, however long one is, and also when something goes wrong with another one", async () => {
    const told = ["one", "é — 🍰", `${"x".repeat(30_000)}é`, "  two"], all = Buffer.from(`${told.join("\n")}\r\n\n \nthe rest`);
    const heard = async (pieces: Buffer[], ...rest: [((l: string) => void)?]): Promise<string[]> => { const s = new PassThrough(), got: string[] = [], over = new Promise((r) => s.on("end", r)); byLine(s, (l) => got.push(l), ...rest); for (const p of pieces) { s.write(p); await new Promise(setImmediate); } s.end(); await over; return got; };
    for (const n of [1, 7, 4096, all.length]) assert.deepEqual(await heard(Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.subarray(i * n, (i + 1) * n))), [...told, "the rest"], String(n));
    const rest: string[] = [];
    assert.deepEqual([await heard([all], (l) => rest.push(l)), rest], [told, ["the rest"]]);
    // (60 MB: if all that's there was looked through again with each piece, that would take many seconds of what it has to think with)
    const s = new PassThrough(), piece = Buffer.alloc(65_536, "x");
    let long = 0;
    byLine(s, (l) => { long = l.length; });
    await new Promise(setImmediate);
    const began = process.cpuUsage();
    for (let i = 0; i < 960; i++) s.write(piece);
    s.write("\n");
    const { user, system } = process.cpuUsage(began);
    assert.equal(long, 960 * 65_536);
    assert.ok(user + system < 2_000_000, `${Math.round((user + system) / 1000)} ms`);
    const js = `import { PassThrough } from "node:stream"; import { byLine, bySize } from ${JSON.stringify(new URL("../src/core/running.ts", import.meta.url).href)}; const of = (m) => "Content-Length: " + m.length + "\\r\\n\\r\\n" + m, all = ["one", "two", "three"];
        process.on("uncaughtException", (err) => console.log(err.message)); for (const [by, m] of [[byLine, (l) => l + "\\n"], [bySize, of]]) { const s = new PassThrough(); by(s, (l) => { if (l === "two") throw new Error("Two is wrong."); console.log(l); }); s.write(all.map(m).join("")); s.end(m("four")); }`;
    assert.deepEqual(execFileSync(process.execPath, ["--input-type=module", "-e", js], { encoding: "utf8" }).trim().split(/\r?\n/).sort(), ["Two is wrong.", "Two is wrong.", "four", "four", "one", "one", "three", "three"]);
});

test("one that says how long each message is: whatever is in them, and in whatever pieces they come", async () => {
    const of = (...all: string[]): Buffer => Buffer.concat(all.map((m) => Buffer.from(`Content-Length: ${Buffer.byteLength(m)}\r\n\r\n${m}`))), told = ["one", "two\n\r\n\r\nlines", "é — 🍰", `${"x".repeat(30_000)}é`, "Content-Length: 5\r\n\r\nin there"], all = of(...told);
    const heard = async (...pieces: Buffer[]): Promise<string[]> => { const s = new PassThrough(), got: string[] = [], over = new Promise((r) => s.on("end", r)); bySize(s, (m) => got.push(m)); for (const p of pieces) { s.write(p); await new Promise(setImmediate); } s.end(); await over; return got; };
    for (const n of [1, 7, 4096, all.length]) assert.deepEqual(await heard(...Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.subarray(i * n, (i + 1) * n))), told, String(n));
    assert.deepEqual(await heard(Buffer.from("content-length:3\r\nContent-Type: application/json\r\n\r\nyes"), of("", "no"), Buffer.from("It can't go on:\n  no room\n")), ["yes", "no", "It can't go on:", "  no room"], "what it says at its end, and that's no message, is heard too");
});

test("one that ended meanwhile says all it had to say first, and one that nobody takes ends", () => inTurn(async (comes) => {
    const first = await comes(), one = speaks(first);
    await until(() => one.said.length === 2);
    first.note("its", "", one.at.heard);
    one.at.write("a");
    one.at.write("die");
    await first.leave();
    await wait(400);
    const second = await comes(), two = speaks(second, "goes on");
    assert.deepEqual((await second.there).open, [{ id: "one", over: { code: 3 } }]);
    await until(() => two.over);
    assert.deepEqual([two.said, two.over], [["got a"], [3, undefined]]);
    // (whoever was told may be gone before that makes a difference: it's there until they say that they don't need it any more)
    await second.leave();
    const third = await comes();
    assert.equal((await third.there).open.length, 1);
    third.note("its", null);
    const three = speaks(third);
    await until(() => three.said.length === 2);
    const pid = Number(three.said.find((l) => Number(l)));
    await third.leave();
    const last = await comes();
    assert.deepEqual((await last.there).open, [{ id: "one" }]);
    await last.drop(() => false);
    assert.ok(!runs(pid));
    const gone = speaks(last, "goes on");
    await until(() => gone.over);
    assert.deepEqual([gone.said, gone.over], [[], [null, "nobody knows why."]]);
}));

test("one that says too much while nobody's there waits with the rest of it, and nothing is lost", async () => {
    const all: FromHost[] = [], some = bare((m) => all.push(m), 1000), lines = (): number[] => all.flatMap((m) => (m.t === "line" ? [Number(m.line)] : []));
    some.tell({ t: "begin", id: "one", launch: { file: process.execPath, args: ["-e", "for (let i = 1; i <= 100000; i++) console.log(i)"], cwd: import.meta.dirname, env: process.env as Record<string, string> } });
    some.alone();
    await wait(700);
    const before = all.length;
    some.tell({ t: "watch", id: "one", on: true });
    const had = lines().length;
    await until(() => all.at(-1)!.t === "exit");
    assert.ok(!before && had > 100 && had < 90_000, `${before}, ${had}`);
    assert.ok(lines().length === 100_000 && lines().every((n, i) => n === i + 1));
    assert.deepEqual(some.all(), []);
});

test("one that can't be started says so", async () => {
    const t = new Terminals(() => port()), over: unknown[] = [];
    try {
        await t.there;
        t.speaks("one", { file: "C:/no/such/program.exe", args: [], cwd: import.meta.dirname, env: {} }, { line: () => {}, over: (...how) => over.push(how) });
        await until(() => over.length);
        assert.match(JSON.stringify(over), /ENOENT/);
    } finally { await t.close(); }
});
