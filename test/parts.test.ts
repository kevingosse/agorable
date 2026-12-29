// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from "node:assert/strict";
import { test } from "node:test";
import { arranged } from "../src/shared/parts.ts";

test("the parts of the list, in the user's order: what's new has its place in it, and what's gone leaves none", () => {
    const usual = ["rooms", "assistants", "chats"];
    assert.deepEqual(arranged([]), usual);
    assert.deepEqual(arranged(usual, ["x:a", "x:b"]), ["rooms", "assistants", "x:a", "x:b", "chats"]);
    assert.deepEqual(arranged(["chats", "x:a", "rooms", "assistants"], ["x:a", "x:b"]), ["chats", "x:a", "rooms", "assistants", "x:b"]);
    assert.deepEqual(arranged(["assistants", "x:gone", "assistants", "chats", "nothing"]), ["assistants", "rooms", "chats"]);
    assert.deepEqual(arranged(["chats"]), ["rooms", "assistants", "chats"]);
    assert.deepEqual(arranged(["chats", "assistants"], usual), ["chats", "assistants", "rooms"]);
});
