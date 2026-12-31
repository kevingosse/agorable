// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for npm's registry, with the stand-ins of those programs that Agorable downloads from there. What's in each package is
// where the real ones have it: deep in there, next to something else, or packed once more.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { brotliCompressSync } from "node:zlib";
import { folder } from "./help.ts";
import { standIn } from "./others.ts";
import { HERE as ON } from "./pretend-list.ts";

const WINDOWS = process.platform === "win32", HERE = `${process.platform}-${os.arch()}`;
const NAMES: Record<string, { name: string; at: string; br?: true; alias?: true }> = {
    claude: { name: "@anthropic-ai/claude-code", at: "package" }, codex: { name: "@openai/codex", at: "package/vendor/this-computer/bin", alias: true },
    copilot: { name: "@github/copilot", at: "package" }, grok: { name: "@xai-official/grok", at: "package/bin", br: true },
    // (that one isn't in there. Its file is all that comes from here, and the public list says where it is: see ofGoogle)
    antigravity: { name: "nowhere", at: "package" },
};
/** What starts the stand-in for one, as that version of it. */
export const script = (id: string, version: string): string => (WINDOWS ? `@set PRETEND_IS=${version}\r\n@"${process.execPath}" "${standIn(id)}" %*\r\n` : `#!/bin/sh\nPRETEND_IS=${version} exec "${process.execPath}" "${standIn(id)}" "$@"\n`);

/** slow: how long it takes to download one, in ms. */
export async function pretendNpm({ slow = 0 } = {}) {
    const dir = folder(), made = new Map<string, Buffer>(), its = { asked: [] as string[], version: "1.0.0", slow, down: false, /** The file isn't the one that it's said to be. */ other: false, /** It doesn't start. */ broken: false, /** There's none for this computer. */ none: false };
    const packed = (id: string, version: string): Buffer => {
        const key = `${id}-${version}${its.broken ? "-broken" : ""}`, { at, br } = NAMES[id]!, had = made.get(key);
        if (had) return had;
        const from = path.join(dir, key), name = WINDOWS ? `${id}.cmd` : id, text = its.broken ? (WINDOWS ? "@exit /b 3\r\n" : "#!/bin/sh\nexit 3\n") : script(id, version);
        fs.mkdirSync(path.join(from, at), { recursive: true });
        fs.writeFileSync(path.join(from, "package/README.md"), "It does it all.");
        // (something small with the same name isn't it)
        if (at !== "package") fs.writeFileSync(path.join(from, "package", name), "no");
        fs.writeFileSync(path.join(from, at, br ? `${name}.br` : name), br ? brotliCompressSync(text) : text);
        execFileSync(WINDOWS ? path.join(process.env.SystemRoot!, "System32", "tar.exe") : "tar", ["-czf", `${from}.tgz`, "-C", from, "package"]);
        const file = fs.readFileSync(`${from}.tgz`);
        made.set(key, file);
        return file;
    };
    const server = http.createServer((q, r) => {
        const url = decodeURIComponent(q.url!), [id, { name, alias }] = Object.entries(NAMES).find(([k, x]) => url.startsWith(`/${x.name}`) || url.startsWith(`/${k}-`)) ?? ["", { name: "" } as (typeof NAMES)[string]], says = (what: object): void => void r.end(JSON.stringify(what));
        its.asked.push(url);
        if (its.down || !id) return void r.writeHead(its.down ? 503 : 404).end();
        const v = its.version, own = alias ? `${v}-${HERE}` : v;
        if (url === `/${name}/latest`) return says({ name, version: v, optionalDependencies: its.none ? {} : { [`${name}-plan9-mips`]: v, [`${name}-${HERE}`]: alias ? `npm:${name}@${own}` : v } });
        if (url === `/${alias ? name : `${name}-${HERE}`}/${own}`) return says({ version: own, dist: { tarball: `http://${q.headers.host}/${id}-${own}.tgz`, integrity: `sha512-${createHash("sha512").update(its.other ? "something else" : packed(id, v)).digest("base64")}` } });
        if (url !== `/${id}-${own}.tgz`) return void r.writeHead(404).end();
        const file = packed(id, v);
        r.writeHead(200, { "content-length": file.length });
        r.write(file.subarray(0, 100));
        setTimeout(() => r.end(file.subarray(100)), its.slow).unref();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    /** What the public list says of Antigravity (see pretend-list.ts). */
    const ofGoogle = (): object => ({ binary: { [ON]: { archive: `${at}/antigravity-${its.version}.tgz`, cmd: `./package/antigravity${WINDOWS ? ".cmd" : ""}`, args: ["acp"], sha256: createHash("sha256").update(packed("antigravity", its.version)).digest("hex") } } });
    return { its, at, ofGoogle, close: () => { server.closeAllConnections(); server.close(); } };
}
