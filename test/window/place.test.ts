// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A room as a place: they stand there and speak in bubbles, and the chat above says the same.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { cut, start } from "./help.ts";

const ALL: [string, string, string][] = [["Boo", "boo", "mint"], ["Clip", "clippy", "steel"], ["Piper", "piper", "cream"], ["Inky", "inky", "royal"], ["Mo", "mochi", "ginger"], ["Obol", "obol", "gold"]];
type Started = Awaited<ReturnType<typeof start>>;

/** A room with the first of them in it, those of `up` awake, and it's shown. */
async function garden(t: Started, many: number, up: string[] = [], view = "place"): Promise<void> {
    for (const [name, species, coat] of ALL) await t.call("hatch", { name, species, coat });
    await t.call("open", { name: "Garden", members: ALL.slice(0, many).map(([n]) => n.toLowerCase()), view });
    for (const id of up) await t.call("wake", id);
    for (const id of up) await t.idle(id);
    await t.page.click('.row[data-id="room:garden"]');
    if (view === "place") await t.page.waitForFunction((n) => document.querySelectorAll(".place .body canvas").length === n, many);
}
/** Where each of them stands, and what's in the way: the chat above, and the box. */
const there = (t: Started) => t.page.evaluate(() => {
    const at = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    return { log: at(document.querySelector(".talk-log")!), foot: at(document.querySelector(".talk-foot")!), who: Object.fromEntries([...document.querySelectorAll<HTMLElement>(".place .body-grab")].map((g) => [g.dataset.who!, at(g)])) };
});
async function post(t: Started, who: string, text: string): Promise<void> {
    const last = Math.max(0, ...((await t.call("snapshot")).lines["room:garden"] ?? []).map((l: { n?: number }) => l.n ?? 0));
    await t.call("write", who, `!post garden ${last} ${text}`);
    await t.page.waitForSelector(`.msg.tiny:has-text(${JSON.stringify(text.replaceAll("*", "").slice(0, 40))})`);
}

