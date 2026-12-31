// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The app goes away and comes back, and those who are awake don't notice: when it's restarted, when it crashes, and when an update
// replaces its files.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { suite, test } from "node:test";
import { beside, inThere } from "../../src/app/beside.ts";
import { closeKeeper } from "../../src/core/keeper.ts";
import { Terminals } from "../../src/core/terminals.ts";
import { folder, port, remove, run, runs, until } from "../help.ts";
import { start } from "./help.ts";

const ROOT = path.join(import.meta.dirname, "../.."), ELECTRON = createRequire(import.meta.url)("electron") as unknown as string;
/** As a script does with the "agorable" command. */
async function asks(home: string, what: string, args: object = {}): Promise<{ data: { pid: number } }> {
    const { url, key } = JSON.parse(fs.readFileSync(path.join(home, "door.json"), "utf8")) as { url: string; key: string };
    return await (await fetch(`${url}/do/${what}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(args) })).json() as { data: { pid: number } };
}

/** (what was started here may only be what starts it) */
const pidOf = ({ app }: Awaited<ReturnType<typeof start>>): Promise<number> => app.evaluate(() => process.pid);

suite("staying, in the app", { concurrency: 3 }, () => {

// (a window's own storage is written down a few seconds later, or when it's closed)
for (const [how, after, goes] of [
    ["when it makes way for the next one", 0, async (a: Awaited<ReturnType<typeof start>>) => { const { data } = await asks(a.home, "restart", { away: true }); await until(() => !runs(data.pid)); }],
    ["when it crashes", 6000, async (a: Awaited<ReturnType<typeof start>>) => { const pid = await pidOf(a); process.kill(pid, "SIGKILL"); await until(() => !runs(pid)); }],
] as const) test(`${how}, the window comes back as it was, and nobody has noticed`, async () => {
    const a = await start(), says = async (x: typeof a, what: string): Promise<void> => { await x.page.waitForFunction((w) => [...document.querySelectorAll(".msg-text")].at(-1)?.textContent === w, what); };
    await a.write("!later 60000 the oven\n!text It bakes.");
    await says(a, "It bakes.");
    await a.has((all) => all.chats[0].live.status === "idle" && all.chats[0].live.behind.length === 1);
    await a.page.fill(".composer textarea", "and then");
    await a.page.waitForTimeout(500 + after);
    a.ends();
    await goes(a);
    await until(() => a.is.exitCode !== null || a.is.signalCode);
    await a.close(true, true);
    const b = await start({ home: a.home });
    try {
        await says(b, "It bakes.");
        assert.equal(await b.page.inputValue(".composer textarea"), "and then");
        await b.has((all) => all.chats[0].live.behind.length === 1);
        await b.write("!text It still bakes.");
        await says(b, "It still bakes.");
        assert.equal(b.entries().filter((e) => e.args && !("task" in e)).length, 1, "its program was only started once");
        assert.deepEqual(b.errors, []);
    } finally { await b.close(); }
});

test("when it's restarted, it comes back by itself, and whoever asked for that is told", async () => {
    const a = await start(), was = await pidOf(a), file = path.join(a.home, "keeper.json");
    let pid = 0;
    try {
        await a.call("hatch", { name: "Boo" });
        await a.call("write", "boo", "!sh agorable restart");
        await a.has((all) => all.assistants[0].live.ask?.what === "Restart Agorable");
        a.ends();
        await a.call("answer", "boo", (await a.call("snapshot")).assistants[0].live.ask.id, "yes");
        await until(() => !runs(was));
        // (what's asked now is answered by the next one)
        await until(() => a.entries("Boo").some((e) => /Agorable has restarted, and everybody is still there/.test(e.got ?? "")));
        assert.equal(a.entries("Boo").filter((e) => e.args).length, 1);
        ({ pid } = (await asks(a.home, "restart", { away: true })).data);
        assert.notEqual(pid, was);
        await until(() => !runs(pid));
    } finally {
        if (pid && runs(pid)) process.kill(pid, "SIGKILL");
        await closeKeeper(file);
        // (what went wrong above is what matters)
        await a.close(false, true).catch(() => {});
    }
});

test("while the user is at something else, its window comes back where it was, and in front of nothing else", { skip: process.platform !== "win32" }, async () => {
    // (another one, with one of its windows above and one below)
    const other = await start(), its = (x: typeof other) => x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ id: Number(w.getMediaSourceId().split(":")[1]), small: w.isMinimized(), used: w.isFocused() }))), [above] = await its(other);
    const below = await other.app.evaluate(({ BrowserWindow }) => { const w = new BrowserWindow({ x: -9000, y: 0, width: 300, height: 200, show: false, skipTaskbar: true, focusable: false, title: "below" }); w.showInactive(); return Number(w.getMediaSourceId().split(":")[1]); });
    const order = async (id: number): Promise<string> => { const all = await other.app.evaluate(async ({ desktopCapturer }) => (await desktopCapturer.getSources({ types: ["window"], thumbnailSize: { width: 0, height: 0 } })).map((s) => Number(s.id.split(":")[1]))); return all.flatMap((x) => (x === above!.id ? ["above"] : x === below ? ["below"] : x === id ? ["it"] : [])).join(); };
    const next = async (x: typeof other): Promise<typeof other> => { x.ends(); const { data } = await asks(x.home, "restart", { away: true }); await until(() => !runs(data.pid)); await until(() => x.is.exitCode !== null || x.is.signalCode); await x.close(true, true); return await start({ home: x.home }); };
    let a = await start();
    try {
        assert.equal(await order((await its(a))[0]!.id), "it,below,above");
        await other.app.evaluate(({ BrowserWindow }, [id, it]) => BrowserWindow.getAllWindows().find((w) => w.getMediaSourceId().includes(`:${id}:`))!.moveAbove(`window:${it}:0`), [above!.id, (await its(a))[0]!.id]);
        assert.equal(await order((await its(a))[0]!.id), "above,it,below");
        a = await next(a);
        assert.equal(await order((await its(a))[0]!.id), "above,it,below");
        await a.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.minimize());
        assert.ok((await its(a))[0]!.small);
        a = await next(a);
        await until(async () => (await its(a))[0]!.small);
    } finally { await a.close(); await other.close(); }
});

test("on Windows, whoever goes on needs none of the files that an update replaces", { skip: process.platform !== "win32" }, async () => {
    // (as it's installed: the same files under other names, so that they can be taken away)
    const dir = folder(), app = path.join(dir, "app"), at = path.join(dir, "beside"), home = folder(), from = { keeper: path.join(app, "keeper.cjs"), bin: path.join(app, "bin"), pty: path.join(app, "node-pty") };
    const installs = (word: string): void => {
        fs.mkdirSync(app);
        for (const f of ["ffmpeg.dll", "icudtl.dat", "snapshot_blob.bin", "v8_context_snapshot.bin", "electron.exe"]) { const its = path.join(path.dirname(ELECTRON), f); try { fs.linkSync(its, path.join(app, f)); } catch { fs.copyFileSync(its, path.join(app, f)); } }
        fs.copyFileSync(path.join(ROOT, "dist/host/keeper.cjs"), from.keeper);
        fs.cpSync(path.join(ROOT, "resources/bin"), from.bin, { recursive: true });
        fs.writeFileSync(path.join(from.bin, "word"), word);
        fs.cpSync(path.join(ROOT, "node_modules/node-pty"), from.pty, { recursive: true, filter: (f) => !/[\\/]node-pty[\\/](deps|third_party|src|scripts)([\\/]|$)/.test(f) });
    };
    installs("one");
    const one = beside(from, at, path.join(app, "electron.exe")), file = path.join(home, "keeper.json"), make = (its: typeof one) => port({ home, electron: its.node, script: its.keeper, made: its.made, here: (pid) => its.needed(pid, file) });
    const t = new Terminals(() => make(one)), other = run(t, "other", "console.log('here'); process.stdin.on('data', (d) => console.log('got ' + d))");
    await other.shows("here");
    const { pid } = await t.there;
    t.note("other", "a note");
    await t.synced();
    await t.leave();
    // the update
    fs.rmSync(app, { recursive: true });
    installs("two");
    const two = beside(from, at, path.join(app, "electron.exe"));
    assert.notEqual(two.made, one.made);
    assert.ok(fs.existsSync(one.node), "somebody needs that one");
    assert.deepEqual(inThere(at), [file]);
    const u = new Terminals(() => make(two)), hello = await u.there;
    assert.deepEqual([hello.pid, hello.notes], [pid, { other: "a note" }]);
    // (there's room for another one too)
    const next = run(u, "next", "console.log('here too')");
    await until(() => next.ended);
    assert.equal(fs.readFileSync(path.join(two.bin, "word"), "utf8"), "two");
    await u.close();
    await until(() => !runs(pid));
    // (the first Agorable was this process too, and that one has ended)
    fs.rmSync(path.join(path.dirname(one.node), "needed-by", String(process.pid)));
    // (nobody needs the first one any more. Windows may still hold on to it for a moment)
    await until(() => { beside(from, at, path.join(app, "electron.exe")); return fs.readdirSync(at).join() === two.made; });
    // (one that could only be taken away in part is made again)
    fs.rmSync(two.node);
    fs.rmSync(path.join(path.dirname(two.node), "needed-by", String(process.pid)));
    assert.ok(fs.existsSync(beside(from, at, path.join(app, "electron.exe")).node));
    await remove(dir);
});

});
