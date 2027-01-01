// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Everybody at a glance: what's new from somebody next to their row in the list, and the Agora, where all that they say comes together.

import test from "node:test";
import assert from "node:assert/strict";
import { start } from "./help.ts";

type T = Awaited<ReturnType<typeof start>>;
/** Three of them, and the first one's conversation is open. */
async function three(t: T): Promise<string[]> {
    const ids = [];
    for (const name of ["Boo", "Kit", "Pip"]) ids.push(await t.call<string>("hatch", { name }));
    await t.page.click('.row[data-id="boo"]');
    return ids;
}
/** That one says all of these. */
const says = (t: T, who: string, ...texts: string[]): Promise<unknown> => t.call("write", who, texts.map((text) => `!tool say ${JSON.stringify({ text })}`).join("\n"), []);
const unread = (t: T, who: string, n: string): Promise<void> => t.page.waitForFunction(([who, n]) => document.querySelector(`.row[data-id="${who}"] .unread`)?.textContent === n, [who, n] as const).then(() => {});

test("what somebody has said and nobody has read is next to their row, for as long as the mouse is there", async () => {
    const t = await start();
    try {
        const { page } = t, card = page.locator(".peek"), row = (id: string) => page.locator(`.side .row[data-id="${id}"]`);
        await three(t);
        await says(t, "boo", "Here");
        await page.locator('.talk .msg.named:has-text("Here")').waitFor();
        await says(t, "kit", "The bread is **done**.", `Here's the list:\n\n${Array.from({ length: 60 }, (_, i) => `- number ${i}`).join("\n")}`);
        await says(t, "pip", "Hello from Pip");
        await Promise.all([unread(t, "kit", "2"), unread(t, "pip", "1")]);
        await row("kit").hover();
        await card.waitFor();
        assert.deepEqual([await card.locator("header b").innerText(), await card.locator(".peek-msg").count(), await card.locator("strong, b").nth(1).innerText()], ["Kit", 2, "done"]);
        // However long that is, all of it can be read there, and it stays in the window.
        const box = (await card.boundingBox())!, high = await page.evaluate(() => innerHeight), list = (await page.locator(".side").boundingBox())!;
        assert.ok(box.x >= list.width && box.y >= 0 && box.y + box.height <= high && await card.locator(".peek-all").evaluate((el) => el.scrollHeight > el.clientHeight), JSON.stringify(box));
        // It's still there on the way to it, and what comes meanwhile is in it too.
        await page.mouse.move(box.x + 60, box.y + 80, { steps: 6 });
        await says(t, "kit", "One more thing");
        await card.locator('.peek-msg:has-text("One more thing")').waitFor({ state: "attached" });
        await page.waitForTimeout(400);
        assert.equal(await card.count(), 1);
        assert.equal(await page.locator('.head .whose:has-text("Boo")').count(), 1, "and the user is where they were");
        // Having looked at it isn't all there is to it: that's for the user to say.
        await page.mouse.move(box.x + 200, 5);
        await card.waitFor({ state: "detached" });
        await unread(t, "kit", "3");
        await row("kit").hover();
        await card.getByRole("button", { name: "Seen" }).click();
        await unread(t, "kit", "");
        assert.equal(await card.count(), 0);
        // (whoever has nothing new has nothing to show)
        await page.mouse.move(box.x + 200, 300);
        await row("kit").hover();
        await page.waitForTimeout(600);
        assert.equal(await card.count(), 0);
        // And it leads to where that was said.
        await row("pip").hover();
        await card.locator(".msg-text").click();
        await page.locator('.head .whose:has-text("Pip")').waitFor();
        await page.locator('.talk .msg.reached:has-text("Hello from Pip")').waitFor();
        await unread(t, "pip", "");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("in the Agora there's what all of them say, as a chat or as a place, and nobody to write to", async () => {
    const t = await start();
    try {
        const { page } = t, said = page.locator(".talk .msg[data-in]"), all = (): Promise<string[]> => said.locator(".msg-text").allInnerTexts();
        await three(t);
        await says(t, "boo", "One");
        await page.locator('.talk .msg.named:has-text("One")').waitFor();
        await says(t, "kit", "Two");
        await unread(t, "kit", "1");
        await says(t, "pip", "Three");
        await unread(t, "pip", "1");
        await page.click('.row[data-id="agora:all"]');
        await said.nth(2).waitFor();
        assert.deepEqual([await all(), await page.locator(".talk .composer").count(), await page.locator(".head .title").innerText()], [["One", "Two", "Three"], 0, "Agora"]);
        assert.match(await page.locator(".talk .new-mark + .msg").innerText(), /Two/);
        // What was seen there is read, also what comes while it's open.
        await Promise.all([unread(t, "kit", ""), unread(t, "pip", "")]);
        await says(t, "kit", "Four");
        await said.nth(3).waitFor();
        await page.waitForTimeout(300);
        await unread(t, "kit", "");
        // Each of them leads to its conversation.
        await said.locator('.msg-text:has-text("Two")').click();
        await page.locator('.head .whose:has-text("Kit")').waitFor();
        await page.locator('.talk .msg.reached:has-text("Two")').waitFor();
        // As a place: those who are awake stand there, and whoever falls asleep leaves.
        await page.click('.row[data-id="agora:all"]');
        await page.click('.shown-as [title="Place"]');
        const there = (n: number): Promise<unknown> => page.waitForFunction((n) => document.querySelectorAll(".place .body-grab").length === n, n);
        await there(3);
        await says(t, "pip", "Five");
        await page.locator('.place .bubble:has-text("Five")').waitFor();
        await t.call("stop", "pip");
        await there(2);
        assert.deepEqual([(await all()).at(-1), await page.locator(".talk .composer").count()], ["Five", 0]);
        await page.locator('.place .body-grab[data-who="boo"]').click();
        await page.locator('.head .whose:has-text("Boo")').waitFor();
        // It's the same the next time; and without whoever isn't there any more.
        await t.call("letGo", "kit");
        await page.click('.row[data-id="agora:all"]');
        await page.waitForFunction(() => document.querySelectorAll(".talk .msg[data-in]").length === 3);
        assert.deepEqual([await all(), await page.locator('.shown-as [aria-checked="true"]').innerText()], [["One", "Three", "Five"], "Place"]);
        await page.reload();
        await said.nth(2).waitFor();
        assert.deepEqual(await all(), ["One", "Three", "Five"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});