suite("a room as a place", { concurrency: 3 }, () => {

test("a room is a chat first. How it's shown is its own, and stays so", async () => {
    let t = await start();
    try {
        await garden(t, 3, [], "chat");
        await t.call("open", { name: "Kitchen", members: ["boo"] });
        assert.equal(await t.page.locator(".place").count(), 0);
        await t.page.click(".shown-as >> text=Place");
        await t.page.waitForSelector(".place .body canvas");
        assert.equal(await t.page.locator(".place .body").count(), 3);
        assert.equal(await t.page.getAttribute(".shown-as button:has-text('Place')", "aria-checked"), "true");
        await t.page.click('.row[data-id="room:kitchen"]');
        await t.page.waitForSelector(".shown-as button.on:has-text('Chat')");
        assert.equal(await t.page.locator(".place").count(), 0);
        assert.deepEqual(t.errors, []);
        await t.close(true);
        t = await start({ home: t.home });
        await t.page.click('.row[data-id="room:garden"]');
        await t.page.waitForSelector(".place .body canvas");
        await t.page.click(".shown-as >> text=Chat");
        await t.page.waitForSelector(".place", { state: "detached" });
        assert.equal((await t.call("snapshot")).rooms.find((r: { id: string }) => r.id === "garden").view, "chat");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what's said is over a head, and in the chat above: one turn out of two darker, all the way across", async () => {
    const t = await start(), { page } = t;
    try {
        await garden(t, 4, ["boo", "clip"]);
        await post(t, "boo", "The **tomatoes** need water before noon.");
        await page.waitForSelector(".bubble.typed:has-text('The tomatoes need water before noon.')");
        assert.equal(await page.locator(".bubble b").count(), 1);
        const { who, log } = await there(t), box = (await page.locator(".bubble").boundingBox())!, head = who.boo!;
        assert.ok(box.x < head.x + head.w / 2 && box.x + box.width > head.x + head.w / 2 && box.y + box.height < head.y + 12, "it's over the head of whoever says it");
        assert.ok(box.y > log.y + log.h, "and under the chat");
        await post(t, "clip", "I'll do that.");
        await post(t, "clip", "And the beans.");
        await t.write("Thank you both!");
        await page.waitForSelector(".mine:has-text('Thank you both!')");
        const lines = await page.evaluate(() => { const log = document.querySelector(".talk-log")!; return [...log.querySelectorAll<HTMLElement>(".msg.tiny")].map((m) => ({ who: m.querySelector(".msg-name")?.textContent ?? "", text: m.querySelector(".msg-text")!.textContent, dark: getComputedStyle(m).backgroundColor !== "rgba(0, 0, 0, 0)", across: m.offsetWidth === log.clientWidth, x: m.querySelector(".msg-text")!.getBoundingClientRect().left })); });
        assert.deepEqual(lines.map((l) => [l.who, l.text, l.dark]), [["Boo", "The tomatoes need water before noon.", true], ["Clip", "I'll do that.", false], ["", "And the beans.", false], ["You", "Thank you both!", true]]);
        assert.ok(lines.every((l) => l.across && l.x === lines[0]!.x), "all of them as wide, with their words at the same distance");
        // the first words of a long one, and all of it above
        const long = "Many words follow each other here. ".repeat(12).trim();
        await post(t, "boo", long);
        await page.waitForSelector(".bubble.typed:has-text('…')");
        assert.ok((await page.textContent(".bubble:has-text('…')"))!.length < 160);
        assert.equal(await page.locator(".msg.tiny .msg-text").last().textContent(), long);
        // it's gone after a while, and the chat has it
        await page.waitForSelector(".bubble", { state: "detached", timeout: 15_000 });
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a question is answered over its head. What can't be read there is read in its conversation first", async () => {
    const t = await start(), { page } = t;
    try {
        await garden(t, 4, ["boo", "clip"]);
        await t.call("write", "boo", "!run rm *.log");
        await page.waitForSelector(".bubble.typed code:text-is('rm *.log')");
        assert.equal(await page.locator(".ask-bar").count(), 0);
        await page.click(".bubble >> text=Go ahead");
        await page.waitForSelector(".bubble", { state: "detached" });
        await t.idle("boo");
        assert.deepEqual(t.entries("Boo").filter((e) => e.behavior).map((e) => e.behavior), ["allow"]);
        // where there's no room for it, it's asked above the box, and its sign says who asks
        await page.setViewportSize({ width: 700, height: 460 });
        await t.call("write", "boo", "!run git push --force origin a-branch-with-a-long-name");
        await page.waitForSelector(".ask-bar:has-text('Boo asks: run a command git push')");
        assert.equal(await page.locator(".bubble:not(.nowhere)").count(), 0);
        await page.setViewportSize({ width: 1180, height: 760 });
        await page.waitForSelector(".bubble:not(.nowhere) >> text=No");
        assert.equal(await page.locator(".ask-bar").count(), 0);
        await page.click(".bubble >> text=No");
        // too long for a few words
        await t.call("write", "clip", `!run echo ${"one more word ".repeat(20)}`);
        await page.waitForSelector(".bubble:has-text('I need your OK for something.')");
        assert.equal(await page.locator(".bubble >> text=Go ahead").count(), 0);
        await page.click(".bubble >> text=See");
        await page.waitForSelector(".ask-card code:has-text('one more word')");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("they walk in and out, and the others make room. Those asleep don't, nor does anybody when that's asked", async () => {
    const t = await start(), { page } = t, x = async (id: string): Promise<number> => (await there(t)).who[id]!.x;
    try {
        await garden(t, 2, ["boo", "piper"]);
        const was = { boo: await x("boo"), clip: await x("clip") };
        await t.call("join", "garden", "piper");
        await page.waitForSelector('.place [data-who="piper"]', { state: "attached" });
        const [in1, first] = [await x("piper"), (await there(t)).log];
        assert.ok(in1 > first.x + first.w - 60 || in1 < first.x + 60, "it comes from the edge");
        assert.ok(Math.abs(await x("clip") - was.clip) > 20, "whoever's asleep is where there's room for it, at once");
        await page.waitForTimeout(400);
        const on = await x("piper");
        assert.ok(Math.abs(on - in1) > 20 && Math.abs(on - in1) < 400, "and it walks");
        // (until it's there)
        await page.waitForFunction(() => { const w = window as unknown as { was?: string }, now = [...document.querySelectorAll<HTMLElement>(".place .body")].map((b) => b.style.left).join(), same = w.was === now; w.was = now; return same; }, undefined, { polling: 500 });
        const all = await there(t), gaps = [all.who.clip!.x - all.who.boo!.x, all.who.piper!.x - all.who.clip!.x];
        assert.ok(gaps.every((g) => g > 80), "side by side");
        assert.ok(Math.abs(await x("boo") - was.boo) > 20);
        await t.call("leave", "garden", "piper");
        await page.waitForTimeout(300);
        assert.equal(await page.locator(".place .body").count(), 3);
        await page.waitForFunction(() => document.querySelectorAll(".place .body").length === 2, undefined, { timeout: 8000 });
        // less motion: it's there, and so are all of its words
        await page.emulateMedia({ reducedMotion: "reduce" });
        await t.call("join", "garden", "piper");
        await page.waitForSelector('.place [data-who="piper"]', { state: "attached" });
        assert.deepEqual((await there(t)).who, all.who);
        await post(t, "piper", "All of it at once, whatever it is, and however long it takes to say it.");
        assert.equal(await page.locator(".bubble.typed .unsaid").count(), 0);
        assert.match(await page.textContent(".bubble.typed") ?? "", /however long it takes to say it\./);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("everybody's whole, between the chat and the box: in the smallest window, and when there are many", async () => {
    const t = await start(), { page } = t;
    const whole = async (what: string): Promise<void> => {
        const { log, foot, who } = await there(t);
        assert.deepEqual(await page.evaluate(cut), [], what);
        for (const [id, r] of Object.entries(who)) assert.ok(r.y >= log.y + log.h - 6 && r.y + r.h <= foot.y + 12, `${what}: ${id} isn't in sight`);
    };
    try {
        await garden(t, 4, ["boo"]);
        await whole("four");
        await page.setViewportSize({ width: 700, height: 460 });
        await page.waitForTimeout(400);
        await whole("four, in a small window");
        // the box grows, and they go up with the ground
        const before = await there(t);
        await page.fill(".composer textarea", "one\ntwo\nthree\nfour");
        await page.waitForFunction((y) => document.querySelector(".talk-foot")!.getBoundingClientRect().top < y - 20, before.foot.y);
        await page.waitForTimeout(80);
        await whole("with a lot to say");
        await page.fill(".composer textarea", "");
        for (const id of ["mo", "obol"]) await t.call("join", "garden", id);
        for (let i = 0; i < 8; i++) await t.call("join", "garden", await t.call("hatch", { name: `Extra ${i}`, species: ALL[i % 6]![1], coat: ALL[i % 6]![2] }));
        await page.waitForFunction(() => document.querySelectorAll(".place .body").length === 14);
        await page.waitForTimeout(600);
        await whole("fourteen, in a small window");
        await page.setViewportSize({ width: 1180, height: 760 });
        await page.waitForTimeout(400);
        await whole("fourteen");
        const rows = Object.values((await there(t)).who).map((r) => Math.round(r.y + r.h));
        assert.ok(Math.max(...rows) - Math.min(...rows) > 40, "in more than one row");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("the chat above is pulled down for more of it, with the pointer or the keys, and stays so; and who's clicked is who's written to", async () => {
    const t = await start(), { page } = t, high = async (): Promise<number> => (await there(t)).log.h;
    try {
        await garden(t, 3, ["boo"]);
        // (with nothing said yet, there's only the sky)
        assert.ok(!await page.locator(".sky-edge").isVisible());
        await t.call("speak", "garden", "Hello, everybody.", null, []);
        await page.waitForSelector(".sky-edge");
        const was = await high(), edge = (await page.locator(".sky-edge").boundingBox())!;
        await page.mouse.move(edge.x + 200, edge.y + 7);
        await page.mouse.down();
        await page.mouse.move(edge.x + 200, edge.y + 67, { steps: 3 });
        await page.mouse.up();
        assert.ok(Math.abs(await high() - was - 60) <= 2);
        await page.focus(".sky-edge");
        await page.keyboard.press("ArrowUp");
        assert.ok(Math.abs(await high() - was - 36) <= 2);
        const kept = await high();
        for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowDown");
        const { log, who } = await there(t);
        assert.ok(Object.values(who).every((r) => r.y > log.y + log.h), "never over anybody");
        for (let i = 0; i < 40 && await high() > kept; i++) await page.keyboard.press("ArrowUp");
        const now = await high();
        await page.click(".shown-as >> text=Chat");
        await page.click(".shown-as >> text=Place");
        await page.waitForSelector(".place .body canvas");
        assert.ok(Math.abs(await high() - now) <= 1);
        await page.hover('.body-grab[data-who="clip"]');
        await page.waitForSelector(".tag:has-text('Clip')");
        assert.match(await page.textContent(".tag") ?? "", /asleep/);
        await page.click('.body-grab[data-who="boo"]');
        assert.equal(await page.getAttribute(".composer textarea", "placeholder"), "Write to Boo");
        await t.write("Only you.");
        await page.waitForSelector(".msg.tiny:has-text('Only you.') .msg-to:has-text('to Boo')");
        await page.dblclick('.body-grab[data-who="clip"]');
        await page.waitForSelector('.row.here[data-id="clip"]');
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
