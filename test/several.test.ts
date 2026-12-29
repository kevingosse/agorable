// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// More than one program to run on, on the same computer.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { harnesses, saysWhere } from "../src/core/harnesses.ts";
import type { Live } from "../src/shared/types.ts";
import { AHEAD, chatKey } from "../src/shared/types.ts";
import { agora, folder, until } from "./help.ts";
import { standIn } from "./others.ts";

process.env.AGORABLE_ANTIGRAVITY = standIn("antigravity");
const both = (o: Parameters<typeof agora>[0] = {}): ReturnType<typeof agora> => agora({ on: harnesses.filter((h) => ["claude", "antigravity"].includes(h.info.id)), ...o });

suite("several programs", { concurrency: 4 }, () => {

test("each one says what the user has for it, and where it is can be told", async () => {
    assert.deepEqual(harnesses.map((h) => [h.info.id, h.info.plan]), [["claude", "Your Claude plan"], ["codex", "Your ChatGPT plan"], ["antigravity", "Your Google AI plan"], ["copilot", "Your Copilot plan"]]);
    assert.equal(new Set(harnesses.map((h) => h.info.id)).size, harnesses.length);
    // (a variable that says where it is counts, even when there's nothing there: nothing else is looked for)
    for (const h of harnesses) {
        const before = process.env[saysWhere(h.info.id)];
        process.env[saysWhere(h.info.id)] = path.join(folder(), "nothing");
        assert.equal(await h.find(), null, h.info.id);
        if (before) process.env[saysWhere(h.info.id)] = before; else delete process.env[saysWhere(h.info.id)];
    }
});

test("what's new runs on the one that the user picked, or else on the first that's there", async () => {
    await using t = await both();
    assert.deepEqual([t.a.usual, t.a.blank().harness], ["claude", "claude"]);
    t.a.set({ chatsOn: "antigravity" });
    const boo = t.a.hatch({ name: "Boo" }), chat = chatKey(t.a.begins("Hello"));
    assert.equal(t.a.get(boo).harness, "antigravity");
    t.a.write(boo, "!say Here.");
    await until(() => t.lines(boo).some((l) => l.text === "Here.") && t.lines(chat).some((l) => l.text === "You said: Hello"));
    assert.deepEqual([...new Set(t.a.snapshot().chats.map((c) => c.harness))], ["antigravity"]);
    // another program has other models, and one body is only for one of them
    t.a.change(boo, { model: "gemini-4-neon-high" });
    t.a.change(boo, { harness: "claude", species: "clawd", coat: "terracotta" });
    assert.deepEqual([t.a.get(boo).model, t.a.get(boo).species], ["default", "clawd"]);
    t.a.change(boo, { harness: "antigravity" });
    assert.notEqual(t.a.get(boo).species, "clawd");
});

test("one that moves in goes on with the program that its instructions are for", async () => {
    await using t = await both();
    const at = (file: string): string => { const dir = path.join(folder(), "old-friend"); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, file), "You keep the bees."); return dir; };
    assert.deepEqual([at("CLAUDE.md"), at("GEMINI.md")].map((dir) => { const b = t.a.movesIn(dir); return [b.harness, b.says]; }), [["claude", ["CLAUDE.md"]], ["antigravity", ["GEMINI.md"]]]);
    assert.deepEqual([t.a.movesIn(folder()).harness, t.a.movesIn(folder()).says], ["claude", []]);
});

test("nobody's signed in: that's known before anything is asked, and what's asked then is answered", async () => {
    await using t = await both({ env: { PRETEND_SIGNED: "out" } });
    const is = (): Live | null | undefined => t.news.findLast((n) => n.type === "ahead")?.live;
    t.a.getReady();
    await until(() => is()?.needs === "sign-in");
    assert.deepEqual([t.a.snapshot().chats, t.entries("chat").filter((e) => e.got)], [[], []]);
    t.a.signIn(AHEAD);
    await until(() => is()?.needs === "terminal");
    // (the user may take their time)
    t.a.watch(AHEAD);
    t.a.clock(Date.now() + 10 * 60_000);
    for (const typed of ["", "1234", ""]) { await new Promise((r) => setTimeout(r, 700)); t.a.input(AHEAD, `${typed}\r`); }
    await until(() => is()?.status === "idle" && !is()?.needs);
    const chat = chatKey(t.a.begins("Hello"));
    assert.equal(is(), null, "it isn't ahead of anything any more");
    await until(() => t.lines(chat).some((l) => l.text === "You said: Hello"));
    assert.equal(t.entries("chat").filter((e) => "args" in e).length, 1, "it's the one that was there");
});

test("one that ends before anything was asked says why", async () => {
    await using t = await both({ env: { PRETEND_ENDS: "1" } });
    t.a.getReady();
    const n = await until(() => t.news.findLast((x) => x.type === "ahead" && x.why));
    assert.deepEqual([n.type === "ahead" && n.live, n.type === "ahead" && n.why], [null, "Claude Code ended by itself (code 3)."]);
});

});
