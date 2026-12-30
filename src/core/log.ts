// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A conversation, kept in a file: one line of JSON for each message, only ever added at the end. Plain enough for an
// assistant to search in it. Its end is kept in memory, and the rest is read when somebody goes back that far.

import * as fs from "node:fs";
import * as path from "node:path";
import type { Line } from "../shared/types.ts";

const PIECE = 128 * 1024, KEPT = 400;

export class Log {
    readonly file: string;
    /** The end of it, oldest first. */
    lines: Line[] = [];
    /** Where the first of those begins in the file. */
    private start = 0;
    private end = 0;
    private sizes: number[] = [];
    /** What isn't in the file yet, because it couldn't be written, and why. */
    private late: string[] = [];
    private soon: NodeJS.Timeout | null = null;
    wrong: string | null = null;

    constructor(file: string) {
        this.file = file;
        let size = 0;
        try { size = fs.statSync(file).size; } catch { /* nothing was said yet */ }
        this.start = this.end = size;
        if (!size) return;
        // (cut short by a crash: what comes next begins on a line of its own)
        if (this.bytes(size - 1, size).toString() !== "\n") { fs.appendFileSync(file, "\n"); this.start = this.end = size + 1; }
        this.earlier();
    }

    /** (When it can't be written, because the disk is full or somebody holds the file, what was said was still said: it's here, and
     *  it's tried again until it's there too) */
    add(line: Line): Line {
        const text = `${JSON.stringify(line)}\n`;
        this.late.push(text);
        this.save();
        this.lines.push(line);
        this.sizes.push(Buffer.byteLength(text));
        while (this.lines.length > KEPT * 2) { this.lines.shift(); this.start += this.sizes.shift() ?? 0; }
        return line;
    }

    save(): void {
        if (!this.late.length) return;
        const text = this.late.join("");
        try {
            if (!this.end) fs.mkdirSync(path.dirname(this.file), { recursive: true });
            fs.appendFileSync(this.file, text);
            this.end += Buffer.byteLength(text);
            this.late = [];
            this.wrong = null;
        } catch (err) {
            this.wrong = err instanceof Error ? err.message : String(err);
            // (a part of it may be there: what comes next would be on the same line)
            try { if (fs.statSync(this.file).size > this.end) fs.truncateSync(this.file, this.end); } catch { /* it isn't there at all */ }
            this.soon ??= setTimeout(() => { this.soon = null; this.save(); }, 2000).unref();
        }
    }

    get whole(): boolean { return this.start === 0; }
    get size(): number { return this.end; }

    /** Reads what comes before, and says whether there was any. */
    earlier(): boolean {
        if (this.whole) return false;
        let from = this.start, piece = Buffer.alloc(0);
        // (at least one whole line, however long it is)
        do { const to = from; from = Math.max(0, from - PIECE); piece = Buffer.concat([this.bytes(from, to), piece]); } while (from > 0 && piece.indexOf(10) >= piece.length - 1);
        const first = from > 0 ? piece.indexOf(10) + 1 : 0, lines: Line[] = [], sizes: number[] = [];
        let loose = 0;
        for (let at = first; at < piece.length;) {
            const next = piece.indexOf(10, at) + 1 || piece.length;
            // (a damaged line is passed over, and its bytes go with the one after)
            loose += next - at;
            try { lines.push(JSON.parse(piece.toString("utf8", at, next)) as Line); sizes.push(loose); loose = 0; } catch { /* passed over */ }
            at = next;
        }
        this.lines.unshift(...lines);
        this.sizes.unshift(...sizes);
        this.start = from + first;
        return true;
    }

    /** The last one that has a number. */
    get last(): number {
        for (;;) {
            for (let i = this.lines.length - 1; i >= 0; i--) { const { n, cleared } = this.lines[i]!; if (n || cleared !== undefined) return n || cleared!; }
            if (!this.earlier()) return 0;
        }
    }

    /** The numbered ones from there on. */
    from(n: number): Line[] {
        while (!this.lines.some((l) => l.n && l.n <= n) && this.earlier()) { /* further back */ }
        return this.lines.filter((l) => l.n && l.n >= n);
    }

    /** Some of it from anywhere, for whoever wants to read what's around something: the lines before that place in the file, or
     *  from there on. from and to: where those are, to go on from. */
    page(at: number, many: number, back: boolean): { lines: Line[]; from: number; to: number } {
        let from = Math.max(0, Math.min(at, this.end)), to = from, piece = Buffer.alloc(0);
        const count = (): number => { let n = 0; for (let i = piece.indexOf(10); i >= 0; i = piece.indexOf(10, i + 1)) n++; return n; };
        // (one more than that: the first of them may only be the end of a line)
        do {
            if (back) { const a = Math.max(0, from - PIECE); piece = Buffer.concat([this.bytes(a, from), piece]); from = a; } else { const b = Math.min(this.end, to + PIECE); piece = Buffer.concat([piece, this.bytes(to, b)]); to = b; }
        } while ((back ? from > 0 : to < this.end) && count() <= many);
        const starts = [...(back && from > 0 ? [] : [0])];
        for (let i = piece.indexOf(10); i >= 0 && i < piece.length - 1; i = piece.indexOf(10, i + 1)) starts.push(i + 1);
        const mine = back ? starts.slice(-many) : starts.slice(0, many), first = mine[0] ?? piece.length, last = back || starts.length <= many ? piece.length : starts[many]!, lines: Line[] = [];
        for (const [i, s] of mine.entries()) try { lines.push(JSON.parse(piece.toString("utf8", s, mine[i + 1] ?? last)) as Line); } catch { /* passed over */ }
        return { lines, from: from + first, to: from + last };
    }

    private bytes(from: number, to: number): Buffer {
        const fd = fs.openSync(this.file, "r"), out = Buffer.alloc(to - from);
        try { let at = 0; while (at < out.length) { const n = fs.readSync(fd, out, at, out.length - at, from + at); if (!n) break; at += n; } return out.subarray(0, at); } finally { fs.closeSync(fd); }
    }
}
