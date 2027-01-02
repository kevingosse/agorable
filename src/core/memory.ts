// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Looking inside of a memory. It's plain files, organized however whoever writes them likes, and they're shown as they are.
// What the user has looked at is remembered, line by line, so that what was written since can be told from the rest: a few
// letters for each line are enough for that, and nothing of what it says is kept twice.

import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { PICTURE } from "../shared/pictures.ts";
import type { Leaf, LeafText } from "../shared/types.ts";
import { readJson, slug, write, writeJson } from "./files.ts";

const MANY = 1000, LONG = 400_000, DEEP = 12, AT_ONCE = 4_000_000;

/** What was seen of a file: when it was written, and its lines. Null: too long for that. */
interface Seen { at: number; lines: string | null }
type Looked = Record<string, Record<string, Seen>>;

const mark = (l: string): string => createHash("sha1").update(l.trim()).digest("base64").slice(0, 5);
const marks = (text: string): string => text.split("\n").filter((l) => l.trim()).map(mark).join("");

/** The file that somebody always has when they wake up: what they need every time, and what's in the others. */
export const INDEX = "MEMORY.md";
export const isIndex = (name: string): boolean => name.toLowerCase() === INDEX.toLowerCase();

/** All that's in a folder, by name, and that file first. A link isn't followed: it could lead anywhere. */
export function filesIn(root: string): { path: string; at: number; size: number }[] {
    const all: { path: string; at: number; size: number }[] = [];
    const into = (dir: string, deep: number): void => {
        let inside: fs.Dirent[];
        try { inside = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return; }
        for (const d of inside) {
            if (all.length >= MANY || d.name.startsWith(".")) continue;
            const at = dir ? `${dir}/${d.name}` : d.name;
            if (d.isDirectory()) { if (deep < DEEP) into(at, deep + 1); continue; }
            if (!d.isFile()) continue;
            try { const s = fs.statSync(path.join(root, at)); all.push({ path: at, at: Math.round(s.mtimeMs), size: s.size }); } catch { /* it's gone already */ }
        }
    };
    into("", 0);
    return all.sort((a, b) => Number(isIndex(b.path)) - Number(isIndex(a.path)) || a.path.localeCompare(b.path));
}
/** The notes in a folder, of all that's in there. */
export const notesIn = (root: string): { path: string; at: number; size: number }[] => filesIn(root).filter((f) => /\.(md|txt)$/i.test(f.path) && f.size <= LONG);
/** What's in each of those, in short: it's another one as soon as anything in there has changed. */
export type Sums = Record<string, string>;
const sumOf = (is: Buffer): string => createHash("sha256").update(is).digest("hex");
export const sumsOf = (root: string): Sums => Object.fromEntries(notesIn(root).flatMap((f) => { try { return [[f.path, sumOf(fs.readFileSync(path.join(root, f.path)))]]; } catch { return []; } }));
/** What's in one of its files. more: it goes on after that. Null: it isn't text. */
function textIn(root: string, at: string, size: number): { text: string; more: boolean } | null {
    const f = fs.openSync(path.join(root, at), "r");
    try {
        const buffer = Buffer.alloc(Math.min(size, LONG)), n = fs.readSync(f, buffer, 0, buffer.length, 0), is = buffer.subarray(0, n);
        if (is.subarray(0, 8000).includes(0)) return null;
        // (cut at the end of a line, and not in the middle of a letter)
        const more = size > n, end = more ? Math.max(is.lastIndexOf(10), 0) || n : n;
        return { text: is.subarray(0, end).toString("utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), more };
    } finally { fs.closeSync(f); }
}
/** One of those notes, to look at before they're copied. */
export function noteIn(root: string, at: string): LeafText {
    const f = notesIn(root).find((x) => x.path === at);
    if (!f) throw new Error(`${at} isn't there any more.`);
    return { file: path.join(root, at), at: f.at, text: null, more: false, picture: false, fresh: [], ...textIn(root, at, f.size) };
}
/** What was learned somewhere else goes right among the notes that are there: only what's text, and with the days when it was written. What's
 *  there already stays as it is, and another one that's called the same says what it's about in its name. But there's one list of them all.
 *  moves: all of it goes there, and nothing stays behind. only: what each of them was when the user said yes, and what isn't that any more stays
 *  where it is. What comes back is where each one is then. */
export function addNotes(from: string, to: string, about: string, moves = false, only: Sums | null = null): Map<string, string> {
    const went = new Map<string, string>(), all = (moves ? filesIn : notesIn)(from), index = all.find((f) => isIndex(f.path));
    const had = (f: { path: string }): Buffer => { const is = fs.readFileSync(path.join(from, f.path)); if (only && only[f.path] !== sumOf(is)) throw new Error("It's another one now."); return is; };
    const same = (is: Buffer, b: string): boolean => { try { return is.equals(fs.readFileSync(b)); } catch { return false; } };
    const dated = (file: string, at: number): void => fs.utimesSync(file, at / 1000, at / 1000);
    for (const f of all) if (f !== index) try {
        const source = path.join(from, f.path), is = had(f), { dir, name, ext } = path.posix.parse(f.path);
        let at = f.path;
        for (let n = 1; fs.existsSync(path.join(to, at)) && !same(is, path.join(to, at)); n++) at = path.posix.join(dir, `${name}-${slug(about)}${n > 1 ? `-${n}` : ""}${ext}`);
        const file = path.join(to, at);
        if (!fs.existsSync(file)) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, is); dated(file, f.at); }
        if (moves) fs.rmSync(source);
        went.set(f.path, at);
    } catch { /* one that can't be read, or has no place there, stays where it is */ }
    if (index) try {
        const source = path.join(from, index.path), at = filesIn(to).find((f) => isIndex(f.path))?.path ?? INDEX, file = path.join(to, at), was = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
        // (what it lists may be called something else by now)
        const text = [...went].reduce((t, [a, b]) => (a === b ? t : t.replaceAll(`(${a})`, `(${b})`)), had(index).toString("utf8"));
        if (!was.trim()) { fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(file, text); dated(file, index.at); } else if (!was.includes(text.trim())) fs.writeFileSync(file, `${was.trimEnd()}\n\n# ${about}\n\n${text.trim()}\n`);
        if (moves) fs.rmSync(source);
        went.set(index.path, at);
    } catch { /* as above */ }
    return went;
}
/** All that's in a folder comes along to where that is from now on. What was written there since then stays, and of what was changed in both places
 *  there are two. Whatever goes wrong is thrown, and it can be done again then. */
