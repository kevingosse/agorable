// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Out of the window. All of it happens out of sight, on a screen that isn't there; and the mouse is only a pair of numbers.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import type { Page } from "playwright-core";
import { chips, cut, leave, pick, pictured, toSettings, start } from "./help.ts";

type T = Awaited<ReturnType<typeof start>>;
interface Area { x: number; y: number; width: number; height: number }
/** That screen: see Desktop.areas. */
const SCREEN = { x: -9000, y: 0, width: 1500, height: 900 }, wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function desk(t: T) {
    const own = (who: string): string => `out.html?who=${encodeURIComponent(who)}`, seen = new Set<Page>();
    const listen = (p: Page): void => { if (seen.has(p)) return; seen.add(p); p.setDefaultTimeout(12_000); p.on("pageerror", (e) => t.errors.push(e.stack ?? e.message)); p.on("console", (m) => { if (m.type() === "error") t.errors.push(m.text()); }); };
    t.app.on("window", listen);
    const eventually = async <X>(what: () => X | Promise<X>, name: string): Promise<NonNullable<X>> => { for (const end = Date.now() + 12_000; Date.now() < end; await wait(25)) { const x = await what(); if (x) return x; } throw new Error(`Never: ${name}`); };
    /** page: a part of its address. Null: there's no such window. */
    const bounds = (page: string): Promise<(Area & { visible: boolean }) | null> => t.app.evaluate(({ BrowserWindow }, page) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes(page)); return w ? { ...w.getBounds(), visible: w.isVisible() } : null; }, page);
    const page = async (part: string): Promise<Page> => { const p = await eventually(() => t.app.windows().find((x) => x.url().includes(part)), `a window for ${part}`); listen(p); return p; };
    return {
        eventually, bounds, own,
        out: async (): Promise<Record<string, { x: number; y: number } | null>> => (await t.call("snapshot")).out,
        /** Its page, once it stands there. */
        async stands(who: string): Promise<Page> { const p = await page(own(who)); await eventually(async () => (await bounds(own(who)))?.visible, `${who} on the desktop`); await p.waitForSelector(".body canvas"); return p; },
        /** It's where it was going. (A click while it flies looks like it's being carried: here the mouse follows the window) */
        lands: (who: string) => eventually(async () => { const w = await bounds(own(who)), at = (await t.call("snapshot")).out[who]; return w && at && w.x === at.x - FEET.x && w.y === at.y - FEET.y; }, `${who} where its feet have to be`),
        small: () => page("small.html"),
        /** Where the small conversation is on the screen, once it's there and nothing of it moves. */
        async talk(): Promise<Area> {
            const p = await page("small.html"), where = async (): Promise<Area | null> => { const w = await bounds("small.html"), r = await p.locator(".small-talk").boundingBox().catch(() => null); return w?.visible && r ? { x: Math.round(w.x + r.x), y: Math.round(w.y + r.y), width: Math.round(r.width), height: Math.round(r.height) } : null; };
            let was = "";
            return eventually(async () => { const is = await where(), now = JSON.stringify(is), same = is && now === was; was = now; await wait(60); return same ? is : null; }, "the small conversation");
        },
        /** How much of its window lets what's behind it be seen, out of 100. */
        clear: (page: string): Promise<number> => t.app.evaluate(async ({ BrowserWindow }, page) => { const b = (await BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes(page))!.webContents.capturePage()).toBitmap(); let n = 0; for (let i = 3; i < b.length; i += 4) if (!b[i]) n++; return (n * 400) / b.length; }, page),
        gone: (who: string) => eventually(async () => !(await bounds(own(who))), `${who} away from the desktop`),
        /** The mouse goes there, in the window of that page. */
        async point(p: Page, x: number, y: number): Promise<void> { await t.app.evaluate((_, [url, x, y]) => (globalThis as any).desktop.points(url, x, y), [p.url(), x, y] as const); await wait(90); },
        /** Whether a click there would be for that window, and not for what's under it. */
        takes: (who: string): Promise<boolean> => t.app.evaluate((_, who) => (globalThis as any).desktop.own.get(who).takes, who),
        asks: () => t.app.evaluate(() => { (globalThis as any).desktop.ask(); }),
        away: (seconds: number) => t.app.evaluate((_, s) => { (globalThis as any).desktop.idle = s; }, seconds),
        said: () => t.app.evaluate(() => (globalThis as any).said as { where: string; body: string }[]),
    };
}
/** Where its feet are in its own window. */
const FEET = { x: 400, y: 594 };

