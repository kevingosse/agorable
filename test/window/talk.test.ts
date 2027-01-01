// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { before, folder, until } from "../help.ts";
import { start } from "./help.ts";

suite("talk", { concurrency: 3 }, () => {

test("a room: made in the window, who's asleep in it, and what's not read yet", async () => {
    const t = await start(), { page } = t;
    try {
        for (const name of ["Obol", "Boo", "Inky"]) await t.call("hatch", { name, job: `The job of ${name}` });
        await page.click('[data-sec="channels"] [aria-label="New room"]');
        await page.fill('.sheet input[aria-label="Name"]', "Garden");
        await page.click(".sheet .pick:has-text('Obol')");
        await page.click(".sheet .pick:has-text('Inky')");
        await page.click(".sheet >> text=Create");
        await page.waitForSelector('.talk[data-kind="channel"]');
        await t.call("wake", "obol");
        await t.idle("obol");

        await t.write("Inky, what about Saturday?");
        await page.click("text=Wake up");
        await t.until(() => t.entries("Inky").some((e) => e.got?.includes("what about Saturday?")));
        assert.equal(await page.locator(".wake").count(), 0);
        await t.idle("inky");

        // for one of them, who posts; the other one reads it all, and answers nobody
        await page.click(".chip.to");
        await page.click('.menu-item:has-text("Inky")');
        const last = Math.max(...(await t.call("snapshot")).lines["room:garden"].map((l: { n?: number }) => l.n ?? 0));
        await t.write(`!post garden ${last + 1} It rains`);
        await page.waitForSelector(".msg.it >> text=It rains");
        assert.match(await page.locator(".msg.you").last().textContent() ?? "", /to Inky/);

        // what's said elsewhere is counted, until it's looked at
        await page.click('.row[data-id="obol"]');
        await t.write("!post garden 99 no");
        await t.call("speak", "garden", `!post garden ${last + 3} Later`, "inky");
        await page.waitForSelector('.row.channel .unread:text("1")');
        await page.click(".row.channel");
        await page.waitForSelector(".msg.new-mark");
        assert.equal(await page.locator(".row.channel .unread:not(:empty)").count(), 0);

        // settings: somebody leaves. And the room can be deleted, not without being asked.
        await page.click('.head [aria-label^="Settings"]');
        await page.click(".sheet .pick:has-text('Obol')");
        await page.click(".sheet >> text=Save");
        await page.waitForSelector(".msg.note:has-text('Obol left')");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("questions: answered in the conversation or in the room, and what was answered stays there", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Obol" });
        await t.call("open", { name: "Garden", members: ["obol"] });
        await page.click('.row[data-id="obol"]');
        await t.write("!run rm old.txt");
        await page.waitForSelector(".ask-card code:text('rm old.txt')");
        assert.match(await page.textContent('.row[data-id="obol"] .row-line') ?? "", /Needs your OK/);
        await page.click(".ask-card >> text=No");
        await page.waitForSelector(".msg.note:has-text('You said no')");
        await t.idle("obol");
        await t.write("!run ls");
        await page.waitForSelector(".ask-card");
        // (a second line isn't the end of a comment in the first one)
        assert.equal(await page.locator(".ask-card .ask-cmd code").evaluate((e) => { e.textContent = "ls # that's all\nrm -rf /"; return Math.round(e.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(e).lineHeight)); }), 2);
        await page.click(".row.channel");
        await page.click(".ask-bar >> text=Allow");
        await t.idle("obol");
        assert.deepEqual(t.entries("Obol").filter((e) => e.behavior).map((e) => e.behavior), ["deny", "allow"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("for as long as it's at its turn, that can be seen, and how long that has been", async () => {
    const t = await start(), { page } = t, line = page.locator(".now-line"), took = async (): Promise<number> => Number(/^(\d+)s$/.exec(await line.locator(".since").innerText())?.[1] ?? NaN);
    try {
        await t.call("hatch", { name: "Boo" });
        await t.call("hatch", { name: "Pip" });
        await page.click('.row[data-id="boo"]');
        assert.equal(await page.locator(".tile.moves").count(), 0);
        await t.write("!busy 3500\n!busy 1500\n!say There.");
        await page.waitForSelector(".now-line:has(.now-what:text-is('Wait a little')) .dots3");
        const first = await took();
        // In the list too: it moves, where its picture was and as large as that, and goes on moving when something about it changes.
        const small = page.locator(".side .tile.moves canvas"), seen = (): Promise<string> => small.evaluate((c: HTMLCanvasElement) => c.toDataURL());
        assert.deepEqual([await small.count(), await page.locator('.row[data-id="boo"] .tile.moves canvas').count()], [1, 1]);
        const fits = async (): Promise<void> => {
            const at = await small.evaluate((c: HTMLCanvasElement) => {
                const px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data, r = c.getBoundingClientRect(), k = r.width / c.width, pic = c.closest(".tile")!.querySelector(".face")!.getBoundingClientRect(), xs: number[] = [], ys: number[] = [];
                for (let i = 3; i < px.length; i += 4) if (px[i]! > 200) { xs.push((i >> 2) % c.width); ys.push(Math.floor((i >> 2) / c.width)); }
                return { left: r.left + Math.min(...xs) * k - pic.left, right: pic.right - r.left - (Math.max(...xs) + 1) * k, over: pic.top - r.top - Math.min(...ys) * k, under: r.top + (Math.max(...ys) + 1) * k - pic.bottom };
            });
            assert.ok(Math.min(at.left, at.right) > -2 && Math.max(at.left, at.right) < 6 && at.over < 3 && at.under < 3, JSON.stringify(at));
        };
        await fits();
        const one = await seen();
        await t.until(async () => await seen() !== one);
        await small.evaluate((c) => { (window as any).one = c; });
        for (const side of ["rail", "wide"]) {
            await t.call("set", { side });
            await page.waitForSelector(`.side${side === "rail" ? ".rail" : ":not(.rail)"} .tile.moves canvas`);
            await fits();
        }
        assert.ok(await small.evaluate((c) => c === (window as any).one));
        assert.ok(first <= 2, String(first));
        await page.waitForFunction((n) => parseInt(document.querySelector(".now-line .since")?.textContent ?? "") >= n, first + 2);
        // (it's still the same turn when the window is opened again)
        const { since } = (await t.call("snapshot")).assistants[0].live;
        await page.reload();
        await page.waitForSelector(".now-line .dots3");
        assert.ok(await took() >= first + 2);
        await page.waitForSelector(".msg.it >> text=There.");
        await t.idle("boo");
        await page.waitForSelector(".now-line .since", { state: "detached" });
        assert.equal(await small.count(), 0);
        assert.ok(since > Date.now() - 60_000);
        assert.equal((await t.call("snapshot")).assistants[0].live.since, null);
        // The mouse says that what's written there can be selected, and that a button is one. (An arrow is called "pointer" here)
        await t.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.webContents.on("cursor-changed", (_, type) => { (globalThis as any).cursor = type; }); });
        const over = async (what: string): Promise<string> => { const b = (await page.locator(what).last().boundingBox())!; await page.mouse.move(b.x + 6, b.y + b.height / 2, { steps: 3 }); await page.waitForTimeout(150); return t.app.evaluate(() => (globalThis as any).cursor); };
        assert.deepEqual([await over(".msg.it p"), await over(".row.agent, .row[data-id]"), await over(".msg.you p"), await over(".composer .add-file")], ["text", "pointer", "text", "hand"]);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("further up there's a way back down, and only there; and nobody is pulled down by what others say", async () => {
    const home = folder(), lines = Array.from({ length: 60 }, (_, i) => ({ at: Date.now() - (90 - i) * 60_000, from: i % 2 ? "boo" : "you", text: `${i}: ${"the basil needs water, and so does the mint. ".repeat(6)}` }));
    before(home, { people: [{ id: "boo", name: "Boo" }], lines: { boo: lines } });
    const t = await start({ home }), { page } = t, down = page.locator(".to-end"), log = page.locator(".talk-log");
    const left = (): Promise<number> => log.evaluate((l) => Math.round(l.scrollHeight - l.scrollTop - l.clientHeight)), up = (): Promise<void> => log.evaluate((l) => { l.scrollTop -= 700; });
    try {
        await page.click('.row[data-id="boo"]');
        await t.write("!say Good morning.");
        await page.waitForSelector(".msg.it >> text=Good morning.");
        await t.idle("boo");
        await t.until(async () => await left() < 4);
        assert.ok(!(await down.isVisible()));
        await t.write("!busy 2500\n!say That's all of them.");
        const stop = page.locator(".now-line button:has-text('Stop')");
        await stop.waitFor();
        await up();
        await down.waitFor();
        const [a, b] = [(await down.boundingBox())!, (await stop.boundingBox())!];
        assert.ok(a.y + a.height <= b.y, "it isn't over the other button");
        await page.locator(".msg.it >> text=That's all of them.").waitFor({ state: "attached" });
        assert.ok(await left() > 690 && await down.isVisible());
        await page.evaluate(() => (document.activeElement as HTMLElement).blur());
        await down.click();
        await down.waitFor({ state: "hidden" });
        assert.ok(await left() < 4);
        // (and one can go on writing at once)
        assert.equal(await page.evaluate(() => document.activeElement?.tagName), "TEXTAREA");
        // What the user says is always seen.
        await up();
        await down.waitFor();
        await t.write(`${"!busy 20\n".repeat(7)}!say You're welcome.`);
        await down.waitFor({ state: "hidden" });
        await page.waitForSelector(".msg.it >> text=You're welcome.");
        await t.idle("boo");
        assert.ok(await left() < 4);
        // (something in there that's opened makes it longer, without any scrolling)
        await page.click("details.did summary");
        await down.click();
        await down.waitFor({ state: "hidden" });
        assert.ok(await left() < 4);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("whoever's written to stands on the box, or peeks from behind it once it's dropped there; and has the face that goes with its words", async () => {
    const t = await start(), { page } = t;
    try {
        const boo = await t.call("hatch", { name: "Boo", species: "obol", coat: "taupe" }), say = (text: string, mood?: string): string => `!tool say ${JSON.stringify({ text, mood })}`;
        await page.click(`.row[data-id="${boo}"]`);
        await t.write([say("One.", "proud"), say("Two.", "proud"), say("Three."), say("Four.", "sad")].join("\n"));
        await page.waitForSelector(".msg.named >> text=Four.");
        await t.idle(boo);
        // (one that goes on with the same face doesn't show it again)
        const faces = await page.locator(".msg.named").evaluateAll((all) => all.map((el) => el.querySelector<HTMLImageElement>(".tile img")?.src ?? ""));
        assert.deepEqual(faces.map(Boolean), [true, false, false, true]);
        assert.notEqual(faces[0], faces[3]);
        assert.equal(await page.locator(".msg.named .tile").first().evaluate((el) => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");

        // Its feet are on the box, it's in front of nothing that's said, and what goes on is written next to it.
        const at = (sel: string): Promise<{ x: number; y: number; width: number; height: number }> => page.locator(sel).first().boundingBox().then((b) => b!);
        const [it, box, line, last] = [await at(".perch .body-grab"), await at(".composer"), await at(".now-line"), await at(".msg.named:has-text('Four.') .msg-main")];
        assert.ok(Math.abs(it.y + it.height - box.y) < 8, `${it.y + it.height} on ${box.y}`);
        assert.ok(it.x + it.width <= line.x + 3 && it.x + it.width < last.x + 20 && last.y + last.height < it.y, JSON.stringify({ it, line, last }));

        // A click pets it, and it's still there.
        const drawn = (): Promise<string> => page.locator(".perch canvas").evaluate((c) => (c as HTMLCanvasElement).toDataURL()), mine = { x: it.x + it.width / 2, y: it.y + it.height / 2 };
        const reds = (): Promise<number> => page.locator(".perch canvas").evaluate((c) => { const d = (c as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, 80, 76).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i]! > 190 && d[i + 1]! < 80 && d[i + 2]! < 120) n++; return n; });
        assert.equal(await reds(), 0);
        await page.mouse.click(mine.x, mine.y);
        await until(async () => await reds() > 10);
        assert.equal(await page.evaluate(() => document.activeElement?.tagName), "TEXTAREA", "what's typed next goes where it did");
        await until(async () => await reds() === 0);
        assert.equal((await t.call("snapshot")).settings.perch, "up");

        // In the hand, the box says that it can hide there. Dropped anywhere else, it's back where it stood.
        const carry = async (x: number, y: number, from = mine): Promise<void> => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(x, y, { steps: 5 }); await page.waitForSelector(".hand .body canvas"); };
        await carry(mine.x + 200, mine.y - 60);
        await page.waitForSelector(".composer.may-hide:not(.takes) >> text=Hide here");
        assert.equal(await page.locator(".perch.peeks .ghost canvas").count(), 1);
        await page.mouse.up();
        await page.waitForSelector(".hide-here", { state: "detached" });
        assert.ok(Math.abs((await at(".perch .body-grab")).y - it.y) < 2 && await page.locator(".perch.peeks, .ghost, .may-hide").count() === 0);

        // Dropped there, it only looks over the edge: what's under that isn't in front of the box. It doesn't move there.
        const peeking = async (): Promise<void> => { await t.has((all) => all.settings.perch === "peeks"); await until(async () => { const { y } = await at(".perch.peeks .body-grab"); return y < box.y - 12 && y > it.y + 20; }); };
        const stands = async (): Promise<void> => { await t.has((all) => all.settings.perch === "up"); await until(async () => await page.locator(".perch.peeks").count() === 0 && Math.abs((await at(".perch .body-grab")).y - it.y) < 2); };
        await carry(mine.x + 200, box.y + box.height / 2);
        await page.waitForSelector(".composer.takes");
        await page.mouse.up();
        await peeking();
        assert.equal(await page.locator(".takes, .may-hide, .ghost, .hand").count(), 0);
        assert.ok(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)!.closest(".composer"), { x: mine.x, y: box.y + 6 }));
        const first = await drawn();
        for (let i = 0; i < 12; i++) { await page.waitForTimeout(100); assert.equal(await drawn(), first); }

        // A click brings it back, and so does pulling it out. Dropped on the box again, it stays behind it.
        const head = { x: mine.x, y: box.y - 9 };
        await page.mouse.click(head.x, head.y);
        await stands();
        await t.call("set", { perch: "peeks" });
        await peeking();
        await carry(mine.x + 200, box.y + box.height / 2, head);
        assert.equal(await page.locator(".may-hide, .takes").count(), 0);
        await page.mouse.up();
        await page.waitForSelector(".hand", { state: "detached" });
        await peeking();
        await carry(mine.x + 200, mine.y - 60, head);
        await page.mouse.up();
        await stands();

        // The same from its menu. In the settings, it can also be gone, and then the menu brings it back.
        await page.click(".perch .body-grab", { button: "right" });
        await page.click(".menu-item:has-text('Hide mascot')");
        await t.has((all) => all.settings.perch === "peeks");
        await t.call("set", { perch: "off" });
        await page.waitForSelector(".perch .body", { state: "detached" });
        assert.equal((await at(".now-line")).x, box.x, "nothing makes room for it any more");
        await page.click('.head [aria-label="More"]');
        await page.click(".menu-item:has-text('Show mascot')");
        await page.waitForSelector(".perch:not(.peeks) .body canvas");
        // (a chat has no portraits, and nobody stands there)
        assert.equal(await page.locator(".perch").count(), 1);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("while it's at its turn, all that it has done so far can be seen, and all of what it's doing", async () => {
    const t = await start(), { page } = t, long = `echo ${"cakes and more ".repeat(16).trim()}`;
    try {
        const texts = (sel: string): Promise<string[]> => page.locator(sel).allInnerTexts();
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await t.write(`!sh echo one\n!busy 1500\n!sh ${long}\n!busy 2500\n!say The first part.\n!sh echo three\n!busy 2500\n!say There.`);
        // One thing is said as it is: there's nothing to open. The same goes for what it's doing, when all of that is there.
        await page.waitForSelector(".now-what >> text=Wait a little");
        assert.ok(await page.locator(".now-what").isDisabled());
        assert.deepEqual(await texts(".going .did"), ["Running echo one"]);
        assert.equal(await page.locator(".did summary, .did .icon").count(), 0);
        // With more of them it's a list, that stays open while it gets longer, and once it's part of what's said.
        await page.click(".going summary >> text=Did 3 things");
        assert.deepEqual(await texts(".going li"), ["Running echo one", "Wait a little", `Running ${long}`]);
        await page.waitForSelector(".msg.it >> text=The first part.");
        await page.waitForSelector(".going >> text=/^Running echo three$/");
        assert.deepEqual(await page.locator("details.did").evaluateAll((all) => all.map((d) => [(d as HTMLDetailsElement).open, d.querySelectorAll("li").length, !!d.closest(".going")])), [[true, 4, false]]);
        await page.waitForSelector(".msg.it >> text=There.");
        await t.idle("boo");
        assert.equal(await page.locator(".going").count(), 0);
        assert.deepEqual(await texts(".msg.it.named"), await (async () => { await page.reload(); await page.waitForSelector(".msg.it >> text=There."); await page.click("details.did summary"); return texts(".msg.it.named"); })(), "it's the same when it's drawn anew");

        // What it's doing has one line. All of it is a click away, and stays that way.
        const what = page.locator(".now-what"), cut = (): Promise<boolean> => what.evaluate((el) => el.scrollWidth > el.clientWidth);
        await t.write(`!sh node -e "setTimeout(() => {}, 4000)" ${long}`);
        await what.waitFor();
        assert.ok(await cut() && await what.isEnabled());
        const { height } = (await what.boundingBox())!;
        await what.click();
        assert.ok(!await cut() && (await what.boundingBox())!.height > 1.8 * height);
        assert.match((await what.getAttribute("title"))!, /and more$/);
        await what.click();
        assert.ok(await cut(), "and back");
        await t.idle("boo");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("how full its context is, next to the button: a ring, and what that means under the mouse", async () => {
    const t = await start(), { page } = t, ring = page.locator(".composer .ring"), tip = ring.locator(".ring-tip");
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        await t.write("!say Hi.");
        await t.idle("boo");
        assert.ok(!await ring.isVisible(), "nobody knows yet");
        await t.write("!context 179000");
        await ring.waitFor();
        const part = async (): Promise<number> => parseFloat((await ring.locator(".part").getAttribute("stroke-dasharray"))!);
        assert.ok(Math.abs(await part() - 48.8) < 0.1, String(await part()));
        assert.ok(!await tip.isVisible());
        await ring.hover();
        await tip.waitFor();
        assert.equal((await tip.innerText()).replace(/\n+/g, "\n"), "Context\n179k of 1M tokens\nSummed up at about 367k");
        const [box, about] = [(await page.locator(".composer").boundingBox())!, (await tip.boundingBox())!];
        assert.ok(about.y + about.height <= box.y + box.height && about.x + about.width <= box.x + box.width + 1, "none of it is outside of the window");
        assert.equal(await page.locator(".ring.nearly").count(), 0);
        await t.idle("boo");
        await t.write("!context 330000");
        await page.waitForSelector(".ring.nearly");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what it has left going in the background is shown under what it said, until that's over", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await page.click('.row[data-id="boo"]');
        // (some programs only say that something goes on)
        await t.write("!later 2500\n!say Something goes on.");
        await page.waitForSelector(".now-behind >> text=/^Working in the background$/");
        await page.waitForSelector(".now-behind", { state: "detached" });
        await t.idle("boo");
        await t.write("!later 2500 Counting the cakes\n!later 0 Baking\n!later 0 Cooling\n!say I'll tell you.");
        await page.waitForSelector(".now-behind >> text=In the background: Counting the cakes · Baking · 1 more");
        assert.equal(await page.locator(".now-behind").getAttribute("title"), "Counting the cakes\nBaking\nCooling");
        await page.waitForSelector(".now-behind >> text=/^In the background: Baking · Cooling$/");
        await t.call("stop", "boo");
        await page.waitForSelector(".now-behind", { state: "detached" });
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a file shows what would change, and what's blocked can be allowed in the user's own words", async () => {
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Obol" });
        await page.click('.row[data-id="obol"]');
        await t.write("!write list.txt milk <b>and</b> eggs");
        await page.waitForSelector(".ask-change .in");
        assert.equal(await page.textContent(".ask-change .in"), "milk <b>and</b> eggs");
        await page.click(".ask-card >> text=Allow");
        await t.idle("obol");
        await t.write("!block git push --force");
        await page.click(".msg.blocked >> text=Allow it");
        assert.equal(await page.inputValue(".composer textarea"), "You may do this, once: run a command, `git push --force`");
        await page.press(".composer textarea", "Enter");
        await t.until(() => t.entries("Obol").some((e) => e.got?.startsWith("You may do this, once")));
        assert.equal(await page.locator(".msg.blocked .wake").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a folder it doesn't know: the question is the user's, whatever is typed in the meantime", async () => {
    const t = await start({ trust: "asks" }), { page } = t, work = path.join(t.home, "work");
    fs.mkdirSync(work);
    try {
        await t.call("hatch", { name: "Inky", folder: work });
        await page.click('.row[data-id="inky"]');
        await page.waitForSelector(".begin.asleep");
        await t.write("!say Here");
        await page.waitForSelector(".ask-card >> text=Trust");
        assert.equal(await page.locator(".msg.it").count(), 0);
        assert.equal(await page.locator(".msg.you.waits").count(), 1);
        await page.click(".ask-buttons >> text=Trust");
        await page.waitForSelector(".msg.it >> text=Here");
        await t.idle("inky");
        assert.equal(await page.locator(".msg.you.waits").count(), 0);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("what's clicked stays there until the button is let go, whatever changes meanwhile; and what has the keyboard keeps it", async () => {
    const t = await start(), { page } = t;
    try {
        const boo = await t.call("hatch", { name: "Boo", job: "Plants" }) as string, pip = await t.call("hatch", { name: "Pip", job: "Dinner" }) as string, row = page.locator(`.row[data-id="${boo}"]`), whose = (name: string) => page.waitForSelector(`.row.here >> text=${name}`, { timeout: 3000 });
        const under = async (job: string): Promise<void> => { await page.mouse.down(); await t.call("change", boo, { job }); await page.waitForTimeout(120); await page.mouse.up(); };
        await page.click(`.row[data-id="${pip}"]`);
        await whose("Pip");
        await row.hover();
        await under("The garden");
        await whose("Boo");
        await page.waitForSelector(`.row[data-id="${boo}"][title="The garden"]`, { timeout: 3000 });
        // It's at work, and has just begun something else when it's told to stop.
        await t.call("write", boo, "!busy 20000");
        const stop = page.locator(".now-line button", { hasText: "Stop" });
        await stop.focus();
        await t.call("change", boo, { job: "The balcony" });
        await row.waitFor();
        await page.waitForTimeout(120);
        assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Stop");
        await stop.hover();
        await under("The terrace");
        await t.idle(boo);
        // The same in the list, with the keyboard only.
        await row.focus();
        await t.call("change", boo, { job: "The roof" });
        await row.locator(".row-pic").waitFor();
        await page.waitForTimeout(120);
        assert.equal(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.id), boo);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
