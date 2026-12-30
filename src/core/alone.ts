// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// One folder is for one Agorable at a time. Two of them would wake everybody up twice, do what's set for a time twice, and write
// over each other's files. The way to the first one is named after the folder, and the system closes it when that one ends,
// however it ends: so nothing stays locked.

import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";

/** Takes that folder, until what comes back is called. Null: somebody has it already, and was asked to show itself. */
export async function alone(home: string, show: () => void): Promise<(() => void) | null> {
    fs.mkdirSync(home, { recursive: true });
    // (the same folder has more than one name: small letters or not, a link, a drive that stands for a folder)
    const real = fs.realpathSync.native(home), name = `agorable-${createHash("sha256").update(process.platform === "linux" ? real : real.toLowerCase()).digest("hex").slice(0, 24)}`;
    const at = process.platform === "win32" ? `\\\\.\\pipe\\${name}` : path.join(os.tmpdir(), `${name}.sock`);
    for (let tries = 0; ; tries++) {
        const server = net.createServer((s) => { s.on("error", () => {}); s.end(); show(); });
        const taken = await new Promise<string | null>((done) => { server.once("error", (err: NodeJS.ErrnoException) => done(err.code ?? "?")); server.listen(at, () => done(null)); });
        if (!taken) { server.on("error", () => {}); server.unref(); return () => { server.close(); }; }
        if (taken !== "EADDRINUSE") throw new Error(`Agorable can't tell whether it's open already (${taken}).`);
        const there = await new Promise<boolean>((done) => { const s = net.connect(at, () => { s.end(); done(true); }); s.on("error", () => done(false)); });
        if (there || tries > 4) return null;
        // (somewhere else than on Windows, its file stays when it crashes. And it may have ended just now)
        if (process.platform !== "win32") fs.rmSync(at, { force: true });
        await new Promise((r) => setTimeout(r, 200));
    }
}
