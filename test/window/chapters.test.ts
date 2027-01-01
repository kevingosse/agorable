// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The conversations that somebody has had, in the window: on their page, behind the clock, and gone on with.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import type { Chapter, Line } from "../../src/shared/types.ts";
import { before, folder } from "../help.ts";
import { labels, start } from "./help.ts";

const HOUR = 3600_000, ABOUT = ["the boiler", "the two hens", "the south wall", "the lemon tree", "the greenhouse", "the snails", "the compost"];
/** One for each of those, the last one yesterday. */
const had = (): Line[] => ABOUT.flatMap((what, i) => {
    const at = Date.now() - (ABOUT.length - i) * 24 * HOUR;
    return [{ at, from: "app", turn: "up", text: "Woke up" }, { at: at + 1000, from: "you", id: `y${i}`, text: `What about ${what}?` }, { at: at + 2000, from: "boo", name: "Boo", text: `Something about ${what}.` }, { at: at + 3000, from: "app", turn: "down", text: "Went to sleep" }] as Line[];
});
const home = (): string => { const dir = folder(); before(dir, { people: [{ id: "boo", name: "Boo", job: "The garden" }, { id: "pip", name: "Pip", job: "Dinner" }], lines: { boo: had() } }); return dir; };
const rows = (page: Page): Promise<string[]> => page.locator(".begin .talked-row span").allInnerTexts(), said = (page: Page): Promise<string[]> => page.locator(".talk .msg:not(.note, .day) .msg-text").allInnerTexts();
const placeholder = (page: Page): Promise<string | null> => page.locator(".pane .composer textarea").getAttribute("placeholder");
const clock = async (page: Page): Promise<string[]> => { await page.click(".head .to-chapters"); await page.waitForSelector(".menu-item"); return labels(page); };

