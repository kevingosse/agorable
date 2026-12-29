// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { folder } from "../help.ts";
import { start } from "./help.ts";

suite("begin", { concurrency: 3 }, () => {

test("the first assistant: from an idea to its first answer, to sleep, and back after a restart", async () => {
    const t = await start(), { page } = t;
    try {
        await page.click('.idea:has-text("Taxes and papers")');
        await page.fill('input[aria-label="Name"]', "Obol");
        await page.click("text=Say hello to Obol");
        await page.waitForSelector(".begin.asleep h2:text('Obol')");
        assert.equal(await page.getAttribute(".composer textarea", "placeholder"), "Write to Obol, and it wakes up");

        // What's said is shown as text: nothing in a message can become a part of the page, and only web links are links.
        await t.write("!say **Due** on the 15th <img src=x onerror=alert(1)> [here](https://example.com/a) [there](javascript:alert(1))");
        const said = page.locator(".msg.it .msg-text");
        await said.waitFor();
        assert.equal(await said.locator("b").textContent(), "Due");
        assert.equal(await said.locator("img").count(), 0);
        assert.deepEqual(await said.locator("a").evaluateAll((all) => all.map((a) => a.getAttribute("href"))), ["https://example.com/a"]);
        await t.idle("obol");

        // When it goes to sleep, what it said last stays there to be read.
        await t.write("!say Good night\n!tool sleep");
        await page.waitForSelector(".msg.note:has-text('Went to sleep')");
        assert.equal(await page.locator(".talk .msg.it").count(), 2);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(true); }

    const again = await start({ home: t.home });
    try {
        await again.page.waitForSelector(".begin.asleep");
        assert.match(await again.page.textContent(".times button") ?? "", /Good night/);
        await again.page.click(".times button");
        await again.page.waitForSelector(".talk .msg.it >> nth=1");
        assert.deepEqual(again.errors, []);
    } finally { await again.close(); }
});

test("without Claude Code, it says what's missing", async () => {
    const home = folder(), t = await start({ home, claude: path.join(home, "nothing"), env: { PATH: process.env.SystemRoot ? `${process.env.SystemRoot}\\System32` : "/usr/bin:/bin", USERPROFILE: home, HOME: home, APPDATA: home, SHELL: "/bin/sh" } });
    try {
        await t.page.waitForSelector("text=Something to run on");
        assert.equal(await t.page.getAttribute(".begin a", "href"), "https://claude.com/claude-code");
        // (and somebody who's there already says why it can't start, after what it was told)
        const id = await t.call<string>("hatch", { name: "Boo" });
        await t.page.click('.row[data-id="boo"]');
        await t.page.waitForSelector(".begin.asleep");
        await t.write("Hello?");
        await t.page.waitForSelector(".msg.note:has-text(\"isn't on this computer\")");
        assert.deepEqual((await t.call("snapshot")).lines[id].map((l: { from: string }) => l.from), ["you", "app"]);
    } finally { await t.close(); }
});

test("the card: what's changed there is in its folder", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo", job: "Dinner", species: "boo", coat: "mint" });
        await t.call("hatch", { name: "Inky" });
        await t.call("open", { name: "Garden" });
        await page.click('.row[data-id="boo"]');
        await page.click(".head >> text=About");
        await page.fill('.card textarea[aria-label="Role"]', "Cooks.");
        await page.click('.card textarea[aria-label="Personality"]');
        await page.keyboard.type("Warm.");
        await page.click(".card .chip:text-is('Garden')");
        await page.click(".card >> text=Add somebody");
        await page.click(".menu-item:has-text('Inky')");
        await page.waitForSelector(".card .who-chip:has-text('Inky')");
        const dir = path.join(t.home, "assistants", "boo");
        assert.equal(fs.readFileSync(path.join(dir, "instructions.md"), "utf8"), "# Role\n\nCooks.\n\n# Personality\n\nWarm.\n");
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.home, "allowed.json"), "utf8")).boo.wakes, ["inky"]);
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.home, "rooms", "garden", "room.json"), "utf8")).members, ["boo"]);
        // how much it asks: as in the settings, until it has its own
        await page.click("text=Settings");
        await page.click(".sheet .permissions");
        await page.click(".menu-item:has-text('Asks first')");
        await page.click(".sheet >> text=Done");
        await page.waitForSelector(".card .permissions:has-text('Asks first')");
        await page.click(".card .permissions");
        await page.click(".menu-item:has-text('except for files')");
        await page.waitForSelector(".card .permissions:has-text('except for files')");
        assert.equal(JSON.parse(fs.readFileSync(path.join(t.home, "allowed.json"), "utf8")).boo.permissions, "edits");
        // another name and body: it's still the same one
        await page.click('.card [aria-label="Another name, or another body"]');
        await page.fill('.sheet input[aria-label="Name"]', "Casper");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector('.row[data-id="boo"] .row-name:text-is("Casper")');
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("something to do at a set time: set, changed and taken away on its card", async () => {
    const t = await start(), { page } = t, times = async () => (await t.call("snapshot")).assistants[0].times;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await page.click(".head >> text=About");
        await page.click(".card .add-time");
        const go = page.locator(".sheet-foot .main");
        assert.ok(await go.isDisabled(), "with nothing to do yet");
        await page.fill(".sheet textarea", "Look at what's due");
        await page.fill('.sheet input[type="time"]', "07:30");
        for (const day of ["Saturday", "Sunday"]) await page.click(`.sheet .day[aria-label="${day}"]`);
        await go.click();
        await page.locator(".card .time-row", { hasText: "On weekdays" }).waitFor();
        assert.deepEqual((await times()).map(({ id: _, ...x }: { id: string }) => x), [{ at: "07:30", days: [1, 2, 3, 4, 5], what: "Look at what's due" }]);
        await page.locator(".begin.asleep .when-next", { hasText: "Wakes up" }).waitFor();
        // (hours are written as the system does, and not as its language does)
        const region = await t.app.evaluate(({ app }) => app.getSystemLocale());
        assert.equal(await page.textContent(".card .time-row b"), new Date(2026, 0, 1, 7, 30).toLocaleTimeString(region, { hour: "2-digit", minute: "2-digit" }));
        // no day at all isn't every day
        await page.click(".card .time-row");
        for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) await page.click(`.sheet .day[aria-label="${day}"]`);
        assert.ok(await go.isDisabled());
        await page.click('.sheet .day[aria-label="Sunday"]');
        await go.click();
        await page.locator(".card .time-row", { hasText: "On Sunday" }).waitFor();
        await page.click(".card .time-row");
        await page.click(".sheet >> text=Remove it");
        await page.waitForFunction(() => !document.querySelector(".time-row") && !document.querySelector(".when-next"));
        assert.deepEqual(await times(), []);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
