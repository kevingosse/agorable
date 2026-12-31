// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How full the context is of whoever's awake: each program tells that in its own way, or writes it down.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { means as acp } from "../src/core/acp.ts";
import { claude, sumsAt, usedIn } from "../src/core/claude.ts";
import { fresh, means as codex } from "../src/core/codex.ts";
import { copilot } from "../src/core/copilot.ts";
import { grok } from "../src/core/grok.ts";
import { inWords, share, tokens } from "../src/shared/context.ts";
import { agora, folder, until } from "./help.ts";

const lines = (...all: object[]): string => all.map((l) => `${JSON.stringify(l)}\n`).join("");
const answer = (used: number, more: object = {}): object => ({ type: "assistant", ...more, message: { usage: { input_tokens: 2, cache_creation_input_tokens: 98, cache_read_input_tokens: used - 200, output_tokens: 100 } } });

suite("context", { concurrency: true }, () => {

test("in words, and how much of the way there it is", () => {
    assert.deepEqual([640, 1499, 178_600, 999_499, 999_600, 1_250_000].map(tokens), ["640", "1k", "179k", "999k", "1M", "1.3M"]);
    assert.deepEqual(inWords({ used: 178_600, size: 1e6, sums: 367_000 }), ["179k of 1M tokens", "Summed up at about 367k"]);
    assert.deepEqual([share({ used: 50, size: 200 }), share({ used: 50, size: 200, sums: 100 }), share({ used: 300, size: 200 })], [0.25, 0.5, 1]);
});

test("the programs that tell it", async () => {
    const usage = (threadId: string, modelContextWindow: number | null) => codex({ method: "thread/tokenUsage/updated", params: { threadId, turnId: "t", tokenUsage: { total: { totalTokens: 900_000 }, last: { totalTokens: 41_000 }, modelContextWindow } } }, fresh("mine", "/cake"));
    assert.deepEqual(usage("mine", 258_000), [{ is: "context", used: 41_000, size: 258_000 }], "what it has now, not all that it ever had");
    assert.deepEqual([usage("a helper's", 258_000), usage("mine", null)], [[], []]);
    assert.deepEqual(acp({ sessionUpdate: "usage_update", used: 53_000, size: 200_000, cost: { amount: 1, currency: "USD" } }, { on: false } as never), [{ is: "context", used: 53_000, size: 200_000 }]);
    const record = { type: "session.usage_record", data: { usage: { inputTokens: 33_217, outputTokens: 18, cacheReadTokens: 33_000, maxPromptTokens: 872_000 } } };
    assert.deepEqual(copilot.log!.means(record), [{ is: "context", used: 33_235, size: 872_000 }]);
    assert.deepEqual(copilot.log!.means({ ...record, agentId: "a helper" }), []);
    const dir = folder(), at = { cwd: dir, env: {} }, transcriptPath = path.join(dir, "updates.jsonl");
    await assert.rejects(grok.context!({ transcriptPath }, at), "(it isn't there before the end of the first turn, and whoever asks knows that)");
    fs.writeFileSync(path.join(dir, "signals.json"), JSON.stringify({ contextTokensUsed: 19_376, contextWindowTokens: 256_000 }));
    assert.deepEqual([await grok.context!({ transcriptPath }, at), await grok.context!({ transcriptPath, subagentType: "help" }, at)], [{ used: 19_376, size: 256_000 }, null]);
});

test("what Claude Code writes down: its last answer, however much comes after that, or what's left once that was summed up", async () => {
    const file = path.join(folder(), "it.jsonl"), used = async (text: string): Promise<number | null> => { fs.writeFileSync(file, text); return usedIn(file); };
    assert.equal(await used(""), null);
    assert.equal(await used(lines(answer(5000), answer(7000), { type: "user" })), 7000);
    assert.equal(await used(lines(answer(7000), answer(90, { isSidechain: true }), { type: "assistant", message: { usage: { input_tokens: 0, output_tokens: 0 } } })), 7000, "neither a helper's, nor what only says that something went wrong");
    assert.equal(await used(lines(answer(7000), { type: "user", content: "x".repeat(700_000) }) + '{"type":"assistant","message":{"usage":{"inp'), 7000);
    assert.equal(await used(lines(answer(368_000), { type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 368_938, postTokens: 49_962 } })), 49_962);
    assert.equal(await used(lines({ type: "system", subtype: "compact_boundary", compactMetadata: { postTokens: 49_962 } }, answer(60_000))), 60_000);
});

test("where Claude Code sums it up by itself, with all that can be set about that", async () => {
    const dir = folder(), home = folder(), env = { CLAUDE_CONFIG_DIR: home, CLAUDE_CODE_AUTO_COMPACT_WINDOW: "", CLAUDE_CODE_MAX_OUTPUT_TOKENS: "", CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "", DISABLE_AUTO_COMPACT: "", DISABLE_COMPACT: "" };
    const at = (size: number, model: string, more: object = {}): number | null => sumsAt(size, model, { cwd: dir, env: { ...env, ...more } }), set = (s: object): void => fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify(s));
    assert.deepEqual([at(1e6, "claude-opus-5-6"), at(1e6, "claude-opus-4-6[1m]"), at(200_000, "claude-opus-4-6")], [367_000, 967_000, 167_000]);
    assert.deepEqual([at(1e6, "claude-opus-5-6", { CLAUDE_CODE_AUTO_COMPACT_WINDOW: "500k" }), at(200_000, "claude-opus-4-6", { CLAUDE_CODE_AUTO_COMPACT_WINDOW: "1M" }), at(1e6, "claude-opus-5-6", { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "50" })], [467_000, 167_000, 200_000]);
    set({ autoCompactWindow: 300_000, modelSettings: { "claude-opus-5-6": { autoCompactWindow: 1_000_000 }, "claude-haiku-5-5": { autoCompactWindow: "auto" } } });
    assert.deepEqual([at(1e6, "claude-opus-5-6"), at(1e6, "claude-sonnet-5-6"), at(1e6, "claude-haiku-5-5")], [967_000, 267_000, 367_000]);
    assert.equal(at(1e6, "claude-opus-5-6", { DISABLE_AUTO_COMPACT: "1" }), null);
    set({ autoCompactEnabled: false });
    assert.equal(at(1e6, "claude-opus-5-6"), null);
    // One from somewhere else, that has little room: it was told that there's more than that.
    const file = path.join(dir, "it.jsonl"), small = { CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST: "1", CLAUDE_CODE_MAX_OUTPUT_TOKENS: "4096" };
    set({});
    fs.writeFileSync(file, lines(answer(9000)));
    assert.deepEqual(await claude.context!({ transcript_path: file, model: "cake:8b", context_window: { context_window_size: 32_768 + 13_000 - 6554 } }, { cwd: dir, env: { ...env, ...small } }), { used: 9000, size: 32_768, sums: 22_118 });
    assert.equal(await claude.context!({ transcript_path: file, agent_id: "a helper", context_window: { context_window_size: 200_000 } }, { cwd: dir, env }), null);
});

