// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Another program in the middle of a conversation: what the user sees of that, and when they aren't asked.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { chips, pick, start } from "./help.ts";

const BEFORE = "--- What happened before", ON = ["claude", "antigravity"];

suite("switching", { concurrency: 3 }, () => {

test("how much goes along, and what's lost, is shown before somebody gets another program", async () => {
    const t = await start({ on: ON }), { page } = t, sheet = page.locator(".sheet"), gone = (): Promise<void> => sheet.waitFor({ state: "detached" });
    try {
        const boo = await t.call<string>("hatch", { name: "Boo", harness: "claude" });
        await page.click(`.row[data-id="${boo}"]`);
        // Nothing was said yet: it's done at once.
        for (const [model, from, is] of [["Gemini Neon", "Antigravity CLI", "Google AI Gemini Neon"], ["Opus 7", "Claude Code", "Claude Opus 7"]] as const) { await pick(page, model, from); await chips(page, is, "High", "Auto"); assert.equal(await sheet.count(), 0); }
        await t.write("What goes in a cake?\n!later 0 Counting the cakes\n!say Eggs.");
        await page.waitForSelector(".msg-text >> text='Eggs.'");
        await t.idle(boo);
        await pick(page, "Gemini Neon", "Antigravity CLI");
        assert.equal(await sheet.locator("h2").innerText(), "Switch Boo to Gemini Neon?");
        const [first, ...more] = await sheet.locator(".switching p").allInnerTexts();
        assert.match(first!, /^The conversation will be carried over to the new model, but thoughts will be lost\. Reading the conversation will cost about \d+ tokens\.$/);
        assert.deepEqual(more, ["What's running in the background will end: Counting the cakes.", "The claude.ai connectors stay behind."]);
        assert.deepEqual(await sheet.locator(".sheet-foot button").allInnerTexts(), ["Switch and carry the conversation over", "Switch and start a new conversation", "Cancel"]);
        await sheet.locator("text=Cancel").click();
        await gone();
        await chips(page, "Claude Opus 7", "High", "Auto");
        // Another model of the same program only goes on.
        await pick(page, "Sonnet 7", "Claude Code");
        await chips(page, "Claude Sonnet 7", "Medium", "Auto");
        assert.equal(await sheet.count(), 0);
        await pick(page, "Gemini Neon", "Antigravity CLI");
        await sheet.waitFor();
        await page.keyboard.press("Enter");
        await gone();
        await page.waitForSelector(".msg >> text=Goes on with Gemini Neon");
        await chips(page, "Google AI Gemini Neon", "High", "Auto");
        await t.write("!say And plums.");
        await page.waitForSelector(".msg-text >> text='And plums.'");
        assert.ok(t.entries().some((e) => [e.given, e.got].flat().some((x) => x?.includes(BEFORE) && x.includes("What goes in a cake?"))));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("on their page too; and a new conversation begins with their memory only, when that's what the user wants", async () => {
    const t = await start({ on: ON }), { page } = t, sheet = page.locator(".sheet");
    try {
        const boo = await t.call<string>("hatch", { name: "Boo", harness: "claude" });
        await page.click(`.row[data-id="${boo}"]`);
        await t.write("!say Eggs.");
        await page.waitForSelector(".msg-text >> text='Eggs.'");
        await t.idle(boo);
        await page.click('.head .btn:has-text("About")');
        await pick(page, "Gemini Neon", "Antigravity CLI", ".card");
        await sheet.locator("text=Switch and start a new conversation").click();
        await sheet.waitFor({ state: "detached" });
        await chips(page, "Google AI Gemini Neon", "High", "Auto", ".card");
        await t.has((s) => s.assistants[0].live.status === "idle" && s.assistants[0].live.model?.name === "Gemini Neon");
        await t.call("write", boo, "!say And plums.");
        await t.has((s) => JSON.stringify(s.lines).includes('"And plums."'));
        assert.ok(!t.entries().some((e) => [e.given, e.got].flat().some((x) => x?.includes(BEFORE))));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a chat is carried over, or there's another one: this one stays as it is then", async () => {
    const t = await start({ on: ON }), { page } = t, sheet = page.locator(".sheet");
    try {
        await page.click('[aria-label^="New chat"]');
        await t.write("What goes in a cake?\n!text Eggs.");
        await page.waitForSelector(".msg-text >> text='Eggs.'");
        await t.has((s) => s.chats[0].live.status === "idle");
        await pick(page, "Gemini Neon", "Antigravity CLI");
        assert.equal(await sheet.locator("h2").innerText(), "Switch to Gemini Neon?");
        await sheet.locator("text=Switch and start a new conversation").click();
        await page.waitForSelector(".begin .runs-with:has-text('Gemini Neon')");
        await page.click(".row.chat");
        await chips(page, "Claude Opus 7", "High", "Auto");
        await pick(page, "Gemini Neon", "Antigravity CLI");
        await sheet.locator("text=Switch and carry the conversation over").click();
        await page.waitForSelector(".msg >> text=Goes on with Gemini Neon");
        await chips(page, "Google AI Gemini Neon", "High", "Auto");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
