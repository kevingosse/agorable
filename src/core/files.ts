// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Reading and writing files so that a crash, or somebody else reading them, never finds half of one.

import * as fs from "node:fs";
import * as path from "node:path";

/** Written next to it, then put in its place. mode: who may read it, when that isn't everybody. */
export function write(file: string, text: string | Uint8Array, mode?: number): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const beside = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(beside, text, mode === undefined ? {} : { mode });
    for (let left = 5; ; left--) {
        try { fs.renameSync(beside, file); return; } catch (err) {
            // (on Windows, an antivirus or an editor may hold the file for a moment)
            if (!left || !["EPERM", "EACCES", "EBUSY"].includes((err as NodeJS.ErrnoException).code ?? "")) { fs.rmSync(beside, { force: true }); throw err; }
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
        }
    }
}

export const writeJson = (file: string, what: unknown): void => write(file, `${JSON.stringify(what, null, 4)}\n`);

/** What couldn't be written yet, by file. (null: that file isn't to be there) */
const late = new Map<string, string | null>();
let soon: NodeJS.Timeout | null = null;
/** Notes something down that Agorable keeps by itself, or takes that file away. Nobody has asked for that, so nobody is told when it
 *  can't be done, and what was going on goes on: the disk may be full, or somebody may hold that file. It's tried again until it's
 *  there, and whoever reads that file meanwhile gets what should be in it. */
export function note(file: string, what: unknown): void {
    late.delete(file);
    const text = what === null ? null : `${JSON.stringify(what, null, 4)}\n`;
    try { if (text === null) fs.rmSync(file, { force: true }); else write(file, text); } catch (err) {
        if (!late.size) console.error(err);
        late.set(file, text);
        soon ??= setTimeout(() => { soon = null; noteAll(); }, 2000).unref();
    }
}
/** Tries again now. */
export function noteAll(): void { for (const [file, text] of [...late]) note(file, text === null ? null : JSON.parse(text)); }

export function read(file: string): string | null {
    if (late.has(file)) return late.get(file)!;
    try { return fs.readFileSync(file, "utf8"); } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
    }
}

/** What's in a JSON file, or null when there's none. One that can't be read as JSON is kept aside, not written over. */
export function readJson<T>(file: string): T | null {
    const text = read(file);
    if (text === null) return null;
    try { return JSON.parse(text) as T; } catch {
        const aside = `${file}.damaged-${Date.now()}`;
        fs.renameSync(file, aside);
        console.error(`${file} isn't valid JSON. It's now ${aside}`);
        return null;
    }
}

/** A name for a folder: small letters, digits and dashes, and never one that Windows keeps for itself. */
export function slug(name: string, taken: (id: string) => boolean = () => false): string {
    let id = name.toLowerCase().normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "nameless";
    if (/^(con|prn|aux|nul|com\d|lpt\d)$/.test(id)) id = `${id}-1`;
    if (!taken(id)) return id;
    for (let i = 2; ; i++) if (!taken(`${id}-${i}`)) return `${id}-${i}`;
}

/** Whether that's the name of a folder made by slug, and not a way out of where it should be. */
export const isSlug = (id: unknown): id is string => typeof id === "string" && /^[\p{L}\p{N}]+(-[\p{L}\p{N}]+)*$/u.test(id);
