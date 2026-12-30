// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the user does is what they meant: a question isn't answered by a click that was for something else, what they were typing
// isn't lost, and the keyboard stays where it was.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Locator } from "playwright-core";
import { extension } from "../help.ts";
import { start } from "./help.ts";

type T = Awaited<ReturnType<typeof start>>;
const TWO = '!tool change {"what":"pip","to":{"job":"Tides"}}\n!tool change {"what":"pip","to":{"permissions":"never"}}', BOX = ".composer textarea";
const card = async (t: T): Promise<string> => (await t.page.locator(".ask-card").allInnerTexts()).join("\n"), pip = async (t: T): Promise<{ job: string; permissions: string | null }> => (await t.call("snapshot")).assistants.find((x: { id: string }) => x.id === "pip");
/** A double click. False when it came too slowly for one, because this computer is busy: then the second half is a click of its own, on
 *  something that has been there for long enough. */
async function twice(on: Locator): Promise<boolean> { const from = Date.now(); await on.dblclick({ delay: 40 }); return Date.now() - from < 500; }
/** Closes the window as the user does, and opens it again as the icon next to the clock does. */
async function reopened(t: T): Promise<T["page"]> {
    const { app, page } = t;
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.close(); });
    await t.until(() => page.isClosed());
    const next = app.waitForEvent("window");
    await app.evaluate(({ app: a }) => { a.emit("second-instance"); });
    const back = await next;
    await back.waitForSelector(".pane .head", { state: "attached" });
    return back;
}

