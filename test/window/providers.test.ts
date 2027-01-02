// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What there is to run on, where it's picked and where it's managed: the menu that finds a model among many, with the mouse and with
// the keyboard, also in the small conversation on the desktop; and the screen where one is added, or removed.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Page } from "playwright-core";
import { extension, folder } from "../help.ts";
import { standIn } from "../others.ts";
import { chips, choices, labels, leave, pick, shelves, start } from "./help.ts";

/** Far more than anybody would want to scroll through, the way pi names them: some with who makes them before the name, some after it. */
const MANY = [["anthropic/claude-opus-7", "anthropic/Claude Opus 7"], ...[1, 2, 3, 4, 5, 6].map((n) => [`anthropic/claude-haiku-${n}`, `anthropic/Claude Haiku ${n}`]), ...Array.from({ length: 30 }, (_, i) => [`openai/gpt-${i}`, `GPT ${i} (openai)`]), ...Array.from({ length: 20 }, (_, i) => [`vertex/gemini-${i}`, `vertex/Gemini ${i}`])];
const brings = (home: string): void => extension(home, "nova", { "extension.json": { name: "Nova", icon: "prompt", what: "Runs on Nova.", runsOn: { command: ["node", standIn("acp")], site: "https://example.com/nova", levels: {} } } });
const PRETEND_ACP = JSON.stringify({ models: MANY });
/** What Enter would take. */
const hot = (page: Page): Promise<string[]> => page.locator(".picker .hot .menu-label").allInnerTexts();
const titles = (page: Page): Promise<string[]> => page.locator(".picker .menu-title").allInnerTexts();
/** Whether all of it can be seen. */
const whole = (page: Page, what: string): Promise<boolean> => page.locator(what).first().evaluate((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });

