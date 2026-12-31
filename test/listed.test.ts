// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Another program to run on, out of the public list: what the list says, how each gets here, and that nothing is run which isn't what
// the user has seen.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { asRunsOn } from "../src/core/acp.ts";
import { entries, levelsOf, versionIn, wayTo } from "../src/core/listed.ts";
import type { News } from "../src/shared/types.ts";
import { agora, folder, until } from "./help.ts";
import { pretendList } from "./pretend-list.ts";

const SHA = "a".repeat(64), on = "linux-x86_64", never = (): null => null;
const one = (id: string, distribution: object, more: object = {}): Record<string, unknown> => ({ id, name: id, description: "", authors: [], distribution, ...more });
const binary = (more: object): object => ({ binary: { [on]: { archive: "https://example.com/it.tar.gz", cmd: "./it", sha256: SHA, ...more } } });

test("what's in the list, without those that Agorable has a way of its own for", () => {
    const all = entries({ agents: [one("zed", {}, { name: "Zed" }), one("claude-acp", {}), one("Bad Id", {}), one("old", {}, { name: "Old (legacy)" }), one("nova", {}, { name: "nova", website: "javascript:alert(1)", repository: "https://example.com/nova", icon: "http://example.com/x.svg", authors: ["A <a@example.com>", "B", 3] }), 7] });
    assert.deepEqual(all.map((e) => [e.id, e.site, e.icon, e.by]), [["nova", "https://example.com/nova", "", "A, B"], ["zed", "https://agentclientprotocol.com/get-started/agents", "", ""]]);
    assert.deepEqual([entries(null), entries({ agents: {} })], [[], []]);
});

test("how each of them gets here", () => {
    const way = (d: object, finds: (name: string) => string | null = never, id = "it") => { const { how, from, command } = wayTo({ id, distribution: d as Record<string, unknown> }, on, finds); return [how, from, command.join(" ")]; };
    assert.deepEqual(way(binary({ args: ["acp"] })), ["download", "example.com", "./.program-aaaaaaaaaaaa/it acp"]);
    assert.deepEqual(way(binary({ args: ["acp"] }), (n) => (n === "it" ? "/usr/bin/it" : null)), ["here", "/usr/bin/it", "it acp"], "the user's own comes first");
    assert.deepEqual(way(binary({ sha256: undefined })), ["site", "", "it"], "nobody could tell whether it's the right file");
    for (const cmd of ["../it", "/bin/it", "in/../../it", "C:\\it.exe"]) assert.equal(way(binary({ cmd }))[0], "site", cmd);
    assert.equal(way(binary({ archive: "http://example.com/it.tar.gz" }))[0], "site");
    assert.equal(way({ binary: { "windows-x86_64": {} } })[0], "site", "not for this kind of computer");
    const npx = { npx: { package: "@it/it@1.2.3", args: ["--acp"], env: { IT: "1" } } };
    assert.deepEqual(way(npx), ["needs", "@it/it@1.2.3", "npx -y @it/it@1.2.3 --acp"]);
    assert.deepEqual(way(npx, (n) => (n === "npx" ? "/usr/bin/npx" : null)), ["gets", "@it/it@1.2.3", "npx -y @it/it@1.2.3 --acp"]);
    assert.deepEqual(way(npx, (n) => (n === "gemini" ? "/usr/bin/gemini" : null), "gemini"), ["here", "/usr/bin/gemini", "gemini --acp"]);
    // What tells one version from another. The user's own is theirs to keep up to date.
    assert.deepEqual(["./.program/it", "./.program-aaaaaaaaaaaa/in/it acp", "npx -y @it/it@1.2.3 --acp", "uvx it==1 -x", "it acp", "./it", "./.programs/it", "npx -y @it/it", "npx it@latest", "npx", ""].map((c) => versionIn(c.split(" "))), [".program", ".program-aaaaaaaaaaaa", "@it/it@1.2.3", "it==1", null, null, null, null, null, null, null]);
    assert.deepEqual(way({ uvx: { package: "it==1", args: ["-x"] } }, (n) => (n === "uvx" ? "/usr/bin/uvx" : null)), ["gets", "it==1", "uvx it==1 -x"]);
});

