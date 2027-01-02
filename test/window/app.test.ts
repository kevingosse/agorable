// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { bodies, BODIES, PLACES } from "../../src/shared/looks.ts";
import { until } from "../help.ts";
import { leave, pictured, toSettings, start } from "./help.ts";

suite("app", { concurrency: 3 }, () => {

test("the terminal: what's on its screen, and what's typed there goes to the program", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.asleep");
        await t.write("!say One");
        await t.idle("boo");
        await page.click('.head [aria-label="More"]');
        await page.click(".menu >> text=Terminal");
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

test("a terminal is as wide as its program needs, however narrow the window is", async () => {
    const t = await start(), { app, page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await t.write("!say One");
        await t.idle("boo");
        await page.click('.head [aria-label="More"]');
        await page.click(".menu >> text=Terminal");
        await page.waitForSelector(".shell .xterm-rows >> text=One");
        const seen: { wide: number; letters: number; aside: boolean; whole: boolean }[] = [];
        for (const width of [1500, 1000, 700]) {
            await app.evaluate(({ BrowserWindow }, w) => { BrowserWindow.getAllWindows()[0]!.setSize(w, 700); }, width);
            await page.waitForFunction((w) => Math.abs(innerWidth - w) < 40, width);
            await page.waitForTimeout(500);
            await t.call("write", "boo", "!wide");
            const wide = (await t.until(() => t.entries("Boo").filter((e) => e.wide)[seen.length]))!.wide!;
            await page.waitForFunction(() => /its end/.test(document.querySelector(".shell .xterm-rows")!.textContent!));
            seen.push({ wide, ...await page.evaluate(() => {
                const shell = document.querySelector<HTMLElement>(".shell")!, aside = shell.scrollWidth > shell.clientWidth + 1, line = [...shell.querySelectorAll(".xterm-rows > div")].findLast((l) => /its end/.test(l.textContent!))!;
                shell.scrollLeft = 1e4;
                const end = line.lastElementChild!.getBoundingClientRect().right, at = shell.getBoundingClientRect();
                return { letters: parseFloat(getComputedStyle(shell.querySelector(".xterm-rows")!).fontSize), aside, whole: /^─+its end/.test(line.textContent!) && end <= at.right && end > at.left };
            }) });
        }
        assert.ok(seen.every((s) => s.whole && s.wide >= 110), JSON.stringify(seen));
        assert.deepEqual(seen.map((s) => [s.letters < 13, s.aside]), [[false, false], [true, false], [true, true]], JSON.stringify(seen));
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
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.asleep");
        await t.write("!busy 1500\n!say Done.");
        await page.waitForSelector(".now-line .btn");
        // (who's awake is said next to the clock too; and quitting takes that away before they have ended)
        assert.ok((await app.evaluate(() => (globalThis as any).tray.menu as string[])).some((l) => l.startsWith("Boo: ")));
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
        await toSettings(back);
        await back.click(pictured("When the window is closed", false));
        await leave(back);
        // Somebody is at work, and the user would rather stay: they're asked once, and the window is still there.
        await back.fill(".composer textarea", "!busy 900");
        await back.press(".composer textarea", "Enter");
        await back.waitForSelector(".now-line .btn");
        await app.evaluate(({ BrowserWindow }) => { (globalThis as any).asked = []; BrowserWindow.getAllWindows()[0]!.close(); });
        await back.waitForTimeout(200);
        assert.deepEqual(await app.evaluate(({ BrowserWindow }) => [(globalThis as any).asked, BrowserWindow.getAllWindows().map((w) => w.isVisible())]), [[["Boo"]], [true]]);
        await back.waitForSelector(".now-line .btn", { state: "detached" });
        await back.close();
        await gone;
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what nobody expected to go wrong stops nobody: it's said once, and written down", async () => {
    const t = await start(), { page, app } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await app.evaluate(() => { for (const ms of [0, 60]) setTimeout(() => { throw new Error("On purpose."); }, ms); });
        await page.waitForSelector(".toast >> text=problems.txt");
        await t.write("!say Still here.");
        await page.waitForSelector(".msg.it >> text=Still here.");
        assert.equal(fs.readFileSync(path.join(t.home, "problems.txt"), "utf8").split("Error: On purpose.").length, 2);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(false, true); }
});

test("a question of the program's own brings up its terminal, and it goes away again after that", async () => {
    const t = await start({ env: { PRETEND_QUESTION: "1" } }), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.asleep");
        await t.write("!say Here.");
        await page.waitForSelector(".shell-why >> text=Claude Code needs an answer");
        await page.waitForSelector(".shell .xterm >> text=about 12% of your limit");
        await page.waitForTimeout(300);
        await page.keyboard.press("Enter");
        await page.waitForSelector(".msg.it >> text=Here.");
        assert.equal(await page.locator(".shell").count(), 0);
        assert.equal(t.entries("Boo").find((e) => e.chose)!.chose, "1. Resume");
        // (whoever is in there already, and opens something by themselves, stays there)
        await page.click('.head [aria-label="More"]');
        await page.click(".menu-item:has-text('Terminal')");
        await page.waitForSelector(".shell .xterm >> text=for shortcuts");
        await page.click(".shell .xterm");
        await page.keyboard.type("/login");
        await page.keyboard.press("Enter");
        for (const [shown, typed] of [["Select login method", ""], ["Paste code here", "1234"]] as const) {
            await page.waitForSelector(`.shell .xterm >> text=${shown}`);
            await until(async () => (await t.call("snapshot")).assistants[0].live.needs === "terminal");
            await page.keyboard.type(typed);
            await page.keyboard.press("Enter");
        }
        await until(async () => !(await t.call("snapshot")).assistants[0].live.needs);
        await page.waitForTimeout(300);
        assert.equal(await page.locator(".shell").count(), 1);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what somebody is started with, and where their program has its settings", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await page.click(".head >> text=About");
        await page.click(".card .chip.started");
        await page.fill('.sheet [aria-label="Options"]', "--settings x");
        await page.fill('.sheet [aria-label="Environment"]', "TRY_A=1\nTRY_B");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector(".wrong >> text=“TRY_B” needs an =");
        await page.fill('.sheet [aria-label="Environment"]', "TRY_A=1\nTRY_B=");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector(".wrong >> text=Agorable uses --settings itself");
        await page.fill('.sheet [aria-label="Options"]', "--effort high");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector(".wrong >> text=--effort is on its card already");
        await page.fill('.sheet [aria-label="Options"]', "--betas cake");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector(".card .chip.started >> text=Options, 2 variables");
        // where that program has its settings is in Agorable's folder, and can be looked at
        const row = page.locator('.settings .prov[data-id="claude"]'), its = path.join(t.home, "installed", "settings", "claude");
        await t.app.evaluate(({ shell }) => { shell.openPath = (async (at: string) => { (globalThis as Record<string, unknown>).opened = at; return ""; }) as never; });
        await toSettings(page, "providers");
        assert.equal(await row.locator("small").innerText(), "9.9.9");
        await row.locator('[aria-label="More about Claude Code"]').click();
        await page.click('.menu-item:has-text("Config folder")');
        assert.equal(await until(() => t.app.evaluate(() => (globalThis as Record<string, unknown>).opened)), its);
        await leave(page);
        await t.write("!say Here.");
        await page.waitForSelector(".msg.it >> text=Here.");
        const with_ = t.entries("Boo").find((e) => e.args)!;
        assert.deepEqual([with_.env, with_.args!.slice(-2), with_.config], [{ TRY_A: "1", TRY_B: "" }, ["--betas", "cake"], its]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a program that isn't signed in is shown in its own terminal, and the conversation comes back", async () => {
    const t = await start({ env: { PRETEND_SIGNED: "out" } }), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.asleep");
        await t.write("!say Here.");
        await page.click(".now-line .sign-in");
        await page.waitForSelector(".shell-why >> text=Claude Code needs an answer");
        await page.waitForSelector(".shell .xterm >> text=Select login method");
        // it can be left, and come back to
        await page.click(".head >> text=Conversation");
        await page.click(".now-line >> text=Show");
        await page.waitForSelector(".shell .xterm >> text=Select login method");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".shell .xterm >> text=Paste code here");
        await page.keyboard.type("1234");
        await page.keyboard.press("Enter");
        await page.waitForSelector(".msg.it >> text=Here.");
        assert.equal(await page.locator(".shell").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("an assistant asks before it changes something, and shows what", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await t.call("hatch", { name: "Pip" });
        await t.call("open", { name: "Garden", members: ["boo"] });
        await page.click('.row[data-id="boo"]');
        await t.write('!tool set_time {"what":"Look at the mail, and tell me what matters.","at":"08:00"}');
        await page.waitForSelector(".ask-card >> text=Do this every day at 08:00?");
        assert.equal(await page.textContent(".ask-card .ask-said"), "Look at the mail, and tell me what matters.");
        await page.click(".ask-card >> text=Allow");
        await page.waitForSelector(".msg.note >> text=You said yes: do this every day at 08:00. Look at the mail, and tell me what matters.");
        assert.equal((await t.call("snapshot")).assistants.find((x: { id: string }) => x.id === "boo").times.length, 1);
        // the settings, at once; and somebody else's card, with what was there before
        await t.write('!tool change {"what":"settings","to":{"look":"dark"}}');
        await page.waitForSelector('html[data-look="dark"]');
        await page.waitForSelector(".msg.note >> text=Done: change Agorable's settings. Look: dark");
        await t.write('!tool change {"what":"pip","to":{"job":"Tides"}}');
        await page.waitForSelector(".ask-card .ask-change .in >> text=Role: Tides");
        // in a room, what it's about has to be read first
        await page.click('.row[data-id="room:garden"]');
        await page.click(".ask-bar:has-text('Boo asks: change Pip') >> text=See");
        await page.click('.ask-card >> text="No"');
        await page.waitForSelector(".msg.note >> text=You said no: change Pip");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the bodies and the places have the same names everywhere", async () => {
    const t = await start();
    try {
        await t.call("hatch", { name: "Boo" });
        const drawn = await t.page.evaluate(() => { const k = (window as any).Kit; return { bodies: Object.fromEntries(k.choices("claude").map((s: any) => [s.id, [s.label, s.coats.map((c: any) => c.id)]])), places: Object.fromEntries(Object.entries(k.scenes.all).map(([id, s]: any) => [id, s.name])) }; });
        assert.deepEqual(drawn, { bodies: Object.fromEntries(bodies("claude").map((b) => [b, [BODIES[b]!.name, BODIES[b]!.coats]])), places: PLACES });
    } finally { await t.close(); }
});

test("two at the same time, each with its own folder; and look and list are kept", async () => {
    const [a, b] = await Promise.all([start(), start()]);
    try {
        await a.call("hatch", { name: "Obol" });
        await a.page.waitForSelector('.row[data-id="obol"]');
        assert.equal(await b.page.locator(".row.agent").count(), 0);
        await toSettings(a.page);
        await a.page.click(pictured("Look", "dark"));
        await a.page.waitForSelector('html[data-look="dark"]');
        await a.page.keyboard.press("Control+b");
        await a.page.waitForSelector(".side.rail");
        assert.deepEqual([...a.errors, ...b.errors], []);
    } finally { await Promise.all([a.close(true), b.close()]); }
    const again = await start({ home: a.home });
    try { await again.page.waitForSelector('html[data-look="dark"] .side.rail'); } finally { await again.close(); }
});

});
