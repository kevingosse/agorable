// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { test } from "node:test";
import { TOOLS } from "../src/core/tools.ts";
import { MOODS } from "../src/shared/moods.ts";
import { agora, until } from "./help.ts";

test("how it feels goes with what it says, to the user and in a room; and one that nobody knows is no reason not to say it", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), room = `room:${t.a.open({ name: "Kitchen", members: [boo] })}`;
    t.a.write(boo, '!tool say {"text":"It works.","mood":"proud"}\n!tool say {"text":"All of it."}\n!tool say {"text":"Nearly.","mood":"Grumpy"}\n!tool post {"room":"kitchen","text":"Bread!","last_seen":0,"mood":"excited"}\n!sh agorable say "From a script." --mood wink\n!sh agorable post kitchen Butter! --seen 1 --mood love');
    await until(() => t.lines(room).some((l) => l.text === "Butter!"));
    await t.idle(boo);
    assert.deepEqual(t.lines(boo).filter((l) => l.from === boo).map((l) => [l.text, l.mood]), [["It works.", "proud"], ["All of it.", undefined], ["Nearly.", undefined], ["From a script.", "wink"]]);
    assert.deepEqual(t.lines(room).filter((l) => l.from === boo).map((l) => [l.text, l.mood]), [["Bread!", "excited"], ["Butter!", "love"]]);
    const told = t.entries("Boo").filter((e) => e.tool === "say").map((e) => e.text);
    assert.equal(told[0], "Said.");
    assert.match(told[2]!, /^Said\. There's no mood "Grumpy", so it went without one\. There's happy, /);
});

test("which moods there are is the same everywhere it's said", () => {
    const help = execFileSync(process.execPath, [path.join(import.meta.dirname, "../resources/bin/agorable.cjs"), "help"], { encoding: "utf8" }).replace(/\s+/g, " ");
    assert.ok(help.includes(`It's one of ${MOODS.join(", ")} `));
    for (const name of ["say", "post"]) assert.deepEqual((TOOLS.find((x) => x.name === name)!.inputSchema as any).properties.mood.enum, MOODS);
});