async function begin(o: Parameters<typeof pretendList>[0] = {}) {
    const list = await pretendList(o), home = folder();
    process.env.AGORABLE_LIST_AT = list.at;
    const t = await agora({ home, env: { PRETEND_ACP: "{}" } });
    return { ...t, list, news: (() => { const all: News[] = []; t.a.on((n) => { all.push(n); }); return all; })(), has: () => fs.readdirSync(path.join(home, "extensions")).filter((f) => !f.endsWith(".md")), [Symbol.asyncDispose]: async () => { list.close(); await t[Symbol.asyncDispose](); } };
}

test("one is downloaded, and an assistant runs on it", async () => {
    await using t = await begin();
    const [x] = await t.a.listed();
    assert.deepEqual([x!.how, x!.by, x!.license, x!.added, x!.from, path.basename(x!.runs.command[0]!, ".cmd")], ["download", "Stella & Co", "MIT", false, new URL(t.list.at).host, "stella"]);
    assert.match(x!.icon, /^data:image\/svg\+xml;base64,/);
    // (the file could have been another one a moment ago: only what the user saw is added)
    await assert.rejects(t.a.addListed("stella", { ...x!.runs, env: { MORE: "1" } }), /Stella runs something else now than what you were shown/);
    assert.deepEqual(t.has(), []);
    await t.a.addListed("stella", x!.runs);
    assert.deepEqual([t.has(), (await t.a.listed())[0]!.added], [["stella"], true]);
    assert.deepEqual(t.news.filter((n) => n.type === "coming").map((n) => n.share).filter((s) => s === 0 || s === 1), [0, 1]);
    assert.ok(!fs.existsSync(path.join(t.home, "extension-data", "stella", "coming")), "nothing is left behind");
    await until(() => t.a.harnesses.some((h) => h.id === "stella" && h.models.length > 1));
    const boo = t.a.hatch({ name: "Boo", harness: "stella" });
    t.a.write(boo, "!say Hello.");
    await until(() => t.lines(boo).some((l) => l.from === boo && l.text === "Hello."));
    await assert.rejects(t.a.addListed("stella", x!.runs), /Stella is there already/);
    // what it writes next to itself isn't a change of the extension
    const { version } = t.a.extensions.list()[0]!;
    fs.writeFileSync(path.join(t.home, "extensions", "stella", `.program-${t.list.sha256.slice(0, 12)}`, "in", "cache"), "x");
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(t.a.extensions.list()[0]!.version, version);
});

