// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A program that isn't on this computer: Agorable gets it, for itself only. It's kept up to date there, and it's gone when nobody wants
// it any more.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { antigravity } from "../src/core/antigravity.ts";
import { claude } from "../src/core/claude.ts";
import { codex } from "../src/core/codex.ts";
import { Configs } from "../src/core/configs.ts";
import { copilot } from "../src/core/copilot.ts";
import { grok } from "../src/core/grok.ts";
import { chatKey } from "../src/shared/types.ts";
import type { HarnessInfo } from "../src/shared/types.ts";
import { agora, folder, nobody, runs, until } from "./help.ts";
import { standIn } from "./others.ts";
import { pretendList } from "./pretend-list.ts";
import { models } from "./pretend-models.ts";
import { pretendNpm, script } from "./pretend-npm.ts";

const WINDOWS = process.platform === "win32", ALL = [claude, codex, antigravity, copilot, grok], AN_HOUR = 3_600_000;
const nowhere = path.join(folder(), "not-there");
type Its = Awaited<ReturnType<typeof agora>>;
type Npm = Awaited<ReturnType<typeof pretendNpm>>;
const its = (t: Its, id: string): HarnessInfo => t.a.harnesses.find((h) => h.id === id)!;
const at = (t: Its, ...where: string[]): string => path.join(t.home, "installed", ...where);
const there = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);
const json = (file: string): Record<string, any> => JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, any>;
/** How they were started, one after the other. */
const starts = (t: Its): { env: Record<string, string>; config?: string; pid: number; args: string[] }[] => t.entries().filter((e) => "args" in e && "env" in e) as never;

/** Agorable, where none of those programs is on this computer. (The variables are for all of this file, so that's one after the other) */
async function without(npm: Npm | null, o: Parameters<typeof agora>[0] = {}): Promise<Its> {
    process.env.AGORABLE_NPM_AT = npm?.at ?? nobody.AGORABLE_NPM_AT;
    for (const { info: { id } } of ALL) process.env[`AGORABLE_${id.toUpperCase()}`] = nowhere;
    // (it says where Claude Code is, which isn't there either)
    const t = await agora({ on: ALL, providers: [], ...o });
    process.env.AGORABLE_CLAUDE = nowhere;
    await t.a.look();
    return t;
}
/** Until nothing's left to delete, however long that has to wait. */
const tidied = async (t: Its, what: () => boolean, now = Date.now() + 2 * AN_HOUR): Promise<void> => { await until(() => { t.a.clock(now); return what(); }); };

