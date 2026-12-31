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
    const dir = folder(), name = WINDOWS ? "stella.cmd" : "stella", script = path.join(dir, "in", name), its = { asked: [] as string[], down: false, slow, agents: [] as object[] };
    fs.mkdirSync(path.join(dir, "in"));
    fs.writeFileSync(script, WINDOWS ? `@"${process.execPath}" "${standIn("acp")}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${standIn("acp")}" "$@"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, "in", "broken.cmd"), WINDOWS ? "@ping -n 2 127.0.0.1 >nul\r\n@exit 3\r\n" : "#!/bin/sh\nsleep 1\nexit 3\n", { mode: 0o755 });
    /** Its versions: they do the same, and only what's next to the program is another. */
    const packed = ["1", "2"].map((n) => {
        const file = path.join(dir, `stella-${n}.tar.gz`);
        fs.writeFileSync(path.join(dir, "in", "NEWS"), `Version ${n}`);
        execFileSync(WINDOWS ? path.join(process.env.SystemRoot!, "System32", "tar.exe") : "tar", ["-czf", file, "-C", dir, "in"]);
        return fs.readFileSync(file);
    }), sums = packed.map((p) => createHash("sha256").update(p).digest("hex")), sha256 = sums[0]!;
    const server = http.createServer((q, r) => {
        its.asked.push(q.url!);
        if (its.down) return void r.writeHead(500).end();
        if (q.url === "/registry.json") return void r.end(JSON.stringify({ version: "1.0.0", agents: its.agents }));
        if (q.url!.endsWith(".svg")) return void r.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="currentColor"/></svg>');
        const file = packed[Number(/^\/stella-(\d)\.tar\.gz$/.exec(q.url!)?.[1]) - 1];
        if (!file) return void r.writeHead(404).end();
        r.writeHead(200, { "content-length": file.length });
        r.write(file.subarray(0, 100));
        setTimeout(() => r.end(file.subarray(100)), its.slow).unref();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    /** One of them, as it's written there. */
    const one = (id: string, called: string, distribution: object, more: object = {}): object => ({ id, name: called, version: "1.0.0", description: `${called} does it all`, authors: [`${called} & Co`], license: "MIT", license_url: "", icon: `${at}/${id}.svg`, website: `https://example.com/${id}`, distribution, ...more });
    const binary = (more: object = {}): object => ({ binary: { [HERE]: { archive: `${at}/stella-1.tar.gz`, cmd: `./in/${name}`, args: ["--acp"], sha256, ...more } } });
    /** There's another version of it from now on. */
    const next = (): void => { its.agents = [one("stella", "Stella", binary({ archive: `${at}/stella-2.tar.gz`, sha256: sums[1] }), { version: "1.1.0" })]; };
    its.agents = [one("stella", "Stella", binary())];
    return { its, at: `${at}/registry.json`, one, binary, next, script, sha256, sums, close: () => { server.closeAllConnections(); server.close(); } };
}
