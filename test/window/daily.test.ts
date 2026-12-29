// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What one does all day in the window: pictures, files, what's not read yet, and what's told when it isn't in front.

import assert from "node:assert/strict";
import { exec } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { start } from "./help.ts";

const DOT = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

suite("daily", { concurrency: 3 }, () => {

test("a pasted picture is sent as a file, and shown; a path can be opened", async () => {
    const t = await start(), { page } = t;
    try {
        const id = await t.call<string>("hatch", { name: "Obol" });
        await page.click('.row[data-id="obol"]');
        await page.focus(".composer textarea");
        await page.evaluate((dot) => {
            const data = new DataTransfer();
            data.items.add(new File([Uint8Array.from(atob(dot), (c) => c.charCodeAt(0))], "shot.png", { type: "image/png" }));
            document.querySelector(".composer textarea")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
        }, DOT);
        await page.waitForSelector(".waiting-file img");
        await page.click(".send");
        await page.waitForFunction(() => (document.querySelector(".msg.you .picture img") as HTMLImageElement | null)?.naturalWidth === 1);
        const got = await t.until(() => t.entries("Obol").find((e) => e.got?.includes("A file that goes with it"))?.got);
        const file = /- (.*shot\.png)/.exec(got)![1]!;
        assert.ok(file.startsWith(path.join(t.home, "files")) && fs.existsSync(file));
        assert.equal(await page.locator(".waiting-file").count(), 0);
        // a path in what it says, however it wrote it; and nothing else becomes one
        await t.idle(id);
        await t.write(`!say It's in \`${file}\`, and in ${file}. Not <img src=x onerror=alert(1)>, nor \\\\\\\\elsewhere\\\\share\\\\a.png`);
        await page.waitForFunction(() => document.querySelectorAll(".msg.it a.path").length === 2);
        assert.deepEqual(await page.locator(".msg.it a.path").evaluateAll((all) => all.map((a) => (a as HTMLElement).dataset.path)), [file, file]);
        // pictures are only served from this computer, and only pictures
        const tried = await page.evaluate(async (paths) => Promise.all(paths.map(async (p) => new Promise((done) => { const i = new Image(); i.onload = () => done(true); i.onerror = () => done(false); i.src = `/picture?path=${encodeURIComponent(p)}`; }))), [file, path.join(t.home, "agorable.json"), "\\\\localhost\\c$\\a.png", "shot.png"]);
        assert.deepEqual(tried, [true, false, false, false]);
        assert.deepEqual(t.errors.filter((e) => !/404/.test(e)), []);
    } finally { await t.close(); }
});

test("another program speaks, tells the user something, and brings the window up", async () => {
    const t = await start(), { page } = t, dir = path.join(t.home, "bin");
    const cmd = (args: string): Promise<string> => new Promise((done, fail) => exec(`agorable ${args}`, { timeout: 15_000, env: { ...process.env, AGORABLE_URL: "", AGORABLE_KEY: "", AGORABLE_HOME: "", PATH: `${dir}${path.delimiter}${process.env.PATH ?? process.env.Path}` } }, (err, out, wrong) => (err ? fail(new Error(wrong || err.message)) : done(out.trim()))));
    try {
        await t.call("hatch", { name: "Obol" });
        await t.call("open", { name: "Garden", members: ["obol"] });
        await page.click('.row[data-id="room:garden"]');
        await t.until(() => fs.existsSync(path.join(t.home, "door.json")));
        // (Agorable itself is the Node that runs it)
        assert.equal(await cmd('post garden "All green" --as Build'), "Posted. It's message 1.");
        await page.waitForSelector('.msg.it:has-text("All green") .msg-name:text("Build")');
        await cmd('notify "The disk is full" --as Build --to garden');
        const said = await t.app.evaluate(() => (globalThis as any).said);
        assert.deepEqual(said.at(-1), { where: "room:garden", title: "Build", body: "The disk is full", mine: true });
        const file = path.join(t.home, "agorable.txt");
        fs.writeFileSync(file, "x");
        await cmd(`open obol "What's in this?" --file "${file}"`);
        await page.waitForSelector(".begin.asleep >> text=Obol");
        await page.waitForFunction(() => (document.querySelector(".composer textarea") as HTMLTextAreaElement).value === "What's in this?");
        await page.waitForSelector(".waiting-file >> text=agorable.txt");
        assert.equal((await t.call("snapshot")).lines.obol.length, 0, "it's for the user to send");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what's begun in the box stays there, what's unread too, and one is told about it once", async () => {
    let t = await start();
    const home = t.home;
    try {
        for (const name of ["Obol", "Boo"]) await t.call("hatch", { name });
        await t.call("open", { name: "Garden", members: ["obol", "boo"] });
        await t.page.click('.row[data-id="boo"]');
        await t.page.fill(".composer textarea", "Not finished");
        await t.page.click('.row[data-id="obol"]');
        await t.page.click('.row[data-id="boo"]');
        assert.equal(await t.page.inputValue(".composer textarea"), "Not finished");
        await t.call("write", "obol", '!say One\n!say Two\n!post garden 0 Three\n!tool send {"to":"boo","text":"psst"}\n!run npm test');
        await t.page.waitForSelector('.row[data-id="obol"] .unread:text("2")');
        await t.page.waitForSelector('.row[data-id="room:garden"] .unread:text("1")');
        await t.page.waitForSelector('.mail:has-text("A message from Obol")');
        await t.page.click(".mail button");
        await t.page.waitForSelector('.msg.letter:has-text("wrote to it: psst")');
        const said = () => t.app.evaluate(() => (globalThis as any).said) as Promise<{ title: string; body: string }[]>;
        await t.until(() => t.entries("Obol").some((e) => e.tool === "send"));
        for (const end = Date.now() + 8000; Date.now() < end && (await said()).length < 3;) await t.page.waitForTimeout(50);
        assert.deepEqual((await said()).map((n) => `${n.title}: ${n.body}`), ["Obol: One", "Obol: Two", "Obol needs your OK: Run a command: npm test"]);
        assert.deepEqual(t.errors, []);
        await t.close(true);
        t = await start({ home });
        await t.page.waitForSelector('.row[data-id="obol"] .unread:text("2")');
        await t.page.click('.row[data-id="room:garden"]', { button: "right" });
        await t.page.click("text=Mark as read");
        await t.page.waitForSelector('.row[data-id="room:garden"]:not(.news)');
        // a room that starts again
        await t.page.click('.row[data-id="room:garden"]');
        await t.page.waitForSelector(".msg.it >> text=Three");
        await t.page.click('.row[data-id="room:garden"]', { button: "right" });
        await t.page.click("text=Clear what was said");
        await t.page.click(".sheet >> text=Clear it");
        await t.page.waitForSelector("text=What was said before was cleared");
        assert.equal(await t.page.locator(".msg.it").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