test("nothing is kept of what isn't the right file, of what has no program in it, nor of one that's stopped", async () => {
    await using t = await begin({ slow: 5000 });
    const { its, one, binary } = t.list, nothing = async (id: string, why: RegExp): Promise<void> => { const x = (await t.a.listed()).find((l) => l.id === id)!; await assert.rejects(t.a.addListed(id, x.runs), why); assert.deepEqual(t.has(), []); assert.ok(!fs.existsSync(path.join(t.home, "extension-data", id, "coming"))); };
    its.agents = [one("wrong", "Wrong", binary({ sha256: SHA })), one("empty", "Empty", binary({ cmd: "./in/nothing" })), one("gone", "Gone", binary({ archive: t.list.at.replace("registry.json", "gone.zip") })), one("stella", "Stella", binary())];
    its.slow = 0;
    await nothing("wrong", /That isn't the file that it's said to be/);
    await nothing("empty", /There's no nothing in what was downloaded/);
    await nothing("gone", /says 404/);
    its.slow = 20_000;
    const stops = nothing("stella", /It was stopped/);
    await until(() => t.news.some((n) => n.type === "coming" && n.id === "stella"));
    t.a.stopListed("stella");
    await stops;
});

/** Two hours later each time: the list is loaded again. */
let ahead = 0;
async function later<T>(what: () => Promise<T>): Promise<T> { const { now } = Date; ahead += 2 * 3_600_000; Date.now = () => now() + ahead; try { return await what(); } finally { Date.now = now; } }
const json = (file: string): any => JSON.parse(fs.readFileSync(file, "utf8"));

test("another version of one takes its place once the user has seen that, and whoever is awake goes on with the one before", async () => {
    await using t = await begin();
    const stella = async () => (await t.a.listed()).find((l) => l.id === "stella")!, dir = path.join(t.home, "extensions", "stella"), file = path.join(dir, "extension.json"), programs = (): string[] => fs.readdirSync(dir).filter((f) => f.startsWith(".")), first = await stella();
    await t.a.addListed("stella", first.runs);
    const [old] = programs(), boo = t.a.hatch({ name: "Boo", harness: "stella" }), says = async (what: string): Promise<void> => { t.a.write(boo, `!say ${what}`); await until(() => t.lines(boo).some((l) => l.from === boo && l.text === what)); };
    await says("Hello.");
    assert.deepEqual([first.version, first.newer, (await stella()).newer], ["1.0.0", false, false]);
    fs.writeFileSync(file, JSON.stringify({ ...json(file), what: "Mine" }));
    t.list.next();
    const next = await later(stella);
    assert.deepEqual([next.added, next.newer, next.version, next.how, programs()], [true, true, "1.1.0", "download", [old]], "nothing changes by itself");
    await assert.rejects(t.a.addListed("stella", { ...next.runs, env: { MORE: "1" } }), /Stella runs something else now than what you were shown/);
    // What goes wrong leaves it as it is.
    const { its, one, binary } = t.list, good = its.agents;
    its.agents = [one("stella", "Stella", binary({ sha256: SHA }), { version: "1.1.0" })];
    await assert.rejects(t.a.addListed("stella", (await later(stella)).runs), /That isn't the file that it's said to be/);
    its.agents = [one("stella", "Stella", { ...binary({ archive: t.list.at.replace("registry.json", "stella-2.tar.gz"), sha256: t.list.sums[1], cmd: "./in/NEWS.cmd" }) }, { version: "1.1.0" })];
    await assert.rejects(t.a.addListed("stella", (await later(stella)).runs), /There's no NEWS\.cmd in what was downloaded/);
    // (it takes a while until it's clear that this one doesn't work)
    its.agents = [one("stella", "Stella", binary({ archive: t.list.at.replace("registry.json", "stella-2.tar.gz"), sha256: t.list.sums[1], cmd: "./in/broken.cmd" }), { version: "1.1.0" })];
    await assert.rejects(t.a.addListed("stella", (await later(stella)).runs), /^Error: The new one doesn't work here, and the one before is back: it ended by itself/);
    its.agents = good;
    await until(() => programs().length === 1);
    assert.deepEqual([programs(), json(file).runsOn.command[0].split("/")[1], t.a.extensions.list()[0]!.on], [[old], old, true]);

    await t.a.addListed("stella", (await later(stella)).runs);
    const [is] = programs().filter((p) => p !== old);
    assert.deepEqual([(await stella()).newer, json(file).runsOn.command[0].split("/")[1], json(file).what, t.a.extensions.list()[0]!.on, t.a.harnesses.find((h) => h.id === "stella")!.version], [false, is, "Mine", true, "7.1.0"]);
    await says("Still here.");
    for (let i = 0; i < 5; i++) { t.a.clock(Date.now()); await new Promise((r) => setTimeout(r, 40)); }
    assert.equal(programs().length, 2);
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    await until(() => { t.a.clock(Date.now()); return programs().length === 1; });
    assert.deepEqual(programs(), [is]);
    await says("And again.");
    await assert.rejects(t.a.addListed("stella", (await stella()).runs), /Stella is there already/);
});

test("one that's got each time it starts is another version once its command says so", async () => {
    await using t = await begin();
    const { its, one, script } = t.list, zed = (v: string, args: string[] = []): void => { its.agents = [one("zed", "Zed", { npx: { package: `@zed/zed@${v}`, args } }, { version: v })]; }, get = async () => (await later(() => t.a.listed()))[0]!, command = (): string[] => json(path.join(t.home, "extensions", "zed", "extension.json")).runsOn.command;
    // (that's what is started instead: nothing is to be had from npm here)
    process.env.AGORABLE_ZED = script;
    try {
        zed("1.0.0");
        await t.a.addListed("zed", (await get()).runs);
        assert.equal((await get()).newer, false);
        zed("1.1.0", ["--acp"]);
        const x = await get();
        assert.deepEqual([x.newer, x.runs.command], [true, ["npx", "-y", "@zed/zed@1.1.0", "--acp"]]);
        await t.a.addListed("zed", x.runs);
        assert.deepEqual([command(), (await get()).newer, t.a.extensions.list()[0]!.on], [x.runs.command, false, true]);
        // Somebody runs it with something more, or as a program of their own: the first is still that version.
        for (const [c, newer] of [[["npx", "-y", "@zed/zed@1.1.0", "--acp", "--more"], false], [["zed", "--acp"], false], [["npx", "@zed/zed@1.0.0"], true]] as const) {
            const file = path.join(t.home, "extensions", "zed", "extension.json"), was = json(file);
            fs.writeFileSync(file, JSON.stringify({ ...was, runsOn: { ...was.runsOn, command: c } }));
            await until(() => t.a.extensions.list()[0]!.runsOn?.command === c.join(" "));
            assert.equal((await get()).newer, newer, c.join(" "));
        }
    } finally { delete process.env.AGORABLE_ZED; }
});

test("the list is there without the internet, once it has been seen", async () => {
    await using t = await begin();
    t.list.its.down = true;
    await assert.rejects(t.a.listed(), /The list can't be loaded/);
    t.list.its.down = false;
    assert.equal((await t.a.listed()).length, 1);
    const asked = t.list.its.asked.length;
    await t.a.listed();
    assert.equal(t.list.its.asked.length, asked, "it isn't asked for again each time");
    t.list.its.down = true;
    const u = await t.again();
    try { const [x] = await u.a.listed(); assert.ok(x!.name === "Stella" && x!.icon); } finally { await u[Symbol.asyncDispose](); }
});

test("what's known about how each one asks is something that an extension can say", () => {
    for (const id of ["mistral-vibe", "gemini", "qwen-code", "kimi-code", "goose"]) {
        const { command, env } = wayTo({ id, distribution: binary({}) as Record<string, unknown> }, on, () => "/usr/bin/it"), levels = levelsOf(id);
        assert.ok(levels.ask && levels.never, id);
        assert.deepEqual(asRunsOn({ command, env, levels, site: "https://example.com" }, folder()).levels, levels);
    }
});

test("an assistant can be asked to add one, and the user sees what that runs", async () => {
    await using t = await begin();
    const [x] = await t.a.listed(), boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, '!tool look_up {"what":"programs"}\n!tool change {"what":"settings","to":{"program":"stella"}}');
    const q = await until(() => t.a.live(boo).ask);
    assert.deepEqual([q.what, q.detail], ["Add Stella to run on", `It's downloaded from ${x!.from}\nRun ${x!.runs.command.join(" ")}\nIt can do anything you can, and asks only when it wants to`]);
    assert.deepEqual(t.has(), []);
    t.a.answer(boo, q.id, "yes");
    await until(() => t.has().length && t.a.harnesses.some((h) => h.id === "stella"));
    // And later on, for another version of it.
    t.list.next();
    await later(() => t.a.listed());
    await until(() => t.a.live(boo).status === "idle");
    t.a.write(boo, '!tool change {"what":"settings","to":{"program":"stella"}}');
    const u = await until(() => t.a.live(boo).ask);
    assert.equal(u.what, "Update Stella");
    t.a.answer(boo, u.id, "yes");
    await until(() => t.entries("Boo").some((e) => e.got?.includes("The user agreed to this: Update Stella. Stella is another version now.")));
});
