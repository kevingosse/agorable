// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The process that holds the terminals, as it is in the app. Electron manages its memory in another way than Node does, and ends
// when it finds that it was damaged.

import { createRequire } from "node:module";
import { test } from "node:test";
import { manyEnds, port } from "../help.ts";

test("however one of them ends, the others go on, in the app too", () => manyEnds(() => port({ electron: createRequire(import.meta.url)("electron") as unknown as string })));
