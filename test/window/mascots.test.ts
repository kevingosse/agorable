// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Bodies and places that extensions bring, as they're seen: in the offer, where one chooses, on whoever wears them, and in the
// picture that whoever draws one looks at.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import type { Page } from "playwright-core";
import { fromGuide } from "../help.ts";
import { start } from "./help.ts";

type T = Awaited<ReturnType<typeof start>>;
const ORANGE = "#E07B39", ARCTIC = "#E9EEF5";
/** Whether something of that colour is in what's drawn there: pictures and canvases. */
const hasColor = ([at, color, wanted]: [string, string, boolean]): boolean => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    return wanted === [...document.querySelectorAll<HTMLImageElement | HTMLCanvasElement>(at)].some((el) => {
        const c = document.createElement("canvas"), pen = c.getContext("2d")!, wide = c.width = "naturalWidth" in el ? el.naturalWidth : el.width, high = c.height = "naturalHeight" in el ? el.naturalHeight : el.height;
        if (!wide || !high) return false;
        pen.drawImage(el, 0, 0);
        const d = pen.getImageData(0, 0, wide, high).data;
        for (let i = 0; i < d.length; i += 4) if (d[i] === r && d[i + 1] === g && d[i + 2] === b && d[i + 3] === 255) return true;
        return false;
    });
};
const shows = (p: Page, at: string, color: string): Promise<unknown> => p.waitForFunction(hasColor, [at, color, true] as [string, string, boolean]);
const hides = (p: Page, at: string, color: string): Promise<unknown> => p.waitForFunction(hasColor, [at, color, false] as [string, string, boolean]);
const until = async <X>(t: T, what: () => Promise<X>, name: string): Promise<NonNullable<X>> => { for (const end = Date.now() + 25_000; Date.now() < end; await t.page.waitForTimeout(40)) { const x = await what(); if (x) return x; } throw new Error(`Never: ${name}`); };
const known = (t: T, id: string) => until(t, async () => (await t.call("snapshot")).extensions.find((x: { id: string }) => x.id === id), id);

