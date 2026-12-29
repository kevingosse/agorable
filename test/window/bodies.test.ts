// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Those who move: they're whole wherever they are, whatever they do, and they hold still when that's asked.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Page } from "playwright-core";
import { cut, start } from "./help.ts";

/** The colours that there are on somebody, and where the middle of its eyes is: what's dark, well inside of its outline. */
const look = (page: Page, at: string): Promise<{ colors: string[]; eyes: number }> => page.evaluate((at) => {
    const c = document.querySelector<HTMLCanvasElement>(`${at} .body canvas`)!, { width: w, height: h } = c, px = c.getContext("2d")!.getImageData(0, 0, w, h).data, colors = new Set<string>();
    let sum = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, color = `#${[0, 1, 2].map((j) => px[i + j]!.toString(16).padStart(2, "0")).join("")}`;
        if (px[i + 3]! < 255) continue;
        colors.add(color);
        if (color === "#2b2233" && Math.abs(x - w / 2) < 9 && y > h - 24 && y < h - 11) { sum += x; n++; }
    }
    return { colors: [...colors], eyes: sum / n };
}, at);
const picture = (page: Page, at: string): Promise<string> => page.evaluate((at) => document.querySelector<HTMLCanvasElement>(`${at} .body canvas`)!.toDataURL(), at);

suite("bodies", { concurrency: 3 }, () => {

test("whatever they feel, and whatever they do, they're never cut", async () => {
    const t = await start();
    try {
        await t.page.waitForSelector(".nest canvas");
        const out = await t.page.evaluate(() => {
            const { Clawd: C, Kit } = window as any, c = document.querySelector<HTMLCanvasElement>(".nest canvas")!, { width: W, height: H, style: s } = c, k = parseFloat(s.width) / W, x = Math.round(-parseFloat(s.left) / k), y = Math.round(-parseFloat(s.top) / k);
            const frame = new C.Frame(W, H), out: string[] = [], all = [["egg", "cream"], ...Kit.choices("claude").map((S: any) => [S.id, S.coats[0].id])];
            for (const [species, coat] of all) {
                C.useMascot(Kit.tailor(species, coat).mascot);
                const see = (what: string, set: (d: any) => void, secs: number): void => {
                    const d = new C.Director({ seed: 3 });
                    set(d);
                    for (let t = 0; t < secs; t += 1 / 12) { frame.clear(); d.render(frame, x, y, t); const b = frame.bbox(); if (b && (!b.x || !b.y || b.x + b.w === W || b.y + b.h === H)) { out.push(`${species}: ${what}`); return; } }
                };
                for (const e of Object.keys(C.EXPR)) see(e, (d) => d.setExpression(e, 0), 5);
                for (const a of Object.keys(C.ACTIONS)) for (const e of ["finished", "excited"]) see(`${a}, ${e}`, (d) => { d.setExpression(e, 0); d.play(a, 0.5); }, 4);
            }
            return { out, many: all.length };
        });
        assert.deepEqual(out.out, []);
        assert.ok(out.many > 5);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("on their pages and on their card: whole in the smallest window, and up to what they're up to", async () => {
    const t = await start(), { page } = t;
    try {
        await page.waitForSelector(".nest canvas");
        assert.deepEqual(await page.evaluate(cut), []);
        // the egg reads what's typed
        await page.fill(".composer textarea", "W");
        await page.waitForTimeout(300);
        const left = await look(page, ".nest");
        await page.fill(".composer textarea", "Which of the plants in the garden have to be watered every day in July?");
        await page.waitForTimeout(300);
        const right = await look(page, ".nest");
        assert.ok(right.eyes > left.eyes + 1, `${left.eyes}, then ${right.eyes}`);
        await page.fill(".composer textarea", "");

        await page.setViewportSize({ width: 700, height: 460 });
        for (const [name, species] of [["Piper", "piper"], ["Clip", "clippy"], ["Boo", "boo"], ["Inky", "inky"]]) {
            await t.call("hatch", { name, species });
            await page.click(`.row[data-id="${name!.toLowerCase()}"]`);
            await page.locator(".begin.asleep h2", { hasText: name }).waitFor();
            for (let i = 0; i < 6; i++) { assert.deepEqual(await page.evaluate(cut), [], name); await page.waitForTimeout(130); }
        }
        await page.setViewportSize({ width: 1100, height: 700 });
        await page.click(".head >> text=About");
        assert.deepEqual(await page.evaluate(cut), []);
        // it opens its eyes while something's typed, and closes them again if that isn't sent
        const asleep = await look(page, ".nest");
        await page.fill(".composer textarea", "Are you there?");
        await page.waitForTimeout(500);
        assert.notEqual((await look(page, ".nest")).eyes, asleep.eyes);
        // at work, it has its laptop
        assert.ok(!(await look(page, ".card")).colors.includes("#e9eaf2"));
        await t.write("!busy 60");
        await page.waitForFunction(() => { const c = document.querySelector<HTMLCanvasElement>(".card .body canvas")!, px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < px.length; i += 4) if (px[i] === 0xe9 && px[i + 1] === 0xea && px[i + 2] === 0xf2) return true; return false; });
        assert.deepEqual(await page.evaluate(cut), []);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("less motion: they hold still, and still show what they're up to", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo", species: "boo" });
        await page.click('.row[data-id="boo"]');
        await page.waitForSelector(".begin.asleep .nest canvas");
        const moves = async (): Promise<boolean> => { const all = new Set<string>(); for (let i = 0; i < 12; i++) { all.add(await picture(page, ".nest")); await page.waitForTimeout(110); } return all.size > 1; };
        // (on a busy computer, the last thing it did is drawn a moment later)
        const still = async (): Promise<boolean> => { for (let i = 0; i < 5; i++) if (!await moves()) return true; return false; };
        assert.ok(await moves());
        await page.emulateMedia({ reducedMotion: "reduce" });
        assert.ok(await still());
        const asleep = await picture(page, ".nest");
        await page.fill(".composer textarea", "Are you there?");
        assert.notEqual(await picture(page, ".nest"), asleep, "awake, at once");
        assert.ok(await still());
        await page.emulateMedia({ reducedMotion: "no-preference" });
        assert.ok(await moves());
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
