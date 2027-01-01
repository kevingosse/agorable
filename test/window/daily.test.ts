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
        const file = /- \[Image 1\] (.*shot\.png)/.exec(got)![1]!;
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

test("a picture opens in the window, as large as it fits, and from there in the program that's for it", async () => {
    const t = await start(), { page } = t, img = page.locator(".large img");
    const box = async (): Promise<{ x: number; y: number; width: number; height: number }> => (await img.boundingBox())!, outside = (): Promise<string[]> => t.app.evaluate(() => (globalThis as any).opened);
    /** That wide, once it's there. */
    const shows = async (wide: number, high: number): Promise<void> => { await page.waitForFunction(([w, h]) => { const i = document.querySelector<HTMLImageElement>(".large img"); return i?.naturalWidth === w && i.naturalHeight === h; }, [wide, high] as const); };
    try {
        await t.app.evaluate(({ shell }) => { (globalThis as any).opened = []; shell.openPath = async (p: string) => { (globalThis as any).opened.push(p); return ""; }; });
        const files: string[] = [];
        for (const [name, w, h] of [["wide", 3000, 1000], ["small", 120, 80]] as const) {
            const png = await page.evaluate(([w, h]) => { const c = document.createElement("canvas"); Object.assign(c, { width: w, height: h }); const g = c.getContext("2d")!; g.fillStyle = "#4E73D2"; g.fillRect(0, 0, w, h); return c.toDataURL("image/png"); }, [w, h] as const);
            files.push(path.join(t.home, `${name}.png`));
            fs.writeFileSync(files.at(-1)!, Buffer.from(png.split(",")[1]!, "base64"));
        }
        const [wide, small] = files as [string, string], note = path.join(t.home, "note.txt"), gone = path.join(t.home, "gone.png");
        fs.writeFileSync(note, "Hello");
        await t.call("hatch", { name: "Obol" });
        await page.click('.row[data-id="obol"]');
        await t.write(`!tool say ${JSON.stringify({ text: "Two of them.", files })}`);
        await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".msg.it .picture img")].filter((i) => i.naturalWidth > 1).length === 2);
        await page.locator(".msg.it .picture").first().click();
        await shows(3000, 1000);
        // All of it, and as wide as the window lets it be. What's behind can't be reached meanwhile.
        const room = await page.evaluate(() => ({ width: innerWidth, height: innerHeight })), fits = await box();
        assert.ok(Math.abs(fits.width / fits.height - 3) < 0.02 && fits.x > 0 && fits.x < 40 && fits.x + fits.width < room.width && fits.y > 40 && fits.y + fits.height < room.height - 50, JSON.stringify([fits, room]));
        assert.ok(await page.evaluate(() => document.querySelector<HTMLElement>(".window")!.inert));
        // Twice as large, and what was clicked is still under the mouse. Then it's moved.
        const at = { x: fits.x + fits.width * 0.75, y: fits.y + fits.height / 2 };
        await page.mouse.click(at.x, at.y);
        const twice = await box();
        assert.ok(Math.abs(twice.width - 3000) < 3 && Math.abs((at.x - twice.x) / twice.width - 0.75) < 0.01, JSON.stringify(twice));
        await page.mouse.down();
        await page.mouse.move(at.x + 120, at.y, { steps: 4 });
        await page.mouse.up();
        assert.ok(Math.abs((await box()).x - twice.x - 120) < 2, "it went along with the mouse");
        await page.mouse.click(at.x, at.y);
        assert.deepEqual(await box(), fits);
        // The next one is no larger than it is, and after the last comes the first.
        await page.keyboard.press("ArrowRight");
        await shows(120, 80);
        assert.equal((await box()).width, 120);
        assert.equal(await page.getAttribute(".large", "aria-label"), "small.png, 2 of 2");
        await page.click('.large [aria-label="Next"]');
        await shows(3000, 1000);
        // Away with Escape, with a click beside it, and with what else there is to see. Then one goes on writing.
        await page.keyboard.press("Escape");
        assert.equal(await page.locator(".large").count(), 0);
        await page.keyboard.type("Nice");
        assert.equal(await page.inputValue(".composer textarea"), "Nice");
        await page.fill(".composer textarea", "");
        await page.locator(".msg.it .picture").nth(1).click();
        await shows(120, 80);
        await page.mouse.click(30, 300);
        assert.equal(await page.locator(".large").count(), 0);
        await page.locator(".msg.it .picture").nth(1).click();
        await page.keyboard.press("Control+n");
        await page.waitForSelector(".begin textarea");
        assert.deepEqual([await page.locator(".large").count(), await page.evaluate(() => document.querySelector<HTMLElement>(".window")!.inert)], [0, false]);
        await page.click('.row[data-id="obol"]');
        // And there's its own program for it. What's only named is shown too; what isn't a picture never is; and one that's gone is said to be.
        await page.locator(".msg.it .picture").first().click();
        await page.click('.large [aria-label="Open outside of Agorable"]');
        assert.equal(await page.locator(".large").count(), 0);
        await t.until(async () => (await outside()).length === 1);
        await t.write(`!say One is ${small}, and then there's ${note}, and ${gone}.`);
        await page.click(`.msg.it a.path >> text=${small}`);
        await shows(120, 80);
        assert.equal(await page.locator('.large [aria-label="Next"]').count(), 0);
        await page.keyboard.press("Escape");
        await page.click(`.msg.it a.path >> text=${note}`);
        await t.until(async () => (await outside()).length === 2);
        assert.deepEqual(await outside(), [wide, note]);
        await page.click(`.msg.it a.path >> text=${gone}`);
        await page.waitForSelector(`.toast >> text=isn't there any more`);
        assert.deepEqual([await page.locator(".large").count(), (await outside()).length], [0, 2]);
        // (a drawing made of lines that doesn't say how large it is can be seen as well)
        const lines = path.join(t.home, "lines.svg");
        fs.writeFileSync(lines, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><path d="M1 1h22v14z"/></svg>');
        await t.write(`!tool say ${JSON.stringify({ text: "Lines.", files: [lines] })}`);
        await page.waitForFunction(() => { const i = [...document.querySelectorAll<HTMLImageElement>(".msg.it .picture img")].at(-1)!; return i.offsetWidth === 360 && i.offsetHeight === 240; });
        assert.deepEqual(t.errors.filter((e) => !/404/.test(e)), []);
    } finally { await t.close(); }
});

