// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for the public list of programs to run on, and for where those are downloaded from. The program in there is the stand-in
// for one that speaks the Agent Client Protocol.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { folder } from "./help.ts";
import { standIn } from "./others.ts";

const WINDOWS = process.platform === "win32";
export const HERE = `${{ win32: "windows", darwin: "darwin" }[process.platform as string] ?? "linux"}-${os.arch() === "arm64" ? "aarch64" : "x86_64"}`;

/** slow: how long it takes to download that, in ms. */
export async function pretendList({ slow = 0 } = {}) {
    const dir = folder(), name = WINDOWS ? "stella.cmd" : "stella", file = path.join(dir, "stella.tar.gz"), its = { asked: [] as string[], down: false, slow, agents: [] as object[] };
    fs.mkdirSync(path.join(dir, "in"));
    fs.writeFileSync(path.join(dir, "in", name), WINDOWS ? `@"${process.execPath}" "${standIn("acp")}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${standIn("acp")}" "$@"\n`, { mode: 0o755 });
    execFileSync(WINDOWS ? path.join(process.env.SystemRoot!, "System32", "tar.exe") : "tar", ["-czf", file, "-C", dir, "in"]);
    const packed = fs.readFileSync(file), sha256 = createHash("sha256").update(packed).digest("hex");
    const server = http.createServer((q, r) => {
        its.asked.push(q.url!);
        if (its.down) return void r.writeHead(500).end();
        if (q.url === "/registry.json") return void r.end(JSON.stringify({ version: "1.0.0", agents: its.agents }));
        if (q.url!.endsWith(".svg")) return void r.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="currentColor"/></svg>');
        if (!q.url!.endsWith(".tar.gz")) return void r.writeHead(404).end();
        r.writeHead(200, { "content-length": packed.length });
        r.write(packed.subarray(0, 100));
        setTimeout(() => r.end(packed.subarray(100)), its.slow).unref();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    /** One of them, as it's written there. */
    const one = (id: string, called: string, distribution: object, more: object = {}): object => ({ id, name: called, version: "1.0.0", description: `${called} does it all`, authors: [`${called} & Co`], license: "MIT", license_url: "", icon: `${at}/${id}.svg`, website: `https://example.com/${id}`, distribution, ...more });
    const binary = (more: object = {}): object => ({ binary: { [HERE]: { archive: `${at}/stella.tar.gz`, cmd: `./in/${name}`, args: ["--acp"], sha256, ...more } } });
    its.agents = [one("stella", "Stella", binary())];
    return { its, at: `${at}/registry.json`, one, binary, sha256, close: () => { server.closeAllConnections(); server.close(); } };
}
