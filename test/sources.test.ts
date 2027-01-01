// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Models that don't come with a program's own plan: those of this computer, and those of a service that's paid by the word.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { suite, test } from "node:test";
import { claude } from "../src/core/claude.ts";
import { codex } from "../src/core/codex.ts";
import { copilot } from "../src/core/copilot.ts";
import { harnesses } from "../src/core/harnesses.ts";
import { forNow, plain, roomier, served } from "../src/core/sources.ts";
import type { Keys } from "../src/core/sources.ts";
import { chatKey, lentOf } from "../src/shared/types.ts";
import type { News } from "../src/shared/types.ts";
import { agora, folder, nobody, until } from "./help.ts";
import { standIn } from "./others.ts";
import { models } from "./pretend-models.ts";

process.env.AGORABLE_CODEX = standIn("codex");
process.env.AGORABLE_COPILOT = standIn("copilot");
process.env.AGORABLE_ANTIGRAVITY = standIn("antigravity");
process.env.COPILOT_HOME = folder();

const CAKES = () => ({ "cake:8b": { room: 262_144 }, "tiny:1b": { tools: false }, "numbers": { words: true }, "big:cloud": { cloud: true, room: 262_144 }, "agorable/old:8b-16k": {} });
const PAID = () => ({ "sweet/cake-4": { name: "Sweet: Cake 4", room: 200_000, price: ["0.0000003", "0.0000012"] as [string, string] }, "sweet/nothing": { price: ["0", "0"] as [string, string] }, "sweet/talker": { tools: false } });
const KEY = "sk-secret-1234567890";
/** Where those are that everybody finds by themselves. */
function are(o: { ollama?: string; lmstudio?: string } = {}): void { process.env.AGORABLE_OLLAMA_AT = o.ollama ?? nobody.AGORABLE_OLLAMA_AT; process.env.AGORABLE_LMSTUDIO_AT = o.lmstudio ?? nobody.AGORABLE_LMSTUDIO_AT; }
/** All that's written in a folder, but for what the stand-ins note down. */
const all = (dir: string): string => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !f.name.startsWith("journal")).map((f) => fs.readFileSync(path.join(f.parentPath, f.name), "latin1")).join("\n");
type Its = Awaited<ReturnType<typeof agora>>;
const said = (t: Its, where: string): string => t.lines(where).filter((l) => l.from !== "you").map((l) => l.text).join("\n");
const news = <T extends News["type"]>(t: Its, type: T): Extract<News, { type: T }>[] => t.news.filter((n): n is Extract<News, { type: T }> => n.type === type);

