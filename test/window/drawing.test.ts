// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A background from a few words, in the window: what can be written is what can be drawn, the easel in a room's settings, and the
// question of an assistant that had one drawn.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { AIRS, FARS, GROUNDS, LIGHTS, PIECES, reads, WALLS, WHERES } from "../../src/shared/scene.ts";
import { cut, start } from "./help.ts";

type T = Awaited<ReturnType<typeof start>>;
const SHED = { name: "The shed", light: "night", where: "inside", air: ["rain"], wall: { is: "planks", color: "#A9764A", windows: [{ x: 0.5, w: 60, h: 40 }] }, far: [{ is: "hills" }], ground: { is: "boards" }, own: { rake: { w: 14, h: 52, art: [{ box: [6, 0, 2, 44], c: "#97704B" }, { box: [0, 44, 14, 3], c: "main" }, { box: [0, 47, 2, 5], c: "main", times: [4, 1], step: [4, 0] }] } }, things: [{ is: "rake", x: 0.1, y: 0, color: "#B5545C" }, { is: "crates", x: 0.9, y: 0.2 }, { is: "lamp", x: 0.4 }] };
/** Words that have it drawn like that. */
const words = (t: T, more: object = {}): string => { const file = path.join(t.home, `${JSON.stringify(more).replace(/\W+/g, "-")}.json`); fs.writeFileSync(file, JSON.stringify({ ...SHED, ...more })); return `!draft-from ${file}`; };
const garden = async (t: T) => (await t.call("snapshot")).rooms.find((r: { id: string }) => r.id === "garden");
const settings = async (t: T): Promise<void> => { await t.page.click(".head button.title"); await t.page.waitForSelector(".sheet .views"); };
const state = (t: T, text: string) => t.page.locator(".easel-state", { hasText: text }).waitFor();
/** The picture is there, and it isn't getting sharper any more. */
const there = (t: T) => t.page.locator(".easel > .scene").waitFor();

