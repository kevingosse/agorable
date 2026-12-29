// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "./help.ts";

test("the terminal: what's on its screen, and what's typed there goes to the program", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.waitForSelector(".begin.asleep");
        await t.write("!say One");
        await t.idle("boo");
        await page.click('.head [aria-label="More"]');
        await page.click("text=Its terminal");
        const screen = (): Promise<string> => page.locator(".xterm-rows").innerText();
        for (let left = 100; left && !(await screen()).includes("!say One"); left--) await page.waitForTimeout(50);
        assert.match(await screen(), /!say One/);
        await page.click(".xterm");
        await page.keyboard.type("!say Two");
        await page.keyboard.press("Enter");
        for (let left = 100; left && !(await screen()).includes("!say Two"); left--) await page.waitForTimeout(50);
        await page.click(".head >> text=Conversation");
        await page.waitForSelector(".msg.it >> text=Two");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the window can't do more than it was given", async () => {
    const t = await start(), { page, app } = t;
    try {
        assert.equal(await page.evaluate(() => typeof (window as any).require + typeof (window as any).process), "undefinedundefined");
        await assert.rejects(t.call("close"), /can't ask/);
        await assert.rejects(t.call("constructor"), /can't ask/);
        await assert.rejects(t.call("discard", "C:/"), /can't ask/);
        // its page is all there is: no other site, and no file outside of it
        const get = (url: string): Promise<string> => page.evaluate((u) => new Promise<string>((done) => { const i = new Image(); i.onload = () => done("loaded"); i.onerror = () => done("no"); i.src = u; }), url);
        assert.equal(await get("https://example.com/x.png"), "no");
        const status = await app.evaluate(async ({ session }, urls) => Promise.all(urls.map(async (u) => (await session.defaultSession.fetch(u)).status)), ["app://agorable/", "app://agorable/..%2f..%2fpackage.json", "app://agorable/%2e%2e/app/main.cjs", "app://elsewhere/"]);
        assert.deepEqual(status, [200, 404, 404, 404]);

        // links open in the user's browser, and only links to the web
        await app.evaluate(({ shell }) => { (globalThis as any).opened = []; shell.openExternal = async (u: string) => { (globalThis as any).opened.push(u); }; });
        await page.evaluate(() => { window.open("https://example.com/a"); window.open("file:///C:/Windows/notepad.exe"); location.href = "https://example.com/b"; });
        await page.waitForTimeout(400);
        assert.deepEqual(await app.evaluate(() => (globalThis as any).opened), ["https://example.com/a"]);
        assert.equal(page.url(), "app://agorable/");
        assert.equal(app.windows().length, 1);
    } finally { await t.close(); }
});

test("two at the same time, each with its own folder; and look and list are kept", async () => {
    const [a, b] = await Promise.all([start(), start()]);
    try {
        await a.call("hatch", { name: "Obol" });
        await a.page.waitForSelector('.row[data-id="obol"]');
        assert.equal(await b.page.locator(".row.agent").count(), 0);
        await a.page.click("text=Settings");
        await a.page.click(".sheet >> text=Dark");
        await a.page.waitForSelector('html[data-look="dark"]');
        await a.page.click("text=Done");
        await a.page.keyboard.press("Control+b");
        await a.page.waitForSelector(".side.rail");
        assert.deepEqual([...a.errors, ...b.errors], []);
    } finally { await Promise.all([a.close(true), b.close()]); }
    const again = await start({ home: a.home });
    try { await again.page.waitForSelector('html[data-look="dark"] .side.rail'); } finally { await again.close(); }
});
