// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Models of this computer, and of a service that's paid by the word: choosing one, and adding a service with its key.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import type { Page } from "playwright-core";
import { folder } from "../help.ts";
import { models } from "../pretend-models.ts";
import { comesBack, nowhere, pick, pretend, shelves, start } from "./help.ts";

const KEY = "sk-secret-1234567890";
const CAKES = () => ({ "cake:8b": { room: 262_144 }, "tiny:1b": { tools: false } });
const chosen = (page: Page, text: string): Promise<unknown> => page.waitForSelector(`.chip.runs-with >> text="${text}"`);

suite("models from elsewhere", { concurrency: 3 }, () => {

test("a chat runs on a model of this computer, and so does whoever's hatched after that", async () => {
    await using o = await models("ollama", CAKES());
    const home = folder(), script = path.join(home, "ollama.mjs"), program = path.join(home, process.platform === "win32" ? "ollama.cmd" : "ollama");
    fs.writeFileSync(script, `await new Promise((r) => setTimeout(r, 700)); await fetch("${o.at}/on");`);
    fs.writeFileSync(program, process.platform === "win32" ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });
    const t = await start({ home, env: { AGORABLE_OLLAMA_AT: o.at, AGORABLE_OLLAMA: program } }), { page } = t;
    try {
        await page.click(".chip.runs-with");
        await page.click('.picker [role="tab"]:has-text("Ollama")');
        assert.deepEqual(await page.locator('.picker [role="option"]').allInnerTexts(), ["cake:8b\n5.0 GB"], "one that can't do any work isn't there");
        await page.click('.picker [role="option"]:has-text("cake:8b")');
        await chosen(page, "cake:8b, on this computer");
        await t.write("!ask Is there cake?");
        await page.waitForSelector(".msg.it >> text=I'm agorable/cake:8b-32k. You said: Is there cake?");
        // (it says so where that can be changed, there too)
        await page.waitForSelector('.runs-on >> text="cake:8b, on this computer"');
        await page.click('[aria-label^="New chat"]');
        await chosen(page, "cake:8b, on this computer");
        // What it keeps in mind is in the settings, and what's there is counted.
        await page.click("text=Settings");
        await page.click('.set-row:has-text("Context of local models") button:has-text("64k")');
        await t.has((s) => s.settings.room === 65_536);
        await page.click('.set-row[data-id="Providers"] button');
        await page.waitForSelector('.prov[data-id="@ollama"] small:text-is("1 model")');
        await page.keyboard.press("Escape");
        // An assistant that's hatched now has the same.
        await page.click('[aria-label="New assistant"]');
        await page.click(".sheet .idea >> nth=1");
        await page.waitForSelector('.sheet .runs-with >> text="cake:8b, on this computer"');
        await page.keyboard.press("Escape");
        // It has ended in the meantime. That's said where it matters, it's started from there, and then what was asked is answered.
        o.off = true;
        await page.click(".chip.runs-with");
        await page.waitForSelector('.picker [role="tab"]:has-text("Ollama"):has-text("Not running")');
        await page.waitForSelector(".picker .pick-why:text-is(\"Ollama isn't running.\")");
        await page.keyboard.press("Escape");
        await t.write("!ask Still there?");
        await page.waitForSelector(".msg.note:has-text(\"Ollama isn't running on this computer.\")");
        await page.click('.msg.note button:text-is("Start Ollama")');
        await page.waitForSelector('.msg.note button:text-is("Starting Ollama…")');
        await page.waitForSelector(".msg.it >> text=You said: Still there?");
        assert.equal(await page.locator(".msg.note button").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a service with a key is added, and the key can't be read anywhere", async () => {
    await using p = await models("paid", { "sweet/cake-4": { name: "Sweet: Cake 4", room: 200_000, price: ["0.0000003", "0.0000012"] }, "sweet/nothing": { name: "Sweet: Nothing", price: ["0", "0"] }, "sweet/talker": { name: "Sweet: Talker", tools: false } }, { key: KEY });
    const t = await start(), { page } = t;
    try {
        await page.click(".chip.runs-with");
        await page.click('.picker >> text="Providers…"');
        await page.click('.prov-new[data-id="service"]');
        await page.fill('input[aria-label="Address"]', `${p.at}/api/v1/`);
        await page.press('input[aria-label="Address"]', "Enter");
        await page.waitForSelector('.source .wrong:text-is("It wants a key.")');
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Key");
        await page.keyboard.type(KEY);
        await page.click(".sheet-foot >> text=Next");
        await page.waitForSelector(".its-model >> nth=2");
        assert.deepEqual(await page.locator(".its-model").allTextContents(), ["Sweet: Cake 4$0.30 in, $1.20 out", "Sweet: NothingFree", "Sweet: TalkerNo tools"]);
        assert.equal(await page.locator('.its-model:has-text("Talker") input').isDisabled(), true);
        assert.equal(await page.locator('.sheet-foot >> text="Add"').isDisabled(), true);
        await page.fill('input[aria-label="Search models"]', "cake");
        await page.waitForFunction(() => document.querySelectorAll(".its-model").length === 1);
        await page.click(".its-model");
        await page.fill('input[aria-label="Name"]', "Sweets");
        await page.click('.sheet-foot >> text="Add"');
        await page.waitForSelector('.prov[data-id="@sweets"] small:text-is("1 model")');
        await page.click('.sheet-foot >> text="Done"');
        await pick(page, "Sweet: Cake 4", "Sweets");
        // (who makes it is only said where it's picked)
        await chosen(page, "Cake 4, on this computer");
        await t.write("!ask Which cake?");
        await page.waitForSelector(".msg.it >> text=I'm sweet/cake-4. You said: Which cake?");
        assert.equal(p.asked[0]!.headers.authorization, `Bearer ${KEY}`);
        // (the system has locked it up)
        const kept = fs.readFileSync(path.join(t.home, "keys.json"), "utf8");
        assert.match(kept, /"sweets": "[\w+/=]{40,}"/);
        const all = fs.readdirSync(t.home, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => { try { return fs.readFileSync(path.join(f.parentPath, f.name), "latin1"); } catch { return ""; } }).join("\n");
        assert.ok(!all.includes(KEY) && !all.includes(Buffer.from(KEY).toString("base64")));
        assert.ok(!JSON.stringify(await t.call("snapshot")).includes(KEY), "the window doesn't know it either");
    } finally { await t.close(true); }

    // It's still there after a restart, and can be taken away again.
    const again = await start({ home: t.home });
    try {
        await again.page.waitForSelector(".talk .msg.it");
        await again.write("!ask And now?");
        await again.page.waitForSelector(".msg.it >> text=You said: And now?");
        await again.page.click("text=Settings");
        await again.page.click('.set-row[data-id="Providers"] button');
        await again.page.click('[aria-label="More about Sweets"]');
        await again.page.click('.menu-item:has-text("Edit…")');
        await again.page.waitForSelector(".its-model >> nth=2");
        assert.equal(await again.page.locator('.its-model:has-text("Cake 4") input').isChecked(), true);
        assert.equal(await again.page.inputValue('input[aria-label="Key"]'), "");
        await again.page.click(".sheet-foot >> text=Remove");
        await again.page.waitForSelector('h2:text-is("Providers")');
        assert.ok(!(await again.page.locator(".prov b").allInnerTexts()).includes("Sweets"));
        assert.equal(fs.readFileSync(path.join(t.home, "keys.json"), "utf8").trim(), "{}");
        assert.deepEqual([...t.errors, ...again.errors], []);
    } finally { await again.close(); }
});

test("an assistant adds a service, and the user is asked for the key, in the window", async () => {
    await using p = await models("paid", { "sweet/cake-4": { name: "Sweet: Cake 4" } }, { key: KEY });
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await t.write(`!tool change ${JSON.stringify({ what: "settings", to: { sources: { Sweets: { at: `${p.at}/api/v1`, models: ["sweet/cake-4"] } } } })}`);
        // (all that's said to its models goes there, so that isn't done just like that)
        await page.waitForSelector(".ask-card .ask-change .in >> text=/Services: Sweets \\(http.*, with sweet\\/cake-4/");
        await page.click(".ask-card >> text=Allow");
        await page.waitForSelector(".sheet h2:text-is('Sweets')");
        await page.fill('input[aria-label="Key"]', KEY);
        await page.press('input[aria-label="Key"]', "Enter");
        await page.waitForSelector('.its-model:has-text("Sweet: Cake 4") input:checked');
        await page.click('.sheet-foot >> text="Save"');
        await page.waitForSelector(".sheet", { state: "detached" });
        const { sources } = await t.call("snapshot");
        assert.deepEqual([sources[0].name, sources[0].key, sources[0].models[0].name, sources[0].by], ["Sweets", true, "Sweet: Cake 4", ["claude"]]);
        assert.ok(!JSON.stringify(t.entries()).includes(KEY));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("models of this computer only: it says what else that takes, and goes on once that's there", async () => {
    await using o = await models("ollama", CAKES());
    const home = folder(), t = await start({ home, on: [], providers: [], env: { USERPROFILE: home, HOME: home, AGORABLE_OLLAMA_AT: o.at } }), { page } = t;
    try {
        await page.click('.welcome .prov-new[data-id="ollama"]:has-text("Models on this computer")');
        await page.waitForSelector('.welcome .prov[data-id="@ollama"]:has-text("Needs Claude Code, Codex or Copilot")');
        pretend(nowhere(home), "claude");
        await comesBack(page);
        await chosen(page, "cake:8b, on this computer");
        await t.write("!ask Hello?");
        await page.waitForSelector(".msg.it >> text=You said: Hello?");
        // (it does the work, and isn't one of theirs for that)
        await page.click(".chip.runs-with");
        assert.deepEqual(await shelves(page), ["Ollama"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