suite("desktop", { concurrency: 3 }, () => {

test("somebody comes out, says over its head what it has to say, and goes home", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal", job: "Plants" }), pip = await t.call("hatch", { name: "Pip", job: "Dinner" });
        await t.page.click(`.row[data-id="${boo}"]`, { button: "right" });
        await t.page.click(".menu-item >> text=Put on the desktop");
        const b = await d.stands(boo), at = (await d.out())[boo]!;
        assert.ok(at.x > SCREEN.x && at.x < SCREEN.x + SCREEN.width && at.y > 0 && at.y < SCREEN.height, JSON.stringify(at));
        await d.lands(boo);
        assert.deepEqual(await b.evaluate(cut), []);
        await t.page.waitForSelector(`.row[data-id="${boo}"] .is-out`);
        // (there's only one of it: its page says so)
        await t.page.click(`.row[data-id="${boo}"]`);
        assert.match((await t.page.textContent(".nest"))!, /On your desktop/);
        assert.equal(await t.page.locator(".nest .body").count(), 0);
        await t.page.click(`.row[data-id="${pip}"]`);

        await t.call("write", boo, "!say The **basil** needs water.");
        await b.waitForSelector(".bubble.typed");
        assert.equal(await b.textContent(".bubble-text"), "The basil needs water.");
        // (it's said there, and not by the system too; and it isn't said again in the window's list once somebody was there to see it)
        assert.equal((await d.said()).length, 0);
        await b.hover(".bubble");
        await b.click(".bubble-close");
        await d.eventually(async () => !(await t.call("snapshot")).unread[boo], "it's read");
        // What's long is cut, and the rest is one click away.
        await t.call("write", boo, `!say ${"All of the plants on the balcony want something else. ".repeat(12)}`);
        await b.waitForSelector(".bubble >> text=More");
        assert.ok((await b.textContent(".bubble-text p"))!.length < 290);
        const inside = await b.evaluate(() => { const r = document.querySelector(".bubble")!.getBoundingClientRect(), a = document.querySelector(".out-room")!.getBoundingClientRect(); return r.left >= a.left && r.top >= a.top && r.right <= a.right && r.bottom <= a.bottom; });
        assert.ok(inside, "on its screen");
        // And what's said to others isn't its business: there's a notice for that. Only one for each turn, with the last thing in it. (Here the
        // window always believes that it's in front: what it shows would be read by then)
        await t.page.keyboard.press("Control+n");
        await t.page.waitForSelector(".begin");
        await t.call("write", pip, "!say I'm looking.\n!say Soup.");
        await d.eventually(async () => (await d.said()).some((n) => n.where === pip), "a notice for the one that's in the window");
        await t.idle(pip);
        assert.deepEqual((await d.said()).filter((n) => n.where === pip).map((n) => n.body), ["Soup."]);

        await t.page.click(`.row[data-id="${boo}"]`);
        await t.page.click(".head .to-out");
        await d.gone(boo);
        assert.deepEqual(await d.out(), {});
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what's behind them can be seen, around somebody and around the line that asks something", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo" });
        await t.call("takeOut", boo);
        await d.stands(boo);
        await d.lands(boo);
        const own = await d.clear(d.own(boo));
        assert.ok(own > 90, `${own}% of its window is clear`);
        await d.asks();
        const line = await d.small();
        await line.waitForSelector(".ask-line");
        await d.eventually(async () => (await d.bounds("small.html"))?.visible, "the line");
        const small = await d.clear("small.html");
        assert.ok(small > 40 && small < 95, `${small}% of the window of the line is clear`);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the mouse goes through where there's nothing; who it is, and a small conversation next to it", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal", job: "Plants" });
        await t.call("takeOut", boo);
        const b = await d.stands(boo);
        await b.waitForTimeout(600);
        assert.equal(await d.takes(boo), false);
        await d.point(b, FEET.x, FEET.y - 40);
        assert.equal(await d.takes(boo), true);
        await b.waitForSelector(".tag");
        assert.equal(await b.textContent(".tag"), "Booasleep");
        // (next to it, and not on it)
        await d.point(b, FEET.x - 80, FEET.y - 30);
        assert.equal(await d.takes(boo), false);
        await b.waitForSelector(".tag", { state: "detached" });

        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.click(FEET.x, FEET.y - 40);
        const s = await d.small();
        await s.waitForSelector(".small-talk textarea");
        const own = await d.bounds(d.own(boo)), next = await d.talk();
        assert.ok(next.y + next.height <= own!.y + FEET.y - 60 && Math.abs(next.x + next.width / 2 - own!.x - FEET.x) < 260, JSON.stringify([own, next]));
        // (the mouse goes through everything around it)
        const box = (await s.locator(".small-talk").boundingBox())!, takes = async (y: number, is: boolean): Promise<void> => { await d.point(s, box.x + 60, y); await d.eventually(() => t.app.evaluate((_, is) => (globalThis as any).desktop.small.takes === is, is), `${is ? "it takes" : "it lets through"} what's at ${y}`); };
        await takes(box.y + box.height - 40, true);
        await takes(box.y - 30, false);
        await takes(box.y - 4, true);
        await s.fill("textarea", "!say Water it tonight.");
        await s.press("textarea", "Enter");
        await s.waitForSelector(".msg.named >> text=Water it tonight.");
        // (it isn't said twice)
        await b.waitForTimeout(300);
        assert.equal(await b.locator(".bubble").count(), 0);
        assert.equal((await t.call("snapshot")).unread[boo] ?? 0, 0);
        await s.keyboard.press("Escape");
        await d.eventually(async () => !(await d.bounds("small.html"))!.visible, "it's shut");
        // Twice for Agorable.
        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.dblclick(FEET.x, FEET.y - 40);
        await t.page.waitForSelector(".head .whose >> text=Boo");
        await d.eventually(async () => !(await d.bounds("small.html"))!.visible, "it's shut again");
        // Its menu.
        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.click(FEET.x, FEET.y - 40, { button: "right" });
        assert.deepEqual(await b.locator(".menu-label").allTextContents(), ["Talk", "Open in Agorable", "Put to sleep", "Back to the window"]);
        // (nobody says that the user has clicked elsewhere: it goes away once the mouse has)
        await d.point(b, 40, 40);
        await b.waitForSelector(".menu", { state: "detached" });
        await d.point(b, FEET.x, FEET.y - 40);
        await b.click(".tag [aria-label='Back to the window']");
        await d.gone(boo);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a question stays over its head until it's answered; and what nobody was there to see stays marked", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" });
        await t.page.click('.starters .box');
        await t.page.keyboard.press("Escape");
        await t.call("takeOut", boo);
        const b = await d.stands(boo);
        await t.call("write", boo, "!run npm test");
        await b.waitForSelector(".bubble-buttons >> text=Allow");
        assert.match((await b.textContent(".bubble-text"))!, /^Run a command\?.*npm test/);
        assert.equal((await d.said()).length, 0);
        await b.click(".bubble-buttons >> text=Allow");
        await b.waitForSelector(".bubble-buttons", { state: "detached" });
        await d.eventually(() => t.entries("Boo").some((e) => e.ran === "npm test" || e.behavior === "allow"), "it was answered");
        await t.idle(boo);
        // Nobody's at the computer: it's said, it goes away, and there's still the sign.
        await b.evaluate(() => {
            const real = window.setTimeout, clock = performance.now.bind(performance);
            let more = 0;
            window.setTimeout = ((fn: () => void, ms = 0) => real(fn, Math.min(ms, 200))) as typeof window.setTimeout;
            performance.now = () => clock() + more;
            (window as any).later = (seconds: number) => { more += seconds * 1000; };
        });
        const unread = async (): Promise<number> => (await t.call("snapshot")).unread[boo] ?? 0;
        for (const [away, left] of [[3600, 1], [0, 0]] as const) {
            await d.away(away);
            await t.call("write", boo, "!say It's done.");
            await b.waitForSelector(".bubble");
            await b.evaluate(() => (window as any).later(40));
            await b.waitForSelector(".bubble", { state: "detached" });
            await wait(120);
            assert.equal(await unread(), left);
        }
        // Two things right after each other: there was no time to read the first one, whoever was there.
        await t.call("write", boo, "!say The oven is still on.\n!say And the cake is ready.");
        await b.waitForSelector(".bubble >> text=And the cake is ready.");
        await b.evaluate(() => (window as any).later(40));
        await b.waitForSelector(".bubble", { state: "detached" });
        await wait(120);
        assert.equal(await unread(), 2);
        await t.call("read", boo);
        await t.call("write", boo, "!say Now it's off.");
        await b.waitForSelector(".bubble >> text=Now it's off.");
        await b.evaluate(() => (window as any).later(40));
        await d.eventually(async () => !(await unread()), "that one was read");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a picture in the small conversation gets as large as the screen lets it, and never covers whoever stands there", async () => {
    const t = await start(), d = desk(t);
    try {
        await t.app.evaluate(({ shell }) => { (globalThis as any).opened = []; shell.openPath = async (p: string) => { (globalThis as any).opened.push(p); return ""; }; });
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" }), file = path.join(t.home, "wide.png");
        const png = await t.page.evaluate(() => { const c = document.createElement("canvas"); Object.assign(c, { width: 2000, height: 1000 }); c.getContext("2d")!.fillRect(0, 0, 2000, 1000); return c.toDataURL("image/png"); });
        fs.writeFileSync(file, Buffer.from(png.split(",")[1]!, "base64"));
        for (const [at, wide] of [[{ x: SCREEN.x + 900, y: 850 }, true], [{ x: SCREEN.x + 200, y: 300 }, false]] as const) {
            await t.call("takeOut", boo, at);
            await d.stands(boo);
            await d.lands(boo);
            if (wide) { await t.call("write", boo, `!tool say ${JSON.stringify({ text: "Look.", files: [file] })}`); await d.eventually(async () => (await t.call("snapshot")).lines[boo].some((l: any) => l.files?.length), "it's said"); }
            await t.app.evaluate((_, who) => { (globalThis as any).desktop.talk(who); }, boo);
            const talk = await d.talk(), s = await d.small(), w = (await d.bounds("small.html"))!;
            await s.click(".msg.it .picture");
            await s.waitForSelector(".large img");
            await wait(150);
            const r = (await s.locator(".large-card").boundingBox())!, card = { x: w.x + r.x, y: w.y + r.y, width: r.width, height: r.height }, { x, y } = (await d.out())[boo]!;
            assert.ok(card.x >= SCREEN.x && card.y >= 0 && card.x + card.width <= SCREEN.x + SCREEN.width && card.y + card.height <= SCREEN.height, `on the screen: ${JSON.stringify(card)}`);
            assert.ok(card.y + card.height < y - 40 || card.x > x + 20 || card.x + card.width < x - 20, `next to them: ${JSON.stringify([card, { x, y }])}`);
            assert.ok(wide ? card.width > talk.width + 150 : card.width <= talk.width, JSON.stringify([card, talk]));
            // (a click there is for it, and not for what's behind the window)
            const hot = await t.app.evaluate(() => (globalThis as any).desktop.small.hot as Area[]);
            assert.ok(hot.some((a) => a.x <= r.x + 1 && a.y <= r.y + 1 && a.x + a.width >= r.x + r.width - 1 && a.y + a.height >= r.y + r.height - 1), JSON.stringify([hot, r]));
            // Escape is for the picture first, and then for the conversation.
            await s.keyboard.press("Escape");
            assert.deepEqual([await s.locator(".large").count(), await s.locator(".small-talk").count()], [0, 1]);
            await s.click(".msg.it .picture");
            await s.click('.large [aria-label="Open outside of Agorable"]');
            await d.eventually(async () => (await t.app.evaluate(() => (globalThis as any).opened)).length === (wide ? 1 : 2), "it's opened outside");
            await s.keyboard.press("Escape");
            await d.eventually(async () => !(await d.bounds("small.html"))!.visible, "it's shut");
        }
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("whoever has something to say comes out for that, if that's how the user wants it, and goes back in", async () => {
    const t = await start(), d = desk(t);
    /** Time goes by faster in that page. */
    const hurry = (p: Page): Promise<void> => p.evaluate(() => {
        const real = window.setTimeout, clock = performance.now.bind(performance);
        let more = 0;
        window.setTimeout = ((fn: () => void, ms = 0) => real(fn, Math.min(ms, 300))) as typeof window.setTimeout;
        performance.now = () => clock() + more;
        (window as any).later = (seconds: number) => { more += seconds * 1000; };
    }), later = (p: Page): Promise<void> => p.evaluate(() => (window as any).later(90)), unread = async (who: string): Promise<number> => (await t.call("snapshot")).unread[who] ?? 0;
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" }), pip = await t.call("hatch", { name: "Pip" }), den = await t.call("open", { name: "Den", members: [boo, pip] });
        await t.page.click(".starters .box");
        await t.page.keyboard.press("Escape");
        await toSettings(t.page, "notifications");
        await t.page.click(pictured("Shown by", true));
        await t.has((s) => s.settings.visits === true);
        await leave(t.page);

        await t.call("write", boo, "!say The **basil** needs water.");
        const b = await d.stands(boo), at = (await d.out())[boo] as { x: number; y: number; visit?: true };
        assert.equal(at.visit, true);
        await b.waitForSelector(".bubble.typed >> text=The basil needs water.");
        assert.deepEqual(await b.evaluate(cut), []);
        assert.equal((await d.said()).length, 0);
        // (there's only one of it)
        await t.page.waitForSelector(`.row[data-id="${boo}"] .is-out`);
        // What it says while it's there comes after that. It goes back in by itself, and nobody has read it yet: whoever was at the
        // computer may have been busy with something else.
        await hurry(b);
        await t.call("write", boo, "!say And the mint too.");
        await b.waitForSelector(".bubble >> text=And the mint too.");
        await later(b);
        await d.gone(boo);
        assert.deepEqual([await d.out(), await unread(boo), (await d.said()).length], [{}, 2, 0]);
        await t.page.waitForSelector(`.row[data-id="${boo}"] .is-out`, { state: "detached" });

        // A question stays till it's answered.
        await t.call("write", boo, "!run npm test");
        const q = await d.stands(boo);
        await q.waitForSelector(".bubble-buttons >> text=Allow");
        await q.waitForTimeout(1800);
        await q.click(".bubble-buttons >> text=Allow");
        await d.gone(boo);
        await t.idle(boo);
        await d.gone(boo);
        assert.ok(t.entries("Boo").some((e) => e.ran === "npm test"));

        // Once it's read in the window, there's nothing more to say.
        await t.call("read", boo);
        await t.call("write", boo, "!say The parsley is fine.");
        await (await d.stands(boo)).waitForSelector(".bubble");
        await t.call("read", boo);
        await d.gone(boo);

        // What's said in a room is a notice, as before; and with three of them out there, so is all the rest.
        await t.call("set", { tell: "all" });
        await t.call("speak", den, "!post den 1 Soup is ready.");
        await d.eventually(async () => (await d.said()).some((n) => n.where === `room:${den}`), "a notice for the room");
        const more = await Promise.all(["Mo", "Zed"].map((name) => t.call("hatch", { name })));
        for (const who of [boo, pip, ...more]) await t.call("write", who, "!run npm start");
        await d.eventually(async () => Object.keys(await d.out()).length === 3 && (await d.said()).filter((n) => !n.where.startsWith("room:")).length === 1, "three of them, and a notice for the last one");

        // What somebody says while it's still on its way out isn't lost.
        for (const who of [boo, pip, ...more]) { const q = (await t.call("snapshot")).assistants.find((x: { id: string }) => x.id === who).live.ask; if (q) await t.call("answer", who, q.id, "no"); }
        for (const who of [boo, pip, ...more]) await d.gone(who);
        await t.call("write", boo, '!tool change {"what":"you","to":{"out":true}}\n!say I am out.');
        await (await d.stands(boo)).waitForSelector(".bubble >> text=I am out.");
        await t.call("callBack", boo);
        await t.call("read", boo);
        await d.gone(boo);
        await t.call("write", boo, "!run npm start");

        // Told to stay, it does.
        await d.stands(boo);
        const [first] = Object.keys(await d.out()), p = await d.stands(first!);
        await d.lands(first!);
        await d.point(p, FEET.x, FEET.y - 40);
        await p.mouse.click(FEET.x, FEET.y - 40, { button: "right" });
        await p.click(".menu-item >> text=Stay here");
        await d.eventually(async () => { const x = (await d.out())[first!] as { visit?: true } | null; return x && !x.visit; }, "it stays");
        await d.point(p, 40, 40);
        await p.click(".bubble-buttons >> text=Allow");
        await t.idle(first!);
        await wait(1800);
        assert.ok(await d.bounds(d.own(first!)));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("carried out through the edge of the window, put down there, and back into a room", async () => {
    const t = await start(), d = desk(t), { page } = t;
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" }), room = await t.call("open", { name: "Kitchen" });
        const row = (await page.locator(`.row[data-id="${boo}"]`).boundingBox())!;
        await page.mouse.move(row.x + 60, row.y + 14);
        await page.mouse.down();
        await page.mouse.move(600, 400, { steps: 4 });
        await page.waitForSelector(".hand .body canvas");
        assert.deepEqual(await page.evaluate(cut), []);
        // (it strains against the edge, and it's still whole)
        await page.mouse.move(1176, 400, { steps: 4 });
        await page.waitForSelector(".hand >> text=Out on the desktop");
        await page.waitForTimeout(250);
        assert.deepEqual(await page.evaluate(cut), []);
        const whole = (): Promise<boolean> => page.locator(".hand > span").evaluate((el) => { const r = el.getBoundingClientRect(); return r.width > 40 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
        assert.ok(await whole(), "what it says is in the window too");
        await page.mouse.move(700, 24, { steps: 4 });
        await page.waitForSelector(".hand >> text=Out on the desktop");
        assert.ok(await whole(), "at the top as well");
        await page.mouse.move(1176, 400, { steps: 4 });
        await page.mouse.move(1300, 420, { steps: 6 });
        const b = await d.stands(boo);
        assert.equal(await page.locator(".hand").count(), 0);
        await page.mouse.move(1340, 500, { steps: 3 });
        const inHand = (await d.bounds(d.own(boo)))!;
        await page.mouse.up();
        const at = await d.eventually(async () => (await d.out())[boo], "it's out");
        // (its feet are where the hand left them)
        assert.ok(Math.abs(at.x - (SCREEN.x + 1340)) < 3 && at.y > 500 && at.y < 580, JSON.stringify(at));
        assert.deepEqual([inHand.x + FEET.x, inHand.y + FEET.y], [at.x, at.y]);

        // Picked up again, it goes with the mouse; and over the window, that says what it would mean to drop it there.
        await b.waitForTimeout(200);
        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.move(FEET.x, FEET.y - 40);
        await b.mouse.down();
        const target = (await page.locator(`.row[data-id="room:${room}"]`).boundingBox())!, goal = { x: SCREEN.x + target.x + 80, y: target.y + 12 };
        for (let i = 0; i < 40; i++) {
            const w = (await d.bounds(d.own(boo)))!, dx = goal.x - (w.x + FEET.x), dy = goal.y - (w.y + FEET.y - 40);
            if (Math.abs(dx) < 2 && Math.abs(dy) < 2) break;
            await b.mouse.move(FEET.x + Math.max(-200, Math.min(200, dx)), FEET.y - 40 + Math.max(-200, Math.min(200, dy)));
            await wait(15);
        }
        await b.waitForSelector(".out-says >> text=Joins Kitchen");
        assert.equal(await page.locator(`.row[data-id="room:${room}"].takes`).count(), 1);
        await b.mouse.up();
        await d.gone(boo);
        const now = await t.call("snapshot");
        assert.deepEqual([now.out, now.rooms[0].members], [{}, [boo]]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("however quickly it's thrown out, and picked up again while it leaves, it's there", async () => {
    const t = await start(), d = desk(t), { page } = t;
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" });
        const flick = async (): Promise<void> => {
            const row = (await page.locator(`.row[data-id="${boo}"]`).boundingBox())!;
            await page.mouse.move(row.x + 60, row.y + 14);
            await page.mouse.down();
            await page.mouse.move(700, 400, { steps: 2 });
            await page.mouse.move(1340, 500);
            await page.mouse.up();
        };
        await flick();
        await d.eventually(async () => (await d.out())[boo], "it's out");
        await d.stands(boo);
        // Sent home, and thrown out again before it's there.
        await t.call("callBack", boo);
        await wait(60);
        await flick();
        await d.eventually(async () => (await d.out())[boo], "it's out again");
        await wait(1200);
        await d.stands(boo);
        assert.equal(t.app.windows().filter((w) => w.url().includes("out.html")).length, 1);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("somebody who only came to say something goes back in, also when others come out while it's on its way", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" }), pip = await t.call("hatch", { name: "Pip" });
        await t.page.click(".starters .box");
        await t.page.keyboard.press("Escape");
        await t.call("set", { visits: true });
        await t.call("write", boo, "!say The basil needs water.");
        // (it's in the air for half a second)
        await d.eventually(() => t.app.evaluate((_, who) => (globalThis as any).desktop.own.get(who)?.flight, boo).then(Boolean), "it comes");
        await t.call("takeOut", pip);
        await (await d.stands(boo)).waitForSelector(".bubble >> text=The basil needs water.");
        await d.lands(boo);
        await t.call("read", boo);
        await d.gone(boo);
        assert.deepEqual(Object.keys(await d.out()), [pip]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the small conversation is closed like any window, and then it speaks for itself again", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" });
        await t.call("takeOut", boo);
        const b = await d.stands(boo);
        await d.lands(boo);
        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.click(FEET.x, FEET.y - 40);
        const s = await d.small();
        await s.waitForSelector(".small-talk textarea");
        await d.eventually(async () => (await d.bounds("small.html"))?.visible, "it's open");
        await t.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("small.html"))!.close(); });
        await d.eventually(async () => !(await d.bounds("small.html"))?.visible, "it's shut");
        await t.call("write", boo, "!say Here I am.");
        await b.waitForSelector(".bubble >> text=Here I am.");
        await b.mouse.click(FEET.x, FEET.y - 40);
        await d.eventually(async () => (await d.bounds("small.html"))?.visible, "it's open again");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("another program is picked in the small conversation too: what that costs is said where the menu was", async () => {
    const t = await start({ on: ["claude", "antigravity"] }), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal", harness: "claude" });
        await t.call("write", boo, "!say Eggs.");
        await t.has((s) => JSON.stringify(s.lines).includes('"Eggs."'));
        await t.idle(boo);
        await t.call("takeOut", boo);
        const b = await d.stands(boo);
        await d.lands(boo);
        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.click(FEET.x, FEET.y - 40);
        const s = await d.small();
        await s.waitForSelector(".small-talk textarea");
        for (const how of ["Cancel", "Switch and carry the conversation over"]) {
            await pick(s, "Gemini Neon", "Antigravity CLI");
            assert.equal(await s.locator(".switches h2").innerText(), "Switch Boo to Gemini Neon?");
            await s.click(`.switches >> text=${how}`);
            await s.waitForSelector(".switches", { state: "detached" });
            await chips(s, how === "Cancel" ? "Claude Opus 7" : "Google AI Gemini Neon", "High", "Auto");
        }
        await s.waitForSelector("text=Goes on with Gemini Neon");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the small conversation is as big as the user pulls it, and what's in its box stays in there", async () => {
    // (with two programs, it also says whose model it is; and there's the ring)
    const t = await start({ on: ["claude", "codex"] }), d = desk(t), size = ({ width, height }: Area) => ({ width, height });
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal", permissions: "edits" });
        await t.call("write", boo, `!context 300000\n!say ${"The basil needs water, and the mint does too. ".repeat(20)}`);
        await t.idle(boo);
        // (as tall as it can be there: over its head)
        await t.call("takeOut", boo, { x: SCREEN.x + 800, y: 880 });
        const b = await d.stands(boo);
        let s!: Page;
        const opens = async (): Promise<Area> => { await d.lands(boo); await d.point(b, FEET.x, FEET.y - 40); await b.mouse.click(FEET.x, FEET.y - 40); s = await d.small(); await s.waitForSelector(".small-talk textarea"); return d.talk(); };
        const shuts = async (): Promise<void> => { await s.keyboard.press("Escape"); await d.eventually(async () => !(await d.bounds("small.html"))!.visible, "it's shut"); };
        const pull = async (edge: string, dx: number, dy: number): Promise<Area> => { const r = (await s.locator(edge).boundingBox())!, x = r.x + r.width / 2, y = r.y + r.height / 2; await s.mouse.move(x, y); await s.mouse.down(); await s.mouse.move(x + dx, y + dy, { steps: 4 }); await s.mouse.up(); return d.talk(); };
        /** What sticks out of the row under the box, or can't be read in there. */
        const out = (): Promise<string[]> => s.evaluate(() => { const row = document.querySelector(".composer-row")!, r = row.getBoundingClientRect(); return [...[...row.children].flatMap((x) => (x.classList.contains("runs-on") ? [...x.children] : [x])).filter((x) => { const c = x.getBoundingClientRect(); return c.width && (c.right > r.right + 1 || c.left < r.left - 1); }), ...[...row.querySelectorAll(".chip > span")].filter((x) => x.scrollWidth > x.clientWidth)].map((x) => x.className || x.textContent!); });
        const first = await opens();
        await s.waitForSelector(".composer-row .ring:visible");
        const brand = (): Promise<boolean> => s.locator(".composer-row .brand").isVisible();
        assert.equal(await s.locator(".small-edge").count(), 8);
        assert.deepEqual(await out(), []);
        const end = (): Promise<number> => s.locator(".talk-log").evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
        assert.ok(await end() < 2);

        // Only the edge that's pulled moves; and the last thing that was said stays in sight.
        const wide = await pull(".small-edge.top.left", -150, -100), out880 = { x: SCREEN.x + 800, y: 880 };
        assert.deepEqual(wide, { x: first.x - 150, y: first.y - 100, width: first.width + 150, height: first.height + 100 });
        assert.deepEqual((await d.out())[boo], out880);
        assert.ok(await end() < 2);
        assert.deepEqual([await out(), await brand()], [[], true]);
        await shuts();
        const again = await opens();
        assert.deepEqual([size(again), again.y], [size(wide), wide.y], "as big as it was left");

        // As small as it gets, all of it can still be used. And it doesn't leave the screen, nor its place over its head.
        const least = await pull(".small-edge.top.right", -2000, 2000);
        assert.ok(least.width < first.width && least.width >= 300 && least.height < first.height && least.height >= 200, JSON.stringify(least));
        assert.deepEqual([await out(), await brand(), least.y + least.height], [[], false, first.y + first.height]);
        assert.ok(await end() < 2);
        const most = await pull(".small-edge.top:not(.left, .right)", 0, -2000);
        assert.ok(most.y >= SCREEN.y && most.height > first.height && most.y + most.height === first.y + first.height, JSON.stringify(most));
        const broad = await pull(".small-edge.left:not(.top, .bottom)", -3000, 0);
        assert.ok(broad.width > first.width && broad.width < 900 && broad.x >= SCREEN.x, JSON.stringify(broad));

        // Twice on an edge, and it's as it was at first, over whoever has moved in the meantime.
        await s.locator(".small-edge.right:not(.top, .bottom)").dblclick();
        const at = (await d.out())[boo]!;
        await d.eventually(async () => JSON.stringify(await d.talk()) === JSON.stringify({ ...first, x: at.x - first.width / 2 }), "as at first");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("pulled at the bottom, the small conversation takes along whoever stands under it; and beside it, whoever is there", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" }), put = async (x: number, y: number): Promise<void> => { await t.call("takeOut", boo, { x: SCREEN.x + x, y }); await d.lands(boo); };
        await t.call("write", boo, `!say ${"The basil needs water, and the mint does too. ".repeat(20)}`);
        await t.idle(boo);
        await put(800, 700);
        const b = await d.stands(boo);
        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.click(FEET.x, FEET.y - 40);
        const s = await d.small();
        await s.waitForSelector(".small-talk textarea");
        await s.fill("textarea", "half a sen");
        const origin = async (): Promise<number[]> => { const w = (await d.bounds("small.html"))!; return [w.x, w.y]; };
        const pull = async (edge: string, dx: number, dy: number, meanwhile?: () => Promise<void>): Promise<Area> => { const still = await origin(), r = (await s.locator(edge).boundingBox())!, x = r.x + r.width / 2, y = r.y + r.height / 2; await s.mouse.move(x, y); await s.mouse.down(); await s.mouse.move(x + dx, y + dy, { steps: 4 }); await meanwhile?.(); await s.mouse.up(); await d.lands(boo); const a = await d.talk(); assert.deepEqual(await origin(), still, "its window doesn't move, or what's in it would shake"); return a; };
        const feet = async (): Promise<{ x: number; y: number }> => (await d.out())[boo]!, low = ({ y, height }: Area): number => y + height;
        const first = await d.talk(), gap = 700 - low(first);
        assert.ok(gap > 80 && gap < 140, JSON.stringify(first));

        // They go along with it, as it's pulled; and stay there.
        const lower = await pull(".small-edge.bottom:not(.left, .right)", 0, 90, async () => { await d.eventually(async () => (await d.bounds(d.own(boo)))!.y === 790 - FEET.y, "it goes along"); });
        assert.deepEqual([lower, await feet()], [{ ...first, height: first.height + 90 }, { x: SCREEN.x + 800, y: 790 }]);
        // (as far as the bottom of the screen, and as small as it can be)
        const lowest = await pull(".small-edge.bottom:not(.left, .right)", 0, 900);
        assert.deepEqual([lowest.y, (await feet()).y, (await feet()).y - low(lowest)], [first.y, SCREEN.height - 2, gap]);
        const short = await pull(".small-edge.bottom.right", 60, -900);
        assert.deepEqual([short.x, short.y, short.width, (await feet()).y - low(short)], [first.x, first.y, first.width + 60, gap]);
        assert.ok(short.height >= 200 && short.height < 260, JSON.stringify(short));
        // One at its side pushes them once it gets there.
        const broad = await pull(".small-edge.left:not(.top, .bottom)", -200, 0);
        assert.deepEqual([broad, (await feet()).x], [{ ...short, x: short.x - 200, width: short.width + 200 }, SCREEN.x + 800]);
        const narrow = await pull(".small-edge.right:not(.top, .bottom)", -900, 0), at = await feet(), left = narrow.x + narrow.width - at.x;
        assert.ok(narrow.x === broad.x && narrow.width < first.width && left > 20 && left < 60, JSON.stringify([narrow, at]));

        // Up there, it's at their side: then it's that edge that they go along with.
        await put(500, 200);
        const side = await d.talk();
        assert.ok(side.x > SCREEN.x + 530 && side.y < 200, JSON.stringify(side));
        const moved = await pull(".small-edge.left:not(.top, .bottom)", -120, 0);
        assert.deepEqual([moved, await feet()], [{ ...side, x: side.x - 120, width: side.width + 120 }, { x: SCREEN.x + 380, y: 200 }]);
        const down = await pull(".small-edge.bottom:not(.left, .right)", 0, 150);
        assert.deepEqual([down, await feet()], [{ ...moved, height: moved.height + 150 }, { x: SCREEN.x + 380, y: 200 }]);
        assert.equal(await s.inputValue("textarea"), "half a sen");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("carried around, the small conversation goes along with whoever it's next to, and stays on the screen", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" });
        await t.call("write", boo, "!say Hello.");
        await t.idle(boo);
        await t.call("takeOut", boo, { x: SCREEN.x + 800, y: 880 });
        const b = await d.stands(boo);
        await d.lands(boo);
        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.click(FEET.x, FEET.y - 40);
        const s = await d.small(), feet = async (): Promise<{ x: number; y: number }> => { const w = (await d.bounds(d.own(boo)))!; return { x: w.x + FEET.x, y: w.y + FEET.y }; };
        await s.waitForSelector(".small-talk textarea");
        await s.fill("textarea", "half a sen");
        /** Where it's drawn from what's typed there: another one in its place would have forgotten that. */
        await s.evaluate(() => { (document.querySelector(".small-talk") as any).same = true; });
        const same = (): Promise<unknown> => s.evaluate(() => (document.querySelector(".small-talk") as any)?.same && document.querySelector<HTMLTextAreaElement>(".small-talk textarea")!.value);
        const first = await d.talk();
        assert.ok(first.y + first.height < 800 && first.height < 400, JSON.stringify(first));

        await b.mouse.down();
        /** The hand goes there, step by step: and all along, it's whole on the screen, and not over them. */
        const carry = async (x: number, y: number): Promise<Area> => {
            for (let i = 0; i < 60; i++) {
                const f = await feet(), dx = SCREEN.x + x - f.x, dy = y - f.y, k = Math.min(1, 90 / Math.hypot(dx, dy));
                if (Math.abs(dx) < 1 && Math.abs(dy) < 1) break;
                await b.mouse.move(FEET.x + dx * k, FEET.y - 40 + dy * k);
                await wait(12);
                assert.ok((await d.bounds("small.html"))!.visible, "it's still there");
            }
            // (here the mouse goes along with the window that it's in)
            await b.mouse.move(FEET.x, FEET.y - 40);
            const a = await d.talk(), f = await feet();
            assert.ok(a.x >= SCREEN.x && a.y >= 0 && a.x + a.width <= SCREEN.x + SCREEN.width && a.y + a.height <= SCREEN.height && (a.x >= f.x + 30 || a.x + a.width <= f.x - 30 || a.y + a.height <= f.y - 60), JSON.stringify([a, f]));
            assert.equal(await same(), "half a sen");
            return a;
        };
        const left = await carry(600, 760);
        assert.deepEqual(left, { ...first, x: first.x - 200, y: first.y - 120 });
        // (no room over its head: at its side)
        const up = await carry(600, 200), f = await feet();
        assert.ok(up.x > f.x + 30 && up.y < f.y - 60 && up.y > f.y - 160 && up.width === first.width && up.height === first.height, JSON.stringify([up, f]));
        const corner = await carry(1440, 200);
        assert.ok(corner.x + corner.width < SCREEN.x + 1410, JSON.stringify(corner));
        const back = await carry(1000, 880);
        assert.deepEqual(back, { ...first, x: first.x + 200 });
        // (not over the window, or it goes home)
        const last = await carry(1400, 300), origin = async (): Promise<number[]> => { const w = (await d.bounds("small.html"))!; return [w.x, w.y]; }, still = await origin();
        await b.mouse.up();
        await d.eventually(async () => (await d.out())[boo]?.y === 300, "it's put down");
        // It stays right there; what's said next makes it taller, away from where they stand.
        assert.deepEqual([await d.talk(), await same(), await origin()], [last, "half a sen", still]);
        await t.call("write", boo, `!say ${"The basil needs water, and the mint does too. ".repeat(20)}`);
        const more = await d.eventually(async () => { const a = await d.talk(); return a.height > last.height + 60 ? a : null; }, "it's taller");
        assert.deepEqual({ ...more, height: 0 }, { ...last, height: 0 });
        // (nobody has clicked elsewhere, and it's still for what's typed)
        await s.keyboard.press("Escape");
        await d.eventually(async () => !(await d.bounds("small.html"))!.visible, "it's shut");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("carried over Agorable's window, the small conversation is about to go; dropped there, it's gone", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" }), w = await t.app.evaluate(({ BrowserWindow }, page) => BrowserWindow.getAllWindows().find((x) => x.webContents.getURL() === page)!.getBounds(), t.page.url());
        await t.call("takeOut", boo, { x: SCREEN.x + 1400, y: 880 });
        const b = await d.stands(boo);
        await d.lands(boo);
        await d.point(b, FEET.x, FEET.y - 40);
        await b.mouse.click(FEET.x, FEET.y - 40);
        const s = await d.small();
        await s.waitForSelector(".small-talk textarea");
        await b.mouse.down();
        const carry = async (x: number, y: number): Promise<void> => { for (let i = 0; i < 60; i++) { const o = (await d.bounds(d.own(boo)))!, dx = x - o.x - FEET.x, dy = y - o.y - FEET.y, k = Math.min(1, 120 / Math.hypot(dx, dy)); if (Math.abs(dx) < 1 && Math.abs(dy) < 1) break; await b.mouse.move(FEET.x + dx * k, FEET.y - 40 + dy * k); await wait(12); } await b.mouse.move(FEET.x, FEET.y - 40); };
        await carry(w.x + 600, w.y + 500);
        await s.waitForSelector(".small-talk.faint");
        await carry(w.x + w.width + 150, w.y + 500);
        await s.waitForSelector(".small-talk:not(.faint)");
        await carry(w.x + 600, w.y + 500);
        await b.mouse.up();
        await d.gone(boo);
        await d.eventually(async () => !(await d.bounds("small.html"))!.visible, "it's shut");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("picked up wherever it's shown: in its nest, on its card, in a place; and it's only in one of them at a time", async () => {
    const t = await start(), d = desk(t), { page } = t;
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" }), pip = await t.call("hatch", { name: "Pip" }), room = await t.call("open", { name: "Kitchen", members: [boo, pip], view: "place" });
        /** Past the right edge, and put down there. */
        const carryOut = async (sel: string): Promise<void> => {
            const at = await d.eventually(() => page.locator(sel).first().boundingBox(), sel);
            await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
            await page.mouse.down();
            await page.mouse.move(700, 380, { steps: 4 });
            await page.waitForSelector(".hand .body canvas");
            await page.mouse.move(1310, 400, { steps: 6 });
            await d.stands(boo);
            await page.mouse.up();
            await d.eventually(async () => (await d.out())[boo], `it's out, from ${sel}`);
        };
        const home = async (): Promise<void> => { await t.call("callBack", boo); await d.gone(boo); };
        await page.click(`.row[data-id="${boo}"]`);
        await carryOut(".nest .body-grab");
        await page.waitForSelector(".nest >> text=On your desktop");
        await home();
        await page.waitForSelector(".nest .body canvas");
        await page.click(".head button[aria-pressed]");
        await carryOut(".card-pic .body-grab");
        await home();
        await page.click(".head button[aria-pressed]");

        // From the box where it's written to: nobody stands there while it's out.
        await t.call("wake", boo);
        await t.idle(boo);
        await carryOut(".perch .body-grab");
        await page.waitForSelector(".perch .body", { state: "detached" });
        await home();
        await page.waitForSelector(".perch .body canvas");

        await page.click(`.row[data-id="room:${room}"]`);
        await page.waitForSelector(".place .body canvas >> nth=1");
        // Within the room there's nothing to say about that, and it's back where it stood.
        const at = (await page.locator(`.place [data-who="${boo}"]`).boundingBox())!;
        await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
        await page.mouse.down();
        await page.mouse.move(700, 380, { steps: 4 });
        await page.waitForSelector(".hand .body canvas");
        assert.equal(await page.locator(".hand > span").textContent(), "");
        assert.equal(await page.locator(`.place .body:has([data-who="${boo}"])`).evaluate((el) => getComputedStyle(el).visibility), "hidden");
        await page.mouse.up();
        await page.waitForSelector(".hand", { state: "detached" });
        await d.eventually(() => page.locator(`.place .body:has([data-who="${boo}"])`).evaluate((el) => getComputedStyle(el).visibility === "visible"), "it's back");
        await carryOut(`.place [data-who="${boo}"]`);
        await page.waitForSelector(`.place [data-who="${boo}"]`, { state: "detached" });
        assert.equal(await page.locator(".place .body canvas").count(), 1);
        await home();
        await page.waitForSelector(`.place [data-who="${boo}"]`);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the line: a question becomes a chat that's out there, and what's begun is kept", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal", job: "Plants and the garden" });
        await d.asks();
        const s = await d.small(), box = s.locator(".ask-line textarea");
        await box.waitFor();
        // (once it has come up from behind the line)
        await s.waitForTimeout(400);
        assert.deepEqual(await s.evaluate(cut), []);
        assert.match((await s.textContent(".ask-why"))!, /^Opened with Ctrl\+?\s?Space/);
        await box.fill("How long do eggs");
        await s.keyboard.press("Escape");
        await d.eventually(async () => !(await d.bounds("small.html"))!.visible, "it's shut");
        await d.asks();
        await box.waitFor();
        assert.equal(await box.inputValue(), "How long do eggs");
        await box.fill("How long do eggs keep?");
        await box.press("Enter");
        const chat = await d.eventually(async () => Object.keys(await d.out()).find((x) => x.startsWith("chat:")), "a chat that's out");
        await s.waitForSelector(".small-talk .msg.it >> text=You said: How long do eggs keep?");
        const e = await d.stands(chat);
        assert.equal((await t.call("snapshot")).chats.length, 1);
        // Done with it: it goes, and what was said stays.
        await s.click(".small-head >> text=Done");
        await d.gone(chat);
        await d.eventually(() => e.isClosed(), "its page is closed");
        assert.equal((await t.call("snapshot")).chats.length, 1);

        // To somebody in particular, who comes out for it.
        await d.asks();
        await box.waitFor();
        await box.pressSequentially("@bo");
        await s.waitForSelector(".ask-option.on >> text=Boo");
        await box.press("Enter");
        await s.waitForSelector(".whom:visible >> text=Boo");
        await box.fill("!say Tonight.");
        await box.press("Enter");
        await s.waitForSelector(".small-talk .msg.named >> text=Tonight.");
        await d.stands(boo);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("pages that have crashed come back", async () => {
    const t = await start(), d = desk(t);
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" });
        await t.call("takeOut", boo);
        await d.stands(boo);
        await t.app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.forcefullyCrashRenderer(); });
        const has = (page: string, what: string): Promise<boolean> => t.app.evaluate(async ({ BrowserWindow }, [page, what]) => {
            const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith(page));
            return !!w?.isVisible() && !w.webContents.isCrashed() && !w.webContents.isLoading() && await w.webContents.executeJavaScript(`!!document.querySelector(${JSON.stringify(what)})`).catch(() => false) as boolean;
        }, [page, what] as const);
        await d.eventually(() => has("agorable/", `.row[data-id="${boo}"]`), "the window again");
        await d.eventually(() => has(d.own(boo), ".body canvas"), "Boo on the desktop again");
    } finally { await t.close(); }
});

test("other keys, or none, and another size", async () => {
    const t = await start(), d = desk(t), { page } = t;
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" });
        await t.call("takeOut", boo);
        const b = await d.stands(boo), wide = () => b.evaluate(() => document.querySelector(".body-grab")!.getBoundingClientRect().width), was = await wide();
        await toSettings(page);
        const keys = page.locator(".btn.keys");
        assert.equal(await keys.textContent(), "Ctrl Space");
        await keys.click();
        await page.keyboard.press("Alt+Shift+KeyK");
        await page.waitForSelector(".btn.keys >> text=Alt Shift K");
        assert.equal((await t.call("snapshot")).settings.askKeys, "Alt+Shift+K");
        await keys.click();
        await page.keyboard.press("Escape");
        assert.equal(await keys.textContent(), "Alt Shift K");
        await keys.click();
        await page.keyboard.press("Delete");
        await page.waitForSelector(".btn.keys >> text=None");
        assert.equal((await t.call("snapshot")).settings.askKeys, "");
        await toSettings(page, "mascots");
        await page.click(pictured("On the desktop", 4));
        await d.eventually(async () => (await wide()) > was * 1.25, "it's bigger");
        assert.deepEqual(await b.evaluate(cut), []);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