test("pictures are pasted into what's written, and are called by their number there", async () => {
    const t = await start(), { page } = t, box = page.locator(".composer textarea"), words = (): Promise<string> => box.inputValue();
    const paste = async (n: number, name = "image.png"): Promise<void> => {
        const had = await page.locator(".waiting-file").count();
        await box.evaluate((el, [dot, n, name]) => {
            const data = new DataTransfer();
            for (let i = 0; i < n; i++) data.items.add(new File([Uint8Array.from(atob(dot), (c) => c.charCodeAt(0))], name, { type: "image/png" }));
            el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
        }, [DOT, n, name] as const);
        await page.waitForFunction((n) => document.querySelectorAll(".waiting-file").length === n, had + n);
        await page.waitForTimeout(60);
    };
    const names = (): Promise<string[]> => page.locator(".waiting-file .its-name").allInnerTexts(), caret = (at: number): Promise<void> => box.evaluate((el, at) => (el as HTMLTextAreaElement).setSelectionRange(at, at), at);
    try {
        const id = await t.call<string>("hatch", { name: "Obol" });
        await page.click('.row[data-id="obol"]');
        await page.fill(".composer textarea", "The button is wrong, and the square is white.");
        await caret("The button".length);
        await paste(1);
        assert.equal(await words(), "The button [Image 1] is wrong, and the square is white.");
        await caret((await words()).length);
        await paste(2);
        assert.equal(await words(), "The button [Image 1] is wrong, and the square is white. [Image 2] [Image 3] ");
        assert.deepEqual(await names(), ["Image 1", "Image 2", "Image 3"]);
        // It's undone like something that was typed, and a mark goes in one piece.
        await page.keyboard.press("Control+z");
        assert.equal(await words(), "The button [Image 1] is wrong, and the square is white.");
        await page.keyboard.press("Control+y");
        await page.keyboard.press("Backspace");
        await page.keyboard.press("Backspace");
        assert.equal(await words(), "The button [Image 1] is wrong, and the square is white. [Image 2] ");
        await page.keyboard.type("[Image 3]");
        // One that's taken out takes its mark along, and the others are called by their new numbers.
        await page.locator(".waiting-file .icon-btn").nth(1).click();
        assert.equal(await words(), "The button [Image 1] is wrong, and the square is white. [Image 2]");
        assert.deepEqual(await names(), ["Image 1", "Image 2"]);
        const files = await page.locator(".waiting-file").evaluateAll((all) => all.map((el) => (el as HTMLElement).title));
        await page.click(".send");
        const got = (await t.until(() => t.entries("Obol").find((e) => e.got?.includes("Files that go with it"))?.got))!;
        assert.ok(got.includes(`The button [Image 1] is wrong, and the square is white. [Image 2]\n\nFiles that go with it:\n- [Image 1] ${files[0]}\n- [Image 2] ${files[1]}`), got);
        // And that's how it's shown: a click on the name opens that one.
        assert.deepEqual(await page.locator(".msg.you a.mark").evaluateAll((all) => all.map((a) => [a.textContent, (a as HTMLElement).dataset.path])), [["Image 1", files[0]], ["Image 2", files[1]]]);
        assert.deepEqual(await page.locator(".msg.you .picture .nth").allInnerTexts(), ["1", "2"]);
        await t.idle(id);
        // What nobody has pasted is only a text.
        await t.write("Is that [Image 1]?");
        await page.waitForSelector(".msg.you >> text=Is that [Image 1]?");
        assert.deepEqual(t.errors, []);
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
        const told = async (...all: string[]): Promise<void> => { for (const end = Date.now() + 8000; Date.now() < end && (await said()).length < all.length;) await t.page.waitForTimeout(50); assert.deepEqual((await said()).map((n) => `${n.title}: ${n.body}`), all); };
        await t.until(() => t.entries("Obol").some((e) => e.tool === "send"));
        // (a question at once, and the last thing it has said once its turn is over)
        await told("Obol needs your OK: Run a command: npm test");
        await t.call("answer", "obol", (await t.call("snapshot")).assistants.find((x: { id: string }) => x.id === "obol").live.ask.id, "no");
        await told("Obol needs your OK: Run a command: npm test", "Obol: Two");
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
        await t.page.click("text=Clear…");
        await t.page.click(".sheet .btn:has-text('Clear')");
        await t.page.waitForSelector(".talk >> text=Cleared");
        assert.equal(await t.page.locator(".msg.it").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
