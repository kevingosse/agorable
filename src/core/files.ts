// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Reading and writing files so that a crash, or somebody else reading them, never finds half of one.

import * as fs from "node:fs";
import * as path from "node:path";

/** Written next to it, then put in its place. */
export function write(file: string, text: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const beside = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(beside, text);
    for (let left = 5; ; left--) {
        try { fs.renameSync(beside, file); return; } catch (err) {
            // (on Windows, an antivirus or an editor may hold the file for a moment)
            if (!left || !["EPERM", "EACCES", "EBUSY"].includes((err as NodeJS.ErrnoException).code ?? "")) { fs.rmSync(beside, { force: true }); throw err; }
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
        }
    }
}

export const writeJson = (file: string, what: unknown): void => write(file, `${JSON.stringify(what, null, 4)}\n`);

export function read(file: string): string | null {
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
