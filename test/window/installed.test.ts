// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A program that isn't on this computer comes with one click, on the very first page and on the screen with all of them: one sees how
// far it is, can change one's mind, and signs in there once it has come.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { pretendNpm } from "../pretend-npm.ts";
import { models } from "../pretend-models.ts";
import { labels, shelves, start } from "./help.ts";

const LOADS = "Downloads it, for Agorable only";
/** Everything about one of them: its card as long as it isn't set up, and its row. */
function its(page: Page, id: string, within = "") {
    const card = page.locator(`${within} .prov-new[data-id="${id}"]`), row = page.locator(`${within} .prov[data-id="${id}"]`), all = row.locator(".prov-head :is(.prov-is, .btn)");
    return {
        card, row,
        /** What's said there, and the button next to it. */
        says: async (...is: string[]): Promise<void> => { for (let left = 400; left; left--) { if ((await all.allInnerTexts()).join() === is.join()) return; await page.waitForTimeout(40); } assert.deepEqual(await all.allInnerTexts(), is); },
        click: (what: string): Promise<void> => row.locator(`.btn:text-is("${what}")`).click(),
    };
}
const providers = async (page: Page): Promise<Locator> => {
    await page.click("text=Settings");
    await page.click('.sheet .set-row[data-id="Providers"] button');
    await page.waitForSelector('.sheet h2:text-is("Providers")');
    return page.locator(".sheet");
};