suite("models from elsewhere", () => {

test("what a service says about its models, in the way of each", () => {
    assert.deepEqual(served({ data: [{ id: "a/b", name: "A: B", context_length: 200_000, pricing: { prompt: "0.000003", completion: "0.000015" }, supported_parameters: ["tools"] }, { id: "c", supported_parameters: ["temperature"] }] }), [{ id: "a/b", name: "A: B", room: 200_000, tools: true, price: [3, 15] }, { id: "c", name: "c", room: null, tools: false }]);
    assert.deepEqual(served({ data: [{ id: "x", max_model_len: 40_960 }, { id: "y", meta: { n_ctx_train: 8192 } }, { id: "odd", pricing: { prompt: "-1", completion: "-1" } }] }).map((m) => [m.room, "price" in m]), [[40_960, false], [8192, false], [null, false]], "-1 is a price that isn't known");
    assert.deepEqual(served({ models: [{ key: "k", type: "llm", display_name: "K", max_context_length: 4096, capabilities: { trained_for_tool_use: false } }, { key: "e", type: "embedding" }] }), [{ id: "k", name: "K", room: 4096, tools: false }]);
    for (const nothing of [null, "", [], {}, { data: null }, { data: [null, 3, {}] }]) assert.deepEqual(served(nothing), []);
    assert.deepEqual([lentOf("cake:8b@ollama"), lentOf("a/b:free@open-router"), lentOf("sonnet"), lentOf("default")], [{ id: "cake:8b", source: "ollama" }, { id: "a/b:free", source: "open-router" }, null, null]);
    assert.deepEqual(["cake:8b", "cake", "hf.co/Some One/Big Cake:Q4_K_M"].map((id) => roomier(id, 32_768)), ["agorable/cake:8b-32k", "agorable/cake:latest-32k", "agorable/hf.co-some-one-big-cake:q4_k_m-32k"]);
});

test("what's only for whoever made the program stays out of it", () => {
    const body = { model: "x", metadata: { user_id: "me" }, output_config: {}, context_management: {}, messages: [
        { role: "user", content: "Look at the cake" }, { role: "assistant", content: [{ type: "tool_use", id: "1" }] },
        { role: "system", content: "It's late" }, { role: "user", content: [{ type: "text", text: "Well?" }, { type: "tool_result", tool_use_id: "1", content: "Cake" }] }, { role: "assistant", content: "Good." }] };
    assert.deepEqual(plain(body, "messages"), { model: "x", messages: [
        { role: "user", content: [{ type: "text", text: "Look at the cake" }] }, { role: "assistant", content: [{ type: "tool_use", id: "1" }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "1", content: "Cake" }, { type: "text", text: "<system-reminder>\nIt's late\n</system-reminder>" }, { type: "text", text: "Well?" }] },
        { role: "assistant", content: [{ type: "text", text: "Good." }] }] });
    const simple = { messages: [{ role: "user", content: "Hello" }] };
    assert.equal((plain(simple, "messages").messages), simple.messages, "nothing's touched that's fine as it is");
    assert.deepEqual(plain({ input: [], client_metadata: {} }, "responses"), { input: [] });
});

test("what runs models on this computer is there by itself, and what nobody can work on is told apart", async () => {
    await using o = await models("ollama", CAKES()); await using l = await models("lmstudio", { "sweet-7b": { name: "Sweet 7B", room: 32_000 }, "nomic": { words: true } });
    are({ ollama: o.at, lmstudio: l.at });
    await using t = await agora();
    const [first, second] = t.a.snapshot().sources;
    assert.deepEqual([first!.id, first!.name, first!.here, first!.on, first!.added, first!.by, first!.speaks], ["ollama", "Ollama", true, true, false, ["claude"], ["messages", "responses", "chat/completions"]]);
    assert.deepEqual(first!.models.map((m) => [m.id, m.tools, !!m.away, m.size ?? null, m.room]), [["cake:8b", true, false, 5e9, 262_144], ["tiny:1b", false, false, 5e9, 131_072], ["big:cloud", true, true, null, 262_144]], "what only turns words into numbers isn't one, and neither are those that Agorable has made");
    assert.deepEqual([second!.name, second!.models], ["LM Studio", [{ id: "sweet-7b", name: "Sweet 7B", room: 32_000, tools: true, size: 5e9 }]]);
    // (a new one is there when it's looked for, and what's known already isn't asked again)
    const shown = o.did.length;
    o.has["new:3b"] = {};
    await t.a.lookAround();
    assert.deepEqual([o.did.length - shown, news(t, "sources").at(-1)!.sources[0]!.models.some((m) => m.id === "new:3b")], [1, true]);
    const told = news(t, "sources").length;
    await t.a.lookAround();
    assert.equal(news(t, "sources").length, told, "nothing's told when nothing has changed");
    o.off = l.off = true;
    await t.a.lookAround();
    assert.deepEqual(t.a.snapshot().sources.map((s) => [s.on, s.models.length > 0]), [[false, true], [false, true]], "what it had is still on the disk");
});

test("somebody works on a model of this computer, with enough room for a conversation", async () => {
    await using o = await models("ollama", CAKES());
    are({ ollama: o.at });
    await using t = await agora({ env: { ANTHROPIC_BASE_URL: "https://example.com", ANTHROPIC_API_KEY: "of the user" } });
    const boo = t.a.hatch({ name: "Boo", model: "cake:8b@ollama" });
    t.a.write(boo, "!ask Is there cake?\n!say There is.");
    await until(() => said(t, boo).includes("There is."));
    await t.idle(boo);
    const [it] = o.asked, begun = t.entries("Boo").find((e) => e.args)!, answer = t.entries("Boo").find((e) => "asked" in e)!;
    assert.deepEqual([it!.way, it!.model, it!.words, o.asked.length], ["messages", "agorable/cake:8b-32k", "Is there cake?", 1]);
    assert.equal(answer.text, "I'm agorable/cake:8b-32k. You said: Is there cake?");
    assert.deepEqual(o.did.filter((d) => /create|delete/.test(d.what)).map((d) => [d.what, d.body]), [["POST /api/create", { model: "agorable/cake:8b-32k", from: "cake:8b", parameters: { num_ctx: 32_768 }, stream: false }]], "the one that somebody else has from before stays");
    assert.deepEqual([it!.headers.authorization, it!.headers["anthropic-beta"], it!.headers["anthropic-version"], "metadata" in it!.body], [undefined, undefined, "2023-06-01", false], "the key that it has for Agorable goes nowhere else");
    // (it's told in few words what it has to know, and nobody else is told anything)
    const env = begun.env!, has = (n: string): string | undefined => begun.args![begun.args!.indexOf(n) + 1];
    assert.deepEqual([has("--model"), has("--tools"), begun.args!.includes("--append-system-prompt-file")], ["cake:8b", "Bash,PowerShell,Read,Edit,Write,Glob,Grep", false]);
    assert.deepEqual([t.a.settings.permissions, has("--permission-mode"), t.a.live(boo).permissions], ["auto", "acceptEdits", "edits"], "nobody could judge what looks risky, so it's asked");
    assert.match(begun.instructions!, /^You are Boo[\s\S]*# Your tools/);
    assert.deepEqual([env.CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST, env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, env.ANTHROPIC_API_KEY, env.CLAUDE_CODE_MAX_OUTPUT_TOKENS], ["1", "1", "", "4096"]);
    assert.match(env.ANTHROPIC_BASE_URL!, /^http:\/\/127\.0\.0\.1:\d+\/to$/);
    // Asked again, it's there already. When somebody has taken it away, it's made once more.
    t.a.write(boo, "!ask Sure?");
    await until(() => o.asked.length === 2);
    await t.idle(boo);
    delete o.has["agorable/cake:8b-32k"];
    t.a.write(boo, "!ask And now?");
    await until(() => t.entries("Boo").filter((e) => "asked" in e).length === 3);
    await t.idle(boo);
    assert.match(t.entries("Boo").filter((e) => "asked" in e).at(-1)!.text!, /You said: And now\?/);
    assert.equal(o.did.filter((d) => d.what === "POST /api/create").length, 2);
    // More room: another one of the same, and the one from before goes.
    t.a.set({ room: 65_536 });
    t.a.write(boo, "!ask More?");
    await until(() => o.asked.at(-1)!.words === "More?");
    await until(() => o.did.at(-1)!.what === "DELETE /api/delete");
    assert.deepEqual([o.asked.at(-1)!.model, o.did.at(-1)!.body], ["agorable/cake:8b-64k", { model: "agorable/cake:8b-32k" }]);
    assert.ok("agorable/old:8b-16k" in o.has && "cake:8b" in o.has);
});

test("what's in the way is said in plain words, and nothing's started by itself", async () => {
    await using o = await models("ollama", CAKES());
    const dir = folder(), program = path.join(dir, "ollama.mjs");
    fs.writeFileSync(program, `import * as fs from "node:fs"; fs.appendFileSync(${JSON.stringify(path.join(dir, "started"))}, process.argv.slice(2).join(" ") + "\\n"); await fetch(${JSON.stringify(`${o.at}/on`)});`);
    process.env.AGORABLE_OLLAMA = program;
    are({ ollama: o.at });
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo", model: "cake:8b@ollama" }), wrong = async (words: string): Promise<string> => { const n = t.entries("Boo").filter((e) => "asked" in e).length; t.a.write(boo, `!ask ${words}`); await until(() => t.entries("Boo").filter((e) => "asked" in e).length > n); await until(() => t.a.live(boo).status === "failed"); return `${t.a.live(boo).line}\n${t.lines(boo).at(-1)!.text}`; };
    o.off = true;
    assert.match(await wrong("Hello?"), /Ollama isn't running on this computer\./);
    assert.equal(t.lines(boo).at(-1)!.starts, "ollama");
    assert.equal(fs.existsSync(path.join(dir, "started")), false);
    await t.a.lookAround();
    assert.deepEqual(t.a.snapshot().sources.map((s) => [s.on, s.starts]), [[false, true]]);
    await t.a.startSource("ollama");
    assert.deepEqual([fs.readFileSync(path.join(dir, "started"), "utf8"), t.a.snapshot().sources[0]!.on], ["list\n", true]);
    // (and what it couldn't answer is asked again, without the user having to say it twice)
    await until(() => /You said: Hello\?/.test(t.entries("Boo").filter((e) => "asked" in e).at(-1)!.text ?? ""));
    await t.idle(boo);
    const heard = t.entries("Boo").filter((e) => e.got).length;
    await t.a.startSource("ollama");
    assert.deepEqual([t.entries("Boo").filter((e) => e.got).length, t.lines(boo).filter((l) => l.from === "you").length], [heard, 1], "only once");
    o.no = { status: 400, body: { error: { message: "registry.ollama.ai/library/cake does not support tools" } } };
    assert.match(await wrong("With tools?"), /cake:8b can't use tools, and nobody can work here without\./);
    assert.equal(t.lines(boo).at(-1)!.starts, undefined, "there's nothing to start for that");
    o.no = { status: 500, body: { error: "model requires more system memory (12 GiB) than is available (8 GiB)" } };
    assert.match(await wrong("All of it?"), /Ollama: model requires more system memory \(12 GiB\) than is available/);
    o.no = null;
    delete o.has["cake:8b"]; delete o.has["agorable/cake:8b-32k"];
    assert.match(await wrong("Still?"), /Ollama has no model called cake:8b any more\./);
    // (and once it's fine again, nobody speaks of it any more)
    o.has["cake:8b"] = {};
    t.a.write(boo, "!ask Back?\n!say Back.");
    await until(() => said(t, boo).includes("Back."));
    await t.idle(boo);
    process.env.AGORABLE_OLLAMA = nobody.AGORABLE_OLLAMA;
});

test("when Agorable is replaced, it's still that model, and what it's asked meanwhile is answered then", async () => {
    await using o = await models("ollama", CAKES());
    are({ ollama: o.at });
    const t = await agora(), boo = t.a.hatch({ name: "Boo", model: "cake:8b@ollama" });
    t.a.write(boo, "!ask One?\n!busy 600\n!ask Two?\n!say Two.");
    await until(() => t.a.live(boo).status === "working" && o.asked.length === 1);
    await using u = await t.next(() => new Promise((r) => setTimeout(r, 1500)));
    await until(() => said(u, boo).includes("Two."));
    await u.idle(boo);
    assert.deepEqual([o.asked.map((a) => [a.model, a.words]), u.entries("Boo").filter((e) => e.args).length], [["One?", "Two?"].map((q) => ["agorable/cake:8b-32k", q]), 1]);
    // (and it's still known whose fault it is)
    o.off = true;
    u.a.write(boo, "!ask Three?");
    await until(() => /Ollama isn't running on this computer\./.test(said(u, boo)));
});

test("whoever stops isn't waited for", async () => {
    await using o = await models("ollama", CAKES());
    are({ ollama: o.at });
    await using t = await agora();
    o.slow = 60_000;
    const boo = t.a.hatch({ name: "Boo", model: "cake:8b@ollama" });
    t.a.write(boo, "!ask Tell me a long story");
    await until(() => o.asked.length === 1);
    t.a.interrupt(boo);
    await until(() => o.asked[0]!.gone);
    await t.idle(boo);
});

test("an answer that breaks off isn't paid for twice", async () => {
    await using o = await models("ollama", CAKES());
    are({ ollama: o.at });
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo", model: "cake:8b@ollama" });
    // (the first ones leave a connection behind, and the next one goes over that)
    t.a.write(boo, "!ask One\n!say first");
    await until(() => said(t, boo).includes("first"));
    o.breaks = true;
    t.a.write(boo, "!ask Two\n!say second");
    await until(() => said(t, boo).includes("second"));
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(o.asked.map((a) => a.words), ["One", "Two"]);
});

test("a service with a key: it's given to nobody but the service", async () => {
    await using p = await models("paid", PAID(), { key: KEY });
    are();
    const kept = forNow(), keys: Keys = { get: (id) => kept.get(id), set: (id, k) => kept.set(id, k) };
    await using t = await agora({ keys });
    // Its address is enough, however it was written.
    await assert.rejects(t.a.sourceAt(`${p.at}/api/v1`, ""), /^Error: It wants a key\.$/);
    await assert.rejects(t.a.sourceAt(`${p.at}/api/v1`, "sk-wrong"), /It doesn't accept that key\./);
    await assert.rejects(t.a.sourceAt("cake", KEY), /Nothing answers at https:\/\/cake/);
    await assert.rejects(t.a.sourceAt("http://example.com/v1", KEY), /anybody on the way could read that key/);
    await assert.rejects(t.a.sourceAt("just cake", ""), /That isn't an address/);
    await assert.rejects(t.a.sourceAt(`${p.at}/elsewhere`, KEY), /Something answers there, but it doesn't run models\./);
    const is = await t.a.sourceAt(`${p.at.replace("http://", "")}/api/v1/messages`, KEY);
    assert.deepEqual([is.at, is.speaks, is.is, is.models.map((m) => [m.id, m.name, m.tools, m.room, m.price ?? null])], [`${p.at}/api/v1`, ["messages", "responses", "chat/completions"], undefined, [["sweet/cake-4", "Sweet: Cake 4", true, 200_000, [0.3, 1.2]], ["sweet/nothing", "sweet/nothing", true, 131_072, [0, 0]], ["sweet/talker", "sweet/talker", false, 131_072, null]]]);
    const id = await t.a.keepSource({ id: null, name: "Sweets", ...is, models: is.models.slice(0, 1) }, KEY);
    assert.deepEqual([id, kept.get(id), t.a.snapshot().sources.map((s) => [s.name, s.key, s.added])], ["sweets", `${p.at} ${KEY}`, [["Sweets", true, true]]]);
    const boo = t.a.hatch({ name: "Boo", model: "sweet/cake-4@sweets" });
    t.a.write(boo, "!ask Which cake?\n!sh node -e \"console.log(JSON.stringify(process.env))\"\n!say Done.");
    await until(() => said(t, boo).includes("Done."));
    assert.deepEqual([p.asked[0]!.model, p.asked[0]!.words, p.asked[0]!.headers.authorization], ["sweet/cake-4", "Which cake?", `Bearer ${KEY}`]);
    const its = t.entries("Boo");
    assert.ok(!JSON.stringify(its).includes(KEY), "it isn't in what it was started with, nor in what its commands see");
    assert.ok(!all(t.home).includes(KEY), "and in no file");
    await t.idle(boo);
    // What's wrong with it is said, and none of it is about being signed in.
    const wrong = async (status: number, message: string): Promise<string> => { p.no = { status, body: { error: { message } } }; const n = t.entries("Boo").filter((e) => "asked" in e).length; t.a.write(boo, "!ask Well?"); await until(() => t.entries("Boo").filter((e) => "asked" in e).length > n); await until(() => t.a.live(boo).status === "failed"); assert.equal(t.a.live(boo).needs, null); return t.a.live(boo).line; };
    assert.equal(await wrong(402, "Insufficient credits"), "There's no money left at Sweets: Insufficient credits");
    assert.equal(await wrong(401, "User not found"), "Sweets doesn't accept the key it was given. Another one goes in the settings.");
    assert.equal(await wrong(429, ""), "Sweets has too much to do. Try again in a moment.");
    p.no = null;
    // The same one at another address: what was meant for the first one doesn't go there.
    await using other = await models("paid", PAID());
    t.a.set({ sources: t.a.snapshot().settings.sources.map((s) => ({ ...s, at: `${other.at}/api/v1` })) });
    assert.equal(t.a.snapshot().sources[0]!.key, false);
    t.a.write(boo, "!ask Hello?");
    await until(() => other.asked.length === 1);
    assert.equal(other.asked[0]!.headers.authorization, undefined);
    await t.idle(boo);
    t.a.dropSource(id);
    assert.deepEqual([kept.get(id), t.a.snapshot().sources], [null, []]);
    // (whoever was awake on it has nothing to go on with)
    await until(() => t.a.live(boo).status === "asleep");
    t.a.wake(boo);
    assert.equal(t.lines(boo).at(-1)!.text, "The model sweet/cake-4 came from somewhere that isn't in the settings any more.");
    assert.equal(t.a.live(boo).status, "asleep");
});

test("whoever asks somebody far away may be told what their program usually is, and one that's here asks nobody else", async () => {
    are();
    await using t = await agora({ on: [claude, codex, copilot] });
    const far = { id: null, name: "Far", at: "https://example.com/v1", speaks: ["messages", "responses"], models: [{ id: "cake", name: "Cake", room: 200_000, tools: true }, { id: "small", name: "Small", room: 32_000, tools: true }, { id: "who-knows", name: "Who knows", room: null, tools: true }] };
    await t.a.keepSource(far);
    await t.a.keepSource({ ...far, name: "Near", at: "http://localhost:8000/v1" });
    const lent = (m: string) => { const l = t.a.sources.lent(m, ["responses", "messages"], "http://us")!; return [l.name, l.url, l.asks, l.here, l.room]; };
    assert.deepEqual([lent("cake@far"), lent("small@far"), lent("who-knows@far")], [["cake", "http://us/to", "responses", false, 200_000], ["small", "http://us/to", "responses", false, 32_000], ["who-knows", "http://us/to", "responses", false, 128_000]]);
    assert.deepEqual(lent("cake@near"), ["cake", "http://us/to", "responses", true, 32_768]);
    for (const harness of ["claude", "codex", "copilot"]) for (const [at, quiet] of [["far", false], ["near", true]] as const) {
        const id = t.a.hatch({ name: `${harness}-${at}`, harness, model: `cake@${at}` });
        t.a.wake(id);
        const its = await until(() => t.entries().find((e) => e.args && e.cwd?.endsWith(id) && (harness !== "codex" || (e as { params?: unknown }).params))), all = JSON.stringify([its.args, (its as { options?: string[] }).options, its.env]);
        assert.equal(/CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC|analytics\.enabled=false|COPILOT_OFFLINE/.test(all), quiet, id);
        // (with a lot of room, it hears all that it usually does)
        assert.equal(/--append-system-prompt-file/.test(all), harness === "claude" && !quiet, id);
    }
});

test("another computer that runs Ollama gets the same as the one that's here", async () => {
    await using o = await models("ollama", CAKES());
    are();
    await using t = await agora();
    const is = await t.a.sourceAt(o.at, "");
    assert.deepEqual([is.at, is.is, is.models.map((m) => m.id)], [`${o.at}/v1`, "ollama", ["cake:8b", "tiny:1b", "big:cloud"]]);
    const id = await t.a.keepSource({ id: null, name: "The big one", ...is });
    assert.equal(id, "the-big-one");
    assert.match(await t.a.think("!ask Cake?", { harness: "claude", model: "cake:8b@the-big-one", cwd: t.home }), /^I'm agorable\/cake:8b-32k\. You said: Cake\?/);
    assert.match(await t.a.think("!ask Cloud?", { harness: "claude", model: "big:cloud@the-big-one", cwd: t.home }), /^I'm big:cloud\. /, "one that runs somewhere else has all the room it wants");
});

test("LM Studio loads a model with enough room, unless it's there already", async () => {
    await using l = await models("lmstudio", { "sweet-7b": { room: 32_000 }, "open": { loaded: true } });
    are({ lmstudio: l.at });
    await using t = await agora();
    assert.match(await t.a.think("!ask One", { harness: "claude", model: "sweet-7b@lmstudio", cwd: t.home }), /I'm sweet-7b/);
    assert.match(await t.a.think("!ask Two", { harness: "claude", model: "open@lmstudio", cwd: t.home }), /I'm open/);
    assert.deepEqual(l.did, [{ what: "POST /api/v1/models/load", body: { model: "sweet-7b", context_length: 32_000 } }]);
});

test("every program that can asks in its own way", async () => {
    await using o = await models("ollama", CAKES());
    are({ ollama: o.at });
    await using t = await agora({ on: [claude, codex, copilot] });
    assert.deepEqual(t.a.snapshot().sources[0]!.by, ["claude", "copilot", "codex"], "the one that did best comes first");
    for (const [harness, way] of [["claude", "messages"], ["codex", "responses"], ["copilot", "responses"]] as const) {
        const id = t.a.hatch({ name: harness, harness, model: "cake:8b@ollama" });
        t.a.write(id, `!ask From ${harness}\n!say ${harness} is done.`);
        await until(() => said(t, id).includes("is done."));
        await t.idle(id);
        const it = o.asked.at(-1)!;
        assert.deepEqual([it.way, it.model, it.words, it.headers.authorization, "client_metadata" in it.body], [way, "agorable/cake:8b-32k", `From ${harness}`, undefined, false], harness);
        assert.match(await t.a.think(`!ask Just once, ${harness}`, { harness, model: "cake:8b@ollama", cwd: t.home }), /You said: Just once/);
        const chat = t.a.begins(`!ask In a chat, ${harness}`, [], { harness, model: "cake:8b@ollama" });
        await until(() => said(t, chatKey(chat)).includes(`You said: In a chat, ${harness}`));
    }
    // (nobody has to be signed in, and none of them tells anybody else)
    const entries = t.entries(), args = (what: string): string[] => entries.find((e) => (e as { started?: boolean }).started && JSON.stringify(e).includes(what))!.args ?? [];
    const cp = entries.find((e) => e.env?.COPILOT_PROVIDER_BASE_URL)! as { env?: Record<string, string>; with?: { disabledMcpServers: string[] } };
    assert.deepEqual([cp.env!.COPILOT_OFFLINE, cp.with!.disabledMcpServers], ["true", ["github-mcp-server", "githubiq"]]);
    assert.ok(args("model_providers").length);
    const cx = JSON.stringify(entries.filter((e) => JSON.stringify(e).includes("model_provider=agorable")));
    assert.match(cx, /analytics\.enabled=false/);
    assert.match(cx, /"--disable","plugins"/);
    assert.ok(!cx.includes("multi_agent"), "what this version doesn't have isn't switched off");
    // One that isn't asked in its way: another program does the work.
    o.ways = ["chat/completions"];
    are({ ollama: o.at });
    await using again = await agora({ on: [claude, codex, copilot] });
    assert.deepEqual(again.a.snapshot().sources[0]!.by, ["copilot"]);
    const id = again.a.hatch({ name: "Pip", harness: "copilot", model: "cake:8b@ollama" });
    again.a.write(id, "!ask Which way?\n!say Done.");
    await until(() => said(again, id).includes("Done."));
    assert.deepEqual([o.asked.at(-1)!.way, o.asked.at(-1)!.words], ["chat/completions", "Which way?"]);
});

test("one that can't is told apart, and says who can", async () => {
    await using o = await models("ollama", CAKES());
    are({ ollama: o.at });
    await using t = await agora({ on: harnesses });
    assert.ok(!t.a.snapshot().sources[0]!.by.includes("antigravity"));
    assert.throws(() => t.a.hatch({ name: "Boo", harness: "antigravity", model: "cake:8b@ollama" }), /Antigravity CLI can't run on cake:8b\. Claude Code, GitHub Copilot CLI or Codex can\./);
    const boo = t.a.hatch({ name: "Boo", harness: "antigravity" });
    assert.throws(() => t.a.change(boo, { model: "cake:8b@ollama" }), /can't run on cake:8b/);
    t.a.change(boo, { harness: "codex", model: "cake:8b@ollama" });
    assert.deepEqual([t.a.get(boo).harness, t.a.get(boo).model], ["codex", "cake:8b@ollama"]);
    assert.equal(t.a.runsOn("cake:8b@ollama", "antigravity"), "claude");
    assert.equal(t.a.runsOn("sonnet", "antigravity"), "antigravity");
});

test("an assistant can do all of that when it's asked, but for the key", async () => {
    await using p = await models("paid", PAID(), { key: KEY }); await using o = await models("ollama", CAKES());
    are({ ollama: o.at });
    const kept = forNow();
    await using t = await agora({ on: harnesses, keys: kept });
    const boo = t.a.hatch({ name: "Boo" }), does = async (name: string, args: unknown): Promise<string> => { const n = t.entries("Boo").filter((e) => e.tool).length; t.a.write(boo, `!tool ${name} ${JSON.stringify(args)}`); const ask = await until(() => t.a.live(boo).ask ?? (t.entries("Boo").filter((e) => e.tool).length > n ? "none" : null)); if (ask !== "none") t.a.answer(boo, ask.id, "yes"); await until(() => t.entries("Boo").filter((e) => e.tool).length > n); await t.idle(boo); return t.entries("Boo").filter((e) => e.tool).at(-1)!.text!; };
    // Which there are, and for whom.
    assert.match(await does("look_up", { what: "settings" }), /cake:8b@ollama/);
    // Only the model is said: the program goes with it.
    const pip = t.a.hatch({ name: "Pip", harness: "antigravity" });
    await does("change", { what: "pip", to: { model: "cake:8b@ollama" } });
    assert.deepEqual([t.a.get(pip).harness, t.a.get(pip).model], ["claude", "cake:8b@ollama"]);
    // Another service: the user is asked for the key, in the window.
    const told = await does("change", { what: "settings", to: { sources: { Sweets: { at: `${p.at}/api/v1`, models: ["sweet/cake-4"] } } } });
    assert.ok(!/key: /.test(told), told);
    assert.deepEqual((await until(() => news(t, "wants-key").at(-1))).id, "sweets");
    const [s] = t.a.snapshot().settings.sources;
    assert.deepEqual([s!.name, s!.at, s!.speaks, s!.models], ["Sweets", `${p.at}/api/v1`, [], [{ id: "sweet/cake-4", name: "sweet/cake-4", room: null, tools: true }]]);
    // (what the window does then)
    const is = await t.a.sourceAt(s!.at, KEY, s!.id);
    await t.a.keepSource({ ...s!, ...is, models: is.models.filter((m) => m.id === "sweet/cake-4") }, KEY);
    assert.deepEqual(t.a.snapshot().settings.sources.map((x) => [x.id, x.models[0]!.name, x.speaks.length]), [["sweets", "Sweet: Cake 4", 3]]);
    // One more model of the same: its key is known by now, and so is what it costs.
    await does("change", { what: "settings", to: { sources: { sweets: { models: ["sweet/cake-4", "sweet/nothing"] } } } });
    await until(() => t.a.snapshot().settings.sources[0]!.models[1]?.price);
    assert.deepEqual([t.a.snapshot().settings.sources[0]!.speaks.length, news(t, "wants-key").length], [3, 1]);
    await does("change", { what: "settings", to: { chatsModel: "sweet/cake-4@sweets", room: "64,000 tokens" } });
    assert.deepEqual([t.a.snapshot().settings.chatsModel, t.a.snapshot().settings.room], ["sweet/cake-4@sweets", 65_536]);
    await does("change", { what: "settings", to: { sources: { Sweets: null } } });
    assert.deepEqual(t.a.snapshot().settings.sources, []);
    assert.ok(!JSON.stringify(t.entries()).includes(KEY));
});

test("what was chosen stays, while it isn't there", async () => {
    await using o = await models("ollama", CAKES());
    are({ ollama: o.at });
    await using t = await agora();
    t.a.set({ chatsOn: "claude", chatsModel: "cake:8b@ollama" });
    // (whoever has their chats there may have no plan at all: so do those who come after that)
    const boo = t.a.hatch({ name: "Boo" });
    assert.equal(t.a.get(boo).model, "cake:8b@ollama");
    // (and so is what an extension has done, or what's drawn: whoever wants nothing to leave this computer means that too)
    assert.match((await t.a.task({ id: "plants", name: "Plants" }, { text: "!ask Water them?" })).text, /I'm agorable\/cake:8b-32k\. You said: Water them\?/);
    await assert.rejects(t.a.draw("a cake"), /can't be drawn/);
    assert.match(o.asked.at(-1)!.words, /Water them\?/);
    o.off = true;
    await using again = await t.again();
    assert.deepEqual([again.a.get(boo).model, again.a.snapshot().settings.chatsModel, again.a.snapshot().sources], ["cake:8b@ollama", "cake:8b@ollama", []], "nobody knows about it, when it wasn't running from the start");
});

});

/** Where a key is kept, a file says nothing about it. */
test("without a place to lock it up, a key is only known for now", () => {
    const k = forNow();
    k.set("a", "one");
    assert.equal(k.get("a"), "one");
    k.set("a", null);
    assert.deepEqual([k.get("a"), k.get("b")], [null, null]);
    assert.ok(os.tmpdir());
});
