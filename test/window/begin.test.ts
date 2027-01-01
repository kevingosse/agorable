// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { LOCAL } from "../../src/shared/runs.ts";
import { folder, until } from "../help.ts";
import { chips, choices, comesBack, labels, nowhere, pretend, shelves, start } from "./help.ts";

suite("begin", { concurrency: 3 }, () => {

test("the first assistant: from an idea to its first answer, to sleep, and back after a restart", async () => {
    const t = await start(), { page } = t;
    try {
        await page.click('.idea:has-text("Taxes and papers")');
        await page.fill('input[aria-label="Name"]', "Obol");
        await page.click(".sheet >> text=Create");
        await page.waitForSelector(".begin.asleep h2:text('Obol')");
        assert.equal(await page.getAttribute(".composer textarea", "placeholder"), "Write to Obol");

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

test("out of the box nothing is set up: it asks what you use, and goes on with that", async () => {
    const home = folder(), t = await start({ home, on: ["claude", "codex"], providers: null, env: { USERPROFILE: home, HOME: home } }), { page } = t, card = (id: string) => page.locator(`.welcome .prov-new[data-id="${id}"]`), isnt = "Not on this computer";
    try {
        await page.waitForSelector("h2:text-is('What do you use?')");
        assert.deepEqual(await page.locator(".welcome .prov-new b").allInnerTexts(), ["Claude Code", "Codex", "Antigravity CLI", "GitHub Copilot CLI", "Grok Build", "Ollama", "LM Studio", "Another program…", "A service…"]);
        await card("lmstudio").locator(`small:text-is("${isnt}")`).waitFor();
        assert.deepEqual(await page.locator(".welcome .prov-new small").allInnerTexts(), ["Your Claude plan", "Your ChatGPT plan", "Your Google AI plan", "Your Copilot plan", "Your Grok plan", isnt, isnt, "Over ACP", "OpenRouter, or any with a key"]);
        assert.deepEqual(await page.locator(".welcome .prov-new").evaluateAll((all) => all.map((x) => (x as HTMLElement).title)), ["", "", ...[1, 2, 3].map(() => "Downloads it, for Agorable only"), "", "", "", ""]);
        // Somebody can be there already, and says why it can't start, after what it was told.
        const id = await t.call<string>("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.asleep");
        await t.write("Hello?");
        await page.waitForSelector(".msg.note:has-text(\"Claude Code isn't set up\")");
        assert.deepEqual((await t.call("snapshot")).lines[id].map((l: { from: string }) => l.from), ["you", "app"]);
        // What runs models on this computer is to be had on its site. A program too, for whoever would rather do that: they get it, and
        // come back.
        await page.click('[aria-label^="New chat"]');
        await t.app.evaluate(({ shell }) => { shell.openExternal = async (u: string) => { (globalThis as any).opened = u; }; });
        await card("lmstudio").click();
        assert.equal(await until(() => t.app.evaluate(() => (globalThis as any).opened)), LOCAL.lmstudio.site);
        pretend(nowhere(home), "antigravity");
        await comesBack(page);
        await page.waitForSelector('.welcome .prov-new[data-id="antigravity"][title=""]');
        await card("antigravity").click();
        // (what it runs on is there by its name, and nothing else has to be said about it)
        await chips(page, "Gemini Neon", "High", "Auto");
        await t.write("Hello");
        await page.waitForSelector(".msg.it >> text=You said: Hello");
        assert.deepEqual((await t.call("snapshot")).settings.providers, ["antigravity"]);
        // With the last one gone, that's the question again.
        await page.click('[aria-label^="New chat"]');
        await page.waitForSelector(".chip.runs-with");
        await t.call("dropProvider", "antigravity");
        await page.waitForSelector("h2:text-is('What do you use?')");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("with more than one, there's all of them to pick from, and what was picked last stays", async () => {
    const home = folder(), on = ["claude", "antigravity"], env = { USERPROFILE: home, HOME: home }, t = await start({ home, on, env, providers: [] }), { page } = t;
    try {
        await page.click('.prov-new[data-id="antigravity"]');
        await chips(page, "Gemini Neon", "High", "Auto");
        // Another one is added, and new chats stay on the first.
        await page.click(".chip.runs-with");
        assert.deepEqual([await shelves(page), await choices(page)], [["Antigravity CLI"], ["Gemini Neon", "Gemini Hydrogen"]]);
        assert.deepEqual(await page.locator('.picker [aria-selected="true"] .menu-label').allInnerTexts(), ["Antigravity CLI", "Gemini Neon"]);
        await page.click('.picker >> text="Providers…"');
        await page.click('.sheet .prov-new[data-id="claude"]');
        await page.waitForSelector('.sheet .prov[data-id="claude"] small:text-is("9.9.9")');
        await page.click(".sheet >> text=Done");
        await chips(page, "Google AI Gemini Neon", "High", "Auto");
        await page.click(".chip.effort");
        assert.deepEqual(await labels(page), ["Low", "High"]);
        await page.click(".menu-item:has-text('Low')");
        await chips(page, "Google AI Gemini Neon", "Low", "Auto");
        // (which ones it has is only known once it has been asked)
        await t.has((all) => all.harnesses.find((h: { id: string }) => h.id === "claude").models.some((m: { name: string }) => m.name === "Opus 7"));
        await page.click(".chip.runs-with");
        await page.click('.picker [role="tab"]:has-text("Claude Code")');
        assert.deepEqual([await shelves(page), await choices(page)], [["Claude Code", "Antigravity CLI"], ["Opus 7", "Sonnet 7", "Haiku 6", "Opus 6", "Haiku 4.5"]]);
        assert.deepEqual(await page.locator(".picker .menu-title").allInnerTexts(), ["More"], "those that hardly anybody picks any more come after that");
        await page.click(".picker >> text=Sonnet 7");
        await chips(page, "Claude Sonnet 7", "Medium", "Auto");
        await page.click(".chip.effort");
        await page.click(".menu-item:has-text('Extra high')");
        await chips(page, "Claude Sonnet 7", "Extra high", "Auto");
        // (a new assistant runs on the same program, and goes along with what's set up there)
        await page.click(".something");
        await chips(page, "Claude Opus 7", "High", "Auto", ".sheet");
        await page.click(".sheet .chip.runs-with");
        assert.deepEqual((await choices(page)).slice(0, 2), ["Default (Opus 7)", "Opus 7"]);
        await page.keyboard.press("Escape");
        await page.click(".sheet >> text=Cancel");
        await page.click("text=Settings");
        assert.deepEqual(await page.locator('.sheet .set-row[data-id="Providers"] .prov-small').evaluateAll((all) => all.map((x) => x.getAttribute("title"))), ["Claude Code", "Antigravity CLI"]);
        assert.deepEqual(await page.locator(".sheet .set-row:has-text('New chats') .chip").allInnerTexts(), ["Claude Sonnet 7", "Extra high"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(true); }
    const again = await start({ home, on, env });
    try {
        await chips(again.page, "Claude Sonnet 7", "Extra high", "Auto");
        assert.deepEqual(again.errors, []);
    } finally { await again.close(); }
});

test("nobody's signed in yet: that's done right there, and what was being written is still in the box", async () => {
    const t = await start({ env: { PRETEND_SIGNED: "fresh" } }), { page } = t;
    try {
        await page.fill(".composer textarea", "Hello");
        await page.click(".needs-first:has-text('Claude Code needs an answer') >> text=Show");
        await page.waitForSelector(".first-shell .xterm >> text=Choose the text style");
        // it can be left, and come back to
        await page.click(".first-shell >> text=Back");
        assert.equal(await page.inputValue(".composer textarea"), "Hello");
        await page.click(".needs-first >> text=Show");
        for (const [shown, typed] of [["Choose the text style", ""], ["Select login method", ""], ["Paste code here", "1234"], ["Login successful", ""]] as const) {
            await page.waitForSelector(`.first-shell .xterm >> text=${shown}`);
            await page.waitForTimeout(200);
            if (typed) await page.keyboard.type(typed);
            await page.keyboard.press("Enter");
        }
        await page.waitForSelector(".first-shell", { state: "detached" });
        assert.equal(await page.locator(".needs-first > *").count(), 0);
        assert.equal(await page.inputValue(".composer textarea"), "Hello");
        await page.press(".composer textarea", "Enter");
        await page.waitForSelector(".msg.it >> text=You said: Hello");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("on one that has no terminal but to sign in: that nobody is gets found out before, and it's there for that", async () => {
    const t = await start({ on: ["copilot"], env: { PRETEND_SIGNED: "out" } }), { page } = t;
    try {
        await page.fill(".composer textarea", "Hello");
        await page.click(".needs-first:has-text(\"Not signed in to GitHub Copilot CLI\") >> text=Sign in");
        await page.waitForSelector(".first-shell .xterm >> text=sign in to GitHub");
        await page.waitForTimeout(300);
        await page.keyboard.type("1234");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".first-shell", { state: "detached" });
        assert.equal(await page.inputValue(".composer textarea"), "Hello");
        await page.press(".composer textarea", "Enter");
        await page.waitForSelector(".msg.it >> text=You said: Hello");
        await page.click("text=Settings");
        await page.waitForSelector('.sheet .set-row[data-id="Providers"] [title="GitHub Copilot CLI"]');
        assert.deepEqual(fs.readFileSync(path.join(t.home, "journal.jsonl"), "utf8").split("\n").filter(Boolean).flatMap((l) => (JSON.parse(l) as { comes?: string }).comes ?? []), ["Hello"], "it's told that once, and not before");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("on one with a server of its own: its terminal is there to sign in, and to look at", async () => {
    const t = await start({ on: ["codex"], env: { PRETEND_SIGNED: "out" } }), { page } = t;
    try {
        await page.fill(".composer textarea", "Hello");
        await page.click(".needs-first:has-text(\"Not signed in to Codex\") >> text=Sign in");
        await page.waitForSelector(".first-shell .xterm >> text=Sign in with ChatGPT");
        await page.waitForTimeout(300);
        await page.keyboard.type("1234");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".first-shell", { state: "detached" });
        assert.equal(await page.inputValue(".composer textarea"), "Hello");
        await page.press(".composer textarea", "Enter");
        await page.waitForSelector(".msg.it >> text=You said: Hello");
        await page.click('.head [aria-label="More"]');
        await page.click(".menu-item:has-text('Terminal')");
        await page.waitForSelector(".xterm >> text=Ask Codex to do anything");
        assert.deepEqual(t.errors, []);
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
        await page.fill('.card textarea[aria-label="Instructions"]', "Cooks.");
        await page.click('.card textarea[aria-label="Personality"]');
        await page.keyboard.type("Warm.");
        await page.click(".card .chip:text-is('Garden')");
        await page.click('.card .wakes [aria-label="Add"]');
        await page.click(".menu-item:has-text('Inky')");
        await page.waitForSelector(".card .who-chip:has-text('Inky')");
        const dir = path.join(t.home, "assistants", "boo");
        assert.equal(fs.readFileSync(path.join(dir, "instructions.md"), "utf8"), "# Role\n\nCooks.\n\n# Personality\n\nWarm.\n");
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.home, "allowed.json"), "utf8")).boo.wakes, ["inky"]);
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.home, "rooms", "garden", "room.json"), "utf8")).members, ["boo"]);
        // how much it asks: as in the settings, until it has its own
        await page.click("text=Settings");
        await page.click(".sheet .permissions");
        await page.click(".menu-item:has-text('Ask first')");
        await page.click(".sheet >> text=Done");
        await page.waitForSelector(".card .permissions:has-text('Ask first')");
        await page.click(".card .permissions");
        await page.click(".menu-item:has-text('Accept edits')");
        await page.waitForSelector(".card .permissions:has-text('Accept edits')");
        assert.equal(JSON.parse(fs.readFileSync(path.join(t.home, "allowed.json"), "utf8")).boo.permissions, "edits");
        // another name and body: it's still the same one
        await page.click('.card [aria-label="Edit"]');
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
        await page.click(".sheet >> text=Delete");
        await page.waitForFunction(() => !document.querySelector(".time-row") && !document.querySelector(".when-next"));
        assert.deepEqual(await times(), []);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
