// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// From a chat to an assistant, as it's seen: the offer, what can be corrected, the egg that opens. And what can be carried.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { chips, start } from "./help.ts";

const DRAFT = { job: "What's for dinner", role: "Finds something to cook. Never nuts.", personality: "Short.", notes: ["Ana is allergic to nuts.", "Tonight it's pasta."], left: "the price of the pan" };
const OFFER = '!text Pasta, then.\n!tool offer_to_stay {"told":"who\'s allergic to what","next":"you wonder what\'s for dinner"}\n!last .';

suite("hatching", { concurrency: 3 }, () => {

test("a chat offers to stay, what it would keep is corrected, and somebody hatches", async () => {
    const t = await start(), { page } = t;
    try {
        await t.write(`I cook for four, and Ana can't have nuts\n!draft ${JSON.stringify(DRAFT)}`);
        await page.waitForSelector(".msg.it");
        await t.write(OFFER);
        await page.waitForSelector(".offer");
        assert.equal(await page.textContent(".offer p"), "I'd remember who's allergic to what.");
        assert.ok(await page.locator(".offer").evaluate((el) => { const r = el.getBoundingClientRect(), l = el.closest(".talk-log")!.getBoundingClientRect(); return r.bottom <= l.bottom + 1 && r.top >= l.top; }), "it's in sight");
        assert.equal(await page.locator(".msg.it .msg-text").last().textContent(), "Pasta, then.");
        await page.click(".offer >> text=Hatch…");
        const go = page.locator(".keep footer .main"), field = (label: string) => page.locator(`.keep [aria-label="${label}"]`);
        await page.waitForSelector(".keep-notes li >> nth=1");
        await page.waitForSelector(".keep-status >> text=Not kept: the price of the pan");
        assert.deepEqual([await field("Role").inputValue(), await field("Instructions").inputValue(), await field("Its personality").inputValue()], [DRAFT.job, DRAFT.role, DRAFT.personality]);
        await field("Its name").fill("Boo");
        await page.click(".keep .chip >> text=Warm");
        await page.locator(".keep-notes .tick").nth(1).click();
        await page.locator(".keep-notes li > span").first().fill("Ana is allergic to nuts and to eggs.");
        await field("Something to remember").fill("There are four of you.");
        await field("Something to remember").press("Enter");
        await page.click('.keep-looks [aria-label="Ghost"]');
        // (it runs on what the chat runs on, if they don't want anything else)
        await chips(page, "Opus 7", "High", "Auto", ".keep");
        await page.click(".keep .chip.effort");
        await page.click(".menu-item:has-text('Low')");
        await chips(page, "Opus 7", "Low", "Auto", ".keep");
        assert.equal(await go.textContent(), "Hatch Boo");
        // (it's still there after a look elsewhere)
        await page.keyboard.press(process.platform === "darwin" ? "Meta+n" : "Control+n");
        await page.waitForSelector(".begin");
        await page.click(".row.chat");
        assert.equal(await field("Its name").inputValue(), "Boo");
        assert.deepEqual(await page.locator(".keep-notes li:not(.off) > span").allTextContents(), ["Ana is allergic to nuts and to eggs.", "There are four of you."]);
        // (what's still in the field was meant to be kept as well)
        await field("Something to remember").fill("Fish on Fridays.");
        await go.click();
        await page.waitForSelector(".born:text('Boo')");
        await page.waitForSelector(".card");
        assert.equal(await page.textContent(".row.here .row-name"), "Boo");
        const dir = path.join(t.home, "assistants", "boo"), kept = (await t.call("snapshot")).assistants[0];
        assert.deepEqual([kept.job, kept.role, kept.personality, kept.species], [DRAFT.job, DRAFT.role, "Kind and patient. Asks how it went.", "boo"]);
        assert.deepEqual([kept.model, kept.effort, kept.permissions], ["claude-opus-7", "low", null]);
        await chips(page, "Opus 7", "Low", "Auto", ".card");
        assert.match(fs.readFileSync(path.join(dir, "memory", "from-the-chat.md"), "utf8"), /:\n\n- Ana is allergic to nuts and to eggs\.\n- There are four of you\.\n- Fish on Fridays\.\n$/);
        // The chat stays as it was, and says who came out of it.
        await page.click(".row.chat");
        await page.waitForSelector(".note >> text=Boo hatched from this chat");
        assert.equal(await page.locator(".offer, .keep").count(), 0);
        await page.click(".note >> text=Open");
        await page.waitForSelector(".pane:has-text('What\\'s for dinner')");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a no is for good, and what can't be read back can be written by hand", async () => {
    const t = await start(), { page } = t;
    try {
        await t.write("I like tea\n!draft nothing");
        await page.waitForSelector(".msg.it");
        await t.write(OFFER);
        await page.click(".offer >> text=No thanks");
        await page.waitForSelector(".offer", { state: "detached" });
        await page.reload();
        await page.waitForSelector(".msg.it");
        assert.equal(await page.locator(".offer").count(), 0);
        // (the user can still ask for it)
        await page.click('.head [aria-label="More"]');
        await page.click(".menu-item >> text=Hatch an assistant…");
        await page.waitForSelector(".keep-status >> text=Couldn't read the chat.");
        // (a name is enough for somebody new)
        assert.ok(await page.isEnabled(".keep footer .main"));
        await page.fill('.keep [aria-label="Its name"]', "");
        assert.ok(await page.isDisabled(".keep footer .main"));
        await page.fill('.keep [aria-label="Role"]', "Tea");
        await page.fill('.keep [aria-label="Its name"]', "Pip");
        await page.click(".keep footer >> text=Cancel");
        await page.waitForSelector(".keep", { state: "detached" });
        assert.equal((await t.call("snapshot")).assistants.length, 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a chat dropped on the assistants, and an assistant dropped on a room", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo", job: "Dinner", species: "boo", coat: "mint" });
        await t.call("open", { name: "Garden", members: [] });
        await t.write("I like tea");
        await page.waitForSelector(".row.chat");
        // (the list may be drawn again just as it's measured)
        const at = async (sel: string): Promise<[number, number]> => { for (;;) { const b = await page.locator(sel).first().boundingBox(); if (b) return [b.x + 40, b.y + b.height / 2]; } };
        const carry = async (from: string, to: string): Promise<void> => { await page.mouse.move(...await at(from)); await page.mouse.down(); await page.mouse.move(...await at(to), { steps: 6 }); };
        await carry(".row.agent", ".row.channel");
        await page.waitForSelector(".hand >> text=Joins Garden");
        await page.mouse.up();
        await t.until(() => JSON.parse(fs.readFileSync(path.join(t.home, "rooms", "garden", "room.json"), "utf8")).members[0] === "boo");
        assert.equal(await page.locator(".hand").count(), 0);
        assert.ok(await page.isVisible('.talk[data-kind="chat"]'), "it was carried, not clicked");
        await carry(".row.agent", ".row.channel");
        await page.waitForSelector(".hand >> text=Already in Garden");
        await page.keyboard.press("Escape");
        await page.waitForSelector(".hand", { state: "detached" });
        await page.mouse.up();
        await carry(".row.chat", ".row.agent");
        await page.waitForSelector(".hand >> text=Hatch an assistant");
        await page.mouse.up();
        await page.waitForSelector(".keep");
        await page.click(".row.agent");
        await page.waitForSelector(".composer textarea[placeholder^='Write to Boo']");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
