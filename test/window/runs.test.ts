// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A program to run on that comes from an extension: what's agreed to before it's ever started, a chat that runs on it, and
// signing in to one that has no terminal.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { extension, folder } from "../help.ts";
import { standIn } from "../others.ts";
import { chips, start } from "./help.ts";

const NOVA = { name: "Nova", icon: "prompt", what: "Assistants and chats can run on Nova.", runsOn: { command: ["node", standIn("acp")], plan: "Your Nova plan", site: "https://example.com/nova", levels: { ask: { set: { mode: "Careful" } }, never: { args: ["--free"], set: { mode: "Free" } } } } };
const brings = (home: string, runsOn: object = {}): void => extension(home, "nova", { "extension.json": { ...NOVA, runsOn: { ...NOVA.runsOn, ...runsOn } } });

suite("programs that extensions bring", { concurrency: 3 }, () => {

test("one is agreed to, a chat runs on it, and when it's off that's said where it matters", async () => {
    const t = await start(), { page } = t, offer = page.locator(".x-offer");
    try {
        const boo = await t.call<string>("hatch", { name: "Boo" });
        await page.click(`.row[data-id="${boo}"]`);
        brings(t.home);
        await t.has((s) => s.extensions.length);
        await t.call("write", boo, "!sh agorable offer nova");
        await offer.locator("li.much").waitFor();
        assert.match(await offer.locator("li.much").innerText(), /^Run node .*pretend-acp\.mjs, which can do anything you can, and asks only when it wants to\s+With mode: Careful for Ask first and --free mode: Free for Never ask$/);
        assert.ok(!t.entries().some((e) => "tried" in e), "it isn't started before that");
        await offer.locator("button", { hasText: "Turn on" }).click();
        await offer.locator("text=Nova is on").waitFor();

        // A chat on one of its models, once it has said which ones there are.
        await t.has((s) => s.harnesses.some((h: { id: string; models: unknown[] }) => h.id === "nova" && h.models.length > 1));
        await page.click('[aria-label^="New chat"]');
        await page.click(".chip.runs-with");
        await page.click('.menu-item:has-text("Nova")');
        await page.click('.menu-item:has-text("Nova 2 mini")');
        await chips(page, "Nova 2 mini", null, "Accept edits");
        await t.write("!run npm test");
        // (how much its "always" is about is in its own words)
        await page.waitForSelector(".ask-card >> text=npm test");
        assert.deepEqual(await page.locator(".ask-buttons button").allTextContents(), ["Allow", "Always allow npm", "No"]);
        await page.click(".ask-buttons >> text=Always");
        await page.waitForSelector(".ask-card", { state: "detached" });
        await page.click('.head [aria-label="More"]');
        await page.waitForSelector(".menu-item");
        assert.ok(!/Terminal/.test(await page.locator(".menu").innerText()), await page.locator(".menu").innerText());
        await page.keyboard.press("Escape");

        // Nobody there could decide what looks risky.
        await t.call("stop", boo);
        await t.has((s) => s.assistants[0].live.status === "asleep");
        await t.call("change", boo, { harness: "nova", model: "default", permissions: "auto" });
        await page.click(`.row[data-id="${boo}"]`);
        await page.click('.head .btn:has-text("About")');
        await page.waitForSelector('.card .chip.permissions[title="No Auto with this model"]:has-text("Accept edits")');
        await page.click(".card .chip.permissions");
        assert.deepEqual(await page.locator(".menu-item .menu-label").allTextContents(), ["Default (Accept edits)", "Accept edits", "Ask first", "Never ask"]);
        await page.keyboard.press("Escape");

        // It's turned off.
        await t.call("turnExtension", "nova", false);
        const runs = page.locator(".card .runs-with");
        await page.waitForFunction(() => document.querySelector(".card .runs-with")?.getAttribute("title") === "Nova isn't on");
        assert.match(await runs.innerText(), /^Nova/);
        await runs.click();
        await page.waitForSelector(".menu-title:text-is(\"Nova isn't on\")");
        await page.click('.menu-item:has-text("Turn on Nova")');
        // (with what it wants, as anywhere else)
        await page.waitForSelector('.sheet:has-text("Turn on Nova?") h4:text-is("It wants to")');
        await page.click('.sheet button:text-is("Turn on")');
        await page.waitForFunction(() => /^Nova 7\.1\.0$/.test(document.querySelector(".card .runs-with")?.getAttribute("title") ?? ""));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("nobody's signed in to one that has no terminal: that's done where the first thing is asked, in the browser or in one that's only for that", async () => {
    const home = folder(), page_ = path.join(home, "journal.jsonl.signed.page");
    brings(home);
    const t = await start({ home, on: [], env: { PRETEND_SIGNED: "out" } }), { page } = t, needs = page.locator(".needs-first");
    try {
        // (with nothing else there, that's what new chats run on)
        await page.waitForSelector(".welcome");
        await t.turnOn("nova");
        // (it only says which models it has to somebody who's signed in)
        await chips(page, "Default model", null, "Accept edits");
        await page.fill(".composer textarea", "Hello");
        await needs.locator("text=Not signed in to Nova").waitFor();
        await needs.locator("text=Sign in").last().click();
        await needs.locator("b:text-is('Sign in to Nova')").waitFor();
        assert.deepEqual(await needs.locator("button").allTextContents(), ["In a terminalWith a code", "In the browser", "Not now"]);
        // On a page, and it's closed.
        await needs.locator("text=In the browser").click();
        await needs.locator("text=Sign in to Nova in your browser").waitFor();
        fs.writeFileSync(page_, "no");
        await needs.locator("text=Not signed in to Nova: They closed the page").waitFor();
        // In a terminal, that comes up for it and goes away again.
        await needs.locator('button:text-is("Sign in")').click();
        await needs.locator('button:has-text("In a terminal")').click();
        await page.waitForSelector(".first-shell .xterm >> text=Press Enter to sign in");
        await page.waitForTimeout(400);
        await page.keyboard.press("Enter");
        await page.waitForSelector(".first-shell", { state: "detached" });
        await page.waitForFunction(() => !document.querySelector(".needs-first")!.children.length);
        assert.equal(await page.inputValue(".composer textarea"), "Hello", "what was being written is still there");
        await page.press(".composer textarea", "Enter");
        await page.waitForSelector(".msg.it >> text=You said: Hello");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("somebody runs on one that isn't signed in: it's said in their conversation, and what was written is answered after that", async () => {
    const home = folder();
    brings(home);
    const t = await start({ home, env: { PRETEND_SIGNED: "out", PRETEND_ACP: JSON.stringify({ ways: [{ id: "browser", name: "In the browser" }] }) } }), { page } = t;
    try {
        await t.turnOn("nova");
        await t.has((s) => s.harnesses.some((h: { id: string }) => h.id === "nova"));
        const boo = await t.call<string>("hatch", { name: "Boo", harness: "nova" });
        await page.click(`.row[data-id="${boo}"]`);
        await t.write("!say Hello.");
        await page.click(".now-line:has-text('Not signed in to Nova') >> .sign-in");
        await page.waitForSelector(".now-line:has-text('Sign in to Nova in your browser') >> text=Open again");
        fs.writeFileSync(path.join(home, "journal.jsonl.signed.page"), "yes");
        await page.waitForSelector(".msg >> text=Hello.");
        await page.waitForSelector(".now-line.warn", { state: "detached" });
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
