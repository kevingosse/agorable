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
import { entries, levelsOf, wayTo } from "../src/core/listed.ts";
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
    assert.deepEqual(way(binary({ args: ["acp"] })), ["download", "example.com", "./.program/it acp"]);
    assert.deepEqual(way(binary({ args: ["acp"] }), (n) => (n === "it" ? "/usr/bin/it" : null)), ["here", "/usr/bin/it", "it acp"], "the user's own comes first");
    assert.deepEqual(way(binary({ sha256: undefined })), ["site", "", "it"], "nobody could tell whether it's the right file");
    for (const cmd of ["../it", "/bin/it", "in/../../it", "C:\\it.exe"]) assert.equal(way(binary({ cmd }))[0], "site", cmd);
    assert.equal(way(binary({ archive: "http://example.com/it.tar.gz" }))[0], "site");
    assert.equal(way({ binary: { "windows-x86_64": {} } })[0], "site", "not for this kind of computer");
    const npx = { npx: { package: "@it/it@1.2.3", args: ["--acp"], env: { IT: "1" } } };
    assert.deepEqual(way(npx), ["needs", "@it/it@1.2.3", "npx -y @it/it@1.2.3 --acp"]);
    assert.deepEqual(way(npx, (n) => (n === "npx" ? "/usr/bin/npx" : null)), ["gets", "@it/it@1.2.3", "npx -y @it/it@1.2.3 --acp"]);
    assert.deepEqual(way(npx, (n) => (n === "gemini" ? "/usr/bin/gemini" : null), "gemini"), ["here", "/usr/bin/gemini", "gemini --acp"]);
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
    fs.writeFileSync(path.join(t.home, "extensions", "stella", ".program", "in", "cache"), "x");
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(t.a.extensions.list()[0]!.version, version);
});

test("nothing is kept of what isn't the right file, of what has no program in it, nor of one that's stopped", async () => {
    await using t = await begin({ slow: 5000 });
    const { its, one, binary } = t.list, nothing = async (id: string, why: RegExp): Promise<void> => { const x = (await t.a.listed()).find((l) => l.id === id)!; await assert.rejects(t.a.addListed(id, x.runs), why); assert.deepEqual(t.has(), []); assert.ok(!fs.existsSync(path.join(t.home, "extension-data", id, "coming"))); };
    its.agents = [one("wrong", "Wrong", binary({ sha256: SHA })), one("empty", "Empty", binary({ cmd: "./in/nothing" })), one("gone", "Gone", binary({ archive: t.list.at.replace("registry.json", "gone.zip") })), one("stella", "Stella", binary())];
    its.slow = 0;
    await nothing("wrong", /That isn't the file that the list says it is/);
    await nothing("empty", /There's no nothing in what was downloaded/);
    await nothing("gone", /says 404/);
    its.slow = 20_000;
    const stops = nothing("stella", /It was stopped/);
    await until(() => t.news.some((n) => n.type === "coming" && n.id === "stella"));
    t.a.stopListed("stella");
    await stops;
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
});