suite("programs that Agorable has for itself", () => {

test("whatever isn't here is downloaded into Agorable's folder, and keeps all it has in there", async () => {
    const npm = await pretendNpm(), list = await pretendList();
    try {
        process.env.AGORABLE_LIST_AT = list.at;
        // (that one is in the public list, and is called something else there)
        list.its.agents = [...list.its.agents, list.one("antigravity-acp", "Google Antigravity", npm.ofGoogle())];
        await using t = await without(npm);
        assert.deepEqual(t.a.harnesses.map((h) => [h.version, h.own, h.getting]), ALL.map(() => [null, false, null]));
        for (const { info: { id } } of ALL) await t.a.addProvider(id);
        assert.deepEqual(t.a.harnesses.map((h) => [h.id, h.used, h.own, h.getting]), ALL.map((h) => [h.info.id, true, true, null]));
        const on = json(path.join(t.home, "installed.json")), end = WINDOWS ? ".cmd" : "";
        assert.deepEqual(Object.entries(on).map(([id, x]) => [id, x.version, x.dir, x.file.replaceAll("\\", "/")]), [
            ["claude", "1.0.0", "1.0.0", `package/claude${end}`], ["codex", `1.0.0-${process.platform}-${process.arch}`, `1.0.0-${process.platform}-${process.arch}`, `package/vendor/this-computer/bin/codex${end}`],
            ["antigravity", "1.0.0", "1.0.0", `package/agy${end}`], ["copilot", "1.0.0", "1.0.0", `package/copilot${end}`], ["grok", "1.0.0", "1.0.0", `package/bin/grok${end}`],
        ]);
        assert.deepEqual(ALL.map(({ info: { id } }) => there(at(t, "programs", id))), ALL.map(({ info: { id } }) => [on[id].dir]), "what was packed is gone");
        assert.deepEqual(there(at(t, "programs", "grok", "1.0.0", "package/bin")), [`grok${end}`], "and so is what was packed in there");
        // Their settings are in there too.
        assert.deepEqual(there(at(t, "settings")), ["antigravity", "claude", "codex", "copilot", "grok"]);
        assert.deepEqual([json(at(t, "settings/claude/.claude.json")), fs.readFileSync(at(t, "settings/codex/config.toml"), "utf8")], [{ hasCompletedOnboarding: true }, "check_for_update_on_startup = false\n"]);
        assert.match(fs.readFileSync(at(t, "settings/grok/config.toml"), "utf8"), /\[claude_compat\]\nimported = true\n[^]*\[compat\.claude\]\nagents = false\nhooks = false\nmcps = false\n/, "the user's own Claude Code stays out of it");
        const shares = t.news.flatMap((n) => (n.type === "coming" && n.id === "claude" ? [n.share] : []));
        assert.deepEqual([shares[0], shares.at(-1)], [0, 1]);
        // And whoever runs on it is told so. None of them looks for another one by itself.
        const runsOn = async (id: string): Promise<Record<string, string>> => { const n = starts(t).length, who = t.a.hatch({ name: `On ${id}`, harness: id }); t.a.write(who, "Hello"); await until(() => starts(t).length > n, 6000).catch(() => { throw new Error(`${id}: ${JSON.stringify([t.a.live(who).status, t.a.live(who).line, t.lines(who).map((l) => l.text), t.entries().slice(-2)])}`); }); const { env, config } = starts(t).at(-1)!; t.a.stop(who); return config ? { ...env, CLAUDE_CONFIG_DIR: config } : env; };
        const got = (env: Record<string, string>, ...names: string[]): (string | undefined)[] => names.map((n) => env[n]);
        assert.deepEqual(got(await runsOn("claude"), "PRETEND_IS", "CLAUDE_CONFIG_DIR", "DISABLE_AUTOUPDATER", "DISABLE_UPDATES"), ["1.0.0", at(t, "settings", "claude"), "1", "1"]);
        assert.deepEqual(got(await runsOn("codex"), "PRETEND_IS", "CODEX_HOME"), ["1.0.0", at(t, "settings", "codex")]);
        assert.deepEqual(got(await runsOn("copilot"), "PRETEND_IS", "COPILOT_HOME", "COPILOT_AUTO_UPDATE", "COPILOT_CACHE_HOME"), ["1.0.0", at(t, "settings", "copilot"), "false", at(t, "programs", "copilot", "1.0.0", "cache")]);
        assert.deepEqual(got(await runsOn("grok"), "PRETEND_IS", "GROK_HOME", "GROK_DISABLE_AUTOUPDATER"), ["1.0.0", at(t, "settings", "grok"), "1"]);
        assert.deepEqual(got(await runsOn("antigravity"), "AGY_CLI_DISABLE_AUTO_UPDATE", "AGORABLE_GEMINI_DIR"), ["true", at(t, "settings", "antigravity")]);
    } finally { process.env.AGORABLE_LIST_AT = nobody.AGORABLE_LIST_AT; npm.close(); list.close(); }
});

test("one that's on this computer is used as it is, and one that Agorable has is found again after a restart", async () => {
    const npm = await pretendNpm();
    try {
        await using t = await without(npm);
        process.env.AGORABLE_CODEX = standIn("codex");
        await t.a.addProvider("codex");
        assert.deepEqual([its(t, "codex").version, its(t, "codex").own, npm.its.asked, there(at(t)), there(at(t, "settings"))], ["0.178.0", false, [], ["settings"], ["codex"]], "and has its settings here all the same");
        await t.a.addProvider("claude");
        // What a download has left behind is swept away, and what somebody else has put there too.
        fs.mkdirSync(at(t, "programs", "claude", "0.9.0"), { recursive: true });
        fs.mkdirSync(at(t, "programs", "copilot", "1.0.0"), { recursive: true });
        await using again = await t.again();
        process.env.AGORABLE_CLAUDE = nowhere;
        await again.a.look();
        assert.deepEqual([its(again, "claude").version, its(again, "claude").own, its(again, "claude").used], ["1.0.0", true, true]);
        await tidied(again, () => there(at(again, "programs")).length === 1 && there(at(again, "programs", "claude")).length === 1);
        assert.deepEqual([there(at(again, "programs", "claude")), there(at(again, "settings"))], [["1.0.0"], ["claude", "codex"]]);
        // Once there's one on this computer that a variable names, that's the one.
        process.env.AGORABLE_CLAUDE = standIn("claude");
        await again.a.look();
        assert.deepEqual([its(again, "claude").version, its(again, "claude").own], ["9.9.9", false]);
    } finally { npm.close(); }
});

test("when it goes wrong, that's said, nothing of it stays, and it can be tried again", async () => {
    const npm = await pretendNpm();
    try {
        await using t = await without(npm);
        const wrong = async (why: RegExp): Promise<void> => {
            await assert.rejects(t.a.addProvider("codex"), { message: why });
            const { getting, version, used } = its(t, "codex");
            assert.ok(getting?.is === "wrong" && why.test(getting.why), JSON.stringify(getting));
            assert.deepEqual([version, used, t.a.settings.providers, there(at(t, "programs", "codex")), fs.existsSync(path.join(t.home, "installed.json"))], [null, false, [], [], false]);
        };
        npm.its.down = true;
        await wrong(/^127\.0\.0\.1:\d+ says 503\.$/);
        Object.assign(npm.its, { down: false, none: true });
        await wrong(/^There's none for this kind of computer\.$/);
        Object.assign(npm.its, { none: false, other: true });
        await wrong(/^That isn't the file that it's said to be, so nothing of it was used\.$/);
        Object.assign(npm.its, { other: false, broken: true });
        await wrong(/^It has come, but it doesn't start on this computer\.$/);
        await tidied(t, () => !there(at(t, "settings")).length);
        assert.ok(!fs.existsSync(path.join(t.home, "gone")), "there's nothing in there that anybody could want back");
        process.env.AGORABLE_NPM_AT = nobody.AGORABLE_NPM_AT;
        await wrong(/can't be reached\. Is this computer online\?$/);
        // (they've seen that)
        t.a.stopsGetting("codex");
        assert.equal(its(t, "codex").getting, null);
        process.env.AGORABLE_NPM_AT = npm.at;
        npm.its.broken = false;
        await t.a.addProvider("codex");
        assert.deepEqual([its(t, "codex").version, its(t, "codex").getting, t.a.settings.providers], ["1.0.0", null, ["codex"]]);
    } finally { npm.close(); }
});

test("it can be stopped on the way, and several come at once", async () => {
    const npm = await pretendNpm({ slow: 60_000 });
    try {
        await using t = await without(npm);
        const comes = (id: string): Promise<unknown> => until(() => its(t, id).getting?.is === "comes" && npm.its.asked.some((x) => x.startsWith(`/${id}-`))), adds = [t.a.addProvider("claude"), t.a.addProvider("codex")].map((x) => x.then(() => "there", (err: Error) => err.message));
        await Promise.all([comes("claude"), comes("codex")]);
        assert.deepEqual(t.a.busy(), ["the download of Claude Code", "the download of Codex"]);
        t.a.stopsGetting("claude");
        assert.deepEqual([await adds[0], its(t, "claude").getting, its(t, "codex").getting], ["It was stopped.", null, { is: "comes" }]);
        npm.its.slow = 0;
        // (the one that was stopped may still be there for a moment: that's in nobody's way)
        await t.a.addProvider("claude");
        assert.deepEqual([its(t, "claude").version, t.a.settings.providers, t.a.usual], ["1.0.0", ["claude"], "claude"]);
        t.a.stopsGetting("codex");
        assert.equal(await adds[1], "It was stopped.");
        await tidied(t, () => there(at(t, "programs", "claude")).length === 1 && !there(at(t, "programs")).includes("codex"));
    } finally { npm.close(); }
});

test("a newer one comes by itself, once a day, and whoever is awake goes on with the one that they have", async () => {
    const npm = await pretendNpm();
    try {
        await using t = await without(npm);
        await t.a.addProvider("claude");
        const boo = t.a.hatch({ name: "Boo" }), asked = (): number => npm.its.asked.length, dir = json(path.join(t.home, "installed.json")).claude.dir as string;
        t.a.write(boo, "!say Here.");
        await t.idle(boo);
        const [first] = starts(t), n = asked(), day = Date.now() + 25 * AN_HOUR;
        npm.its.version = "1.1.0";
        t.a.clock(Date.now() + 2 * AN_HOUR);
        await new Promise((r) => setTimeout(r, 200));
        assert.equal(asked(), n, "not before that");
        const before = t.news.length;
        t.a.clock(day);
        await until(() => its(t, "claude").version === "1.1.0");
        assert.ok(!t.news.slice(before).some((x) => x.type === "harnesses" && x.harnesses.some((h) => h.used && h.getting)), "nobody has to know");
        assert.deepEqual([runs(first!.pid), t.a.live(boo).status, there(at(t, "programs", "claude"))], [true, "idle", [dir, "1.1.0"]]);
        // It's deleted once nobody runs on it any more, and its settings stay.
        for (let i = 0; i < 5; i++) { t.a.clock(day + 2 * AN_HOUR); await new Promise((r) => setTimeout(r, 40)); }
        assert.deepEqual(there(at(t, "programs", "claude")), [dir, "1.1.0"]);
        t.a.stop(boo);
        await until(() => t.a.live(boo).status === "asleep");
        await tidied(t, () => there(at(t, "programs", "claude")).length === 1, day + 2 * AN_HOUR);
        assert.deepEqual([there(at(t, "programs", "claude")), there(at(t, "settings", "claude")).includes(".claude.json")], [["1.1.0"], true]);
        t.a.write(boo, "!say Here again.");
        await until(() => starts(t).length === 2);
        assert.equal(starts(t)[1]!.env.PRETEND_IS, "1.1.0");
        // Nobody's told when that doesn't work, and it's tried again an hour later.
        const m = asked(), later = (hours: number): void => t.a.clock(day + hours * AN_HOUR), looked = (): number => json(path.join(t.home, "installed.json")).claude.looked as number, was = looked();
        npm.its.down = true;
        later(25);
        await until(() => looked() > was);
        assert.equal(asked(), m + 1);
        later(25.5);
        await new Promise((r) => setTimeout(r, 200));
        assert.equal(asked(), m + 1);
        later(26.1);
        await until(() => asked() === m + 2);
        assert.deepEqual([its(t, "claude").version, its(t, "claude").getting], ["1.1.0", null]);
    } finally { npm.close(); }
});

test("once it's removed, it's deleted, and its settings are where they can still be found", async () => {
    const npm = await pretendNpm();
    try {
        await using t = await without(npm);
        await t.a.addProvider("claude");
        const boo = t.a.hatch({ name: "Boo" });
        t.a.write(boo, "Hello");
        await t.idle(boo);
        fs.writeFileSync(at(t, "settings", "claude", "settings.json"), "{}");
        const { pid } = starts(t)[0]!;
        t.a.dropProvider("claude");
        await tidied(t, () => !there(at(t, "programs")).length && !there(at(t, "settings")).length);
        assert.deepEqual([runs(pid), its(t, "claude").version, its(t, "claude").own, its(t, "claude").used, json(path.join(t.home, "installed.json"))], [false, null, false, false, {}]);
        const [gone] = there(path.join(t.home, "gone"));
        assert.match(gone!, /^claude-\d+$/);
        assert.deepEqual(there(path.join(t.home, "gone", gone!)), [".claude.json", "projects", "settings.json"]);
        await t.a.addProvider("claude");
        assert.deepEqual([its(t, "claude").version, there(at(t, "settings", "claude"))], ["1.0.0", [".claude.json"]]);
        t.a.write(boo, "!say Here I am.");
        await until(() => t.lines(boo).at(-1)!.text === "Here I am.");
    } finally { npm.close(); }
});

test("models from somewhere else need one that does the work: it comes for that alone, and goes with the last of them", async () => {
    const npm = await pretendNpm();
    await using o = await models("ollama", { "cake:8b": {} });
    process.env.AGORABLE_OLLAMA_AT = o.at;
    try {
        await using t = await without(npm);
        await t.a.addProvider("ollama");
        assert.deepEqual([t.a.snapshot().sources.map((s) => s.by), t.a.usually], [[[]], null]);
        await t.a.getProgram("claude");
        await until(() => t.a.usually);
        assert.deepEqual([its(t, "claude").used, its(t, "claude").own, t.a.usually, t.a.settings.providers], [false, true, { harness: "claude", model: "cake:8b@ollama", effort: null }, ["ollama"]]);
        const chat = chatKey(t.a.begins("!ask Is there cake?"));
        await until(() => t.lines(chat).some((l) => /You said: Is there cake\?/.test(l.text)));
        // The user sets it up as well, and doesn't want it after all: it's still needed.
        await t.a.addProvider("claude");
        t.a.dropProvider("claude");
        await tidied(t, () => true);
        assert.deepEqual([its(t, "claude").version, there(at(t, "programs", "claude"))], ["1.0.0", ["1.0.0"]]);
        t.a.dropProvider("ollama");
        await tidied(t, () => !there(at(t, "programs")).length);
        assert.equal(its(t, "claude").version, null);
    } finally { process.env.AGORABLE_OLLAMA_AT = nobody.AGORABLE_OLLAMA_AT; npm.close(); }
});

test("nobody writes in there but Agorable, or reads who's signed in", async () => {
    const npm = await pretendNpm();
    try {
        await using t = await without(npm);
        await t.a.addProvider("claude");
        // (also of those that aren't there yet. And of one that nobody knows, it's all that it has)
        fs.mkdirSync(at(t, "settings", "nova"), { recursive: true });
        const boo = t.a.hatch({ name: "Boo" });
        t.a.write(boo, "Hello");
        await t.idle(boo);
        const { args } = starts(t)[0]!, { deny } = json(args[args.indexOf("--settings") + 1]!).permissions as { deny: string[] }, says = (what: string, ...where: string[]): boolean => deny.some((d) => d.startsWith(`${what}(`) && where.every((w) => d.includes(w)));
        assert.ok(says("Edit", "installed/programs/**") && says("Edit", "installed.json") && says("Read", "installed/settings/claude/.credentials.json"), deny.join("\n"));
        for (const f of ["claude/.claude.json", "gemini/.gemini/oauth_creds.json", "qwen-code/.env", "nova"]) assert.ok(says("Read", `installed/settings/${f}`), f);
        const known = new Configs(t.home, [claude]);
        assert.deepEqual(["claude", "nova"].map((on) => [known.hidden(on), known.guarded(on)].map((all) => all.some((f) => path.basename(f) === "nova"))), [[true, true], [false, false]]);
    } finally { npm.close(); }
});

test("an assistant can be asked for one that isn't here, or to remove it: the user is told where it comes from, and what's deleted", async () => {
    const npm = await pretendNpm();
    try {
        await using t = await without(npm);
        await using o = await models("ollama", { "cake:8b": {} });
        process.env.AGORABLE_OLLAMA_AT = o.at;
        await t.a.addProvider("grok");
        const boo = t.a.hatch({ name: "Boo" }), asked = () => until(() => t.a.live(boo).ask), hears = (what: string) => until(() => t.entries().some((e) => [e.got, e.given, e.text].some((s) => s?.includes(what))), 9000).catch(() => { throw new Error(`Nobody heard "${what}", but ${JSON.stringify(t.entries().slice(-2)).slice(0, 900)}`); });
        const does = async (tool: string, args: object, what: string, detail: RegExp): Promise<void> => {
            t.a.write(boo, `!tool ${tool} ${JSON.stringify(args)}`);
            const q = await asked();
            assert.equal(q.what, what);
            assert.match(q.detail, detail);
            t.a.answer(boo, q.id, "yes");
        };
        t.a.write(boo, '!tool look_up {"what":"programs"}');
        await hears("- Codex (codex). It isn't on this computer: Agorable downloads it then, only for itself.");
        await does("change", { what: "settings", to: { program: "Codex" } }, "Add Codex to run on", /^Version 1\.0\.0\S* is downloaded from 127\.0\.0\.1:\d+, only for Agorable$/);
        await hears("Codex is there. Assistants and chats can run on it.");
        assert.deepEqual([its(t, "codex").own, t.a.settings.providers], [true, ["grok", "codex"]]);
        await t.idle(boo);
        // Somebody has deleted it since.
        fs.rmSync(at(t, "programs", "codex"), { recursive: true });
        await t.a.look();
        await does("change", { what: "settings", to: { program: "codex" } }, "Download Codex", /^Version 1\.0\.0/);
        await until(() => its(t, "codex").own);
        await t.idle(boo);
        await does("remove", { what: "codex" }, "Remove Codex", /^The program is deleted, and its settings in Agorable go to the recycle bin, with its own copies of conversations$/);
        await hears("Codex is gone from Agorable. It can be downloaded again.");
        assert.deepEqual([its(t, "codex").version, t.a.settings.providers], [null, ["grok"]]);
        // Models of this computer need one that can't be the one it runs on itself.
        await t.idle(boo);
        await does("change", { what: "settings", to: { program: "Ollama" } }, "Add Ollama to run on", /^$/);
        await hears("Ollama is there. Its models need a program that does the work, and none of those is on this computer: Claude Code, Codex or GitHub Copilot CLI.");
    } finally { npm.close(); }
});

test("a program that was set up, and that's gone from this computer, is had again the same way", async () => {
    const npm = await pretendNpm();
    try {
        await using t = await without(npm, { providers: ["codex"] });
        assert.deepEqual([its(t, "codex").used, its(t, "codex").version], [true, null]);
        fs.writeFileSync(path.join(t.home, "x"), script("codex", "1"));
        await t.a.addProvider("codex");
        assert.deepEqual([its(t, "codex").version, its(t, "codex").own, t.a.settings.providers], ["1.0.0", true, ["codex"]]);
    } finally { npm.close(); }
});

});
