// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What goes on without Agorable can't need Agorable's own files on Windows: the installer of a newer version ends whatever runs from
// the folder that it replaces. So the keeper (see host/keeper.ts), and what programs in there use of Agorable, have a folder of their
// own: this same program under another name, with the little that it needs to be Node, the terminals, and the "agorable" command.
//
// What's large in there isn't a copy. It's the same file on the disk, with a second name: that takes no room, it's there at once, and
// it stays when the first one is replaced. Whenever anything in there is another one, it goes in a new folder, and the last one is
// taken away once nobody needs it any more.

import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

export interface Beside {
    /** This program, to be used as Node. */
    node: string;
    keeper: string;
    /** The folder with the command. */
    bin: string;
    /** Which one it is. */
    made: string;
    /** It has to stay for as long as that process runs. file: how to get in to the keeper that it's about. */
    needed(pid: number, file: string): void;
}

const EXE = "agorable-keeper.exe", NEEDS = ["ffmpeg.dll", "icudtl.dat", "snapshot_blob.bin", "v8_context_snapshot.bin"];
/** Whether that process is there. */
export const runs = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (err) { return (err as NodeJS.ErrnoException).code === "EPERM"; } };
/** Who needs one of them: a file for each, with the number of its process for a name, and in it how to get in to that keeper. */
const by = (dir: string): string => path.join(dir, "needed-by");
const marks = (dir: string): string[] => { try { return fs.readdirSync(by(dir)); } catch { return []; } };
const isNeeded = (dir: string): boolean => marks(dir).some((pid) => runs(Number(pid)));
/** (if somebody is in there after all, its program can't be taken away, and the rest stays too) */
const away = (dir: string): void => { try { fs.rmSync(path.join(dir, EXE), { force: true }); fs.rmSync(dir, { recursive: true, force: true }); } catch { /* another time */ } };
const same = (a: string, b: string): boolean => { const [x, y] = [a, b].map((f) => fs.statSync(f, { bigint: true })); return x!.ino === y!.ino && x!.dev === y!.dev; };

/** from: where each of these is in Agorable's own files. at: the folder with the others in it. Null: they stay where they are. */
export function beside(from: { keeper: string; bin: string; pty: string }, at: string | null, exe = process.execPath): Beside {
    const hash = createHash("sha256").update(process.versions.electron ?? process.version);
    for (const file of [from.keeper, ...fs.readdirSync(from.bin).sort().map((f) => path.join(from.bin, f)), path.join(from.pty, "package.json")]) hash.update(fs.readFileSync(file)).update("\0");
    const made = hash.digest("hex").slice(0, 12);
    if (!at) return { node: exe, keeper: from.keeper, bin: from.bin, made, needed: () => {} };

    const dir = path.join(at, made), needed = (pid: number, file: string, where = dir): void => { fs.mkdirSync(by(where), { recursive: true }); fs.writeFileSync(path.join(by(where), String(pid)), file); };
    fs.mkdirSync(at, { recursive: true });
    for (const { name } of fs.readdirSync(at, { withFileTypes: true }).filter((d) => d.isDirectory())) if (name !== made && !isNeeded(path.join(at, name))) away(path.join(at, name));
    const node = path.join(dir, EXE);
    // (once Agorable was replaced, those files are only there for this. So it's done again when nobody's in there. And without its
    // program, what's there is only what couldn't be taken away the last time)
    if (fs.existsSync(dir) && !isNeeded(dir) && !(fs.existsSync(node) && (fs.existsSync(path.join(dir, "copied")) || same(node, exe)))) away(dir);
    if (!fs.existsSync(dir)) {
        const its = `${dir}.${process.pid}`;
        needed(process.pid, "", its);
        for (const [name, file] of [[EXE, exe], ...NEEDS.map((f) => [f, path.join(path.dirname(exe), f)])] as const) {
            // (on another disk there's no way but to copy it)
            try { fs.linkSync(file, path.join(its, name)); } catch { fs.copyFileSync(file, path.join(its, name)); fs.writeFileSync(path.join(its, "copied"), ""); }
        }
        // (what's in Agorable's archive can be read, and that's all)
        fs.writeFileSync(path.join(its, "keeper.cjs"), fs.readFileSync(from.keeper));
        fs.cpSync(from.bin, path.join(its, "bin"), { recursive: true });
        fs.cpSync(from.pty, path.join(its, "node_modules", "node-pty"), { recursive: true });
        // (another Agorable may have done the same meanwhile)
        try { fs.renameSync(its, dir); } catch (err) { away(its); if (!fs.existsSync(dir)) throw err; }
    }
    if (!fs.existsSync(node)) throw new Error(`${node} is gone.`);
    needed(process.pid, "");
    for (const pid of marks(dir)) if (!runs(Number(pid))) fs.rmSync(path.join(by(dir), pid), { force: true });
    return { node, keeper: path.join(dir, "keeper.cjs"), bin: path.join(dir, "bin"), made, needed };
}

/** How to get in to each keeper that may still be there, whichever folder of Agorable's it's for. */
export const inThere = (at: string): string[] => {
    try { return [...new Set(fs.readdirSync(at).flatMap((d) => marks(path.join(at, d)).map((pid) => fs.readFileSync(path.join(by(path.join(at, d)), pid), "utf8"))).filter(Boolean))]; } catch { return []; }
};
