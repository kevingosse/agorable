// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The library of servers with tools, in the window: what a website gives one goes into a box, and the user says who has it, signs in,
// or adds the key that it wants.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import type { Page } from "playwright-core";
import { serves } from "../pretend-mcp.ts";
import { folder, inFiles } from "../help.ts";
import { leave, toSettings, start } from "./help.ts";

type T = Awaited<ReturnType<typeof start>>;
const ALONE = path.join(import.meta.dirname, "..", "pretend-mcp.ts"), RUNS = `"${process.execPath}" "${ALONE}"`, BOX = 'textarea[aria-label="Another server"]';
const library = async (page: Page): Promise<void> => { await toSettings(page, "servers"); };
const row = (id: string): string => `.prov[data-id="${id}"]`;
const on = (page: Page, inside: string): Promise<string[]> => page.locator(`${inside} .chip.on`).allInnerTexts();
/** As when it's pasted, without touching what's on the clipboard of whoever runs this. */
const paste = (page: Page, text: string): Promise<void> => page.evaluate(([box, text]) => {
    const el = document.querySelector<HTMLTextAreaElement>(box!)!, data = new DataTransfer();
    data.setData("text/plain", text!);
    if (el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))) el.setRangeText(text!, el.selectionStart, el.selectionEnd, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
}, [BOX, text]);
/** What the browser would have opened: it's never the one of whoever runs this. */
const browser = async (t: T): Promise<() => Promise<string>> => {
    await t.app.evaluate(({ shell }) => { (globalThis as any).opened = []; shell.openExternal = async (u: string) => { (globalThis as any).opened.push(u); }; });
    return () => t.until(async () => (await t.app.evaluate(() => (globalThis as any).opened as string[])).pop());
};

