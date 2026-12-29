// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { start } from "./help.ts";

suite("memory", { concurrency: 2 }, () => {

test("looking inside: its files, what's new in them, and telling it what's wrong", async () => {
    const t = await start(), { page } = t, dir = path.join(t.home, "assistants/boo/memory");
    let at = Date.now() / 1000 - 9000;
    const write = (name: string, text: string): void => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); at += 60; fs.utimesSync(f, at, at); };
    const said = (): Promise<string> => page.locator(".leaf-body").innerText(), fresh = (): Promise<string[]> => page.locator(".leaf-body .just-in").allInnerTexts();
    try {
        await t.call("hatch", { name: "Boo", species: "fox" });
        write("trips/rome.md", "Rome\n");
        write("tea.md", "---\nname: tea\ndescription: How they like it\n---\n\n# Tea\n\n- Green\n- No sugar\n\n| When | How much |\n| --- | --- |\n| Morning | A lot |\n");
        write("MEMORY.md", "- [Tea](tea.md): how they like it\n- [[trips/rome]]\n- `trips/rome.md`\n- <script>window.bad = 1</script> and <img src=x onerror=\"window.bad = 2\">\n");
        await page.click('.row[data-id="boo"]');
        // (from the page of somebody who's asleep, the last one that was written comes first)
        await page.click('.begin.asleep >> text=its memory');
        await page.waitForSelector(".sheet .leaf");
        assert.deepEqual(await page.locator(".tree button, .tree b").allInnerTexts(), ["MEMORY.md", "tea.md", "trips", "rome.md"]);
        assert.match(await said(), /<script>window\.bad = 1<\/script>/);
        assert.equal(await page.evaluate(() => (window as any).bad), undefined);
        assert.equal(await page.locator(".new-dot").count(), 0, "all of it would be new the first time");
        for (const [link, to] of [["Tea", "tea.md"], ["trips/rome", "rome.md"]]) {
            await page.click(`.leaf-body button.inline:text-is("${link}")`);
            await page.waitForSelector(`.leaf-head b:text-is("${to}")`);
            await page.click('.tree >> text=MEMORY.md');
            await page.waitForSelector('.leaf-head b:text-is("MEMORY.md")');
        }
        await page.click('.leaf-body button.inline:has(code)');
        await page.waitForSelector('.leaf-head b:text-is("rome.md")');

        // it writes while somebody's looking, and that's seen as soon as it's done
        write("tea.md", "---\nname: tea\ndescription: How they like it, and when\n---\n\n# Tea\n\n- Green, or white\n- No sugar\n  - Honey is fine\n\n| When | How much |\n| --- | --- |\n| Morning | A lot |\n| Evening | https://example.com/none |\n\n```\nboil 80\nwait 3\n```\n");
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await page.waitForSelector('.tree button:has-text("tea.md") .new-dot');
        await page.click('.tree >> text=tea.md');
        await page.waitForSelector(".leaf-body .just-in");
        assert.deepEqual(await fresh(), ["description: How they like it, and when", "Green, or white", "Honey is fine", "Evening\thttps://example.com/none", "boil 80", "wait 3"]);
        assert.equal(await page.locator(".leaf-body a").getAttribute("href"), "https://example.com/none", "what marks a line isn't a part of it");
        assert.ok(!/[\uE000-\uF8FF]/.test(await said()));
        assert.equal(await page.locator(".new-dot").count(), 0);
        await page.click('.tree >> text=MEMORY.md');
        await page.click('.tree >> text=tea.md');
        await page.waitForSelector('.leaf-head b:text-is("tea.md")');
        assert.deepEqual(await fresh(), [], "it was looked at");

        // what's picked in there is what's wrong. It does the writing: that goes in the box, for the user to send
        await page.locator(".leaf-body li", { hasText: "No sugar" }).evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el.firstChild!); getSelection()!.removeAllRanges(); getSelection()!.addRange(r); });
        await page.click("text=Correct it…");
        await page.waitForSelector(".sheet", { state: "detached" });
        assert.equal(await page.inputValue(".composer textarea"), "In tea.md, where it says “No sugar”: ");
        await page.keyboard.type("two, in the morning");
        await page.keyboard.press("Enter");
        await t.until(() => t.entries("Boo").some((e) => e.got === "In tea.md, where it says “No sugar”: two, in the morning"));

        // from its card too
        await page.click(".head >> text=About");
        await page.waitForSelector(".its-memory >> text=3 files");
        await page.click(".its-memory");
        await page.waitForSelector('.leaf-head b:text-is("tea.md")');
        await page.keyboard.press("Escape");
        await page.waitForSelector(".sheet", { state: "detached" });
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("one with nothing in it yet, and what can't be read", async () => {
    const t = await start(), { page } = t, dir = path.join(t.home, "assistants/pip/memory");
    try {
        await t.call("hatch", { name: "Pip", species: "owl" });
        await page.click('.row[data-id="pip"]');
        await page.click(".head >> text=About");
        await page.click(".its-memory");
        await page.waitForSelector(".tree >> text=Nothing yet");
        fs.writeFileSync(path.join(dir, "first.txt"), "One <b>line</b>\n\n  and another");
        fs.writeFileSync(path.join(dir, "x.bin"), Buffer.from([0, 1, 2]));
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await page.waitForSelector('.leaf-head b:text-is("first.txt")');
        assert.match(await page.locator(".leaf-body").innerText(), /One <b>line<\/b>\n\s*\n {2}and another/);
        await page.click('.tree >> text=x.bin');
        await page.waitForSelector(".leaf-body >> text=It isn't text");
        fs.rmSync(path.join(dir, "x.bin"));
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await page.waitForSelector('.leaf-head b:text-is("first.txt")');
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
