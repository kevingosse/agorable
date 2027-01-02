// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Moving in: with assistants that were there before, next to another Agorable, and with a lot that was said.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { folder, learns } from "../help.ts";
import { toSettings, start } from "./help.ts";

suite("Moving in", { concurrency: 3 }, () => {
    test("an assistant that had a folder before moves in as it is", async () => {
        const t = await start(), { page } = t, dir = path.join(t.home, "bees");
        try {
            fs.mkdirSync(dir);
            fs.writeFileSync(path.join(dir, "CLAUDE.md"), "You keep the bees.");
            await t.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as never; }, dir);
            await page.click('.sheet .idea:has-text("From a folder…"), .begin >> text=From a folder…');
            await page.locator(".sheet", { hasText: "Reads CLAUDE.md" }).waitFor();
            assert.equal(await page.inputValue('.sheet input[aria-label="Name"]'), "Bees");
            await page.click(".sheet >> text=Create");
            await page.waitForSelector(".begin.asleep h2:text('Bees')");
            const a = (await t.call("snapshot")).assistants[0];
            assert.deepEqual([a.folder, a.ownMemory, a.job], [dir, true, ""]);
            await page.click(".head >> text=About");
            await page.click(".card .keeper");
            await page.click('.menu-item:has-text("Agorable\'s")');
            await page.waitForSelector(".card .its-memory");
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("what Claude Code has learned about a folder can be looked at when it's picked, and is only copied if one wants that", async () => {
        const home = folder(), dir = path.join(home, "tides"), config = path.join(home, "config"), bees = path.join(home, "bees");
        for (const d of [dir, bees]) fs.mkdirSync(d, { recursive: true });
        learns(config, dir, Object.fromEntries(["MEMORY.md", "harbour.md", "moon.md"].map((f) => [f, `# About ${f}\n`])));
        fs.writeFileSync(path.join(bees, "hive.md"), "Behind the shed");
        fs.writeFileSync(path.join(dir, "CLAUDE.md"), "You know the tides.");
        const t = await start({ home, env: { CLAUDE_CONFIG_DIR: config } }), { page } = t, picks = (f: string) => t.app.evaluate(({ dialog }, x) => { dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [x] })) as never; }, f);
        try {
            await page.click("text=Something else");
            const along = page.locator(".sheet .along"), offer = along.locator(".prov-offer"), pick = async (f: string): Promise<void> => { await picks(f); await page.click(".sheet .chip.folder"); await page.click(".menu >> text=Another folder…"); }, go = page.locator(".sheet-foot .btn.main");
            await page.fill('.sheet input[aria-label="Name"]', "Boo");
            assert.equal(await along.isVisible(), false);
            await pick(dir);
            await offer.filter({ hasText: "Claude Code has 2 memories about tides: harbour and moon" }).waitFor();
            await pick(home);
            await along.waitFor({ state: "hidden" });
            await pick(dir);
            await offer.first().locator("button").click();
            await page.click('.sheet .tree >> text="harbour.md"');
            await page.locator(".sheet .leaf-body", { hasText: "About harbour.md" }).waitFor();
            // one more folder, and without the first
            await picks(bees);
            await page.click('.sheet >> text="Another folder…"');
            await page.locator(".sheet .leaf-body", { hasText: "Behind the shed" }).waitFor();
            assert.equal(await go.innerText(), "Import 3 memories");
            const from = page.locator(".sheet .tree .from");
            await from.filter({ hasText: "Claude Code" }).click();
            assert.deepEqual([await go.innerText(), await from.allInnerTexts()], ["Import 1 memory", ["Claude Code", "bees"]]);
            await from.filter({ hasText: "Claude Code" }).click();
            await go.click();
            await offer.filter({ hasText: "Imports 3 memories" }).waitFor();
            assert.equal(await page.inputValue('.sheet input[aria-label="Name"]'), "Boo", "it goes on where it was");
            await page.click('.sheet .along [aria-label="Rename it"]');
            await go.click();
            await page.waitForSelector(".begin.asleep");
            assert.deepEqual([(await t.call("leaves", "boo")).map((f: { path: string }) => f.path), fs.readdirSync(dir)], [["MEMORY.md", "harbour.md", "hive.md", "moon.md"], ["AGENTS.md"]]);
            await page.click(".head >> text=About");
            await page.locator(".card .its-memory", { hasText: "4 files" }).waitFor();
            assert.equal(await page.locator(".card .prov-offer").count(), 0, "that was settled when it was made");
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("somebody who was made by another one: what there is for it is on its page", async () => {
        const home = folder(), dir = path.join(home, "tides"), config = path.join(home, "config");
        fs.mkdirSync(dir);
        learns(config, dir, { "MEMORY.md": "- [Moon](moon.md)\n", "moon.md": "Until 2030" });
        fs.writeFileSync(path.join(dir, "CLAUDE.md"), "You know the tides.");
        const t = await start({ home, env: { CLAUDE_CONFIG_DIR: config } }), { page } = t, card = page.locator(".card"), offer = card.locator(".prov-offer"), known = offer.filter({ hasText: "Claude Code has 1 memory about tides: moon" }), named = offer.filter({ hasText: "Rename CLAUDE.md to AGENTS.md?" });
        try {
            for (const name of ["Boo", "Pip"]) await t.call("hatch", { name, folder: dir });
            await page.click('.row[data-id="pip"]');
            await page.click(".head >> text=About");
            await known.locator("text=No").click();
            await known.waitFor({ state: "detached" });
            await named.locator("text=No").click();
            await named.waitFor({ state: "detached" });
            assert.deepEqual([await t.call("leaves", "pip"), fs.readdirSync(dir)], [[], ["CLAUDE.md"]]);
            // it can still be had from there, also when that was a no
            await card.locator(".its-memory").click();
            await page.click('.sheet-foot >> text="Import…"');
            await page.locator(".sheet h2", { hasText: "Import into Pip's memory" }).waitFor();
            await page.locator(".sheet .tree .from").click();
            await page.click('.sheet-foot >> text="Import 1 memory"');
            await page.locator(".sheet .tree >> text=moon.md").waitFor();
            await page.locator(".sheet h2", { hasText: "Pip's memory" }).waitFor();
            await page.click('.sheet-foot >> text="Done"');
            await page.click('.row[data-id="boo"]');
            await known.locator("text=Import…").click();
            await page.click('.sheet-foot >> text="Import 1 memory"');
            await card.locator(".its-memory", { hasText: "2 files" }).waitFor();
            await named.locator("text=Rename").last().click();
            await named.waitFor({ state: "detached" });
            assert.deepEqual([await known.count(), fs.readdirSync(dir)], [0, ["AGENTS.md"]]);
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("another Agorable next to this one, with a name and an owl of its own", async () => {
        const t = await start(), { page } = t, title = () => t.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getTitle());
        try {
            await t.call("hatch", { name: "Boo" });
            assert.equal(await title(), "Agorable");
            const next = async (name: string): Promise<void> => { await page.locator(".set-row", { hasText: "Other Agorables" }).locator("button", { hasText: "New" }).click(); await page.fill(".sheet input", name); await page.click('.sheet [aria-label="violet"]'); await page.click(".sheet >> text=Create"); };
            await toSettings(page);
            await next("Work");
            await page.waitForSelector(".set-row .other:has-text('Work')");
            const kept = JSON.parse(fs.readFileSync(path.join(t.home, "agorable-work/agorable.json"), "utf8"));
            assert.deepEqual([kept.title, kept.owl], ["Work", "violet"]);
            await next("work");
            await page.locator(".sheet .wrong", { hasText: "There's a folder for that name already" }).waitFor();
            await page.click(".sheet >> text=Cancel");
            await page.locator(".set-row", { hasText: "This Agorable" }).locator("button").click();
            await page.fill(".sheet input", "Home");
            await page.click('.sheet [aria-label="blue"]');
            await page.click(".sheet >> text=Save");
            await page.waitForSelector(".app-mark b:text('Home')");
            await t.until(() => true);
            assert.equal(await title(), "Home: Agorable");
            assert.deepEqual(t.errors, []);
        } finally { await t.close(); }
    });

    test("two of them run at the same time, and each has its own", async () => {
        const [a, b] = await Promise.all([start(), start()]);
        try {
            await a.call("hatch", { name: "Boo" });
            await b.call("hatch", { name: "Obol" });
            assert.deepEqual([(await a.call("snapshot")).assistants.map((x: { name: string }) => x.name), (await b.call("snapshot")).assistants.map((x: { name: string }) => x.name)], [["Boo"], ["Obol"]]);
        } finally { await Promise.all([a.close(), b.close()]); }
    });

    test("with months of messages, it opens at once and stays quick", async () => {
        // 16 assistants, 10 rooms, 52,000 messages, as after half a year with a talkative crew
        const home = folder(), people = Array.from({ length: 16 }, (_, i) => `helper-${i}`), day = Date.now() - 180 * 86_400_000;
        for (const id of people) {
            fs.mkdirSync(path.join(home, "assistants", id, "memory"), { recursive: true });
            fs.writeFileSync(path.join(home, "assistants", id, "assistant.json"), JSON.stringify({ name: id.replace("-", " "), job: "Helps", species: "boo", coat: "mint", pinned: true }));
        }
        for (let r = 0; r < 10; r++) {
            const dir = path.join(home, "rooms", `room-${r}`), many = r ? 3000 : 25_000;
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, "room.json"), JSON.stringify({ name: `Room ${r}`, about: "", color: "#4E73D2", scene: "square", members: people }));
            fs.writeFileSync(path.join(dir, "log.jsonl"), Array.from({ length: many }, (_, i) => JSON.stringify({ n: i + 1, at: day + i * 60_000, from: people[i % 16], name: people[i % 16], text: `Message ${i + 1}: ${"what was said about it, and why. ".repeat(4 + (i % 30))}` })).join("\n") + "\n");
        }
        // (and one that got so many letters since it was last talked with that what the user said is far back)
        const long = path.join(home, "assistants/helper-3/chapters/2020-01-01-100000");
        fs.mkdirSync(long, { recursive: true });
        fs.writeFileSync(path.join(long, "talk.jsonl"), [{ at: day, from: "you", text: "Long ago" }, ...Array.from({ length: 300 }, (_, i) => ({ at: day + (i + 1) * 1000, from: "app", letter: "helper 4", text: `Letter ${i}` })), { at: day + 400_000, from: "app", turn: "down", text: "Went to sleep" }].map((l) => JSON.stringify(l)).join("\n") + "\n");
        // (next to one that has nothing in it: a computer with a lot to do is slow with both)
        const opens = async (o: Parameters<typeof start>[0]) => { const from = Date.now(), t = await start(o); return { t, took: Date.now() - from }; }, none = await opens({});
        await none.t.close();
        const { t, took: opened } = await opens({ home }), { page } = t;
        try {
            assert.ok(opened < none.took * 2 + 1000, `it took ${opened} ms to open, and ${none.took} with nothing in it`);
            // (each of them is timed in the window itself, until it's drawn)
            const took = (what: string): Promise<number> => page.evaluate(async (sel) => { const at = performance.now(); document.querySelector<HTMLElement>(sel)!.click(); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); return performance.now() - at; }, what);
            const show = [await took('.row[data-id="room:room-0"]'), await took('.row[data-id="room:room-1"]'), await took('.row[data-id="room:room-0"]')];
            assert.ok(Math.max(...show) < 700, `showing a room took ${show.map(Math.round)} ms`);
            assert.match(await page.locator(".msg.it .msg-text").last().innerText(), /^Message 25000:/);
            // further back, and each message once and in order
            for (let i = 0; i < 4; i++) { const n = await page.locator(".msg.it").count(); await page.evaluate(() => { document.querySelector(".talk-log")!.scrollTop = 0; }); await page.waitForFunction((had) => document.querySelectorAll(".msg.it").length > had, n); }
            const all = (await page.locator(".msg.it .msg-text").allInnerTexts()).map((x) => Number(/^Message (\d+)/.exec(x)![1]));
            assert.ok(all.length > 900 && all.every((n, i) => !i || n === all[i - 1]! + 1), `${all.length} messages, from ${all[0]} to ${all.at(-1)}`);
            await page.click('.row[data-id="helper-3"]');
            await page.click(".talked-row button:has-text('Long ago')");
            await page.locator(".talk-lines", { hasText: "Letter 299" }).waitFor();
            // a busy moment: everything that's said gets there, and the window still answers
            await page.click('.row[data-id="room:room-1"]');
            const busy = Date.now();
            await page.evaluate(async () => { for (let i = 0; i < 400; i++) await (window as any).agorable.call("speak", `room-${1 + (i % 3)}`, `Busy ${i}`, null, []); });
            const each = (Date.now() - busy) / 400;
            await page.waitForFunction(() => document.querySelector(".talk-lines")!.textContent!.includes("Busy 399"));
            assert.ok(each < 40, `${each} ms for each message`);
            const kept = fs.readFileSync(path.join(home, "rooms/room-1/log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { n?: number; text: string }).filter((l) => l.n);
            assert.deepEqual(kept.map((l) => l.n), Array.from({ length: 3134 }, (_, i) => i + 1), "nothing is lost");
            assert.equal(kept.at(-1)!.text, "Busy 399");
            console.log(`opened in ${opened} ms, a room in ${show.map(Math.round).join(", ")} ms, ${each.toFixed(1)} ms for each message`);
        } finally { await t.close(); }
    });
});
