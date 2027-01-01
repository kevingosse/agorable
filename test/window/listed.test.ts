// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Another program to run on, picked from the public list: from the menu of what a chat runs on, from the settings, and on the very
// first day, when there's nothing else. And another version of it, and removed again.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import type { Listed } from "../../src/shared/types.ts";
import { until } from "../help.ts";
import { pretendList } from "../pretend-list.ts";
import { chips, labels, pick, shelves, start } from "./help.ts";

suite("the list of programs", { concurrency: 4 }, () => {

test("one is looked for, seen and added, a chat runs on it, and it's removed again", async () => {
    const list = await pretendList({ slow: 1500 }), { its, one, binary } = list;
    its.agents = [...its.agents, one("zed", "Zed", { npx: { package: "zed", args: [] } }), one("lost", "Lost", binary({ sha256: "" }))];
    const t = await start({ env: { AGORABLE_LIST_AT: list.at } }), { page } = t, sheet = page.locator(".sheet"), row = (id: string) => sheet.locator(`.its-model[data-id="${id}"]`);
    try {
        await page.click('[aria-label^="New chat"]');
        await page.click(".chip.runs-with");
        await page.click('.picker >> text="Providers…"');
        await page.click('.prov-new[data-id="listed"]:has-text("3 more, over ACP")');
        await row("stella").waitFor();
        assert.deepEqual(await sheet.locator(".its-model b").allTextContents(), ["Lost", "Stella", "Zed"]);
        await page.keyboard.type("stel");
        assert.deepEqual(await sheet.locator(".its-model b").allTextContents(), ["Stella"]);
        await page.keyboard.press("Backspace");
        await sheet.locator('input[type="search"]').fill("nobody has that");
        await sheet.locator("text=Not in the list").waitFor();
        await sheet.locator('input[type="search"]').fill("");

        // One that can't be checked is for the user to get.
        await row("lost").click();
        await sheet.locator("text=Lost isn't on this computer.").waitFor();
        assert.equal(await sheet.locator('a:has-text("Get Lost")').getAttribute("href"), "https://example.com/lost");
        await sheet.locator('button:has-text("Back")').click();

        await row("stella").click();
        assert.match(await sheet.innerText(), /^Stella\n[\s\S]*Stella does it all[\s\S]*Stella & Co, MIT[\s\S]*Run stella(\.cmd)? --acp, which can do anything you can[\s\S]*Downloads it from 127\.0\.0\.1/);
        // stopped halfway, and then not
        await sheet.locator('.main:has-text("Add")').click();
        await sheet.locator(".coming").waitFor();
        await sheet.locator('button:has-text("Stop")').click();
        await sheet.locator('button:has-text("Back")').waitFor();
        assert.equal(await sheet.locator(".wrong").innerText(), "", "that's what they wanted");
        await sheet.locator('.main:has-text("Add"):enabled').click();
        // It's there with the others now.
        const its_ = sheet.locator('.prov[data-id="stella"]');
        await its_.locator("small:text-is('7.1.0')").waitFor();
        await sheet.locator('button:has-text("Done")').click();
        await t.has((s) => s.harnesses.some((h: { id: string; models: unknown[] }) => h.id === "stella" && h.models.length > 1));
        await pick(page, "Nova 2", "Stella");
        await chips(page, "Stella Nova 2", null, "Accept edits");
        await t.write("!text Hello from Stella.");
        await page.waitForSelector(".msg >> text=Hello from Stella.");
        const boo = await t.call<string>("hatch", { name: "Boo", harness: "stella" });
        // What was added here can be removed here, and whoever needs it is named.
        await page.click(".chip.runs-with");
        assert.deepEqual(await shelves(page), ["Claude Code", "Stella"]);
        await page.click('.picker >> text="Providers…"');
        await its_.locator('[aria-label="More about Stella"]').click();
        await page.click('.menu-item:has-text("Remove")');
        await sheet.locator('h2:text-is("Remove Stella?")').waitFor();
        assert.match(await sheet.locator("p").innerText(), /^Boo runs on it, and sleeps until you pick something else\. Its folder goes to the (recycle bin|Trash)\.$/);
        await sheet.locator('.danger:has-text("Remove")').click();
        await sheet.locator('h2:text-is("Providers")').waitFor();
        await its_.waitFor({ state: "detached" }).catch((err: Error) => { throw new Error([err.message, ...t.errors].join("\n")); });
        await t.has((s) => !s.extensions.length && !s.harnesses.some((h: { id: string }) => h.id === "stella"));
        assert.ok(!fs.existsSync(path.join(t.home, "extensions", "stella")));
        await sheet.locator('button:has-text("Done")').click();
        await page.click(`.row[data-id="${boo}"]`);
        await page.waitForSelector(".begin.asleep .chip.runs-with[title$=\"isn't there any more\"]");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); list.close(); }
});

/** It was added a while ago, and there's another version of it in the list since then. */
async function older(env: Record<string, string> = {}, meanwhile = (_: string): void => {}) {
    const list = await pretendList({ slow: 1000 }), its = { AGORABLE_LIST_AT: list.at, ...env }, was = await start({ env: its });
    const [x] = await was.call<Listed[]>("listed");
    list.its.slow = 0;
    await was.call("addListed", "stella", x!.runs);
    await was.close(true);
    meanwhile(path.join(was.home, "extensions", "stella"));
    list.next();
    list.its.slow = 1000;
    const t = await start({ home: was.home, env: its }), sheet = t.page.locator(".sheet");
    await t.page.click(".side-foot >> text=Settings");
    await sheet.locator('.set-row[data-id="Providers"] button').click();
    return { ...t, list, sheet, row: sheet.locator('.prov[data-id="stella"]') };
}

test("another version of one takes its place, where they're added and removed", async () => {
    const t = await older(), { list, sheet, row, page } = t, programs = (): string[] => fs.readdirSync(path.join(t.home, "extensions", "stella")).filter((f) => f.startsWith(".")), [old] = programs();
    try {
        await row.locator('button:text-is("Update")').click();
        assert.match(await sheet.innerText(), /^Update Stella\n[\s\S]*Stella & Co, MIT, 1\.1\.0[\s\S]*Run stella(\.cmd)? --acp, which can do anything you can[\s\S]*Downloads it from 127\.0\.0\.1/);
        // back, and stopped halfway: it's as it was
        await sheet.locator('button:text-is("Back")').click();
        await row.locator('button:text-is("Update")').click();
        await sheet.locator('.main:text-is("Update")').click();
        await sheet.locator('.coming[aria-label="Updating Stella"]').waitFor();
        await sheet.locator('button:text-is("Stop")').click();
        await sheet.locator('button:text-is("Back")').click();
        assert.deepEqual(programs(), [old]);
        // (it's in the list too, for whoever looks for it there)
        await sheet.locator('.prov-new[data-id="listed"]').click();
        await sheet.locator('.its-model[data-id="stella"]:has-text("Update")').click();
        await sheet.locator('.main:text-is("Update")').click();
        await row.waitFor();
        assert.equal(await row.locator('button:text-is("Update")').count(), 0);
        await until(() => programs().length === 1 && programs()[0] !== old);
        await sheet.locator('.prov-new[data-id="listed"]').click();
        assert.ok(await sheet.locator('.its-model[data-id="stella"]:has-text("Added")').isDisabled());
        await sheet.locator('button:has-text("Cancel")').click();
        await sheet.locator('button:has-text("Done")').click();
        await page.keyboard.press("Escape");
        await page.click('[aria-label^="New chat"]');
        await pick(page, "Nova 2", "Stella");
        await t.write("!text Hello from the new one.");
        await page.waitForSelector(".msg >> text=Hello from the new one.");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); list.close(); }
});

