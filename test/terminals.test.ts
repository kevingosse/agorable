// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The process that holds all the terminals: what happens to one of them isn't felt by the others.

import assert from "node:assert/strict";
import { test } from "node:test";
import { Terminals } from "../src/core/terminals.ts";
import type { Port } from "../src/core/terminals.ts";
import { manyEnds, port, run, until } from "./help.ts";

test("however one of them ends, the others go on", () => manyEnds(() => port()));

test("when they're all lost, that's said, and the next one is there again", async () => {
    const made: Port[] = [], t = new Terminals(() => { const p = port(); made.push(p); return p; });
    try {
        const one = run(t, "one", "console.log('here'); setInterval(() => {}, 1000)");
        await one.shows("here");
        made[0]!.close();
        await until(() => one.ended);
        assert.match(one.why, /ended/);
        assert.equal(await one.at.look(), "");
        one.at.write("nobody gets this");
        const two = run(t, "two", "console.log('here again'); setInterval(() => {}, 1000)");
        await two.shows("here again");
        assert.equal(made.length, 2);
    } finally { await t.close(); }
});
