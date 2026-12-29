// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The box that finds or asks, and what was said long ago.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { start } from "./help.ts";

const key = (k: string): string => `${process.platform === "darwin" ? "Meta" : "Control"}+${k}`;

suite("find", { concurrency: 3 }, () => {

test("somebody, a room or a chat is found by a few letters, and what isn't found is asked", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo", job: "What's for dinner", species: "boo", coat: "mint" });
        await t.call("hatch", { name: "Obol", job: "Taxes and papers", species: "obol", coat: "night" });
        await t.call("open", { name: "Garden", about: "Tomatoes, mostly", members: ["boo"] });
        await page.waitForSelector('.row:has-text("Garden")');
        await page.click(".starters .box");
        const input = page.locator(".find-line input"), on = page.locator(".found.on");
        await page.waitForSelector(".found >> text=New chat");
        await input.fill("bo");
        assert.equal(await on.locator("b").textContent(), "Boo");
        await input.press("Enter");
        await page.waitForSelector(".find-wrap", { state: "detached" });
        await page.waitForSelector('.pane:has-text("Boo")');
        await page.keyboard.press(key("k"));
        await input.fill("tomato");
        await page.locator('.found.on[data-kind="channel"]').waitFor();
        await input.press("Enter");
        await page.waitForSelector(".head .title:has-text('Garden')");

        // Nobody's called that: it's a question.
        await page.keyboard.press(key("k"));
        await input.fill("Why is the sea salty?");
        assert.equal(await on.textContent(), "Ask “Why is the sea salty?”in a new chat");
        await input.press("Enter");
        await page.waitForSelector('.talk[data-kind="chat"] .msg.it:has-text("You said: Why is the sea salty?")');

        // One that somebody is there for goes to them, with one more key.
        await page.keyboard.press(key("k"));
        await input.fill("What's for dinner tonight");
        await page.waitForSelector(".found >> text=Ask Boo");
        await input.press("ArrowDown");
        await input.press("Enter");
        await t.until(() => t.entries("Boo").some((e) => e.got === "What's for dinner tonight"));
        // (also from where a chat begins)
        await page.keyboard.press(key("n"));
        await page.fill(".begin .composer textarea", "Is the tax on this right?");
        await page.waitForSelector(".hint >> text=That sounds like one for Obol");
        await page.fill(".begin .composer textarea", "Is this right?");
        await page.waitForSelector(".hint button", { state: "detached" });
        await page.fill(".begin .composer textarea", "Is the tax on this right?");
        await page.click(".hint >> text=Ask Obol");
        await t.until(() => t.entries("Obol").some((e) => e.got === "Is the tax on this right?"));
        await page.waitForSelector(".composer textarea[placeholder='Write to Obol']");

        // Escape gives the box back its place, and the keyboard is where it was.
        await page.keyboard.press(key("k"));
        await page.keyboard.press("Escape");
        await page.waitForSelector(".find-wrap", { state: "detached" });
        assert.equal(await page.evaluate(() => (document.activeElement as HTMLTextAreaElement).placeholder), "Write to Obol");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("something that was said long ago is shown where it was said, and one can go on from there", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("open", { name: "Kitchen", members: [] });
        await t.call("open", { name: "Shed", members: [] });
        await page.evaluate(async () => { const { call } = (window as any).agorable; for (let i = 1; i <= 900; i++) await call("speak", "kitchen", i === 200 ? "The dentist is on **Friday**" : `message ${i}`, null, []); await call("speak", "shed", "A dentist lives here", null, []); });
        // (a window that has just opened only knows the end of all that)
        await page.reload();
        await page.waitForSelector('.row[data-id="room:kitchen"]');
        await page.keyboard.press(key("k"));
        await page.fill(".find-line input", "dentist");
        await page.waitForSelector(".found[data-kind=said] >> nth=1");
        assert.deepEqual(await page.locator(".found[data-kind=said] .said-words").allTextContents(), ["A dentist lives here", "The dentist is on Friday"]);
        assert.deepEqual(await page.locator(".said-words mark").allTextContents(), ["dentist", "dentist"]);
        await page.click(".found >> text=is on Friday");
        const there = page.locator(".msg.reached");
        await there.waitFor();
        const seen = async (text: string): Promise<boolean> => page.evaluate((s) => { const r = [...document.querySelectorAll(".msg-text")].find((x) => x.textContent === s)?.getBoundingClientRect(), l = document.querySelector(".talk-log")!.getBoundingClientRect(); return !!r && r.top >= l.top && r.bottom <= l.bottom; }, text);
        await t.until(() => seen("The dentist is on Friday"));
        assert.equal(await page.evaluate(() => CSS.highlights.get("found")?.size), 1);
        await page.waitForSelector(".back-to-now");

        // Up from there, and down again: nothing's missing, and nothing's there twice.
        const texts = (): Promise<(string | null)[]> => page.locator(".talk-log .msg-text").allTextContents(), go = (down: boolean): Promise<void> => page.evaluate((d) => { const l = document.querySelector(".talk-log")!; l.scrollTop = d ? l.scrollHeight : 0; }, down);
        await t.until(async () => { await go(false); return (await texts())[0] === "message 1"; });
        await go(true);
        await t.until(async () => { if ((await texts()).at(-1) !== "message 900") await go(true); return (await texts()).at(-1) === "message 900"; });
        const all = (await texts()).slice(0, 860);
        assert.equal(new Set(all).size, all.length);

        // What's said in the meantime is there once it's back to now.
        await page.keyboard.press(key("f"));
        await page.fill(".find-line input", "friday");
        await page.waitForSelector(".find-in >> text=in Kitchen");
        await page.click(".found[data-kind=said]");
        await page.waitForSelector(".back-to-now");
        await t.call("speak", "kitchen", "The very last", null, []);
        await page.waitForTimeout(200);
        assert.equal(await page.locator(".msg-text >> text=The very last").count(), 0);
        await page.click(".back-to-now");
        await t.until(() => seen("The very last"));
        assert.ok(!(await page.isVisible(".back-to-now")));

        // Only here, until it's everywhere.
        await page.keyboard.press(key("f"));
        await page.fill(".find-line input", "lives");
        await page.waitForSelector(".find-none");
        await page.click(".found >> text=Look everywhere");
        await page.waitForSelector(".found[data-kind=said] >> text=in Shed");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
