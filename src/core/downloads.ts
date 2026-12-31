// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Getting a program from somewhere else. It only comes from where nobody on the way can change it, and only when it's known what its
// file has to look like: that's checked before anything looks into it.

import * as cp from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { inWindows, short, WINDOWS } from "./running.ts";

/** Nobody on the way can change what comes from there. */
export const SAFE = /^(https:\/\/|http:\/\/127\.0\.0\.1:)[^\s"'<>]+$/;
/** The biggest file that's downloaded. */
const MOST = 1024 ** 3;

/** What a file has to be. */
export interface Sum { by: "sha256" | "sha512"; as: "hex" | "base64"; is: string }
/** What the user sees of it: how much has come, from 0 to 1. Null: nobody knows how much there is. */
export type Tells = (share: number | null) => void;

/** Asks something of a place like that. ms: how long it's waited for. */
export async function asked(at: string, signal: AbortSignal | null = null, ms = 12_000): Promise<Response> {
    const soon = AbortSignal.timeout(ms), r = await fetch(at, { signal: signal ? AbortSignal.any([signal, soon]) : soon }).catch((err: unknown) => { throw signal?.aborted ? err : away(at); });
    if (!r.ok) throw new Error(`${new URL(at).host} says ${r.status}.`);
    return r;
}
const away = (at: string): Error => new Error(`${new URL(at).host} can't be reached. Is this computer online?`);

export async function download(at: string, to: string, sum: Sum, tells: Tells, signal: AbortSignal): Promise<void> {
    const r = await fetch(at, { signal }).catch((err: unknown) => { throw signal.aborted ? err : away(at); });
    if (!r.ok || !r.body) throw new Error(`${new URL(at).host} says ${r.status}.`);
    const all = Number(r.headers.get("content-length")) || 0, hash = createHash(sum.by), out = fs.createWriteStream(to);
    let come = 0, told = 0, full: Error | null = null;
    out.on("error", (err: NodeJS.ErrnoException) => { full = err.code === "ENOSPC" ? new Error("There isn't enough room for it on this disk.") : err; });
    try {
        await pipeline(Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]), async function* (from) {
            for await (const part of from as AsyncIterable<Buffer>) {
                if ((come += part.length) > MOST) throw full = new Error("It's too big.");
                hash.update(part);
                // (that it's all there is said once it's the right file)
                if (come !== all && Date.now() - told > 200) { told = Date.now(); tells(all ? Math.min(1, come / all) : null); }
                yield part;
            }
        }, out, { signal });
    } catch (err) { throw full ?? (signal.aborted ? err : new Error(`${new URL(at).host} stopped halfway. Is this computer still online?`)); }
    if (hash.digest(sum.as) !== sum.is) throw new Error("That isn't the file that it's said to be, so nothing of it was used.");
}

/** (Windows and macOS have one that also opens .zip) */
export function unpack(file: string, to: string): Promise<void> {
    const zip = /\.zip$/i.test(file) && !WINDOWS && process.platform !== "darwin", run = zip ? ["unzip", "-q", file, "-d", to] : [WINDOWS ? inWindows("tar.exe") : "tar", "-xf", file, "-C", to];
    return new Promise((done, fail) => { cp.execFile(run[0]!, run.slice(1), { windowsHide: true, maxBuffer: 1024 ** 2 }, (err, _, said) => (err ? fail(new Error(`It can't be unpacked: ${short(said.trim() || err.message, 200)}`)) : done())); });
}
/** What it's packed in, going by its name: "zip", or "tar" for all that tar opens. Null: that's the program itself. */
export const packedIn = (at: string): "zip" | "tar" | null => { const [, end] = /\.(zip|tar|tgz|tbz2|tar\.\w+)$/i.exec(decodeURIComponent(path.posix.basename(new URL(at).pathname))) ?? []; return !end ? null : /^zip$/i.test(end) ? "zip" : "tar"; };

/** Whether that's in there, wherever its links lead. */
export const within = (file: string, dir: string): boolean => { const rest = path.relative(fs.realpathSync(dir), fs.realpathSync(file)); return !!rest && !rest.startsWith("..") && !path.isAbsolute(rest); };
/** Deletes that. False: something in there still runs. (Windows doesn't let go of a program that does. It may need what's next to it, so
 *  that one goes first) */
export async function drop(what: string): Promise<boolean> {
    try {
        const all = WINDOWS && fs.statSync(what).isDirectory() ? fs.readdirSync(what, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.exe$/i.test(e.name)).map((e) => path.join(e.parentPath, e.name)) : [], size = (f: string): number => fs.statSync(f).size;
        for (const f of all.sort((a, b) => size(b) - size(a))) await fs.promises.unlink(f);
        await fs.promises.rm(what, { recursive: true, force: true, maxRetries: 3 });
        return true;
    } catch { return false; }
}
