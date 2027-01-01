// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What assistants write to each other in private, for the user to follow.

import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { folder } from "../help.ts";
import { labels, start } from "./help.ts";

test("what they write to each other is in the list once they do, and the user can follow it there", async () => {
    const t = await start();
    try {
        const { page } = t, boo = await t.call<string>("hatch", { name: "Boo", job: "Bakes" }), pip = await t.call<string>("hatch", { name: "Pip" }), kit = await t.call<string>("hatch", { name: "Kit" });
        const row = page.locator('.side .row:has-text("Private messages")'), said = page.locator(".talk .msg.named"), heads = (): Promise<string[]> => page.locator(".talk .msg-who").evaluateAll((all) => all.map((el) => [...el.querySelectorAll(".msg-name")].map((n) => n.textContent).join(" > ")));
        await t.has((s) => s.assistants.length === 3);
        assert.equal(await row.count(), 0, "(there's nothing to see there yet)");
        await t.call("write", boo, '!tool send {"to":"Pip","text":"How much **flour** is left?"}\n!tool send {"to":"Kit","text":"Any mail?"}', []);
        await row.locator('.unread:text-is("2")').waitFor();
        await row.click();
        await said.nth(1).waitFor();
        assert.deepEqual(await heads(), ["Boo > Pip", "Boo > Kit"]);
        assert.deepEqual([await said.first().locator(".msg-text b").innerText(), await page.locator(".talk .composer").count(), await page.locator(".head .title").innerText()], ["flour", 0, "Private messages"]);
        await row.locator(".unread:empty").waitFor({ state: "attached" });
        // somebody answers while it's open: it's read as it comes
        await t.call("write", pip, '!tool send {"to":"Boo","text":"Two kilos"}\n!tool send {"to":"Boo","text":"And some rye"}', []);
        await said.nth(3).waitFor();
        assert.deepEqual(await heads(), ["Boo > Pip", "Boo > Kit", "Pip > Boo"], "(whoever goes on isn't named again)");
        await page.waitForTimeout(300);
        assert.equal(await row.locator(".unread").innerText(), "");
        // only one of them
        await page.click(".head .chip.to");
        assert.deepEqual(await labels(page), ["Everyone", "Boo", "Kit", "Pip"]);
        await page.click('.menu-item:has-text("Kit")');
        await page.waitForFunction(() => document.querySelectorAll(".talk .msg.named").length === 1);
        assert.deepEqual([await heads(), await page.locator(".head .chip.to").innerText()], [["Boo > Kit"], "Kit"]);
        await t.call("write", pip, '!tool send {"to":"Boo","text":"Not for Kit"}\n!tool send {"to":"Kit","text":"Hello Kit"}', []);
        await page.locator('.talk .msg.named:has-text("Hello Kit")').waitFor();
        assert.deepEqual(await heads(), ["Boo > Kit", "Pip > Kit"]);
        await page.click(".head .chip.to");
        await page.click('.menu-item:has-text("Everyone")');
        await said.nth(5).waitFor();
        // whoever got it is one click away, and so is all that they have to do with, from there
        await page.locator(".talk .msg-whom").first().click();
        await page.waitForSelector('.head .whose:has-text("Pip")');
        await page.click('.head button[aria-label="More"]');
        await page.click('.menu-item:has-text("Private messages")');
        await page.waitForSelector('.head .chip.to:has-text("Pip")');
        assert.deepEqual(await heads(), ["Boo > Pip", "Pip > Boo", "Pip > Kit"]);
        // found in there
        await page.keyboard.press("Control+f");
        await page.fill(".find input", "mail");
        await page.locator('.found[data-kind="said"]').first().waitFor();
        assert.equal(await page.locator(".find-in").innerText(), "in the private messages");
        await page.keyboard.press("Enter");
        await page.locator('.talk .msg.reached:has-text("Any mail?")').waitFor();
        assert.equal(await page.locator(".head .chip.to").innerText(), "Everyone", "(that one wasn't Pip's)");
        // cleared, and back
        const many = await said.count(), clears = async (): Promise<void> => { await page.click('.head button[aria-label="More"]'); await page.click('.menu-item:has-text("Clear")'); await page.locator('.talk .msg.note:has-text("Cleared")').waitFor(); };
        await clears();
        assert.equal(await said.count(), 0);
        await page.click('.talk .msg.note button:has-text("Bring it back")');
        await said.nth(many - 1).waitFor();
        // cleared and gone, and it's out of the list as soon as the user goes somewhere else
        await clears();
        await page.click('.talk .msg.note button:has-text("Delete")');
        await page.click(".sheet .btn.danger");
        await page.locator('.talk .msg.note button:has-text("Bring it back")').waitFor({ state: "detached" });
        await page.click('.side .row:has-text("Boo")');
        await row.waitFor({ state: "detached" });
        assert.ok(await page.locator('.side .row:has-text("Boo")').count());
        void kit;
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("somebody's are found however long ago they were, and the window opens there again", async () => {
    const home = folder(), at = Date.now() - 86_400_000, line = (i: number, from: string, to: string, text: string): string => JSON.stringify({ at: at + i * 1000, n: i, from: from.toLowerCase(), name: from, to: to.toLowerCase(), whom: to, text });
    fs.writeFileSync(path.join(home, "between.jsonl"), `${[line(1, "Kit", "Boo", "The first one"), ...Array.from({ length: 900 }, (_, i) => line(i + 2, i % 2 ? "Boo" : "Pip", i % 2 ? "Pip" : "Boo", `number ${i}`)), line(902, "Gone", "Kit", "The last one")].join("\n")}\n`);
    let t = await start({ home });
    try {
        for (const name of ["Boo", "Pip", "Kit", "Milo"]) await t.call("hatch", { name });
        await t.page.locator('.side .row:has-text("Private messages") .unread').waitFor();
        await t.page.click('.side .row:has-text("Private messages")');
        await t.page.locator('.talk .msg.named:has-text("The last one")').waitFor();
        await t.page.click(".head .chip.to");
        assert.deepEqual(await labels(t.page), ["Everyone", "Boo", "Kit", "Milo", "Pip"]);
        await t.page.click('.menu-item:has-text("Milo")');
        await t.page.locator('.talk .msg.note:has-text("Nothing yet")').waitFor();
        assert.equal(await t.page.locator(".talk .msg.named").count(), 0);
        await t.page.click(".head .chip.to");
        await t.page.click('.menu-item:has-text("Kit")');
        await t.page.locator('.talk .msg.named:has-text("The first one")').waitFor();
        assert.deepEqual(await t.page.locator(".talk .msg.named").evaluateAll((all) => all.map((el) => el.querySelector(".msg-who")!.textContent!.replace(/\d\d:\d\d.*/, ""))), ["KitBoo", "GoneKit"]);
        assert.deepEqual(t.errors, []);
        await t.close(true);
        t = await start({ home });
        await t.page.locator('.head .title:has-text("Private messages")').waitFor();
        await t.page.locator('.talk .msg.named:has-text("The last one")').waitFor();
    } finally { await t.close(); }
});