test("what's written on somebody's page begins another conversation, and the ones before are under it", async () => {
    const t = await start({ home: home() }), { page } = t;
    try {
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.somebody.asleep .talked-row");
        assert.deepEqual(await rows(page), ["What about the compost", "What about the snails", "What about the greenhouse", "What about the lemon tree", "What about the south wall"]);
        assert.equal(await page.locator(".begin .talked-row time").first().innerText(), "Yesterday");
        // (they're all there already, so there's nothing in the head for that)
        assert.equal(await page.locator(".head .to-chapters").count(), 0);
        await page.click(".begin .more-of:text-is('2 more')");
        assert.deepEqual([(await rows(page)).slice(5), await page.locator(".begin .more-of").count()], [["What about the two hens", "What about the boiler"], 0]);

        await t.write("!say Nothing but the new one.");
        await page.waitForSelector(".talk .msg.it >> text=Nothing but the new one.");
        assert.deepEqual(await said(page), ["!say Nothing but the new one.", "Nothing but the new one."]);
        await t.idle("boo");
        // the same list is behind the clock now, and the one that's shown is ticked
        const all = await clock(page);
        assert.deepEqual([all[0], all.length, all[2]], ["New conversation", 9, "What about the compost"]);
        assert.deepEqual(await page.locator(".menu-item.on .menu-label").allInnerTexts(), [all[1]]);
        await page.keyboard.press("Escape");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("one that's clicked is back, and goes on with all that was said in it", async () => {
    const t = await start({ home: home() }), { page } = t;
    try {
        await page.click('.row[data-id="boo"]');
        await page.click(".begin .talked-row button:has-text('the lemon tree')");
        await page.waitForSelector(".talk .msg.it");
        assert.deepEqual([await said(page), await placeholder(page)], [["What about the lemon tree?", "Something about the lemon tree."], "Go on with this"]);
        // (its program doesn't have that one any more)
        await page.waitForSelector(".now-cost:text-matches('^Carrying this over to Claude Code will cost about \\\\d+ tokens\\\\.$')");
        // (words of the program's own, such as "!say", go to it alone)
        await t.write("And now?\n!say So it goes on.");
        await page.waitForSelector(".talk .msg.it >> text=So it goes on.");
        await t.idle("boo");
        assert.deepEqual(await said(page), ["What about the lemon tree?", "Something about the lemon tree.", "And now?\n!say So it goes on.", "So it goes on."]);
        assert.equal(await page.locator(".now-cost").count(), 0);
        assert.ok(t.entries("Boo").some((e) => e.got?.includes("Something about the lemon tree.")), "it was told what was said before");
        // that's no other one, and it's the last one now
        const all = await t.call<Chapter[]>("chaptersOf", "boo");
        assert.deepEqual([all.length, all[0]!.title], [7, "What about the lemon tree"]);

        // asleep again: what was said stays there, and from the list it's their page
        await t.write("!tool sleep");
        await page.waitForSelector(".talk .msg.note:has-text('Went to sleep') >> nth=1");
        await t.has((s) => s.assistants.find((x: { id: string }) => x.id === "boo").live.status === "asleep");
        assert.equal(await placeholder(page), "Go on with this");
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.somebody.asleep");
        assert.equal((await rows(page))[0], "What about the lemon tree");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("another one with somebody who's in the middle of something, and back to the one before", async () => {
    const t = await start({ home: home() }), { page } = t;
    try {
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.somebody");
        await t.write("!say The first one.");
        await page.waitForSelector(".talk .msg.it >> text=The first one.");
        await t.write("!busy 60000");
        await t.has((s) => s.assistants.find((x: { id: string }) => x.id === "boo").live.status !== "idle");
        await clock(page);
        await page.click(".menu-item:has-text('New conversation')");
        await page.waitForSelector(".begin.somebody:not(.asleep)");
        await page.waitForSelector(".begin .mail:has-text('Boo is busy in another conversation. Writing here stops that.')");
        // (what's begun there is still there after a look elsewhere)
        await page.fill(".composer textarea", "!say The second one.");
        await page.click('.row[data-id="pip"]');
        await page.waitForSelector(".begin h2:text-is('Pip')");
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".talk .msg.it >> text=The first one.");
        await page.click(".head .dots-menu, .head button[title='More']");
        await page.click(".menu-item:has-text('New conversation')");
        await page.waitForSelector(".begin.somebody:not(.asleep)");
        assert.equal(await page.inputValue(".composer textarea"), "!say The second one.");
        await page.press(".composer textarea", "Enter");
        await page.waitForSelector(".talk .msg.it >> text=The second one.");
        assert.deepEqual(await said(page), ["!say The second one.", "The second one."]);

        const [now, was] = await t.call<Chapter[]>("chaptersOf", "boo");
        assert.deepEqual([now!.title, was!.title], ["say The second one", "say The first one"].map((x) => `!${x}`));
        await clock(page);
        await page.click(`.menu-item:has-text("${was!.title}")`);
        await page.waitForSelector(".talk .msg.it >> text=The first one.");
        assert.equal(await placeholder(page), "Go on with this");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("one is called something else, and one is deleted", async () => {
    const t = await start({ home: home() }), { page } = t;
    try {
        await page.click('.row[data-id="boo"]');
        const row = (what: string) => page.locator(".begin .talked-row", { hasText: what });
        await row("the snails").locator("button[title='More']").click();
        await page.click(".menu-item:has-text('Rename')");
        await page.fill(".talked-row input", "Who eats the lettuce");
        await page.press(".talked-row input", "Enter");
        await row("Who eats the lettuce").waitFor();
        await row("the compost").click({ button: "right" });
        await page.click(".menu-item:has-text('Delete')");
        await page.waitForSelector(".sheet h2:text-is('Delete this conversation?')");
        await page.click(".sheet .btn:text-is('Delete')");
        await row("the compost").waitFor({ state: "detached" });
        assert.deepEqual([(await rows(page))[0], (await t.call<Chapter[]>("chaptersOf", "boo")).length], ["Who eats the lettuce", 6]);

        // the one that's shown, from its own menu: that leads back to their page
        await row("Who eats the lettuce").locator("button").first().click();
        await page.waitForSelector(".talk .msg.it");
        await page.click(".head button[title='More']");
        await page.click(".menu-item:has-text('Delete conversation')");
        await page.click(".sheet .btn:text-is('Delete')");
        await page.waitForSelector(".begin.somebody .talked-row");
        assert.deepEqual([(await rows(page))[0], (await t.call<Chapter[]>("chaptersOf", "boo")).length], ["What about the greenhouse", 5]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what's said in one that isn't shown is marked there until it's read", async () => {
    const t = await start({ home: home() }), { page } = t, news = (): Promise<string> => page.locator('.side .row[data-id="boo"] .unread').innerText();
    try {
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.somebody");
        await t.write("!say One.\n!busy 3000\n!say Two.");
        await page.waitForSelector(".talk .msg.it >> text=One.");
        // (an earlier one is shown when the next one comes)
        await clock(page);
        await page.click(".menu-item:has-text('the compost')");
        await page.waitForSelector(".talk .msg.it >> text=Something about the compost.");
        await t.until(async () => (await news()) === "1");
        assert.equal(await page.locator(".head .to-chapters.news").count(), 1);
        await page.click(".head .to-chapters");
        await page.waitForSelector(".menu-item:has(.is-new)");
        assert.equal(await page.locator(".menu-item:has(.is-new)").count(), 1);
        await page.click(".menu-item:has(.is-new)");
        await page.waitForSelector(".talk .msg.it >> text=Two.");
        await t.until(async () => (await news()) === "");
        assert.equal(await page.locator(".head .to-chapters.news").count(), 0);
        // (and from the list, it's what they've said that one gets to, also when they've slept and are in another one since)
        await t.idle("boo");
        await page.click('.row[data-id="pip"]');
        await t.call("write", "boo", "!say Three.\n!tool sleep");
        await t.has((s) => s.unread.boo === 1 && s.assistants.find((x: { id: string }) => x.id === "boo").live.status === "asleep");
        await t.call("wake", "boo");
        await t.idle("boo");
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".talk .msg.it >> text=Three.");
        await t.until(async () => (await news()) === "");
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".talk:not(:has(.msg.it))");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what was said in an earlier one is found, and leads there", async () => {
    const t = await start({ home: home() }), { page } = t;
    try {
        await page.keyboard.press("Control+k");
        await page.fill(".find input", "about the greenhouse");
        await page.locator(".found", { hasText: "Something about the greenhouse." }).click();
        await page.waitForSelector(".talk .msg.it >> text=Something about the greenhouse.");
        assert.deepEqual([await said(page), await placeholder(page)], [["What about the greenhouse?", "Something about the greenhouse."], "Go on with this"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a room that was cleared is back in one click, whatever was said there since", async () => {
    const t = await start({ home: home() }), { page } = t, row = '.row[data-id="room:shed"]';
    try {
        await t.call("open", { name: "Shed", members: [] });
        for (const words of ["Who has the key?", "And the can?"]) await t.call("speak", "shed", words, null, []);
        await page.click(row);
        await page.waitForSelector(".talk .msg >> text=And the can?");
        await page.click(row, { button: "right" });
        await page.click('.menu-item:has-text("Clear")');
        await page.waitForSelector(".talk .msg.note >> text=Cleared");
        await t.write("It was in the sink.");
        await page.waitForSelector(".talk .msg >> text=It was in the sink.");
        assert.deepEqual(await said(page), ["It was in the sink."]);
        await page.click('.talk .msg.note button:has-text("Bring it back")');
        await page.waitForSelector(".talk .msg >> text=Who has the key?");
        assert.deepEqual(await said(page), ["Who has the key?", "And the can?", "It was in the sink."]);
        assert.equal(await page.locator(".talk .msg.note").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});
