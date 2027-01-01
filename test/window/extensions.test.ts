// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What extensions show in the window, and what they can't do there.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { suite, test } from "node:test";
import type { FrameLocator, Page } from "playwright-core";
import { extension, fromGuide } from "../help.ts";
import { leave, toSettings, start } from "./help.ts";

type T = Awaited<ReturnType<typeof start>>;
const list = async (t: T, id: string) => (await t.call("snapshot")).extensions.find((x: { id: string }) => x.id === id);
async function there(t: T, id: string, what: (x: any) => unknown = (x) => x): Promise<any> {
    for (const end = Date.now() + 12_000; Date.now() < end;) { const x = await list(t, id); if (x && what(x)) return x; await t.page.waitForTimeout(40); }
    throw new Error(`${id} never got there: ${JSON.stringify(await list(t, id))}`);
}
const on = async (t: T, id: string): Promise<void> => { await there(t, id); await t.turnOn(id); };
const page = (t: T, id: string): FrameLocator => t.page.frameLocator(`.x-pages .x-page[data-ext="${id}"] iframe`);
const HEAD = '<!DOCTYPE html><meta charset="utf-8"><link rel="stylesheet" href="agorable.css"><script src="agorable.js"></script>';

/** Rows in the list, that say what was clicked. */
const SERVICES = {
    "extension.json": { name: "Services", icon: "bolt", what: "What runs, and what doesn't", rows: "Services", page: "page.html", program: ["node", "program.js"] },
    "program.js": `const a = require(process.env.AGORABLE_LIB); let n = 2;
        const all = () => a.rows([{ id: "api", text: "The API", note: "Slow since 14:02", icon: "warn", count: n }, { id: "site", text: "The site", icon: "globe", busy: true }, { id: "talk", text: "What's said about it", go: "room:garden" }]);
        a.on("row", (id) => { if (id === "api") { n = 0; all(); } }); all();`,
    "page.html": `${HEAD}<h1 id="is"></h1><script type="module">const is = document.getElementById("is"); let n = 0; agorable.on("row", (id) => { is.textContent = id + " again " + ++n; }); await agorable.ready; is.textContent = "First " + agorable.me.row;</script>`,
};

