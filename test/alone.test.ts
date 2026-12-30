// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// One folder is for one Agorable at a time.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as path from "node:path";
import { suite, test } from "node:test";
import { pathToFileURL } from "node:url";
import { alone } from "../src/core/alone.ts";
import { folder, until } from "./help.ts";

suite("alone", { concurrency: 4 }, () => {

test("the second one isn't let in, and the first one shows itself", async () => {
    const home = folder(), other = folder();
    let shown = 0;
    const leave = await alone(home, () => { shown++; });
    assert.ok(leave);
    const same = process.platform === "linux" ? home : home.toUpperCase();
    assert.equal(await alone(same, () => {}), null, "whatever way it's written");
    await until(() => shown === 1);
    const elsewhere = await alone(other, () => {});
    assert.ok(elsewhere, "another folder is another Agorable");
    elsewhere();
    leave();
    const next = await alone(home, () => {});
    assert.ok(next, "once it's closed, the next one can have it");
    next();
});

test("one that's killed leaves nothing locked", async () => {
    const home = folder(), child = spawn(process.execPath, ["--input-type=module", "-e", `import { alone } from ${JSON.stringify(pathToFileURL(path.join(import.meta.dirname, "../src/core/alone.ts")).href)}; console.log(!!(await alone(${JSON.stringify(home)}, () => {}))); setInterval(() => {}, 1000);`], { stdio: ["ignore", "pipe", "inherit"] });
    let said = "";
    child.stdout.on("data", (d) => { said += String(d); });
    await until(() => /true/.test(said));
    assert.equal(await alone(home, () => {}), null);
    child.kill("SIGKILL");
    await until(() => child.exitCode !== null || child.signalCode !== null);
    const leave = await alone(home, () => {});
    assert.ok(leave);
    leave();
});

});