test("one that has stopped working can have another version", async () => {
    const breaks = (dir: string): void => {
        const its = path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith("."))!, "in");
        for (const f of fs.readdirSync(its)) if (/^stella/.test(f)) fs.copyFileSync(path.join(its, "broken.cmd"), path.join(its, f));
        // (it isn't asked again what it has as long as that's known)
        fs.rmSync(path.join(dir, "..", "..", "extension-data", "stella", "runs-on.json"));
    };
    const t = await older({}, breaks), { list, sheet, row } = t;
    try {
        await row.locator('text="Stopped working"').waitFor();
        await row.locator('button:text-is("Update")').click();
        await sheet.locator('.main:text-is("Update")').click();
        await row.locator("small:text-is('7.1.0')").waitFor();
        assert.equal(await row.locator('button:text-is("Update")').count(), 0);
        await t.has((s) => s.harnesses.some((h: { id: string; models: unknown[] }) => h.id === "stella" && h.models.length > 1));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); list.close(); }
});

test("signing in comes first, and then it's in the menu", async () => {
    const t = await older({ PRETEND_SIGNED: "out" }), { list, sheet, row, page } = t;
    try {
        await row.locator('button:text-is("Sign in")').waitFor();
        await until(async () => {
            await row.locator('[aria-label="More about Stella"]').click();
            if ((await labels(page)).includes("Update…")) return true;
            await page.keyboard.press("Escape");
            return false;
        });
        assert.equal(await row.locator('button:text-is("Update")').count(), 0);
        await page.click('.menu-item:has-text("Update…")');
        await sheet.locator('h2:text-is("Update Stella")').waitFor();
        await sheet.locator('.main:text-is("Update")').click();
        await row.locator('button:text-is("Sign in")').waitFor();
        await row.locator('[aria-label="More about Stella"]').click();
        assert.ok(!(await labels(page)).includes("Update…"));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); list.close(); }
});