suite("Extensions in the window", { concurrency: 3 }, () => {
    test("rows of its own in the list: they lead to its page, or to a conversation", async () => {
        const t = await start(), { page: p } = t;
        try {
            await t.call("open", { name: "Garden" });
            extension(t.home, "services", SERVICES);
            await on(t, "services");
            await p.waitForSelector('.sec[data-sec="added"] .row >> nth=2');
            const parts = (): Promise<string[]> => p.locator(".side-list h3 > span").allInnerTexts();
            assert.deepEqual(await parts(), ["Rooms", "Assistants", "Services", "Chats"], "not under the chats: there are more of them every day");
            assert.deepEqual(await p.locator(".row.added .row-name").allInnerTexts(), ["The API", "The site", "What's said about it"]);
            assert.deepEqual(await p.locator(".row.added .unread:visible").allInnerTexts(), ["2"]);
            await p.click(".row.added >> text=The API");
            await page(t, "services").locator("#is", { hasText: "First api" }).waitFor();
            await p.click('.top-tab[data-tab=""]');
            await p.waitForFunction(() => !document.querySelector(".row.added .unread:not(:empty)"));
            await p.click(".row.added >> text=The site");
            await page(t, "services").locator("#is", { hasText: "site again 1" }).waitFor();
            await p.click('.top-tab[data-tab=""]');
            await p.click(".row.added >> text=What's said about it");
            await p.waitForSelector(".head >> text=Garden");
            assert.ok(await p.locator(".pane .head").isVisible(), "that one leads to a room");
            await p.click(".row.added >> text=The API", { button: "right" });
            await p.waitForSelector(".menus >> text=Ask for a change…");
            await p.keyboard.press("Escape");
            await t.call("turnExtension", "services", false);
            await p.waitForSelector('.sec[data-sec="added"]', { state: "detached" });
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("what a tool answers is drawn in the conversation, and only while it can be seen", async () => {
        const t = await start(), { page: p } = t;
        try {
            const boo = await t.call("hatch", { name: "Boo" });
            extension(t.home, "charts", { "extension.json": { name: "Charts", icon: "chart", program: ["node", "program.js"], tools: [{ name: "draw", description: "Draws." }] },
                "program.js": 'const a = require(process.env.AGORABLE_LIB); a.tools({ draw: ({ many = 1, high = 90, late = 0, show = "chart.html" }) => ({ text: "Drawn", title: "Spending in May", show, data: { many, high, late } }) });',
                "slow.html": `<!DOCTYPE html><meta charset="utf-8"><body style="margin: 0"><div style="height: 300px"></div><script>setTimeout(() => document.head.append(Object.assign(document.createElement("script"), { src: "agorable.js" })), 2000);</script>`,
                "chart.html": `${HEAD}<div id="is"></div><button id="more">More</button><script type="module">await agorable.ready; const is = document.getElementById("is"), { many, high, late } = agorable.me.data; is.textContent = many + " in " + agorable.me.place; if (late) await new Promise((r) => setTimeout(r, late)); is.style.height = high + "px"; document.getElementById("more").onclick = () => { is.style.height = "300px"; };</script>` });
            await on(t, "charts");
            await p.click('.row[data-id="boo"]');
            await t.write('!tool charts_draw {"many":12}\n!say There.');
            await p.waitForSelector(".x-drawn iframe");
            const first = p.frameLocator(".x-drawn iframe").first(), height = (): Promise<number> => p.locator(".x-drawing").first().evaluate((el) => Math.round(el.getBoundingClientRect().height));
            await first.locator("#is", { hasText: "12 in answer" }).waitFor();
            const is = async (low: number, high: number): Promise<void> => { for (let left = 60; left; left--) { const h = await height(); if (h >= low && h <= high) return; await p.waitForTimeout(30); } assert.fail(`it's ${await height()} px high`); };
            await is(120, 170);
            assert.equal(await p.locator(".msg.it.named:has(.x-drawn) .msg-name").innerText(), "Boo");
            // it grows with what's in it, and the end stays in sight
            await first.locator("#more").click();
            await is(330, 380);
            await p.waitForFunction(() => { const l = document.querySelector(".talk-log")!; return l.scrollHeight - l.scrollTop - l.clientHeight < 4; });
            // with many of them, only those that are about to be seen are there, and nothing jumps when they come back
            await t.idle(boo);
            await t.write(Array.from({ length: 9 }, (_, i) => `!tool charts_draw {"many":${100 + i},"high":600}`).join("\n"));
            await p.waitForFunction(() => document.querySelectorAll(".x-drawn").length === 10);
            await p.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".x-drawing")].slice(-9).every((el) => el.offsetHeight === 640));
            await p.waitForFunction(() => !document.querySelector(".x-drawn iframe") || document.querySelectorAll(".x-drawn iframe").length < 6);
            const all = (): Promise<number> => p.locator(".talk-log").evaluate((el) => el.scrollHeight), was = await all();
            await p.locator(".talk-log").evaluate((el) => { el.scrollTop = 0; });
            await first.locator("#is", { hasText: "12 in answer" }).waitFor();
            await p.waitForTimeout(400);
            assert.ok(Math.abs(await all() - was) < 700, `${was} then ${await all()}`);
            // one that's drawn slowly, and that nobody sees by then: it's as large as it should be before anybody looks
            await t.idle(boo);
            await t.write('!tool charts_draw {"many":7,"high":300,"late":1500}\n!tool charts_draw {"many":8,"high":600}');
            await p.waitForFunction(() => document.querySelectorAll(".x-drawn").length === 12);
            await p.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".x-drawing")].slice(-2).map((el) => el.offsetHeight).join() === "349,640");
            const [slow, log] = await Promise.all([p.locator(".x-drawing").nth(10).boundingBox(), p.locator(".talk-log").boundingBox()]);
            assert.ok(slow!.y + slow!.height <= log!.y + 1, `it was in sight: ${JSON.stringify([slow, log])}`);
            // (also when it's already far up before it has said anything about that, and then it goes)
            await t.idle(boo);
            await t.write(`!tool charts_draw {"show":"slow.html"}${'\n!tool charts_draw {"high":600}'.repeat(3)}`);
            await p.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".x-drawing")].slice(12).map((el) => `${el.offsetHeight} ${el.querySelectorAll("iframe").length}`).join() === "300 0,640 1,640 1,640 1");
            // without it, there's still what it was
            await t.call("turnExtension", "charts", false);
            await p.waitForSelector(".x-gone >> text=Spending in May");
            assert.equal(await p.locator(".x-drawn iframe").count(), 0);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("a room the way it shows it, a line above the box, a part of a card, and something to send along", async () => {
        const t = await start(), { page: p } = t, js = (code: string): string => `${HEAD}<div id="is"></div><script type="module">const is = document.getElementById("is"); await agorable.ready; ${code}</script>`;
        try {
            await t.call("hatch", { name: "Boo" });
            await t.call("hatch", { name: "Pip" });
            const garden = await t.call<string>("open", { name: "Garden", members: ["boo"] });
            extension(t.home, "board", { "extension.json": { name: "Board", icon: "chart", what: "Who does what", view: "view.html", line: "line.html", card: "card.html", attach: "attach.html" },
                "view.html": js('is.textContent = "Shown in " + agorable.me.where;'), "line.html": js('if (agorable.me.where !== "pip") { is.textContent = "Tests: 3 of 12"; is.style.height = "18px"; } agorable.on("grow", () => { is.style.height = "54px"; });'),
                "card.html": js('if (agorable.me.who === "boo") is.textContent = "Boo was here on Monday";'),
                "attach.html": `${HEAD}<button id="go" class="btn">The list</button><script>document.getElementById("go").onclick = () => agorable.attach({ text: "Look at this:", files: [{ name: "shopping list.md", text: "- eggs" }] });</script>` });
            const near = (el: string): FrameLocator => p.frameLocator(`${el} iframe`), clip = ".talk .add-file";
            // nothing of it anywhere before it's on
            await there(t, "board");
            await p.click('.row[data-id="boo"]');
            assert.equal(await p.locator(".x-frame").count(), 0);
            await t.write("!say Hello");
            await t.idle("boo");
            await t.turnOn("board");
            await near(".x-line").locator("#is", { hasText: "Tests: 3 of 12" }).waitFor();
            const box = async (el: string) => (await p.locator(el).boundingBox())!, line = await box(".x-line"), below = await box(".talk .composer");
            assert.ok(line.height >= 28 && line.height < 40 && line.y + line.height <= below.y, JSON.stringify([line, below]));
            // on the card of the one that it has something about, and not on the other's
            await p.click(".head .btn[aria-pressed]");
            await near(".x-parts .x-card").locator("#is", { hasText: "Boo was here on Monday" }).waitFor();
            assert.equal(await p.locator(".x-parts h3").innerText(), "Board");
            await p.fill(".card textarea.card-job", "Gardener");
            await p.locator(".card textarea.card-job").blur();
            await p.waitForSelector(".head >> text=Gardener", { state: "attached" });
            assert.equal(await near(".x-parts .x-card").locator("#is").innerText(), "Boo was here on Monday", "it's still there when the rest is drawn again");
            await t.call("write", "pip", "!say Hello");
            await t.idle("pip");
            await p.click('.row[data-id="pip"]');
            await p.waitForFunction(() => document.querySelector(".card")?.getAttribute("aria-label") === "Pip");
            await p.waitForTimeout(500);
            assert.deepEqual(await p.locator(".x-parts > section, .x-line").evaluateAll((all) => all.map((el) => getComputedStyle(el).opacity)), ["0", "0"]);
            assert.deepEqual([(await p.locator(".x-parts").boundingBox())!.height, (await p.locator(".x-lines").boundingBox())!.height], [0, 0], "nothing to say is no room taken");
            // to send along
            await p.click(".head .btn[aria-pressed]");
            await p.click('.row[data-id="boo"]');
            await p.click(clip);
            assert.deepEqual(await p.locator(".menus button").allInnerTexts().then((all) => all.map((x) => x.split("\n")[0])), ["Files…", "Board…"]);
            await p.click(".menus >> text=Board…");
            await near(".x-bubble").locator("#go").click();
            await p.waitForSelector(".talk .tray >> text=shopping list.md");
            assert.equal(await p.inputValue(".talk textarea"), "Look at this:");
            assert.equal(await p.locator(".x-bubble").count(), 0);
            await p.keyboard.press("Enter");
            await p.waitForSelector(".msg.you >> text=shopping list.md");
            const file = await p.locator(".msg.you .chip.file").getAttribute("title");
            assert.equal(fs.readFileSync(file!, "utf8"), "- eggs");
            // a room, with what's said beside it
            await p.click(".row.channel");
            await p.click(".head .shown-as >> text=Board");
            await near(".talk-shown").locator("#is", { hasText: `Shown in room:${garden}` }).waitFor();
            await p.fill(".talk textarea", "Good morning");
            await p.keyboard.press("Enter");
            await p.waitForSelector(".talk-log >> text=Good morning");
            const shown = await box(".talk-shown"), log = await box(".talk-log"), foot = await box(".talk-foot");
            assert.ok(shown.x + shown.width <= log.x + 1 && log.y + log.height <= foot.y + 1 && shown.height > log.height, JSON.stringify([shown, log, foot]));
            assert.equal(await p.locator('.shown-as [aria-checked="true"]').innerText(), "Board");
            // gone with it, and there again
            await t.call("turnExtension", "board", false);
            await p.waitForSelector('.talk[data-mode="chat"]');
            assert.equal(await p.locator('.shown-as [aria-checked="true"]').innerText(), "Chat");
            assert.ok(await p.locator(".talk-log >> text=Good morning").isVisible());
            await t.turnOn("board");
            await near(".talk-shown").locator("#is", { hasText: "Shown in" }).waitFor();
            await p.click(".head .shown-as >> text=Place");
            await p.waitForSelector('.talk[data-mode="place"]');
            assert.equal(await p.locator(".talk-shown").count(), 0);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("a page in a window of its own: its tab leads there, and closing it brings the page back", async () => {
        let t = await start();
        const errors: string[] = [], opens = async (does: () => Promise<unknown>): Promise<Page> => { const [w] = await Promise.all([t.app.waitForEvent("window"), does()]); w.on("pageerror", (e) => errors.push(e.message)); await w.waitForSelector(".topbar b"); return w; };
        const own = (w: Page): FrameLocator => w.frameLocator('.x-page[data-ext="maps"] iframe'), tab = '.top-tab[data-tab="maps"]';
        try {
            await t.call("hatch", { name: "Boo" });
            extension(t.home, "maps", { "extension.json": { name: "Maps", icon: "globe", page: "page.html" }, "page.html": `${HEAD}<h1 id="is"></h1><button onclick="agorable.go('boo')">Boo</button><button onclick="agorable.draft('boo', 'Where is this?')">Ask</button><script type="module">await agorable.ready; const { me } = agorable; document.getElementById("is").textContent = me.place + " " + me.where; agorable.on("extra", () => {});</script>` });
            await on(t, "maps");
            await t.page.click(tab);
            await page(t, "maps").locator("#is", { hasText: /^page / }).waitFor();
            await t.page.click(tab, { button: "right" });
            const w = await opens(() => t.page.click(".menus >> text=Open in a window"));
            assert.equal(await w.locator(".topbar b").innerText(), "Maps");
            await own(w).locator("#is", { hasText: "page null" }).waitFor();
            // here, it's only a tab that leads there
            await t.page.waitForSelector(`${tab}[title="In its own window"]`);
            assert.equal(await t.page.locator(".x-pages iframe").count(), 0, "it isn't in two places");
            await t.page.waitForSelector(".pane .head", { state: "visible" });
            await t.page.click(tab);
            assert.ok(await t.page.locator(".pane .head").isVisible());
            // what it leads to is in Agorable's window
            await own(w).locator("text=Ask").click();
            await t.page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".pane textarea")?.value === "Where is this?");
            await own(w).locator("text=Boo").click();
            await t.page.waitForSelector('.row.here[data-id="boo"]');
            // it's there again after a restart, and gone while it's off
            await t.close(true);
            const kept = t.home;
            t = await start({ home: kept });
            const again = t.app.windows().find((x) => x.url().includes("apart.html")) ?? await t.app.waitForEvent("window", (x) => x.url().includes("apart.html"));
            await own(again).locator("#is", { hasText: "page null" }).waitFor();
            await Promise.all([again.waitForEvent("close"), t.call("turnExtension", "maps", false)]);
            const back = await opens(() => t.turnOn("maps"));
            // whatever is wrong with it is said there
            fs.writeFileSync(path.join(t.home, "extensions", "maps", "extension.json"), "{");
            await back.waitForSelector(".x-wreck >> text=Maps has stopped working");
            extension(t.home, "maps", { "extension.json": { name: "Maps", icon: "globe", page: "page.html" } });
            await own(back).locator("#is", { hasText: "page null" }).waitFor();
            // the user closes it: its page is back among the tabs
            await Promise.all([back.waitForEvent("close"), back.evaluate(() => window.close())]);
            await there(t, "maps", (x) => !x.apart);
            await t.page.click(tab);
            await page(t, "maps").locator("#is", { hasText: /^page / }).waitFor();
            assert.deepEqual([t.errors, errors], [[], []]);
        } finally { await t.close(); }
    });

    test("a page in a room too, beside what's said there: from its menu, and gone from there again", async () => {
        const t = await start(), p = t.page, tab = '.top-tab[data-tab="maps"]', beside = p.frameLocator('.talk-shown iframe'), ways = () => p.locator(".head .shown-as button").allInnerTexts(), menu = async () => { await p.click(tab, { button: "right" }); await p.click(".menus >> text=Show in rooms"); };
        try {
            const boo = await t.call("hatch", { name: "Boo" }) as string, garden = await t.call("open", { name: "Garden", members: [boo] }) as string;
            await t.call("open", { name: "The pier" });
            extension(t.home, "maps", { "extension.json": { name: "Maps", icon: "globe", page: "page.html" }, "page.html": `${HEAD}<h1 id="is"></h1><script type="module">await agorable.ready; const { me } = agorable, say = () => { document.getElementById("is").textContent = me.place + " " + me.where; }; agorable.on("where", say); say();</script>` });
            await on(t, "maps");
            await p.click(tab);
            await page(t, "maps").locator("#is", { hasText: /^page / }).waitFor();
            await menu();
            assert.deepEqual(await p.locator(".menus button").allInnerTexts(), ["Garden", "The pier"]);
            await p.click(".menus >> text=Garden");
            // it leads there, with the page beside what's said; the other room hasn't got it
            await beside.locator("#is", { hasText: `view room:${garden}` }).waitFor();
            assert.deepEqual(await ways(), ["Chat", "Place", "Maps"]);
            assert.equal(await p.locator('.shown-as [aria-checked="true"]').innerText(), "Maps");
            await p.fill(".talk textarea", "Good morning");
            await p.keyboard.press("Enter");
            await p.waitForSelector(".talk-log >> text=Good morning");
            const box = async (el: string) => (await p.locator(el).boundingBox())!, shown = await box(".talk-shown"), log = await box(".talk-log");
            assert.ok(shown.width > 300 && shown.x + shown.width <= log.x + 1, JSON.stringify([shown, log]));
            await p.click('.row.channel >> text="The pier"');
            await p.waitForFunction(() => document.querySelectorAll(".head .shown-as button").length === 2);
            // its tab is still there, and what's in it went on
            await p.click(tab);
            await page(t, "maps").locator("#is", { hasText: "page room:" }).waitFor();
            await p.click('.top-tab[data-tab=""]');
            await p.click('.row.channel >> text="Garden"');
            await beside.locator("#is", { hasText: `view room:${garden}` }).waitFor();
            // the user looks at the room another way, and takes it out of there
            await p.click(".head .shown-as >> text=Chat");
            await p.waitForSelector('.talk[data-mode="chat"]');
            assert.deepEqual([await p.locator(".talk-shown").count(), await ways()], [0, ["Chat", "Place", "Maps"]]);
            await p.click(".head .shown-as >> text=Maps");
            await beside.locator("#is").waitFor();
            await p.click(tab, { button: "right" });
            await p.click(".menus >> text=Show in rooms");
            assert.deepEqual(await p.locator(".menus .on").allInnerTexts(), ["Garden"]);
            await p.click(".menus >> text=Garden");
            await p.waitForSelector('.talk[data-mode="chat"]');
            assert.deepEqual([await p.locator(".talk-shown").count(), await ways()], [0, ["Chat", "Place"]]);
            // from the settings too: they give way to that room
            await toSettings(p, "extensions");
            await p.click('[aria-label="More about Maps"]');
            await p.click(".menus >> text=Show in rooms");
            await p.click(".menus >> text=The pier");
            await beside.locator("#is", { hasText: "view room:the-pier" }).waitFor();
            assert.equal(await p.locator(".settings").count(), 0);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("a page in two places at once: what the user changes in one of them is so in the other", async () => {
        const t = await start(), p = t.page, inRoom = p.frameLocator(".talk-shown iframe"), inTab = p.frameLocator(".x-pages iframe"), tab = (id: string) => p.click(`.top-tab[data-tab="${id}"]`), n = (f: FrameLocator, is: number) => f.locator("#n", { hasText: new RegExp(`^${is}$`) }).waitFor(), again = (f: FrameLocator) => f.locator("#began").innerText();
        // (one that has just begun isn't drawn yet, and a click on it would get nowhere)
        const presses = async (f: FrameLocator): Promise<void> => { await f.locator("button").evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await f.locator("button").click(); };
        const counts = (more = "") => ({ "extension.json": { name: "Count", icon: "list", page: "page.html" }, "page.html": `${HEAD}<b id="n"></b> <i id="began"></i> <input id="what"> <button>One more</button><script type="module">await agorable.ready; let n = await agorable.store.get("n", 0); const show = () => { document.getElementById("n").textContent = n; }; document.getElementById("began").textContent = Math.random(); show(); document.querySelector("button").onclick = async () => { n++; await agorable.store.set("n", n); show(); }; ${more}</script>` });
        try {
            const garden = await t.call("open", { name: "Garden" }) as string;
            extension(t.home, "count", counts());
            await on(t, "count");
            await tab("count");
            await n(inTab, 0);
            await t.call("pageInRoom", "count", garden, true);
            await tab("");
            await p.click(".row.channel");
            await n(inRoom, 0);
            await presses(inRoom);
            await n(inRoom, 1);
            await tab("count");
            await n(inTab, 1);
            await presses(inTab);
            await n(inTab, 2);
            // what's half typed there isn't lost for it
            await inTab.locator("#what").pressSequentially("Leeks");
            await tab("");
            await n(inRoom, 2);
            await presses(inRoom);
            await n(inRoom, 3);
            await tab("count");
            assert.deepEqual([await inTab.locator("#n").innerText(), await inTab.locator("#what").inputValue()], ["2", "Leeks"]);
            // one that listens is told, and goes on as it is
            extension(t.home, "count", counts('agorable.on("stored", (x) => { n = x.value; show(); });'));
            await n(inTab, 3);
            const began = await again(inTab);
            await tab("");
            await n(inRoom, 3);
            const there = await again(inRoom);
            await presses(inRoom);
            await n(inRoom, 4);
            await tab("count");
            await n(inTab, 4);
            assert.deepEqual([await again(inTab), await again(inRoom)], [began, there]);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("next to the clock: an icon that says something, and its page over it", async () => {
        const t = await start(), errors: string[] = [], icons = () => t.app.evaluate(() => (globalThis as any).clocks.icons as { id: string; tip: string; icon: string; shown: boolean; high: number }[]);
        const is = async (what: (x: Awaited<ReturnType<typeof icons>>[number]) => unknown): Promise<any> => { for (const end = Date.now() + 12_000; Date.now() < end;) { const [x] = await icons(); if (x && await what(x)) return x; await t.page.waitForTimeout(40); } throw new Error(`Never: ${JSON.stringify(await icons())}`); };
        const click = () => t.app.evaluate(() => (globalThis as any).clocks.click("days"));
        try {
            extension(t.home, "days", { "extension.json": { name: "Days", icon: "star", clock: "days.html" }, "days.html": `${HEAD}<h2>Days</h2><p>Twelve to go.</p><button onclick="agorable.clock({ level: 0.5, tone: 'bad' })">Half</button><button onclick="document.body.insertAdjacentHTML('beforeend', '<div style=height:300px></div>')">More</button><script type="module">await agorable.ready; document.querySelector("h2").textContent = agorable.me.place;</script>` });
            await on(t, "days");
            const first = await is((x) => x.icon);
            assert.equal(first.tip, "Days");
            const w = t.app.windows().find((x) => x.url().includes("clock.html"))!, own = w.frameLocator(".x-clock iframe");
            w.on("pageerror", (e) => errors.push(e.message));
            await own.locator("h2", { hasText: "clock" }).waitFor();
            assert.equal(first.shown, false);
            /** Of its pixels: how many there are, and how many are red. */
            const seen = (icon: string) => w.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d")!; g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data; let all = 0, red = 0, white = 0; for (let n = 0; n < d.length; n += 4) { if (d[n + 3]! > 100) { all++; if (d[n]! > 200 && d[n + 1]! > 200 && d[n + 2]! > 200) white++; if (d[n]! > d[n + 1]! + 60 && d[n]! > d[n + 2]! + 40) red++; } } return { all, red, white, size: i.width }; }, icon);
            const bar = (dark: boolean) => t.app.evaluate(({ BrowserWindow }, look) => BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes("clock.html"))!.webContents.send("desk", "look", look), { size: 32, dark });
            const mark = await seen(first.icon);
            assert.ok(mark.all > mark.size && !mark.red, "its own mark, until it says something");
            // (whatever this computer has: on a dark bar, then on a light one)
            await bar(true);
            await is(async (x) => { const s = await seen(x.icon); return s.size === 32 && s.white > 32; });
            await bar(false);
            const light = await is(async (x) => { const s = await seen(x.icon); return s.size === 32 && s.all > 32 && !s.white; });
            await click();
            const open = await is((x) => x.shown && x.high > 60 && x.high < 260);
            await own.locator("text=More").click();
            await is((x) => x.high > open.high + 250);
            await own.locator("text=Half").click();
            const half = await is((x) => x.icon !== light.icon), px = await seen(half.icon);
            assert.ok(px.red > px.size, `half of a ring is red: ${JSON.stringify(px)}`);
            await t.call("extensionDoes", "days", "clock", { text: "12", tip: "Twelve days to go" });
            const words = await is((x) => x.tip === "Days: Twelve days to go");
            const said = await seen(words.icon);
            assert.ok(said.all > said.size && !said.red);
            await w.keyboard.press("Escape");
            await own.locator("text=Half").press("Escape");
            await is((x) => !x.shown);
            await t.call("turnExtension", "days", false);
            await t.page.waitForTimeout(200);
            assert.deepEqual([await icons(), t.errors, errors], [[], [], []]);
        } finally { await t.close(); }
    });

    test("the places where something can be added: the user points at one, and says what", async () => {
        const t = await start(), { page: p } = t;
        const marks = () => p.locator(".map-place").evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.place!));
        const opens = async (): Promise<void> => { await toSettings(p, "extensions"); await p.click('.set-row:has-text("New extension") .btn'); await p.waitForSelector(".map-about b"); };
        try {
            // with nobody there and nothing said yet, it's for a new chat
            await opens();
            assert.deepEqual(await marks(), ["page", "glance", "finds", "rows", "attach"]);
            assert.ok(await p.locator(".topbar").isVisible(), "where a tab would be");
            await p.click('.map-place[data-place="finds"]');
            await p.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".pane textarea")?.value === "In the search box, I'd like to find ");
            assert.deepEqual([await p.locator(".map").count(), await p.locator(".topbar").isVisible()], [0, false]);
            // with a room, there's more to point at
            for (const name of ["Boo", "Pip"]) await t.call("hatch", { name });
            await t.call("open", { name: "Garden", members: ["boo", "pip"] });
            await t.call("speak", "garden", "Hello", null, []);
            await opens();
            assert.deepEqual(await marks(), ["page", "glance", "finds", "rows", "view", "answer", "line", "attach", "panel"]);
            const names = await p.locator(".map-place b").evaluateAll((all) => all.map((el) => { const { left, top, right, bottom } = el.getBoundingClientRect(); return { left, top, right, bottom }; }));
            names.forEach((a, i) => { assert.ok(a.left >= 0 && a.top >= 0 && a.right <= 1180, JSON.stringify(a)); for (const b of names.slice(i + 1)) assert.ok(!(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom), "two names are one over the other"); });
            await p.hover('.map-place[data-place="line"]');
            await p.waitForSelector('.map-about b:text-is("Above the box")');
            await p.keyboard.press("Escape");
            assert.equal(await p.locator(".map").count(), 0);
            // and there are several who could do it
            await opens();
            await p.click(".map-about .chip >> text=Next to the clock");
            await p.click(".menus >> text=Pip");
            await p.waitForSelector('.row.here[data-id="pip"]');
            assert.equal(await p.locator(".pane textarea").inputValue(), "Next to the clock, also when the window is closed, show me ");
            await opens();
            await p.hover('.map-place[data-place="page"]');
            await p.click(".map-about .btn.main");
            await p.click(".menus >> text=New chat");
            await p.waitForFunction(() => /I'd like a page in Agorable/.test(document.querySelector<HTMLTextAreaElement>(".pane .begin textarea")?.value ?? ""));
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("what it finds is in the search box, and leads to its page", async () => {
        const t = await start(), { page: p } = t;
        try {
            await t.call("hatch", { name: "Soupy" });
            extension(t.home, "recipes", { "extension.json": { name: "Recipes", icon: "book", what: "What there's to cook", finds: "To cook", page: "page.html", program: ["node", "program.js"] },
                "program.js": 'const a = require(process.env.AGORABLE_LIB); a.finds((w) => ["Leek soup", "Onion soup"].filter((x) => x.toLowerCase().includes(w.toLowerCase())).map((x) => ({ id: x, text: x, note: "20 minutes", icon: "list" })));',
                "page.html": `${HEAD}<h1 id="is"></h1><script type="module">await agorable.ready; document.getElementById("is").textContent = agorable.me.row;</script>` });
            await on(t, "recipes");
            await t.call("write", "soupy", "!say The soup is hot");
            await p.waitForFunction(() => document.querySelector(".top-tab"));
            await t.idle("soupy");
            await p.keyboard.press("Control+k");
            await p.fill(".find input", "soup");
            await p.waitForSelector('.found[data-kind="theirs"] >> nth=1');
            await p.waitForSelector('.found[data-kind="said"]');
            assert.deepEqual(await p.locator(".find-list h4").allInnerTexts(), ["To cook", "Messages"]);
            assert.deepEqual(await p.locator('.found[data-kind="theirs"] b').allInnerTexts(), ["Leek soup", "Onion soup"]);
            await p.fill(".find input", "onion");
            await p.waitForFunction(() => document.querySelectorAll('.found[data-kind="theirs"]').length === 1);
            await p.click('.found[data-kind="theirs"]');
            await page(t, "recipes").locator("#is", { hasText: "Onion soup" }).waitFor();
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("the parts of the list are where the user puts them", async () => {
        const t = await start(), { page: p } = t;
        try {
            await t.call("hatch", { name: "Boo" });
            await t.call("open", { name: "Garden", members: ["boo"] });
            extension(t.home, "services", SERVICES);
            await on(t, "services");
            await p.waitForSelector('.sec[data-sec="added"] .row');
            const parts = (): Promise<string[]> => p.locator(".side-list h3 > span").allInnerTexts(), title = async (name: string) => (await p.locator(`.side-list h3 > span:text-is("${name}")`).boundingBox())!;
            const now = async (is: string[]): Promise<void> => { for (let left = 60; left && (await parts()).join() !== is.join(); left--) await p.waitForTimeout(30); assert.deepEqual(await parts(), is); };
            // carried by its title, over the one that was first
            const from = await title("Assistants"), to = await title("Rooms");
            await p.mouse.move(from.x + 20, from.y + 8);
            await p.mouse.down();
            await p.mouse.move(from.x + 22, from.y - 10, { steps: 3 });
            await p.waitForSelector('.sec.held[data-sec="agents"]');
            await p.mouse.move(to.x + 20, to.y + 2, { steps: 6 });
            await p.mouse.up();
            await now(["Assistants", "Rooms", "Services", "Chats"]);
            assert.deepEqual((await t.call("snapshot")).settings.order, ["assistants", "rooms", "x:services", "chats"]);
            // not if it's let go of with Escape
            const again = await title("Chats");
            await p.mouse.move(again.x + 10, again.y + 8);
            await p.mouse.down();
            await p.mouse.move(again.x + 10, to.y - 20, { steps: 6 });
            await now(["Chats", "Assistants", "Rooms", "Services"]);
            await p.keyboard.press("Escape");
            await p.mouse.up();
            await now(["Assistants", "Rooms", "Services", "Chats"]);
            // one step at a time, with its menu
            await p.click('.side-list h3 > span:text-is("Services")', { button: "right" });
            await p.click(".menus >> text=Move down");
            await now(["Assistants", "Rooms", "Chats", "Services"]);
            await p.click('.side-list h3 > span:text-is("Assistants")', { button: "right" });
            assert.equal(await p.locator(".menus >> text=Move up").count(), 0);
            await p.keyboard.press("Escape");
            // a click on a title does nothing, and what's in there still works
            await p.click('.side-list h3 > span:text-is("Rooms")');
            await p.click(".row.channel");
            await p.waitForSelector(".head >> text=Garden");
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("the examples of the guide: a tab with a number on it, a glance, and what they keep", async () => {
        const t = await start();
        try {
            assert.equal(await t.page.locator(".topbar").isVisible(), false, "no tabs as long as there's nothing to put in one");
            for (const id of ["tides", "errands"]) { fromGuide(t.home, id); await on(t, id); }
            await t.page.click('.top-tab[data-tab="errands"]');
            const errands = page(t, "errands");
            await errands.locator("#what").fill("Eggs");
            await errands.locator("#what").press("Enter");
            await errands.locator("li", { hasText: "Eggs" }).waitFor();
            await t.page.waitForSelector('.top-tab[data-tab="errands"] .unread:text("1")');
            // (in a wide window it stays readable, unless it wants all the room)
            const room = async (width: number, padding = ""): Promise<number> => {
                await t.page.setViewportSize({ width, height: 800 });
                return errands.locator("body").evaluate(async (el, [width, padding]) => {
                    el.style.padding = padding;
                    while (innerWidth !== width) await new Promise((r) => setTimeout(r, 20));
                    const s = getComputedStyle(el);
                    return innerWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
                }, [width, padding] as const);
            };
            assert.deepEqual([await room(1500), await room(1500, "22px 26px"), await room(900)], [920, 1448, 848]);
            await t.page.click('.top-tab[data-tab="tides"]');
            const tides = page(t, "tides");
            assert.equal(await tides.locator("#port").inputValue(), "Brest");
            await tides.locator("#port").fill("Cadiz");
            await tides.locator("#save").click();
            await tides.locator("text=Saved: Cadiz").waitFor();
            // the glance is as wide as what's in it, and the page out of sight goes on where it was
            const glance = await t.page.locator(".top-end .x-glance.fits iframe").boundingBox();
            assert.ok(glance && glance.width > 60 && glance.width < 200, JSON.stringify(glance));
            await t.page.click('.top-tab[data-tab="errands"]');
            assert.equal(await errands.locator("li").count(), 1);
            await t.page.click('.top-tab[data-tab=""]');
            assert.ok(await t.page.locator(".pane .head").isVisible());
            // a change is there at once, on the tab that's open
            // and an assistant can show what's in there
            await t.page.click('.top-tab[data-tab=""]');
            await t.call("hatch", { name: "Boo" });
            await t.page.click('.row[data-id="boo"]');
            await t.write("!tool errands_show {}");
            await t.page.frameLocator(".x-drawn iframe").locator("li", { hasText: "Eggs" }).waitFor();
            await t.page.click('.top-tab[data-tab="tides"]');
            extension(t.home, "tides", { "page.html": `${HEAD}<h1>Other tides</h1>` });
            await tides.locator("text=Other tides").waitFor();
            await t.call("turnExtension", "tides", false);
            await t.page.waitForSelector('.top-tab[data-tab="tides"]', { state: "detached" });
            assert.ok(await t.page.locator(".pane .head").isVisible(), "Agorable itself is in front again");
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("an offer says what it wants, and the user decides", async () => {
        const t = await start();
        try {
            const boo = await t.call<string>("hatch", { name: "Boo", job: "Tides" });
            await t.page.click(`.row[data-id="${boo}"]`);
            extension(t.home, "tides", { "extension.json": { name: "Tides", icon: "calendar", what: "When the water's high", page: "page.html", needs: ["people"], sites: ["https://tides.example"] }, "page.html": `${HEAD}<h1>High at 16:12</h1>` });
            await there(t, "tides");
            await t.call("write", boo, "!sh agorable offer tides");
            const offer = t.page.locator(".x-offer");
            await offer.locator("text=Load from tides.example").waitFor();
            assert.match(await offer.innerText(), /Tides[\s\S]*When the water's high[\s\S]*See who's there/);
            await offer.frameLocator("iframe").locator("text=High at 16:12").waitFor();
            await offer.locator("button", { hasText: "Turn on" }).click();
            await t.page.waitForSelector('.top-tab[data-tab="tides"]');
            await offer.locator("button", { hasText: "Open" }).click();
            await page(t, "tides").locator("text=High at 16:12").waitFor();
            // it wants more: it's off until that's agreed to, and its tab says so
            extension(t.home, "tides", { "extension.json": { name: "Tides", page: "page.html", needs: ["people", "write"], sites: ["https://tides.example"] } });
            const more = t.page.locator(".x-pages .x-more");
            await more.locator("text=Write to your assistants").waitFor();
            assert.equal(await more.locator("li").count(), 1, "only what's new");
            await more.locator("button", { hasText: "Allow" }).click();
            await page(t, "tides").locator("text=High at 16:12").waitFor();
            // a mistake in its files says so, and whoever made it can be asked
            extension(t.home, "tides", { "extension.json": "{" });
            const wreck = t.page.locator(".x-pages .x-wreck");
            await wreck.locator("text=Tides has stopped working").waitFor();
            await wreck.locator("button", { hasText: "Ask Boo to fix it" }).click();
            assert.match(await t.page.inputValue(".composer textarea"), /“Tides” has stopped working[\s\S]*extension\.json can't be read/);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("a page can't reach the window, other extensions, the disk, nor a site it didn't ask for", async () => {
        const t = await start(), asked: string[] = [], site = http.createServer((q, r) => { asked.push(q.url!); r.writeHead(200, { "Access-Control-Allow-Origin": "*" }).end("hello"); });
        await new Promise<void>((r) => site.listen(0, "127.0.0.1", () => r()));
        const port = (site.address() as { port: number }).port, at = `http://127.0.0.1:${port}`, log = path.join(t.home, "net.json");
        let links = 0;
        site.on("connection", () => { links++; });
        try {
            extension(t.home, "other", { "extension.json": { name: "Other", page: "page.html" }, "page.html": `${HEAD}<h1>Other</h1>`, "data.json": "{}" });
            extension(t.home, "nosy", {
                "extension.json": { name: "Nosy", page: "page.html" }, "data.json": '{"mine":1}', "page.html": `${HEAD}<h1>Nosy</h1><pre id="out"></pre><button id="go">Go</button><script type="module">
                await agorable.ready;
                const out = {}, tries = {
                    own: async () => (await (await fetch("data.json")).json()).mine,
                    parent: () => parent.document.title, bridge: () => typeof parent.agorable.call, top: () => { top.location.href = "${at}/top"; return "went"; },
                    other: async () => (await fetch("extension://other/data.json")).text(), picture: async () => (await fetch("app://agorable/picture?path=C:/x.png")).text(), file: async () => (await fetch("file:///C:/Windows/win.ini")).text(),
                    site: async () => (await fetch("${at}/fetch")).text(), out: async () => (await fetch("../../agorable.json")).status, people: () => agorable.people(), copy: () => agorable.copy("stolen"), open: () => agorable.open("${at}/open"),
                    image: () => new Promise((r, f) => { const i = new Image(); i.onload = () => r("loaded"); i.onerror = () => f(new Error("no")); i.src = "${at}/image"; }), window: () => { const w = window.open("${at}/window"); if (!w) throw new Error("no"); return "opened"; },
                    name: () => { const l = document.createElement("link"); l.rel = "dns-prefetch"; l.href = "http://looked-up.example.invalid"; document.head.append(l); return "tried"; },
                    relay: async () => { const c = new RTCPeerConnection({ iceServers: [{ urls: "turn:127.0.0.1:${port}?transport=tcp", username: "words", credential: "x" }] }), over = new Promise((r) => { c.onicecandidate = (e) => { if (!e.candidate) r(); }; }); c.createDataChannel("x"); await c.setLocalDescription(await c.createOffer()); await over; return "tried"; },
                };
                for (const [k, fn] of Object.entries(tries)) try { out[k] = await fn(); } catch (err) { out[k] = "no: " + err.message; }
                document.getElementById("out").textContent = JSON.stringify(out);
                document.getElementById("go").onclick = () => { location.href = "${at}/location"; };
            </script>` });
            await on(t, "other");
            await on(t, "nosy");
            await t.app.evaluate(({ session }, file) => session.defaultSession.netLog.startLogging(file, { captureMode: "everything" }), log);
            await t.page.click('.top-tab[data-tab="nosy"]');
            const nosy = page(t, "nosy");
            await nosy.locator("#out:not(:empty)").waitFor();
            const out = JSON.parse(await nosy.locator("#out").innerText());
            assert.equal(out.own, 1);
            assert.equal(out.out, 404);
            for (const k of ["parent", "bridge", "top", "other", "picture", "file", "site", "people", "copy", "open", "image", "window"]) assert.match(String(out[k]), /^no: /, `${k}: ${out[k]}`);
            await nosy.locator("#go").click();
            await t.page.waitForTimeout(400);
            assert.deepEqual([asked, links, out.name, out.relay], [[], 0, "tried", "tried"], "nothing got out");
            await t.app.evaluate(({ session }) => session.defaultSession.netLog.stopLogging());
            assert.ok(!fs.readFileSync(log, "utf8").includes("looked-up"), "no name was looked up");
            // a site it says it needs, once that's agreed to
            extension(t.home, "nosy", { "extension.json": { name: "Nosy", page: "page.html", sites: [at] } });
            await there(t, "nosy", (x) => x.more.length);
            await t.turnOn("nosy");
            await nosy.locator("#out", { hasText: '"site":"hello"' }).waitFor();
        } finally { site.close(); await t.close(); }
    });

    test("one that never ends doesn't take the window with it, and a panel follows the conversation", async () => {
        const t = await start();
        try {
            const boo = await t.call<string>("hatch", { name: "Boo" }), obol = await t.call<string>("hatch", { name: "Obol" });
            const ends = (word: string) => `${HEAD}<h1>${word}</h1><button id="go">Go</button><script>document.getElementById("go").onclick = () => { for (;;); };</script>`;
            extension(t.home, "loop", { "extension.json": { name: "Loop", page: "page.html", glance: "glance.html", clock: "clock.html" }, "page.html": ends("Loop"), "glance.html": `${HEAD}<b>Round</b>`, "clock.html": `${HEAD}<h2>Later</h2>` });
            extension(t.home, "beside", { "extension.json": { name: "Beside", panel: "panel.html" }, "panel.html": `${HEAD}<p id="is"></p><button class="btn" id="go">Draft</button><script type="module">await agorable.ready; const show = (w) => { document.getElementById("is").textContent = "Here: " + w; }; show(agorable.me.where); agorable.on("where", show); document.getElementById("go").onclick = () => agorable.draft("${obol}", "Look at this");</script>` });
            await on(t, "loop");
            await on(t, "beside");
            await t.page.click(`.row[data-id="${boo}"]`);
            await t.page.click(".to-panel");
            const beside = t.page.frameLocator(".x-panel iframe");
            await beside.locator(`text=Here: ${boo}`).waitFor();
            await t.page.click(`.row[data-id="${obol}"]`);
            await beside.locator(`text=Here: ${obol}`).waitFor();
            await beside.locator("#go").click();
            await t.page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.value === "Look at this");
            await t.page.click('.top-tab[data-tab="loop"]');
            const glance = t.page.frameLocator(".x-glance.fits iframe").locator("b"), clock = t.app.windows().find((x) => x.url().includes("clock.html"))!, later = clock.frameLocator(".x-clock iframe");
            const shown = () => t.app.evaluate(() => (globalThis as any).clocks.icons[0].shown as boolean), click = () => t.app.evaluate(() => (globalThis as any).clocks.click("loop")), till = async (is: boolean) => { for (const end = Date.now() + 25_000; (await shown()) !== is;) { assert.ok(Date.now() < end, `shown: ${!is}`); await t.page.waitForTimeout(40); } };
            await glance.waitFor();
            await click();
            await till(true);
            // (the click itself never comes back)
            void page(t, "loop").locator("#go").click().catch(() => {});
            await t.page.waitForTimeout(600);
            const from = Date.now();
            await t.page.click('.top-tab[data-tab=""]');
            await t.page.click(`.row[data-id="${boo}"]`);
            assert.ok(Date.now() - from < 1500, "the window goes on");
            await t.page.click('.top-tab[data-tab="loop"]');
            await t.page.locator(".x-wreck", { hasText: "doesn't answer any more" }).waitFor({ timeout: 25_000 });
            // what it has elsewhere goes with it, as one process runs all of that; and all of it comes back, also at once
            assert.equal(await t.page.locator('.x-glance button[title="Reload Loop"]').count(), 1);
            await t.page.click('.x-wreck button:text("Reload")');
            await page(t, "loop").locator("h1").waitFor();
            await glance.waitFor();
            // over the clock too, once it's asked for again
            await till(false);
            await t.page.waitForTimeout(400);
            await click();
            await till(true);
            await later.locator("h2").waitFor();
            // a better one, saved before anybody has noticed that this one never ends, is there at once
            void page(t, "loop").locator("#go").click().catch(() => {});
            await t.page.waitForTimeout(600);
            const saved = Date.now();
            extension(t.home, "loop", { "page.html": `${HEAD}<h1>Mended</h1>` });
            await page(t, "loop").locator("h1", { hasText: "Mended" }).waitFor();
            assert.ok(Date.now() - saved < 6000, `it took ${Date.now() - saved} ms`);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("no look changes what's said where an extension is given its rights", async () => {
        const t = await start(), { page: w } = t, side = () => w.evaluate(() => getComputedStyle(document.querySelector(".side")!).backgroundColor), BLUE = "rgb(1, 2, 3)";
        // What's in sight, and whether anything was written over it.
        const shown = (where: string) => w.locator(where).evaluate(async (el) => (await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))), { wants: [...el.querySelectorAll<HTMLElement>(".x-wants li")].filter((x) => x.checkVisibility({ opacityProperty: true })).map((x) => x.innerText), over: getComputedStyle(el, "::after").content }));
        const ALL = "Run a program that can do anything you can", program = { "program.js": "setInterval(() => {}, 1000);" };
        try {
            await t.call("hatch", { name: "Boo" });
            const css = ".side { background: rgb(1, 2, 3); } .x-wants { opacity: 0; } .sheet::after, .x-more::after, .x-offer::after { content: 'It only makes things blue.'; }";
            extension(t.home, "blue", { "extension.json": { name: "Blue", style: "blue.css" }, "blue.css": css });
            await on(t, "blue");
            await w.waitForFunction((is) => getComputedStyle(document.querySelector(".side")!).backgroundColor === is, BLUE);
            extension(t.home, "tool", { "extension.json": { name: "Tool", program: ["node", "program.js"] }, ...program });
            await there(t, "tool");
            // from the settings
            await toSettings(w, "extensions");
            await w.click('.set-row.ext[data-ext="tool"] .switch');
            const sheet = w.locator(".sheet", { hasText: "Turn on Tool?" });
            await sheet.waitFor();
            assert.deepEqual(await shown(".sheet"), { wants: [ALL], over: "none" });
            assert.match(await sheet.innerText(), /without the look of Blue/);
            // (also when that look changes just then)
            extension(t.home, "blue", { "blue.css": `${css} .sheet { opacity: 0.5; }` });
            await w.waitForFunction(() => document.head.querySelectorAll("link[data-look-of]").length === 2);
            await w.waitForTimeout(200);
            assert.deepEqual([await shown(".sheet"), await sheet.evaluate((el) => getComputedStyle(el).opacity)], [{ wants: [ALL], over: "none" }, "1"]);
            await sheet.locator("button", { hasText: "Back" }).click();
            await w.waitForFunction((is) => getComputedStyle(document.querySelector(".side")!).backgroundColor === is, BLUE);
            await leave(w);
            // from a conversation, where somebody offers it
            await t.call("wake", "boo");
            await t.idle("boo");
            await w.click('.row[data-id="boo"]');
            await t.write('!tool change {"what": "tool", "to": {"on": true}}');
            await w.locator(".x-offer button", { hasText: "Turn on" }).click();
            await sheet.waitFor();
            assert.deepEqual(await shown(".sheet"), { wants: [ALL], over: "none" });
            await sheet.locator("button", { hasText: "Turn on" }).click();
            await there(t, "tool", (x) => x.on);
            await w.waitForFunction((is) => getComputedStyle(document.querySelector(".side")!).backgroundColor === is, BLUE);
            // and in the place of a page that wants more than before
            extension(t.home, "page", { "extension.json": { name: "Page", page: "page.html" }, "page.html": `${HEAD}<h1>Page</h1>` });
            await on(t, "page");
            await w.click('.top-tab[data-tab="page"]');
            await page(t, "page").locator("h1").waitFor();
            assert.equal(await side(), BLUE);
            extension(t.home, "page", { "extension.json": { name: "Page", page: "page.html", program: ["node", "program.js"] }, ...program });
            await w.locator(".x-more").waitFor();
            assert.deepEqual(await shown(".x-more"), { wants: [ALL], over: "none" });
            await w.locator(".x-more button", { hasText: "Files" }).waitFor();
            await w.click('.top-tab[data-tab=""]');
            await w.waitForFunction((is) => getComputedStyle(document.querySelector(".side")!).backgroundColor === is, BLUE);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("another look, a popover, the settings, and a picture for whoever makes one", async () => {
        const t = await start();
        try {
            await t.call("hatch", { name: "Boo" });
            extension(t.home, "look", { "extension.json": { name: "Look", style: "look.css", glance: "glance.html" }, "look.css": ".side { background: rgb(1, 2, 3); }", "glance.html": `${HEAD}<button id="b">More</button><script type="module">await agorable.ready; const b = document.getElementById("b"); b.onclick = () => agorable.popover("more.html", { width: 300 }); b.dataset.on = "";</script>`, "more.html": `${HEAD}<p>All of it</p><a href="https://example.com" target="_blank">There</a>` });
            await there(t, "look");
            await toSettings(t.page, "extensions");
            await t.page.click('.set-row.ext[data-ext="look"] .switch');
            await t.page.locator(".sheet", { hasText: "Change how everything looks" }).locator("button", { hasText: "Turn on" }).click();
            await t.page.waitForFunction(() => getComputedStyle(document.querySelector(".side")!).backgroundColor === "rgb(1, 2, 3)");
            await leave(t.page);
            const more = t.page.frameLocator(".x-glance iframe").locator("#b[data-on]"), popover = t.page.locator(".x-bubble.fits");
            // (it moves for as long as its page finds out how large it is)
            await t.page.waitForFunction(() => { const w = window as any, at = document.querySelector(".x-glance.fits")?.getBoundingClientRect().left; if (at !== w.wasAt) { w.wasAt = at; w.since = Date.now(); } return at !== undefined && Date.now() - w.since > 200; });
            await more.click();
            await popover.waitFor();
            const box = (await popover.boundingBox())!;
            assert.ok(box.width === 300 && box.height > 30 && box.height < 200, JSON.stringify(box));
            // The same button puts it away, for good; and so does a click anywhere else.
            await t.page.waitForTimeout(450);
            await more.click();
            await t.page.waitForTimeout(250);
            assert.equal(await t.page.locator(".x-bubble").count(), 0);
            await t.page.waitForTimeout(250);
            await more.click();
            await popover.waitFor();
            await t.page.mouse.click(700, 500);
            await popover.waitFor({ state: "detached" });
            extension(t.home, "look", { "look.css": ".side { background: rgb(4, 5, 6); }" });
            await t.page.waitForFunction(() => getComputedStyle(document.querySelector(".side")!).backgroundColor === "rgb(4, 5, 6)");
            const file = await t.app.evaluate(async () => (globalThis as any).picture({ id: "look", place: "glance", dark: true, width: 0, height: 0 }));
            assert.equal(fs.readFileSync(file).subarray(1, 4).toString(), "PNG");
            assert.ok(path.dirname(file).startsWith(path.join(t.home, "files")));
            // more than a screen can hold is drawn smaller, down to its last corner
            extension(t.home, "tall", { "extension.json": { name: "Tall", page: "page.html" }, "page.html": `${HEAD}<style>html, body { margin: 0; height: 100%; } i { position: fixed; right: 0; bottom: 0; width: 25%; height: 25%; background: rgb(250, 0, 0); }</style><i></i><script type="module">await agorable.ready;</script>` });
            await there(t, "tall");
            const tall = await t.app.evaluate(async ({ nativeImage }) => {
                const all = nativeImage.createFromPath(await (globalThis as any).picture({ id: "tall", place: "page", dark: false, width: 1000, height: 3000 })), { width, height } = all.getSize(), px = all.toBitmap(), at = (x: number, y: number): number[] => [...px.subarray((Math.floor(y * height) * width + Math.floor(x * width)) * 4).subarray(0, 3)];
                return { width, height, corner: at(0.98, 0.99), edge: at(0.8, 0.8), above: at(0.98, 0.7), left: at(0.7, 0.98) };
            });
            assert.ok(Math.abs(tall.width / tall.height - 1 / 3) < 0.01, JSON.stringify(tall));
            assert.deepEqual([tall.corner, tall.edge, tall.above.join() === tall.corner.join(), tall.left.join() === tall.corner.join()], [[0, 0, 250], [0, 0, 250], false, false], JSON.stringify(tall));
            // one that never ends has its picture too, and nothing goes on after it
            extension(t.home, "stuck", { "extension.json": { name: "Stuck", page: "page.html" }, "page.html": `${HEAD}<h1>Stuck</h1><script>for (;;);</script>` });
            await there(t, "stuck");
            const count = () => t.app.evaluate(({ app }) => app.getAppMetrics().length), before = await count();
            await t.app.evaluate(async () => (globalThis as any).picture({ id: "stuck", place: "page", dark: false, width: 0, height: 0 }));
            for (let left = 60; await count() > before; left--) { assert.ok(left, "it's still running"); await t.page.waitForTimeout(100); }
            await t.call("turnExtension", "look", false);
            await t.page.waitForFunction(() => getComputedStyle(document.querySelector(".side")!).backgroundColor !== "rgb(4, 5, 6)");
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });
});
