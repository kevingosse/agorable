// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the user has in their programs for themselves. None of that counts here, as each program has a folder of Agorable's for its
// settings (see configs.ts). But they may want some of it here too: so it's looked at, and nothing in there is ever changed.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Settings } from "../shared/types.ts";
import type { Harness } from "./harness.ts";

/** Each folder where the user has that program set up, of those that anybody knows of: where their environment says, where it usually is,
 *  and wherever else they've said. */
export function places({ info: { id, config }, inside }: Pick<Harness, "info" | "inside">, looksIn: Settings["looksIn"]): string[] {
    const all = [config && process.env[config], inside?.usual && path.join(os.homedir(), inside.usual), ...(looksIn[id] ?? [])].flatMap((d) => (d ? [path.resolve(d)] : []));
    return [...new Set(all)].filter((d) => fs.existsSync(d));
}