suite("providers", { concurrency: 3 }, () => {

test("a model is found among many: by who has it, by who makes it, by its name, and among the last ones", async () => {
    const home = folder();
    brings(home);
    const t = await start({ home, on: ["claude", "codex"], env: { PRETEND_ACP } }), { page } = t;
    try {
        await t.turnOn("nova");
        await t.has((s) => s.harnesses.some((h: { id: string; models: unknown[] }) => h.id === "nova" && h.models.length > 50) && s.harnesses.find((h: { id: string }) => h.id === "codex").models.length);
        await page.click(".chip.runs-with");
        // Only what's set up, and how many models each of them has.
        assert.deepEqual(await page.locator('.picker [role="tab"]').allInnerTexts(), ["Claude Code\n5", "Codex\n3", "Nova\n57"]);
        assert.ok(await whole(page, ".picker"));
        const size = (): Promise<number[]> => page.locator(".picker").evaluate((el) => { const x = el as HTMLElement; return [x.offsetLeft, x.offsetTop, x.offsetWidth, x.offsetHeight]; }), was = await size();
        await page.click('.picker [role="tab"]:has-text("Nova")');
        assert.deepEqual(await titles(page), ["anthropic", "openai", "vertex"]);
        assert.deepEqual((await choices(page)).filter((_, i) => i < 2 || i === 7 || i === 56), ["Claude Opus 7", "Claude Haiku 1", "GPT 0", "Gemini 19"], "whoever makes it isn't said again with each of them");
        assert.deepEqual(await size(), was, "it stays as big as it was");
        // What's typed is looked for in all of them.
        await page.keyboard.type("opus");
        assert.deepEqual([await titles(page), await choices(page), await hot(page)], [["Claude Code", "Nova"], ["Opus 7", "Opus 6", "Claude Opus 7"], ["Opus 7"]]);
        await page.keyboard.press("ArrowUp");
        assert.deepEqual(await hot(page), ["Claude Opus 7"]);
        await page.fill(".pick-find input", "cakes");
        await page.waitForSelector('.pick-why:text-is("Not found")');
        await page.fill(".pick-find input", "gemini 7");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".picker", { state: "detached" });
        await chips(page, "Nova Gemini 7", null, "Accept edits");
        // One goes on writing, and what's picked is in view when it's opened again.
        await page.keyboard.type("Hello");
        assert.equal(await page.inputValue(".composer textarea"), "Hello");
        await page.click(".chip.runs-with");
        const picked = page.locator('.picker [role="option"][aria-selected="true"]');
        assert.equal(await picked.innerText(), "Gemini 7");
        assert.ok(await picked.evaluate((el) => { const r = el.getBoundingClientRect(), b = el.parentElement!.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom; }));
        await page.keyboard.press("Escape");
        await page.press(".composer textarea", "Enter");
        await page.waitForSelector(".msg.it >> text=You said: Hello");
        // What was used last is at the top, as soon as there's more than one of those.
        await page.click('[aria-label^="New chat"]');
        await pick(page, "Sonnet 7", "Claude Code");
        await t.write("Hello again");
        await page.waitForSelector(".msg.it >> text=You said: Hello again");
        await page.click('[aria-label^="New chat"]');
        await page.click(".chip.runs-with");
        assert.equal((await shelves(page))[0], "Recent");
        await page.click('.picker [role="tab"]:has-text("Recent")');
        assert.deepEqual(await page.locator('.picker [role="option"]').allInnerTexts(), ["Sonnet 7\nClaude Code", "Gemini 7\nNova"]);
        await page.click(".picker >> text=Gemini 7");
        await chips(page, "Nova Gemini 7", null, "Accept edits");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("with the keyboard alone, from one provider to the other and into its models", async () => {
    const t = await start({ on: ["claude", "codex"] }), { page } = t, at = (): Promise<string[]> => page.locator('.picker [role="tab"][aria-selected="true"] .menu-label').allInnerTexts();
    try {
        await t.has((s) => s.harnesses.filter((h: { used: boolean; models: unknown[] }) => h.used && h.models.length).length === 2);
        await chips(page, "Claude Opus 7", "High", "Auto");
        await page.focus(".chip.runs-with");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".picker");
        assert.deepEqual([await at(), await hot(page)], [["Claude Code"], []], "nothing looks as if it was about to be picked before that");
        for (const key of ["ArrowDown", "ArrowDown"]) await page.keyboard.press(key);
        assert.deepEqual(await hot(page), ["Haiku 6"], "from the one that's picked now");
        await page.keyboard.press("Tab");
        assert.deepEqual([await at(), await hot(page)], [["Claude Code"], ["Claude Code"]]);
        await page.keyboard.press("ArrowDown");
        assert.deepEqual([await at(), await hot(page)], [["Codex"], ["Codex"]]);
        const its = await choices(page);
        await page.keyboard.press("ArrowDown");
        assert.deepEqual(await hot(page), ["Providers…"]);
        await page.keyboard.press("ArrowUp");
        await page.keyboard.press("ArrowRight");
        assert.deepEqual(await hot(page), [its[0]]);
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".picker", { state: "detached" });
        assert.match(await page.locator(".chip.runs-with").innerText(), new RegExp(its[1]!.replace(/[.()]/g, "\\$&")));
        assert.equal(await page.evaluate(() => document.activeElement?.tagName), "TEXTAREA");
        // Escape only closes that, and not what it was opened from.
        await page.click(".something");
        await page.click(".sheet .chip.runs-with");
        await page.keyboard.press("Escape");
        await page.waitForSelector(".picker", { state: "detached" });
        assert.equal(await page.locator(".sheet").count(), 1);
        // And whoever goes to see what else there is finds it again as it was, on something that's still there.
        await page.fill('.sheet input[aria-label="Its role"]', "Cakes");
        const runs = await page.locator(".sheet .chip.runs-with").innerText(), title = page.locator(".sheet h2");
        for (const [gone, back] of [[null, "Done"], ["codex", "Escape"]] as const) {
            await page.click(".sheet .chip.runs-with");
            await page.click('.picker >> text="Providers…"');
            await page.waitForSelector('.sheet h2:text-is("Providers")');
            assert.equal(await page.locator(".sheet").count(), 1);
            if (gone) await t.call("dropProvider", gone);
            if (back === "Done") await page.click('.sheet >> text="Done"'); else await page.keyboard.press(back);
            assert.equal(await title.innerText(), "New assistant");
            assert.equal(await page.inputValue('.sheet input[aria-label="Its role"]'), "Cakes");
            if (!gone) assert.equal(await page.locator(".sheet .chip.runs-with").innerText(), runs);
        }
        await chips(page, "Opus 7", "High", "Auto", ".sheet");
        await page.keyboard.press("Escape");
        await page.waitForSelector(".sheet", { state: "detached" });
        await page.click(".composer textarea");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("one that's removed isn't in the menu any more, and whoever ran on it can be put on something else, or it's set up again right there", async () => {
    const t = await start({ on: ["claude", "codex", "copilot"], providers: ["claude", "codex"] }), { page } = t, sheet = page.locator(".settings, .sheet-wrap .sheet"), row = (id: string) => sheet.locator(`.prov[data-id="${id}"]`), removes = async (id: string): Promise<void> => { await row(id).locator('[aria-label^="More about"]').click(); await page.click('.menu-item:has-text("Remove")'); };
    try {
        const boo = await t.call<string>("hatch", { name: "Boo", harness: "codex" });
        await t.call("hatch", { name: "Inky", harness: "codex" });
        await page.click(".chip.runs-with");
        assert.deepEqual(await shelves(page), ["Claude Code", "Codex"], "Copilot is on this computer, and that doesn't put it in here");
        await page.click('.picker >> text="Providers…"');
        await sheet.locator('.prov-new[data-id="copilot"]:has-text("Your Copilot plan")').waitFor();
        assert.deepEqual([await sheet.locator(".prov b").allInnerTexts(), (await sheet.locator(".prov-new b").allInnerTexts()).slice(0, 3)], [["Claude Code", "Codex"], ["Antigravity CLI", "GitHub Copilot CLI", "Grok Build"]]);
        // It's asked when somebody needs it, and one can still change one's mind.
        await removes("codex");
        await sheet.locator('h2:text-is("Remove Codex?")').waitFor();
        assert.match(await page.locator(".sheet-wrap p").innerText(), /^Boo and Inky run on it, and sleep until you pick something else\. Its settings in Agorable go to the (recycle bin|Trash), with its own copies of conversations\.$/);
        await sheet.locator('button:has-text("Cancel")').click();
        await row("codex").waitFor();
        await removes("codex");
        await sheet.locator('.danger:has-text("Remove")').click();
        await sheet.locator('.prov-new[data-id="codex"]').waitFor();
        // (nobody needs this one, but they've signed in there)
        await sheet.locator('.prov-new[data-id="copilot"]').click();
        await row("copilot").locator("text=Signed in").waitFor();
        await removes("copilot");
        assert.match(await page.locator(".sheet-wrap p").innerText(), /^Its settings in Agorable go to the (recycle bin|Trash), with its own copies of conversations\.$/);
        await sheet.locator('.danger:has-text("Remove")').click();
        await sheet.locator('.prov-new[data-id="copilot"]').waitFor();
        await leave(page);
        assert.deepEqual((await t.call("snapshot")).settings.providers, ["claude"]);
        // Where that matters, it says so, and what can be done about it.
        await page.click(`.row[data-id="${boo}"]`);
        const runs = page.locator(".begin.asleep .chip.runs-with");
        await page.waitForSelector(".begin.asleep .chip.runs-with[title=\"Codex isn't set up\"]");
        await runs.click();
        assert.deepEqual([await shelves(page), await page.locator(".pick-why").innerText()], [["Codex", "Claude Code"], "Codex isn't set up."]);
        await page.click('.picker [role="option"]:has-text("Set up Codex")');
        await page.waitForSelector(".picker .pick-why", { state: "detached" });
        await page.keyboard.press("Escape");
        await page.waitForSelector('.begin.asleep .chip.runs-with[title^="Codex 0."]');
        assert.deepEqual((await t.call("snapshot")).settings.providers, ["claude", "codex"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("in the small windows on the desktop, that menu is all on the screen too", async () => {
    const home = folder();
    brings(home);
    const t = await start({ home, env: { PRETEND_ACP } }), { page } = t, small = async (): Promise<Page> => { for (let left = 200; left; left--) { const w = t.app.windows().find((x) => x.url().includes("small.html")); if (w) return w; await page.waitForTimeout(50); } throw new Error("There's no small window"); };
    /** What of the menu is past the edge of its window, or of the screen (that one is 1500 × 900 for tests, and begins at -9000). */
    const past = (w: Page): Promise<number[]> => w.evaluate(() => { const r = document.querySelector(".menu")!.getBoundingClientRect(), x = screenX, y = screenY; return [Math.max(0, -r.left), Math.max(0, -r.top), Math.max(0, r.right - innerWidth), Math.max(0, r.bottom - innerHeight), Math.max(0, -9000 - x - r.left), Math.max(0, -y - r.top), Math.max(0, r.right + x + 7500), Math.max(0, r.bottom + y - 900)].map(Math.round); });
    try {
        await t.turnOn("nova");
        await t.has((s) => s.harnesses.some((h: { id: string; models: unknown[] }) => h.id === "nova" && h.models.length > 50));
        const boo = await t.call<string>("hatch", { name: "Boo" });
        await t.app.evaluate(() => (globalThis as any).desktop.ask());
        const w = await small();
        await w.click(".ask-line .chip.runs-with");
        await w.click('.picker [role="tab"]:has-text("Nova")');
        assert.deepEqual(await past(w), [0, 0, 0, 0, 0, 0, 0, 0]);
        await w.keyboard.type("gemini 7");
        await w.keyboard.press("Enter");
        await w.waitForSelector(".ask-line .chip.runs-with:has-text('Gemini 7')");
        // (Escape closes the menu first, and the line after that)
        await w.click(".ask-line .chip.permissions");
        await w.keyboard.press("Escape");
        await w.waitForSelector(".menu", { state: "detached" });
        assert.equal(await w.locator(".ask-line").count(), 1);
        await w.keyboard.press("Escape");
        await w.waitForSelector(".ask-line", { state: "detached" });
        // Next to somebody who stands in a corner, it goes to where there's room.
        for (const [x, y] of [[-8960, 890], [-7540, 890], [-8960, 200], [-7540, 200]] as const) {
            await t.call("takeOut", boo, { x, y });
            await t.app.evaluate((_, who) => (globalThis as any).desktop.talk(who), boo);
            await w.waitForSelector(".small-talk .chip.runs-with");
            await w.waitForTimeout(250);
            await w.click(".small-talk .chip.runs-with");
            await w.waitForSelector(".picker");
            assert.deepEqual([[x, y], await past(w)], [[x, y], [0, 0, 0, 0, 0, 0, 0, 0]]);
            assert.ok(await w.locator(".picker").evaluate((el) => el.clientHeight >= 230 && el.clientWidth >= 330), "and there's room for something in it");
            await w.click(".picker >> text=\"Sonnet 7\"");
            await w.waitForSelector(".picker", { state: "detached" });
            await w.keyboard.press("Escape");
            await w.waitForSelector(".small-talk", { state: "detached" });
            await t.call("callBack", boo);
            await w.waitForTimeout(150);
        }
        await t.app.evaluate(() => (globalThis as any).desktop.ask());
        await w.click(".ask-line .chip.runs-with");
        await w.click('.picker >> text="Providers…"');
        await page.waitForSelector('.tab[aria-selected="true"]:text-is("Providers")');
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
