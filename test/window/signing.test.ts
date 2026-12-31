// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Signing in where the programs are added and removed: on the very first page, and on the screen with all of them.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { pretendList } from "../pretend-list.ts";
import { comesBack, start } from "./help.ts";

const WRONG = "That code is too old, or it's for somebody else. Sign in once more, and paste the one that you're given then.";
/** The row of one of them, what's on its terminal, and what can be done there. */
function rowOf(page: Page, id: string) {
    const row = page.locator(`.prov[data-id="${id}"]`), head = row.locator(".prov-head");
    return {
        row, head,
        shows: (what: string): Promise<void> => row.locator(`.prov-shell .xterm-rows >> text=${what}`).first().waitFor(),
        /** What's said there, and the button next to it. */
        says: async (...is: string[]): Promise<void> => { const all = head.locator(".prov-is, .btn"); for (let left = 400; left; left--) { if ((await all.allInnerTexts()).join() === is.join()) return; await page.waitForTimeout(40); } assert.deepEqual(await all.allInnerTexts(), is); },
        click: (what: string): Promise<void> => head.locator(`.btn:text-is("${what}")`).click(),
    };
}
/** Whether what's typed goes into the terminal in there. */
const listens = (page: Page): Promise<unknown> => page.waitForFunction(() => !!document.activeElement?.closest(".prov-shell"));
const types = async (page: Page, what: string): Promise<void> => { await listens(page); await page.keyboard.type(what); };
const seen = (el: Locator): Promise<boolean> => el.evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
async function providers(page: Page): Promise<Locator> {
    await page.click("text=Settings");
    await page.click('.sheet .set-row[data-id="Providers"] button');
    await page.waitForSelector('.sheet h2:text-is("Providers")');
    return page.locator(".sheet");
}