suite("servers with tools", { concurrency: 3 }, () => {

test("an address is pasted, the user says who it's for and signs in, and it's used from then on", async () => {
    await using linear = await serves({ signs: {} });
    const t = await start(), { page } = t;
    try {
        const opened = await browser(t);
        for (const name of ["Boo", "Fern"]) await t.call("hatch", { name });
        await library(page);
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Another server");
        await paste(page, `  ${linear.at}\n`);
        // (nobody knows yet what it's called)
        await page.fill('input[aria-label="Name"]', "Linear");
        await page.click('.sheet .chips >> text="Boo"');
        await page.click('.sheet-foot >> text="Add"');
        await page.waitForSelector(`${row("linear")} .prov-is:text-is("Not signed in")`);
        assert.equal(await page.getAttribute(`${row("linear")} .mcp-who`, "title"), "Boo has it");
        await page.click(`${row("linear")} >> text="Sign in"`);
        await page.waitForSelector(`${row("linear")} >> text="Go on in your browser"`);
        const at = new URL(await opened());
        assert.deepEqual([at.origin, at.searchParams.get("code_challenge_method"), at.searchParams.get("resource")], [linear.root, "S256", linear.at]);
        assert.match(await (await fetch(at)).text(), /Agorable/);
        await page.waitForSelector(`${row("linear")} .prov-is.fine:text-is("Signed in")`);
        assert.equal(await page.getAttribute(`${row("linear")} .prov-is`, "title"), "echo, slow, env, count");
        await leave(page);
        // (Boo has it, and on their page it's switched on)
        await page.click('.row[data-id="boo"]');
        await page.click(".head >> text=About");
        await page.waitForSelector(".its-servers .chip.on");
        assert.deepEqual(await on(page, ".its-servers"), ["Linear", "claude.ai connectors"]);
        await t.write(`!use linear echo ${JSON.stringify({ text: "Three are open." })}`);
        assert.equal((await t.until(() => t.entries().find((e) => e.used)))!.text, "Echo: Three are open.");
        // (switched off again with one click, and gone after that)
        await t.idle("boo");
        await page.click('.its-servers .chip:text-is("Linear")');
        await t.has((all) => !all.assistants.find((x: { id: string }) => x.id === "boo").servers.length);
        assert.deepEqual(await on(page, ".its-servers"), ["claude.ai connectors"]);
        // (out of the library, somebody who has it is named first)
        await page.click('.its-servers .chip:text-is("Linear")');
        await page.click('.its-servers .chip:text-is("Add…")');
        await page.click('[aria-label="More about Linear"]');
        await page.click('.menu-item:has-text("Remove")');
        await page.waitForSelector('.sheet >> text="Boo won\'t have it any more."');
        await page.click('.sheet-foot >> text="Remove"');
        await page.waitForSelector(row("linear"), { state: "detached" });
        await t.has((all) => !all.servers.length && !all.assistants.some((x: { servers: string[] }) => x.servers.length));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a piece of settings, with a key that's locked up, and one that's still to be added", async () => {
    await using shop = await serves({ key: "s3cret-of-the-shop" });
    const t = await start(), { page } = t;
    try {
        await t.call("hatch", { name: "Boo" });
        await library(page);
        // (as websites have it: where the key goes, it says so)
        await paste(page, JSON.stringify({ mcpServers: { shop: { type: "http", url: shop.at, headers: { Authorization: "Bearer YOUR_API_KEY" } } } }, null, 2));
        await page.waitForSelector('h2:text-is("New MCP server")');
        assert.deepEqual(await page.locator(".mcp-with input").evaluateAll((all) => all.map((el) => [(el as HTMLInputElement).value, (el as HTMLInputElement).type])), [["Authorization", "text"], ["", "password"]]);
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Authorization");
        // (whoever is alone here gets it)
        assert.deepEqual(await on(page, ".sheet"), ["Boo"]);
        // (not now)
        await page.click('.sheet-foot >> text="Add"');
        await page.click(`${row("shop")} >> text="Add a key…"`);
        await page.waitForSelector('h2:text-is("shop")');
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Authorization");
        // (as when it's copied from where only dots are shown)
        await page.keyboard.type("Bearer sk-••••");
        await page.keyboard.press("Enter");
        await page.waitForSelector('.sheet .wrong:has-text("There\'s a “•” in Authorization")');
        await page.fill('input[aria-label="Authorization"]', "Bearer wrong");
        await page.keyboard.press("Enter");
        await page.waitForSelector(`${row("shop")} .prov-more`);
        assert.equal(await page.innerText(`${row("shop")} .prov-is`), "Needs a key");
        await page.click(`${row("shop")} >> text="Add a key…"`);
        // (nobody is shown what's locked up, and what's left alone stays)
        assert.deepEqual(await page.locator('input[aria-label="Authorization"]').evaluate((el: HTMLInputElement) => [el.value, el.placeholder]), ["", "••••••••"]);
        await page.fill('input[aria-label="Authorization"]', "Bearer s3cret-of-the-shop");
        await page.press('input[aria-label="Authorization"]', "Enter");
        await page.waitForSelector(`${row("shop")} .prov-is.fine:text-is("4 tools")`);
        await page.click(`${row("shop")} .mcp-who`);
        await page.fill('input[aria-label="Name"]', "The shop");
        await page.click('.sheet .chips >> text="Chats"');
        await page.click('.sheet-foot >> text="Save"');
        await page.waitForSelector(`${row("shop")} .prov-is.fine`);
        assert.equal(await page.getAttribute(`${row("shop")} .mcp-who`, "title"), "Boo and chats have it");
        const { servers } = await t.call("snapshot");
        assert.deepEqual([servers[0].name, servers[0].with, servers[0].lacks], ["The shop", { Authorization: null }, []]);
        // (the system has locked it up)
        const all = inFiles(t.home), all64 = Buffer.from("Bearer s3cret-of-the-shop").toString("base64");
        for (const secret of ["s3cret-of-the-shop", all64]) assert.ok(!all.includes(secret) && !JSON.stringify(await t.call("snapshot")).includes(secret));
        // what's said to it has the key
        await leave(page);
        await page.click('.row[data-id="boo"]');
        await t.write(`!use shop echo ${JSON.stringify({ text: "Two cakes." })}`);
        assert.equal((await t.until(() => t.entries().find((e) => e.used)))!.text, "Echo: Two cakes.");
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("a key that's a part of an address, or of a command", async () => {
    const KEY = "a8f5f167f44f4964e6c998dee827110c", OTHER = "3f2a9c1e-7b4d-4e8a-9f0c-1d2e3f4a5b6c";
    await using shop = await serves({ key: KEY });
    const t = await start(), { page } = t, keys = (): Promise<unknown[]> => page.locator(".mcp-with").evaluateAll((all) => all.map((el) => [...[...el.querySelectorAll("input")].map((x) => (x.type === "password" ? x.value || x.placeholder : `${x.value}${x.readOnly ? "!" : ""}`)), el.querySelectorAll("button").length]));
    try {
        await t.call("hatch", { name: "Boo" });
        await library(page);
        await paste(page, `${shop.at}?key=${KEY}&shelf=3`);
        // (it's taken out of there before anybody sees it, and it's called what it's called in there)
        await page.waitForSelector('h2:text-is("New MCP server")');
        assert.deepEqual([await page.inputValue('input[aria-label="Address"]'), await keys()], [`${shop.at}?key=\${key}&shelf=3`, [["key!", KEY, 1]]]);
        await page.fill('input[aria-label="Name"]', "Shop");
        await page.click('.sheet-foot >> text="Add"');
        await page.waitForSelector(`${row("shop")} .prov-is.fine:text-is("4 tools")`);
        // (and so is another one that's typed in its place)
        await page.click(`${row("shop")} .mcp-who`);
        assert.deepEqual(await keys(), [["key!", "••••••••", 1]]);
        await page.fill('input[aria-label="Address"]', `${shop.at}?shelf=3&api_key=${OTHER}`);
        await page.locator('input[aria-label="Address"]').blur();
        assert.deepEqual([await page.inputValue('input[aria-label="Address"]'), await keys()], [`${shop.at}?shelf=3&api_key=\${api_key}`, [["api_key!", OTHER, 1]]]);
        // (that's only known once it's left, and somebody may be done before that)
        await page.fill('input[aria-label="Address"]', `${shop.at}?key=${KEY}`);
        await page.press('input[aria-label="Address"]', "Enter");
        await page.waitForSelector(`${row("shop")} .prov-is.fine:text-is("4 tools")`);
        assert.deepEqual((await t.call("snapshot")).servers.map((s: { at: string; with: object }) => [s.at, s.with]), [[`${shop.at}?key=\${key}`, { key: null }]]);
        // a command, with what stands there on its website for what only they have
        await page.fill(BOX, `${RUNS} --token <your token>`);
        await page.press(BOX, "Enter");
        await page.waitForSelector('h2:text-is("New MCP server")');
        assert.deepEqual([(await page.inputValue('textarea[aria-label="Runs"]')).endsWith(" --token ${token}"), await keys()], [true, [["token!", "Needed", 1]]]);
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "token");
        await page.fill('input[aria-label="token"]', OTHER);
        await page.fill('input[aria-label="Name"]', "Here");
        await page.click('.sheet-foot >> text="Add"');
        await page.waitForSelector(`${row("here")} .prov-is.fine:text-is("4 tools")`);
        assert.match(await page.innerText(`${row("here")} .prov-head small`), / --token …$/);
        for (const key of [KEY, OTHER]) assert.ok(!inFiles(t.home).includes(key) && !JSON.stringify(await t.call("snapshot")).includes(key));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("one that's started with a command, several at once, and what can't be read", async () => {
    const t = await start(), { page } = t;
    try {
        for (const name of ["Boo", "Fern", "Pixel", "Milo", "Owl"]) await t.call("hatch", { name });
        await library(page);
        const next = page.locator('.mcp-go >> text="Next"');
        assert.equal(await next.isVisible(), false);
        await page.fill(BOX, '{ "mcpServers": { "notes": { "command": ');
        await next.click();
        assert.match(await page.innerText(".mcp-go .wrong"), /\w/);
        await page.fill(BOX, "");
        assert.equal(await page.innerText(".mcp-go .wrong"), "");
        const [node, file] = [process.execPath, ALONE].map((x) => JSON.stringify(x));
        await paste(page, `{ "mcpServers": { "notes": { "command": ${node}, "args": [${file}], "env": { "NOTES_ROOT": "here", "NOTES_KEY": "k-123456789" } }, "ends": { "command": ${node}, "args": [${file}, "ends"] } } }`);
        await page.waitForSelector(".mcp-go ~ .prov-add .prov-new >> nth=1");
        assert.deepEqual(await page.locator(".prov-new:not(.mcp-theirs) b").allInnerTexts(), ["notes", "ends"]);
        await page.click('.prov-new:has-text("notes")');
        assert.equal(await page.inputValue('textarea[aria-label="Runs"]'), RUNS.replaceAll(/"([^" ]+)"/g, "$1"));
        // (what looks like a key is locked up by itself)
        assert.deepEqual(await page.locator(".mcp-with").evaluateAll((all) => all.map((el) => [...el.querySelectorAll("input")].map((x) => (x.type === "password" ? "locked" : x.value)))), [["NOTES_ROOT", "here"], ["NOTES_KEY", "locked"]]);
        // (one of many gets nothing by itself)
        assert.deepEqual(await on(page, ".sheet"), []);
        for (const name of ["Boo", "Fern", "Pixel", "Milo", "Owl"]) await page.click(`.sheet .chips >> text="${name}"`);
        await page.click('.sheet .chips >> text="New assistants"');
        await page.click('.sheet-foot >> text="Add"');
        await page.waitForSelector(`${row("notes")} .prov-is.fine:text-is("4 tools")`);
        assert.equal(await page.locator(`${row("notes")} .mcp-who .tile`).count(), 3);
        assert.equal(await page.innerText(`${row("notes")} .mcp-who small`), "+2");
        // (whoever comes after that has it too)
        await t.call("hatch", { name: "Nova" });
        await t.has((all) => all.assistants.find((x: { id: string }) => x.id === "nova").servers.includes("notes"));
        // one that doesn't work says why, and is in nobody's way
        await page.fill(BOX, `${RUNS} ends`);
        await page.press(BOX, "Enter");
        await page.fill('input[aria-label="Name"]', "Broken");
        await page.press('input[aria-label="Name"]', "Enter");
        await page.waitForSelector(`${row("broken")} .prov-is:text-is("Doesn't work")`);
        assert.match(await page.innerText(`${row("broken")} .prov-more`), /^It ended by itself \(code 2\): Error: SHOP_KEY is missing$/);
        await page.click(`${row("broken")} >> text="Try again"`);
        await page.waitForSelector(`${row("broken")} .prov-is:text-is("Doesn't work")`);
        await page.click('[aria-label="More about Broken"]');
        // (nobody has it, so there's nothing to ask)
        await page.click('.menu-item:has-text("Remove")');
        await page.waitForSelector(row("broken"), { state: "detached" });
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("an assistant adds one, the user is asked for what it needs, and a folder brings its own", async () => {
    await using shop = await serves({ key: "s3cret-of-the-shop" });
    const t = await start(), { page } = t, work = path.join(t.home, "work");
    try {
        fs.mkdirSync(work);
        fs.writeFileSync(path.join(work, ".mcp.json"), JSON.stringify({ mcpServers: { docs: { command: process.execPath, args: [ALONE] } } }));
        await t.call("hatch", { name: "Boo", folder: work });
        await page.click('.row[data-id="boo"]');
        await page.click(".head >> text=About");
        await page.waitForSelector('.its-servers .still:has-text("docs")');
        await t.write(`!tool change ${JSON.stringify({ what: "settings", to: { servers: { Shop: { at: shop.at, with: { Authorization: null } } } } })}`);
        // (that there are some in its folder is something to say yes to first)
        await page.click('.ask-card:has-text("Trust this folder?") >> text="Trust"');
        await page.waitForSelector(".ask-card .ask-change .in");
        assert.match(await page.innerText(".ask-card .ask-change .in"), /MCP servers: Shop/);
        await page.click(".ask-card >> text=Allow");
        // (right at the one that it's about)
        await page.waitForSelector('h2:text-is("MCP servers")');
        assert.equal(await page.evaluate(() => (document.activeElement as HTMLElement).innerText), "Add a key…");
        await page.keyboard.press("Enter");
        await page.fill('input[aria-label="Authorization"]', "Bearer s3cret-of-the-shop");
        await page.click('.sheet-foot >> text="Save"');
        await page.waitForSelector(`${row("shop")} .prov-is.fine`);
        await page.click('.sheet-foot >> text="Done"');
        await page.waitForSelector(".sheet", { state: "detached" });
        assert.ok(!JSON.stringify(t.entries()).includes("s3cret-of-the-shop"));
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

test("those that they have in their programs are offered there, picked, and brought over; and what comes with the account is a switch", async () => {
    const mine = path.join(folder(), "mine"), other = path.join(folder(), ".codex"), one = (n: number): object => ({ command: process.execPath, args: [ALONE, String(n)], env: { NOTES_TOKEN: "sk-abc123def456ghi789" } });
    for (const dir of [mine, other]) fs.mkdirSync(dir);
    fs.writeFileSync(path.join(mine, ".claude.json"), JSON.stringify({ mcpServers: { notes: one(1), tasks: one(2) }, projects: { [mine]: { mcpServers: { shop: one(3) } } } }));
    fs.writeFileSync(path.join(other, "config.toml"), `[mcp_servers.figma]\ncommand = '${process.execPath}'\nargs = ['${ALONE}', "4"]\n`);
    const t = await start({ env: { CLAUDE_CONFIG_DIR: mine } }), { page } = t, found = page.locator(".mcp-one-found"), names = (only = ""): Promise<string[]> => page.locator(`.mcp-one-found${only} b`).allInnerTexts(), PICKED = '[aria-checked="true"]';
    try {
        for (const name of ["Boo", "Fern"]) await t.call("hatch", { name });
        await toSettings(page, "providers");
        assert.equal(await page.locator(".prov-offer > span").innerText(), "Your own Claude Code has 2 MCP servers: notes and tasks");
        await page.click('.prov-offer >> text="Add…"');
        await found.first().waitFor();
        assert.deepEqual([await names(), await names(PICKED), await on(page, ".sheet")], [["notes", "tasks", "shop"], ["notes", "tasks"], ["Boo", "Fern", "New assistants", "Chats"]], "the one that's only for a folder isn't for everybody");
        // (one more place to look in)
        await t.app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as never; }, other);
        await page.click('.sheet >> text="Another folder…"');
        await found.nth(3).waitFor();
        assert.deepEqual(await names(PICKED), ["notes", "tasks", "figma"]);
        await found.filter({ hasText: "tasks" }).click();
        await page.click('.sheet .chip:text-is("Fern")');
        await page.click('.sheet .chip:text-is("Chats")');
        await page.click('.sheet-foot >> text="Add 2"');
        await t.has((all) => all.servers.length === 2 && all.servers.every((s: { tools: unknown }) => s.tools));
        const all = await t.call("snapshot");
        assert.deepEqual([all.servers.map((s: { name: string; with: object; fresh: boolean; chats: boolean }) => [s.name, s.with, s.fresh, s.chats]), all.assistants.map((x: { servers: string[] }) => x.servers), all.settings.declined.length], [[["notes", { NOTES_TOKEN: null }, true, false], ["figma", {}, true, false]], [["notes", "figma"], []], 1]);
        await page.locator(".prov-offer").waitFor({ state: "detached" });
        await page.click('.tab[data-id="servers"]');
        // (what they've left out is still there to be had)
        await page.waitForSelector('.mcp-theirs small:text-is("tasks and shop")');
        await leave(page);
        await page.click('.row[data-id="boo"]');
        await page.click(".head >> text=About");
        await page.waitForSelector(".its-servers .chip.on");
        assert.deepEqual(await on(page, ".its-servers"), ["notes", "figma", "claude.ai connectors"]);
        await page.click('.its-servers .chip:text-is("claude.ai connectors")');
        await t.has((all) => !all.assistants.find((x: { id: string }) => x.id === "boo").connectors);
        assert.deepEqual([await on(page, ".its-servers"), t.errors], [["notes", "figma"], []]);
    } finally { await t.close(); }
});

test("one that only lets in apps that it knows", async () => {
    await using forge = await serves({ signs: { register: false } });
    const t = await start(), { page } = t;
    try {
        const opened = await browser(t);
        await t.call("hatch", { name: "Boo" });
        await library(page);
        await page.fill(BOX, forge.at);
        await page.click('.mcp-go >> text="Next"');
        await page.fill('input[aria-label="Name"]', "Forge");
        await page.press('input[aria-label="Name"]', "Enter");
        await page.click(`${row("forge")} >> text="Sign in"`);
        // (they may have said yes there meanwhile to what it is)
        await page.waitForSelector(`${row("forge")} >> text="Add it…"`);
        await page.click('[aria-label="More about Forge"]');
        await page.click('.menu-item:has-text("Sign in")');
        await page.waitForSelector(`${row("forge")} .prov-is:text-is("Needs a client ID")`);
        await page.click(`${row("forge")} >> text="Add it…"`);
        assert.match(await page.innerText(".mcp-back"), /http:\/\/localhost:\d+\/callback/);
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Client ID");
        await page.fill('input[aria-label="Client ID"]', "mine");
        await page.fill('input[aria-label="Client secret"]', "s");
        await page.click('.sheet-foot >> text="Save"');
        await page.click(`${row("forge")} >> text="Sign in"`);
        await fetch(await opened());
        await page.waitForSelector(`${row("forge")} .prov-is.fine:text-is("Signed in")`);
        // (an assistant wants something that they haven't agreed to)
        forge.is.signs!.more = "write";
        await t.call("write", "boo", '!use forge echo {"text":"Hi"}');
        await page.waitForSelector(`${row("forge")} .prov-more:has-text("you haven't agreed to")`);
        assert.equal(await page.innerText(`${row("forge")} .prov-is.fine`), "Signed in");
        await page.click(`${row("forge")} >> text="Sign in again"`);
        await t.until(async () => (await opened()).includes("write"));
        await fetch(await opened());
        await page.waitForSelector(`${row("forge")} .prov-more`, { state: "detached" });
        await page.waitForSelector(`${row("forge")} .prov-is.fine:text-is("Signed in")`);
        await page.click('[aria-label="More about Forge"]');
        await page.click('.menu-item:has-text("Sign out")');
        await page.waitForSelector(`${row("forge")} .prov-is:text-is("Not signed in")`);
        assert.deepEqual(t.errors, []);
    } finally { await t.close(); }
});

});