test("from the settings, and back to them; and what isn't there is asked of an assistant", async () => {
    const list = await pretendList(), t = await start({ env: { AGORABLE_LIST_AT: list.at } }), { page } = t, sheet = page.locator(".sheet"), opens = async (): Promise<void> => { await sheet.locator('.prov-new[data-id="listed"]').click(); await sheet.locator('.its-model[data-id="stella"]').waitFor(); };
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click(".side-foot >> text=Settings");
        await sheet.locator('.set-row[data-id="Providers"] button').click();
        await opens();
        await sheet.locator('button:has-text("Cancel")').click();
        await opens();
        await sheet.locator('.its-model[data-id="stella"]').click();
        await sheet.locator('.main:has-text("Add")').click();
        await sheet.locator('.prov[data-id="stella"]').waitFor();
        await sheet.locator('button:has-text("Done")').click();
        await sheet.locator('.set-row[data-id="Providers"] [title="Stella"]').waitFor();
        await sheet.locator('.set-row[data-id="Providers"] button').click();
        await opens();
        assert.ok(await sheet.locator('.its-model[data-id="stella"]').isDisabled());
        await sheet.locator('button:has-text("Something else…")').click();
        await page.click('.menu-item:has-text("New chat")');
        await sheet.waitFor({ state: "detached" });
        assert.equal(await page.inputValue(".composer textarea"), "I'd like assistants to be able to run on ");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); list.close(); }
});

test("on the very first day, with nothing else there", async () => {
    const list = await pretendList(), t = await start({ on: [], providers: [], env: { AGORABLE_LIST_AT: list.at } }), { page } = t;
    try {
        await page.click('.welcome .prov-new[data-id="listed"]');
        await page.locator('.sheet .its-model[data-id="stella"]').click();
        await page.locator('.sheet .main:has-text("Add")').click();
        await page.waitForSelector(".welcome", { state: "detached" });
        await page.waitForSelector(".chip.runs-with:has-text('Nova 2')");
        await t.write("!say Hello.");
        await page.waitForSelector(".msg >> text=Hello.");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); list.close(); }
});

});
