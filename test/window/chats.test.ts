// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Chats, as they're used in the window.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { chips, labels, start } from "./help.ts";

suite("chats", { concurrency: 3 }, () => {

test("a chat begins with what's typed, and what's answered is seen while it's written", async () => {
    const t = await start(), { page } = t;
    try {
        await page.waitForSelector(".begin .composer");
        await page.waitForSelector(".first-ideas");
        await page.fill(".composer textarea", "Why is the sea salty?");
        // (what will answer is there before the question is sent)
        await t.until(() => t.entries("chat").some((e) => e.args));
        await page.press(".composer textarea", "Enter");
        await page.waitForSelector('.talk[data-kind="chat"] .msg.it:has-text("You said: Why is the sea salty?")');
        assert.equal(t.entries("chat").filter((e) => e.args).length, 1);
        assert.equal(await page.textContent(".head .title"), "Why is the sea salty");
        assert.equal(await page.textContent(".row.chat.here .row-name"), "Why is the sea salty");
        assert.equal(await page.locator(".talk .tile").count(), 0, "no faces in a chat");

        // What it writes comes a piece at a time, and what's there already isn't drawn again: something can be selected in it.
        await t.write("!half # Salt\\n\\nFrom **rivers**");
        const now = page.locator(".msg.it.writing");
        await now.locator("b:text('rivers')").waitFor();
        await page.waitForSelector(".now-line >> text=Stop");
        await page.click(".now-line >> text=Stop");
        await now.waitFor({ state: "detached" });
        assert.match(await page.locator(".msg.it .msg-text").last().innerHTML(), /<p class="title t1"><b>Salt<\/b><\/p><p>From <b>rivers<\/b><\/p>/);
        await page.waitForSelector(".now-line:not(:has(button))", { state: "attached" });

        // Its title: the one that the program finds, until the user has a better one.
        await t.write("!title Salt and rivers");
        await page.waitForSelector(".head .title:text('Salt and rivers')");
        await page.click(".head button.title");
        await page.fill(".head input.title", "The sea");
        await page.press(".head input.title", "Enter");
        await page.waitForSelector(".row.chat .row-name:text('The sea')");
        await t.write("!title Something else");
        await page.waitForSelector(".msg.it >> nth=3");
        assert.equal(await page.textContent(".head .title"), "The sea");

        // A picture that's here is shown, and one that's elsewhere is a link.
        const png = path.join(t.home, "a goat.png");
        fs.writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
        await t.write(`!text ![A goat](${png}) and ![x](https://example.com/x.png)`);
        await page.waitForFunction(() => { const i = document.querySelector<HTMLImageElement>(".msg.it a.picture img"); return !!i?.complete && i.naturalWidth === 1; });
        assert.equal(await page.locator('.msg.it img[src^="http"]').count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("in the list a chat is the egg that it is, and it moves while it works", async () => {
    const t = await start(), { page } = t;
    try {
        await t.write("Hello");
        await page.waitForSelector('.msg.it:has-text("You said: Hello")');
        const row = page.locator(".row.chat"), moves = row.locator(".tile.moves canvas"), { chats: [c] } = await t.call("snapshot") as { chats: { id: string; shell: string }[] };
        await row.locator(".tile .face").waitFor();
        assert.equal(await moves.count(), 0);
        await t.write("!busy 20000");
        await moves.waitFor();
        const seen = (): Promise<string> => moves.evaluate((c: HTMLCanvasElement) => c.toDataURL()), one = await seen();
        await t.until(async () => await seen() !== one);
        // With the mouse on it there's its menu, and nothing else in that place.
        await row.hover();
        const under = await row.evaluate((el) => {
            const at = el.querySelector(".row-more")!.getBoundingClientRect(), all = [...el.querySelectorAll("*")].filter((x) => !x.closest(".row-more") && !x.children.length && getComputedStyle(x).visibility !== "hidden").map((x) => [x.className.toString(), x.getBoundingClientRect()] as const);
            return all.filter(([, r]) => r.width && r.height && r.right > at.left + 1 && r.left < at.right).map(([name]) => name);
        });
        assert.deepEqual(under.filter((x) => !/row-name/.test(x)), []);
        // Folded, that's all there is of it.
        await t.call("set", { side: "rail" });
        await page.waitForSelector(".side.rail .row.chat .tile.moves canvas");
        assert.equal(await row.getAttribute("title"), "Hello");
        await page.click(".now-line >> text=Stop");
        await moves.waitFor({ state: "detached" });
        await row.locator(".tile .face").waitFor();
        assert.ok(c!.shell);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the list has the chats of the day; the others are found again where a new one begins", async () => {
    const t = await start(), { page } = t;
    try {
        for (const x of ["One", "Two"]) {
            await page.keyboard.press(process.platform === "darwin" ? "Meta+n" : "Control+n");
            await page.waitForSelector(".begin .composer");
            await t.write(x);
            await page.waitForSelector(`.msg.it:has-text("You said: ${x}")`);
        }
        assert.deepEqual(await page.locator('[data-sec="chats"] .row-name').allTextContents(), ["Two", "One"]);
        // One that says something while another is shown has a number, until it's looked at.
        const [two, one] = await page.locator(".row.chat").evaluateAll((all) => all.map((x) => (x as HTMLElement).dataset.id!)) as [string, string];
        await t.call("write", one, "Three", []);
        await page.waitForSelector(`.row.chat[data-id="${one}"] .unread:text("1")`);
        await page.click(`.row.chat[data-id="${one}"]`);
        await page.waitForSelector(`.row.chat[data-id="${one}"] .unread:empty`, { state: "attached" });

        // Pinned, it comes first and stays. One of another day isn't in the list any more, and opens from there.
        await page.click(`.row.chat[data-id="${two}"]`, { button: "right" });
        await page.click(".menu >> text=Pin");
        await page.waitForSelector(`.row.chat[data-id="${two}"] .row-end .icon`);
        assert.deepEqual(await page.locator('[data-sec="chats"] .row-name').allTextContents(), ["Two", "One"]);
        // Deleted, it's gone from everywhere.
        await page.click(`.row.chat[data-id="${one}"]`, { button: "right" });
        await page.click(".menu >> text=Delete…");
        await page.click(".sheet-foot >> text=Delete");
        await page.waitForSelector(`.row.chat[data-id="${one}"]`, { state: "detached" });
        await page.waitForSelector(".begin .lately button:has-text('Two')");
        assert.equal(await page.locator(".lately button").count(), 1);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(true); }

    const file = path.join(t.home, "chats", fs.readdirSync(path.join(t.home, "chats"))[0]!, "chat.json"), was = JSON.parse(fs.readFileSync(file, "utf8")) as { at: number; pinned: boolean };
    fs.writeFileSync(file, JSON.stringify({ ...was, at: was.at - 3 * 86_400_000, pinned: false }));
    const again = await start({ home: t.home });
    try {
        await again.page.waitForSelector(".begin .lately button:has-text('Two')");
        assert.equal(await again.page.locator(".row.chat").count(), 0);
        await again.page.click(".lately button");
        // (what was said in it is read when it's opened)
        await again.page.waitForSelector('.talk .msg.it:has-text("You said: Two")');
        await again.write("And now?");
        await again.page.waitForSelector('.msg.it:has-text("You said: And now?")');
        await again.page.waitForSelector(".row.chat");
        assert.deepEqual(again.errors, []);
    } finally { await again.close(); }
});

test("a question in a chat is answered in it, and its terminal is there for who wants it", async () => {
    const t = await start(), { page } = t;
    try {
        await t.write("!run npm test");
        await page.waitForSelector(".ask-card:has-text('npm test')");
        await page.waitForSelector(".row.chat .row-line:text('Needs your OK')");
        await page.click(".ask-card >> text=Allow");
        await page.waitForSelector(".msg.note:has-text('You said yes')");
        await page.waitForSelector(".now-line:not(:has(button))", { state: "attached" });
        await page.click('.head [aria-label="More"]');
        await page.click(".menu >> text=Terminal");
        await page.waitForSelector(".shell .xterm-rows:has-text('npm test')");
        await page.click(".head >> text=Conversation");
        await page.waitForSelector(".talk .composer");
        // What it runs on is on its box.
        await page.click(".runs-on .chip.runs-with");
        await page.click(".menu >> text=Haiku");
        await page.waitForSelector(".runs-on .chip:has-text('Haiku')");
        await t.write("Still there?");
        await page.waitForSelector('.msg.it:has-text("You said: Still there?")');
        const starts = t.entries("chat").filter((e) => e.args);
        assert.equal(starts.length, 2);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("its model, how hard that one thinks and how much it asks are always there by their names, wherever they were chosen", async () => {
    const t = await start(), { page } = t, picks = async (chip: string, label: string): Promise<void> => { await page.click(`.composer .chip.${chip}`); await page.click(`.menu-item:has-text("${label}")`); };
    try {
        await chips(page, "Opus 7", "High", "Auto");
        // How much this one asks is only about this one.
        await picks("permissions", "Ask first");
        await chips(page, "Opus 7", "High", "Ask first");
        await t.write("one");
        await page.waitForSelector(".msg.it >> text=You said: one");
        await chips(page, "Opus 7", "High", "Ask first");
        await picks("effort", "Max");
        await chips(page, "Opus 7", "Max", "Ask first");
        await picks("runs-with", "Haiku 6");
        await chips(page, "Haiku 6", null, "Ask first");
        await picks("permissions", "Never ask");
        assert.ok(await page.locator(".composer .chip.permissions.never").count());
        const [chat] = (await t.call("snapshot")).chats;
        assert.deepEqual([chat.model, chat.effort, chat.permissions], ["claude-haiku-6", null, "never"]);
        await page.click('[aria-label^="New chat"]');
        await chips(page, "Opus 7", "High", "Auto");

        // Somebody's: what's set up, by its name, and what they pick in its terminal.
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await chips(page, "Opus 7", "High", "Auto");
        await t.write("!model sonnet\n!effort low\n!say Done.");
        await page.waitForSelector(".msg.it >> text=Done.");
        await chips(page, "Sonnet 7", "Low", "Auto");
        await page.click(".composer .chip.effort");
        assert.deepEqual(await labels(page), ["Default (Medium)", "Low", "Medium", "High", "Extra high"]);
        await page.keyboard.press("Escape");
        await page.click(".head >> text=About");
        await chips(page, "Sonnet 7", "Low", "Auto", ".card");
        // (all others follow the settings)
        await t.call("set", { permissions: "edits" });
        await chips(page, "Sonnet 7", "Low", "Accept edits");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what comes while it's writing is put after that, also when it's read again", async () => {
    const t = await start(), { page } = t;
    try {
        await page.waitForSelector(".begin");
        const all = (): Promise<string[]> => page.$$eval(".talk-lines .msg", (els) => els.map((el) => (el.querySelector(".msg-text") ?? el).textContent!.trim())), before = [/^!text I'll run/, "I'll run them.", /^You said yes: run a command/i, "All fine."];
        const like = (is: string[], x: (RegExp | string)[]): void => { assert.equal(is.length, x.length, is.join(" | ")); is.forEach((s, i) => { const e = x[i]!; if (typeof e === "string") assert.equal(s, e); else assert.match(s, e); }); };
        await t.write("!text I'll run them.\n!run npm test\n!text All fine.");
        await page.click(".ask-card >> text=Allow");
        await page.waitForSelector(".msg.note:has-text('You said yes')");
        await page.waitForSelector(".msg.it:has-text('All fine.')");
        await page.waitForSelector(".now-line:not(:has(button))", { state: "attached" });
        like(await all(), before);
        // The user goes on in the middle of an answer: that's below what's being written, and it stays there.
        await t.write("!half A long");
        await page.waitForSelector(".msg.it.writing:has-text('A long')");
        await t.write("And quickly!");
        await page.waitForSelector(".msg.you:has-text('And quickly!')");
        const middle = [...before, "!half A long", "A long", "And quickly!"];
        like(await all(), middle);
        // (drawn again in the middle of it)
        await t.call("set", { look: "dark" });
        await page.waitForFunction(() => document.documentElement.dataset.look === "dark");
        like(await all(), middle);
        await page.click(".now-line >> text=Stop");
        await page.waitForSelector(".msg.it:has-text('You said: And quickly!')");
        const now = await all();
        like(now.slice(0, middle.length), middle);
        await page.waitForSelector(".now-line:not(:has(button))", { state: "attached" });
        await page.reload();
        await page.click(".row.chat");
        await page.waitForSelector(".msg.it:has-text('You said: And quickly!')");
        like(await all(), now);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