suite("programs that Agorable gets", { concurrency: 3 }, () => {

test("the very first time, with nothing on this computer: it's downloaded, one can stop that, and signs in right after", async () => {
    const npm = await pretendNpm({ slow: 60_000 }), t = await start({ on: [], providers: [], env: { AGORABLE_NPM_AT: npm.at, PRETEND_SIGNED: "out" } }), { page } = t, { card, row, says, click } = its(page, "codex", ".welcome");
    try {
        await page.waitForSelector(`.welcome .prov-new[data-id="codex"][title="${LOADS}"]`);
        await card.click();
        const bar = row.locator('.coming[role="progressbar"]');
        await bar.waitFor();
        assert.equal(await bar.getAttribute("aria-label"), "Downloading Codex");
        await page.waitForFunction(() => /^Downloading… \d+%$/.test(document.querySelector('.prov[data-id="codex"] .prov-is')!.textContent!));
        assert.deepEqual([await row.locator(".prov-head button").allInnerTexts(), await card.count(), await page.locator(".welcome-on").isVisible()], [["Cancel"], 0, false], "there's nothing else to do with it yet");
        await click("Cancel");
        await card.waitFor();
        assert.deepEqual([await row.count(), await page.locator(".welcome .providers > .wrong").innerText()], [0, ""], "they know that they've stopped it");
        npm.its.slow = 300;
        await card.click();
        await row.locator(".prov-shell .xterm-rows >> text=Paste the code here").first().waitFor();
        await says("Not signed in", "Cancel");
        await page.waitForFunction(() => !!document.activeElement?.closest(".prov-shell"));
        await page.keyboard.type("1234");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".welcome", { state: "detached" });
        await t.write("Hello");
        await page.waitForSelector(".msg.it >> text=You said: Hello");
        assert.deepEqual((await t.call("snapshot")).settings.providers, ["codex"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); npm.close(); }
});

test("several come at once, and whoever has something to run on already doesn't have to wait for the others", async () => {
    const npm = await pretendNpm({ slow: 60_000 }), t = await start({ on: ["claude"], providers: [], env: { AGORABLE_NPM_AT: npm.at } }), { page } = t, claude = its(page, "claude", ".welcome"), codex = its(page, "codex", ".welcome"), grok = its(page, "grok", ".welcome");
    try {
        await page.waitForSelector(`.welcome .prov-new[data-id="grok"][title="${LOADS}"]`);
        await codex.card.click();
        await grok.card.click();
        await Promise.all([codex.row.locator(".coming").waitFor(), grok.row.locator(".coming").waitFor()]);
        // One that's here is there at once, and that page stays until they say so: they may be waiting for the others.
        await claude.card.click();
        await claude.says("Signed in");
        await page.click(".welcome-on >> text=Done");
        await page.waitForSelector(".welcome", { state: "detached" });
        const sheet = await providers(page), its_ = its(page, "codex", ".sheet");
        await its_.row.locator(".coming").waitFor();
        await its(page, "grok", ".sheet").click("Cancel");
        // (it goes on without that page, and nothing opens by itself when it's there)
        await t.has((s) => s.harnesses.find((h: { id: string }) => h.id === "codex").getting?.is === "comes" && !s.harnesses.find((h: { id: string }) => h.id === "grok").getting);
        assert.deepEqual(await sheet.locator(".prov b").allInnerTexts(), ["Claude Code", "Codex"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); npm.close(); }
});

test("when it goes wrong, that's said where it was, and it's tried again there or forgotten", async () => {
    const npm = await pretendNpm(), t = await start({ on: ["claude"], providers: ["claude"], env: { AGORABLE_NPM_AT: npm.at } }), { page } = t, codex = its(page, "codex", ".sheet"), more = codex.row.locator('[aria-label="More about Codex"]');
    try {
        const sheet = await providers(page), why = codex.row.locator(".wrong");
        await sheet.locator(`.prov-new[data-id="codex"][title="${LOADS}"]`).waitFor();
        npm.its.down = true;
        await codex.card.click();
        await codex.says("Not downloaded", "Try again");
        assert.match(await why.innerText(), /^127\.0\.0\.1:\d+ says 503\.$/);
        assert.equal(await sheet.locator(".providers > .wrong").innerText(), "", "it isn't said twice");
        await more.click();
        assert.deepEqual(await labels(page), ["Remove"]);
        await page.click('.menu-item:has-text("Remove")');
        await codex.card.click();
        await codex.says("Not downloaded", "Try again");
        npm.its.down = false;
        await codex.click("Try again");
        await codex.says("Signed in");
        assert.equal(await codex.row.locator("small").innerText(), "1.0.0, Agorable's own");
        // It's as any other from then on. And it's deleted when it's removed, so that's asked.
        await more.click();
        assert.deepEqual(await labels(page), ["Config folder", "Remove"]);
        await page.click('.menu-item:has-text("Remove")');
        await sheet.locator('h2:text-is("Remove Codex?")').waitFor();
        assert.match(await sheet.locator("p").innerText(), /^The program is deleted, and its settings go to the (recycle bin|Trash)\.$/);
        await sheet.locator('.btn.danger:text-is("Remove")').click();
        await sheet.locator(`.prov-new[data-id="codex"][title="${LOADS}"]`).waitFor();
        assert.deepEqual(await sheet.locator(".prov b").allInnerTexts(), ["Claude Code"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); npm.close(); }
});

test("one that they had set up and that's gone comes back the same way, also from the menu of models", async () => {
    const npm = await pretendNpm(), t = await start({ on: ["claude"], providers: ["claude", "codex"], env: { AGORABLE_NPM_AT: npm.at } }), { page } = t, { says, click } = its(page, "codex", ".sheet");
    try {
        await t.call("hatch", { name: "Boo", harness: "codex" });
        await page.click('.row[data-id="boo"]');
        await page.click(".composer .chip.runs-with");
        assert.equal((await shelves(page))[0], "Codex");
        assert.equal(await page.locator(".pick-why").innerText(), "Codex isn't on this computer.");
        await page.click('.picker >> text="Providers…"');
        await page.waitForSelector('.sheet h2:text-is("Providers")');
        await says("Not on this computer", "Download");
        await click("Download");
        await says("Signed in");
        await page.click('.sheet >> text="Done"');
        await t.write("!say I'm back.");
        await page.waitForSelector(".msg.it >> text=I'm back.");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); npm.close(); }
});

test("models of this computer need a program as well: one of three comes for them, and isn't one of theirs for that", async () => {
    await using o = await models("ollama", { "cake:8b": {} });
    const npm = await pretendNpm(), t = await start({ on: [], providers: [], env: { AGORABLE_NPM_AT: npm.at, AGORABLE_OLLAMA_AT: o.at, PRETEND_SIGNED: "out" } }), { page } = t, ollama = its(page, "@ollama", ".welcome");
    try {
        await page.click('.welcome .prov-new[data-id="ollama"]:has-text("Models on this computer")');
        await ollama.says("Needs Claude Code, Codex or Copilot", "Get one");
        await ollama.click("Get one");
        assert.deepEqual(await labels(page), ["Claude Code", "Codex", "GitHub Copilot CLI"]);
        await page.click('.menu-item:has-text("Claude Code")');
        await page.waitForSelector(".welcome", { state: "detached" });
        await t.write("!ask Hello?");
        await page.waitForSelector(".msg.it >> text=You said: Hello?");
        await page.click(".chip.runs-with");
        assert.deepEqual(await shelves(page), ["Ollama"]);
        await page.keyboard.press("Escape");
        // Both go, and nothing's left of it.
        const sheet = await providers(page);
        await sheet.locator('.prov[data-id="@ollama"] [aria-label^="More about"]').click();
        await page.click('.menu-item:has-text("Remove")');
        await sheet.locator('.prov[data-id="@ollama"]').waitFor({ state: "detached" });
        await sheet.locator(`.prov-new[data-id="claude"][title="${LOADS}"]`).waitFor();
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); npm.close(); }
});

});