test("it's known for as long as somebody's awake, and an assistant who's asked can say it", async () => {
    await using t = await agora({ env: { DISABLE_AUTO_COMPACT: "", DISABLE_COMPACT: "", CLAUDE_CODE_AUTO_COMPACT_WINDOW: "", CLAUDE_CODE_MAX_OUTPUT_TOKENS: "", CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "", CLAUDE_CONFIG_DIR: folder() } });
    const boo = t.a.hatch({ name: "Boo" }), context = () => t.a.live(boo).context;
    assert.equal(context(), null);
    t.a.write(boo, "!say Nothing yet.");
    await t.idle(boo);
    assert.equal(context(), null);
    t.a.write(boo, "!context 179000\n!busy 10\n!tool look_up {\"what\":\"you\"}");
    await until(() => context());
    assert.deepEqual(context(), { used: 179_000, size: 1_000_000, sums: 367_000 });
    assert.match((await until(() => t.entries("Boo").find((e) => e.tool === "look_up"))).text!, /that's you\. Its context: 179k of 1M tokens\. Summed up at about 367k\. With change:/);
    // Something that's only written down after the last of its hooks counts, too. And it has gone past where that would be.
    await t.idle(boo);
    t.a.write(boo, "!context 420000");
    await until(() => context()!.used === 420_000);
    assert.deepEqual(context(), { used: 420_000, size: 1_000_000 });
    t.a.stop(boo);
    await until(() => t.a.live(boo).status === "asleep");
    assert.equal(context(), null);
});

});