export function follow(from: string, to: string, about: string): void {
    const both: Sums = {};
    for (const d of fs.readdirSync(from, { recursive: true, withFileTypes: true })) if (d.isFile()) {
        const source = path.join(d.parentPath, d.name), at = path.relative(from, source), file = path.join(to, at), is = fs.readFileSync(source), { mtime } = fs.statSync(source);
        if (!fs.existsSync(file)) { write(file, is); fs.utimesSync(file, mtime, mtime); } else if (!fs.readFileSync(file).equals(is) && fs.statSync(file).mtimeMs < mtime.getTime()) both[at.replaceAll("\\", "/")] = sumOf(is);
    }
    if (Object.keys(both).length) addNotes(from, to, about, false, both);
}
/** What's said in there about files that are somewhere else now. That's no news, and so it keeps its days. */
export function pointTo(dir: string, went: [string, string][]): void {
    for (const f of notesIn(dir)) try {
        const file = path.join(dir, f.path), was = fs.readFileSync(file, "utf8"), is = went.reduce((t, [a, b]) => t.replaceAll(a, b).replaceAll(a.replaceAll("/", "\\"), b.replaceAll("/", "\\")), was);
        if (is !== was) { fs.writeFileSync(file, is); fs.utimesSync(file, f.at / 1000, f.at / 1000); }
    } catch { /* then it says where that was */ }
}
/** A folder goes when there's nothing in it, and so do those in it. */
export function sweep(dir: string): void {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) if (d.isDirectory()) sweep(path.join(dir, d.name));
    try { fs.rmdirSync(dir); } catch { /* something is in there, that nobody looks at here */ }
}

export class Memory {
    private readonly file: string;
    private readonly dirOf: (id: string) => string;
    private looked: Looked | null = null;
    /** file: where it's kept, what was looked at. */
    constructor(file: string, dirOf: (id: string) => string) { this.file = file; this.dirOf = dirOf; }

    private get seen(): Looked { return (this.looked ??= readJson<Looked>(this.file) ?? {}); }

    private files(id: string): { path: string; at: number; size: number }[] { return filesIn(this.dirOf(id)); }
    private saw(id: string, f: { path: string; at: number; size: number }): Seen {
        const t = PICTURE.test(f.path) || f.size > LONG ? null : textIn(this.dirOf(id), f.path, f.size);
        return { at: f.at, lines: t && marks(t.text) };
    }

    sum(id: string): { files: number; at: number } {
        const all = this.files(id);
        return { files: all.length, at: all.reduce((at, f) => Math.max(at, f.at), 0) };
    }
    /** What's in there. The first time, the user has seen none of it, and saying that all of it is new would tell them nothing. */
    leaves(id: string): Leaf[] {
        const all = this.files(id), was = this.seen[id];
        let left = AT_ONCE;
        if (!was && all.length) this.keep(id, Object.fromEntries(all.map((f) => [f.path, (left -= f.size) > 0 ? this.saw(id, f) : { at: f.at, lines: null }])));
        return all.map((f) => ({ ...f, fresh: !!was && was[f.path]?.at !== f.at }));
    }
    /** One of its files, that the user looks at now. */
    leaf(id: string, at: string): LeafText {
        // (one of those that are listed, and so nothing outside of it)
        const f = this.files(id).find((x) => x.path === at);
        if (!f) throw new Error(`${at} isn't there any more.`);
        const file = path.join(this.dirOf(id), at), t = PICTURE.test(at) ? null : textIn(this.dirOf(id), at, f.size), was = this.seen[id]?.[at];
        const known = was?.lines ? new Set(was.lines.match(/.{5}/g)) : null;
        const fresh = known && t && was!.at !== f.at ? t.text.split("\n").flatMap((l, i) => (l.trim() && !known.has(mark(l)) ? [i] : [])) : [];
        if (was?.at !== f.at) this.keep(id, { ...this.seen[id], [at]: { at: f.at, lines: t && !t.more ? marks(t.text) : null } });
        return { file, at: f.at, text: t?.text ?? null, more: !!t?.more, picture: PICTURE.test(at), fresh };
    }
    /** Those are somewhere else now. The user has seen as much of them as before. */
    moved(id: string, went: [string, string][]): void { const was = this.seen[id]; if (was) this.keep(id, { ...was, ...Object.fromEntries(went.flatMap(([from, to]) => (was[from] ? [[to, was[from]]] : []))) }); }
    /** For one that's gone: another one could get its name some day. */
    forget(id: string): void { if (this.seen[id]) { const { [id]: _, ...rest } = this.seen; writeJson(this.file, (this.looked = rest)); } }
    private keep(id: string, what: Record<string, Seen>): void {
        const there = new Set(this.files(id).map((f) => f.path));
        this.looked = { ...this.seen, [id]: Object.fromEntries(Object.entries(what).filter(([p]) => there.has(p))) };
        writeJson(this.file, this.looked);
    }
}
