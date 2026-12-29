// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import * as path from "node:path";
import { suite, test } from "node:test";
import { signIn } from "../help.ts";
import { start } from "./help.ts";

suite("app", { concurrency: 3 }, () => {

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

test("closing the window leaves everybody at work, and quitting asks first", async () => {
    const t = await start(), { page, app } = t, gone = new Promise((done) => t.is.once("exit", done));
    try {
        await t.call("hatch", { name: "Boo" });
        await page.waitForSelector(".begin.asleep");
        await t.write("!busy 1500\n!say Done.");
        await page.waitForSelector(".now-line .btn");
        await app.evaluate(({ app: a }) => { const g = globalThis as any; g.asked = []; g.mayLeave = (names: string[]) => { g.asked.push(names); return false; }; a.quit(); });
        assert.deepEqual(await app.evaluate(() => (globalThis as any).asked), [["Boo"]]);
        await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.close(); });
        await t.until(() => page.isClosed());
        await t.until(() => t.entries("Boo").some((e) => e.tool === "say"));
        // (what happens when it's started a second time)
        const next = app.waitForEvent("window");
        await app.evaluate(({ app: a }) => { a.emit("second-instance"); });
        const back = await next;
        await back.click('.row[data-id="boo"]');
        await back.waitForSelector(".msg.it >> text=Done.");
        await back.click("text=Settings");
        await back.click(".sheet .set-row:has-text('When I close') >> text=Quit");
        await back.click(".sheet >> text=Done");
        await back.close();
        await gone;
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a question of the program's own is shown with its answers", async () => {
    const t = await start({ env: { PRETEND_QUESTION: "1" } }), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.waitForSelector(".begin.asleep");
        await t.write("!say Here.");
        await page.waitForSelector(".ask-screen >> text=about 12% of your limit");
        await page.click(".ask-options >> text=Resume");
        await page.waitForSelector(".msg.it >> text=Here.");
        await page.waitForSelector(".msg.note >> text=You picked: Resume");
        assert.equal(t.entries("Boo").find((e) => e.chose)!.chose, "1. Resume");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("another account, and what somebody is started with", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.waitForSelector(".begin.asleep");
        await page.click("text=Settings");
        await page.click(".sheet .set-row:has-text('Another account') >> text=Add");
        await page.fill(".sheet input", "Work");
        await page.click("text=Go on to sign in");
        await page.locator(".sheet .to-type", { hasText: "CLAUDE_CONFIG_DIR" }).waitFor();
        // (an answer from before that account was there says nothing about it, and changes nothing here)
        await t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send("news", { type: "signed", signed: { claude: "me@example.com" } }));
        await page.waitForTimeout(200);
        assert.ok(await page.isVisible(".sheet .to-type"));
        await page.click(".sheet >> text=I've done that");
        await page.waitForSelector(".sheet >> text=Nobody's signed in there yet");
        signIn(path.join(t.home, "accounts", "work"));
        await page.click(".sheet >> text=I've done that");
        await page.waitForSelector(".account-row:has-text('Work') >> text=work@example.com, Max");
        await page.click(".sheet >> text=Done");
        await page.click('.head [aria-label="More"], .head >> text=About');
        if (!await page.locator(".card").count()) { await page.keyboard.press("Escape"); await page.click(".head .whose, .head >> text=About"); }
        await page.click(".card .chip.account");
        await page.click(".menu >> text=Work");
        await page.click(".card .chip.started");
        await page.fill('.sheet [aria-label="Options"]', "--settings x");
        await page.fill('.sheet [aria-label="Environment"]', "TRY_A=1\nTRY_B");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector(".wrong >> text=“TRY_B” has no =");
        await page.fill('.sheet [aria-label="Environment"]', "TRY_A=1\nTRY_B=");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector(".wrong >> text=Agorable uses --settings itself");
        await page.fill('.sheet [aria-label="Options"]', "--effort high");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector(".card .chip.started >> text=Its own options, 2 variables");
        await t.write("!say Here.");
        await page.waitForSelector(".msg.it >> text=Here.");
        const with_ = t.entries("Boo").find((e) => e.args)!;
        assert.deepEqual([with_.env, with_.args!.slice(-2), with_.account], [{ TRY_A: "1", TRY_B: "" }, ["--effort", "high"], path.join(t.home, "accounts", "work")]);
        assert.deepEqual(t.errors, []);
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

});
