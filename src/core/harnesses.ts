// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The programs that assistants and chats can run on, in the order that the user sees them in.

import { antigravity } from "./antigravity.ts";
import { claude } from "./claude.ts";
import { codex } from "./codex.ts";
import { copilot } from "./copilot.ts";
import { grok } from "./grok.ts";
import type { Harness } from "./harness.ts";

export const harnesses: Harness[] = [claude, codex, antigravity, copilot, grok];
/** The variable that says where one of them is. Then it's looked for nowhere else. */
export const saysWhere = (id: string): string => `AGORABLE_${id.toUpperCase()}`;
