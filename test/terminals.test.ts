// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The process that holds all the terminals: what happens to one of them isn't felt by the others.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { Terminals } from "../src/core/terminals.ts";
import type { Port } from "../src/core/terminals.ts";
import { folder, manyEnds, port, remove, run, until } from "./help.ts";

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
