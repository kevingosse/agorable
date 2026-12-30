// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Comes first in what an extension runs with Node: it's Agorable that does that, so that nobody needs Node for it. This is what's
// different then, and it shouldn't be.
"use strict";
const cp = require("node:child_process"), fs = require("node:fs"), tty = require("node:tty"), { syncBuiltinESMExports } = require("node:module"), { promisify } = require("node:util");

// What it starts has nothing to do with that: another app that's made like Agorable would only be Node as well.
delete process.env.ELECTRON_RUN_AS_NODE;

// Except when it starts Node once more, the way Node says to: that would open Agorable. (fork() knows about that already.)
const again = ([file, ...more]) => {
    if (file !== process.execPath) return [file, ...more];
    const args = Array.isArray(more[0]) ? more.shift() : [], own = typeof more[0] === "object" || more[0] === undefined ? more.shift() : null;
    return [file, args, { ...own, env: { ...(own?.env ?? process.env), ELECTRON_RUN_AS_NODE: "1" } }, ...more];
};
for (const name of ["spawn", "spawnSync", "execFile", "execFileSync"]) {
    const real = cp[name], too = real[promisify.custom];
    cp[name] = (...all) => real(...again(all));
    if (too) cp[name][promisify.custom] = (...all) => too(...again(all));
}
syncBuiltinESMExports();

// In a terminal on Windows it isn't given what's typed there. It has to ask for that itself.
if (process.platform === "win32" && process.versions.electron && tty.isatty(1) && !tty.isatty(0) && fs.fstatSync(0).isCharacterDevice()) {
    let typed;
    Object.defineProperty(process, "stdin", { configurable: true, enumerable: true, get: () => (typed ??= new tty.ReadStream(fs.openSync("\\\\.\\CONIN$", "r+"))) });
}