suite("signing in", { concurrency: 3 }, () => {

test("the very first time, nobody's signed in: that's done right there, in the terminal of that program, and then one can ask", async () => {
    const t = await start({ on: ["claude", "codex"], providers: [], env: { PRETEND_SIGNED: "out" } }), { page } = t, { row, shows, says, click } = rowOf(page, "claude"), done = page.locator(".welcome-on");
    try {
        await page.click('.welcome .prov-new[data-id="claude"]');
        await shows("Paste the code here");
        await says("Not signed in", "Cancel");
        assert.ok(!await done.isVisible());
        assert.ok(await seen(row));
        // The address is a link, also where it goes on in the next line.
        await t.app.evaluate(({ shell }) => { (globalThis as any).opened = []; shell.openExternal = async (u: string) => { (globalThis as any).opened.push(u); }; });
        const lines = row.locator(".xterm-rows > div");
        for (const what of ["https://", "end=1"]) {
            const at = (await lines.filter({ hasText: what }).boundingBox())!;
            await page.mouse.move(at.x + 40, at.y + at.height / 2);
            await page.waitForTimeout(150);
            await page.mouse.click(at.x + 40, at.y + at.height / 2);
        }
        const opened = await t.app.evaluate(() => (globalThis as any).opened as string[]);
        assert.deepEqual([opened.length, new Set(opened).size, /^https:\/\/example\.com\/sign-in\?for=\d{90}&end=1$/.test(opened[0]!)], [2, 1, true]);
        // What's typed goes in there, also when all of the page is made again.
        await types(page, "43");
        await t.call("set", { look: "dark" });
        await shows("43");
        await types(page, "21");
        await page.keyboard.press("Enter");
        await row.locator(".wrong").waitFor();
        assert.equal(await row.locator(".wrong").innerText(), WRONG);
        await says("Not signed in", "Sign in");
        assert.equal(await row.locator(".prov-shell").count(), 0);
        await click("Sign in");
        await shows("Paste the code here");
        assert.equal(await row.locator(".wrong").count(), 0);
        await types(page, "1234");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".welcome", { state: "detached" });
        await t.write("Hello");
        await page.waitForSelector(".msg.it >> text=You said: Hello");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the very first time, it can be left for later, and what's added next takes its place", async () => {
    const t = await start({ on: ["claude", "codex"], providers: [], env: { PRETEND_SIGNED: "out:claude" } }), { page } = t, { row, shows, says, click } = rowOf(page, "claude"), done = page.locator('.welcome-on .btn:text-is("Done")');
    try {
        await page.click('.welcome .prov-new[data-id="claude"]');
        await shows("Paste the code here");
        // They look at something else in the middle of it, and it's in there too: it's still the same one afterwards.
        const over = await providers(page), typed = (inside: string, what: string): Promise<void> => page.locator(`${inside} .prov-shell .xterm-rows >> text=${what}`).first().waitFor();
        await typed(".sheet", "Paste the code here");
        await page.click(".sheet .prov-shell .xterm-screen");
        await page.keyboard.type("12");
        for (const inside of [".sheet", ".welcome"]) await typed(inside, "12");
        await over.locator('.sheet-foot >> text="Done"').click();
        await page.keyboard.press("Escape");
        await page.click(".welcome .prov-shell .xterm-screen");
        await page.keyboard.type("3");
        await typed(".welcome", "123");
        await page.click('[aria-label^="New chat"]');
        await shows("123");
        await click("Cancel");
        await says("Not signed in", "Sign in");
        assert.equal(await row.locator(".prov-shell").count(), 0);
        await done.click();
        await page.waitForSelector(".welcome", { state: "detached" });
        // It's said again when somebody wants to ask something, and there's no way back to that page.
        await page.fill(".composer textarea", "Hello");
        await page.waitForSelector('.needs-first:has-text("Not signed in to Claude Code")');
        await page.click('[aria-label^="New chat"]');
        await page.waitForSelector(".composer textarea");
        assert.equal(await page.locator(".welcome").count(), 0);
        // Nobody has picked anything yet: so they aren't stuck on the one that can't answer.
        const sheet = await providers(page);
        await sheet.locator('.prov-new[data-id="codex"]').click();
        await rowOf(page, "codex").says("Signed in");
        await sheet.locator('.sheet-foot >> text="Done"').click();
        await page.waitForSelector('.chip.runs-with[title^="Codex"]');
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("on the screen with all of them: each on its own, and none is lost when that's closed", async () => {
    const t = await start({ on: ["claude", "codex", "copilot"], providers: ["claude", "codex"], env: { PRETEND_SIGNED: "out" } }), { page } = t, [claude, codex, copilot] = ["claude", "codex", "copilot"].map((id) => rowOf(page, id)) as [ReturnType<typeof rowOf>, ReturnType<typeof rowOf>, ReturnType<typeof rowOf>];
    try {
        const sheet = await providers(page);
        for (const x of [claude, codex]) await x.says("Not signed in", "Sign in");
        await codex.click("Sign in");
        await codex.shows("sign in to ChatGPT");
        await types(page, "12");
        // Others come and go around it, and it keeps the keyboard.
        await t.call("addProvider", "copilot");
        await copilot.says("Not signed in", "Sign in");
        assert.equal(await copilot.row.locator(".prov-shell").count(), 0, "an assistant may have added it, and that doesn't open their browser");
        await t.call("dropProvider", "claude");
        await claude.row.waitFor({ state: "detached" });
        await page.keyboard.type("3");
        await codex.shows("123");
        // It goes on without that screen.
        await sheet.locator('.sheet-foot >> text="Done"').click();
        await sheet.locator('.set-row[data-id="Providers"] button').click();
        await codex.shows("123");
        await types(page, "4");
        await page.keyboard.press("Enter");
        await codex.says("Signed in");
        // Another account is there for those who know that they need it.
        await t.call("addProvider", "claude");
        fs.rmSync(path.join(t.home, "journal.jsonl.signed"));
        await comesBack(page);
        await claude.says("Not signed in", "Sign in");
        await claude.head.locator('[aria-label="More about Claude Code"]').click();
        await page.click('.menu-item:has-text("Sign in with Anthropic Console")');
        await claude.shows("sign in to Claude");
        assert.deepEqual(t.entries().flatMap((e) => ("login" in e ? [(e as unknown as { login: string[] }).login] : [])), [["login"], ["auth", "login", "--console"]]);
        // They did it in the browser, and here they are again.
        await types(page, "wait");
        await page.keyboard.press("Enter");
        await claude.shows("Go back to your browser");
        await comesBack(page);
        await claude.says("Signed in");
        assert.equal(await claude.row.locator(".prov-shell").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("one from the public list, on the very first day: its own ways to sign in come with it", async () => {
    const list = await pretendList(), t = await start({ on: [], providers: [], env: { AGORABLE_LIST_AT: list.at, PRETEND_SIGNED: "out" } }), { page } = t, sheet = page.locator(".sheet"), { row, shows, says, click } = rowOf(page, "stella"), browser = path.join(t.home, "journal.jsonl.signed.page");
    try {
        await page.click('.welcome .prov-new[data-id="listed"]');
        await sheet.locator('.its-model[data-id="stella"]').click();
        await sheet.locator('.main:has-text("Add"):enabled').click();
        await page.waitForSelector(".sheet", { state: "detached" });
        const ways = row.locator(".ask-options .btn");
        await ways.first().waitFor();
        assert.deepEqual(await ways.allInnerTexts(), ["In a terminal\nWith a code", "In the browser"]);
        await says("Not signed in", "Cancel");
        await ways.last().click();
        await says("Go on in your browser", "Cancel");
        fs.writeFileSync(browser, "no");
        await row.locator('.wrong:text-is("They closed the page")').waitFor();
        await click("Sign in");
        await ways.first().click();
        await shows("Press Enter to sign in");
        await listens(page);
        await page.keyboard.press("Enter");
        await page.waitForSelector(".welcome", { state: "detached" });
        await t.write("!text Hello from Stella.");
        await page.waitForSelector(".msg >> text=Hello from Stella.");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); list.close(); }
});

});