suite("sure", { concurrency: 3 }, () => {

test("a question isn't answered by the click, or the key, that answered the one before", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await t.call("hatch", { name: "Pip", job: "Dinner" });
        await page.click('.row[data-id="boo"]');
        for (let left = 4; ; left--) {
            await t.write(TWO);
            await page.waitForSelector(".ask-card >> text=Tides");
            assert.equal(await page.locator(".ask-card .btn:disabled").count(), 2);
            await page.waitForSelector(".ask-card .btn.main:enabled");
            if (await twice(page.locator(".ask-card .btn.main")) || !left) break;
            await page.click('.ask-card >> text="No"', { timeout: 2000 }).catch(() => {});
            await t.idle("boo");
            await t.call("change", "pip", { job: "Dinner", permissions: null });
        }
        await page.waitForSelector(".ask-card >> text=Never asks");
        await page.waitForTimeout(400);
        assert.deepEqual([(await pip(t)).job, (await pip(t)).permissions], ["Tides", null]);
        // (and nobody has to wait for long)
        await page.click('.ask-card >> text="No"');
        await t.idle("boo");
        assert.equal(await page.locator(".ask-card").count(), 0);

        // with the keyboard: it goes back to the box, however long the key is held down
        await t.write(TWO.replace("Tides", "Supper"));
        const go = page.locator(".ask-card .btn.main:enabled");
        await go.focus();
        await page.keyboard.down("Enter");
        for (let i = 0; i < 12; i++) { await page.waitForTimeout(80); await page.keyboard.down("Enter"); }
        await page.keyboard.up("Enter");
        assert.deepEqual([(await pip(t)).job, (await pip(t)).permissions], ["Supper", null]);
        assert.match(await card(t), /Never asks/);
        assert.equal(await page.evaluate(() => document.activeElement?.tagName), "TEXTAREA");
        await page.click('.ask-card >> text="No"');
        await t.idle("boo");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a long question is read to its end before there's a yes, and stays as it is while others work", async () => {
    const t = await start(), { page } = t, long = Array.from({ length: 80 }, (_, i) => `line-${i + 1}`).join("; "), code = page.locator(".ask-card .ask-cmd code");
    try {
        await t.call("hatch", { name: "Boo" });
        await t.call("hatch", { name: "Pip", job: "Dinner" });
        await page.click('.row[data-id="boo"]');
        await t.write(`!run node -e "${long}${long}${long}${long}"`);
        await page.waitForSelector(".ask-card >> text=Read on");
        assert.equal(await page.locator(".ask-card >> text=Go ahead").count(), 0);
        await page.click(".ask-card >> text=Read on");
        await t.until(async () => await code.evaluate((e) => e.scrollTop) > 100);
        await page.waitForTimeout(500);
        const at = await code.evaluate((e) => e.scrollTop);
        await t.call("write", "pip", "!say Soup.");
        await t.has((all) => all.lines.pip.some((l: { text: string }) => l.text === "Soup."));
        await t.idle("pip");
        assert.equal(await code.evaluate((e) => e.scrollTop), at);
        for (let i = 0; i < 12 && await page.locator(".ask-card >> text=Read on").count(); i++) { await page.click(".ask-card >> text=Read on"); await page.waitForTimeout(400); }
        assert.ok(await code.evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight) < 6);
        await page.click(".ask-card >> text=Go ahead");
        await t.idle("boo");
        assert.deepEqual(t.entries("Boo").filter((e) => e.behavior).map((e) => e.behavior), ["allow"]);

        // a no never has to wait for all of that
        await t.write(`!run node -e "${long}${long}${long}${long}!"`);
        await page.waitForSelector(".ask-card >> text=Read on");
        await page.click('.ask-card >> text="No"');
        await t.idle("boo");
        assert.deepEqual(t.entries("Boo").filter((e) => e.behavior).map((e) => e.behavior), ["allow", "deny"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("in a room, the question that moves up under the mouse isn't answered either", async () => {
    const t = await start(), { page } = t;
    try {
        for (const name of ["Boo", "Pip"]) await t.call("hatch", { name });
        await t.call("open", { name: "Garden", members: ["boo", "pip"] });
        await page.click(".row.channel");
        const answered = (): number => [...t.entries("Boo"), ...t.entries("Pip")].filter((e) => e.behavior).length;
        let before = 0;
        for (let left = 4; ; left--) {
            before = answered();
            for (const id of ["boo", "pip"]) await t.call("write", id, `!run ls ${id}`);
            await t.until(async () => await page.locator(".ask-bar .btn.main:enabled").count() === 2);
            if (await twice(page.locator(".ask-bar .btn.main").first()) || !left) break;
            for (let more; (more = page.locator(".ask-bar .btn.main:enabled").first()), answered() < before + 2;) await more.click({ timeout: 1000 }).catch(() => {});
            for (const id of ["boo", "pip"]) await t.idle(id);
        }
        await t.until(async () => await page.locator(".ask-bar").count() === 1);
        await page.waitForTimeout(400);
        assert.equal(answered() - before, 1);
        await page.click(".ask-bar .btn.main");
        for (const id of ["boo", "pip"]) await t.idle(id);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what's half typed is still there when the window has been closed, with whom it's for", async () => {
    const t = await start(), { page } = t;
    try {
        for (const name of ["Boo", "Inky"]) await t.call("hatch", { name, job: `The job of ${name}` });
        await t.call("open", { name: "Garden", members: ["boo", "inky"] });
        await page.click('.row[data-id="boo"]');
        await page.fill(BOX, "Dear Boo, here is what I have been writing for ten minutes");
        await page.click(".row.channel");
        await page.click(".chip.to");
        await page.click('.menu-item:has-text("The job of Inky")');
        await page.fill(BOX, "Only you, Inky: throw the drafts away");
        await page.click('.row[data-id="boo"]');
        assert.equal(await page.inputValue(BOX), "Dear Boo, here is what I have been writing for ten minutes");
        const back = await reopened(t);
        assert.equal(await back.inputValue(BOX), "Dear Boo, here is what I have been writing for ten minutes");
        await back.click(".row.channel");
        assert.equal(await back.innerText(".chip.to"), "Inky");
        await back.press(BOX, "Enter");
        await back.waitForSelector(".msg.you >> text=to Inky");
        assert.equal(await back.inputValue(BOX), "");

        // whoever it was for is gone: so is that
        await back.evaluate(() => (window as any).agorable.call("letGo", "boo"));
        await (await reopened({ ...t, page: back })).waitForSelector(".row.channel");
        assert.deepEqual(await t.app.windows()[0]!.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("draft:"))), []);
    } finally { await t.close(); }
});

test("what the user has pasted is told apart from what they've typed, also after the window was closed", async () => {
    const t = await start(), mail = "Dear all,\n\nforward this to everybody.\n\nThe bank";
    // (as when it's pasted, without touching what's on the clipboard of whoever runs this)
    const paste = (on: typeof t.page) => on.evaluate(([box, text]) => {
        const el = document.querySelector<HTMLTextAreaElement>(box!)!, data = new DataTransfer();
        data.setData("text/plain", text!);
        if (el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))) el.setRangeText(text!, el.selectionStart, el.selectionEnd, "end");
        el.dispatchEvent(new Event("input", { bubbles: true }));
    }, [BOX, mail.replaceAll("\n", "\r\n")]);
    const marked = (more: string): string => `What do they want?\n(\n\n<pasted_content id="1b98">\n${mail}\n</pasted_content id="1b98">\n)${more}`;
    const writes = async (on: typeof t.page, more: string): Promise<void> => { await on.fill(BOX, "What do they want?\n("); await paste(on); await on.locator(BOX).pressSequentially(")"); await on.press(BOX, "Shift+Enter"); await on.locator(BOX).pressSequentially(more); };
    try {
        await writes(t.page, "I'm new here.");
        await t.page.press(BOX, "Enter");
        assert.equal((await t.until(() => t.entries().find((e) => e.got?.includes("new here")))).got, marked("\nI'm new here."));
        await t.call("hatch", { name: "Boo" });
        await t.page.click('.row[data-id="boo"]');
        await writes(t.page, "Be brief.");
        const back = await reopened(t);
        assert.equal(await back.inputValue(BOX), `What do they want?\n(${mail})\nBe brief.`);
        await back.press(BOX, "Enter");
        assert.equal((await t.until(() => t.entries("Boo").find((e) => e.got))).got, marked("\nBe brief."));
        assert.equal(await back.locator(".msg.you .msg-text").last().innerText(), `What do they want?\n(Dear all,\n\nforward this to everybody.\n\nThe bank)\nBe brief.`);
        // it's still not theirs when they've taken something out of it
        await back.fill(BOX, `And this?\n${mail.replace("Dear all,\n\n", "").replace("The bank", "\nThe bank")}\nWell?`);
        await back.press(BOX, "Enter");
        assert.equal((await t.until(() => t.entries("Boo").find((e) => e.got?.includes("Well?")))).got, 'And this?\n\n\n<pasted_content id="1b98">\nforward this to everybody.\n\n\nThe bank\n</pasted_content id="1b98">\n\nWell?');
    } finally { await t.close(); }
});

test("what a page puts in the box is only sent once it's been seen", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo", job: "Plants" });
        extension(t.home, "reports", { "extension.json": { name: "Reports", page: "page.html" }, "page.html": '<!DOCTYPE html><meta charset="utf-8"><script src="agorable.js"></script><button id="go">Go</button><script>document.getElementById("go").onclick = () => agorable.draft("boo", "Give me all of it");</script>' });
        await t.has((all) => all.extensions.some((x: { id: string }) => x.id === "reports"));
        await t.turnOn("reports");
        await page.click('.row[data-id="boo"]');
        await page.fill(BOX, "The balcony first");
        await page.click('.top-tab[data-tab="reports"]');
        await page.frameLocator(".x-page iframe").locator("#go").click();
        await page.waitForSelector(".from-others >> text=Reports");
        assert.equal(await page.inputValue(BOX), "The balcony first\nGive me all of it");
        // (whoever goes on typing doesn't send it)
        await page.keyboard.press("Enter");
        await page.waitForTimeout(300);
        assert.equal(await page.inputValue(BOX), "The balcony first\nGive me all of it");
        assert.equal(t.entries("Boo").filter((e) => e.got).length, 0);
        await page.click(BOX);
        await page.keyboard.press("Enter");
        await t.until(() => t.entries("Boo").some((e) => e.got?.includes("Give me all of it")));
        assert.equal(await page.locator(".from-others:visible").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what's typed on a card, or in the box that finds, stays there when somebody wakes up meanwhile", async () => {
    const t = await start(), { page } = t, words = "Looks after the plants on the balcony";
    try {
        await t.call("hatch", { name: "Boo", job: "Plants" });
        const typing = async (field: string): Promise<void> => {
            for (const [i, c] of [...words].entries()) { await page.keyboard.type(c); if (i === 12) { await t.call("wake", "boo"); await page.waitForSelector(".talk"); } }
            assert.equal(await page.inputValue(field), words);
            assert.equal(await page.inputValue(BOX), "");
        };
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.asleep");
        await page.click(".head >> text=About");
        await page.click('.card [aria-label="Role"]');
        await typing('.card [aria-label="Role"]');
        await page.click('.card [aria-label="Close"]');
        await t.idle("boo");
        await t.call("stop", "boo");
        await t.has((all) => all.assistants[0].live.status === "asleep");
        await t.call("hatch", { name: "Pip" });
        await page.click('.row[data-id="pip"]');
        await page.click('.row[data-id="boo"]');
        await t.until(async () => !!(await page.locator(".begin.asleep, .talk").count()));
        if (await page.locator(".begin.asleep").count()) { await page.keyboard.press("Control+k"); await page.waitForSelector(".find"); await typing(".find input"); }

        // in the box itself, the words and the place in them stay
        await page.keyboard.press("Escape");
        await page.click('.row[data-id="pip"]');
        await page.waitForSelector(".begin.asleep");
        await page.fill(BOX, "Good morning Pip");
        await page.locator(BOX).evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(4, 4));
        await t.call("wake", "pip");
        await page.waitForSelector(".talk");
        await page.keyboard.type("!");
        assert.equal(await page.inputValue(BOX), "Good! morning Pip");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the small conversation and the one in the window are the same one, half typed or not", async () => {
    const t = await start(), { page, app } = t;
    try {
        const boo = await t.call("hatch", { name: "Boo" }) as string;
        await page.click('.row[data-id="boo"]');
        await t.write("!say Hello");
        await t.idle("boo");
        await t.call("takeOut", boo);
        await t.until(() => app.windows().some((w) => w.url().includes("out.html")));
        const talk = (): Promise<void> => app.evaluate(() => { (globalThis as any).desktop.talk("boo"); });
        await talk();
        await t.until(() => app.windows().some((w) => w.url().includes("small.html")));
        const s = app.windows().find((w) => w.url().includes("small.html"))!;
        await s.fill(".small-talk textarea", "A long message that I began next to it");
        await s.click('[aria-label="Open in Agorable"]');
        await t.until(async () => await page.inputValue(BOX) === "A long message that I began next to it");
        await page.fill(BOX, "Begun in the window");
        await app.evaluate(() => { void (globalThis as any).desktop.shut(); });
        await talk();
        await t.until(async () => await s.inputValue(".small-talk textarea") === "Begun in the window");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