suite("Drawings in the window", { concurrency: 3 }, () => {
    test("whatever can be written can be drawn, in any size, and nothing else", async () => {
        const t = await start();
        try {
            const kit = await t.page.evaluate(() => { const { things, fars, walls, places } = (window as any).Kit.scenes; return { things, fars, walls, places }; });
            const same = (a: readonly string[], b: readonly string[]): void => assert.deepEqual([...a].sort(), [...b].sort());
            same(kit.things, Object.keys(PIECES));
            same(kit.fars, FARS);
            same(kit.walls, WALLS);
            same(kit.places, WHERES);
            // Each light in each place, with everything that can be there, and a wall and a ground of each kind.
            const all = LIGHTS.flatMap((light, i) => WHERES.map((where, j) => reads({ name: `${light} ${where}`, light, where, air: [AIRS[(i + j) % 6], AIRS[(i + j + 3) % 6]], wall: { is: WALLS[(i * 5 + j) % 7], windows: [{ x: 0.3 }, { x: 0.7, round: true }] }, far: FARS.map((is, n) => ({ is, x: n / 11 })), ground: { is: GROUNDS[(i * 5 + j) % 11], flowers: true, craters: true }, own: SHED.own, things: [...Object.keys(PIECES), "rake"].map((is, n) => ({ is, x: (n % 12) / 11, y: (n % 5) / 4, color: n % 2 ? "room" : "#8A5CC2" })) })!));
            const drawn = await t.page.evaluate((all) => {
                const { scenes } = (window as any).Kit, out: string[] = [], sizes = [[300, 190], [900, 640], [260, 420], [1600, 300]] as const;
                for (const [i, d] of all.entries()) {
                    scenes.know(d);
                    for (const [w, h] of i ? [sizes[i % 4]!] : sizes) {
                        const S = scenes.build(d.id, { w, h, foot: h * 0.9, color: "#4E73D2", scale: 2 }), c = scenes.flat(S), px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
                        let holes = 0;
                        for (let i = 3; i < px.length; i += 4) if (px[i] < 255) holes++;
                        if (holes) out.push(`${d.name} at ${w} × ${h} has ${holes} holes`);
                    }
                }
                return out;
            }, all);
            assert.deepEqual(drawn, []);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("a few words in a room's settings: it's drawn, drawn again, and it's there tomorrow", async () => {
        let t = await start({ env: { PRETEND_THINKS: "500" } });
        try {
            const boo = await t.call("hatch", { name: "Boo" });
            await t.call("open", { name: "Garden", scene: "square", view: "place", members: [boo] });
            await t.page.click(".row.channel");
            await settings(t);
            await t.page.click('.view-pick:has-text("Draw me one")');
            assert.ok(await t.page.locator('.atelier .btn:text-is("Draw it")').isDisabled(), "it needs words");
            assert.ok(await t.page.locator('.sheet .btn:text-is("Use it")').isDisabled());
            await t.page.fill(".atelier input", words(t));
            await t.page.press(".atelier input", "Enter");
            await state(t, "Drawing it. That takes about half a minute.");
            assert.deepEqual(await t.page.evaluate(cut), []);
            await state(t, "“The shed”. Not quite?");
            await there(t);
            assert.deepEqual(await t.page.evaluate(cut), []);
            // What's asked for next is about what they've just seen.
            await t.page.fill(".atelier input", words(t, { name: "The shed by day", light: "day" }));
            await t.page.click('.atelier .btn:text-is("Draw it again")');
            await state(t, "“The shed by day”");
            assert.match(t.entries("task").at(-1)!.got!, /<seen>\n\{"name":"The shed","light":"night"/);
            await there(t);
            await t.page.click('.sheet .btn:text-is("Use it")');
            assert.deepEqual(await t.page.locator(".view-pick").allInnerTexts(), ["The quay", "The olive tree", "The stoa", "The square", "The shed", "The shed by day", "Draw me one…"]);
            assert.equal(await t.page.locator(".view-pick.on").innerText(), "The shed by day");
            assert.equal((await garden(t)).scene, "square", "nothing has changed as long as it isn't saved");
            await t.page.click('.sheet .btn:text-is("Save")');
            await t.page.waitForSelector(".sheet", { state: "detached" });
            const r = await garden(t);
            assert.deepEqual([r.scene, r.drawn.map((d: { name: string }) => d.name)], [r.drawn[0].id, ["The shed by day"]], "only what it has is kept with it");
            await t.close(true);
            t = await start({ home: t.home });
            await t.page.click(".row.channel");
            await settings(t);
            assert.equal(await t.page.locator(".view-pick.on").innerText(), "The shed by day");
            assert.equal(await t.page.locator(".view-pick").count(), 6);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("it goes on when the settings are closed, what goes wrong is said, and a new room can have one", async () => {
        const t = await start({ env: { PRETEND_THINKS: "900" } });
        try {
            await t.page.emulateMedia({ reducedMotion: "reduce" });
            await t.call("open", { name: "Garden", scene: "square" });
            await t.page.click(".row.channel");
            await settings(t);
            await t.page.click(".draws");
            await t.page.fill(".atelier input", words(t));
            await t.page.press(".atelier input", "Enter");
            await state(t, "Drawing it");
            await t.page.click('.sheet .btn:text-is("Back")');
            assert.equal(await t.page.locator(".draws").innerText(), "Being drawn…");
            await t.page.keyboard.press("Escape");
            await t.page.locator(".toast", { hasText: "“The shed” is drawn. It's among the pictures of Garden, in its settings." }).waitFor();
            await settings(t);
            assert.equal(await t.page.locator(".view-pick").nth(4).innerText(), "The shed");
            // What can't be drawn, or isn't there to draw it.
            await t.page.click(".draws");
            await t.page.fill(".atelier input", "!broken");
            await t.page.press(".atelier input", "Enter");
            await state(t, "It broke");
            assert.ok(await t.page.locator('.atelier .btn:text-is("Draw it again")').isEnabled());
            await t.page.keyboard.press("Escape");
            // One for a room that isn't there yet, in a small window.
            await t.page.setViewportSize({ width: 700, height: 480 });
            await t.page.click('.sec[data-sec="channels"] .add, .sec[data-sec="channels"] [title="New room"]');
            await t.page.fill('.sheet input[aria-label="Name"]', "Kitchen");
            await t.page.click(".draws");
            await t.page.fill(".atelier input", words(t, { name: "The kitchen" }));
            await t.page.press(".atelier input", "Enter");
            await state(t, "“The kitchen”");
            await there(t);
            assert.deepEqual(await t.page.evaluate(cut), []);
            const sheet = (await t.page.locator(".sheet").boundingBox())!, use = (await t.page.locator('.sheet .btn:text-is("Use it")').boundingBox())!;
            assert.ok(use.y + use.height <= sheet.y + sheet.height, "its button is in sight");
            await t.page.click('.sheet .btn:text-is("Use it")');
            assert.equal(await t.page.inputValue('.sheet input[aria-label="Name"]'), "Kitchen");
            await t.page.click('.sheet .btn:text-is("Create")');
            await t.page.waitForSelector('.head .title:has-text("Kitchen")');
            const made = (await t.call("snapshot")).rooms.find((r: { id: string }) => r.id === "kitchen");
            assert.deepEqual([made.scene, made.drawn.map((d: { name: string }) => d.name)], [made.drawn[0].id, ["The kitchen"]]);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("an assistant's question comes with the picture, and a yes puts it there", async () => {
        const t = await start();
        try {
            const boo = await t.call("hatch", { name: "Boo" });
            await t.call("open", { name: "Garden", scene: "square", view: "place", members: [boo] });
            await t.page.click(".row.channel");
            await t.call("write", boo, `!tool change ${JSON.stringify({ what: "Garden", to: { draw: words(t) } })}`, []);
            // (over its head there's no room for a picture)
            await t.page.click('.bubble button:text-is("See")');
            const card = t.page.locator(".ask-card", { hasText: "Put this behind Garden" });
            await card.locator('.sight[aria-label="The shed"] .scene').waitFor();
            await card.locator('button:text-is("Go ahead")').click();
            await t.until(() => t.entries("Boo").some((e) => /what was drawn is now behind the room/.test(e.got ?? "")));
            await t.page.click(".row.channel");
            await t.page.waitForSelector(".place .weather.rain");
            // What falls goes round, but not for those who don't want anything to move.
            const falls = () => t.page.evaluate(() => getComputedStyle(document.querySelector(".place .weather.rain")!).animationName);
            assert.equal(await falls(), "rain");
            await t.page.emulateMedia({ reducedMotion: "reduce" });
            assert.equal(await falls(), "none");
            assert.deepEqual(await t.page.evaluate(cut), []);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });
});
