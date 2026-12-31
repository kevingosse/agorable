// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where pictures were pasted in a text, and what an assistant is told about that.

import assert from "node:assert/strict";
import { test } from "node:test";
import { withFiles } from "../src/core/words.ts";
import { counted, later, without } from "../src/shared/pictures.ts";

test("one that's taken out takes its mark along, and those after it move up", () => {
    const text = "See [Image 1], then [Image 2] and [Image 3].";
    assert.equal(without(text, 2, 3), "See [Image 1], then and [Image 2].");
    assert.equal(without(text, 3, 3), "See [Image 1], then [Image 2] and.");
    assert.equal(without("[Image 1] [Image 2] [Image 3] ", 1, 3), "[Image 1] [Image 2] ");
    assert.equal(without("[Image 1][Image 2]", 1, 2), "[Image 1]");
    assert.equal(without("See [Image 1] and [Image 9]", 1, 2), "See and [Image 9]", "one that never was there is only a text");
});

test("a text that comes after another one goes on counting", () => {
    assert.equal(later("[Image 1] or [Image 2]", 2, ["/tmp/a.png"]), "[Image 3] or [Image 2]");
    assert.equal(later("[Image 1]", 0, ["/tmp/a.png"]), "[Image 1]");
});

test("an assistant is told which picture is which, when the text says where they are", () => {
    const files = ["/tmp/a.png", "/tmp/list.txt", "/tmp/b.jpg"];
    assert.deepEqual([counted("[Image 2]", files), counted("[Image 3]", files), counted("[Image 0]", files), counted("", files)], [2, 0, 0, 0]);
    assert.equal(withFiles("Like [Image 2]", files), "Like [Image 2]\n\nFiles that go with it:\n- [Image 1] /tmp/a.png\n- /tmp/list.txt\n- [Image 2] /tmp/b.jpg");
    assert.equal(withFiles("Like that", files.slice(0, 1)), "Like that\n\nA file that goes with it:\n- /tmp/a.png");
    assert.equal(withFiles("[Image 1]"), "[Image 1]");
});
