// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The page with the settings: what's picked by its picture, what's a step further in there, and the way back out of it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { leave, pictured, toSettings, start } from "./help.ts";

test("what's shown as a picture is picked with a click, and its scene only plays with the mouse on it", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo", species: "boo", coat: "mint" });
        await toSettings(page, "notifications");
        const mine = page.locator(pictured("Notifications", "mine")), none = page.locator(pictured("Notifications", "nothing")), plays = (): Promise<number> => page.locator(".mini:not(.holds)").count();
        assert.deepEqual([await mine.getAttribute("aria-checked"), await plays()], ["true", 0]);
        await mine.hover();
        assert.equal(await plays(), 1);
        await none.click();
        await t.has((s) => s.settings.tell === "nothing");
        // (there's nothing to show, and nobody to show it)
        await page.locator('[data-part="Shown by"]').waitFor({ state: "hidden" });
        assert.deepEqual([await mine.getAttribute("aria-checked"), await none.getAttribute("aria-checked"), await plays()], ["false", "true", 1]);
        // each of them can be picked, and each picture is there
        for (const [tab, part, all, is] of [["general", "Look", ["system", "light", "dark"], "look"], ["general", "When the window is closed", [true, false], "stays"], ["mascots", "On the desktop", [2, 4, 3], "size"], ["mascots", "In the conversation", ["up", "peeks", "off"], "perch"], ["assistants", "Permissions", ["edits", "ask", "never", "auto"], "permissions"]] as const) {
            await toSettings(page, tab);
            for (const x of all) { await page.click(pictured(part, x)); await t.has((s) => s.settings[is] === x); await page.waitForSelector(`${pictured(part, x)}[aria-checked="true"]`); }
        }
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("one step further in there, back, and out to where they were; only a question is asked in front of it", async () => {
    const t = await start(), { page } = t, step = page.locator(".settings .step"), asked = page.locator(".sheet-wrap .sheet");
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await page.fill(".begin.asleep textarea", "Half a");
        await toSettings(page, "servers");
        // (there's nowhere that this one could be)
        for (const out of ["Cancel", "Escape", "‹"]) {
            await page.fill(".mcp-box", "https://localhost:1/mcp");
            await page.click('.mcp-go >> text="Next"');
            await step.waitFor();
            assert.equal(await asked.count(), 0);
            if (out === "Escape") await page.keyboard.press(out); else if (out === "‹") await page.click(".step-back"); else await step.locator(`button:text-is("${out}")`).click();
            await step.waitFor({ state: "detached" });
            await page.locator(".mcp-box").waitFor();
        }
        await page.click('.mcp-go >> text="Next"');
        await step.locator('.chip.on:has-text("Boo")').waitFor();
        await step.locator('.main:text-is("Add")').click();
        const row = page.locator(".settings .prov");
        await row.waitFor();
        // whoever says no is still in the step where that was asked
        await row.locator(".mcp-who").click();
        await step.locator('button:has-text("Remove")').click();
        await asked.locator('button:text-is("Cancel")').click();
        assert.deepEqual([await step.count(), await asked.count()], [1, 0]);
        await step.locator('button:has-text("Remove")').click();
        await asked.locator(".danger").click();
        await row.waitFor({ state: "detached" });
        assert.deepEqual([await step.count(), await asked.count()], [0, 0]);
        // what's asked from the list isn't a part of the settings: that's in front of them
        await page.click('[aria-label="New assistant"]');
        await asked.waitFor();
        await page.keyboard.press("Escape");
        await asked.waitFor({ state: "detached" });
        await page.locator(".settings").waitFor();
        await page.click(".settings-room");
        await page.keyboard.press("Escape");
        await page.waitForSelector(".settings", { state: "detached" });
        assert.equal(await page.inputValue(".begin.asleep textarea"), "Half a");
        // the same tab is there again, and a click in the list leaves them too
        await page.click(".side-foot .side-link");
        assert.equal(await page.locator('.tab[aria-selected="true"]').innerText(), "MCP servers");
        await leave(page);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});
