// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the pages show stays right and readable: when what's in them is long, when days go by, when something changes elsewhere,
// and whatever the language, the keyboard or the colours.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Page } from "playwright-core";
import { before, folder } from "../help.ts";
import { toSettings, start } from "./help.ts";

type T = Awaited<ReturnType<typeof start>>;
const BOX = ".composer textarea", DAY = 86_400_000;
/** The clocks of the program and of its window are ahead by that much. */
async function later(t: T, ms: number): Promise<void> {
    await t.app.evaluate((_, by) => { const g = globalThis as any; g.realNow ??= Date.now; Date.now = () => g.realNow() + by; }, ms);
    await t.page.evaluate((by) => { const g = globalThis as any; g.realNow ??= Date.now; Date.now = () => g.realNow() + by; window.dispatchEvent(new Event("focus")); }, ms);
}
const said = async (page: Page): Promise<string[]> => (await page.locator(".talk-lines > .msg").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());

suite("pages", { concurrency: 3 }, () => {

test("nothing runs out of the window, however long it is", async () => {
    const home = folder(), now = Date.now(), long = `I've read the three quotes. ${"The second one gives five years on parts and two on labour. ".repeat(12)}`;
    before(home, { people: [{ id: "boo", name: "Boo", job: "Looks after the house, its boiler, and everything that people write about either of them", folder: "C:\\Projects\\clients\\bakery\\website-2026\\and-the-one-before-it" }], lines: { boo: [{ at: now - 90_000, from: "you", text: "Which one?" }, { at: now - 80_000, from: "boo", name: "Boo", text: long }] } });
    const t = await start({ home }), { page, app } = t;
    try {
        await page.click('.row[data-id="boo"]');
        for (const wide of [1180, 760]) {
            await app.evaluate(({ BrowserWindow }, w) => { BrowserWindow.getAllWindows()[0]!.setSize(w, 700); }, wide);
            await page.waitForFunction((w) => Math.abs(innerWidth - w) < 40, wide);
            const out = await page.evaluate(() => { const at = (s: string): DOMRect => document.querySelector(s)!.getBoundingClientRect(), pane = at(".pane"); return [".begin .composer", ".begin .talked-row", ".begin .job"].filter((s) => at(s).left < pane.left || at(s).right > pane.right + 1); });
            assert.deepEqual(out, [], `in a window of ${wide}`);
            await page.keyboard.press("Control+k");
            await page.fill(".find input", "boo");
            await page.waitForSelector(".found");
            const box = await page.evaluate(() => { const r = document.querySelector(".find")!.getBoundingClientRect(); return [r.left, innerWidth - r.right].map(Math.round); });
            assert.ok(box[0]! > 0 && Math.abs(box[0]! - box[1]!) <= 1, `${box} in a window of ${wide}`);
            await page.keyboard.press("Escape");
        }

        // with the last of them deleted, there's nothing under the box
        for (const { id } of await t.call<{ id: string }[]>("chaptersOf", "boo")) await t.call("dropChapter", `boo/${id}`);
        await page.waitForSelector(".begin .talked", { state: "hidden" });
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("past midnight, today is yesterday; and New is where what's new begins", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo", job: "Plants" });
        await t.call("hatch", { name: "Pip", job: "Dinner" });
        await page.click('.row[data-id="boo"]');
        const says = async (what: string): Promise<void> => { await t.write(`!say ${what}`); await page.waitForSelector(`.msg.it >> text=${what}`); await t.idle("boo"); }, days = async (): Promise<string[]> => page.locator(".msg.day").allInnerTexts();
        await says("the first word");
        assert.deepEqual(await days(), []);
        await later(t, DAY);
        await page.waitForSelector(".msg.day >> text=Yesterday");
        await says("the second word");
        assert.deepEqual(await days(), ["Yesterday", "Today"]);
        // (they go all the way across, as the line that they are)
        assert.ok(await page.locator(".msg.day").first().evaluate((e) => e.getBoundingClientRect().width) > 300);
        await later(t, 2 * DAY);
        await says("the third word");
        assert.deepEqual((await days()).slice(1), ["Yesterday", "Today"]);

        // it says two things, goes to sleep and wakes up: that isn't what's new
        await page.click('.row[data-id="pip"]');
        await t.call("write", "boo", "!say One more\n!say And another");
        await t.has((all) => all.unread.boo === 2);
        await t.idle("boo");
        await t.call("stop", "boo");
        await t.has((all) => all.assistants[0].live.status === "asleep");
        await t.call("wake", "boo");
        await t.idle("boo");
        await page.click('.row[data-id="boo"]');
        const all = await said(page), at = all.indexOf("New");
        assert.ok(at > 0 && all[at + 1]!.endsWith("One more"), all.slice(-8).join(" | "));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("older messages are the same in front of the others as if they had always been there", async () => {
    const home = folder(), from = Date.now() - 9 * DAY, people = ["boo", "pip", "ada"], what = (i: number): string => (i % 17 === 0 ? "```\nsome code\n```" : i % 5 ? `Message ${i}, and why.` : `Message ${i}. ${"There's more to it than that. ".repeat(1 + (i % 7))}`);
    // (they speak several times in a row, somebody goes to sleep now and then, and there are breaks)
    const lines = Array.from({ length: 1500 }, (_, i) => i % 41 === 40 ? { at: from + i * 500_000, from: "app", text: `Pip went to sleep (${i})` } : { n: i + 1, at: from + i * 500_000, from: i % 29 === 0 ? "you" : people[Math.floor(i / 3) % 3], name: "Somebody", text: what(i) });
    before(home, { people: people.map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1) })), rooms: [{ id: "garden", name: "Garden", members: people }], lines: { "room:garden": lines } });
    const t = await start({ home }), { page } = t;
    // (which turns are the darker ones doesn't matter, as long as it's every other one)
    const looks = (): Promise<string[]> => page.evaluate(() => [...document.querySelector(".talk-lines")!.children].map((e, _, all) => `${e.className.replace(/ (new|last|odd)\b/g, "")} ${e.classList.contains("tiny") && e.classList.contains("odd") === all.find((x) => x.classList.contains("tiny"))!.classList.contains("odd")} | ${(e as HTMLElement).dataset.at ?? ""} | ${e.textContent}`));
    /** What's at the top of what's in sight, and how far down. */
    const where = (): Promise<[string, number]> => page.evaluate(() => { const log = document.querySelector(".talk-log")!, y = log.getBoundingClientRect().top, el = [...document.querySelectorAll<HTMLElement>(".talk-lines > [data-at]")].find((e) => e.getBoundingClientRect().bottom > y + 2)!; return [el.dataset.at!, Math.round(el.getBoundingClientRect().top - y)]; });
    try {
        for (const as of ["chat", "place"]) {
            await t.call("changeRoom", "garden", { view: as });
            await page.click('.row[data-id="room:garden"]');
            await page.waitForSelector(as === "place" ? ".msg.tiny" : ".msg.it.named");
            for (let i = 0; i < 3; i++) {
                await page.evaluate(() => { document.querySelector(".talk-log")!.scrollTop = 120; });
                await page.waitForTimeout(60);
                const n = await page.locator(".talk-lines > .msg").count(), at = await where();
                await page.evaluate(() => { document.querySelector(".talk-log")!.scrollTop = 40; });
                await page.waitForFunction((had) => document.querySelectorAll(".talk-lines > .msg").length > had, n);
                await page.waitForTimeout(60);
                const now = await where();
                assert.ok(now[0] <= at[0] && Number(at[0]) - Number(now[0]) < 4_000_000, `${as}: it was at ${at}, and it's at ${now}`);
            }
            const put = await looks(), at = await where();
            assert.ok(put.length > 600, `${put.length} lines`);
            // (another look draws all of it again. And whoever reads stays where they were)
            await page.emulateMedia({ colorScheme: "dark" });
            await page.waitForFunction(() => document.documentElement.dataset.look === "dark");
            const again = await looks();
            assert.deepEqual(put.filter((x, i) => x !== again[i]).slice(0, 4), []);
            assert.equal(put.length, again.length);
            assert.deepEqual(await where(), at);
            await page.emulateMedia({ colorScheme: "light" });
            await page.waitForFunction(() => document.documentElement.dataset.look === "light");
            await page.click('.row[data-id="boo"]');
        }
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what's changed elsewhere shows: what a new chat runs on, and a name", async () => {
    const t = await start({ on: ["claude", "codex"] }), { page } = t;
    try {
        const boo = await t.call("hatch", { name: "Boo" }) as string;
        await t.call("set", { chatsOn: "claude" });
        await page.keyboard.press("Control+n");
        const chip = page.locator(".composer .runs-on");
        await t.until(async () => /Claude/.test(await chip.innerText()));
        await t.call("set", { chatsOn: "codex" });
        await t.until(async () => /ChatGPT/.test(await chip.innerText()));
        await t.write("Hello there");
        await t.has((all) => all.chats.length === 1 && all.chats[0].harness === "codex");
        await t.call("wake", boo);
        await page.click(`.row[data-id="${boo}"]`);
        await page.waitForSelector('.talk textarea[placeholder="Write to Boo"]');
        await t.call("change", boo, { name: "Biscuit" });
        await page.waitForSelector('.talk textarea[placeholder="Write to Biscuit"][aria-label="Write to Biscuit"]');
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("other alphabets: from the right where it's read from the right, and the keys where they are", async () => {
    const home = folder(), now = Date.now(), ARABIC = "هل يمكنك أن تفتح الملف README.md وتقول لي ما الذي ينقص فيه؟";
    before(home, { people: [{ id: "boo", name: "Boo" }], lines: { boo: [{ at: now - 9000, from: "you", text: ARABIC, id: "a" }, { at: now - 8000, from: "boo", name: "Boo", text: `${ARABIC}\n\n- ${ARABIC}\n\n\`\`\`\nnpm test\n\`\`\`` }, { at: now - 7000, from: "boo", name: "Boo", text: `Two of them.\n\n${ARABIC}` }] } });
    const t = await start({ home }), { page } = t;
    try {
        await page.click('.row[data-id="boo"]');
        await page.click(".talked-row button");
        await page.waitForSelector(".msg.it");
        const ways = await page.evaluate(() => [...document.querySelectorAll(".msg-text")].map((e) => [getComputedStyle(e).direction, ...[...e.querySelectorAll("pre")].map((x) => getComputedStyle(x).direction)]));
        assert.deepEqual(ways, [["rtl"], ["rtl", "ltr"], ["ltr"]]);
        // (a paragraph in the other language is on its own side)
        const sides = await page.evaluate(() => [...document.querySelectorAll(".msg-text")].at(-1)!.querySelectorAll("p").length && [...[...document.querySelectorAll(".msg-text")].at(-1)!.querySelectorAll("p")].map((p) => { const r = new Range(); r.selectNodeContents(p); const a = r.getClientRects()[0]!, b = p.getBoundingClientRect(); return a.left - b.left < b.right - a.right ? "left" : "right"; }));
        assert.deepEqual(sides, ["left", "right"]);
        await page.fill(BOX, ARABIC);
        assert.equal(await page.locator(BOX).evaluate((e) => getComputedStyle(e).direction), "rtl");
        // Ctrl+K on a Russian keyboard
        await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "л", code: "KeyK", ctrlKey: true, bubbles: true, cancelable: true })));
        await page.waitForSelector(".find");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("choices with the arrow keys, and what was typed in a form isn't thrown away by a click beside it", async () => {
    const t = await start(), { page } = t;
    try {
        await toSettings(page);
        const look = page.locator('.settings [role="radiogroup"]').first(), on = async (): Promise<[string, string]> => [await look.locator('[aria-checked="true"]').innerText(), await page.evaluate(() => document.activeElement?.textContent ?? "")];
        await look.locator('[aria-checked="true"]').focus();
        const was = await on();
        assert.equal(was[0], was[1]);
        await page.keyboard.press("ArrowRight");
        const now = await on();
        assert.equal(now[0], now[1]);
        assert.notEqual(now[0], was[0]);
        await page.keyboard.press("ArrowLeft");
        assert.deepEqual(await on(), was);
        await page.keyboard.press("Escape");
        // (the same on somebody's card, and above a room, where each is drawn again once it's chosen)
        await t.call("hatch", { name: "Boo" });
        await t.call("open", { name: "Garden", members: ["boo"] });
        for (const [row, open, group, from, to] of [["boo", true, "Awake", "When needed", "Always"], ["room:garden", false, "Show it as", "Chat", "Place"]] as const) {
            await page.click(`.row[data-id="${row}"]`);
            if (open && !await page.locator(".card").count()) await page.click('.head [aria-label="About"], .head >> text=About');
            const taken = page.locator(`[role="radiogroup"][aria-label="${group}"] [aria-checked="true"]`), has = (what: string) => page.waitForFunction(([g, w]) => { const el = document.querySelector(`[role="radiogroup"][aria-label="${g}"] [aria-checked="true"]`); return el?.textContent === w && document.activeElement === el; }, [group, what]);
            await taken.focus();
            await has(from);
            await page.keyboard.press("ArrowRight");
            await has(to);
            await page.keyboard.press("ArrowLeft");
            await has(from);
        }

        await page.click('[aria-label="New assistant"]');
        await page.click(".sheet >> text=Something else");
        await page.waitForSelector(".sheet .cancels");
        // (nothing's typed yet: a click beside it closes it, as always)
        await page.mouse.click(12, 400);
        await page.waitForSelector(".sheet", { state: "detached" });
        await page.click('[aria-label="New assistant"]');
        await page.click(".sheet >> text=Something else");
        await page.fill('.sheet [aria-label="Its role"]', "Looks after the plants");
        await page.mouse.click(12, 400);
        await page.waitForTimeout(200);
        assert.equal(await page.inputValue('.sheet [aria-label="Its role"]'), "Looks after the plants");
        await page.keyboard.press("Escape");
        await page.waitForSelector(".sheet", { state: "detached" });
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("somebody new needs a name and nothing else", async () => {
    const t = await start(), { page } = t;
    try {
        await page.click('[aria-label="New assistant"]');
        await page.click(".sheet >> text=Something else");
        const tone = (name: string) => page.locator(`.sheet .chip[aria-pressed]:text-is("${name}")`), own = page.locator('.sheet [aria-label="Its personality"]'), makes = page.locator('.sheet .btn.main:has-text("Create")');
        assert.equal(await tone("None").getAttribute("aria-pressed"), "true");
        await page.fill('.sheet [aria-label="Name"]', "");
        assert.deepEqual([await makes.isDisabled(), await makes.getAttribute("title")], [true, "It needs a name"]);
        await page.fill('.sheet [aria-label="Name"]', "Clover");
        // One that's picked can be taken back.
        await tone("Blunt").click();
        assert.deepEqual([await own.inputValue(), await tone("None").getAttribute("aria-pressed")], ["Says so when something's a bad idea.", "false"]);
        await tone("None").click();
        assert.deepEqual([await own.inputValue(), await tone("Blunt").getAttribute("aria-pressed")], ["", "false"]);
        await makes.click();
        const row = page.locator('.row[data-id="clover"]');
        await row.locator(".row-line:text-is('Asleep')").waitFor();
        const is = (await t.call("snapshot") as { assistants: Record<string, string>[] }).assistants.find((a) => a.id === "clover")!;
        assert.deepEqual([is.job, is.role, is.personality], ["", "", ""]);
        await t.write("!say It's me.");
        await page.waitForSelector('.msg-text >> text="It\'s me."');
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a name that nobody can have is said where it's typed, and another one will do", async () => {
    const t = await start(), { page } = t;
    try {
        const makes = '.sheet .btn.main:has-text("Create")', wrong = (what: string) => page.waitForSelector(`.sheet .wrong:has-text("${what}")`);
        await t.call("hatch", { name: "Boo" });
        await t.call("open", { name: "Garden", members: [] });
        await page.click('[aria-label="New assistant"]');
        await page.click(".sheet >> text=Something else");
        await page.fill('.sheet [aria-label="Its role"]', "Works on Agorable");
        for (const [name, why] of [["Agorable", "“Agorable” is the app's own name"], ["boo", "There's Boo already"]] as const) {
            await page.fill('.sheet [aria-label="Name"]', name);
            await page.waitForSelector(".sheet .wrong", { state: "hidden" });
            await page.click(makes);
            await wrong(why);
            if (process.env.AG_SHOT) await page.screenshot({ path: `${process.env.AG_SHOT}/${name}.png` });
        }
        await page.fill('.sheet [aria-label="Name"]', "Clover");
        await page.click(makes);
        await page.waitForSelector(".sheet", { state: "detached" });
        await page.waitForSelector('.row[data-id="clover"]');

        await page.click('[data-sec="channels"] [aria-label="New room"]');
        await page.fill('.sheet [aria-label="Name"]', "garden");
        await page.click(makes);
        await wrong("There's a room called “garden” already");
        if (process.env.AG_SHOT) await page.screenshot({ path: `${process.env.AG_SHOT}/room.png` });
        await page.fill('.sheet [aria-label="Name"]', "Kitchen");
        await page.click(makes);
        await page.waitForSelector(".sheet", { state: "detached" });
        await page.waitForSelector('.row[data-id="room:kitchen"]');
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