suite("mascots in the window", { concurrency: 3 }, () => {

test("they're seen alive before one says yes, and chosen after; and when it's off, its wearer has another one", async () => {
    const t = await start(), p = t.page, row = '.row[data-id="boo"] .face', card = '.card [aria-label="Edit"]';
    try {
        await t.call("hatch", { name: "Boo", species: "inky", coat: "royal" });
        fromGuide(t.home, "woodland");
        await t.call("write", "boo", "!sh agorable offer woodland");
        await p.click('.row[data-id="boo"]');
        const offer = p.locator(".x-offer");
        assert.match((await offer.locator("header").innerText()).replace(/\s+/g, " "), /Woodland/);
        assert.match(await offer.innerText(), /Nothing/);
        assert.equal(await offer.locator(".x-parade .body canvas").count(), 2, "in both its coats");
        await shows(p, ".x-one:nth-child(1) canvas", ORANGE);
        await shows(p, ".x-one:nth-child(2) canvas", ARCTIC);
        const choose = async (): Promise<string[]> => { if (!(await p.locator(card).count())) await p.click('.head [aria-pressed="false"]'); await p.click(card); return p.locator(".sheet .dress:not(.another)").evaluateAll((all) => all.map((x) => (x as HTMLElement).title)); };
        assert.ok(!(await choose()).includes("Fox"), "it isn't there before");
        await p.keyboard.press("Escape");
        await offer.locator('button:text-is("Turn on")').click();
        await until(t, async () => (await known(t, "woodland")).on, "it's on");
        assert.ok((await choose()).includes("Fox"));
        await p.click('.sheet .dress[title="Fox"]');
        await p.click('.sheet .coat[title="arctic"]');
        await shows(p, ".sheet .dress-stage img, .sheet .dress-stage canvas", ARCTIC);
        await p.click('.sheet button:text-is("Save")');
        await shows(p, row, ARCTIC);
        assert.deepEqual(await t.call("snapshot").then((s) => { const b = s.assistants[0]; return [b.species, b.coat]; }), ["x:woodland:fox", "arctic"]);

        // what's changed in its file is there at once, on whoever wears it
        const file = path.join(t.home, "extensions/woodland/fox.json"), was = fs.readFileSync(file, "utf8");
        fs.writeFileSync(file, was.replace('"B": "#E9EEF5"', '"B": "#12AB34"'));
        await shows(p, row, "#12AB34");
        // what can't be drawn isn't worn, and says why where it's seen
        fs.writeFileSync(file, was.replace('"mouth": [12, 14]', '"mouth": [12, 140]'));
        await until(t, async () => /outside the 24/.test((await known(t, "woodland")).wrong ?? ""), "that's wrong");
        await hides(p, row, "#12AB34");
        fs.writeFileSync(file, was);
        await shows(p, row, ARCTIC);

        // off: somebody else, always the same, until it's on again
        const face = (): Promise<string> => p.locator(row).evaluate((x) => (x as HTMLImageElement).src);
        await t.call("turnExtension", "woodland", false);
        await hides(p, row, ARCTIC);
        const other = await face();
        assert.ok(other.length > 200, "somebody's there");
        await p.reload();
        await p.waitForSelector(row);
        assert.equal(await face(), other);
        // (its form doesn't take its body away from it either)
        await p.click('.row[data-id="boo"]');
        assert.ok(!(await choose()).includes("Fox"));
        await p.fill('.sheet input[aria-label="Name"]', "Boot");
        await p.click('.sheet button:text-is("Save")');
        await until(t, async () => (await t.call("snapshot")).assistants[0].name === "Boot", "its new name");
        await t.turnOn("woodland");
        await shows(p, row, ARCTIC);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a room stands in a place that an extension brought, and stays there without it", async () => {
    const t = await start(), p = t.page;
    try {
        for (const name of ["Boo", "Pip"]) await t.call("hatch", { name });
        await t.call("open", { name: "Garden", members: ["boo", "pip"], view: "place" });
        fromGuide(t.home, "outdoors");
        await t.call("write", "boo", "!sh agorable offer outdoors");
        await p.click('.row[data-id="boo"]');
        assert.match((await p.locator(".x-offer header").innerText()).replace(/\s+/g, " "), /Outdoors/);
        assert.equal(await p.locator(".x-offer .x-places figure").innerText(), "The clearing");
        await shows(p, ".x-offer .x-places canvas", "#D9B889");
        await p.click('.x-offer button:text-is("Turn on")');
        await until(t, async () => (await known(t, "outdoors")).on, "it's on");
        await p.click('.row[data-id="room:garden"]');
        await p.click('.head [title^="Settings"]');
        await p.click('.view-pick:has-text("The clearing")');
        await p.click('.sheet button:text-is("Save")');
        const drawn = await until(t, async () => { const r = (await t.call("snapshot")).rooms[0]; return r.scene !== "square" && r; }, "another picture");
        assert.deepEqual([drawn.drawn.length, drawn.drawn[0].id], [1, drawn.scene]);
        // (the stump is in no other place)
        const stump = (): Promise<unknown> => shows(p, ".pane .scene > canvas", "#D9B889");
        await stump();
        fs.rmSync(path.join(t.home, "extensions/outdoors"), { recursive: true });
        await until(t, async () => !(await t.call("snapshot")).extensions.length, "it's gone");
        await p.click('.row[data-id="boo"]');
        await p.click('.row[data-id="room:garden"]');
        await stump();
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("whoever draws one looks at it, also the moment it's saved, and is told all that's wrong", async () => {
    const t = await start();
    try {
        await t.call("hatch", { name: "Boo" });
        let n = 0;
        const sh = async (command: string) => { const at = n++; await t.call("write", "boo", `!sh ${command}`); return until(t, async () => t.entries("Boo").filter((e) => e.sh)[at], command); };
        const size = (file: string): [number, number] => { const b = fs.readFileSync(file); assert.equal(b.subarray(1, 4).toString(), "PNG"); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
        const has = async (file: string, color: string): Promise<boolean> => {
            await t.page.evaluate(async (url) => { const i = document.querySelector<HTMLImageElement>("#there") ?? document.body.appendChild(Object.assign(new Image(), { id: "there", hidden: true })); i.src = url; await i.decode(); }, `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`);
            return t.page.evaluate(hasColor, ["#there", color, true] as [string, string, boolean]);
        };
        fromGuide(t.home, "woodland");
        fromGuide(t.home, "outdoors");
        const fox = await sh("agorable look woodland"), at = /Here's a picture of fox\.json: (.*\.png)/.exec(fox.out!)?.[1];
        assert.ok(at, `${fox.out}${fox.err}`);
        const [w, high] = size(at);
        assert.ok(Math.abs(w / high - 1000 / 840) < 0.01, `${w} × ${high}`);
        assert.ok(await has(at, ORANGE) && await has(at, ARCTIC), "in both its coats");
        // saved and looked at in the same breath, as a script does: what's seen is what was just saved
        const file = path.join(t.home, "extensions/woodland/fox.json"), was = fs.readFileSync(file, "utf8");
        fs.writeFileSync(path.join(t.home, "next.json"), was.replace(ORANGE, "#12AB34"));
        const copy = `node -e "require('fs').copyFileSync('${path.join(t.home, "next.json").replaceAll("\\", "/")}', '${file.replaceAll("\\", "/")}')"`;
        const next = await sh(`${copy} && agorable look woodland --place fox.json --dark`), dark = /: (.*-dark\.png)/.exec(next.out!)?.[1];
        assert.ok(dark, `${next.out}${next.err}`);
        assert.ok(await has(dark, "#12AB34") && !(await has(dark, ORANGE)));
        fs.writeFileSync(path.join(t.home, "next.json"), was.replace('"name": "Fox",', "").replace('"y": 16', '"y": "high"'));
        const wrong = await sh(`${copy} && agorable look woodland`);
        assert.equal(wrong.code, 1);
        assert.match(wrong.err!, /fox\.json: "name" is missing\.[\s\S]*fox\.json: arms\."y"/);
        // a place, and one that isn't there
        const place = await sh("agorable look outdoors --place clearing.json --width 360"), seen = /: (.*clearing\.png)/.exec(place.out!)?.[1];
        assert.ok(seen, `${place.out}${place.err}`);
        assert.ok(Math.abs(size(seen)[0] / size(seen)[1] - 360 / 400) < 0.01);
        assert.ok(await has(seen, "#D9B889"));
        // one that's larger than any screen is drawn smaller, and all of it is there
        for (let i = 0; i < 3; i++) { const large = await sh("agorable look outdoors --place clearing.json --width 5400 --height 6000"); assert.ok(await has(/: (.*clearing\.png)/.exec(large.out!)![1]!, "#D9B889"), large.out); }
        assert.match((await sh("agorable look outdoors --place wood.json")).err!, /no mascot or place called "wood\.json"\. There's clearing\.json\./);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("it's the same one out on the desktop; and another one is asked for where one chooses", async () => {
    const t = await start(), p = t.page;
    try {
        fromGuide(t.home, "woodland");
        await known(t, "woodland");
        await t.turnOn("woodland");
        await t.call("hatch", { name: "Rusty", species: "x:woodland:fox", coat: "red" });
        await t.call("takeOut", "rusty");
        const out = await until(t, async () => t.app.windows().find((w) => w.url().includes("out.html?who=rusty")), "out on the desktop");
        await out.waitForSelector(".body canvas");
        await shows(out, ".body canvas", ORANGE);
        await t.call("turnExtension", "woodland", false);
        await hides(out, ".body canvas", ORANGE);
        await t.turnOn("woodland");
        await shows(out, ".body canvas", ORANGE);
        await t.call("callBack", "rusty");
        // of whoever wears it, or of a chat when there's nobody yet to ask
        await p.click('.row[data-id="rusty"]');
        await p.click('.head [aria-pressed="false"]');
        await p.click('.card [aria-label="Edit"]');
        await p.click('.sheet .dress.another');
        await p.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.value === "I'd like you to look like ");
        assert.equal(await p.locator(".sheet").count(), 0);
        await p.click('[aria-label="New assistant"], [title="New assistant"]');
        await p.click(".own-idea");
        await p.click('.sheet .dress.another');
        await p.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.value === "Draw me a mascot that looks like ");
        assert.equal(await p.locator(".row.here[data-id=rusty]").count(), 0, "that's in a new chat");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
